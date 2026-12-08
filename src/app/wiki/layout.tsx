import type { ReactNode } from "react";
import { SkipLink } from "@/components/wiki/WikiChrome";
import "./wiki.css";

// SkipLink lives here, not in each page: after a link click Next.js focuses the first element of the new page,
// and WebKit shows that focus as focus-visible, so a page-level skip link popped up on every tap.
export default function WikiLayout({ children }: { children: ReactNode }) {
  return <div className="wk-wood"><SkipLink />{children}</div>;
}
