"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import LogoutControl from "./LogoutControl";

const ITEM = "flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm hover:bg-white/10";

/** 데스크톱 상단의 계정 메뉴. 가끔 쓰는 로그아웃·탈퇴를 이름 아래에 모아 메뉴 줄을 비운다. */
export default function AccountMenu({ name, operator }: { name?: string | null; operator?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); toggle.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button ref={toggle} type="button" aria-expanded={open} aria-controls="account-menu" onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-white/90 hover:text-white">
        <span className="flex"><span className="max-w-[8rem] truncate font-bold text-[#ffb247]">{name}</span>님</span>
        <span className="sr-only"> 계정 메뉴</span>
        <ChevronDown aria-hidden="true" className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div id="account-menu" className="absolute right-0 top-full mt-2 w-60 rounded-xl border border-white/15 bg-[#1a140b] p-2 text-white/90 shadow-xl">
          {operator && <Link href="/admin/contributions" className={ITEM}>제보 확인(운영자)</Link>}
          <LogoutControl className={ITEM} />
          <Link href="/account/withdraw" className={`${ITEM} text-white/70`}>회원 탈퇴</Link>
        </div>
      )}
    </div>
  );
}
