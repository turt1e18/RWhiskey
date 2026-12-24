/** 가진 술·부재료로 만들 수 있는 하이볼을 고른다. 서버를 다시 부르지 않는 순수 함수다. */
export type HighballIngredient = { name: string; amountText: string; optional: boolean; pickGroup: string | null; allergenTags: string[] };
export type Verification = "CHECKED" | "PARTIAL" | "COMPOSITION" | "UNCHECKED";
export type Highball = {
  id: number; nameKo: string; baseSpirit: string; abvPercent: number; verification: Verification; sourceUrl: string | null;
  tasteTags: string[]; methodSteps: string[]; ingredients: HighballIngredient[];
};
export type Avoid = "PEACH" | "NUT" | "CITRUS";
export type Selection = { liquors: string[]; mixers: string[]; brands: string[]; avoid: Avoid[] };

export const LIQUORS: Record<string, string> = {
  WHISKY: "위스키", SOJU: "소주", GIN: "진", VODKA: "보드카", RUM: "럼", TEQUILA: "데킬라", COGNAC: "코냑", HWAYO: "화요", YEONTAI: "연태고량주",
  MALIBU: "말리부", AMARETTO: "아마레토·디사론노", CAMPARI: "캄파리", CASSIS: "카시스", JAGER: "예거마이스터", KAHLUA: "깔루아", FERNET: "페르넷", PEACH_LIQUEUR: "복숭아 리큐르",
};
export const MIXER_GROUPS: { title: string; groups: Record<string, string> }[] = [
  { title: "탄산음료", groups: { SODA: "탄산수(소다수)", TONIC: "토닉 워터", GINGER_ALE: "진저 에일", GINGER_BEER: "진저비어", COLA: "콜라", CIDER: "사이다", GRAPEFRUIT_SODA: "자몽 소다" } },
  { title: "레몬·라임·주스", groups: { LEMON_JUICE: "레몬·레몬즙", LIME_JUICE: "라임즙", ORANGE_JUICE: "오렌지 주스", GRAPEFRUIT_JUICE: "자몽 주스", CRANBERRY_JUICE: "크랜베리 주스", APPLE_JUICE: "사과 주스", PINEAPPLE_JUICE: "파인애플 주스", LYCHEE_JUICE: "리치 주스" } },
  { title: "과일·채소·기타", groups: { CUCUMBER: "오이", TOMATO: "토마토", PERILLA: "깻잎", PEACH_FRUIT: "복숭아", STRAWBERRY: "딸기", MELON: "멜론", CALPIS: "칼피스", VINEGAR: "사과식초" } },
  { title: "청·시럽·차", groups: { YUJA: "유자청", MAESIL: "매실청", CHEONGGYUL: "청귤청", OMIJA: "오미자청", HONEY: "허니 시럽", SUGAR_SYRUP: "설탕 시럽", EARL_GREY: "얼그레이 시럽", PEACH_SYRUP: "복숭아 시럽", ELDERFLOWER: "엘더플라워 코디얼", GREEN_TEA: "녹차", BLACK_TEA: "홍차", OOLONG: "우롱차", HIBISCUS_TEA: "히비스커스 차", COFFEE: "아이스커피" } },
];
export const MIXERS: Record<string, string> = Object.assign({}, ...MIXER_GROUPS.map(g => g.groups));
export const AVOID: Record<Avoid, string> = { PEACH: "복숭아", NUT: "견과류", CITRUS: "감귤류" };
export const VERIFICATION_LABEL: Record<Verification, string> = { CHECKED: "출처 확인", PARTIAL: "일부 확인", COMPOSITION: "구성만 확인", UNCHECKED: "미확인" };
const ALLERGEN_LABEL: Record<string, string> = { PEACH: "복숭아", NUT: "견과류", CITRUS: "감귤류", COCONUT: "코코넛", DAIRY: "유제품", EGG: "계란", MINT: "민트", CINNAMON: "계피", WHEAT: "밀" };
const RANK: Record<Verification, number> = { CHECKED: 0, PARTIAL: 1, COMPOSITION: 2, UNCHECKED: 3 };
const FIZZ = ["SODA", "TONIC", "GINGER_ALE", "GINGER_BEER", "COLA", "CIDER", "GRAPEFRUIT_SODA"];
const PLAIN = new Set(["SODA", "TONIC"]);
/** 상표가 아닌 위스키 이름. 이 밖의 위스키 묶음 재료를 상표 선택지로 보여 준다. */
const GENERIC_WHISKY = ["위스키", "버번 위스키", "스카치 위스키", "아이리시 위스키"];

export const emptySelection = (): Selection => ({ liquors: [], mixers: [], brands: [], avoid: [] });
const required = (h: Highball) => h.ingredients.filter(i => !i.optional);
const tags = (h: Highball) => new Set(required(h).flatMap(i => i.allergenTags));

export function brandsOf(all: Highball[]): string[] {
  return [...new Set(all.flatMap(h => required(h)).filter(i => i.pickGroup === "WHISKY" && !GENERIC_WHISKY.includes(i.name)).map(i => i.name))].sort();
}

/** 특정 위스키 상표를 쓰는 레시피. 가진 위스키로 대신 만들 수 있다는 안내를 붙일 때 쓴다. */
export const isBrandRecipe = (h: Highball) => required(h).some(i => i.pickGroup === "WHISKY" && !GENERIC_WHISKY.includes(i.name));

