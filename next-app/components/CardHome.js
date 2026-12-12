'use client';

import { tomorrowSubLine } from '@/lib/tomorrowPreview';
import { LEARNED_LABEL, LEARNING_LABEL, MASTERED_OF_LEARNED_LABEL } from '@/lib/learnedTerms';
import { IconClose, IconSparkle } from './icons/LineIcons';
import { useScreenFit } from '@/lib/screenFit';
// 下の札の絵＝線の絵（components/icons/LineIcons.js・2026-11-12 オーナー決定）

// 作品を選んだあと＝カード中心（2026-11-12 オーナー決定・見本 reports/prep-card-first-2026-11-12/mock.html）。
//   CardHome: 単語リストができた作品を開いた時の最初の画面（大きい「単語を学ぶ」＋下に「単語リストを見る」）。
//   CardDone: カードを終えた時の画面（明日 復習できる単語 N個 → 残りの単語も見る／観に行く・今日はここまで＝ホームへ／単語リストを見る・✕＝始めた画面へ）。
// 決まり: ポスターは縦のまま小さく・何も重ねない（TMDB の表示は画面の下の共通の行）／残りの数や「あと○語」は出さない／
//   観ることは止めない（「観に行く」はいつでも押せる・← で抜けられる）。

// 話を選ぶ画面（EpisodeSelect）でも同じポスターを使う
export function CardPoster({ src, title }) {
  if (!src) return <div className="ch-poster ch-poster-empty" aria-hidden="true">{String(title || '').slice(0, 1)}</div>;
  return <img className="ch-poster" src={src} alt="" loading="lazy" />;
}

// 作品の画面（2026-11-12 オーナー決定・見直しの見本 reports/card-home-redesign-2026-11-12/mock.html）。
//   上の札＝ポスター＋題名・話数・この話の語の数＋記録の小さな札3つ（学習中／覚えた／うち マスター）＋進み具合の線（マスター・覚えた・学習中）。
//   「次に出てくる単語」＝次に出るカードの見出し語を3つ（和訳・例文は出さない）＋「ほか」。「単語を学ぶ」の下に枚数。
//   次につながる1行（今日の復習にこの話から N語／明日 復習できる単語 N個・0 は出さない）。下は行（単語リスト・クイズ）。「ほかの話」は外した（2026-11-15 オーナー決定: 学ぶ話は前の画面で選んでいるため）。
//   残りの数・「あと○語」・赤は使わない。時間の目安は測れていないので出さない（枚数だけ・受付 2026-11-12）。
export function CardHome({
  drama,
  season,
  episode,
  isMovie,
  total,
  seen = 0,
  learned = 0,
  mastered = 0,
  peek = [],
  peekMore = false,
  cardN = 0,
  canStart,
  todayDue = 0,
  tomorrow = 0,
  quizPct = null,
  onStart,
  onList,
  onQuiz,
  first = false,
}) {
  // 札と線（2026-11-13 オーナー決定）: 学習中＝答えたことがあり、まだ覚えたになっていない語（覚えたとは重ならない）／
  //   覚えた／うち マスター（覚えたの内側）。線は左から マスター（濃い茶）→ 覚えた（茶）→ 学習中（淡い金）。説明の文は出さない。
  const pct = (n) => (total > 0 ? Math.max(0, Math.min(100, (n / total) * 100)) : 0);
  const learning = Math.max(0, seen - learned);
  const masteredW = pct(Math.min(mastered, learned));
  const learnedW = Math.max(0, pct(learned) - masteredW);
  const learningW = Math.min(100 - masteredW - learnedW, pct(learning));
  const nextLine =
    todayDue > 0 ? (
      <>
        今日の復習に、{isMovie ? 'この映画' : 'この話'}から <b>{todayDue}語</b>
      </>
    ) : tomorrow > 0 ? (
      <>
        明日 復習できる単語 <b>{tomorrow}個</b>
      </>
    ) : null;
  // 案B（2026-11-14 オーナー決定・見本 reports/cardhome-polish-2026-11-14/index.html）:
  //   上の帯だけ濃い茶（ポスター＝縦のまま・切り抜かない・何も重ねない／ドラマ・映画の札／作品名を大きく／話数・語数）。
  //   記録（学習中／覚えた／うち マスター）は1つでもある時だけ、作品名の下に1行＋細い線（全部 0 なら出さない）。
  //   「単語を学ぶ」の箱が主役（帯の下の余白に少し重ねる・ポスターには重ならない）。下は行の形（線で区切る・右に小さな数と ›）。
  // 1ページに収める（2026-11-15 オーナー依頼・iPhone 実機）: 中身が収まる時はページが上下に動かない。
  //   入り切らない時（小さい画面・横向き）は箱の中だけでふつうにスクロールする（lib/screenFit.js）。
  useScreenFit();
  const hasRecord = learning + learned > 0;
  const peekTitle = first && cardN > 0 ? `最初の${cardN}枚に出てくる単語` : '次に出てくる単語';
  const rows = [
    { key: 'list', label: '単語リスト', sub: `${total}語`, onClick: onList },
    onQuiz ? { key: 'quiz', label: 'クイズ', sub: quizPct != null ? `前回 ${quizPct}%` : '', onClick: onQuiz } : null,
  ].filter(Boolean);
  return (
    <div className="ch-wrap ch-b">
      <div className="ch-hero">
        <CardPoster src={drama?.posterPath} title={drama?.title} />
        <div className="ch-hero-text">
          <div className="ch-kind">{isMovie ? '映画' : 'ドラマ'}</div>
          <h2 className="ch-work-title">{drama?.title}</h2>
          <p className="ch-work-ep">{isMovie ? `${total}語` : `シーズン${season} 第${episode}話・${total}語`}</p>
          {hasRecord && (
            <>
              <p className="ch-rec">
                {/* 札と数は組にして、数の前で折り返さない */}
                <span className="ch-rec-g">
                  <span className="ch-rec-b">{LEARNING_LABEL}</span>
                  <b>{learning}</b>
                </span>
                <span className="ch-rec-g">
                  <span className="ch-rec-a">{LEARNED_LABEL}</span>
                  <b>{learned}</b>
                </span>
                <span className="ch-rec-g">
                  <span className="ch-rec-m">{MASTERED_OF_LEARNED_LABEL}</span>
                  <b>{mastered}</b>
                </span>
              </p>
              <div className="ch-bar" aria-hidden="true">
                <i className="ch-bar-m" style={{ width: `${masteredW}%` }} />
                <i className="ch-bar-a" style={{ width: `${learnedW}%` }} />
                <i className="ch-bar-b" style={{ width: `${learningW}%` }} />
              </div>
            </>
          )}
        </div>
      </div>
      <div className="ch-learn">
        {canStart ? (
          <>
            {peek.length > 0 && (
              <>
                <div className="ch-peek-t">{peekTitle}</div>
                {/* 押せない文字だと分かる見た目（2026-11-13）。語は「・」で区切る */}
                <p className="ch-peek">
                  <span lang="en">{peek.join('・')}</span>
                  {peekMore && <em> ほか</em>}
                </p>
              </>
            )}
            <button type="button" className="ch-btn1 ch-btn1-2l" onClick={onStart}>
              単語を学ぶ
              {cardN > 0 && <small>{cardN}枚</small>}
            </button>
          </>
        ) : (
          <p className="ch-none">
            この話の単語は、今日はここまでです。
            <br />
            明日の復習に出てきます。
          </p>
        )}
        {nextLine && <div className="ch-next">{nextLine}</div>}
      </div>
      <div className="ch-rows-b">
        {/* クイズ（問題が作れる時だけ onQuiz が来る・ホームの続きから学習の「クイズ」と同じ行き先・2026-11-12） */}
        {rows.map((r) => (
          <button key={r.key} type="button" className="ch-rowb" onClick={r.onClick}>
            <span className="ch-rowb-l">{r.label}</span>
            <span className="ch-rowb-r">
              {r.sub && <small>{r.sub}</small>}
              <i aria-hidden="true">›</i>
            </span>
          </button>
        ))}
      </div>
      <p className="ch-small">学ばなくても、いつでも観られます</p>
      {/* TMDB の表示: 1ページに収めている間は画面の下の帯が隠れるので、ポスターと同じ画面の中に1行出す（英語の全文・12px） */}
      <p className="ch-tmdb">
        This product uses the TMDB API but is not endorsed or certified by{' '}
        <a href="https://www.themoviedb.org" target="_blank" rel="noopener">
          TMDB
        </a>
        .
      </p>
    </div>
  );
}

