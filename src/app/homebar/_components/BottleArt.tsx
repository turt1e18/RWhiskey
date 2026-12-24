import { useId } from "react";

type Shape = { body: string; cap: string; label?: string; fill: number };
// 56×132 칸 안에 바닥을 맞춰 그린다. fill은 술이 차 있는 높이다.
const SHAPES = {
  square: { body: "M22 14H34V40H44Q50 40 50 46V126Q50 130 46 130H10Q6 130 6 126V46Q6 40 12 40H22Z", cap: "M19 4H37V16H19Z", label: "M11 74H45V110H11Z", fill: 60 },
  tall: { body: "M23 12H33V34C33 42 43 42 43 52V127Q43 130 40 130H16Q13 130 13 127V52C13 42 23 42 23 34Z", cap: "M22 2H34V13H22Z", label: "M13 78H43V102H13Z", fill: 52 },
  round: { body: "M23 26H33V48C33 56 51 60 51 84V120Q51 130 41 130H15Q5 130 5 120V84C5 60 23 56 23 48Z", cap: "M20 14H36V28H20Z", label: "M28 80A17 17 0 1 1 27.9 80Z", fill: 72 },
  rum: { body: "M24 12H32V48C32 58 45 58 45 70V127Q45 130 42 130H14Q11 130 11 127V70C11 58 24 58 24 48Z", cap: "M22 4H34V14H22Z", label: "M11 84H45V114H11Z", fill: 62 },
  wine: { body: "M24 8H32V44C32 56 44 58 44 74V126Q44 130 40 130H16Q12 130 12 126V74C12 58 24 56 24 44Z", cap: "M23 4H33V28H23Z", label: "M12 86H44V112H12Z", fill: 60 },
  can: { body: "M14 62H42L45 68V125L42 130H14L11 125V68Z", cap: "M15 59H41V63H15Z", label: "M11 80H45V108H11Z", fill: 60 },
  pop: { body: "M24 46H32V62C32 70 42 72 42 82V127Q42 130 39 130H17Q14 130 14 127V82C14 72 24 70 24 62Z", cap: "M22 41H34V48H22Z", label: "M14 90H42V110H14Z", fill: 70 },
  jug: { body: "M18 60H38V70C38 76 46 78 46 88V126Q46 130 42 130H14Q10 130 10 126V88C10 78 18 76 18 70Z", cap: "M16 52H40V61H16Z", label: "M10 94H46V114H10Z", fill: 80 },
  jar: { body: "M12 82H44Q48 82 48 88V124Q48 130 42 130H14Q8 130 8 124V88Q8 82 12 82Z", cap: "M10 74H46V83H10Z", fill: 90 },
  dash: { body: "M23 72H33V84C33 88 41 90 41 96V128Q41 130 39 130H17Q15 130 15 128V96C15 90 23 88 23 84Z", cap: "M22 62H34V73H22Z", label: "M15 98H41V122H15Z", fill: 92 },
  cup: { body: "M8 90H48L44 126Q43 130 39 130H17Q13 130 12 126Z", cap: "M6 86H50V90H6Z", fill: 94 },
  fruit: { body: "M28 82A24 24 0 1 1 27.9 82Z", cap: "M26 76H30V84H26Z", label: "M28 90A16 16 0 1 1 27.9 90Z", fill: 80 },
  leaf: { body: "M27 130C26 118 12 118 10 102C22 100 28 108 28 116C28 100 20 92 28 76C38 92 30 102 30 114C32 104 40 98 48 100C46 116 32 116 30 130Z", cap: "", fill: 70 },
} satisfies Record<string, Shape>;