function avoided(h: Highball, avoid: Avoid[]) {
  const t = tags(h);
  // 성분을 확인 못 한 리큐르는 견과·복숭아를 피하는 사람에게 보여 주지 않는다.
  return avoid.some(a => t.has(a)) || (t.has("UNVERIFIED") && avoid.some(a => a === "NUT" || a === "PEACH"));
}

export function match(all: Highball[], sel: Selection): { ready: Highball[]; oneMore: { group: string; recipes: Highball[] }[] } {
  const ready: Highball[] = [];
  const missing = new Map<string, Highball[]>();
  for (const h of all) {
    if (avoided(h, sel.avoid)) continue;
    const need = required(h).map(i => i.pickGroup ?? "");
    const liquors = need.filter(g => g in LIQUORS);
    if (!liquors.length || !liquors.every(g => sel.liquors.includes(g))) continue;
    const lack = [...new Set(need.filter(g => !(g in LIQUORS) && !sel.mixers.includes(g)))];
    if (!sel.mixers.length || !lack.length) ready.push(h);
    else if (lack.length === 1) missing.set(lack[0], [...(missing.get(lack[0]) ?? []), h]);
  }
  // 고른 상표 → 상표 없는 레시피 → 고르지 않은 상표 순. 안 가진 술이 첫 추천이 되지 않게 한다.
  const branded = new Set(brandsOf(all));
  const brand = (h: Highball) => {
    const names = required(h).map(i => i.name);
    return names.some(n => sel.brands.includes(n)) ? 0 : names.some(n => branded.has(n)) ? 2 : 1;
  };
  // 상표 다음으로는 소다·토닉만 쓰는 '기본' 하이볼을 맛 변형(우롱차 등)보다 앞에 둔다.
  const classic = (h: Highball) => required(h).every(i => (i.pickGroup ?? "") in LIQUORS || PLAIN.has(i.pickGroup ?? "")) ? 0 : 1;
  const order = (a: Highball, b: Highball) =>
    brand(a) - brand(b) || classic(a) - classic(b) || RANK[a.verification] - RANK[b.verification] || required(a).length - required(b).length || a.nameKo.localeCompare(b.nameKo, "ko");
  return {
    ready: ready.sort(order),
    oneMore: [...missing].map(([group, recipes]) => ({ group, recipes: recipes.sort(order) })).sort((a, b) => b.recipes.length - a.recipes.length),
  };
}

const ml = (i: HighballIngredient) => { const m = /^(\d+(?:\.\d+)?)ml$/.exec(i.amountText); return m ? Number(m[1]) : null; };

function pair(h: Highball) {
  const need = required(h);
  if (need.length !== 2) return null;
  const spirit = need.find(i => (i.pickGroup ?? "") in LIQUORS);
  const mixer = need.find(i => FIZZ.includes(i.pickGroup ?? ""));
  const spiritMl = spirit && ml(spirit), mixerMl = mixer && ml(mixer);
  // 술이 60ml를 넘으면 배수로 늘린 탄산이 잔에 안 들어간다.
  return spiritMl && spiritMl <= 60 && mixerMl ? { spiritMl, mixerMl } : null;
}

export const canAdjust = (h: Highball) => pair(h) !== null;

export function adjust(h: Highball, ratio: 2 | 3 | 4) {
  const p = pair(h)!;
  const mixerMl = p.spiritMl * ratio;
  return { spiritMl: p.spiritMl, mixerMl, abvPercent: Math.round(h.abvPercent * (p.spiritMl + p.mixerMl) / (p.spiritMl + mixerMl)) };
}

export function allergenLabel(h: Highball): string {
  const t = tags(h);
  const names = [...t].flatMap(x => ALLERGEN_LABEL[x] ?? []);
  if (t.has("UNVERIFIED")) names.push("성분 미확인");
  return names.join(", ") || "없음";
}

export type Taste = "CLEAN" | "SWEET" | "SOUR" | "ANY";
export const TASTES: Record<Taste, string> = { CLEAN: "깔끔하게", SWEET: "달콤하게", SOUR: "상큼하게", ANY: "아무거나" };

export function matchesTaste(h: Highball, taste: Taste): boolean {
  const t = h.tasteTags;
  if (taste === "CLEAN") return (t.includes("DRY") || t.includes("BITTER")) && !t.includes("SWEET");
  return taste === "ANY" || t.includes(taste);
}

/** 맛은 거르지 않고 앞에 둔다. 고른 맛이 없다고 결과가 비지 않는다. */
export const recommend = (ready: Highball[], taste: Taste) =>
  [...ready].sort((a, b) => Number(matchesTaste(b, taste)) - Number(matchesTaste(a, taste)));

/** 부재료를 안 골랐으면 있는지 모르므로 "만들 수 있다"고 하지 않는다. */
export const resultLabel = (ready: number, oneMore: number, hasMixers: boolean) =>
  ready ? (hasMixers ? `${ready}잔 만들 수 있어요` : `고른 술로 만드는 ${ready}잔`)
    : oneMore ? "하나만 더 있으면 만들 수 있어요" : "이 조합은 아직 없어요";

/** 다음에 와도 남기는 것은 못 먹는 것뿐이다. */
export function parseAvoid(raw: string | null): Avoid[] {
  let list: unknown;
  try { list = JSON.parse(raw ?? "")?.avoid; } catch { /* 저장 값이 깨졌으면 처음부터 고른다. */ }
  return Array.isArray(list) ? list.filter((v): v is Avoid => typeof v === "string" && Object.hasOwn(AVOID, v)) : [];
}
