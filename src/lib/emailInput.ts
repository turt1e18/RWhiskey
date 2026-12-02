// 인증 코드 발송 전 확인. 버튼이 폼 제출이 아니라 브라우저 형식 검사를 거치지 않으므로 여기서 막는다.
// 서버(@Email)보다 조금 엄격하게 도메인의 점을 요구한다: 실제 주소는 모두 점이 있다.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export function emailInputProblem(value: string): string | null {
  const email = value.trim();
  if (!email) return "이메일을 입력해 주세요.";
  if (!EMAIL_SHAPE.test(email)) return "이메일 주소 형식을 확인해 주세요. 예: name@example.com";
  return null;
}
