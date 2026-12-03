import type { Metadata } from "next";
import type { ReactNode } from "react";

// /home 은 /main 과 같은 화면이다. 검색에는 /main 하나만 대표로 알린다.
export const metadata: Metadata = {
  alternates: { canonical: "/main" },
};

export default function HomeLayout({ children }: Readonly<{ children: ReactNode }>) {
  return children;
}
