import apiClient,{ApiResponseError} from './apiClient';
import {REPORT_REASONS,type ReportReason,type TastingEntry} from '@/lib/notes/entryDraft';

export type ModerationAction='HIDE'|'UNHIDE'|'DELETE'|'RESTORE'|'PURGE'|'DISMISS';
export type ModerationState='PUBLIC'|'PRIVATE'|'HIDDEN'|'DELETED'|'PURGED';
export interface ModerationReportItem {entryId:number;whiskeyName:string|null;memoPreview:string|null;state:ModerationState;openReports:number;
  reasons:Partial<Record<ReportReason,number>>;lastReportedAt:string|null;lastAction:ModerationAction|null;lastActionAt:string|null}
export interface ModerationDetail {entryId:number;state:ModerationState;entry:TastingEntry|null;restorable:boolean;
  reports:{reason:ReportReason;createdAt:string;resolution:'ACTIONED'|'DISMISSED'|null;resolvedAt:string|null}[];
  actions:{action:ModerationAction;memo:string|null;operatorName:string|null;createdAt:string}[]}

export const loungeModerationApi={
  list:(view:'open'|'handled')=>apiClient<ModerationReportItem[]>(`/api/admin/lounge-reports?view=${view}`,{timeoutMs:8_000}),
  detail:(id:number)=>apiClient<ModerationDetail>(`/api/admin/lounge-entries/${id}`,{timeoutMs:8_000}),
  moderate:(id:number,action:ModerationAction,memo?:string)=>apiClient<ModerationDetail>(`/api/admin/lounge-entries/${id}/moderation`,
    {method:'POST',body:JSON.stringify({action,memo:memo||null}),timeoutMs:10_000}),
};

export const stateLabel:Record<ModerationState,string>={PUBLIC:'라운지에 공개 중',PRIVATE:'글쓴이가 비공개로 돌림',HIDDEN:'숨김(라운지에서 빠짐)',
  DELETED:'삭제됨(복구 가능)',PURGED:'완전 삭제됨'};
export const actionLabel:Record<ModerationAction,string>={HIDE:'숨김',UNHIDE:'숨김 해제',DELETE:'삭제',RESTORE:'복구',PURGE:'완전 삭제',DISMISS:'신고 기각'};

/** 지금 상태에서 할 수 있는 조치. 서버도 같은 규칙으로 409를 낸다. */
export function availableActions(d:Pick<ModerationDetail,'state'|'restorable'|'reports'>):ModerationAction[]{
  if(d.state==='PURGED')return [];
  if(d.state==='DELETED')return d.restorable?['RESTORE','PURGE']:['PURGE'];
  const open=d.reports.some(r=>!r.resolution);
  return [d.state==='HIDDEN'?'UNHIDE':'HIDE',...(open?['DISMISS' as const]:[]),'DELETE','PURGE'];
}

export const reasonLabel=(key:string)=>REPORT_REASONS.find(r=>r.key===key)?.label??key;

/** 실패 응답의 code → 운영자에게 보일 문장. */
export function moderationError(e:unknown):string{
  if(!(e instanceof ApiResponseError))return '서버에 연결하지 못했어요. 다시 시도하세요.';
  if(e.status===401)return '로그인이 풀렸어요. 다시 로그인한 뒤 시도하세요.';
  switch((e.data as {code?:string}|null)?.code){
    case 'MODERATION_STATE':return '다른 곳에서 이미 처리됐거나 지금 상태에서는 할 수 없는 조치예요. 새로고침해 주세요.';
    case 'NO_OPEN_REPORTS':return '기각할 미처리 신고가 없어요.';
    case 'RESTORE_SOURCE_TAKEN':return '글쓴이가 같은 추천으로 새 글을 써서 복구할 수 없어요.';
    case 'MEMO_TOO_LONG':return '메모는 500자 이하로 적어 주세요.';
    case 'ENTRY_NOT_FOUND':return '글을 찾을 수 없어요.';
    default:return '처리하지 못했어요. 다시 시도하세요.';
  }
}
