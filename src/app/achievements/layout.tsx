import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../notes/notes.css";

export const metadata: Metadata = { title: "나의 바 기록", description: "출석과 업적, 단골 등급을 확인해 보세요." };

export default function AchievementsLayout({ children }: { children: ReactNode }) {
  return <div className="notes-route-container">{children}</div>;
}
