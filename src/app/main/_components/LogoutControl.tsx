"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAuthStore } from "@/store/authStore";

/** Logout with an in-page confirm step. Native confirm() is dismissed at once in some embedded browsers, which silently cancels the logout. */
export default function LogoutControl({ className, onDone }: {
  className: string; onDone?: () => void;
}) {
  const logout = useAuthStore((s) => s.logout);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!asking) {
    return <button type="button" onClick={() => setAsking(true)} className={className}>로그아웃</button>;
  }

  const confirmLogout = async () => {
    setBusy(true);
    await logout(); // clears the session even when the request fails, so there is no error branch to show
    toast.success("로그아웃했어요.");
    onDone?.();
  };

  return (
    <div role="group" aria-label="로그아웃 확인" className="flex flex-col gap-2">
      <span className="text-center text-sm text-white/80">로그아웃할까요?</span>
      <button type="button" autoFocus disabled={busy} onClick={() => void confirmLogout()}
        className="w-full py-3 rounded-xl bg-[#ffb247] text-sm font-bold text-[#1a140b] disabled:opacity-60">
        {busy ? "로그아웃 중…" : "로그아웃"}
      </button>
      <button type="button" disabled={busy} onClick={() => setAsking(false)}
        className="w-full py-3 rounded-xl border border-white/20 text-sm text-white/80">
        취소
      </button>
    </div>
  );
}
