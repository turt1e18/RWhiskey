"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { Paper, SkipLink, TextLink, WikiHeader } from "@/components/wiki/WikiChrome";

// Wiki pages throw when the BE is down or the wiki is switched off (503); keep the reader inside the wiki instead of the global error screen.
export default function WikiError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return (
    <>
      <SkipLink />
      <WikiHeader search={false} />
      <main id="wk-main" className="mx-auto max-w-[860px] px-4 py-8 md:px-6">
        <Paper>
          <div role="alert" className="px-5 py-10 sm:px-10">
            <h1 className="wk-serif text-2xl font-bold text-[#3e2a1e]">위키를 잠시 불러오지 못했어요</h1>
            <p className="mt-2 text-[15px] text-[#4a3a2e]">점검 중이거나 연결이 잠시 불안정해요. 잠시 뒤 다시 시도해 주세요. 그동안 위스키·칵테일 추천은 그대로 쓸 수 있어요.</p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
              <button type="button" onClick={reset} className="min-h-11 rounded bg-[#2d2017] px-5 text-sm font-semibold text-[#f4f1ea]">다시 시도</button>
              <TextLink href="/wiki" className="min-h-11 text-sm">위키 메인</TextLink>
              <TextLink href="/main" className="min-h-11 text-sm">위스키 추천 받기</TextLink>
              <TextLink href="/cocktail" className="min-h-11 text-sm">칵테일 추천 받기</TextLink>
            </div>
          </div>
        </Paper>
      </main>
    </>
  );
}
