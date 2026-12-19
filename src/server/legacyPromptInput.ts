// SEC-009: 프롬프트에 그대로 들어가는 값은 화면이 보내는 범위(선택지·글자 수)로만 받는다.
// 범위를 벗어나면 접수(횟수 차감) 전에 400으로 거절한다. 길이 상한은 화면 입력 제한보다 약간 넉넉하다.
const LEVELS = ["beginner", "experienced", "home_bar"];
const STRENGTHS = ["light", "medium", "strong"];
export const MAIN_TASTE_TAGS = ["sweet", "spicy", "smoke"];

// 줄바꿈·탭 외의 제어 문자는 받지 않는다.
const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const optionalText = (v: unknown, max: number) => v == null || text(v, max);
const list = (v: unknown, items: number, max: number) =>
  v == null || (Array.isArray(v) && v.length <= items && v.every((s) => text(s, max) && (s as string).trim() !== ""));

export function validLegacyPromptInput(input: Record<string, unknown>): boolean {
  if (input.type === 0) return input.mainTasteTag == null || MAIN_TASTE_TAGS.includes(input.mainTasteTag as string);
  if (input.type !== 1) return true;
  const d = input.data as Record<string, unknown>;
  return LEVELS.includes(d.experienceLevel as string) &&
    (d.isNonAlcoholic == null || typeof d.isNonAlcoholic === "boolean") &&
    (d.homeBarOnly == null || typeof d.homeBarOnly === "boolean") &&
    (d.carbonation == null || typeof d.carbonation === "boolean") &&
    (d.strength == null || STRENGTHS.includes(d.strength as string)) &&
    list(d.preferredTaste, 10, 30) && list(d.dislikes, 10, 40) &&
    optionalText(d.currentMood, 100) && optionalText(d.baseSpirit, 100) &&
    (d.excludeIds == null || (Array.isArray(d.excludeIds) && d.excludeIds.length <= 100 &&
      d.excludeIds.every((id) => Number.isInteger(id) && (id as number) > 0)));
}
