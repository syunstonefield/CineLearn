'use client';

import { IconClose, MarkText, IconSpeaker, IconLaptop, IconPhone, IconCircleQuestion, IconCircleWave, IconCircleCheck } from './icons/LineIcons';
import { useCardAutoplay } from '@/lib/useCardAutoplay';
import { AutoplaySwitch } from './AutoplaySwitch';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { aiExampleOf, isOtherSceneExample } from '@/lib/exampleBackfill';
import { useApp } from './AppProvider';
import { surfaceFormInExample } from '@/lib/subtitles';
import { speak } from '@/lib/speak';
import { chunkParts } from '@/lib/chunk';
import {
  loadSrs,
  isDue,
  isLearned,
  isMastered,
  reviewWord,
  restoreSrsEntry,
  subtitleCredit,
  loadHistory,
  activeWordKeys,
  getAgainWords,
} from '@/lib/storage';
import { AGAIN_BATCH } from '@/lib/againWords';
import { shouldShowBreak, LEARN_SETTINGS_GROUP } from '@/lib/reviewBreak';
import { countDueTomorrow, pickDueTomorrowWord, tomorrowSubLine } from '@/lib/tomorrowPreview';
import { LEARNED_LINE, MASTERED_LINE } from '@/lib/learnedTerms';
import { addExp, levelInfo, expForReviewSession } from '@/lib/exp';
import { awardReviewSession } from '@/lib/reviewAward';
import { ExpLine } from './ExpBlock';
import ReviewCinemaCard, { CinemaProgress } from './ReviewCinemaCard';
import { relatedPool, relatedViewFor, catReviewCards, catSheetData } from '@/lib/relatedView';
import WordMarks from './WordMarks';
import { getActiveWords, starWord, unstarWord, likeWord, sameWorkTitle } from '@/lib/words';
import { entryFromCard, sceneOf } from '@/lib/wordMarks';
import { canLikeMore, LIKE_CAP_PER_EPISODE } from '@/lib/liked';
import { trackUsage } from '@/lib/usage';
import { exitEventName, toDecile, reviewTimeEvent, reviewMixEvents, reviewExitDetailEvents, reviewNavTargetOf } from '@/lib/usageEvents';

const KEYS_SEEN_KEY = 'cl_review_keys_seen';

// 操作ヘルプ（初回に一度だけ自動表示・以後は右上の「?」）。
// 使い方ガイド（WelcomeTutorial）と同じスライド型モーダルにする（オーナー要望 2026-09-29）。
// PC＝キーボード、スマホ＝タップ/スワイプを各スライドに併記。Enter/Space/→ で次へ・← で戻る・Esc で閉じる。
const KEY_ICON = {
  width: 40, height: 40, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
};
// 各スライドは「スマホ → PC」の順で並べる（オーナー要望 2026-09-29）。
//   row = { dev:'📱'|'💻', keys:[...]（PC）| gesture:'…'（スマホ）, label }
const KEYS_SLIDES = [
  {
    icon: (
      <svg {...KEY_ICON}>
        <rect x="2.5" y="6" width="19" height="12" rx="2" />
        <line x1="7" y1="14.5" x2="17" y2="14.5" />
        <circle cx="7" cy="10" r="0.6" fill="currentColor" /><circle cx="10.3" cy="10" r="0.6" fill="currentColor" />
        <circle cx="13.7" cy="10" r="0.6" fill="currentColor" /><circle cx="17" cy="10" r="0.6" fill="currentColor" />
      </svg>
    ),
    title: '答え合わせ',
    desc: '答え合わせの前は採点できません（見ずに答えないため）。PCは右手だけで Shift → 矢印 と回せます。',
    rows: [
      { dev: 'sp', gesture: 'カードをタップ', label: '答え合わせ' },
      { dev: 'pc', keys: ['Shift', 'Space', 'Enter'], label: '答え合わせ' },
    ],
  },
  {
    icon: (
      <svg {...KEY_ICON}>
        <line x1="4" y1="12" x2="20" y2="12" /><polyline points="14 6 20 12 14 18" /><polyline points="10 6 4 12 10 18" />
      </svg>
    ),
    title: '採点する',
    desc: '右＝知ってた、左＝知らなかった。スワイプも矢印キーも同じ向きです。',
    rows: [
      { dev: 'sp', gesture: '右にスワイプ', label: '知ってた' },
      { dev: 'sp', gesture: '左にスワイプ', label: '知らなかった' },
      { dev: 'sp', gesture: 'ボタンをタップ', label: 'うろ覚え' },
      { dev: 'pc', keys: ['→', '3'], label: '知ってた' },
      { dev: 'pc', keys: ['↓', '2'], label: 'うろ覚え' },
      { dev: 'pc', keys: ['←', '1'], label: '知らなかった' },
    ],
  },
  {
    icon: (
      <svg {...KEY_ICON}>
        <polyline points="9 14 4 9 9 4" /><path d="M20 20v-7a4 4 0 0 0-4-4H4" />
      </svg>
    ),
    title: '押し間違えたら戻る',
    desc: '前のカードに戻って、採点を取り消してやり直せます。',
    rows: [
      { dev: 'sp', gesture: '左上の「↩ 前のカードに戻る」', label: '1枚戻る' },
      { dev: 'pc', keys: ['↑', 'Backspace'], label: '1枚戻る' },
    ],
  },
  {
    icon: (
      <svg {...KEY_ICON}>
        <circle cx="12" cy="12" r="9.5" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8v.5" /><circle cx="12" cy="17" r="0.7" fill="currentColor" />
      </svg>
    ),
    title: 'いつでも見返せます',
    desc: 'この操作ガイドは復習画面の右上「?」からいつでも開けます。',
  },
];

function Kbd({ k }) {
  return <kbd className="review-kbd">{k}</kbd>;
}

