import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  description: "날씨와 기분, 취향을 고르면 오늘 마실 위스키와 칵테일을 바텐더처럼 골라 드려요.",
};

export default function MainLayout({ children }: Readonly<{ children: ReactNode }>) {
  return children;
}
