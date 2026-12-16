// CineLearn が選んだ作品（検索画面「英語学習に向いている作品」・ホームのおすすめ列）。
// ・ja は TMDB の日本語の作品名（検索の照合と一覧の補足に使う・2026-11-10 に TMDB で確認）。
// ・services は「代表的な配信先」の手書きの静的データ。★画面に「配信」として出さない（法務 2026-11-10）。
//   （ホームのおすすめ列の契約サービスでの絞り込みにも、もう使わない・2026-11-10）。
//   実際の配信先は TMDB の /watch/providers（lib/tmdb.js: fetchAvailableServices）で見る。
// ・reason は「なぜ学習に向くか」の1行。自作の文で、効果の言い切りや根拠のない最上級を書かず、作品の事実だけ
//   （TMDB のあらすじや配信サービスの紹介文は写さない・俳優名は出さない・「1話約○分」は TMDB の値が変わったら直す）。
//   2026-11-10 法務確認済みの短い版（オーナー選択）。
export const RECOMMENDED = [
  { title: 'Friends', tmdbId: 1668, ja: 'フレンズ', level: ['A2', 'B1'], services: ['Netflix', 'U-NEXT'], genre: 'Comedy', omakase: 'laugh', reason: 'ニューヨークの友人6人の日常。アメリカ英語の日常会話が中心' },
  { title: 'Modern Family', tmdbId: 1421, ja: 'モダン･ファミリー', level: ['A2', 'B1'], services: ['Netflix', 'Disney+', 'Hulu'], genre: 'Comedy', omakase: 'laugh', reason: '3つの家族の日常を描くコメディ。家族の会話が多い' },
  { title: 'Emily in Paris', tmdbId: 82596, ja: 'エミリー、パリへ行く', level: ['A2', 'B1'], services: ['Netflix'], genre: 'Romance', omakase: 'romance', reason: 'パリで働くアメリカ人が主人公。仕事と恋愛の会話が中心' },
  { title: 'The Good Place', tmdbId: 66573, ja: 'グッド・プレイス', level: ['B1'], services: ['Netflix'], genre: 'Comedy', omakase: 'laugh', reason: '死後の世界が舞台。哲学や倫理の話題も。1話約22分' },
  { title: 'Brooklyn Nine-Nine', tmdbId: 48891, ja: 'ブルックリン・ナイン-ナイン', level: ['B1'], services: ['Netflix', 'Amazon Prime'], genre: 'Comedy', omakase: 'laugh', reason: '警察署が舞台の職場コメディ。同僚どうしのくだけた会話' },
  { title: 'Never Have I Ever', tmdbId: 100883, ja: '私の"初めて"日記', level: ['A2', 'B1'], services: ['Netflix'], genre: 'Comedy', omakase: 'romance', reason: '高校生が主人公。学校と家庭の会話、若者の言い方が多い' },
  { title: 'Suits', tmdbId: 37680, ja: 'SUITS/スーツ', level: ['B2', 'C1'], services: ['Netflix', 'Amazon Prime'], genre: 'Legal', omakase: 'work', reason: '法律事務所が舞台。ビジネスの会話と法律の用語が多い' },
  { title: 'Stranger Things', tmdbId: 66732, ja: 'ストレンジャー・シングス 未知の世界', level: ['B1', 'B2'], services: ['Netflix'], genre: 'Sci-Fi', omakase: 'mystery', reason: '1980年代のアメリカの町が舞台。子どもたちの会話と当時の言い回し' },
  { title: 'The Crown', tmdbId: 65494, ja: 'ザ・クラウン', level: ['B2', 'C1'], services: ['Netflix'], genre: 'Historical Drama', omakase: null, reason: 'エリザベス2世の時代の歴史ドラマ。改まったイギリス英語' },
  { title: 'Sex Education', tmdbId: 81356, ja: 'セックス・エデュケーション', level: ['B1', 'B2'], services: ['Netflix'], genre: 'Comedy', omakase: 'laugh', reason: 'イギリスの高校が舞台。生徒どうしの会話が中心' },
  { title: 'The Office', tmdbId: 2316, ja: 'ジ・オフィス', level: ['B1', 'B2'], services: ['Netflix', 'Amazon Prime'], genre: 'Comedy', omakase: 'laugh', reason: '会社の支店が舞台の職場コメディ。皮肉や冗談の多い会話' },
  { title: 'Ted Lasso', tmdbId: 97546, ja: 'テッド・ラッソ：破天荒コーチがゆく', level: ['B2'], services: ['Apple TV+'], genre: 'Comedy', omakase: 'laugh', reason: 'イギリスのサッカーチームが舞台。米英両方の英語が出てくる' },
  { title: 'Gossip Girl', tmdbId: 1395, ja: 'ゴシップガール', level: ['B1', 'B2'], services: ['Netflix', 'U-NEXT'], genre: 'Romance', omakase: 'romance', reason: 'ニューヨークの高校生が主人公。若者の会話と改まった場面の会話' },
  { title: "Grey's Anatomy", tmdbId: 1416, ja: 'グレイズ・アナトミー', level: ['B2', 'C1'], services: ['Netflix', 'Disney+', 'Hulu'], genre: 'Medical', omakase: 'work', reason: 'シアトルの病院が舞台。医療の用語と医師どうしの会話' },
  { title: 'Breaking Bad', tmdbId: 1396, ja: 'ブレイキング・バッド', level: ['B2', 'C1'], services: ['Netflix'], genre: 'Crime Thriller', omakase: 'mystery', reason: '化学の教師が主人公の犯罪ドラマ。家庭から緊迫した場面まで' },
  { title: 'Sherlock', tmdbId: 19885, ja: 'SHERLOCK／シャーロック', level: ['C1'], services: ['Netflix', 'U-NEXT'], genre: 'Crime Thriller', omakase: 'mystery', reason: '現代のロンドンが舞台の推理ドラマ。推理の場面は早口。1話約90分' },
  { title: 'House of Cards', tmdbId: 1425, ja: 'ハウス・オブ・カード 野望の階段', level: ['C1'], services: ['Netflix'], genre: 'Political Drama', omakase: 'work', reason: 'ワシントンの政界が舞台。政治の用語と改まった言い方' },
  { title: 'Better Call Saul', tmdbId: 60059, ja: 'ベター・コール・ソウル', level: ['B2', 'C1'], services: ['Netflix'], genre: 'Legal', omakase: 'work', reason: '弁護士が主人公の犯罪ドラマ。法律の用語と交渉の場面' },
  { title: 'Mad Men', tmdbId: 1104, ja: 'マッドメン', level: ['C1'], services: ['Amazon Prime', 'Apple TV+'], genre: 'Drama', omakase: 'work', reason: '1960年代の広告会社が舞台。仕事の会話と大人の改まった言い方' },
  { title: 'The Big Bang Theory', tmdbId: 1418, ja: 'ビッグバン★セオリー ギークなボクらの恋愛法則', level: ['B1', 'B2'], services: ['Netflix', 'U-NEXT'], genre: 'Comedy', omakase: 'laugh', reason: '科学者の友人たちのコメディ。科学の用語も。1話約22分' },
];

