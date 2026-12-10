import Link from "next/link";
import { Paper } from "@/components/wiki/WikiChrome";

// Missing, draft or archived article: requests only go to published ones (the BE says 404 too).
export default function WikiRequestNotFound() {
  return (
    <div className="wk-wood min-h-screen px-3 pb-12 pt-6 sm:px-6">
      <main id="wk-main" className="mx-auto max-w-[36rem]">
        <Paper className="mt-11">
          <div className="px-5 py-8 sm:px-8">
            <p className="text-sm text-[#5c4a39]">404</p>
            <h1 className="wk-serif mt-1 text-xl font-bold text-[#3e2a1e]">수정 요청을 보낼 문서를 찾을 수 없어요</h1>
            <p className="mt-2 text-[15px] text-[#4a3a2e]">주소가 틀렸거나, 문서가 공개 전이거나 보관된 상태예요. 공개된 문서 아래의 ‘정보 수정 요청’에서 다시 시작해 주세요.</p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <Link href="/wiki" className="inline-flex min-h-11 items-center justify-center rounded bg-[#2d2017] px-4 text-sm font-semibold text-[#f4f1ea]">위키 메인으로</Link>
              <Link href="/contribute/mine?tab=wiki" className="inline-flex min-h-11 items-center justify-center rounded border border-[#3e2a1e]/40 px-4 text-sm text-[#3e2a1e]">내 수정 요청 보기</Link>
            </div>
          </div>
        </Paper>
      </main>
    </div>
  );
}
