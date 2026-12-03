import type { Metadata } from "next";
import type { ReactNode } from "react";
import LoginRequiredModal from "@/components/LoginRequiredModal";

export const metadata: Metadata = {
  title: "위스키 추천",
  description: "오늘의 날씨와 기분, 선호하는 도수를 고르면 하루에 어울리는 위스키를 추천해 드려요.",
};

export default function MoodLayout({ children }: { children: ReactNode }) {
  return <>{children}<LoginRequiredModal service="위스키 추천" /></>;
}
