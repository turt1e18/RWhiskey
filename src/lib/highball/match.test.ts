import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adjust, allergenLabel, canAdjust, emptySelection, isBrandRecipe, match, resultLabel, LIQUORS, MIXERS, parseAvoid, recommend, matchesTaste, type Highball, type HighballIngredient } from './match';

const ing = (name: string, amountText: string, pickGroup: string | null, extra: Partial<HighballIngredient> = {}): HighballIngredient =>
  ({ name, amountText, pickGroup, optional: false, allergenTags: [], ...extra });
const hb = (id: number, nameKo: string, ingredients: HighballIngredient[], extra: Partial<Highball> = {}): Highball =>
  ({ id, nameKo, baseSpirit: '위스키', abvPercent: 10, verification: 'CHECKED', sourceUrl: null, tasteTags: [], methodSteps: [], ingredients, ...extra });

const whisky = ing('위스키', '45ml', 'WHISKY');
const soda = ing('소다수', '135ml', 'SODA');
const plain = hb(1, '위스키 하이볼', [whisky, soda, ing('레몬 필', '1조각', null, { optional: true, allergenTags: ['CITRUS'] })]);
const buck = hb(2, '아이리시 벅', [ing('아이리시 위스키', '45ml', 'WHISKY'), ing('라임 주스', '10ml', 'LIME_JUICE', { allergenTags: ['CITRUS'] }), ing('진저 에일', '105ml', 'GINGER_ALE')]);
const presby = hb(3, '프레스비테리안', [whisky, ing('진저 에일', '60ml', 'GINGER_ALE'), soda]);
const beam = hb(4, '짐빔 진저', [ing('짐빔 화이트', '45ml', 'WHISKY'), ing('진저 에일', '120ml', 'GINGER_ALE')], { verification: 'PARTIAL' });
const jager = hb(5, '예거 토닉', [ing('예거마이스터', '30ml', 'JAGER', { allergenTags: ['ALCOHOL', 'UNVERIFIED'] }), ing('토닉 워터', '120ml', 'TONIC')], { verification: 'UNCHECKED' });
const all = [plain, buck, presby, beam, jager];
const sel = (p: Partial<ReturnType<typeof emptySelection>>) => ({ ...emptySelection(), ...p });

