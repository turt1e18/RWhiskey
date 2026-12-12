"use client";
import { pairingText } from '@/lib/notes/entryDraft';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useParams} from 'next/navigation';
import {ApiResponseError} from '@/api/apiClient';
import {actionLabel,availableActions,loungeModerationApi,moderationError,reasonLabel,stateLabel,type ModerationAction,type ModerationDetail} from '@/api/loungeModerationApi';
import {PaperPage} from '@/components/PaperPage';
import {PhotoGallery} from '@/app/notes/_components/NotePhotos';
import {NOTE_PHOTO_ENABLED,parsePhotos} from '@/lib/notes/notePhoto';
import {useAuthStore} from '@/store/authStore';
import {ConfirmBox} from '../../_components/ConfirmBox';

const when=(v:string)=>new Date(v).toLocaleString('ko-KR');
const btn='min-h-11 rounded-sm border px-4 text-sm font-semibold disabled:opacity-50';
/** 되돌리기 어렵거나 여러 신고를 한꺼번에 닫는 조치는 한 번 더 확인한다. */
const confirmText=(a:ModerationAction,open:number):string|null=>({
  DELETE:'글쓴이 화면에서도 사라져요. 본문·사진은 남아 있어 이 화면에서 복구할 수 있어요.',
  PURGE:'본문·사진·좋아요·신고 기록이 영구히 지워지고 되돌릴 수 없어요. 처리 기록만 남아요.',
  DISMISS:`미처리 신고 ${open}건을 기각으로 닫아요. 글은 그대로 공개돼요.`,
} as Partial<Record<ModerationAction,string>>)[a]??null;