// ユーザーのレベルで絞り込み、最大6件返す（ホームのおすすめ列）。
// 契約サービスでの絞り込みはやめた（手書きの services が実際の配信とずれているため・オーナー 2026-11-10）。
//   2つ目の引数は互換のため受け取るだけ。
export function getRecommendations(userLevel, _userServices) {
  let list = RECOMMENDED.filter((d) => d.level.includes(userLevel));
  // 6件未満なら隣接レベルまで緩める
  if (list.length < 6) {
    const adjacent = { A2: ['B1'], B1: ['A2', 'B2'], B2: ['B1', 'C1'], C1: ['B2'] };
    const extra = RECOMMENDED
      .filter((d) => adjacent[userLevel]?.some((lv) => d.level.includes(lv)))
      .filter((d) => !list.includes(d));
    list = [...list, ...extra];
  }
  return list.slice(0, 6);
}

// おすすめ作品 → 既存ドラマ選択フローが扱う selectedDrama 形式へ変換する。
// 作品の形（title/genre/level/platform/reason/tmdbId/posterPath/mediaType）に合わせ、
// VocabScreen 側が drama.title から TMDB でシーズン/英語タイトル/型を再解決できるようにする。
export function recommendedToDrama(item, userLevel) {
  // バッジ・予習レベルは、ユーザーのレベルが候補に含まれればそれを、無ければ先頭を代表値にする
  const level = item.level.includes(userLevel) ? userLevel : item.level[0];
  return {
    title: item.title,
    genre: item.genre,
    level,
    platform: item.services[0], // 代表配信先（手書き・画面には出さない。実際の配信は単語リストで TMDB から）
    reason: item.reason,
    tmdbId: item.tmdbId,
    posterPath: item.posterPath || null, // 取得済みなら埋める（無ければ単語リスト/Dashboard が後で補完）
    mediaType: 'tv', // 全作品 TVシリーズ → 映画/ドラマ選択プロンプトを省略
  };
}

