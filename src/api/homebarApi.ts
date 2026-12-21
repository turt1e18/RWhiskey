import apiClient from "./apiClient";
import type { Bottle, HomeBar } from "@/lib/homebar/homebar";

export const homebarApi = {
  get: () => apiClient<HomeBar>("/api/homebar", { method: "GET", timeoutMs: 10_000 }),
  /** 가진 재료와 직접 적은 술 전체를 보낸 목록으로 바꾼다. */
  save: (ingredientIds: number[], bottles: Bottle[]) =>
    apiClient<HomeBar>("/api/homebar/items", { method: "PUT", body: JSON.stringify({ ingredientIds, bottles }), timeoutMs: 10_000 }),
};
