import type { ReactNode } from "react";
import "./wiki.css";

export default function WikiLayout({ children }: { children: ReactNode }) {
  return <div className="wk-wood">{children}</div>;
}
