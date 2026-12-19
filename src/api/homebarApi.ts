import apiClient from "./apiClient";
import type { HomeBar } from "@/lib/homebar/homebar";

export const homebarApi = {
  get: () => apiClient<HomeBar>("/api/homebar", { method: "GET", timeoutMs: 10_000 }),
  /** 가진 재료 전체를 보낸 목록으로 바꾼다. */
  save: (ingredientIds: number[]) =>
    apiClient<HomeBar>("/api/homebar/items", { method: "PUT", body: JSON.stringify({ ingredientIds }), timeoutMs: 10_000 }),
};
