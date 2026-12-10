import Link from 'next/link';

type Area='contributions'|'lounge'|'wiki'|'wikiRequests';
const ITEMS:[Area,string,string][]=[['contributions','/admin/contributions','위스키 정보 제보'],['lounge','/admin/lounge-reports','라운지 신고'],
  ['wiki','/admin/wiki','위키 문서'],['wikiRequests','/admin/wiki-requests','위키 요청']];

/** 운영자 화면 상단 전환: 정보 제보 · 라운지 신고 · 위키 문서 · 위키 요청. */
export function AdminSwitch({active}:{active:Area}){
  return <nav aria-label="운영 메뉴" className="mb-5 flex flex-wrap gap-2">
    {ITEMS.map(([key,href,label])=><Link key={key} href={href} aria-current={active===key?'page':undefined}
      className={`flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-sm border px-3 text-sm ${active===key?'border-[#2d2017] bg-[#2d2017] font-bold text-white':'border-[#4a3728]/30 hover:border-[#2d2017]'}`}>{label}</Link>)}
  </nav>;
}
