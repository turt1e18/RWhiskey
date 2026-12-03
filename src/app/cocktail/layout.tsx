import type { Metadata } from "next";
import type { ReactNode } from "react";
import { catalogEnabled } from "@/server/cocktailCatalog";
import { CatalogFlagProvider } from "./_components/CatalogFlag";
import LoginRequiredModal from "@/components/LoginRequiredModal";

// 플래그는 서버 환경 변수라 빌드 때 굳지 않게 요청마다 읽는다.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "칵테일 추천",
  description: "경험, 맛, 도수, 피하고 싶은 재료를 알려 주시면 조건에 맞는 칵테일과 바에서 주문하는 말, 집에서 만드는 레시피를 알려 드려요.",
};

export default function CocktailLayout({ children }: { children: ReactNode }) {
  return <CatalogFlagProvider value={catalogEnabled()}>{children}<LoginRequiredModal service="칵테일 추천" /></CatalogFlagProvider>;
}
