import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry";

export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // 서버 요청마다 1분 단위로 보내는 세션 집계도 끈다. 오류가 날 때만 전송한다.
    Sentry.init({
      ...sentryOptions,
      integrations: (defaults) => [
        ...sentryOptions.integrations(defaults).filter((i) => i.name !== "Http"),
        Sentry.httpIntegration({ sessions: false }),
      ],
    });
  } else {
    Sentry.init(sentryOptions);
  }
}

// 서버 컴포넌트·라우트 핸들러(/api/gemini 등)에서 처리되지 않은 오류.
export const onRequestError = Sentry.captureRequestError;
