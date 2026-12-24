/** 못 먹는 것 → 이름에 드러나지 않아도 그 재료가 흔히 들어가는 안주. BE CocktailCandidateSelector의 pairingWords와 같아야 한다. */
const HIDDEN: [RegExp, string[]][] = [
  [/견과|아몬드|땅콩/, ["견과", "아몬드", "땅콩"]],
  [/유제품|우유|크림/, ["유제품", "치즈", "피자", "크림", "우유"]],
  [/계란|달걀/, ["계란", "달걀"]],
  [/고수/, ["고수", "타코", "세비체"]],
  [/시나몬|계피/, ["시나몬", "계피"]],
  // 메밀·오트밀·밀크는 밀이 아니다.
  [/(?<![가-힣])통?밀(?![가-힣])|밀가루/, ["밀", "빵", "샌드위치", "햄버거", "피자", "파스타", "튀김", "치킨", "쿠키", "비스킷", "과자", "프레첼", "케이크", "디저트", "브런치", "핑거푸드", "타코", "카레"]],
  [/민트/, ["민트"]], [/오이/, ["오이"]], [/올리브/, ["올리브"]], [/코코넛/, ["코코넛"]], [/복숭아/, ["복숭아"]],
];

/** "올리브, 견과류"에서 못 먹는 것이 든 안주를 뺀다. 남는 것이 없으면 빈 문자열. AI가 쓴 문장은 나누지 않고 통째로 본다. */
export function safePairing(text: string | null | undefined, dislikes: string[]): string {
  const words = dislikes.map(d => d.trim()).filter(Boolean).flatMap(d => [d, ...HIDDEN.flatMap(([key, foods]) => key.test(d) ? foods : [])]);
  const foods = !text ? [] : /[.!?]/.test(text) ? [text] : text.split(",");
  return foods.map(f => f.trim()).filter(f => f && !words.some(w => f.includes(w))).join(", ");
}
