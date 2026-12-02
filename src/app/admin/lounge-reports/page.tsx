"use client";
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {ApiResponseError} from '@/api/apiClient';
import {actionLabel,loungeModerationApi,reasonLabel,stateLabel,type ModerationReportItem} from '@/api/loungeModerationApi';
import {PaperPage} from '@/components/PaperPage';
import {useAuthStore} from '@/store/authStore';
import {AdminSwitch} from '../_components/AdminSwitch';

const tabs=[{value:'open',label:'처리할 신고'},{value:'handled',label:'최근 처리한 글'}] as const;

/** 라운지 신고 목록(운영자). 403은 제보 화면과 같이 "찾을 수 없음"으로 보인다. */
export default function AdminLoungeReportsPage(){
  const {isAuthenticated,isInitialized}=useAuthStore();
  const [tab,setTab]=useState<'open'|'handled'>('open');
  const [list,setList]=useState<ModerationReportItem[]|null>(null);
  const [state,setState]=useState<'ok'|'hidden'|'error'>('ok');
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    if(!isAuthenticated)return;
    setList(null);setState('ok');
    loungeModerationApi.list(tab).then(setList)
      .catch(e=>setState(e instanceof ApiResponseError&&(e.status===403||e.status===401)?'hidden':'error'));
  },[tab,isAuthenticated,reload]);

  if(!isInitialized)return <PaperPage title="불러오는 중"><p role="status" className="text-sm">불러오는 중…</p></PaperPage>;
  if(!isAuthenticated||state==='hidden')return <PaperPage title="페이지를 찾을 수 없어요"><p className="text-sm">주소를 다시 확인해 주세요.</p></PaperPage>;
  return <PaperPage title="라운지 신고" wide back={{href:'/main',label:'Home'}}>
    <AdminSwitch active="lounge"/>
    <div role="tablist" aria-label="보기" className="flex flex-wrap gap-2">{tabs.map(t=><button key={t.value} role="tab" aria-selected={tab===t.value}
      onClick={()=>setTab(t.value)} className={`min-h-11 rounded-sm border px-3 text-[13px] ${tab===t.value?'border-[#2d2017] bg-[#4a3728]/10 font-bold':'border-[#4a3728]/30'}`}>{t.label}</button>)}</div>
    {state==='error'&&<p role="alert" className="mt-4 text-sm text-red-800">불러오지 못했어요. <button type="button" onClick={()=>setReload(n=>n+1)} className="min-h-11 font-bold underline">다시 불러오기</button></p>}
    {!list&&state==='ok'&&<p role="status" className="mt-4 text-sm">불러오는 중…</p>}
    {list&&list.length===0&&<p className="mt-4 text-sm">{tab==='open'?'처리할 신고가 없어요.':'아직 처리한 글이 없어요.'}</p>}
    {list&&list.length>0&&<ul className="mt-4 flex flex-col gap-2">{list.map(r=><li key={r.entryId}>
      <Link href={`/admin/lounge-reports/${r.entryId}`} className="flex min-h-11 flex-col gap-0.5 rounded-sm border border-[#4a3728]/25 bg-white/40 p-3 hover:border-[#2d2017]">
        <span className="text-sm font-semibold">{r.whiskeyName??`글 #${r.entryId}`} <span className="font-normal text-stone-600">· {stateLabel[r.state]}</span></span>
        {r.memoPreview&&<span className="truncate text-xs text-stone-700">{r.memoPreview}</span>}
        {r.openReports>0&&<span className="text-xs text-red-900">미처리 신고 {r.openReports}건 · {Object.entries(r.reasons).map(([k,n])=>`${reasonLabel(k)} ${n}`).join(', ')}</span>}
        <span className="text-xs text-stone-600">{r.lastReportedAt&&`최근 신고 ${new Date(r.lastReportedAt).toLocaleString('ko-KR')}`}
          {r.lastAction&&r.lastActionAt&&`${r.lastReportedAt?' · ':''}${actionLabel[r.lastAction]} ${new Date(r.lastActionAt).toLocaleString('ko-KR')}`}</span>
      </Link></li>)}</ul>}
  </PaperPage>;
}