// ── 検索画面（components/SearchScreen.js）で使う ──

// ジャンルの札。作品が0件の札は出さない（visibleChips）。
export const SEARCH_CHIPS = [
  { key: 'all', label: 'すべて', genres: null },
  { key: 'comedy', label: 'コメディ', genres: ['Comedy'] },
  { key: 'romance', label: '恋愛', genres: ['Romance'] },
  { key: 'work', label: '仕事・法廷', genres: ['Legal', 'Drama', 'Political Drama'] },
  { key: 'crime', label: 'ミステリー・犯罪', genres: ['Crime Thriller'] },
  { key: 'other', label: 'SF・歴史・医療', genres: ['Sci-Fi', 'Historical Drama', 'Medical'] },
];

// 一覧の行に出すジャンルの名前。
export const GENRE_LABELS = {
  Comedy: 'コメディ',
  Romance: '恋愛',
  Legal: '法廷',
  Drama: '仕事',
  'Political Drama': '政治',
  'Crime Thriller': 'ミステリー・犯罪',
  'Sci-Fi': 'SF',
  'Historical Drama': '歴史',
  Medical: '医療',
};

export function chipFilter(key, items = RECOMMENDED) {
  const chip = SEARCH_CHIPS.find((c) => c.key === key);
  if (!chip || !chip.genres) return items;
  return items.filter((d) => chip.genres.includes(d.genre));
}

export function visibleChips(items = RECOMMENDED) {
  return SEARCH_CHIPS.filter((c) => !c.genres || chipFilter(c.key, items).length > 0);
}

// レベルの並べ方。
//   'fit'＝利用者のレベルを含む／'stretch'＝含まず、一つ上のレベルを含む／'other'＝それ以外。
//   三段にするか二段（合う／それ以外）にするかはオーナー確認中（LEVEL_GROUPS_THREE）。
export const LEVEL_ORDER = ['A2', 'B1', 'B2', 'C1'];
export const LEVEL_GROUPS_THREE = true;
export function levelGroups(items, userLevel, three = LEVEL_GROUPS_THREE) {
  const lv = LEVEL_ORDER.includes(userLevel) ? userLevel : 'B1';
  const up = LEVEL_ORDER[LEVEL_ORDER.indexOf(lv) + 1];
  const fit = [];
  const stretch = [];
  const other = [];
  for (const d of items || []) {
    const levels = d.level || [];
    if (levels.includes(lv)) fit.push(d);
    else if (three && up && levels.includes(up)) stretch.push(d);
    else other.push(d);
  }
  return three
    ? [
        { key: 'fit', items: fit },
        { key: 'stretch', items: stretch },
        { key: 'other', items: other },
      ].filter((g) => g.items.length)
    : [
        { key: 'fit', items: fit },
        { key: 'stretch', items: other },
      ].filter((g) => g.items.length);
}

