"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { canGoBack } from "@/lib/navHistory";

/** "뒤로" = 왔던 곳. 주소로 바로 들어왔으면 fallback. 새로 쌓지 않고 바꿔서 브라우저 뒤로가 왕복하지 않게 한다. */
export function useBack(fallback: string) {
  const router = useRouter();
  const [hasHistory, setHasHistory] = useState(false);
  useEffect(() => setHasHistory(canGoBack()), []);
  const back = useCallback(() => { if (canGoBack()) router.back(); else router.replace(fallback); }, [router, fallback]);
  return { back, hasHistory };
}