const SHAPE_OF: [RegExp, keyof typeof SHAPES][] = [
  [/^소주$|보드카|화요|연태/, "tall"], [/럼|바카디|카샤사|데킬라|메즈칼|피스코|말리부/, "rum"], [/^진$|코냑|칼바도스/, "round"],
  [/베르무트|와인|샴페인|프로세코|캄파리|아페롤|릴레|시나르|아마로|페르넷/, "wine"], [/비터스|추출물|타바스코|워터$(?<!토닉 워터)/, "dash"],
  [/^(라임|레몬|오렌지|자몽) (주스|웨지|슬라이스|필)$|체리|올리브|^생레몬|^복숭아$|^망고$|^멜론$|^딸기$|^토마토$|계란/, "fruit"],
  [/잎$|깻잎/, "leaf"], [/커피$|커피\(|에스프레소|차$/, "cup"], [/토닉|콜라|진저 비어/, "pop"],
];
const shapeOf = (name: string, category: string): Shape => SHAPES[SHAPE_OF.find(([n]) => n.test(name))?.[1]
  ?? ({ SPIRIT: "square", LIQUEUR: "round", MIXER: "can", JUICE: "jug", SYRUP: "jug" } as const)[category] ?? "jar"];

// 실제 술과 재료의 색에 가깝게 이름으로 고른다. 맞는 것이 없으면 분류의 색을 쓴다.
const COLORS: [RegExp, string][] = [
  [/^소주$|샤르트뢰즈|망트|압생트|멜론/, "#6d9a5c"],
  [/라임|민트|바질|깻잎|오이|올리브|녹차|청귤/, "#7d9c46"],
  [/^진$/, "#8fae9a"],
  [/보드카|화요|연태|피스코|카샤사|소다수|사이다|설탕|리치|칼피스|코코넛|말리부|우유|크림|요거트|계란|소금/, "#d3d2c6"],
  [/럼$(?<!다크 럼)|토닉|레몬|릴레|파인애플|드라이 베르무트|유자|샴페인|프로세코|화이트 와인|데킬라|메즈칼/, "#dfc878"],
  [/깔루아|커피|콜라|다크 럼|카카오|초콜릿|아마로|페르넷|예거|에스프레소|비터스|바닐라/, "#5c2f1a"],
  [/캄파리|아페롤|그레나딘|크랜베리|카시스|뮈르|라즈베리|체리|토마토|딸기|오미자|히비스커스|포트|스위트 베르무트|타바스코|고춧/, "#a5341f"],
  [/오렌지|망고|복숭아|피치|자몽|트리플 섹|큐라소|생강|진저/, "#d2872f"],
];
const BASE: Record<string, string> = { SPIRIT: "#b3621b", LIQUEUR: "#b8732c", MIXER: "#b9a37a", JUICE: "#cf8430", SYRUP: "#bd8436" };
const LABELS = ["#efe2c6", "#8f2b22", "#2f5a4a", "#e2bd4a", "#365f7a"];

/** 재료 한 가지의 그림. ghost면 아직 없는 재료라 윤곽만 그린다. */
export default function BottleArt({ name, category, ghost }: { name: string; category: string; ghost?: boolean }) {
  const clip = useId();
  const shape = shapeOf(name, category), { body, cap, label, fill } = shape;
  const color = COLORS.find(([n]) => n.test(name))?.[1] ?? BASE[category] ?? "#c49a5e";
  const size = { viewBox: "0 0 56 132", className: "h-[108px] w-auto", "aria-hidden": true } as const;
  if (ghost) return <svg {...size}><g fill="#241912" stroke="#85694c" strokeWidth="1.4"><path d={body} /><path d={cap} /></g></svg>;
  return (
    <svg {...size}>
      <clipPath id={clip}><path d={body} /></clipPath>
      <path d={body} fill={color} fillOpacity=".4" />
      <g clipPath={`url(#${clip})`}>
        <rect y={fill} width="56" height="132" fill={color} />
        {label && <path d={label} fillOpacity={shape === SHAPES.fruit ? .4 : 1} fill={shape === SHAPES.fruit ? "#fff6dc" : LABELS[[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % LABELS.length]} />}
        <rect x="16" y="20" width="3" height="104" fill="#fff" opacity=".25" />
      </g>
      <path d={cap} fill="#c9a15a" />
    </svg>
  );
}
