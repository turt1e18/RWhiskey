import { useSyncExternalStore } from 'react';
import { MUTATED_EVENT } from '../../api/apiClient';
import { whiskeyV3Api } from '../../api/whiskeyV3Api';

export type QueuePhase = 'WAITING' | 'RUNNING' | 'DONE' | 'UNKNOWN' | 'FULL';
export interface QueueStatus { phase: QueuePhase; ahead: number; estimatedSeconds: number; operationId?: string }
export interface QueuedOrder {
  uid: number; key: string; operationId?: string;
  /** true: 202로 접수된 비동기 주문. false: 응답을 기다리는 동기 요청의 순번만 표시. */
  async: boolean;
  status: QueueStatus | null;
  /** 추천 화면이 결과를 직접 받는 중이면 true. 아니면 전역 칩이 완료를 알린다. */
  foreground: boolean;
  done: boolean;
}

// 폴링 규칙(설계 문서 4절): 대기 중일 때만, 간격을 2→3→5→10초로 늘리고, 탭이 숨겨지면 멈추며, 대기 만료(5분)를 넘기면 그만 묻는다.
const STEPS = [2_000, 3_000, 5_000, 10_000];
const GIVE_UP_MS = 5.5 * 60_000;
const storeKey = (uid: number) => `rwhiskey:queued:v3:${uid}`;

let current: QueuedOrder | null = null;
let startedAt = 0;
let step = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let generation = 0;
const listeners = new Set<() => void>();

function emit(next: QueuedOrder | null) { current = next; listeners.forEach((l) => l()); }
function schedule(ms: number) {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!current || current.done || (typeof document !== 'undefined' && document.hidden)) return;
  timer = setTimeout(poll, ms);
}
async function poll() {
  const order = current; const mine = generation;
  if (!order || order.done) return;
  if (order.async && Date.now() - startedAt > GIVE_UP_MS) { finish(); return; }
  try {
    const status = await whiskeyV3Api.queue(order.key);
    if (mine !== generation || !current) return;
    emit({ ...current, status, operationId: status.operationId ?? current.operationId });
    // 비동기 주문은 서버가 끝났거나(DONE) 기억하지 못하면(UNKNOWN: 재시작 등) 실제 주문 상태를 한 번 확인하게 넘긴다.
    if (order.async && (status.phase === 'DONE' || status.phase === 'UNKNOWN')) {
      // 접수(202) 때는 아직 추천이 끝나지 않았으니, 끝난 지금 업적을 다시 확인하게 한다.
      if (status.phase === 'DONE' && typeof window !== 'undefined') window.dispatchEvent(new Event(MUTATED_EVENT));
      finish(); return;
    }
    // 동기 요청인데 서버가 순번을 모르면(대기열 기능 꺼짐) 더 묻지 않는다.
    if (!order.async && status.phase === 'UNKNOWN') return;
  } catch { /* 일시 오류는 다음 간격에 다시 묻는다. */ }
  if (mine !== generation) return;
  schedule(STEPS[Math.min(step++, STEPS.length - 1)]);
}
function finish() { if (current) emit({ ...current, done: true }); if (timer) clearTimeout(timer); timer = null; }

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    // 다시 보이면 한 번 바로 확인하고 이어서 묻는다.
    if (!document.hidden && current && !current.done) { step = Math.max(0, step - 1); schedule(0); }
  });
}

/** 순번 조회를 시작한다. 동기 요청은 [delayMs] 뒤부터(빨리 끝나면 묻지 않음), 비동기 주문은 접수 응답의 순번으로 시작한다. */
export function watchQueue(order: { uid: number; key: string; operationId?: string; async: boolean; status?: QueueStatus | null; foreground?: boolean },
  delayMs = 2_000) {
  generation++; step = 0; startedAt = Date.now();
  emit({ uid: order.uid, key: order.key, operationId: order.operationId, async: order.async, status: order.status ?? null,
    foreground: order.foreground ?? true, done: false });
  if (order.async) {
    try { localStorage.setItem(storeKey(order.uid), JSON.stringify({ key: order.key, operationId: order.operationId, at: startedAt })); }
    catch { /* 이 탭 안에서는 계속 추적한다. */ }
  }
  schedule(delayMs);
}
/** 동기 요청이 끝났거나 결과를 받은 주문의 조회를 멈춘다. */
export function stopQueue(key?: string) {
  if (key && current?.key !== key) return;
  generation++; if (timer) clearTimeout(timer); timer = null;
  if (current?.async) { try { localStorage.removeItem(storeKey(current.uid)); } catch { /* noop */ } }
  emit(null);
}
/** 렌더와 무관한 현재 값(이벤트 처리 중 판단용). */
export function queueSnapshot(): QueuedOrder | null { return current; }
export function setQueueForeground(key: string, foreground: boolean) {
  if (current?.key === key && current.foreground !== foreground) emit({ ...current, foreground });
}
/** 새로 열린 탭·화면에서 진행 중인 비동기 주문을 이어서 추적한다(10분 이내 접수분만). */
export function restoreQueued(uid: number): QueuedOrder | null {
  if (current?.uid === uid) return current;
  try {
    const raw = localStorage.getItem(storeKey(uid));
    if (!raw) return null;
    const saved = JSON.parse(raw) as { key?: string; operationId?: string; at?: number };
    if (!saved.key || !/^[A-Za-z0-9_-]{8,80}$/.test(saved.key) || !saved.at || Date.now() - saved.at > 10 * 60_000) {
      localStorage.removeItem(storeKey(uid)); return null;
    }
    watchQueue({ uid, key: saved.key, operationId: saved.operationId, async: true, foreground: false }, 0);
    startedAt = saved.at;
    return current;
  } catch { return null; }
}
export function useQueuedOrder(): QueuedOrder | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => current, () => null);
}
/** 예상 시간은 대략으로만: 1분 미만은 10초 단위, 그 이상은 분 단위. */
export function formatWait(seconds: number): string {
  if (seconds <= 10) return '곧';
  if (seconds < 60) return `약 ${Math.ceil(seconds / 10) * 10}초`;
  return `약 ${Math.ceil(seconds / 60)}분`;
}