export default function AdminLoungeReportPage(){
  const {isAuthenticated,isInitialized}=useAuthStore();
  const raw=useParams<{id:string}>().id;
  const id=/^[1-9][0-9]{0,15}$/.test(raw)?Number(raw):null;
  const [detail,setDetail]=useState<ModerationDetail|null>(null);
  const [state,setState]=useState<'loading'|'ok'|'hidden'|'missing'|'error'>('loading');
  const [memo,setMemo]=useState('');
  const [busy,setBusy]=useState(false);
  const [confirming,setConfirming]=useState<ModerationAction|null>(null);
  const [message,setMessage]=useState<{text:string;error:boolean}|null>(null);
  const messageRef=useRef<HTMLParagraphElement>(null);
  const opener=useRef<HTMLElement|null>(null);
  // 조치 뒤 버튼이 바뀌어도 포커스가 결과 문구에 남게 한다.
  useEffect(()=>{if(message)messageRef.current?.focus();},[message]);

  const load=useCallback(async()=>{
    if(id===null){setState('missing');return;}
    setState('loading');
    try{setDetail(await loungeModerationApi.detail(id));setState('ok');}
    catch(e){setState(e instanceof ApiResponseError?(e.status===403||e.status===401?'hidden':e.status===404?'missing':'error'):'error');}
  },[id]);
  useEffect(()=>{if(isAuthenticated)void load();},[isAuthenticated,load]);

  const run=async(action:ModerationAction)=>{
    if(!detail||busy)return;
    const open=detail.reports.filter(r=>!r.resolution).length;
    if(confirmText(action,open)&&confirming!==action){opener.current=document.activeElement as HTMLElement|null;setConfirming(action);setMessage(null);return;}
    setBusy(true);setMessage(null);
    try{
      setDetail(await loungeModerationApi.moderate(detail.entryId,action,memo.trim()||undefined));
      setMemo('');setMessage({text:`${actionLabel[action]} 처리했어요.`,error:false});
    }catch(e){setMessage({text:moderationError(e),error:true});}
    finally{setBusy(false);setConfirming(null);}
  };

  if(!isInitialized||(isAuthenticated&&state==='loading'))return <PaperPage title="불러오는 중"><p role="status" className="text-sm">불러오는 중…</p></PaperPage>;
  if(!isAuthenticated||state==='hidden')return <PaperPage title="페이지를 찾을 수 없어요"><p className="text-sm">주소를 다시 확인해 주세요.</p></PaperPage>;
  const back={href:'/admin/lounge-reports',label:'신고 목록'};
  if(state==='missing')return <PaperPage title="글을 찾을 수 없어요" back={back}><p className="text-sm">이미 지워졌거나 없는 글이에요.</p></PaperPage>;
  if(state==='error'||!detail)return <PaperPage title="불러오지 못했어요" back={back}>
    <button type="button" onClick={()=>void load()} className={`${btn} border-[#2d2017]`}>다시 불러오기</button></PaperPage>;

  const {entry,state:s}=detail;
  const open=detail.reports.filter(r=>!r.resolution).length;
  const actions=availableActions(detail);
  const confirmBox=(a:ModerationAction)=><ConfirmBox label={`${actionLabel[a]} 확인`} busy={busy} onConfirm={()=>void run(a)} onCancel={()=>setConfirming(null)} returnTo={opener.current}
    confirmLabel={a==='PURGE'?'되돌릴 수 없이 완전 삭제':`${actionLabel[a]} 확정`}
    className="mt-3 rounded-sm border border-red-800 bg-red-50 p-3 text-sm"
    confirmClass={`${btn} border-red-800 bg-red-800 text-white`} cancelClass={`${btn} border-[#4a3728]/40`}>
    {a==='PURGE'&&<p className="font-semibold">{entry?.whiskeyName??'이름 없음'} (글 #{detail.entryId})</p>}
    <p>{confirmText(a,open)}</p>
  </ConfirmBox>;
  return <PaperPage title={entry?.whiskeyName??`글 #${detail.entryId}`} wide back={back}>
    <p className="text-sm"><span className="font-semibold">상태</span> · {stateLabel[s]} · 글 #{detail.entryId}{entry?.publishedAt&&` · ${when(entry.publishedAt)} 공개`}</p>
    {entry&&<section aria-label="글 내용" className="mt-4 space-y-3 rounded-sm border border-[#4a3728]/25 bg-white/40 p-4 text-sm">
      {NOTE_PHOTO_ENABLED&&<PhotoGallery photos={parsePhotos(entry.photos)} name={entry.whiskeyName} onExpired={()=>void load()}/>}
      {([['주종',entry.beverageType==='COCKTAIL'?'칵테일':null],['베이스',entry.details?.base],['외관',entry.details?.appearance],['마신 곳(공개)',entry.placePublic?entry.place:null],['향',entry.nose],['맛',entry.palate],['여운',entry.finish],['함께 먹은 음식',pairingText(entry.details)],['메모',entry.memo]] as const).map(([k,v])=>v&&
        <p key={k} className="whitespace-pre-wrap break-words"><span className="font-semibold">{k}</span> · {v}</p>)}
      {!entry.details?.appearance&&!entry.nose&&!entry.palate&&!entry.finish&&!entry.memo&&!pairingText(entry.details)&&<p className="text-stone-600">적힌 내용이 없어요.</p>}
    </section>}

    <section aria-label="조치" className="mt-6">
      <h2 className="mb-2 text-base font-bold">조치</h2>
      {actions.length===0?<p className="text-sm text-stone-600">완전 삭제된 글이라 할 수 있는 조치가 없어요.</p>:<>
        <label className="block text-sm font-semibold" htmlFor="mod-memo">처리 메모 (선택, 운영자만 봄)</label>
        <textarea id="mod-memo" value={memo} onChange={e=>setMemo(e.target.value)} maxLength={500} rows={2}
          className="mt-1 w-full rounded-sm border border-[#4a3728]/40 bg-white p-2 text-sm"/>
        <div className="mt-2 flex flex-wrap gap-2">{actions.filter(a=>a!=='PURGE').map(a=><button key={a} type="button" disabled={busy||!!confirming} onClick={()=>void run(a)}
          className={`${btn} ${a==='DELETE'?'border-red-800 text-red-900':'border-[#2d2017]'}`}>{a==='HIDE'?'숨기기':actionLabel[a]}{a==='DISMISS'?` (${open}건)`:''}</button>)}</div>
        {actions.includes('HIDE')&&open>0&&<p className="mt-1 text-xs text-stone-600">숨기면 미처리 신고가 &apos;조치함&apos;으로 닫혀요.</p>}
        {confirming&&confirming!=='PURGE'&&confirmBox(confirming)}
        {actions.includes('PURGE')&&<div className="mt-6 border-t border-dashed border-red-800/40 pt-3">
          <h3 className="text-sm font-bold text-red-900">되돌릴 수 없는 조치</h3>
          <button type="button" disabled={busy||!!confirming} onClick={()=>void run('PURGE')} className={`${btn} mt-2 border-red-800 text-red-900`}>완전 삭제</button>
          {confirming==='PURGE'&&confirmBox('PURGE')}
        </div>}
      </>}
      {message&&<p ref={messageRef} tabIndex={-1} role={message.error?'alert':'status'} className={`mt-3 text-sm outline-none ${message.error?'text-red-800':''}`}>{message.text}</p>}
    </section>

    <section aria-label="신고 내역" className="mt-6">
      <h2 className="mb-2 text-base font-bold">신고 내역 {detail.reports.length}건{open>0&&` (미처리 ${open})`}</h2>
      {detail.reports.length===0?<p className="text-sm text-stone-600">{s==='PURGED'?'완전 삭제로 신고 기록도 지워졌어요.':'신고가 없어요.'}</p>
        :<ul className="space-y-1 text-sm">{detail.reports.map((r,i)=><li key={i}>{reasonLabel(r.reason)} · {when(r.createdAt)}
          <span className="text-stone-600"> · {r.resolution==='ACTIONED'?'조치함':r.resolution==='DISMISSED'?'기각':'미처리'}</span></li>)}</ul>}
    </section>

    <section aria-label="처리 기록" className="mt-6">
      <h2 className="mb-2 text-base font-bold">처리 기록</h2>
      {detail.actions.length===0?<p className="text-sm text-stone-600">아직 없어요.</p>
        :<ul className="space-y-1 text-sm">{detail.actions.map((a,i)=><li key={i}>{actionLabel[a.action]} · {when(a.createdAt)}{a.operatorName&&` · ${a.operatorName}`}
          {a.memo&&<span className="block break-words text-stone-700">“{a.memo}”</span>}</li>)}</ul>}
    </section>
  </PaperPage>;
}
