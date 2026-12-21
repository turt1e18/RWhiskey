import type { Metadata } from "next";
import { PaperPage } from "@/components/PaperPage";
import { NOTE_PHOTO_ENABLED } from "@/lib/notes/notePhoto";

export const metadata: Metadata = { title: "개인정보처리방침" };

// shortcut: 코드에서 확인한 실제 처리 기준으로 쓴 문안이다. 법적 검토는 받지 않았다.
const H = "font-serif text-base font-bold mt-6 mb-2";
const P = "text-sm leading-relaxed";
// 오류 추적(Sentry)은 운영 DSN을 넣었을 때만 동작한다. 실제 수집과 문안이 어긋나지 않게 같은 값으로 표시를 켠다.
const SENTRY_ENABLED = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN);

export default function PrivacyPage() {
  return (
    <PaperPage title="개인정보처리방침" wide>
      <p className={P}>데일리 바텐더(R-Whiskey, 이하 &lsquo;서비스&rsquo;)를 운영하는 운영자 박성환(이하 &lsquo;turt1e18&rsquo;)은 이용자의 개인정보를 아래와 같이 처리합니다.</p>

      <h2 className={H}>1. 수집하는 항목과 목적</h2>
      <ul className={`${P} list-disc pl-5 space-y-1`}>
        <li><strong>회원가입(필수):</strong> 이메일 주소, 비밀번호(복원할 수 없는 형태로 암호화해 저장), 닉네임 — 본인 확인, 로그인, 계정 관리</li>
        <li><strong>서비스 이용 중 입력:</strong> 추천 요청 조건(기분, 취향, 메모 등), 시음 기록·노트(마신 곳은 선택이며, 공개를 고른 경우에만 다른 이용자에게 표시), 좋아요·북마크·신고 — 추천과 기록 기능 제공</li>
        {NOTE_PHOTO_ENABLED && <li><strong>시음 기록 사진(선택):</strong> 이용자가 올린 사진(기록당 최대 3장) — 시음 기록에 사진 첨부, 공개한 기록은 라운지에 표시. 올릴 때 촬영 위치 등 사진 속 부가 정보는 지우고 크기를 줄여 저장합니다.</li>}
        <li><strong>위스키 정보 알려주기:</strong> 알려준 항목과 내용, 출처 종류·출처 주소, 덧붙인 말, 추가 정보 요청에 대한 답변 — 위스키 정보 확인과 반영</li>
        <li><strong>위키 수정 요청:</strong> 요청한 문서와 위치, 잘못된 점·지금 적힌 내용·고칠 내용, 근거 자료 주소, 추가 정보 요청에 대한 답변 — 위키 문서 확인과 수정</li>
        <li><strong>내 홈바(선택):</strong> 가지고 있다고 고른 칵테일 재료, 직접 적은 술 이름과 종류 — 만들 수 있는 칵테일 찾기와 추천. 다른 이용자에게 보이지 않습니다.</li>
        <li><strong>자동 생성:</strong> 로그인 유지를 위한 세션 쿠키, 서버 접속 기록(호스팅 업체 기록 포함) — 보안과 장애 대응</li>
        <li><strong>자동 생성(출석·업적):</strong> 로그인해 이용한 날짜(하루 한 번)와 받은 업적·받은 시각 — 출석과 업적 기능 제공. 업적은 이미 남긴 기록(노트·추천·좋아요 등)을 세어 정하며, 업적별 달성 비율은 개인을 알 수 없는 전체 비율로만 보여 줍니다.</li>
        {SENTRY_ENABLED && <li><strong>자동 생성(오류 정보):</strong> 화면이나 서버에서 오류가 났을 때 오류 내용, 오류가 난 화면 주소(기록 번호 등 식별 값은 지움), 브라우저·운영체제 종류, 서비스 버전, 대략적인 위치(국가·지역·도시, 접속 IP로 추정) — 오류 확인과 수정. 이메일·닉네임·입력한 내용·쿠키는 보내지 않고 IP 주소 자체는 저장하지 않습니다.</li>}
        <li><strong>자동 생성(일시):</strong> 접속 IP 주소 — 로그인·인증 코드 시도 횟수 제한. 15분~24시간 뒤 자동으로 지워집니다.</li>
      </ul>
      <p className={`${P} mt-2`}>가입 화면의 선택 동의 항목(연령대·성별 등)은 현재 수집하지 않습니다.</p>

      <h2 className={H}>2. 보유 기간과 파기</h2>
      <ul className={`${P} list-disc pl-5 space-y-1`}>
        <li>회원 탈퇴 시 이메일·닉네임·비밀번호를 즉시 식별할 수 없는 값으로 바꾸고, 공개했던 글과 노트는 다른 이용자에게 보이지 않게 하며, 확인 중인 정보 제보는 취소합니다.</li>
        <li>시음 기록·노트, 추천 요청과 결과, 피드백, 취향 정보, 좋아요·북마크·신고, 홈바에 저장한 재료와 술, 방문 날짜·업적 등 이용 기록은 부정 이용 방지와 분쟁 대응을 위해 탈퇴일로부터 30일 동안 보관한 뒤 지웁니다. 이 기간에는 서비스에서 열람할 수 없습니다.</li>
        {NOTE_PHOTO_ENABLED && <li>시음 기록 사진은 이용자가 사진이나 기록을 지우면 바로 지우고, 탈퇴한 경우 다른 이용 기록과 함께 30일 뒤 지웁니다.</li>}
        <li>위스키 정보 제보와 위키 수정 요청은 위스키 정보·위키 문서에 반영된 내용과 운영자 처리 이력을 남기고, 이용자가 쓴 내용·덧붙인 말·출처 주소·답변은 탈퇴 30일 뒤 함께 지웁니다. 탈퇴할 때 처리 중인 요청은 취소합니다.</li>
        <li>필수 동의(만 19세 이상 확인 포함) 일시와 약관 버전은 동의 증빙을 위해 식별 정보를 지운 계정 기록과 함께 보관합니다.</li>
        <li>이메일 인증 코드는 5분, 인증 완료 표시는 30분 뒤 자동으로 지워집니다.</li>
        {SENTRY_ENABLED && <li>오류 정보는 오류 추적 서비스(Sentry)에 30일 동안 보관된 뒤 자동으로 지워집니다.</li>}
        <li>관계 법령이 보존을 요구하는 기록은 그 기간 동안만 보관합니다.</li>
      </ul>

      <h2 className={H}>3. 처리 위탁과 국외 이전</h2>
      <p className={P}>서비스 운영을 위해 아래 업체에 처리를 맡깁니다. 업체 서버가 국외(주로 미국)에 있어 정보가 국외로 전송될 수 있습니다.</p>
      <ul className={`${P} list-disc pl-5 space-y-1 mt-2`}>
        <li><strong>Google (Gemini API):</strong> 추천 요청 조건 — AI 추천 생성. 이메일·닉네임은 보내지 않습니다.</li>
        <li><strong>Google (검색 API):</strong> 추천된 위스키·칵테일 이름 — 사진 검색</li>
        <li><strong>Resend:</strong> 이메일 주소 — 인증 코드 메일 발송</li>
        <li><strong>Vercel, Railway:</strong> 화면·서버·데이터베이스 호스팅. Vercel은 쿠키 없이 방문 통계(방문한 화면, 유입 경로, 기기·브라우저 종류, 국가)를 집계합니다.</li>
        {NOTE_PHOTO_ENABLED && <li><strong>Cloudflare (R2):</strong> 시음 기록 사진 — 사진 파일 보관(비공개 저장소, 짧은 기한의 주소로만 표시)</li>}
        {SENTRY_ENABLED && <li><strong>Sentry (Functional Software, Inc., 미국):</strong> 오류 정보 — 서비스 오류 확인과 수정. 오류가 날 때 네트워크로 전송하며 30일 보관합니다. 광고 차단 기능 등으로 전송을 막아도 서비스 이용에는 지장이 없습니다.</li>}
        <li><strong>Slack:</strong> 서버 오류·처리 실패 알림(개인정보 없이 오류 번호·원인 분류·실패 종류와 건수만 전송)</li>
      </ul>

      <h2 className={H}>4. 이용자의 권리</h2>
      <p className={P}>이용자는 언제든 메인 화면의 &lsquo;회원 탈퇴&rsquo;에서 탈퇴해 개인정보 처리를 멈출 수 있습니다. 열람·정정·삭제 요청은 아래 문의처로 할 수 있습니다.</p>

      <h2 className={H}>5. 안전성 확보 조치</h2>
      <p className={P}>비밀번호 암호화 저장, 전송 구간 암호화(HTTPS), 로그인·인증 시도 횟수 제한, 비밀번호 변경 시 다른 기기 로그아웃을 적용합니다.</p>

      <h2 className={H}>6. 문의처와 시행일</h2>
      <ul className={`${P} list-disc pl-5 space-y-1`}>
        <li><strong>개인정보 보호 책임자:</strong> 운영자 박성환(turt1e18)</li>
        <li><strong>문의처:</strong> <a href="mailto:parksh1811@gmail.com" className="underline">parksh1811@gmail.com</a></li>
        <li><strong>시행일:</strong> 2026년 12월 1일</li>
      </ul>
    </PaperPage>
  );
}
