import { useEffect, useRef, useState } from 'react';
import { ApiResponseError } from '../../api/apiClient';
import { whiskeyV3Api } from '../../api/whiskeyV3Api';
import { authApi } from '../../api/whiskeyApi';
import { isV3Response, toV3Request, toVerifiedCard, toAiSuggestion } from '../../lib/recommendations/v3Contract';
import type { V3Response } from '../../lib/recommendations/v3Contract';
import type { WhiskeyCandidateRequest, WhiskeyVerifiedRecommendationResponse } from '../../type/ApiInterface';
import { logVerifiedResponse } from '../../lib/recommendations/debugResponse';
import {collectedRecoveryId} from '../../lib/recommendations/collectedCandidate';
import { formatWait, queueSnapshot, restoreQueued, setQueueForeground, stopQueue, useQueuedOrder, watchQueue } from '../../lib/recommendations/queuedOrder';

const messages: Record<string,string> = {
  DISCOVERY_PROVIDER_TIMEOUT:'응답이 늦어 이번 추천을 마치지 못했어요. 추천 횟수는 사용하지 않았고 선택은 그대로예요. 잠시 후 같은 조건으로 다시 추천받아 주세요.',
  DISCOVERY_PROVIDER_UNAVAILABLE:'추천 서비스를 잠시 이용할 수 없어요. 추천 횟수는 사용하지 않았고 선택은 그대로예요. 잠시 후 다시 추천받아 주세요.',
  UNRECEIVED_REQUEST_CLOSED:'이전 주문의 뒤늦은 접수를 막는 확인을 마쳤어요. 원하시면 새 주문을 넣어주세요.',
  REQUEST_ROUTE_CONFLICT:'다른 추천 방식에서 접수한 주문이에요. 원래 추천 화면에서 결과를 확인해 주세요.',
  ADMISSION_UNAVAILABLE:'지금은 주문을 안전하게 접수할 수 없어요. 잠시 뒤 다시 시도해 주세요.',
  RECOMMENDATION_BUSY:'아직 살펴보는 주문이 있어요. 잠시 기다린 뒤 다시 확인해 주세요.',
  QUEUE_WAIT_TIMEOUT:'주문이 몰려 기다리는 시간이 길어져 이번 주문은 멈췄어요. 추천 횟수는 사용하지 않았고 선택은 그대로예요. 잠시 후 다시 주문해 주세요.',
  V3_DISABLED:'새 추천 접수가 잠시 닫혀 있어요. 이전 주문 결과는 계속 확인할 수 있어요.',
  AI_SUGGESTION_DISABLED:'AI 추천 접수가 잠시 닫혀 있어요. 저장된 추천과 시음 기록은 계속 볼 수 있어요.',
  INTERRUPTED_REQUEST:'이 주문은 완료되지 않았어요. 조건을 확인하고 새 주문을 넣어주세요.',
  DAILY_LIMITED:'오늘 이용할 수 있는 추천을 모두 사용했어요.',
  RATE_LIMITED:'잠시 기다린 뒤 다시 요청해 주세요.',
  AI_RESULT_SAVE_FAILED:'이번 추천을 저장하지 못했어요. 추천 횟수는 사용하지 않았어요. 조건을 확인하고 새 주문을 넣어주세요.',
  RESULT_SAVE_UNCONFIRMED:'추천 저장과 횟수 처리를 확인하고 있어요. 새 주문 대신 이전 주문 결과를 확인해 주세요.',
  HISTORICAL_EVIDENCE_NOT_CURRENT:'이전 추천의 제품 정보를 다시 확인해야 해요. 당시 기록은 시음 노트에서 볼 수 있어요.',
  COLLECTED_SOURCE_RESTRICTED:'저장한 같은 추천의 제품 정보를 다시 확인해야 해요. 시음 기록은 계속 확인하고 작성할 수 있어요.',
  COLLECTED_SOURCE_UNAVAILABLE:'저장한 추천의 제품 정보를 잠시 불러오지 못했어요. 시음 기록에서 같은 추천을 다시 확인해 주세요.',
  ORDER_IN_PROGRESS:'이미 준비 중인 주문이 있어요. 그 주문이 끝나면 새 주문을 넣을 수 있어요.',
  ORDER_CANCELLED:'주문을 취소했어요. 추천 횟수는 사용하지 않았어요. 선택은 그대로예요.',
  QUEUE_EXPIRED:'주문이 몰려 5분 안에 준비하지 못했어요. 추천 횟수는 사용하지 않았어요. 같은 조건으로 다시 주문해 주세요.',
  AI_DAILY_EXHAUSTED:'오늘 준비할 수 있는 AI 추천이 모두 찼어요. 추천 횟수는 사용하지 않았어요. 내일 다시 이용해 주세요.',
};
/** 대기열이 가득 찬 거절에는 언제 다시 주문하면 되는지 붙인다. */
function busyMessage(response:V3Response):string|null {
  if(response.code!=='RECOMMENDATION_BUSY' || response.queue?.phase!=='FULL')return null;
  return `지금 주문이 가득 찼어요. ${formatWait(response.queue.estimatedSeconds)} 뒤 다시 주문해 주세요. 추천 횟수는 사용하지 않았고 선택은 그대로예요.`;
}
export function useV3Order(uid: number | undefined, enabled: boolean,
  onSuccess:(card:WhiskeyVerifiedRecommendationResponse, response:V3Response)=>void,
  onAiSuccess?:(response:V3Response)=>void) {
  const [pending,setPending]=useState<string|null>(null);
  const [message,setMessage]=useState<string|null>(null);
  // 안내 종류(모달 여부) 판별용 마지막 응답 코드. 메시지와 함께 바뀐다.
  const [code,setCode]=useState<string|null>(null);
  const [historicalId,setHistoricalId]=useState<number|null>(null);
  const [historicalAiId,setHistoricalAiId]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [authRequired,setAuthRequired]=useState(false);
  const [missing,setMissing]=useState(false);
  // 취소 결과는 대기 카드(오버레이) 안에 보여야 한다. 배경 안내 칸은 오버레이 뒤라 보이지 않는다.
  const [cancelNote,setCancelNote]=useState<string|null>(null); const [cancelling,setCancelling]=useState(false);
  const running=useRef(false); const owner=useRef(uid); owner.current=uid;
  const storageKey=uid ? `rwhiskey:order:v3:${uid}` : null;
  const queueState=useQueuedOrder();
  const queued=queueState && queueState.async && queueState.key===pending && queueState.uid===uid ? queueState : null;
  const waiting=queueState && !queueState.async && queueState.key===pending && queueState.uid===uid ? queueState.status : null;
  useEffect(()=>{
    setPending(null);setMessage(null);setCode(null);setHistoricalId(null);setHistoricalAiId(null);setAuthRequired(false);setMissing(false);
    if(!storageKey)return;
    try {
      const saved=sessionStorage.getItem(storageKey);
      if(saved && /^[A-Za-z0-9_-]{8,80}$/.test(saved)){setPending(saved);setMessage('이전 주문이 있어요. 결과를 확인하면 새 호출 없이 저장된 주문을 찾아요.');}
    } catch { setMessage('이 브라우저에서는 주문 복구 정보를 보관할 수 없어요. 화면을 닫기 전에 결과를 확인해 주세요.'); }
    // 다른 화면·탭에서 걸어 둔 주문이 있으면 이 화면에서 이어서 기다린다.
    const restored=uid ? restoreQueued(uid) : null;
    if(restored){remember(restored.key);setMessage(null);setQueueForeground(restored.key,true);}
    // eslint-disable-next-line react-hooks/exhaustive-deps -- remember only writes the same storage key
  },[storageKey,enabled]);
  // 이 화면을 떠나면 전역 칩이 완료를 알린다.
  useEffect(()=>{
    if(!queued)return;
    const key=queued.key;
    setQueueForeground(key,true);
    return ()=>setQueueForeground(key,false);
  },[queued?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // 비동기 주문이 끝나면(또는 서버가 순번을 모르면) 저장된 주문 결과를 한 번 확인한다. 새 추천 호출은 하지 않는다.
  useEffect(()=>{
    if(!queued?.done || running.current)return;
    void run();
  },[queued?.done]); // eslint-disable-line react-hooks/exhaustive-deps
  function remember(key:string|null) {
    setPending(key);
    if(storageKey)try {if(key)sessionStorage.setItem(storageKey,key);else sessionStorage.removeItem(storageKey);} catch { /* In-memory recovery remains available. */ }
  }
  function accept(response:V3Response) {
    setHistoricalAiId(collectedRecoveryId(response));
    if(toAiSuggestion(response) && onAiSuccess){remember(null);setMessage(null);setHistoricalId(null);onAiSuccess(response);return;}
    const card=toVerifiedCard(response);
    if(card){remember(null);setMessage(null);setHistoricalId(null);onSuccess(card,response);return;}
    if(response.state==='SUCCESS'){setMessage('저장된 추천 정보를 확인하지 못했어요. 이전 주문 결과를 다시 확인해 주세요.');return;}
    setHistoricalId(response.historicalRecordId ?? null);
    // 대기열이 가득 찬 거절은 내 이전 주문과 무관하다: 이전 주문 확인 모달 대신 안내 칸에 "언제 다시"를 보여 준다.
    setCode(busyMessage(response) ? 'QUEUE_FULL' : response.code ?? (response.nextAction==='RECOVER' ? 'RECOVER' : null));
    if(response.nextAction!=='RECOVER')remember(null);
    setMessage(busyMessage(response) ?? messages[response.code ?? ''] ?? (response.nextAction==='RECOVER'
      ? '주문 처리 결과를 아직 확인 중이에요. 새 주문 대신 이전 주문 결과를 확인해 주세요.'
      : response.state==='UNAVAILABLE' ? '지금은 추천 서비스를 이용할 수 없어요. 잠시 뒤 다시 시도해 주세요.'
      : response.state==='NEEDS_CLARIFICATION' ? '입력한 조건을 다시 확인해 주세요.'
      : response.state==='NO_MATCH' ? '선택한 조건에 맞는 추천 후보를 고르지 못했어요. 조건은 유지돼요. 다시 살펴보고 새 주문을 넣어주세요.'
      : '제품의 병입 정보를 충분히 확인하지 못해 이번 추천을 보류했어요. 제품이 없다는 뜻은 아니에요. 선택한 조건은 그대로 유지돼요.'));
  }
  async function run(request?:WhiskeyCandidateRequest,closeMissing=false) {
    // 확인할 주문도 새 요청도 없으면(취소·만료 직후 늦게 온 완료 신호 등) 방금 띄운 안내를 지우지 않고 끝낸다.
    if(!uid || running.current || (!pending && !request))return;
    const requestOwner=uid;running.current=true;setBusy(true);setMessage(null);setCode(null);setHistoricalAiId(null);setAuthRequired(false);
    const operation=pending ? closeMissing ? 'close-unreceived' : 'recover' : 'recommend';
    // Preserve a known missing order across authentication/transport failures until the server resolves it.
    if(!pending)setMissing(false);
    try {
      if(authRequired) {
        const session=await authApi.me();
        if(!session.authenticated || session.uid!==requestOwner) {
          setAuthRequired(true);setCode('AUTH_REQUIRED');
          setMessage('주문을 시작한 같은 계정으로 새 탭에서 로그인한 뒤 돌아와 주세요. 선택과 이전 주문은 그대로 보관 중이에요.');
          return;
        }
      }
      let response:V3Response;
      let key=pending;
      if(pending) response=closeMissing ? await whiskeyV3Api.closeUnreceived(pending) : await whiskeyV3Api.recover(pending);
      else {
        if(!request)return;
        const payload=toV3Request(request);key=crypto.randomUUID();remember(key);
        const ai=process.env.NEXT_PUBLIC_WHISKEY_AI_SUGGESTION_ENABLED === 'true';
        // 응답을 기다리는 동안 2초 뒤부터 순번을 묻는다(서버가 대기열을 쓰지 않으면 UNKNOWN으로 아무것도 표시하지 않음).
        if(ai)watchQueue({uid:requestOwner,key,async:false},2_000);
        response=await (ai ? whiskeyV3Api.suggest(payload,key) : whiskeyV3Api.recommend(payload,key));
      }
      if(owner.current!==requestOwner)return;
      logVerifiedResponse('V3',operation,response);
      if(!isV3Response(response))throw new Error('INVALID_RESPONSE');
      setMissing(false);
      if(key && response.state==='IN_PROGRESS' && response.code==='ORDER_QUEUED') {
        // 주문을 걸어 두었다: 결과는 순번 조회가 끝났다고 알릴 때 같은 키로 확인한다.
        watchQueue({uid:requestOwner,key,operationId:response.operationId ?? undefined,async:true,status:response.queue ?? null},2_000);
        return;
      }
      if(key)stopQueue(key);
      accept(response);
    } catch(e) {
      if(owner.current!==requestOwner)return;
      if(e instanceof ApiResponseError)logVerifiedResponse('V3',`${operation}-error`,e.data,e.status);
      if(e instanceof ApiResponseError && [401,403].includes(e.status)) {
        setAuthRequired(true);setCode('AUTH_REQUIRED');
        setMessage('요청 인증을 다시 확인해야 해요. 새 탭에서 같은 계정으로 로그인한 뒤 이 화면으로 돌아와 이전 주문 결과를 확인해 주세요. 선택은 그대로 유지돼요.');
      }
      else if(closeMissing){setMissing(true);setMessage('서버에서 이전 주문 확인을 종료하지 못했어요. 주문 키는 보관 중이에요. 잠시 뒤 다시 확인해 주세요.');}
      else if(e instanceof ApiResponseError && isV3Response(e.data)) {
        if(e.data.state!=='IN_PROGRESS' || !queueSnapshot()?.async)stopQueue(pending ?? undefined);
        else if(pending){watchQueue({uid:requestOwner,key:pending,async:true,foreground:true},3_000);return;}
        // A missing ledger row does not prove the POST was never received. Do not dispatch it again.
        if(e.status===404){setMissing(true);setMessage('이 계정에서 이전 주문을 찾지 못했어요. 다시 확인하거나 서버에서 이전 주문 확인을 종료해 주세요.');}
        else if(e.data.state==='SUCCESS')setMessage('저장 결과와 응답 상태가 달라요. 이전 주문 결과를 다시 확인해 주세요.');
        else accept(e.data);
      } else {setCode('RESULT_UNCONFIRMED');setMessage('연결 또는 저장 결과를 확인하지 못했어요. 새 주문을 보내지 말고 이전 주문 결과를 확인해 주세요.');}
    } finally {
      running.current=false;setBusy(false);
      // 동기 대기의 순번 표시만 끈다. 방금 접수된 비동기 주문은 계속 추적한다.
      const live=queueSnapshot();
      if(live && !live.async)stopQueue(live.key);
    }
  }
  /** 대기 중인 주문 취소. 이미 준비를 시작했으면 서버가 바꾸지 않고, 결과를 계속 기다린다. */
  async function cancelQueued() {
    if(!queued?.operationId || running.current)return;
    running.current=true; setCancelling(true); setCancelNote(null);
    try {
      const response=await whiskeyV3Api.cancel(queued.operationId);
      if(response.code==='ORDER_CANCELLED'){stopQueue(queued.key);accept(response);}
      else setCancelNote('이미 준비를 시작해서 취소할 수 없어요. 곧 결과가 나와요.');
    } catch(e) {
      if(e instanceof ApiResponseError && isV3Response(e.data) && e.data.state!=='IN_PROGRESS'){stopQueue(queued.key);accept(e.data);}
      // 서버가 "이미 처리 중"으로 답하면 취소 실패가 아니라 곧 결과가 나오는 상황이다.
      else if(e instanceof ApiResponseError && isV3Response(e.data))setCancelNote('이미 준비를 시작해서 취소할 수 없어요. 곧 결과가 나와요.');
      else setCancelNote('취소 요청을 확인하지 못했어요. 주문은 계속 준비 중일 수 있어요. 잠시 뒤 다시 눌러 주세요.');
    } finally {running.current=false; setCancelling(false);}
  }
  /** 다른 화면으로 가도 전역 칩이 순번과 완료를 알린다. */
  function leaveQueued(){if(queued)setQueueForeground(queued.key,false);}
  return { pending,message,code,historicalId,historicalAiId,busy,authRequired,missing,run,closeMissing:()=>run(undefined,true),
    queued,waiting,cancelQueued,leaveQueued,cancelNote,cancelling };
}
