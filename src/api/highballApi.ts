import apiClient from "./apiClient";
import type { Highball } from "@/lib/highball/match";

export const highballApi = {
  list: () => apiClient<{ items: Highball[] }>("/api/highballs", { method: "GET", timeoutMs: 10_000 }),
};
