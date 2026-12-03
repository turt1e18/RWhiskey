"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// 루트 레이아웃까지 대신하는 마지막 오류 화면. 레이아웃 CSS가 없을 수 있어 스타일을 직접 둔다.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ko">
      <body style={{ margin: 0, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
        padding: "24px", background: "#2a1d14", fontFamily: "system-ui, sans-serif", boxSizing: "border-box" }}>
        <main role="alert" style={{ width: "100%", maxWidth: "420px", background: "#fdfaf3", color: "#3E2A1E",
          padding: "32px 24px", boxShadow: "0 10px 30px rgba(0,0,0,.4)", textAlign: "center" }}>
          <h1 style={{ fontFamily: "Georgia, serif", fontSize: "22px", margin: "0 0 12px" }}>잠시 문제가 생겼어요</h1>
          <p style={{ fontSize: "15px", lineHeight: 1.6, margin: "0 0 24px" }}>
            화면을 보여 드리는 중에 오류가 났습니다. 다시 시도해 보시고,
            같은 문제가 계속되면 잠시 뒤에 들러 주세요.
          </p>
          <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" onClick={reset} style={{ minHeight: "44px", padding: "0 20px", border: "none",
              background: "#3E2A1E", color: "#fdfaf3", fontSize: "15px", cursor: "pointer" }}>
              다시 시도
            </button>
            {/* 레이아웃이 깨진 상태라 Next 라우터 대신 새로 불러온다. */}
            <a href="/main" style={{ minHeight: "44px", padding: "0 20px", display: "inline-flex", alignItems: "center",
              border: "1px solid #3E2A1E", color: "#3E2A1E", fontSize: "15px", textDecoration: "none" }}>
              처음 화면으로
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
