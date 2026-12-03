import type { Metadata } from "next";
import localFont from "next/font/local";
import { Parisienne } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { Toaster } from "sonner";
import "@/app/globals.css";
import AuthProvider from "@/components/AuthProvider";
import QueuedOrderChip from "@/components/recommendations/QueuedOrderChip";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900"
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900"
});

const kyobo = localFont({
  src: "./fonts/KyoboHandwriting2024psw.woff2",
  variable: "--font-kyobo"
});

const parisienne = Parisienne({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-parisienne"
});

const SITE_JSON_LD = { "@context": "https://schema.org", "@type": "WebSite", name: "데일리 바텐더", url: "https://turt1e18.work" };

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NODE_ENV === "production"
      ? "https://turt1e18.work" // 운영 대표 주소(www는 여기로 넘어감)
      : "http://localhost:3000"
  ),
  title: {
    template: "%s | 데일리 바텐더",
    default: "데일리 바텐더 | 하루 한잔을 추천받는 서비스"
  },
  description: "하루를 장식할 한잔에 대해 고민이 생기면 이용해보세요.",
  // 화면마다 자기 주소를 대표 주소로 알린다(쿼리·www 중복 방지).
  alternates: { canonical: "./" },
  // 네이버 서치어드바이저 소유 확인(공개 값).
  verification: { other: { "naver-site-verification": "4321c03d8e6ab910b4ffed7ef4effe5c871ba0cb" } },
  openGraph: {
    siteName: "데일리 바텐더",
    images: {
      url: "/doom.png"
    }
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="dark">
      <head>
        <meta name="color-scheme" content="dark" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- the root layout covers every page; this rule targets pages/_document */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&family=Noto+Serif+KR:wght@500;700&family=Cormorant+Garamond:wght@400;500;600;700&display=swap" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css" />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_JSON_LD) }} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${kyobo.variable} ${parisienne.variable} antialiased dark bg-neutral-900 text-white`}
      >
        <AuthProvider>
          {children}
          <QueuedOrderChip />
          <Toaster theme="dark" position="top-center" richColors />
          <Analytics />
        </AuthProvider>
      </body>
    </html>
  );
}