// 終わりの画面（動線の簡略化 案A・2026-12-12 オーナー決定）: 区切りの「ここまでにする」・✕・全部めくり終えた時は同じ画面。
//   「N枚 学習しました」＋ 知らなかった／うろ覚え／知ってた の数（その回の始めからの累計・counts が無い時は出さない）＋ 明日の数（0は出さない）。
//   ボタン「単語リストにもどる」（濃い色）・行「4択クイズで確かめる」「観に行く」「ホームへ」。全部めくり終えた時だけ題を「この話のカードは、今日はここまでです」に。
//   罪悪感UI禁止: 「知らなかった」を赤で強調しない（3つとも同じ淡い札）。残りの数は出さない。
export function CardDone({ count, counts = null, allDone = false, tomorrow, tomorrowWord = null, onList, onQuiz, onWatch, onHome }) {
  return (
    <div className="ch-wrap ch-done">
      <div className="ch-done-head">
        <button type="button" className="ch-close" onClick={onList} aria-label="単語リストにもどる">
          <IconClose />
        </button>
      </div>
      <div className="ch-done-body">
        <div className="ch-stars" aria-hidden="true">
          <IconSparkle />
          <IconSparkle />
          <IconSparkle />
        </div>
        {allDone ? (
          <>
            <h2 className="ch-done-title ch-done-title-all">この話のカードは、今日はここまでです</h2>
            <p className="ch-done-n">{count}枚 学習しました</p>
          </>
        ) : (
          <h2 className="ch-done-title">{count}枚 学習しました</h2>
        )}
        {counts && <DoneCounts counts={counts} />}
        {tomorrow > 0 && (
          <div className="ch-tom">
            <b>明日 復習できる単語 {tomorrow}個</b>
            <div>{tomorrowSubLine(tomorrowWord, tomorrow)}</div>
          </div>
        )}
      </div>
      <button type="button" className="ch-btn1" onClick={onList}>
        単語リストにもどる
      </button>
      <div className="ch-done-rows">
        {onQuiz && (
          <button type="button" className="ch-row" onClick={onQuiz}>
            4択クイズで確かめる<span>›</span>
          </button>
        )}
        <button type="button" className="ch-row" onClick={onWatch}>
          観に行く<span>›</span>
        </button>
        <button type="button" className="ch-row" onClick={onHome}>
          ホームへ<span>›</span>
        </button>
      </div>
    </div>
  );
}

// 知らなかった／うろ覚え／知ってた の数（同じ形の淡い札・0 の札も出す＝3つの並びを崩さない）
export function DoneCounts({ counts }) {
  const c = counts || {};
  return (
    <div className="ch-counts">
      <span className="ch-count">知らなかった {c.unknown || 0}</span>
      <span className="ch-count">うろ覚え {c.shaky || 0}</span>
      <span className="ch-count">知ってた {c.known || 0}</span>
    </div>
  );
}
