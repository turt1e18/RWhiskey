import Link from 'next/link';

/** 운영자 화면 상단 전환: 정보 제보 ↔ 라운지 신고. */
export function AdminSwitch({active}:{active:'contributions'|'lounge'}){
  const item=(key:'contributions'|'lounge',href:string,label:string)=><Link href={href} aria-current={active===key?'page':undefined}
    className={`flex min-h-11 flex-1 items-center justify-center rounded-sm border px-3 text-sm ${active===key?'border-[#2d2017] bg-[#2d2017] font-bold text-white':'border-[#4a3728]/30 hover:border-[#2d2017]'}`}>{label}</Link>;
  return <nav aria-label="운영 메뉴" className="mb-5 flex gap-2">
    {item('contributions','/admin/contributions','위스키 정보 제보')}
    {item('lounge','/admin/lounge-reports','라운지 신고')}
  </nav>;
}
