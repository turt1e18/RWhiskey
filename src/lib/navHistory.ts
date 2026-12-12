// 앱이 처음 열릴 때의 방문 기록 길이. 루트(AuthProvider)에서 먼저 읽혀야 한다.
const startLength = typeof window === "undefined" ? 0 : window.history.length;

/** 앱 안에서 이전 화면이 있는가. */
export function canGoBack(): boolean {
  const exact = (window as unknown as { navigation?: { canGoBack?: boolean } }).navigation?.canGoBack;
  // shortcut: 지원하지 않는 브라우저(구형 Safari)는 길이로 짐작한다. 바로 들어온 화면에서 이동했다가
  // 브라우저 뒤로 돌아오면 앱 밖으로 나갈 수 있다. Navigation API 지원이 보편화되면 지운다.
  return exact ?? window.history.length > startLength;
}