test('필수 부재료가 하나 없으면 만들 수 있는 목록이 아니라 하나만 더에 나온다', () => {
  const r = match(all, sel({ liquors: ['WHISKY'], mixers: ['GINGER_ALE'] }));
  assert.deepEqual(r.ready.map(h => h.id), [4]);
  assert.ok(r.oneMore.find(g => g.group === 'LIME_JUICE')!.recipes.some(h => h.id === 2));
  assert.ok(r.oneMore.find(g => g.group === 'SODA')!.recipes.some(h => h.id === 3));
});
test('부재료를 안 고르면 가진 술로 만드는 것이 모두 나오고, 확인 상태 순이다', () => {
  const r = match(all, sel({ liquors: ['WHISKY'] }));
  assert.deepEqual(r.ready.map(h => h.id), [1, 2, 3, 4]);
  assert.deepEqual(r.oneMore, []);
});
test('술을 안 고르면 아무것도 없다', () => {
  assert.deepEqual(match(all, emptySelection()), { ready: [], oneMore: [] });
});
test('고른 상표 레시피가 맨 앞이다', () => {
  assert.equal(match(all, sel({ liquors: ['WHISKY'], brands: ['짐빔 화이트'] })).ready[0].id, 4);
});
test('못 먹는 것은 필수 재료로 판단하고, 성분 미확인은 견과·복숭아를 고르면 뺀다', () => {
  assert.deepEqual(match(all, sel({ liquors: ['WHISKY'], avoid: ['CITRUS'] })).ready.map(h => h.id), [1, 3, 4]);
  assert.deepEqual(match(all, sel({ liquors: ['JAGER'], avoid: ['NUT'] })).ready, []);
  assert.equal(match(all, sel({ liquors: ['JAGER'], avoid: ['CITRUS'] })).ready.length, 1);
});
test('알레르기 표시', () => {
  assert.equal(allergenLabel(plain), '없음');
  assert.equal(allergenLabel(buck), '감귤류');
  assert.equal(allergenLabel(jager), '성분 미확인');
});
test('진하기는 술 하나 + 탄산 하나일 때만 바꾼다', () => {
  assert.equal(canAdjust(plain), true);
  assert.equal(canAdjust(buck), false);
  assert.equal(canAdjust(presby), false);
  assert.deepEqual(adjust(plain, 2), { spiritMl: 45, mixerMl: 90, abvPercent: 13 });
});
test('저장된 값은 못 먹는 것만 읽고, 깨졌거나 모르는 값은 버린다', () => {
  assert.deepEqual(parseAvoid('{broken'), []);
  assert.deepEqual(parseAvoid(null), []);
  assert.deepEqual(parseAvoid(JSON.stringify({ liquors: ['WHISKY'], avoid: ['NUT', 'X', 3] })), ['NUT']);
});
test('고른 맛을 앞에 두고 나머지도 남긴다', () => {
  const dry = hb(10, '드라이', [], { tasteTags: ['DRY'] });
  const sweet = hb(11, '스위트', [], { tasteTags: ['DRY', 'SWEET'] });
  const sour = hb(12, '사워', [], { tasteTags: ['SOUR'] });
  const list = [dry, sweet, sour];
  assert.deepEqual(recommend(list, 'SWEET').map(h => h.id), [11, 10, 12]);
  assert.deepEqual(recommend(list, 'SOUR').map(h => h.id), [12, 10, 11]);
  assert.deepEqual(recommend(list, 'ANY').map(h => h.id), [10, 11, 12]);
  assert.equal(matchesTaste(sweet, 'CLEAN'), false);
  assert.equal(matchesTaste(dry, 'CLEAN'), true);
});
test('소주만 가지고 있어도 사워가 나오고, 새 부재료에는 이름이 있다', () => {
  const sour = hb(9, '생레몬 사워', [ing('소주', '50ml', 'SOJU'), ing('생레몬', '1/2개', 'LEMON_JUICE'), ing('소다수', '125ml', 'SODA')]);
  assert.deepEqual(match([sour], sel({ liquors: ['SOJU'] })).ready.map(h => h.id), [9]);
  for (const g of ['CUCUMBER', 'TOMATO', 'MELON', 'PEACH_FRUIT', 'STRAWBERRY', 'PERILLA', 'BLACK_TEA', 'HIBISCUS_TEA', 'COFFEE', 'CALPIS', 'LYCHEE_JUICE', 'VINEGAR', 'OOLONG']) assert.ok(MIXERS[g], g);
  assert.ok(LIQUORS.PEACH_LIQUEUR);
});
test('고르지 않은 상표 레시피는 확인 상태가 좋아도 일반 레시피 뒤다', () => {
  const generic = hb(10, '위스키 하이볼', [whisky, soda], { verification: 'UNCHECKED' });
  const kaku = hb(11, '가쿠 하이볼', [ing('산토리 가쿠빈', '45ml', 'WHISKY'), soda]);
  assert.deepEqual(match([kaku, generic], sel({ liquors: ['WHISKY'] })).ready.map(h => h.id), [10, 11]);
  assert.deepEqual(match([kaku, generic], sel({ liquors: ['WHISKY'], brands: ['산토리 가쿠빈'] })).ready.map(h => h.id), [11, 10]);
});
test('소다·토닉만 쓰는 기본 하이볼은 확인 상태가 낮아도 맛 변형보다 앞이다', () => {
  const basic = hb(20, '위스키 하이볼', [whisky, soda], { verification: 'UNCHECKED' });
  const oolong = hb(21, '위스키 우롱 하이볼', [whisky, ing('우롱차', '90ml', 'OOLONG')], { verification: 'CHECKED' });
  assert.deepEqual(match([oolong, basic], sel({ liquors: ['WHISKY'] })).ready.map(h => h.id), [20, 21]);
});
test('상표 레시피를 가려낸다', () => {
  assert.equal(isBrandRecipe(hb(22, '가쿠 하이볼', [ing('산토리 가쿠빈', '45ml', 'WHISKY'), soda])), true);
  assert.equal(isBrandRecipe(plain), false);
});
test('부재료를 안 골랐으면 만들 수 있다고 말하지 않는다', () => {
  assert.equal(resultLabel(3, 0, false), '고른 술로 만드는 3잔');
  assert.equal(resultLabel(3, 0, true), '3잔 만들 수 있어요');
  assert.equal(resultLabel(0, 2, true), '하나만 더 있으면 만들 수 있어요');
  assert.equal(resultLabel(0, 0, true), '이 조합은 아직 없어요');
});
test('술이 60ml를 넘으면 진하기를 조절하지 않는다', () => {
  assert.equal(canAdjust(hb(12, '콜라 소주', [ing('소주', '90ml', 'SOJU'), ing('콜라', '130ml', 'COLA')])), false);
  assert.equal(canAdjust(hb(13, '소주 하이볼', [ing('소주', '45ml', 'SOJU'), soda])), true);
});