function KeysHelp({ onClose }) {
  const [step, setStep] = useState(0);
  const isFirst = step === 0;
  const isLast = step === KEYS_SLIDES.length - 1;
  const slide = KEYS_SLIDES[step];
  const next = () => (isLast ? onClose() : setStep((s) => s + 1));
  const prev = () => setStep((s) => Math.max(0, s - 1));

  // ガイド表示中はこちらがキーを受ける（ReviewModal 側は showKeys 中は何もしない）。
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (k === 'Enter' || k === ' ' || k === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (k === 'ArrowLeft') {
        e.preventDefault();
        prev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const renderKeys = (ks) =>
    ks.map((k, i) => (
      <span key={k}>
        {i > 0 && <span className="review-kbd-or">/</span>}
        <Kbd k={k} />
      </span>
    ));

  return (
    <div className="modal-overlay tutorial-overlay">
      <div className="modal-panel tutorial-panel" role="dialog" aria-modal="true" aria-label="復習の操作ガイド">
        <button className="modal-close tutorial-skip-x" onClick={onClose} aria-label="閉じる">
          <IconClose />
        </button>
        <div className="tutorial-body">
          <div className="onboarding-steps">
            {KEYS_SLIDES.map((_, i) => (
              <div key={i} className={'onboarding-step' + (i === step ? ' active' : '')} />
            ))}
          </div>
          <div className="tutorial-slide" key={step}>
            <div className="tutorial-badge">{slide.icon}</div>
            <h2 className="onboarding-title">{slide.title}</h2>
            <p className="tutorial-desc">{slide.desc}</p>
            {slide.rows && (
              <table className="review-keys-table">
                <tbody>
                  {slide.rows.map((r, i) => (
                    <tr key={i} className={r.dev === 'pc' ? 'is-pc' : 'is-mobile'}>
                      <td className="review-keys-dev" aria-label={r.dev === 'pc' ? 'PC' : 'スマホ'}>{r.dev === 'pc' ? <IconLaptop /> : <IconPhone />}</td>
                      <td>{r.keys ? renderKeys(r.keys) : <span className="review-keys-gesture">{r.gesture}</span>}</td>
                      <td>{r.label}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <div className="tutorial-footer">
          <button className="btn-primary" style={{ width: '100%' }} onClick={next}>
            {isLast ? '閉じる' : '次へ →'}
          </button>
          <div className="tutorial-subnav">
            {!isFirst && (
              <button className="btn-text-link" onClick={prev}>
                ← 戻る
              </button>
            )}
            {!isLast && (
              <button className="btn-text-link" onClick={onClose}>
                スキップ
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// 既存 startReview / renderReviewCard（SRSフラッシュカード）の再現。
export default function ReviewModal({ asPage = false }) {
  const { reviewWords, reviewAll, reviewAgain, closeReview, currentHistoryId, setCurrentHistoryId, profile, openWordbook, openReview, settings, updateSettings, cardDeck } = useApp();
  // 作品を選んだあとのカード（2026-11-12 カード中心・AppProvider openCardDeck）: 渡された並びのまま出し、終わり／✕ で
  //   cardDeck.onFinish(答えた語) を呼んで閉じる（終わりの画面は単語リストの画面が出す＝ここの完了画面・途中の成果画面は出さない）。
  // 10枚でひと区切り（オーナー決定 2026-11-12・案5）: 採点した枚数が 10・20…になった所で区切りの画面を出す（最後の1枚の後は出さず完了へ）。
  //   設定（プロフィールの settings.reviewBreak・既定は入＝1回の復習の語数と同じく同期する）で切れる。区切りの画面の「今後は表示しない」でも切れる。
  const breakOn = settings?.reviewBreak !== false;
  // 「知らなかった／うろ覚えの語をもう一度」（2026-11-12）: 'unknown'｜'shaky'｜null。成功は練習・今日 N回目に数えない・EXP は見直しと同じ。
  const again = reviewAgain || null;
  // ★ 覚えたい／♡ お気に入りの例文（2026-11-07 オーナー決定）: カードの裏に出す。my_words の行を語ごとに持ち、
  // 付けた回数を数えて完了画面から単語帳へ案内する（付けた時だけ・押しつけない）。
  const [marks, setMarks] = useState(() => new Map());
  const [markedWords, setMarkedWords] = useState(() => new Set()); // この回に★/♡を付けた語（外したら抜く）
  const markedRun = markedWords.size;
  const markWord = (word, on) =>
    setMarkedWords((s) => {
      const n = new Set(s);
      if (on) n.add(word);
      else n.delete(word);
      return n;
    });
  useEffect(() => {
    let alive = true;
    getActiveWords(profile?.id)
      .then((list) => {
        if (!alive) return;
        setMarks(new Map((list || []).map((w) => [String(w.word).toLowerCase(), w])));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [profile?.id, reviewWords]);
  const marksFor = (w) => {
    if (!w) return null;
    const row = marks.get(String(w.word).toLowerCase());
    const canLike = !!w.example && !!subtitleCredit(w) && w.source !== 'plus';
    return {
      starred: !!row && row.inWordbook !== false,
      liked: !!row?.liked,
      canLike,
      onStar: async (starred) => {
        const lower = String(w.word).toLowerCase();
        if (starred) {
          const r = await unstarWord(profile?.id, w.word);
          setMarks((m) => {
            const n = new Map(m);
            if (r === 'deleted') n.delete(lower);
            else if (n.has(lower)) n.set(lower, { ...n.get(lower), inWordbook: false });
            return n;
          });
          if (!marks.get(lower)?.liked) markWord(lower, false); // ♡も無ければ「付けた語」から抜く
          return;
        }
        const entry = entryFromCard(w);
        const merged = await starWord(profile?.id, entry);
        setMarks((m) => new Map(m).set(lower, merged || entry));
        markWord(lower, true);
      },
      onLike: async (liked) => {
        const lower = String(w.word).toLowerCase();
        if (!liked && !canLikeMore([...marks.values()], sceneOf(w))) {
          alert(`この話で保存できる例文は ${LIKE_CAP_PER_EPISODE} 件までです`);
          return;
        }
        const r = await likeWord(profile?.id, entryFromCard(w), !liked);
        setMarks((m) => {
          const n = new Map(m);
          if (r) n.set(lower, r);
          else n.delete(lower);
          return n;
        });
        if (!liked) markWord(lower, true);
        else if (!(r && r.inWordbook !== false)) markWord(lower, false); // ★も無ければ抜く
      },
    };
  };
  // 夕焼けシネマの見た目と復習の利用データは、復習タブのページ表示だけ（2026-11-07 オーナー決定）。
  // 予習の「じっくり覚える」（重ね表示・asPage=false）は従来の見た目のまま・予習の利用データにも数えない。
  const cinema = asPage;
  // 見た目だけ: 作品を選んだあとのカード（cardDeck）も今の復習のカード（明るい背景）にする。利用データ・区切り・明日の予告は cinema のまま（復習の数に混ぜない）。
  const look = asPage || !!cardDeck;

  // ページ表示（スマホの復習タブ）の間はページ全体のスクロールを止める（CSS: html.cl-review-lock）。
  // 下の TMDB 表記の分だけページが画面からはみ出し、上下に触るとカードがずれていた（オーナー報告 2026-10-20）。
  // 長いカードは .review-content の中だけでスクロールする。
  //   ★外すのは useLayoutEffect の後始末で＝復習を閉じた同じ描画の中で、下のタブバーが差し込まれる前に外す
  //   （useEffect だと「止めたままのページにタブバーを差し込み→あとで止めを外す」順になり、iPhone の WebKit で
  //    固定のタブバーがページと一緒にスクロールして途中に浮いた・オーナー実機 2026-11-09）。
  useLayoutEffect(() => {
    if (!look || !reviewWords) return;
    const root = document.documentElement;
    if (asPage) window.scrollTo(0, 0);
    root.classList.add('cl-review-lock');
    return () => root.classList.remove('cl-review-lock');
  }, [look, asPage, !!reviewWords]); // eslint-disable-line react-hooks/exhaustive-deps

  // 初期キュー：未学習 or 期日到来のみ・シャッフル（reviewWords が変わるたびに作り直す）
  const [queue, setQueue] = useState([]);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  // 近い意味の、学んだ語（復習のカードの裏だけ・「単語を学ぶ」には出さない・2026-11-17 オーナー決定）。
  //   候補（学んだ語の一覧）は復習を開いた時に1回だけ作る。法務の条件で出すのは 語・意味・作品名だけ（lib/relatedView.js）。
  //   拡張で保存した語（my_words＝marks の行・あとから届く）も候補に入れる（2026-11-18 オーナー決定・⑦の withMyWords）。
  //   ★/♡ を押すたびに作り直さないよう、語の顔ぶれ（キーの並び）が変わった時だけ作り直す。
  const myWordsSig = [...marks.values()].filter((r) => r.inWordbook !== false).map((r) => String(r.word).toLowerCase()).sort().join('|');
  const myWords = useMemo(() => [...marks.values()].filter((r) => r.inWordbook !== false), [myWordsSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const relPool = useMemo(() => ((cinema || !!cardDeck) && reviewWords ? relatedPool(myWords) : null), [cinema, cardDeck, reviewWords, myWords]); // 単語を学ぶのカード（cardDeck）にも出す（作品・予習部門の依頼・オーナー決定 2026-11-17）
  const relCache = useRef({ pool: null, map: new Map() });
  const relatedFor = (w) => {
    if (!relPool || !w) return null;
    if (relCache.current.pool !== relPool) relCache.current = { pool: relPool, map: new Map() }; // 候補が変わったら（my_words が届いた等）その場で作り直す
    const cache = relCache.current.map;
    const k = String(w.word || '').toLowerCase();
    if (!cache.has(k)) cache.set(k, relatedViewFor(w, relPool.pool, relPool.srs));
    return cache.get(k);
  };
  // カードの大の名前（感情 ›）から、その大の「カテゴリで復習」へ（今の復習は閉じる＝ここまでの答えは今までどおり記録）。
  //   カテゴリで復習の最中（カードに _catReview がある）は出さない。
  const goCatReview = (cat) => {
    const history = loadHistory();
    const words = catReviewCards(cat, history, loadSrs(), { activeKeys: activeWordKeys(history, myWords, sameWorkTitle), myWords });
    if (!words.length) return;
    trackUsage('cat_review_start');
    closeReview();
    setTimeout(() => {
      setCurrentHistoryId?.(null);
      openReview(words, { all: true });
    }, 0);
  };
  // カードの大の名前（○○ ›）は、復習を始めずに下から一覧のシートを出す（2026-11-17 オーナー）。
  //   シートの下のボタンを押した時だけ goCatReview（cat_review_start もその時だけ）。閉じたら元のカードのまま。
  const [catSheet, setCatSheet] = useState(null);
  const openCatSheet = () => {
    const history = loadHistory();
    const d = catSheetData(queue[idx], history, loadSrs(), activeWordKeys(history, myWords, sameWorkTitle), myWords);
    if (!d) return;
    setCatSheet(d);
    trackUsage('cat_sheet_open');
  };
  const relShownRef = useRef(new Set()); // related_shown は1回の復習で1語1回
  useEffect(() => {
    relShownRef.current = new Set();
  }, [reviewWords]); // 新しい復習を開いた時だけ（my_words が届いて候補を作り直しても数え直さない）
  useEffect(() => {
    const w = queue[idx];
    if (!flipped || !w || !relatedFor(w)) return;
    const k = String(w.word || '').toLowerCase();
    if (relShownRef.current.has(k)) return;
    relShownRef.current.add(k);
    trackUsage('related_shown');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flipped, idx, queue, relPool]);
  const [ratings, setRatings] = useState({}); // word -> quality
  const [promo, setPromo] = useState({ learned: [], mastered: [] });
  const [sessionInfo, setSessionInfo] = useState(null); // 完了時に記録
  // 再挑戦パス（😰知らなかったをもう一度）：採点しない＝「次へ」だけ（2026-09-21 オーナー提案）。
  //   同日2回目の成功は reviewWord が練習扱いにするので日程には元々効かなかったが、
  //   lastQuality/reviewCount の上書きと昇格ボーナスEXPの二重計上が残っていた。採点自体をやめて根絶。
  const [retryMode, setRetryMode] = useState(false);
  // 採点の取り消し用スナップショット（押し間違い救済）。1枚採点するごとに積む。
  const [undoStack, setUndoStack] = useState([]);
  // 途中でやめた時の成果画面（オーナー要望 2026-10-30「途中で辞めた時にも成果と EXP を表示したい」）。
  // ✕／オーバーレイで抜ける時、採点済みの語があれば閉じずに「ここまでで N語」の画面を出す。
  // 採点した語は reviewWord で SRS に入っているので、記録と EXP だけが抜けていた。
  const [partial, setPartial] = useState(false);
  // 記録＋EXP は1セッション1回（完了画面 or 途中の成果画面 or 画面を離れた時のアンマウント）。
  const awardedRef = useRef(false);
  // ボトムナビ等でこの画面ごと離れた時（成果画面を出せない経路）は、採点した分だけ黙って記録する。
  const latestRef = useRef(null);
  // 操作ヘルプ（キー／スワイプ）。初めて復習を開いた時に一度だけ自動表示し、以後は右上の「?」から
  // （オーナー要望 2026-09-29）。既読は端末ローカル（cl_review_keys_seen）。
  const [showKeys, setShowKeys] = useState(false);
  useEffect(() => {
    if (!reviewWords) return;
    try {
      if (localStorage.getItem(KEYS_SEEN_KEY) === '1') return;
      localStorage.setItem(KEYS_SEEN_KEY, '1');
    } catch {
      return;
    }
    setShowKeys(true);
  }, [reviewWords]);
  const initKey = useMemo(() => (reviewWords ? reviewWords.map((w) => w.word).join('|') : ''), [reviewWords]);
  // もう一度の「続きの N語」: 今回の続きで既に出した語（小文字）。復習タブから新しく始めた時だけ空にする。
  const againSeenRef = useRef(new Set());
  const againContRef = useRef(false);
  // 区切り: 出している所（採点した枚数）と、この回で出し終えた所（戻るで取り消して答え直した時に二度出さない）
  const [breakAt, setBreakAt] = useState(null);
  // 「今後は表示しない」を押した直後の短い知らせ（外の AI の感想・オーナー決定 2026-11-12）: 戻し方（設定）を伝える。
  //   次のカードはそのまま出す（流れを止めない）・進み具合の行の上に重ねる（ボタンには重ねない）・4秒で消える。
  const [breakHiddenNote, setBreakHiddenNote] = useState(false);
  useEffect(() => {
    if (!breakHiddenNote) return undefined;
    const t = setTimeout(() => setBreakHiddenNote(false), 4000);
    return () => clearTimeout(t);
  }, [breakHiddenNote]);
  const breaksShownRef = useRef(new Set());
  const [builtKey, setBuiltKey] = useState(null);

  // reviewWords がセットされたらキューを構築（レンダー中の同期初期化）
  if (reviewWords && builtKey !== initKey) {
    const srs = loadSrs();
    const q = reviewWords
      .filter((w) => {
        // reviewAll（半券のシーン記憶カード）は期日に関係なく全語を出す＝場面を必ず振り返れる。
        if (reviewAll) return true;
        const e = srs[w.word.toLowerCase()];
        return !e || isDue(e);
      })
      // もう一度は「答えた日が新しい順」のまま（lib/againWords.js）。それ以外は混ぜる
      .sort(again || cardDeck ? () => 0 : () => Math.random() - 0.5);
    if (again) {
      if (!againContRef.current) againSeenRef.current = new Set();
      againContRef.current = false;
      q.forEach((w) => againSeenRef.current.add(String(w.word || '').toLowerCase()));
    }
    setQueue(q);
    setIdx(0);
    setFlipped(false);
    setBreakAt(null);
    breaksShownRef.current = new Set();
    setRatings({});
    setPromo({ learned: [], mastered: [] });
    setSessionInfo(null);
    setRetryMode(false);
    setUndoStack([]);
    setPartial(false);
    awardedRef.current = false;
    setBuiltKey(initKey);
  }

  latestRef.current = { queue, idx, ratings, promo, retryMode, again, currentHistoryId, flipped };

  // 利用データ（復習の流れ・lib/usage.js・法務 2026-11-07）: 始めた／終えた／何割で・どう抜けたか／答えの内訳／
  //   1枚の時間の幅。固定の名前と回数だけ（語・作品・カード番号は送らない）。知らなかった語のもう一度は数えない。
  const usageRef = useRef({ key: null, ended: true, shownAt: 0 });
  const recordReviewExit = (how) => {
    const u = usageRef.current;
    if (!cinema || u.ended || u.again) return;
    u.ended = true;
    const st = latestRef.current;
    trackUsage(exitEventName('review', toDecile(st.idx, st.queue.length), how));
    // 抜けた理由の見分け（2026-11-14・lib/usageEvents.js REVIEW_EXIT_EVENTS）: めくる前／後・はじめての語／期限の語・
    //   そのカードが出てからの時間の幅・別の画面への行き先（押してから2秒以内の時だけ）。語やカード番号は送らない。
    const card = st.queue[st.idx];
    if (card) {
      const nav = navTargetRef.current;
      const target = nav && Date.now() - nav.at < 2000 ? nav.tab : null;
      reviewExitDetailEvents({
        flipped: !!st.flipped,
        isNew: !!u.newWords?.has(String(card.word || '').toLowerCase()),
        sec: (Date.now() - u.shownAt) / 1000,
        how,
        target,
      }).forEach((n) => trackUsage(n));
    }
  };
  const navTargetRef = useRef(null);
  const exitRef = useRef(recordReviewExit);
  exitRef.current = recordReviewExit;
  useEffect(() => {
    if (!cinema || !builtKey || retryMode || !queue.length) return;
    if (usageRef.current.key === builtKey) return; // 開発時の二重実行でも1回
    // はじめての語＝回を始めた時に SRS に無い語（抜けた時のカードの見分けと、始めた時の内訳の幅に使う）
    const srsNow = again ? {} : loadSrs();
    const newWords = new Set(again ? [] : queue.map((w) => String(w.word || '').toLowerCase()).filter((k) => !srsNow[k]));
    usageRef.current = { key: builtKey, ended: false, shownAt: Date.now(), again: !!again, newWords };
    // もう一度は今日の復習の流れ（review_*）と混ぜない＝別の名前で始めた回数だけ
    trackUsage(again ? (again === 'unknown' ? 'again_unknown_start' : 'again_shaky_start') : 'review_start');
    if (!again) reviewMixEvents(newWords.size, queue.length - newWords.size).forEach((n) => trackUsage(n));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cinema, builtKey, retryMode, queue.length, again]);
  useEffect(() => {
    usageRef.current.shownAt = Date.now(); // 1枚の時間＝カードが出てから答えるまで
  }, [idx, builtKey]);
  useEffect(() => {
    const u = usageRef.current;
    if (!cinema || retryMode || u.ended || !queue.length || idx < queue.length) return;
    u.ended = true;
    trackUsage(u.again ? 'again_done' : 'review_done');
  }, [cinema, retryMode, idx, queue.length]);
  const aliveRef = useRef(false);
  useEffect(() => {
    if (!cinema) return undefined;
    aliveRef.current = true;
    const onHide = () => exitRef.current('close');
    window.addEventListener('pagehide', onHide);
    // 別の画面へ抜けた時の行き先（ヘッダーのロゴ・＋ 作品・… の中ほか・lib/usageEvents.js reviewNavTargetOf）。押した物の固定名を覚えるだけ
    const onNavClick = (e) => {
      const tab = reviewNavTargetOf(e.target);
      if (tab) navTargetRef.current = { tab, at: Date.now() };
    };
    document.addEventListener('click', onNavClick, true);
    return () => {
      aliveRef.current = false;
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('click', onNavClick, true);
      // ボトムナビ等で画面ごと離れた。開発時の二重実行（外して→付け直す）では数えない（予習カードと同じ作法）
      setTimeout(() => !aliveRef.current && exitRef.current('nav'), 0);
    };
  }, [cinema]);

  useEffect(
    () => () => {
      const st = latestRef.current;
      if (!st || awardedRef.current || st.retryMode || st.again) return; // もう一度は今日 N回目に数えない
      const rated = st.queue.slice(0, st.idx).filter((w) => st.ratings[w.word] != null);
      if (!rated.length) return;
      awardedRef.current = true;
      awardReviewSession({ queue: rated, ratings: st.ratings, promo: st.promo, historyId: st.currentHistoryId });
    },
    []
  );

  // カード（cardDeck）: 最後の1枚に答えたら、単語リストの画面の終わりの画面へ渡して閉じる。
  const deckDone = !!cardDeck && !!reviewWords && builtKey === initKey && queue.length > 0 && idx >= queue.length;
  //   opts.stop＝区切りの画面の「ここまでにする」で終えた（2026-11-13 オーナー指摘: 終わりの画面を挟まずホームへ＝呼ぶ側が決める）
  //   2026-12-12 案A（作品・予習と決めた受け渡し）: opts に counts＝{ unknown, shaky, known }（この回の始めからの累計）と
  //   reason（'done'＝全部めくった／'stop'＝ここまでにする／'x'＝✕／'list'＝単語リスト）を足す。
  //   区切りの下の行は go: 'quiz'（4択クイズで確かめる）／'watch'（観に行く）＝②の onFinish が行き先を決める。
  const finishDeck = (opts) => {
    const answered = queue.filter((w) => ratings[w.word] != null);
    const cnt = (q) => answered.filter((w) => ratings[w.word] === q).length;
    const counts = { unknown: cnt(0), shaky: cnt(3), known: cnt(5) };
    const cb = cardDeck?.onFinish;
    closeReview();
    cb?.(answered, { reason: 'done', ...(opts || {}), counts });
  };
  useEffect(() => {
    if (deckDone) finishDeck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckDone]);

  // 音声の自動再生（「単語を学ぶ」のカード＝作品・予習 2026-11-13／復習のカード＝復習・クイズ 2026-11-13・設定 cardAutoplay）。
  //   読む文字はカードの🔊と同じ（連語があれば連語）。鳴らすのはカードが出た時だけ（めくる・答え合わせ・3つの答えでは鳴らさない）。
  //   区切り・完了・途中でやめた画面では鳴らさない。予習の重ね表示（旧カード・look でない時）にはつけない。
  const autoW = look && reviewWords && !partial ? queue[idx] : null;
  const autoCp = autoW ? chunkParts(autoW.chunk, autoW.word, autoW.pos) : null;
  useCardAutoplay({
    text: autoW ? (autoCp ? autoW.chunk : autoW.word) : '',
    index: idx,
    active: !!autoW && breakAt == null && !deckDone,
  });

  if (!reviewWords) return null;

  const done = idx >= queue.length;
  const ratedCount = retryMode ? 0 : Object.keys(ratings).length;
  // ✕／オーバーレイ：途中で採点済みの語があれば成果画面へ。0語・完了後・再挑戦パスはそのまま閉じる。
  const requestClose = () => {
    if (cardDeck) return finishDeck({ reason: 'x' }); // カードはいつでも✕で抜けられる（答えた分は記録済み）
    if (!done) recordReviewExit('x');
    if (!done && !partial && ratedCount > 0) setPartial(true);
    else closeReview();
  };
  const overlayClick = (e) => {
    if (e.target === e.currentTarget) requestClose();
  };

  const rate = (q) => {
    const w = queue[idx];
    // 再挑戦パスは見直すだけ＝SRS・採点・昇格に触れず次のカードへ
    if (retryMode) {
      setUndoStack((st) => [...st, { word: w.word }]);
      setFlipped(false);
      setIdx((i) => i + 1);
      return;
    }
    const srs = loadSrs();
    const before = srs[w.word.toLowerCase()];
    const wasLearned = isLearned(before);
    const wasMastered = isMastered(before);
    // 取り消し用に採点前の状態を保存（SRSエントリは複製・新規語は undefined のまま）
    setUndoStack((st) => [...st, { word: w.word, before: before ? { ...before } : undefined, promo, ratings }]);
    reviewWord(w.word, q, w._src, { practice: !!again }); // 出所（最初に出会った作品/話）を SRS に固定（拡張の再会表示用）。もう一度の成功は練習
    if (cinema && !again) {
      trackUsage(q === 0 ? 'review_ans_fail' : q === 3 ? 'review_ans_hard' : 'review_ans_easy');
      const t = reviewTimeEvent((Date.now() - usageRef.current.shownAt) / 1000);
      if (t) trackUsage(t);
    }
    const after = loadSrs()[w.word.toLowerCase()];
    const newPromo = { learned: [...promo.learned], mastered: [...promo.mastered] };
    if (!wasLearned && isLearned(after)) newPromo.learned.push(w.word);
    if (!wasMastered && isMastered(after)) newPromo.mastered.push(w.word);
    setPromo(newPromo);
    setRatings((r) => ({ ...r, [w.word]: q }));
    setFlipped(false);
    setIdx((i) => i + 1);
    // 10枚でひと区切り（復習タブのページ表示・採点する回だけ＝今日の復習・作品の復習・もう一度。見直しは採点しないので出さない）
    const answered = idx + 1;
    // カード（cardDeck）の「残りの単語も見る」（breaks）も、同じ10語ごとの区切りを出す（2026-11-12 オーナー決定）
    if ((cinema || cardDeck?.breaks) && shouldShowBreak(answered, queue.length, breakOn, breaksShownRef.current)) {
      breaksShownRef.current.add(answered);
      setBreakAt(answered);
    }
  };

  // 直前の採点を取り消して1枚戻る（意味を開いた状態で戻す＝すぐ採点し直せる）。
  const undo = () => {
    const snap = undoStack[undoStack.length - 1];
    if (!snap || idx === 0) return;
    if (!retryMode) {
      restoreSrsEntry(snap.word, snap.before);
      setPromo(snap.promo);
      setRatings(snap.ratings);
    }
    setUndoStack((st) => st.slice(0, -1));
    setIdx((i) => i - 1);
    setFlipped(true);
  };

  const showDone = done || partial;
  const showBreak = breakAt != null && !showDone;
  // 区切りの画面: 続ける／ここまでにする（✕ と同じ＝答えた分は記録して「ここまで復習しました」）／今後は表示しない（設定を切って続ける）
  const continueAfterBreak = () => setBreakAt(null);
  const stopAtBreak = () => {
    if (cardDeck) return finishDeck({ stop: true, reason: 'stop' }); // カードの「ここまでにする」＝ホームへ（作品・予習の onFinish・答えた分は記録済み・2026-11-13）
    recordReviewExit('x');
    setBreakAt(null);
    setPartial(true);
  };
  const hideBreaks = () => {
    updateSettings({ reviewBreak: false });
    setBreakAt(null);
    setBreakHiddenNote(true);
  };

  // PCのキーボード操作（オーナー要望 2026-09-29・割り当てはスワイプの左右と一致させる）。
  //   Space/Enter/Shift＝答え合わせ（意味を開く）。開いた後: →知ってた ←知らなかった ↓うろ覚え ↑/Backspace 前に戻る。
  //   1/2/3 も同じ（Anki 経験者向け）。開く前の矢印は無効（見ずに採点させない＝スワイプと同じ）。
  //   再挑戦パス（採点なし）は Space/Enter/→ のどれでも次へ。入力欄にフォーカス中は無効。
  useEffect(() => {
    if (!reviewWords) return undefined;
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      const tag = (t?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable) return;
      if (showKeys) return; // ガイド表示中は KeysHelp 側が受ける
      if (catSheet) return; // 大の一覧のシートを開いている間は採点しない（Esc はシート側が受ける）
      if (showDone) return;
      if (showBreak) {
        // 区切りの画面では Enter／Space で「続ける」だけ（矢印で採点が飛ばないように）
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          continueAfterBreak();
        }
        return;
      }
      if (e.repeat) return; // 押しっぱなしで複数枚進まない（特に Shift／矢印）
      const k = e.key;
      // Shift 単押しも「答え合わせ」にする＝右手だけで Shift→矢印 と回せる（オーナー要望 2026-10-01）
      const isOpen = k === ' ' || k === 'Enter' || k === 'Shift';
      if (!flipped) {
        if (isOpen) {
          e.preventDefault();
          setFlipped(true);
        } else if (k === 'ArrowUp' || k === 'Backspace') {
          if (idx > 0) {
            e.preventDefault();
            undo();
          }
        }
        return;
      }
      if (retryMode) {
        if (isOpen || k === 'ArrowRight') {
          e.preventDefault();
          rate(null);
        } else if (k === 'ArrowUp' || k === 'Backspace') {
          if (idx > 0) {
            e.preventDefault();
            undo();
          }
        }
        return;
      }
      // 近い意味の語の札に印がある時の Space/Enter は、その札を開く（採点しない）
      if (isOpen && e.target?.closest?.('.rc-rel-chip')) return;
      const map = { ArrowRight: 5, 3: 5, ArrowLeft: 0, 1: 0, ArrowDown: 3, 2: 3 };
      if (k in map) {
        e.preventDefault();
        rate(map[k]);
      } else if (k === 'ArrowUp' || k === 'Backspace') {
        if (idx > 0) {
          e.preventDefault();
          undo();
        }
      } else if (isOpen) {
        e.preventDefault(); // 開いた後の Space/Enter は何もしない（連打で採点が飛ぶ事故を防ぐ）
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewWords, showKeys, catSheet, showDone, showBreak, flipped, retryMode, idx, queue, promo, ratings, undoStack]);
  // 進捗バー：消化済み（idx）/ 全体。完了画面では満タン表示。
  const pct = queue.length ? Math.round(((done ? queue.length : idx) / queue.length) * 100) : 0;

  if (deckDone) return null; // フックを全部呼んだあと（早い return の後にもフックがあるため・2026-11-12）
  return (
    <div
      className={
        asPage ? 'screen active review-screen review-cinema' : cardDeck ? 'screen active review-screen review-cinema review-deck' : 'modal-overlay review-overlay'
      }
      id={asPage ? 'screen-review' : undefined}
      style={look ? undefined : { display: 'flex' }}
      onClick={look ? undefined : overlayClick}
    >
      <div className={look ? 'review-panel' : 'modal-panel review-modal-panel'}>
        <div className="modal-header">
          <span className="modal-title">{'🃏 カード' /* 2026-12-12 案A: 題は「カード」に一本化（単語を学ぶ／復習 とも） */}</span>
          <span className="review-head-btns">
            {cardDeck?.onList && (
              <button
                type="button"
                className="review-list-link"
                onClick={() => {
                  const cb = cardDeck.onList;
                  finishDeck({ reason: 'list' });
                  cb();
                }}
              >
                単語リスト
              </button>
            )}
            {look && <AutoplaySwitch />}
            <button
              type="button"
              className="modal-close review-keys-btn"
              onClick={() => setShowKeys((v) => !v)}
              aria-label="操作方法"
              title="操作方法（キーボード／スワイプ）"
            >
              ?
            </button>
            <button className="modal-close" onClick={requestClose} aria-label="閉じる">
            <IconClose />
          </button>
          </span>
        </div>
        {showKeys && <KeysHelp onClose={() => setShowKeys(false)} />}
        {catSheet && (
          <CatSheet
            data={catSheet}
            cardOf={(word) => {
              const k = String(word || '').toLowerCase();
              return (relPool?.pool || []).find((x) => String(x.word || '').toLowerCase() === k) || null;
            }}
            marksFor={marksFor}
            canStart={!cardDeck}
            onClose={() => setCatSheet(null)}
            onStart={() => {
              const cat = catSheet.cat;
              setCatSheet(null);
              goCatReview(cat);
            }}
          />
        )}
        {breakHiddenNote && !showDone && !showBreak && look && (
          <div className="rc-break-toast-wrap">
            <p className="rc-break-toast" role="status">
              ひと区切りを止めました（設定で戻せます）
            </p>
          </div>
        )}
        {!showDone && !showBreak && look && (
          <CinemaProgress
            idx={idx}
            total={queue.length}
            label={cardDeck ? 'この話の単語' : queue[0]?._catReview ? `「${queue[0]._catReview}」の語` : again === 'unknown' ? '知らなかった語' : again === 'shaky' ? 'うろ覚えの語' : undefined}
            hideTotal={!!cardDeck?.breaks}
          />
        )}
        {!showDone && !look && (
          <div className="review-progress" aria-hidden="true">
            <span className="review-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        )}
        <div className={'review-content' + (showDone || showBreak ? ' is-done' : '')}>
          {showBreak ? (
            <ReviewBreak
              key={breakAt}
              count={breakAt}
              sub={cardDeck?.subtitle}
              answered={queue.slice(0, breakAt).filter((w) => ratings[w.word] != null)}
              ratings={ratings}
              onContinue={continueAfterBreak}
              onStop={stopAtBreak}
              onHide={hideBreaks}
              onQuiz={cardDeck ? () => finishDeck({ go: 'quiz', reason: 'go' }) : undefined}
              onWatch={cardDeck ? () => finishDeck({ go: 'watch', reason: 'go' }) : undefined}
            />
          ) : showDone ? (
            <ReviewDone
              showTomorrow={cinema}
              queue={partial ? queue.slice(0, idx) : queue}
              partial={partial}
              awardedRef={awardedRef}
              ratings={ratings}
              promo={promo}
              currentHistoryId={currentHistoryId}
              sessionInfo={sessionInfo}
              setSessionInfo={setSessionInfo}
              retryMode={retryMode}
              onRetryFailed={(failed) => {
                setQueue(failed);
                setIdx(0);
                setFlipped(false);
                setRatings({});
                setPromo({ learned: [], mastered: [] }); // 1周目の昇格を完了画面で再表示・再加算しない
                setUndoStack([]);
                setPartial(false);
                awardedRef.current = false; // 再挑戦パスは別の1回（カード×2だけ・昇格ボーナス無し）
                setRetryMode(true);
              }}
              onDone={closeReview}
              again={again}
              nextAgain={
                again
                  ? () => {
                      const hist = loadHistory();
                      const mw = [...marks.values()];
                      const keys = activeWordKeys(hist, mw, sameWorkTitle);
                      return getAgainWords(again, hist, loadSrs(), mw, keys, againSeenRef.current).slice(0, AGAIN_BATCH);
                    }
                  : null
              }
              onNextAgain={(words) => {
                trackUsage('again_next');
                againContRef.current = true;
                openReview(words, { again });
              }}
              markedRun={markedRun}
              onOpenWordbook={openWordbook}
            />
          ) : look ? (
            <ReviewCinemaCard
              word={queue[idx]}
              marks={marksFor(queue[idx])}
              related={cinema || cardDeck ? relatedFor(queue[idx]) : null}
              onRelatedTap={() => trackUsage('related_tap')}
              onCatTap={queue[idx]?._catReview ? null : openCatSheet}
              flipped={flipped}
              retryMode={retryMode}
              onFlip={() => setFlipped(true)}
              onRate={rate}
              onUndo={idx > 0 ? undo : null}
            />
          ) : (
            <ReviewCard
              word={queue[idx]}
              marks={marksFor(queue[idx])}
              idx={idx}
              total={queue.length}
              flipped={flipped}
              retryMode={retryMode}
              onFlip={() => setFlipped(true)}
              onRate={rate}
              onUndo={idx > 0 ? undo : null}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function ReviewCard({ word: w, marks, idx, total, flipped, retryMode, onFlip, onRate, onUndo }) {
  // スワイプ採点：右=知ってた(5) / 左=知らなかった(0)。
  // うろ覚え(3)は3択ボタンで常時選べる（中間はSM-2の肝なのでジェスチャーに潰さない）。
  // 判定は意味を表示（flipped）してから有効。
  const touch = useRef({ x: 0, y: 0 });
  const onTouchStart = (e) => {
    const t = e.changedTouches[0];
    touch.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e) => {
    if (!flipped) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touch.current.x;
    const dy = t.clientY - touch.current.y;
    if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy)) onRate(retryMode ? null : dx > 0 ? 5 : 0);
  };

  return (
    <div className="review-card" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="review-card-head">
        {/* 押し間違い救済：直前の採点を取り消して戻る（1枚目には無い）。 */}
        {onUndo ? (
          <button type="button" className="review-undo" onClick={onUndo}>
            ↩ 前のカードに戻る
          </button>
        ) : (
          <span />
        )}
        <div className="review-counter">
          {idx + 1} / {total}
        </div>
      </div>
      {/* 本文（単語＋意味＋例文）＝画面中央に配置。採点/確認ボタンは下端(review-card-actions)。
          カード本文のタップでも意味を表示できる（片手操作・2026-07-03 実使用フィードバック#1。
          🔊等のボタンは除外。スワイプは移動量で click が抑止されるため干渉しない）。 */}
      <div
        className="review-card-body"
        onClick={(e) => {
          if (flipped || e.target.closest('button')) return;
          onFlip();
        }}
      >
        {/* #19: チャンクがあれば「look forward to」のような連語で表示（対象語を強調）。
            単語単体より実際の使われ方の塊で覚える方が応用が効く。無い語は従来どおり単語のみ。 */}
        {(() => {
          const cp = chunkParts(w.chunk, w.word, w.pos);
          const label = cp ? w.chunk : w.word;
          return (
            // チャンク表示: 対象語はフルサイズ・accent のまま、周辺語だけ小さく淡く
            // （カード全体を縮めると単語が小さく感じる・実機フィードバック 2026-07-16）
            <div className="review-word-big" style={cp ? { lineHeight: 1.25 } : undefined}>
              {cp && cp.hit ? (
                <>
                  <span style={{ fontSize: '0.5em', color: 'var(--text-muted)', fontWeight: 600 }}>{cp.before}</span>
                  {cp.hit}
                  <span style={{ fontSize: '0.5em', color: 'var(--text-muted)', fontWeight: 600 }}>{cp.after}</span>
                </>
              ) : (
                w.word
              )}
              <button
                type="button"
                className="review-speak"
                aria-label="発音を聞く"
                onClick={(ev) => {
                  ev.stopPropagation();
                  speak(label);
                }}
              >
                <IconSpeaker />
              </button>
            </div>
          );
        })()}
        {w.pos && (
          <div className="review-pos-tag">
            {w.pos}
            {(() => {
              const sf = surfaceFormInExample(w.example, w.word);
              return sf ? <span className="pos-surface">例文では {sf}</span> : null;
            })()}
          </div>
        )}
        {flipped && (
          <div className="review-answer" style={{ display: 'block' }}>
            <div className="review-def-text">{w.definition || ''}</div>
            {w.example && (
              <div className="review-example-text">
                <div>
                  &quot;{w.example}&quot;
                  <button
                    type="button"
                    className="review-speak review-speak-sm"
                    aria-label="例文を聞く"
                    onClick={() => speak(w.example)}
                  >
                    <IconSpeaker />
                  </button>
                </div>
                {w.example_ja && <div className="review-example-ja">{w.example_ja}</div>}
                {/* 出所明示（著作権法48条）：例文を引いた作品・話・字幕元 */}
                {subtitleCredit(w) && <div className="review-example-source">{subtitleCredit(w)}</div>}
                {isOtherSceneExample(w) && <div className="review-example-source">この回の別の場面のセリフです</div>}
              </div>
            )}
            {/* AI 作例（2026-10-31）: 字幕から例文が取れなかった語。字幕の引用ではないので “…” と出所を付けず明示する */}
            {!w.example && aiExampleOf(w) && (
              <div className="review-example-text">
                <div>
                  {aiExampleOf(w).en}
                  <button
                    type="button"
                    className="review-speak review-speak-sm"
                    aria-label="例文を聞く"
                    onClick={() => speak(aiExampleOf(w).en)}
                  >
                    <IconSpeaker />
                  </button>
                </div>
                {aiExampleOf(w).ja && <div className="review-example-ja">{aiExampleOf(w).ja}</div>}
                <div className="review-example-source">AI 作例（ドラマのセリフではありません）</div>
              </div>
            )}
            {/* ★ 覚えたい／♡ お気に入りの例文（2026-11-07）＝意味を見た後に。見た目の確認は復習・クイズ部門 */}
            {marks && <WordMarks {...marks} compact />}
          </div>
        )}
      </div>
      <div className="review-card-actions">
        {!flipped ? (
          <>
            <button className="review-flip" onClick={onFlip}>
              タップして答え合わせ →
            </button>
            <div className="review-key-hint" aria-hidden="true">
              <kbd>Shift</kbd> / <kbd>Space</kbd> で答え合わせ
            </div>
          </>
        ) : retryMode ? (
          // 再挑戦パス：採点ボタンを出さず「次へ」だけ
          <>
            <button className="review-flip review-next" onClick={() => onRate(null)}>
              次へ →
            </button>
            <div className="review-key-hint" aria-hidden="true">
              <kbd>Shift</kbd> / <kbd>Space</kbd> / <kbd>→</kbd> 次へ　<kbd>↑</kbd> 戻る
            </div>
          </>
        ) : (
          <>
            <div className="review-rate-btns">
              <button className="btn-rate btn-rate-fail" onClick={() => onRate(0)}>
                <span className="btn-rate-emoji" aria-hidden="true"><IconCircleQuestion /></span>
                <span className="btn-rate-label">知らなかった</span>
                <span className="btn-rate-sub">覚え直す</span>
              </button>
              <button className="btn-rate btn-rate-hard" onClick={() => onRate(3)}>
                <span className="btn-rate-emoji" aria-hidden="true"><IconCircleWave /></span>
                <span className="btn-rate-label">うろ覚え</span>
                <span className="btn-rate-sub">あとで復習</span>
              </button>
              <button className="btn-rate btn-rate-easy" onClick={() => onRate(5)}>
                <span className="btn-rate-emoji" aria-hidden="true"><IconCircleCheck /></span>
                <span className="btn-rate-label">知ってた！</span>
                <span className="btn-rate-sub">次へ進む</span>
              </button>
            </div>
            <div className="review-swipe-hint" aria-hidden="true">
              ← 知らなかった　｜　知ってた →
            </div>
            <div className="review-key-hint" aria-hidden="true">
              <kbd>←</kbd> 知らなかった　<kbd>↓</kbd> うろ覚え　<kbd>→</kbd> 知ってた　<kbd>↑</kbd> 戻る
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// 10枚でひと区切りの画面（オーナー決定 2026-11-12・見本 reports/review-card-ui-2026-11-12/mock.html）。
//   2026-12-12 動線の簡略化 案A（見本 reports/flow-simplify-2026-12-12/ の A-4）: 題は「N枚 学習しました」（2026-12-12 オーナー決定で「めくりました」から変更）・ここまでに答えた語の
//   知らなかった／うろ覚え／知ってた の数・明日の数（0 は出さない）・同じ大きさの「つづける」「ここまでにする」・
//   下の行「4択クイズで確かめる」「観に行く」（カード＝cardDeck の時だけ・行き先は②の onFinish の go）。
//   残りの数・「あと○語」は出さない（罪悪感UI禁止）。答えた分は reviewWord で記録済み。
function ReviewBreak({ count, sub, answered = [], ratings = {}, onContinue, onStop, onHide, onQuiz, onWatch }) {
  const [tomorrow] = useState(() => countDueTomorrow(answered, loadSrs()));
  const n = (q) => answered.filter((w) => ratings[w.word] === q).length;
  const counts = [
    ['t-fail', '知らなかった', n(0)],
    ['t-hard', 'うろ覚え', n(3)],
    ['t-easy', '知ってた', n(5)],
  ];
  return (
    <div className="rd rd-break">
      <div className="rd-body">
        <DoneHero title={`${count}枚 学習しました`} sub={sub || undefined} />
        <div className="rd-break-counts">
          {counts.map(([cls, label, v]) => (
            <span key={cls} className={'rd-break-count ' + cls}>
              {label} <b>{v}</b>
            </span>
          ))}
        </div>
        {tomorrow > 0 && (
          <p className="rd-break-tomorrow">
            明日 復習できる単語 <b>{tomorrow}</b>個
          </p>
        )}
        <button type="button" className="rd-break-hide" onClick={onHide}>
          今後は表示しない
        </button>
        {/* 戻し方を先に伝える（うっかり押しても困らないように・2026-11-12） */}
        <p className="rd-break-note">設定の『{LEARN_SETTINGS_GROUP}』から戻せます</p>
      </div>
      <div className="rd-actions">
        <button type="button" className="rd-btn1" onClick={onContinue}>
          つづける
        </button>
        <button type="button" className="rd-btn2 rd-btn-same" onClick={onStop}>
          ここまでにする
        </button>
        {(onQuiz || onWatch) && (
          <div className="rd-break-links">
            {onQuiz && (
              <button type="button" className="rd-break-link" onClick={onQuiz}>
                4択クイズで確かめる<span aria-hidden="true">›</span>
              </button>
            )}
            {onWatch && (
              <button type="button" className="rd-break-link" onClick={onWatch}>
                観に行く<span aria-hidden="true">›</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// partial＝途中でやめた時の成果画面（queue は採点済みの語だけ）。文言はやった分だけを肯定的に
// （「未完了」「あと○語」は出さない＝罪悪感UI禁止）。awardedRef＝親と共有する「記録済み」旗。
// 完了画面（2026-11-09 オーナー OK のモックどおり＝reports/review-complete-redesign-2026-11-09/）:
//   主役は「復習完了！」・一般的なカチンコの線画・EXP とレベルを白いカード1枚に・結果は同じ形のタイル3枚（淡い色のまま）・
//   単語一覧と今日の記録は折りたたみ（最初は閉じる）・ボタンは画面の下に固定。途中でやめた時・見直し完了も同じ形。
//   罪悪感UI禁止: 「知らなかった」を赤や怖がる顔で強調しない（くすんだ淡い色・顔の絵文字なし）。
function DoneClapper() {
  // 一般的なカチンコの線画（実在のロゴ・配色に寄せない）
  return (
    <svg className="rd-clap" width="54" height="49" viewBox="0 0 64 58" aria-hidden="true">
      <g transform="rotate(-12 10 22)">
        <rect x="6" y="12" width="50" height="11" rx="2.5" className="rd-clap-body" />
        <path d="M13 12l-5 11M24 12l-5 11M35 12l-5 11M46 12l-5 11M57 12l-5 11" className="rd-clap-stripe" strokeWidth="4.2" />
      </g>
      <rect x="6" y="24" width="52" height="30" rx="4" className="rd-clap-body" />
      <path d="M6 31h52" className="rd-clap-stripe" strokeWidth="2" opacity=".85" />
      <path d="M28 37.5v10l8.5-5z" className="rd-clap-play" />
      <circle cx="9.5" cy="24" r="2.6" className="rd-clap-pin" />
    </svg>
  );
}

const Sparkle = ({ className, size, style }) => (
  <svg className={'rd-spark ' + className} style={style} width={size} height={size} viewBox="0 0 14 14" aria-hidden="true">
    <path d="M7 0l1.6 5.4L14 7l-5.4 1.6L7 14l-1.6-5.4L0 7l5.4-1.6z" fill="currentColor" />
  </svg>
);

// 完了の画面の星（オーナー 2026-11-12）: 小さなきらめきより数を増やし、黄色寄りに。出てくる時に軽くきらめく
//   （動きを減らす設定の時は止める＝style.css）。置き場所は語・説明の文字とボタンに重ならない所だけ
//   （上の帯＝カチンコの左右・題の行は両端）。押せる所をふさがない（pointer-events: none）。
//   [左 %, 上 px, 大きさ, 出る順の遅れ ms]
const CELEBRATE_STARS = [
  [10, 0, 19, 0],
  [26, 26, 11, 120],
  [33, -4, 8, 240],
  [62, -2, 10, 180],
  [70, 20, 14, 60],
  [84, 4, 17, 300],
  [2, 50, 12, 360],
  [92, 46, 11, 420],
  [1, 86, 9, 480],
  [95, 84, 9, 540],
];

// 明日の予告（オーナー決定 2026-11-12・戻ってきてもらう工夫）: この回で答えた語のうち、SRS で明日 今日の復習に出る語の数。
//   0 の時は出さない。急がせる言い方（あと○語・忘れる前に）はしない。利用統計の名前は足さない。
//   出す画面: 復習完了（今日の復習・作品の復習）・もう一度の完了・途中でやめた画面。見直し・ひと区切りには出さない。
function TomorrowNote({ count, word }) {
  if (!(count > 0)) return null;
  return (
    <div className="rd-next">
      <p className="rd-next-main">
        明日 復習できる単語 <b>{count}</b>個
      </p>
      <p className="rd-next-sub">{tomorrowSubLine(word, count)}</p>
    </div>
  );
}

// 星は全部の画面で同じ10個＋きらめき（復習完了・見直し完了・10枚の区切り・途中でやめた画面・オーナー 2026-11-12）。
function DoneHero({ title, sub, long = false }) {
  return (
    <section className="rd-hero">
      <DoneClapper />
      {CELEBRATE_STARS.map(([x, y, size, d], i) => (
        <Sparkle key={i} className="rd-star" size={size} style={{ left: `${x}%`, top: `${y}px`, '--rd-star-d': `${d}ms` }} />
      ))}
      <h2 className={"rd-title" + (long ? " is-long" : "")}>{title}</h2>
      {sub && <p className="rd-sub">{sub}</p>}
    </section>
  );
}


// partial＝途中でやめた時の成果画面（queue は採点済みの語だけ）。文言はやった分だけを肯定的に
// （「未完了」「あと○語」は出さない＝罪悪感UI禁止）。awardedRef＝親と共有する「記録済み」旗。
function ReviewDone({ showTomorrow = false, queue, partial = false, awardedRef, ratings, promo, currentHistoryId, sessionInfo, setSessionInfo, retryMode, onRetryFailed, onDone, again = null, nextAgain = null, onNextAgain, markedRun = 0, onOpenWordbook }) {
  // もう一度の続き（答えた日が新しい順の次の最大 20語・今回出した語は除く）。採点は reviewWord で保存済み＝開いた時点で数える
  const [nextWords] = useState(() => (again && nextAgain ? nextAgain() : []));
  const failed = queue.filter((w) => ratings[w.word] === 0);
  const hard = queue.filter((w) => ratings[w.word] === 3);
  const easy = queue.filter((w) => (ratings[w.word] ?? 5) === 5);

  // EXP: カード数×2＋昇格ボーナス。加算後の総EXPからレベルを出す（表示専用の状態）。
  const [expGain, setExpGain] = useState(null); // { earned, level } 記録後にセット
  const [sheetOpen, setSheetOpen] = useState(false); // 「すべて見る」のシート（true＝先頭から・'fail'|'hard'|'easy'＝その答えの所から）
  // 明日の予告の数（採点は reviewWord で保存済み＝開いた時点の SRS で数える・見直しは採点しないので出さない）
  const [dueTomorrow] = useState(() => (retryMode || !showTomorrow ? 0 : countDueTomorrow(queue, loadSrs()))); // 予習の重ね表示（従来の見た目）には出さない
  const [dueTomorrowWord] = useState(() => (retryMode || !showTomorrow ? null : pickDueTomorrowWord(queue, loadSrs())));

  // セッションを1回だけ記録（副作用なので effect 内で・StrictMode 二重実行と、途中の成果画面→✕→
  // アンマウント時の再加算は親の awardedRef で防ぐ）
  useEffect(() => {
    if (awardedRef.current) return;
    awardedRef.current = true;
    // 再挑戦パスは採点していないので復習セッション（今日N回目・内訳）には数えない。
    // EXPはカード×2だけ付ける（見直しの手間への報酬・昇格ボーナスは1周目で付与済み）。
    // 「知らなかった／うろ覚えの語をもう一度」も同じ（今日 N回目に数えない・EXP は見直しと同じ・2026-11-12）。
    if (retryMode || again) {
      const earned = expForReviewSession({ cards: queue.length });
      setExpGain({ earned, level: levelInfo(addExp(earned)) });
      return;
    }
    const r = awardReviewSession({ queue, ratings, promo, historyId: currentHistoryId });
    setSessionInfo({ num: r.num, sessions: r.sessions });
    setExpGain({ earned: r.earned, level: r.level });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sessionNum = sessionInfo?.num ?? 1;
  const sessions = sessionInfo?.sessions ?? [];

  const allPerfect = failed.length === 0 && hard.length === 0;
  const gotMaster = promo.mastered.length > 0;
  const gotLearned = promo.learned.length > 0;

  // ボタン＝画面の下に固定（スクロールしなくても押せる）
  const actions = (withRetry) => (
    <div className="rd-actions">
      {withRetry && failed.length > 0 && (
        <button type="button" className="rd-btn2" onClick={() => onRetryFailed(failed)}>
          知らなかった {failed.length}単語をもう一度
        </button>
      )}
      <button type="button" className="rd-btn1" onClick={onDone}>
        {/* 戻り先は入口によって変わる（単語リスト/ホーム/復習ハブ）ので行き先を名指ししない */}
        復習を終える
      </button>
    </div>
  );

  if (again) {
    const label = again === 'unknown' ? '知らなかった' : 'うろ覚え';
    return (
      <div className="rd">
        <div className="rd-body">
          <DoneHero title="見直し完了！" sub={`「${label}」だった ${queue.length}単語をもう一度確認しました`} />
          <TomorrowNote count={dueTomorrow} word={dueTomorrowWord} />
          <p className="rd-note">知ってた・うろ覚えと答えた語は、次の復習日はそのままです</p>
        </div>
        <div className="rd-actions">
          {nextWords.length > 0 && (
            <button type="button" className="rd-btn2" onClick={() => onNextAgain(nextWords)}>
              続きの {nextWords.length}語
            </button>
          )}
          <button type="button" className="rd-btn1" onClick={onDone}>
            復習を終える
          </button>
        </div>
      </div>
    );
  }

  if (retryMode) {
    return (
      <div className="rd">
        <div className="rd-body">
          <DoneHero title="見直し完了！" sub={`知らなかった ${queue.length}単語をもう一度確認しました`} />
          <p className="rd-note">次の復習日は変わりません（明日また出ます）</p>
        </div>
        {actions(false)}
      </div>
    );
  }

  // いちばん良い知らせ（マスター → 覚えた → 今の題）。ほかの昇格は1行で添える
  const nMaster = promo.mastered.length;
  const nLearned = promo.learned.length;
  const headline = gotMaster
    ? `${nMaster}語がマスターになりました`
    : gotLearned
      ? `${nLearned}語が「覚えた」になりました`
      : partial
        ? 'ここまで復習しました'
        : '復習完了！';
  const extraPromo = gotMaster && gotLearned ? `ほかに ${nLearned}語が「覚えた」に` : null;

  const ordered = [...failed.map((w) => [w, 'fail']), ...hard.map((w) => [w, 'hard']), ...easy.map((w) => [w, 'easy'])];

  return (
    <div className="rd is-sum">
      <div className="rd-body">
        {/* 終わりの画面＝1つの言葉にしぼる（2026-11-14 オーナー採用 #p8）: その回でいちばん良い知らせを1つだけ大きく
            （マスター到達 → 「覚えた」に昇格 → どちらも無ければ今の題）。ほかの昇格は1行で添える。その下に明日の予告。
            1画面に収める（2026-11-15 オーナー採用 案A）: 開く・閉じるをやめ、3つの数・Exp（1行）・この回の語（2行まで）を
            1枚のカードに。全部の語・意味の説明・今日の記録は「すべて見る」のシートの中だけ（シートの中だけスクロール）。
            足りない数（あと○）は出さない。 */}
        {/* 並べ方（2026-11-15 オーナー依頼）: 札から下は画面の下にそろえ、上の部分（絵・見出し・明日の予告）は余った高さの真ん中に。
            箱の余白はふくらませない（余りは上の部分の上下に均等に入るだけ・CSS .rd-top の margin: auto） */}
        <div className="rd-top">
          <DoneHero title={headline} sub={`今日 ${sessionNum}回目 ・ ${queue.length}単語を復習しました`} long={headline.length > 10} />
          {extraPromo && <p className="rd-promo-extra">{extraPromo}</p>}
          <TomorrowNote count={dueTomorrow} word={dueTomorrowWord} />
        </div>
        <section className="rd-sum" aria-label="この回のまとめ">
          {/* 並びはカードの3択と同じ（左から 知らなかった・うろ覚え・知ってた・2026-11-12 オーナー指摘） */}
          {/* 札を押すと、その答えの語の所でシートが開く（0語の札は押せない・2026-11-15 オーナー依頼） */}
          <div className="rd-sum-row">
            {[
              [failed, 'fail', '知らなかった'],
              [hard, 'hard', 'うろ覚え'],
              [easy, 'easy', '知ってた'],
            ].map(([ws, t, label]) => (
              <button
                type="button"
                key={t}
                className={'rd-sum-n t-' + t}
                disabled={ws.length === 0}
                onClick={() => setSheetOpen(t)}
                aria-label={ws.length > 0 ? `${label}の${ws.length}語を見る` : `${label} 0語`}
              >
                <b>{ws.length}</b>
                <span className="rd-sum-lbl">
                  {label}
                  {ws.length > 0 && (
                    <span className="rd-sum-chev" aria-hidden="true">
                      ›
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
          {expGain && <ExpLine earned={expGain.earned} lv={expGain.level} />}
          {ordered.length > 0 && (
            <>
              <div className="rd-sum-wl">
                この回の語
                <button type="button" className="rd-sum-all" onClick={() => setSheetOpen(true)}>
                  すべて見る（{ordered.length}語）›
                </button>
              </div>
              <button type="button" className="rd-sum-words" onClick={() => setSheetOpen(true)} aria-label={`この回の${ordered.length}語をすべて見る`}>
                {ordered.map(([w, t]) => (
                  <span className={'rd-chip t-' + t} key={w.word}>
                    {w.word}
                  </span>
                ))}
              </button>
            </>
          )}
        </section>
        {/* ★／♡ を付けた時だけ、単語帳への案内を一行（押しつけない・2026-11-07） */}
        {markedRun > 0 && (
          <button
            type="button"
            className="rd-link"
            onClick={() => {
              onDone();
              onOpenWordbook?.();
            }}
          >
            <MarkText text={`★／♡ を付けた ${markedRun} 語を単語帳で見る →`} />
          </button>
        )}
        {partial && <p className="rd-note">残りの単語は、また復習に出てきます</p>}
      </div>
      {actions(true)}
      {sheetOpen && (
        <DoneSheet
          onClose={() => setSheetOpen(false)}
          focus={typeof sheetOpen === 'string' ? sheetOpen : null}
          groups={[
            [failed, 'fail', '知らなかった語'],
            [hard, 'hard', 'うろ覚えの語'],
            [easy, 'easy', '知ってた語'],
          ]}
          allPerfect={allPerfect}
          gotMaster={gotMaster}
          gotLearned={gotLearned}
          lv={expGain?.level}
          sessions={sessions}
        />
      )}
    </div>
  );
}

// 「すべて見る」のシート（下から出る・中だけスクロール・✕／外／Esc で閉じる）。--rd-* の色を使うので .rd の中に置く。
// 大の一覧のシート（終わりの画面の 知ってた などの一覧と同じ部品・同じ見た目＝rd-sheet）。
//   1行＝語・意味・作品名（文字だけ・例文は並べない＝法務の条件）。多い時はシートの中だけスクロール。
//   語を押すと、その語のカード（裏の面・見るだけ）を上に重ねる（2026-11-17 オーナー決定）。判定なし＝SRS・記録は動かない。
//   閉じるとシートに戻る（シートは閉じないのでスクロールの位置もそのまま）。Esc と × は1段ずつ戻る。
function CatSheet({ data, onClose, onStart, cardOf, marksFor, canStart = true }) {
  const [peek, setPeek] = useState(null);
  // 見るだけのカードを開いている間は、キーの的をカード（の箱）に移す（下の一覧の語に的が残ると ↓ などで一覧が動く・Space で開き直す）。
  //   閉じたら押した語の行に的を戻す。
  const peekX = useRef(null);
  const peekFrom = useRef(null);
  useEffect(() => {
    if (peek) peekX.current?.focus({ preventScroll: true });
    else peekFrom.current?.focus?.({ preventScroll: true });
  }, [peek]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (peek) setPeek(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, peek]);
  const openPeek = (word, from) => {
    const c = cardOf?.(word);
    if (!c) return;
    peekFrom.current = from || null;
    setPeek(c);
    trackUsage('cat_sheet_card_view');
  };
  const rows = (words) => (
    <div className="rd-words">
      {words.map((w) =>
        w.self ? (
          <div className="rd-w is-self" key={w.word}>
            <b>{w.word}</b>
            <span>
              {w.definition}
              {w.work && <em className="rd-w-work">{w.work}</em>}
            </span>
            <i className="rd-w-self">この語</i>
          </div>
        ) : (
          <button type="button" className="rd-w is-btn" key={w.word} onClick={(e) => openPeek(w.word, e.currentTarget)}>
            <b>{w.word}</b>
            <span>
              {w.definition}
              {w.work && <em className="rd-w-work">{w.work}</em>}
            </span>
            <i className="rd-w-go" aria-hidden="true">›</i>
          </button>
        )
      )}
    </div>
  );
  return (
    <div className="rd is-sum rd-catsheet-wrap">
      <div className="rd-sheet-back" onClick={onClose} aria-hidden="true" />
      <div className="rd-sheet rd-catsheet" role="dialog" aria-modal="true" aria-label={`${data.label}の語`}>
        <div className="rd-sheet-head">
          <h3>
            {data.label}
            <span className="rd-cnt">学んだ語 {data.count}</span>
          </h3>
          <button type="button" className="rd-sheet-x" onClick={onClose} aria-label="閉じる">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="rd-sheet-body">
          {data.near.length > 0 && (
            <section className="rd-sheet-group">
              <h4>
                近い意味
                <span className="rd-cnt">{data.near.length}</span>
              </h4>
              {rows(data.near)}
            </section>
          )}
          {data.subs.map((g) => (
            <section className="rd-sheet-group" key={g.sub || 'rest'}>
              <h4>
                {g.label}
                <span className="rd-cnt">{g.words.length}</span>
              </h4>
              {rows(g.words)}
            </section>
          ))}
        </div>
        <div className="rd-catsheet-foot">
          {/* 「単語を学ぶ」のカード（cardDeck）から開いた時は出さない＝学ぶの途中で抜けない（受付の決まり 2026-11-17） */}
          {canStart && (
            <button type="button" className="rd-btn1" onClick={onStart}>
              「{data.label}」の語を復習する
            </button>
          )}
          <p>カテゴリは自動で付けています。</p>
        </div>
      </div>
      {peek && (
        <>
          <div className="rc-peek-back" onClick={() => setPeek(null)} aria-hidden="true" />
          <div className="rc-peek" ref={peekX} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`${peek.word} のカード`}>
            <div className="rc-peek-head">
              <span>見るだけ（答えは記録しません）</span>
              <button type="button" className="rd-sheet-x" onClick={() => setPeek(null)} aria-label="一覧に戻る">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <ReviewCinemaCard word={peek} marks={marksFor?.(peek)} viewOnly />
          </div>
        </>
      )}
    </div>
  );
}

function DoneSheet({ onClose, focus, groups, allPerfect, gotMaster, gotLearned, lv, sessions }) {
  const bodyRef = useRef(null);
  // 札から開いた時は、その答えの見出しがシートの上に来るように（先頭の説明は上へ送る）
  //   出てくる動きの途中だと位置がずれるので、描画のあと（次のフレーム）に合わせる。最後の答えは下まで送った所で止まる。
  useEffect(() => {
    const body = bodyRef.current;
    const el = focus && body?.querySelector(`[data-group="${focus}"]`);
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - 4;
    });
    return () => cancelAnimationFrame(raf);
  }, [focus]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <>
      <div className="rd-sheet-back" onClick={onClose} aria-hidden="true" />
      <div className="rd-sheet" role="dialog" aria-modal="true" aria-label="この回の語">
        <div className="rd-sheet-head">
          <h3>この回の語</h3>
          <button type="button" className="rd-sheet-x" onClick={onClose} aria-label="閉じる">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="rd-sheet-body" ref={bodyRef}>
          {allPerfect && <div className="rd-perfect">全問正解！すばらしい</div>}
          {/* 意味の説明（文は lib/learnedTerms.js）は昇格があった回だけ */}
          {(gotLearned || gotMaster) && (
            <div className="rd-promo-notes">
              {gotMaster && <p className="rd-promo-note">{MASTERED_LINE}</p>}
              {gotLearned && <p className="rd-promo-note">{LEARNED_LINE}</p>}
            </div>
          )}
          {groups.map(([words, t, label]) =>
            words.length > 0 ? (
              <section className="rd-sheet-group" key={t} data-group={t}>
                <h4>
                  <i className={'rd-dot d-' + t} aria-hidden="true" />
                  {label}
                  <span className="rd-cnt">{words.length}</span>
                </h4>
                <div className="rd-words">
                  {words.map((w) => (
                    <div className="rd-w" key={w.word}>
                      <b>{w.word}</b>
                      <span>{w.definition || ''}</span>
                    </div>
                  ))}
                </div>
              </section>
            ) : null
          )}
          {lv && (
            <p className="rd-sheet-total">
              レベル {lv.level} ・ これまで {lv.total.toLocaleString()} Exp
            </p>
          )}
          {sessions.length > 1 && (
            <section className="rd-sheet-group">
              <h4>
                <i className="rd-dot d-log" aria-hidden="true" />
                今日の復習の記録
                <span className="rd-cnt">{sessions.length}回</span>
              </h4>
              <div className="rd-log">
                <span />
                <span>知らなかった</span>
                <span>うろ覚え</span>
                <span>知ってた</span>
                {sessions.map((s) => (
                  <Fragment key={s.sessionNum}>
                    <b>{s.sessionNum}回目</b>
                    <span>{s.fail}</span>
                    <span>{s.hard}</span>
                    <span>{s.easy}</span>
                  </Fragment>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
