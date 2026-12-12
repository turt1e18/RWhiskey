import { Suspense } from "react";
import { CalendarHome } from "../_components/CalendarHome";

export default function MinePage() {
  return <Suspense fallback={null}><CalendarHome /></Suspense>;
}
