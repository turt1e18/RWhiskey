import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import LoginRequiredModal from "@/components/LoginRequiredModal";
import { HOMEBAR_ENABLED } from "@/lib/homebar/homebar";

export const metadata: Metadata = {
  title: "내 홈바",
  description: "집에 있는 재료를 저장해 두고 지금 만들 수 있는 칵테일을 확인해 보세요.",
};

export default function HomeBarLayout({ children }: { children: ReactNode }) {
  if (!HOMEBAR_ENABLED) notFound();
  return <>{children}<LoginRequiredModal service="홈바 목록" /></>;
}
