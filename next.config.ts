import { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// 기본 보안 헤더(SEC-5). 스크립트를 제한하는 전체 CSP는 화면이 깨질 수 있어 넣지 않고, 다른 사이트의 iframe 삽입만 막는다.
// HSTS는 하위 도메인(API 등)에 영향을 주지 않게 includeSubDomains 를 빼 둔다.
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // 위키 그림(PLAN-WIKI-IMAGES 3-3-8): 주소를 직접 열어도 SVG 안 스크립트가 돌지 않게 하고, 이름을 바꾸는 규칙(-v2)이 있어 영구 캐시.
      // 같은 키는 뒤 규칙이 덮어쓰므로 frame-ancestors를 합친 값으로 둔다.
      {
        source: "/wiki-assets/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; script-src 'none'" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      // 그림 목록은 새 그림을 넣을 때마다 바뀐다(BE가 저장 때마다 읽음).
      { source: "/wiki-assets/wiki-figures.json", headers: [{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" }] },
    ];
  },

  async redirects() {
    return [
      {
        source: "/",
        destination: "/main",
        permanent: true
      }
    ];
  },

  async rewrites() {
    // 로컬 개발 환경에서 CORS 문제를 피하기 위한 프록시 설정
    if (process.env.NODE_ENV === "development") {
      return [
        {
          source: "/api/:path*",
          destination: "http://localhost:8080/api/:path*"
        }
      ];
    }
    return [];
  }
};

// 소스맵은 SENTRY_AUTH_TOKEN이 있는 빌드(운영)에서만 Sentry로 올리고, 공개 배포물에서는 지운다(SDK 기본값).
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  telemetry: false,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN, deleteSourcemapsAfterUpload: true },
  // 성능 추적·Replay를 쓰지 않으므로 그 코드를 번들에서 뺀다(모든 화면 첫 로딩 크기).
  bundleSizeOptimizations: { excludeDebugStatements: true, excludeTracing: true },
});
