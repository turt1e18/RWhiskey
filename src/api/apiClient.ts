/**
 * 브라우저 쿠키에서 특정 이름의 값을 가져오는 유틸리티
 */
function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(';').shift();
}

/**
 * 백엔드 서버의 기본 URL 설정
 */
const BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || '';

/**
 * 개발 환경 여부 확인
 */
const IS_DEV = process.env.NODE_ENV !== 'production';

/** 상태를 바꾸는 요청이 성공했을 때 창에 보내는 이벤트 이름. */
export const MUTATED_EVENT = 'rw:api-mutated';

export class ApiResponseError extends Error {
  constructor(public readonly status: number, public readonly data: unknown, message: string) {
    super(message);
    this.name = 'ApiResponseError';
  }
}

/**
 * Native Fetch API를 사용한 공통 HTTP 요청 함수 (운영 보안 스펙 준수)
 * @param endpoint - API 엔드포인트 경로
 * @param options - Fetch API 옵션
 */
async function apiClient<T>(endpoint: string, options: RequestInit & { timeoutMs?: number; emptyBodyAsNull?: boolean } = {}): Promise<T> {
  const url = endpoint.startsWith('http') ? endpoint : `${BASE_URL}${endpoint}`;
  
  const headers = new Headers(options.headers);
  // FormData(사진 업로드)는 브라우저가 경계값을 붙인 multipart 헤더를 직접 정한다.
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  /**
   * [CSRF 방어] 
   * POST, PUT, DELETE 등 상태 변경 요청 시 브라우저 쿠키에서 XSRF-TOKEN을 읽어 
   * X-XSRF-TOKEN 헤더에 수동으로 포함
   */
  const method = options.method?.toUpperCase() || 'GET';
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  if (isMutation) {
    const csrfToken = getCookie('XSRF-TOKEN');
    
    if (csrfToken) {
      headers.set('X-XSRF-TOKEN', csrfToken);
    }
  }

  const controller = options.timeoutMs ? new AbortController() : null;
  let timedOut = false;
  const stop = () => controller?.abort();
  if (options.signal?.aborted) stop();
  options.signal?.addEventListener("abort", stop, { once: true });
  const timer = options.timeoutMs ? setTimeout(() => { timedOut = true; stop(); }, options.timeoutMs) : null;
  const fetchOptions = { ...options };
  delete fetchOptions.timeoutMs;
  delete fetchOptions.emptyBodyAsNull;
  const config: RequestInit = {
    ...fetchOptions,
    ...(controller && { signal: controller.signal }),
    headers,
    /**
     * [인증 보안 핵심]
     * credentials: 'include' 옵션이 있어야 실서버 통신 시
     * 브라우저가 세션 쿠키(JSESSIONID)를 자동으로 포함
     */
    credentials: 'include',
  };

  if (IS_DEV) {
    console.log(`[API Request] ${method} ${url}`);
  }

  try {
    const response = await fetch(url, config);

    if (IS_DEV) {
      console.log(`[API Response] ${response.status} ${url}`);
    }

    // 업적 동기화가 기록 변경(노트·좋아요·추천 저장 등)을 듣는다. 로그인·업적 요청 자체는 알리지 않는다.
    if (response.ok && isMutation && typeof window !== 'undefined' && !/^\/api\/(auth|achievements)\//.test(endpoint)) {
      window.dispatchEvent(new Event(MUTATED_EVENT));
    }

    // 204 No Content 처리
    if (response.status === 204) {
      return (options.emptyBodyAsNull ? null : {}) as T;
    }

    // 에러 상태 처리
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errorMessage = errorData.message || `API Error: ${response.status}`;
      
      if (IS_DEV) {
        console.error(`[API Error] ${response.status} ${url}`);
      }
      throw new ApiResponseError(response.status, errorData, errorMessage);
    }

    // Nullable read endpoints can return 200 without a body when no record exists.
    if (options.emptyBodyAsNull) {
      const text = await response.text();
      return text.trim() === '' ? null as T : JSON.parse(text) as T;
    }
    return await response.json();
  } catch (error) {
    if (IS_DEV && !(error instanceof ApiResponseError)) {
      console.error(`[Network Error] ${url}`);
    }
    if (timedOut) throw new ApiRequestTimeout();
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    options.signal?.removeEventListener("abort", stop);
  }
}

export class ApiRequestTimeout extends Error {
  constructor() { super("REQUEST_DEADLINE_EXCEEDED"); this.name = "ApiRequestTimeout"; }
}

export function jsonRequestHeaders(): Record<string, string> {
  const token = getCookie("XSRF-TOKEN");
  return { "Content-Type": "application/json", ...(token ? { "X-XSRF-TOKEN": token } : {}) };
}

export default apiClient;