// 行に出すレベルの印（利用者のレベルを含めばそれ、無ければ一番低いレベル）。
export function levelMark(item, userLevel) {
  const levels = item?.level || [];
  return levels.includes(userLevel) ? userLevel : levels[0] || '';
}

// 照合用に作品名を寄せる（大文字小文字・空白・記号・ひらがな/カタカナ・全角英数を同じに）。
export function normForMatch(s) {
  return String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/[\s・･\-‐ー–—:：/／★☆'’"“”.,、。!！?？&＆]+/g, '');
}

// 打っている途中の候補（厳選の作品から・端末の中だけで照合）。2文字から。
//   英語名・日本語名のどちらかに含まれれば候補。前方一致を先に並べる。
export function matchRecommended(query, items = RECOMMENDED, limit = 5) {
  const q = normForMatch(query);
  if (q.length < 2) return [];
  const hits = [];
  for (const d of items) {
    const en = normForMatch(d.title);
    const ja = normForMatch(d.ja);
    const theEn = en.replace(/^the/, '');
    let rank = -1;
    if (en.startsWith(q) || theEn.startsWith(q) || ja.startsWith(q)) rank = 0;
    else if (en.includes(q) || ja.includes(q)) rank = 1;
    if (rank >= 0) hits.push({ d, rank });
  }
  return hits
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map((h) => h.d);
}

export function findRecommendedById(tmdbId, items = RECOMMENDED) {
  return items.find((d) => d.tmdbId === tmdbId) || null;
}

// ── おまかせ（ホームのまだ作品を選んでいない人の札・components/OmakaseCard.js・オーナー決定 2026-12-16） ──
// ジャンルの札は4つ。作品ごとの振り分けは RECOMMENDED の omakase（固定の印）。null はジャンルに入れず「おまかせで選ぶ」（全部から）にだけ出す。
//   法務（ジャンル版 A）: ブランド名・会社名を出さない・難しさの札（「やさしい英語」など）を作らない・ポスターは出さない・有料で特定の作品を出さない。
export const OMAKASE_GENRES = [
  { key: 'laugh', label: '笑える' },
  { key: 'romance', label: '恋愛・青春' },
  { key: 'work', label: '仕事・法律' },
  { key: 'mystery', label: '事件・ナゾ' },
];

export function omakaseGenreLabel(key) {
  return OMAKASE_GENRES.find((g) => g.key === key)?.label || '';
}

function shuffled(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 確かめる順の候補。genreKey が null なら全部の作品から。
//   ・missing（S1E1 の単語リストが共有キャッシュに無かった tmdbId）は出さない。
//   ・まだ出していない作品を先に。その中でユーザーのレベルに合う作品を先に（同じ組の中はばらばら）。
//   ・全部出し終えたら、出した順の古い方から回し直す。直前に出した作品（shown の最後）は続けて出さない。
export function omakaseOrder(genreKey, userLevel, { shown = [], missing = [], rand = Math.random, items = RECOMMENDED } = {}) {
  const skip = new Set(missing);
  const pool = items.filter((d) => !skip.has(d.tmdbId) && (!genreKey || d.omakase === genreKey));
  const last = shown[shown.length - 1];
  const seen = new Set(shown);
  const fresh = pool.filter((d) => !seen.has(d.tmdbId));
  const fit = fresh.filter((d) => d.level.includes(userLevel));
  const rest = fresh.filter((d) => !d.level.includes(userLevel));
  // 回し直しは「いちばん前に出した」作品から（同じ作品を何度出しても、最後に出した時で並べる）
  const again = pool
    .filter((d) => seen.has(d.tmdbId) && d.tmdbId !== last)
    .sort((a, b) => shown.lastIndexOf(a.tmdbId) - shown.lastIndexOf(b.tmdbId));
  return [...shuffled(fit, rand), ...shuffled(rest, rand), ...again];
}
