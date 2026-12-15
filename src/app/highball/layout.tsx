import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import LoginRequiredModal from "@/components/LoginRequiredModal";

export const metadata: Metadata = {
  title: "하이볼",
  description: "지금 가진 술과 부재료로 만들 수 있는 하이볼을 확인해 보세요.",
};

export default function HighballLayout({ children }: { children: ReactNode }) {
  if (process.env.NEXT_PUBLIC_HIGHBALL_ENABLED !== "true") notFound();
  return <>{children}<LoginRequiredModal service="하이볼" /></>;
}
