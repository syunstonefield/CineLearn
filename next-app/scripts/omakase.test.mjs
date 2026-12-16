// おまかせ（lib/recommended.js の OMAKASE_GENRES・omakaseOrder）の単体テスト。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECOMMENDED, OMAKASE_GENRES, omakaseOrder, omakaseGenreLabel } from '../lib/recommended.js';

const by = (title) => RECOMMENDED.find((d) => d.title === title);
const ids = (list) => list.map((d) => d.tmdbId);

test('ジャンルの印は4つのどれか（または null）・決まりどおりの振り分け', () => {
  const keys = new Set(OMAKASE_GENRES.map((g) => g.key));
  for (const d of RECOMMENDED) assert.ok(d.omakase === null || keys.has(d.omakase), d.title);
  assert.equal(by('Friends').omakase, 'laugh');
  assert.equal(by('Never Have I Ever').omakase, 'romance');
  assert.equal(by('Emily in Paris').omakase, 'romance');
  assert.equal(by('Mad Men').omakase, 'work');
  assert.equal(by("Grey's Anatomy").omakase, 'work');
  assert.equal(by('House of Cards').omakase, 'work');
  assert.equal(by('Stranger Things').omakase, 'mystery');
  assert.equal(by('Sherlock').omakase, 'mystery');
  for (const g of OMAKASE_GENRES) assert.ok(RECOMMENDED.some((d) => d.omakase === g.key), g.label);
  assert.equal(omakaseGenreLabel('romance'), '恋愛・青春');
});

test('レベルに合う作品が先・ジャンルの外は出さない', () => {
  const order = omakaseOrder('work', 'C1', { rand: () => 0.5 });
  assert.ok(order.every((d) => d.omakase === 'work'));
  const firstMiss = order.findIndex((d) => !d.level.includes('C1'));
  assert.ok(firstMiss === -1 || order.slice(firstMiss).every((d) => !d.level.includes('C1')));
  assert.ok(order[0].level.includes('C1'));
});

test('全部からは null の作品も入る', () => {
  assert.ok(ids(omakaseOrder(null, 'B1')).includes(by('The Crown').tmdbId));
  assert.ok(!ids(omakaseOrder('laugh', 'B1')).includes(by('The Crown').tmdbId));
});

test('無かった作品は出さない・出した作品は後ろ・直前の作品は続けて出さない', () => {
  const pool = ids(omakaseOrder('mystery', 'B1'));
  const [a, b, c] = pool;
  const order = ids(omakaseOrder('mystery', 'B1', { shown: [a], missing: [b] }));
  assert.ok(!order.includes(b));
  assert.ok(!order.includes(a)); // 直前
  assert.deepEqual(order, [c]);
  // 全部出し終えたら古い方から回し直す（直前以外）
  const again = ids(omakaseOrder('mystery', 'B1', { shown: [a, c] , missing: [b] }));
  assert.deepEqual(again, [a]);
});

test('1作品しかないジャンルで直前と同じなら空（呼ぶ側がそのまま残す）', () => {
  const items = [{ title: 'X', tmdbId: 1, level: ['B1'], omakase: 'laugh' }];
  assert.deepEqual(omakaseOrder('laugh', 'B1', { shown: [1], items }), []);
});

test('回し直しは最後に出したのが古い順（2つの間を行き来しない）', () => {
  const items = [1, 2, 3].map((id) => ({ title: String(id), tmdbId: id, level: ['B1'], omakase: 'laugh' }));
  // 1→2→3 と出し終え、回し直しで 1 を出した後は 2（3 や 1 ではない）
  assert.equal(omakaseOrder('laugh', 'B1', { shown: [1, 2, 3, 1], items })[0].tmdbId, 2);
  assert.equal(omakaseOrder('laugh', 'B1', { shown: [1, 2, 3, 1, 2], items })[0].tmdbId, 3);
});
