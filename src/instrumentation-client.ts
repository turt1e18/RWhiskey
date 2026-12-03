import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry";

// 화면 녹화(Replay)·피드백·성능 추적은 넣지 않는다.
Sentry.init(sentryOptions);
