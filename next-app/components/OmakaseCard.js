'use client';

// おまかせ（オーナー決定 2026-12-16・受付の見本 reports/omakase-2026-12-16/mock.html）。
//   OmakaseCard＝「何を観るか、まだ決めていない？」の札（ジャンル4つ＋「おまかせで選ぶ」）。押すと OmakaseSheet（下から出る札）。
//   ホーム（まだ作品を選んでいない人・HomeStart）と、スライドの最後（⑤）で同じ部品を使う。
//   出すのは lib/recommended.js の作品のうち、S1E1 の単語リストが共有キャッシュにもうある作品だけ（peekSharedVocab＝読むだけ・数えない）。
//   法務（ジャンル版 A・reports/おまかせボタン ブランド名 法務確認.md）: ブランド名・会社名を出さない／難しさの札を作らない／
//     ポスターは出さない（文字だけ）／特定の作品を有料で出さない。非提携の1行はホームの hm-fine と同じ文。
//   利用統計: omakase_open（札を開いた）・omakase_start（はじめるを押した）。回数だけ。
import { useEffect, useRef, useState } from 'react';
import { IconClose } from './icons/LineIcons';
import { peekSharedVocab } from '@/lib/api';
import { OMAKASE_GENRES, omakaseGenreLabel, omakaseOrder, levelMark } from '@/lib/recommended';
import { trackUsage } from '@/lib/usage';

export const OMAKASE_FINE = 'レベルは CineLearn が作品に付けた目安です。作品の権利者・配信サービスとは提携していません。';

// S1E1 が無かった作品（この端末の開いている間だけ覚える＝何度も確かめない）
const missingIds = new Set();

export function OmakaseCard({ userLevel, onStart, className = '' }) {
  const [open, setOpen] = useState(null); // { genre: key|null }
  const pick = (genre) => {
    trackUsage('omakase_open');
    setOpen({ genre });
  };
  return (
    <>
      <section className={`hm-card om-card ${className}`.trim()} aria-labelledby="om-card-h">
        <h2 id="om-card-h">何を観るか、まだ決めていない？</h2>
        <p>ジャンルを押すと、1つ選んで出します。</p>
        <div className="om-chips">
          {OMAKASE_GENRES.map((g) => (
            <button key={g.key} type="button" className="om-chip" onClick={() => pick(g.key)}>
              {g.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn-primary om-main" onClick={() => pick(null)}>
          おまかせで選ぶ
        </button>
      </section>
      {open && (
        <OmakaseSheet genre={open.genre} userLevel={userLevel} onStart={onStart} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

export function OmakaseSheet({ genre, userLevel, onStart, onClose }) {
  const [state, setState] = useState({ status: 'loading', item: null });
  const shownRef = useRef([]);
  const reqRef = useRef(0);

  const choose = async () => {
    const my = ++reqRef.current;
    setState((s) => ({ status: 'loading', item: s.item }));
    const order = omakaseOrder(genre, userLevel, { shown: shownRef.current, missing: [...missingIds] });
    for (const item of order) {
      const r = await peekSharedVocab({ tmdbId: item.tmdbId, season: 1, episode: 1, type: 'tv' });
      if (my !== reqRef.current) return;
      if (r.has) {
        shownRef.current = [...shownRef.current, item.tmdbId];
        setState({ status: 'ready', item });
        return;
      }
      if (!r.unavailable) missingIds.add(item.tmdbId);
    }
    // ほかに出せる作品が無い: 出していた作品があればそのまま（ほかの作品にするを押せなくする）、無ければ案内
    setState((s) => (s.item ? { status: 'ready', item: s.item, last: true } : { status: 'none', item: null }));
  };

  useEffect(() => {
    choose();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      reqRef.current++;
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const from = genre ? `${omakaseGenreLabel(genre)} から選びました` : '全部の作品から選びました';
  const { status, item } = state;
  const lv = item ? levelMark(item, userLevel) : '';
  const start = () => {
    if (!item) return;
    trackUsage('omakase_start');
    onClose?.();
    onStart?.(item);
  };

  return (
    <div className="om-shade" onClick={onClose}>
      <div className="om-sheet" role="dialog" aria-modal="true" aria-labelledby="om-sheet-h" onClick={(e) => e.stopPropagation()}>
        <div className="om-sheet-head">
          <p className="om-from">{from}</p>
          <button type="button" className="om-x" onClick={onClose} aria-label="閉じる">
            <IconClose size={18} />
          </button>
        </div>
        {status === 'none' ? (
          <>
            <h3 id="om-sheet-h" className="om-title">いまは出せる作品がありません</h3>
            <p className="om-reason">「作品を探す」から選べます。</p>
            <button type="button" className="btn-secondary om-other" onClick={onClose}>
              閉じる
            </button>
          </>
        ) : (
          <div className={status === 'loading' ? 'om-body is-loading' : 'om-body'} aria-busy={status === 'loading'}>
            <h3 id="om-sheet-h" className="om-title">
              <span>{item ? item.ja || item.title : '選んでいます…'}</span>
              {lv && <span className="om-lv">{lv} 目安</span>}
            </h3>
            <p className="om-reason">{item ? item.reason : ' '}</p>
            <p className="om-ep">シーズン1 第1話</p>
            <button type="button" className="btn-primary om-start" onClick={start} disabled={!item || status === 'loading'}>
              この作品ではじめる
              <span className="om-start-sub">単語リスト → すぐカード</span>
            </button>
            <button
              type="button"
              className="btn-secondary om-other"
              onClick={choose}
              disabled={status === 'loading' || state.last}
            >
              ほかの作品にする
            </button>
          </div>
        )}
        <p className="hm-fine om-fine">{OMAKASE_FINE}</p>
      </div>
    </div>
  );
}
