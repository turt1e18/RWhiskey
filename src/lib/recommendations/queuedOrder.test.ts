import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// 탭 숨김 규칙을 시험하려고 모듈을 불러오기 전에 최소한의 document를 둔다.
const listeners: Record<string, () => void> = {};
const fakeDocument = { hidden: false, addEventListener: (name: string, fn: () => void) => { listeners[name] = fn; } };
(globalThis as unknown as { document: unknown }).document = fakeDocument;
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); },
};

const { formatWait, watchQueue, stopQueue, restoreQueued } = await import('./queuedOrder');
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

function serve(phases: string[]) {
  const calls: number[] = [];
  let i = 0;
  globalThis.fetch = (async () => {
    calls.push(Date.now());
    const phase = phases[Math.min(i++, phases.length - 1)];
    return new Response(JSON.stringify({ phase, ahead: 2, estimatedSeconds: 16 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return calls;
}

test('formatWait rounds to rough ranges', () => {
  assert.equal(formatWait(5), '곧');
  assert.equal(formatWait(21), '약 30초');
  assert.equal(formatWait(61), '약 2분');
});

test('polling backs off 2→3→5→10s and stops when an async order is done', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const calls = serve(['WAITING', 'WAITING', 'WAITING', 'WAITING', 'WAITING', 'DONE']);
    watchQueue({ uid: 7, key: 'key-backoff-1', async: true }, 2_000);
    for (const ms of [2_000, 2_000, 3_000, 5_000, 10_000, 10_000]) { mock.timers.tick(ms); await flush(); }
    assert.deepEqual(calls.map((t, i) => (i ? t - calls[i - 1] : t)), [2_000, 2_000, 3_000, 5_000, 10_000, 10_000]);
    mock.timers.tick(60_000); await flush();
    assert.equal(calls.length, 6, 'no polling after DONE');
    stopQueue();
  } finally { mock.timers.reset(); }
});

test('hidden tab pauses polling and a visible tab checks once right away', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const calls = serve(['WAITING']);
    watchQueue({ uid: 7, key: 'key-hidden-1', async: false }, 2_000);
    mock.timers.tick(2_000); await flush();
    assert.equal(calls.length, 1);
    fakeDocument.hidden = true;
    mock.timers.tick(2_000); await flush(); // 이미 잡힌 한 번은 돌고, 그 뒤로는 예약하지 않는다.
    const whileHidden = calls.length;
    mock.timers.tick(120_000); await flush();
    assert.equal(calls.length, whileHidden);
    fakeDocument.hidden = false; listeners.visibilitychange();
    mock.timers.tick(0); await flush();
    assert.equal(calls.length, whileHidden + 1);
    stopQueue();
  } finally { fakeDocument.hidden = false; mock.timers.reset(); }
});

test('an async order survives a new page and expires from storage after 10 minutes', () => {
  serve(['WAITING']);
  watchQueue({ uid: 8, key: 'key-restore-1', operationId: 'op-1', async: true }, 60_000);
  stopQueue('other-key'); // 다른 키로는 멈추지 않는다
  assert.ok(store.get('rwhiskey:queued:v3:8'));
  assert.equal(restoreQueued(8)?.key, 'key-restore-1');
  stopQueue('key-restore-1');
  assert.equal(store.get('rwhiskey:queued:v3:8'), undefined);
  store.set('rwhiskey:queued:v3:8', JSON.stringify({ key: 'key-old-0001', at: Date.now() - 11 * 60_000 }));
  assert.equal(restoreQueued(8), null);
  assert.equal(store.get('rwhiskey:queued:v3:8'), undefined);
});

test('a sync request stops polling once the server says the queue is off (UNKNOWN)', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const calls = serve(['UNKNOWN']);
    watchQueue({ uid: 9, key: 'key-sync-off', async: false }, 2_000);
    mock.timers.tick(2_000); await flush();
    mock.timers.tick(60_000); await flush();
    assert.equal(calls.length, 1);
    stopQueue();
  } finally { mock.timers.reset(); }
});
