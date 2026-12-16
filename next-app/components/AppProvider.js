'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  loadProfiles,
  saveProfiles,
  patchProfileSettings,
  unarchiveDrama,
  unremoveWork,
  loadArchived,
  loadRemovedWorks,
  loadArchivedMap,
  loadRemovedWorksMap,
  cleanupLegacySubtitleCache,
  getDueReviewWords,
  fillHistoryCatsNow,
} from '@/lib/storage';
import { loadCatTable } from '@/lib/catTable';
import { takePushOpenParam, notePushOpen, takePendingPushOpen, hasPendingPushOpen, pushOpenDecision } from '@/lib/pushOpen';
import { reapplyWorkRemovals } from '@/lib/workRemovalStore';
import { titlesToReopen, titlesReopenedBySaves, touchDramas, REOPEN_REMOVED_BY_SAVES } from '@/lib/workRemoval';
import { sameWorkTitle, sameWorkTitleStrict } from '@/lib/words';
import { addStudySeconds, addDramaStudySeconds } from '@/lib/studytime';
import { applyTheme, getThemePref } from '@/lib/theme';
import { initUsage, trackUsage, noteExtWordsOnce } from '@/lib/usage';
import {
  ensureFreshSession,
  SESSION_EXPIRED_EVENT,
  SESSION_UPDATED_EVENT,
  SYNC_TROUBLE_EVENT,
  getSyncTrouble,
  setSyncTrouble as setSyncTroubleState,
  lastRefreshFailure,
  pullFromCloud,
  isLoggedIn,
  getSession,
  supaSignOut,
  clearSession,
  deleteProfileRow,
  flushStatePushQueue,
  getCurrentUser,
} from '@/lib/supabase';
import { recommendedToDrama } from '@/lib/recommended';
import { forgetHubScroll } from '@/lib/hubScroll';
import { PROFILES_AT_KEY } from '@/lib/profileMerge';
import { markTrialFinished, hasFinishedTrial } from '@/lib/trialState';
import { wipeLearningData, forgetAccount, rememberAccount } from '@/lib/deviceAccount';
import { firstRunScreen, startupAuth, trialSourceOf } from '@/lib/firstRun';
import { isExtInstallEntry } from '@/lib/extEntry';
import { INTRO_ON } from '@/lib/introTour';

// app.js のグローバル状態（selectedDrama / selectedSeason 等）に相当する共有状態。
// 画面間（ダッシュボード / サービス選択 / 単語リスト）で参照・更新する。
const AppCtx = createContext(null);

export function useApp() {
  return useContext(AppCtx);
}

const DEFAULT_SETTINGS = {
  toeicScore: 0,
  targetToeicScore: 0,
  userLevel: 'B1',
  targetLevel: 'B1',
  vocabCount: 30,
  selectedServices: [],
  selectedGenres: ['Crime Thriller'],
  testTiers: ['core', 'advanced'],
  prepCoreCount: 15, // 予習カードで最初に見せる語数（15/30、0=全部）。残りは「残りも見る」で任意。
  selectedViewingService: null,
  myDramas: [],
  // オンボーディング（初回ログイン時の6問アンケート）で取得・記憶する項目。
  learningGoal: null, // 学ぶ目的（subtitles-free/travel/work/exam/hobby）
  learnStyle: null, // 学習スタイル fun=楽しく / efficient=効率的に（映画館演出の既定に効かせる）
  referralSource: null, // 流入元（どこでCineLearnを知ったか）＝マーケ参考
  onboarded: false, // 初回アンケート完了フラグ。true 以降はオンボーディングを出さない。
};

const AVATAR_COLORS = [
  '#E50914', '#1A73E8', '#2E7D32', '#7B1FA2',
  '#E65100', '#00695C', '#F57F17', '#AD1457',
];

// プロフィール選択（「だれが観ますか？」マルチプロフィール）の封印フラグ。
// 単一ユーザー運用に寄せるため、選択画面を出さず既定プロフィールへ直行する。
// ★戻したくなったら true にするだけ。ProfileSelect コンポーネントや
//   addProfile / selectProfile / switchProfile などのロジックは全て残してある。
export const PROFILE_SELECT_ENABLED = false;
// 封印時、ローカルにプロフィールが1つも無い新規ユーザー向けに静かに作る既定名。
const DEFAULT_PROFILE_NAME = 'あなた';

// 使い方ガイドは「自動ポップアップは端末ごとに一度だけ」。閉じる時ではなく
// “表示した瞬間”に既読化する（閉じずにリロード／タブを閉じても再表示しないため）。
// 以降は必要な人がヘッダーの「?」から開く。
function markTutorialSeen() {
  try {
    localStorage.setItem('cl_tutorial_seen', '1');
  } catch {
    /* ignore */
  }
}

// オンボーディング（初回アンケート）の既読は「端末ごとに一度だけ」。
// ★重要★ cl_profiles はログイン時の pullFromCloud で丸ごと上書きされ、
// クラウド未同期の settings.onboarded が毎回消える＝「アンケートが毎回出る」バグになる。
// そこで既読フラグは cl_tutorial_seen と同様に端末ローカルの独立キーで持ち、
// クラウド同期に左右されないようにする（pull は cl_onboarded を触らない）。
function markOnboardedSeen() {
  try {
    localStorage.setItem('cl_onboarded', '1');
  } catch {
    /* ignore */
  }
}
function hasOnboardedSeen() {
  try {
    return localStorage.getItem('cl_onboarded') === '1';
  } catch {
    return false;
  }
}

export default function AppProvider({ children }) {
  const [profile, setProfile] = useState(null);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  // useCallback(deps: []) の中から最新 settings を同期参照するためのミラー（openDrama の S/E 復元用）
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  // 'profile-select'（だれが観ますか）から開始。選択後に 'main' へ。
  const [screen, setScreen] = useState('profile-select'); // | 'vocab' | 'quiz' | 'settings'
  // 直前の画面（2026-11-12）: 作品の画面（VocabScreen）を、コレクション・復習タブの「リスト」から開いた時は単語リストを最初に出すため。
  //   描画の中で1回だけ進める（screen が変わった時だけ）。
  const screenTrackRef = useRef({ cur: 'profile-select', prev: null });
  if (screenTrackRef.current.cur !== screen) screenTrackRef.current = { cur: screen, prev: screenTrackRef.current.cur };
  const [wordbookVersion, setWordbookVersion] = useState(0); // 削除後のバッジ/一覧再集計
  // Supabase（読み取り専用）
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState(null); // 開くタブ（'login' | 'signup'）。null は AuthModal の既定
  const [sessionExpired, setSessionExpired] = useState(false); // ログインの期限切れ（ホームの下からのシートで案内・components/SyncNotice.js）
  const [syncTrouble, setSyncTrouble] = useState(null); // 'offline' | 'temporary' | null（小さな札・ログインは求めない）
  const [loggedIn, setLoggedIn] = useState(false);
  const [cloudVersion, setCloudVersion] = useState(0); // pull 後のプロフィール再読込
  const [drama, setDrama] = useState(null); // selectedDrama
  const [season, setSeason] = useState(1);
  const [episode, setEpisode] = useState(1);
  // テスト（screen-5）・復習モーダルの共有状態
  const [quizData, setQuizData] = useState([]); // 表示用（シャッフル済み）
  // クイズを閉じた/戻った時の行き先。単語リスト経由は 'vocab'、復習ハブ経由は 'review-hub'。
  const [quizReturn, setQuizReturn] = useState('vocab');
  const [currentHistoryId, setCurrentHistoryId] = useState(null);
  const [reviewWords, setReviewWords] = useState(null); // null=復習閉
  const [reviewAll, setReviewAll] = useState(false); // true=SRS期日に関係なく全語をカード化（半券のシーン記憶カード用）
  // 「知らなかった／うろ覚えの語をもう一度」（2026-11-12）: null｜'unknown'｜'shaky'。成功は練習扱い・今日 N回目に数えない。
  const [reviewAgain, setReviewAgain] = useState(null);
  // 復習の表示形態：true=ページ（タブ/今日の復習。<main>内・ボトムナビ表示・横スワイプ移動可）／
  // false=オーバーレイ（予習のフラッシュカード＝従来の没入モーダル）。
  const [reviewAsPage, setReviewAsPage] = useState(false);
  const [reviewVersion, setReviewVersion] = useState(0); // 復習完了後の再集計トリガ
  // 予習エンジン（Prep Engine）：phase を汚さずに open/close で重ねるモーダル。
  //   prepQuiz   : 「今夜のリハーサル」クイズ3問。null=閉 / { questions, meta }
  //   prepLaunch : 完了 launch ramp。null=閉 / { variant:'quiz'|'cards'|'watch', ...payload }
  const [prepQuiz, setPrepQuiz] = useState(null);
  const [prepLaunch, setPrepLaunch] = useState(null);
  // 予習ウォークスルー（生成直後・全語を1枚ずつ通し見）。null=閉 / { words, meta }
  const [prepWalk, setPrepWalk] = useState(null);
  // 予習の「じっくり覚える」で ReviewModal を起動したとき、閉じたら cards バリエの
  // launch ramp を出すための保留ペイロード（{ words, drama, title, ... } | null）。
  const pendingPrepCardsRef = useRef(null);
  // 初回ウェルカム・チュートリアル：null=閉 / 'onboarding'（設定完了直後→閉じると作品追加へ）/ 'help'（？ボタン再表示）。
  // 「見た」フラグは cl_tutorial_seen（端末ローカル・クラウド同期に左右されない）に保存する。
  const [tutorial, setTutorial] = useState(null);
  // 拡張機能の導入ガイド（モーダル）。チュートリアルのスライド・ダッシュボードの常設バナーから開く。
  const [guideOpen, setGuideOpen] = useState(false);
  // localStorage はクライアントのマウント後にしか読めない。
  // SSR/初回クライアントレンダーは mounted=false で統一し、ハイドレーション不一致を防ぐ。
  const [mounted, setMounted] = useState(false);
  // 起動時の認証判定（オートログイン or ログインモーダル表示）が終わるまでは
  // プロフィール自動遷移を待たせるためのフラグ（封印モードでのみ参照）。
  const [bootstrapping, setBootstrapping] = useState(true);

  // 画面切替時は必ず最上部から表示（下タブ移動で前画面のスクロール位置が残ると
  // 「途中から始まる」違和感が出る・2026-07-03 実使用フィードバック#12）。
  // 復習ページ（reviewWords で <main> を占有）も対象にするため両方を依存に持つ。
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen, reviewWords]);

  // テーマ適用（描画前スクリプトと同期）＋システムテーマ変更の追従（pref='system'時）。
  useEffect(() => {
    applyTheme();
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = () => {
      if (getThemePref() === 'system') applyTheme('system');
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // 旧字幕キャッシュ（cl_sub_* / cl_sub_raw_* / cl_sub_lru）の一回限りの掃除（2026-09-12・A17）。
  // 字幕本文を端末に置く設計をやめたので、旧バンドルの残骸をマウント後に1回だけ消す
  // （フラグ cl_subcache_cleanup_v1 で再実行しない・失敗しても起動を止めない）。
  useEffect(() => {
    if (!mounted) return;
    cleanupLegacySubtitleCache();
  }, [mounted]);

  // ベータの利用データ（lib/usage.js・設定で止められる）。開いた回数を数え、送るきっかけを仕掛ける。
  useEffect(() => {
    const stop = initUsage();
    takePushOpenParam(); // 通知から開いた（?open=review）＝今日の復習を開きたい印（lib/pushOpen.js）
    return stop;
  }, []);
  // 前に学んだ語に「意味のカテゴリ」を埋める（関連語・2026-11-17・⑦・lib/catFill.js）。
  //   クラウドから取り込んだあと（cloudVersion）と、ログインしていない端末のために開いて少し後に1回。
  //   値を埋めたら単語帳まわりを描き直す。失敗しても何も出さない。
  useEffect(() => {
    loadCatTable(); // 語→カテゴリ（と並びの番号）の表を先に取っておく（関連語の並び・拡張で保存した語の値・lib/catTable.js）
    const run = () => fillHistoryCatsNow().then((n) => n && setWordbookVersion((v) => v + 1)).catch(() => {});
    if (cloudVersion > 0) {
      run();
      return;
    }
    const t = setTimeout(run, 8000);
    return () => clearTimeout(t);
  }, [cloudVersion]);
  // 拡張で保存した語がこの端末に初めて届いたか（クラウド取込＝cloudVersion が進むたびに単語帳を見る・1回だけ数える）。
  useEffect(() => {
    if (cloudVersion > 0) noteExtWordsOnce();
  }, [cloudVersion]);
  // 取り込みのあと（cloudVersion）:
  //   1) 拡張で、棚から外した／消去した作品の語を印より後に保存していたら、その作品の印を外す（オーナー 2026-11-07）。
  //      単語帳は pull がグローバルキー cl_my_words に入れる。印を外した消去の作品は、下の抜き直しの対象から外れる。
  //   2) コレクションから消去した作品に、別の端末や古いクラウドの行で未学習の語が戻っていたら抜き直す（lib/workRemovalStore.js）。
  useEffect(() => {
    if (cloudVersion <= 0) return;
    let saved = [];
    try {
      saved = JSON.parse(localStorage.getItem('cl_my_words') || '[]') || [];
    } catch {
      saved = [];
    }
    // 保存した日（saved_at）で・作品名は厳しい寄せ（正規化か英語名が同じ）で判定する（lib/workRemoval.js・2026-11-10 の事故の再発防止）。
    const a = titlesReopenedBySaves(loadArchivedMap(), saved, sameWorkTitleStrict);
    const r = REOPEN_REMOVED_BY_SAVES ? titlesReopenedBySaves(loadRemovedWorksMap(), saved, sameWorkTitleStrict) : [];
    a.forEach((t) => unarchiveDrama(t));
    r.forEach((t) => unremoveWork(t));
    if (a.length || r.length) touchWorks([...a, ...r]); // 定義は下（effect は描画後に走るので参照できる）
    reapplyWorkRemovals(profileRef.current?.id)
      .then((n) => n && setWordbookVersion((v) => v + 1))
      .catch(() => {});
  }, [cloudVersion]);

  useEffect(() => {
    setMounted(true);
    // SW 登録（push 通知の受信路。fetch ハンドラ無しなので配信には干渉しない）。
    // 購読済みユーザーがアプリを開くだけで SW が最新化される。
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    // オートログイン：有効なセッションがあればクラウドから読み込む（読み取り専用）。
    (async () => {
      try {
        if (await ensureFreshSession()) {
          rememberAccount(getCurrentUser()?.id); // この端末で使っているアカウント（別のアカウントで入った時に見分ける）
          await pullFromCloud();
          setLoggedIn(true);
          setCloudVersion((v) => v + 1);
        } else if (isLoggedIn()) {
          rememberAccount(getCurrentUser()?.id);
          setLoggedIn(true);
        } else if (getSession()?.access_token && ['offline', 'temporary'].includes(lastRefreshFailure())) {
          // ログインを延ばせなかったのが通信のせい（オフライン・サーバの一時的な不調）＝期限切れではない（2026-11-13）。
          //   以前はここで期限切れの帯を出していた。ログインのまま扱い、つながった時（下の online）に延ばして取り直す。
          rememberAccount(getCurrentUser()?.id);
          setLoggedIn(true);
        } else {
          // 未ログイン：起動時にログイン画面は出さない（初回体験の修正 D・lib/firstRun.js）。
          //   新規は体験へ、既存ゲストはホームへ（下の自動遷移エフェクトと selectProfile）。
          //   期限切れはホームの帯、拡張から来た人は登録を先に。
          const start = startupAuth({
            hadSession: !!getSession()?.access_token,
            extEntry: isExtInstallEntry(),
            hasProfiles: loadProfiles().length > 0,
          });
          setSessionExpired(start.expired);
          if (start.openAuth) {
            setAuthMode(start.mode);
            setAuthOpen(true);
          }
        }
      } catch {
        /* オートログイン失敗は無視 */
      } finally {
        // 認証判定完了。封印モードの自動遷移エフェクトをここから動かす。
        setBootstrapping(false);
      }
    })();
    // タブを開いている間は期限が近づいたら自動更新（約1時間で失効するため）。更新に失敗すると lib/supabase.js が
    // SESSION_EXPIRED_EVENT を出し、下のリスナーがログイン表示を落として期限切れの帯を出す（以前は黙って古いままだった・2026-11-07）。
    const timer = setInterval(() => {
      ensureFreshSession().catch(() => {});
    }, 10 * 60 * 1000);
    const onExpired = () => {
      setLoggedIn(false);
      setSessionExpired(true);
      setSyncTroubleState(null);
    };
    // 同期の不調（lib/supabase.js setSyncTrouble）を画面へ。オフラインの間は札を出し、つながったら下の online で消す。
    const onTrouble = (e) => setSyncTrouble(e?.detail ?? null);
    const onOffline = () => {
      if (getSession()?.access_token) setSyncTroubleState('offline');
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) onOffline();
    setSyncTrouble(getSyncTrouble());
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    window.addEventListener(SYNC_TROUBLE_EVENT, onTrouble);
    window.addEventListener('offline', onOffline);
    return () => {
      clearInterval(timer);
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
      window.removeEventListener(SYNC_TROUBLE_EVENT, onTrouble);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // ログイン成功時（AuthModal から呼ぶ）：pull 済みデータを反映
  // 体験中に既存アカウントへログインした時（AuthModal）。体験用の既定プロフィールを外してから取り込み、
  //   クラウドにプロフィールがあれば、そちらで入り直す（自動遷移エフェクトが selectProfile する）。
  //   残すと体験用のプロフィールが先頭に居座り、アカウントの設定と作品が見えなくなる。
  //   クラウドに何も無ければ元に戻して体験を続ける。
  const leaveTrialForAccount = useCallback(async (pull) => {
    const before = localStorage.getItem('cl_profiles');
    const beforeAt = localStorage.getItem(PROFILES_AT_KEY);
    localStorage.removeItem('cl_profiles');
    localStorage.removeItem(PROFILES_AT_KEY);
    await pull();
    if (loadProfiles().length > 0) {
      setProfile(null);
      return;
    }
    if (before) localStorage.setItem('cl_profiles', before);
    if (beforeAt) localStorage.setItem(PROFILES_AT_KEY, beforeAt);
  }, []);

  const onLoggedIn = useCallback(() => {
    setLoggedIn(true);
    setSessionExpired(false);
    setAuthOpen(false);
    setAuthMode(null);
    setCloudVersion((v) => v + 1);
  }, []);

  // クラウドから再取得（手動🔄・タブ復帰時）。
  // Netflix で拡張機能が保存 → Supabase に同期された単語を、
  // アプリを開き直さなくても単語帳・バッジに反映させる。
  // profile は ref で参照（リスナーを張り直さないため）
  const profileRef = useRef(null);
  const refreshingRef = useRef(false);
  const lastRefreshRef = useRef(0);
  const refreshFromCloud = useCallback(async () => {
    if (refreshingRef.current) return false;
    refreshingRef.current = true;
    try {
      if (!(await ensureFreshSession())) return false;
      await pullFromCloud(profileRef.current?.id || null);
      lastRefreshRef.current = Date.now();
      setLoggedIn(true);
      setCloudVersion((v) => v + 1);
      setWordbookVersion((v) => v + 1); // 単語帳・バッジを再集計
      return true;
    } catch {
      return false;
    } finally {
      refreshingRef.current = false;
    }
  }, []);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  // 拡張（bridge v1.2.12〜）が新しいセッションを localStorage に書き戻した合図。起動時に期限切れと判定した後で届くことがあるので、
  // ログイン状態を判定し直し、生きていれば帯を下ろしてクラウドから取り直す（2026-11-07 候補C）。
  useEffect(() => {
    const onUpdated = () => {
      if (!isLoggedIn()) return;
      setSessionExpired(false);
      setLoggedIn(true);
      refreshFromCloud();
    };
    // 通信が戻った時（機内モード解除など）: オフライン中の更新失敗は失効ではないので、ここで更新をやり直してクラウドから取り直す。
    const onOnline = () => {
      if (!getSession()?.access_token) return;
      if (getSyncTrouble() === 'offline') setSyncTroubleState(null); // つながった＝札を消す（送れなければ送る側がまた付ける）
      ensureFreshSession()
        .then((ok) => {
          if (!ok) return;
          setSessionExpired(false);
          setLoggedIn(true);
          refreshFromCloud();
        })
        .catch(() => {});
    };
    window.addEventListener(SESSION_UPDATED_EVENT, onUpdated);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener(SESSION_UPDATED_EVENT, onUpdated);
      window.removeEventListener('online', onOnline);
    };
  }, [refreshFromCloud]);

  // タブ復帰時に自動で再取得（10秒スロットル）。
  // Netflixタブで単語を保存 → このタブに戻る、の典型動線をカバーする。
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastRefreshRef.current < 10 * 1000) return;
      refreshFromCloud();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refreshFromCloud]);

  // openAuth({ mode:'signup'|'login' }) でタブを指定できる。引数なし・onClick に直接渡す形は既定のまま。
  const openAuth = useCallback((opts) => {
    setAuthMode(opts?.mode === 'signup' || opts?.mode === 'login' ? opts.mode : null);
    setAuthOpen(true);
  }, []);
  const closeAuth = useCallback(() => {
    setAuthOpen(false);
    setAuthMode(null);
  }, []);

  const signOut = useCallback(async () => {
    // ログアウトはログイン中のみ可能（Header）。保存済みの単語・履歴はクラウドに残り、
    // 再ログイン時に pullFromCloud で復元される。消えるのはこの端末のローカル表示のみ。
    if (
      !confirm(
        'ログアウトしますか？\n\n保存した単語・履歴はクラウドに残るので消えません。\nこの端末の表示だけリセットされ、再ログインすればもとに戻ります。'
      )
    )
      return;
    // 待ちになっている同期（user_state のトロットル）をセッションが生きているうちに送ってから抜ける。
    // 送れなかった（オフライン・通信失敗）なら、この端末だけにある分が消えることを伝えて止められるようにする。
    let unsent = [];
    try {
      unsent = (await flushStatePushQueue()).failed;
    } catch {
      unsent = ['?'];
    }
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (unsent.length || offline) {
      if (
        !confirm(
          'まだ同期できていない学習データがあります（通信を確認してください）。\n\nこのままログアウトすると、この端末だけにある分は消えます。\nログアウトしますか？'
        )
      )
        return; // 送れなかった分は待ちに戻してあるので、次の契機で再送される
    }
    try {
      await supaSignOut();
    } catch {
      /* ignore */
    }
    clearSession();
    // この端末の学習データを全部消す（lib/deviceAccount.js）。従来は cl_profiles・cl_history・cl_srs・cl_my_words と
    // 「一度見た」系フラグ・体験の印だけで、user_state に同期する項目（学習した日・EXP・コレクション・学習時間 …）や
    // プロフィール別キーが残り、次に入った別のアカウントの pull で合算されてクラウドへ書き戻されていた（2026-11-05 オーナー報告）。
    // cl_profiles_updated_at も消す（古い時刻が残ると次のログインの「新しい方が勝つ」比較に前ユーザーの時刻が混ざるため）。
    // 「一度見た」系フラグも消す（残すと次に入る別アカウント・新規ゲストが初回の流れを見られない）。
    wipeLearningData();
    forgetAccount(); // ログアウト後の端末はまっさら＝次のログイン・登録では消さない（ゲストの引き継ぎを守る）
    setLoggedIn(false);
    setSessionExpired(false);
    setProfile(null);
    setScreen('profile-select');
    setCloudVersion((v) => v + 1);
    // 封印モードでは profile-select 画面を出さないので、ログアウト後はログイン/ようこそを
    // 再提示する（skip すれば自動遷移エフェクトが既定プロフィールへ入れる）。
    if (!PROFILE_SELECT_ENABLED) setAuthOpen(true);
  }, []);

  // プロフィールを選択してアプリに入る（既存 selectProfile 相当）
  const selectProfile = useCallback((id) => {
    const p = loadProfiles().find((x) => x.id === id);
    if (!p) return;
    // クラウド pull で得たグローバル単語をプロフィール別キーへ反映（既存挙動）
    try {
      const cloudWords = localStorage.getItem('cl_my_words');
      if (cloudWords && JSON.parse(cloudWords).length > 0) {
        localStorage.setItem(`cl_my_words_${id}`, cloudWords);
      }
    } catch {
      /* ignore */
    }
    setProfile(p);
    const s = { ...DEFAULT_SETTINGS, ...(p.settings || {}) };
    setSettings(s);
    // 初回オンボーディング未完了なら、ログイン状態に関わらず1回だけアンケートへ。
    // 既読は端末ローカル(cl_onboarded)でも判定する＝クラウド pull で settings.onboarded が
    // 消えても、この端末で一度完了していれば二度と出さない（毎回出るバグの修正）。
    // これから始める人は初回体験へ（新規アカウントの印 firstRunTrial・lib/firstRun.js）。
    const loggedInNow = isLoggedIn();
    const next = firstRunScreen({
      onboarded: s.onboarded,
      onboardedSeen: hasOnboardedSeen(),
      trialDone: hasFinishedTrial(),
      loggedIn: loggedInNow,
      trialPending: s.firstRunTrial,
      expired: !loggedInNow && !!getSession()?.access_token,
    });
    if (next === 'trial') startTrial({ source: trialSourceOf({ extEntry: isExtInstallEntry(), loggedIn: loggedInNow }) });
    else setScreen(next);
    if (next !== 'main') return;
    // ここに来るのはオンボーディング済みの人だけ。以前あった「TOEIC/サービス未入力なら設定ページを開く」は
    // 前の版で1問目をスキップした人を毎回設定へ飛ばしていたので外した（2026-11-01）。
    // 未入力でもレベルは既定の B1、おすすめはサービスで絞らない（lib/recommended.js）。
    setScreen('main');
  }, []);

  // 新規プロフィール作成 → オンボーディングへ（既存 startOnboarding 相当）
  const addProfile = useCallback((name) => {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    const profiles = loadProfiles();
    const color = AVATAR_COLORS[profiles.length % AVATAR_COLORS.length];
    const p = { id: 'p_' + Date.now(), name: trimmed, color, settings: { firstRunTrial: true } };
    saveProfiles([...profiles, p]);
    setProfile(p);
    setSettings({ ...DEFAULT_SETTINGS, firstRunTrial: true });
    // 端末で既にオンボーディング済みなら（cl_profiles だけ消えた等）体験を出さない。
    const loggedInNow = isLoggedIn();
    const next = firstRunScreen({
      onboardedSeen: hasOnboardedSeen(),
      trialDone: hasFinishedTrial(),
      loggedIn: loggedInNow,
      trialPending: true,
    });
    if (next === 'trial') startTrial({ source: trialSourceOf({ extEntry: isExtInstallEntry(), loggedIn: loggedInNow }) });
    else setScreen(next);
  }, []);

  // オンボーディング完了（既存 finishOnboarding 相当）：
  // 設定を保存してメインへ → ドラマ追加モーダルをタイトル検索タブで開く
  const finishOnboarding = useCallback((patch) => {
    // 端末ローカルに既読化（クラウド pull で settings.onboarded が消えても二度と出さない）。
    markOnboardedSeen();
    // 全回答を保存し、onboarded:true を必ず立てる（以降オンボーディングは出さない＝1回だけ）。
    setSettings((prev) => ({ ...prev, ...patch, onboarded: true }));
    setScreen('main');
    // 作品選びはホーム（おすすめ＋検索）に任せるため、ここでは追加モーダルを開かない。
    // 使い方ガイドはここで既読化しない → ホーム到達後に自動表示エフェクトが1回だけ出す
    // （アンケート→ホーム→チュートリアルの初回導線。表示時に既読化されるので二重表示はない）。
  }, []);

  const deleteProfile = useCallback((id) => {
    saveProfiles(loadProfiles().filter((x) => x.id !== id));
    // クラウド側の行も消す（upsert だけだと次回 pull で復活してしまう）。
    deleteProfileRow(id);
  }, []);

  // ヘッダーのプロフィール切替 → 選択画面へ戻る（現在の選択を解除）
  const switchProfile = useCallback(() => {
    setProfile(null);
    setScreen('profile-select');
  }, []);

  // プロフィール選択UI封印時の自動遷移。
  // 「未選択・ログインモーダル無し・起動判定済み」の状態になったら既定プロフィールへ入る。
  // この1本で startup（ログイン済み）/ skip / login後 / logout後 を全部カバーする。
  // ログイン済みでクラウドに複数プロフィールがある場合は先頭を採用（単一ユーザー運用の割り切り）。
  useEffect(() => {
    if (PROFILE_SELECT_ENABLED) return;
    if (!mounted || bootstrapping) return; // 認証判定が終わるまで待つ
    if (profile) return;                   // 既にアプリに入っている
    if (authOpen) return;                  // ログイン/ようこそ提示中は待つ
    const profiles = loadProfiles();
    if (profiles.length) selectProfile(profiles[0].id);
    else addProfile(DEFAULT_PROFILE_NAME); // 新規ユーザー → 既定プロフィールを作りオンボーディングへ
  }, [mounted, bootstrapping, profile, authOpen, selectProfile, addProfile]);

  // 設定変更を profile に永続化（app.js の saveSettings 相当）。
  // 更新関数（setState）の中で副作用を呼ぶとレンダー中更新になるため、
  // 永続化は state 変更後の effect に分離する。
  const hydrated = useRef(false);
  useEffect(() => {
    // reloadProfile による初回ハイドレーション分は書き戻さない（同一データの無駄書き防止）
    if (!hydrated.current) {
      if (profile) hydrated.current = true;
      return;
    }
    if (profile) patchProfileSettings(profile.id, settings);
  }, [profile, settings]);

  // 設定の部分更新（純粋に state を更新するだけ・永続化は上の effect が担当）
  // 初回体験（登録前に試す流れ・docs/design-first-run-trial-2026-11-05.md）の入口と出口。
  //   startTrial: プロフィールがある状態で呼ぶ。source は 'new'（新規）| 'extension'（拡張から来た人・登録先行）。
  //   finishTrial: 体験を終えてホームへ。旧アンケートと使い方の自動表示を出さないよう既読にする。
  const [trialSource, setTrialSource] = useState('new');
  const startTrial = useCallback(({ source = 'new' } = {}) => {
    setTrialSource(source);
    // スライド式（既定・lib/introTour.js）の間は初回体験の代わりにスライドへ。NEXT_PUBLIC_FIRST_RUN=trial で初回体験に戻る。
    setScreen(INTRO_ON ? 'intro' : 'trial');
  }, []);
  const finishTrial = useCallback(() => {
    markTrialFinished();
    markOnboardedSeen();
    markTutorialSeen();
    setSettings((prev) => ({ ...prev, onboarded: true }));
    setScreen('main');
  }, []);

  // 完了画面が出た時点で呼ぶ（画面は動かさない）。ここで既読にするので、完了画面から新規登録しても旧アンケートと使い方が戻らない。
  const markFirstRunDone = useCallback((patch) => {
    markTrialFinished();
    markOnboardedSeen();
    markTutorialSeen();
    setSettings((prev) => ({ ...prev, ...(patch || {}), onboarded: true }));
  }, []);

  // スライド式チュートリアル（components/IntroCarousel.js）とホームのボタン案内（components/HomeTour.js）・2026-11-10。
  //   finishIntro: レベルを選んだ時。初めての流れを終えた印（体験と同じ cl_trial_done など）を付け、ホームへ入ってボタン案内を出す。
  //   tour: null=閉 / { source:'intro'（初めての流れ）| 'help'（「? 使い方」から）}。ホームの上にだけ出す。
  const [tour, setTour] = useState(null);
  const startTour = useCallback((source = 'help') => {
    setScreen('main');
    setTour({ source });
  }, []);
  const endTour = useCallback(() => setTour(null), []);
  const finishIntro = useCallback((patch) => {
    try {
      sessionStorage.removeItem('cl_intro_step');
    } catch {
      /* ignore */
    }
    markTrialFinished();
    markOnboardedSeen();
    markTutorialSeen();
    setSettings((prev) => ({ ...prev, ...(patch || {}), onboarded: true }));
    setScreen('main');
    setTour({ source: 'intro' });
  }, []);

  // patch は関数でもよい（prev → 部分）。描画時点の settings から作った myDramas を丸ごと書き戻すと、
  //   その間に入った変更（戻した作品の touchedAt など）を消すため、最新の値から作る時に使う。
  const updateSettings = useCallback((patch) => {
    setSettings((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }));
  }, []);

  // 単語リスト/サービス選択の「戻る」の行き先（'main' | 'search' | 'review-hub' | 'collection'）。
  // 検索から誤タップで開いた時にホームへ戻されるのが不便、の修正（2026-08-02）。
  // vocab への入口は openDrama に一本化されているので毎回上書きされ、汚染しない。
  const [vocabReturn, setVocabReturn] = useState('main');
  // 単語リストの始め方（ホームの「続きから学習」の行から・2026-11-12）。openDrama の opts で決め、VocabScreen が開いた時に1回読む。
  //   { view: 'list' }＝作品の画面をはさまず単語リストから／{ view: 'list', cards: true }＝開いたらすぐ単語のカード（「学ぶ」の札）。
  const vocabStartRef = useRef(null);
  const takeVocabStart = useCallback(() => {
    const v = vocabStartRef.current;
    vocabStartRef.current = null;
    return v;
  }, []);
  // コレクションから作品の画面へ入った時は、戻る先もコレクションに（2026-11-12 オーナー決定・戻るの文字を下のタブの名前にそろえる）。
  //   コレクションの入口は openDrama（作品の詳細の「学習する」）と、話の行（TicketDetailView が setScreen('vocab') を直接呼ぶ）の2つ。
  //   どちらも直前の画面が 'collection' なので、ここでまとめて決める（クイズから作品の画面へ戻った時などは変えない）。
  useEffect(() => {
    if (screen === 'vocab' && screenTrackRef.current.prev === 'collection') setVocabReturn('collection');
  }, [screen]);

  // ライブラリのカード/検索結果をクリック → サービス選択画面へ。
  // clearService=true（新規追加時）は前回の視聴サービスをクリアする（既存 selectDrama 準拠）。
  // opts.returnTo: 戻るボタンの行き先（検索経由なら 'search'・省略時 'main'）。
  // 作品をもう一度開いたら「棚から外す」と「コレクションから消去」の印を外す（作品名の揺れも寄せる）。
  //   openDrama のほか、単語リストの画面に入った時（コレクションの話の行・復習ハブなど openDrama を通らない入口）にも呼ぶ。
  //   2026-11-07 オーナー報告: 続きから学習で棚から外した作品を、コレクションの話の行から開いて復習しても戻らなかった。
  //   戻した作品は「最近触った」扱いにして、続きから学習・復習の作品一覧の一番上へ（myDramas.touchedAt・オーナー 2026-11-07）。
  const touchWorks = useCallback((titles) => {
    if (!titles?.length) return;
    setSettings((prev) => {
      const myDramas = touchDramas(prev.myDramas, titles, Date.now(), sameWorkTitle);
      return myDramas === prev.myDramas ? prev : { ...prev, myDramas };
    });
  }, []);
  const reopenWork = useCallback((title) => {
    const a = titlesToReopen(loadArchived(), title, sameWorkTitle);
    const r = titlesToReopen(loadRemovedWorks(), title, sameWorkTitle);
    a.forEach((t) => unarchiveDrama(t));
    r.forEach((t) => unremoveWork(t));
    if (a.length || r.length) touchWorks([title, ...a, ...r]);
  }, [touchWorks]);
  // 単語リストの画面に入ったら、その作品の印を外し（openDrama を通らない入口の分・reopenWork）、
  //   「最近触った」時刻も今にする（続きから学習・復習の作品一覧の並び・lib/workRecency.js・オーナー 2026-11-07）。
  useEffect(() => {
    if (screen !== 'vocab' || !drama?.title) return;
    reopenWork(drama.title);
    touchWorks([drama.title]);
  }, [screen, drama?.title, reopenWork, touchWorks]);

  const openDrama = useCallback((d, _clearService = false, opts) => {
    trackUsage('work_select'); // 利用データ: 作品を選んだ（入口はここに一本化されている）
    setVocabReturn(opts?.returnTo || 'main');
    // opts.autoGenerate＝まだ単語リストを開いていない話でも「単語リストを作る」を押さずに作る（おまかせ＝共有キャッシュにある話だけ・2026-12-16）
    vocabStartRef.current = opts?.startView ? { view: opts.startView, cards: !!opts.startCards, gen: !!opts.autoGenerate } : null;
    setDrama(d);
    // #18: この作品で最後に開いていた S/E を復元（無ければ従来どおり S1E1）。
    // 記憶は VocabScreen の loadEpisode → rememberEpisode が myDramas に書く
    // （viewingService と同じ作品別パターン＝設定同期でクラウドにも乗る）。
    //   opts.season / opts.episode があればその話（ホームの行の「学ぶ」＝行に出ている話・2026-11-12）。
    const saved = (settingsRef.current.myDramas || []).find((x) => x.title === d.title);
    setSeason(opts?.season || saved?.lastSeason || 1);
    setEpisode(opts?.episode || saved?.lastEpisode || 1);
    // 棚から外していた作品・コレクションから消去した作品を開き直したら戻す（語を抜いた話は開いた時に作り直す・VocabScreen）
    reopenWork(d.title);
    // 作品を選んだらすぐ単語リストへ（「視聴サービスを選択」の画面ははさまない・オーナー 2026-11-10）。
    // 観るサービスは「入場する ▶」を押した時に聞く（PrepLaunch・lib/serviceEntry.js）。
    // この作品で前に選んだサービスがあれば引き継ぐ（d が持っていなくても myDramas の記憶を見る＝検索から開き直しても聞き直さない）。
    // 2つ目の引数（clearService）は互換のため受け取るだけ（作品ごとの記憶は消さない）。
    const remembered = d.viewingService || saved?.viewingService || null;
    setSettings((prev) => {
      const exists = (prev.myDramas || []).some((x) => x.title === d.title);
      const myDramas = exists ? prev.myDramas : [...(prev.myDramas || []), d];
      return { ...prev, myDramas, selectedViewingService: remembered };
    });
    setScreen('vocab');
  }, []);

  // 単語リストで開いた S/E を作品ごとに記憶する（次回 openDrama で復元）。
  // ライブラリ外の作品（myDramas に無い）は書かない＝空エントリを作らない。
  const rememberEpisode = useCallback((title, s, e) => {
    if (!title || !s || !e) return;
    setSettings((prev) => {
      const list = prev.myDramas || [];
      const cur = list.find((x) => x.title === title);
      if (!cur || (cur.lastSeason === s && cur.lastEpisode === e)) return prev; // 無変更は再レンダしない
      const myDramas = list.map((x) => (x.title === title ? { ...x, lastSeason: s, lastEpisode: e } : x));
      return { ...prev, myDramas };
    });
  }, []);

  // 観るサービスを選ぶ（入場のシート・単語リストの「観る：○○（変更）」から）。画面は変えない。
  // 開いている作品の記憶（myDramas の viewingService＝設定同期でクラウドにも乗る）と「いまの作品のサービス」を更新する。
  const chooseService = useCallback(
    (serviceName) => {
      setSettings((prev) => {
        const myDramas = (prev.myDramas || []).map((x) =>
          drama && x.title === drama.title ? { ...x, viewingService: serviceName } : x
        );
        return { ...prev, selectedViewingService: serviceName, myDramas };
      });
    },
    [drama]
  );

  // タイトル検索の結果画面を開く（ダッシュボードの検索ボックスから）。
  // 候補をインライン表示せず、おすすめと同じく独立画面へ遷移する。
  const [searchQuery, setSearchQuery] = useState('');
  const openSearch = useCallback((q) => {
    setSearchQuery(q || '');
    setScreen('search');
  }, []);

  // おすすめカードのタップ → 既存の selectedDrama 形式に変換して openDrama（すぐ単語リストへ）。
  const startFromRecommend = useCallback(
    (item) => openDrama(recommendedToDrama(item, settings.userLevel || 'B1'), true),
    [openDrama, settings.userLevel]
  );
  // おまかせの「この作品ではじめる」（components/OmakaseCard.js・2026-12-16）: シーズン1 第1話の単語リストの上で、カードをすぐ開く（✕ で単語リスト）。
  //   まだ開いていない話でも「単語リストを作る」を押さずに作る（autoGenerate＝共有キャッシュにある話だけが来る）。ホームとスライドの最後（⑤）で使う。
  const startFromOmakase = useCallback(
    (item) =>
      openDrama(recommendedToDrama(item, settings.userLevel || 'B1'), true, {
        startView: 'list',
        startCards: true,
        autoGenerate: true,
        season: 1,
        episode: 1,
      }),
    [openDrama, settings.userLevel]
  );

  // 復習ページ（reviewWords）は <main> を占有するため、トップレベル画面へ移動する時は必ず閉じる。
  // これをしないと復習ページ表示中にボトムナビ/ヘッダーを押しても画面が変わらない（反応しないように見える）。
  const exitReviewPage = () => {
    setReviewWords(null);
    setReviewAsPage(false);
    clearCardDeck(); // 作品を選んだあとのカードを開いたまま別の画面へ移っても、次の復習に残さない
  };
  // 作品を選んだあとのカード（openCardDeck）の印を消す（普通の復習・予習のカードを開く時と、画面を離れる時）。
  function clearCardDeck() {
    cardDeckRef.current = null;
    setCardDeck(null);
  }

  const goHome = useCallback(() => {
    exitReviewPage();
    // プロフィール選択済みならメイン、未選択ならプロフィール選択画面へ
    setScreen(profile ? 'main' : 'profile-select');
  }, [profile]);

  const openSettings = useCallback(() => {
    exitReviewPage();
    setScreen('settings');
  }, []);
  const closeSettings = useCallback(() => setScreen('main'), []);

  // マイ単語帳は全画面（ヘッダー・ボトムナビが見える）の screen として扱う。
  const openWordbook = useCallback(() => {
    exitReviewPage();
    setScreen('wordbook');
  }, []);
  const closeWordbook = useCallback(() => setScreen('main'), []);
  // あゆみタブ（3重の円＋草＋週ごとの推移・VocabJourneyScreen）。全画面の screen として扱う。
  // focus＝開いたあとに移る場所（'grass'＝学習した日）。下のタブから開く時はクリックのイベントが来るので文字列だけ受ける。
  const [journeyFocus, setJourneyFocus] = useState(null);
  const openJourney = useCallback((focus) => {
    trackUsage(focus === 'grass' ? 'journey_grass' : 'journey_tab');
    exitReviewPage();
    setJourneyFocus(typeof focus === 'string' ? focus : null);
    setScreen('journey');
  }, []);
  // 半券コレクションは全画面（ヘッダー・ボトムナビが見える）の screen として扱う。
  // 下のタブを押すたびに数を進める＝作品詳細を開いていれば一覧へ戻す合図（TicketCollectionScreen・オーナー 2026-11-05）。
  const [collectionTabTick, setCollectionTabTick] = useState(0);
  const openCollection = useCallback(() => {
    exitReviewPage();
    setCollectionTabTick((n) => n + 1);
    setScreen('collection');
  }, []);
  const closeCollection = useCallback(() => setScreen('main'), []);
  const bumpWordbook = useCallback(() => setWordbookVersion((v) => v + 1), []);
  // 復習ハブ（ボトムナビ「復習」）：エピソード選択／全作品ランダムの入口。
  // 以前はタブを押すと即・横断復習が始まっていたが、単語リスト最下部まで
  // スクロールしないと復習/クイズに入れない問題（2026-08-07 実使用フィードバック）を
  // ここで受け止める。
  const openReviewHub = useCallback(() => {
    exitReviewPage();
    forgetHubScroll(); // 下タブから入り直した時は最上部から（位置を戻すのは 復習／クイズ／リスト からの戻りだけ）
    setScreen('review-hub');
  }, []);

  // 通知を押した時の行き先（2026-11-15・lib/pushOpen.js）。アプリがもう開いている時は service worker の知らせで、
  //   読み込み直さずにここへ来る。ふつうの画面でカード・案内が重なっていない時に1回だけ、今日の復習（復習タブ）へ。
  //   復習する語が無ければホームへ。カード・クイズ・案内の途中や初めての人の流れでは動かさない（前に出すだけ）。
  const [pushOpenTick, setPushOpenTick] = useState(0);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return undefined;
    const onMsg = (e) => {
      if (e?.data?.type !== 'cl-open' || e.data.open !== 'review') return;
      notePushOpen(e.data.n);
      setPushOpenTick((t) => t + 1);
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, []);
  const pushBusy = !!(reviewWords || prepQuiz || prepLaunch || prepWalk || authOpen || tutorial || tour || guideOpen);
  useEffect(() => {
    if (!profile || bootstrapping || !hasPendingPushOpen()) return; // ログイン中はクラウドの取り込みを待ってから数える
    let hasDue = false;
    try {
      hasDue = getDueReviewWords().length > 0;
    } catch {
      hasDue = false;
    }
    const d = pushOpenDecision({ screen, busy: pushBusy, hasDue });
    if (d === 'wait') return; // 起動の途中＝画面が決まったらもう一度
    takePendingPushOpen();
    if (d === 'go') openReviewHub();
    else if (d === 'home') setScreen('main');
  }, [profile, bootstrapping, screen, pushBusy, pushOpenTick, cloudVersion, openReviewHub]);

  // テスト画面へ（VocabScreen の「テストを受ける」）
  //   opts.from: 'list'＝単語リストの帯の「クイズ」から→戻ると単語リスト（「← 単語リストに戻る」）／
  //   それ以外＝作品の画面の「クイズ」の札から→戻ると作品の画面（「← 戻る」）（2026-11-12 オーナー指摘・戻るの文字と行き先をそろえる）。
  const goToQuiz = useCallback((opts) => {
    const fromList = opts?.from === 'list';
    setQuizReturn(fromList ? 'vocab-list' : 'vocab');
    //   base＝単語リストの上の「← 戻る」を出すか（作品の画面から単語リストを開いていた時は 'cards'）
    vocabStartRef.current = fromList ? { view: 'list', cards: false, base: opts?.base || 'list' } : null;
    setScreen('quiz');
  }, []);

  // 復習ハブから、履歴のエピソードを指定してクイズを開く。
  // 履歴の drama は {title,genre,platform} だけなので、ライブラリ(myDramas)に
  // 同名があれば tmdbId/type を含む完全版とマージする（映画判定・出所表示のため）。
  // クイズ自体は QuizScreen がローカルで組む（AI不使用・毎回違う出題）。
  //   opts.returnTo: 'main'＝ホームの「続きから学習」の行の「クイズ」から（戻るは「← ホーム」・2026-11-12）。
  const startEpisodeQuiz = useCallback((entry, opts) => {
    if (!entry) return;
    exitReviewPage();
    const full = (settingsRef.current.myDramas || []).find((x) => x.title === entry.drama?.title);
    setDrama({ ...(full || {}), ...(entry.drama || {}) });
    setSeason(entry.season);
    setEpisode(entry.episode);
    setCurrentHistoryId(entry.id);
    setQuizData([]);
    setQuizReturn(opts?.returnTo === 'main' ? 'main' : 'review-hub');
    setScreen('quiz');
    if (entry.drama?.title) touchWorks([entry.drama.title]); // その作品のクイズも「最近触った」に
  }, [touchWorks]);

  // 復習モーダルの開閉（ダッシュボード・単語リストの両方から呼ぶ）
  // opts.all=true で SRS の期日フィルタを通さず全語をカード化（半券のシーン記憶カード用）。
  const openReview = useCallback((words, opts) => {
    clearCardDeck();
    setReviewAll(!!(opts && (opts.all || opts.again)));
    setReviewAgain((opts && opts.again) || null);
    setReviewAsPage(true); // タブ/今日の復習＝ページ表示（横スワイプ移動可）
    setReviewWords(words || []);
    // その作品だけの復習（カードの出所が1作品）なら「最近触った」にする（並び・lib/workRecency.js）。今日の復習のように混ざる時は触らない。
    const titles = [...new Set((words || []).map((w) => w?._src?.title).filter(Boolean))];
    if (titles.length === 1) touchWorks(titles);
  }, [touchWorks]);
  // 作品を選んだあとのカード（2026-11-12 カード中心）: 単語リストの画面から、この話の語だけを答える形で開く。
  //   { onFinish(answeredWords), onList? }。復習と同じカード（重ね表示）・答えは SRS に入る・終わり／✕ で onFinish を呼んで閉じる。
  const cardDeckRef = useRef(null);
  const [cardDeck, setCardDeck] = useState(null);
  const openCardDeck = useCallback((words, meta) => {
    pendingPrepCardsRef.current = null;
    cardDeckRef.current = meta || {};
    setCardDeck(meta || {});
    setReviewAgain(null);
    setReviewAll(true); // 期日で絞らない（呼び出し側が出す語を決めて渡す）
    setReviewAsPage(false); // 単語リストの画面の上に重ねる（画面はそのまま＝終わったら同じ画面の終わりの画面へ）
    setReviewWords(words || []);
  }, []);
  const closeReview = useCallback(() => {
    cardDeckRef.current = null;
    setCardDeck(null);
    setReviewWords(null);
    setReviewAgain(null);
    setReviewAsPage(false);
    setReviewVersion((v) => v + 1); // ダッシュボード/単語リストの再集計を促す
    // 予習の「じっくり覚える」で開いていたら、閉じた直後に cards の launch ramp を出す。
    const pending = pendingPrepCardsRef.current;
    if (pending) {
      pendingPrepCardsRef.current = null;
      setPrepLaunch({ variant: 'cards', ...pending });
    }
  }, []);
  // 予習からフラッシュカード（first-pass）を起動。閉じたら cards launch ramp を予約。
  const openPrepReview = useCallback((words, launchPayload) => {
    clearCardDeck();
    pendingPrepCardsRef.current = launchPayload || null;
    setReviewAgain(null);
    setReviewAsPage(false); // 予習フラッシュカードは従来どおり没入オーバーレイ
    setReviewWords(words || []);
  }, []);

  // 予習エンジン：クイズ／launch ramp の開閉（VocabScreen の下部3択から呼ぶ）。
  // openReview/closeReview と同じ素朴な open/close パターン。phase には触れない。
  const openPrepQuiz = useCallback((payload) => setPrepQuiz(payload || null), []);
  const closePrepQuiz = useCallback(() => setPrepQuiz(null), []);
  // 半券（cl_tickets_*）の発行は 2026-10-18 に廃止。既存の記録はクラウド同期のマージ規則ごと残すが読まない。
  const openPrepLaunch = useCallback((payload) => setPrepLaunch(payload || null), []);
  const closePrepLaunch = useCallback(() => setPrepLaunch(null), []);
  // 予習ウォークスルーの開閉（VocabScreen の「予習する →」「勉強する」から開く）。
  const openPrepWalk = useCallback((payload) => setPrepWalk(payload || null), []);
  const closePrepWalk = useCallback(() => setPrepWalk(null), []);

  // 拡張機能の導入ガイドの開閉
  const openGuide = useCallback(() => setGuideOpen(true), []);
  const closeGuide = useCallback(() => setGuideOpen(false), []);

  // ウェルカム・チュートリアル（ヘッダーの「?」から再表示・常に help モード）
  const openTutorial = useCallback(() => setTutorial('help'), []);
  const closeTutorial = useCallback(() => {
    markTutorialSeen(); // 表示時に既読化済みだが念のため
    // オンボーディング流入時のみ、閉じたら作品を探す画面へ橋渡しする（旧・作品追加モーダルは 2026-11-10 に削除）。
    if (tutorial === 'onboarding') setScreen('search');
    setTutorial(null);
  }, [tutorial]);

  // 既存ユーザーが初めてダッシュボードに来たときの自動表示（端末ごとに一度だけ）。
  // オンボーディング直後は finishOnboarding が 'onboarding' を立てるので、ここはスキップされる。
  useEffect(() => {
    if (!mounted || !profile || screen !== 'main' || tutorial) return;
    // スライド式の間は、今使っている人に自動では出さない（オーナー決定 D・「? 使い方」から見られる）。
    if (INTRO_ON) return;
    try {
      if (localStorage.getItem('cl_tutorial_seen') === '1') return;
    } catch {
      return;
    }
    markTutorialSeen(); // 表示と同時に既読化＝自動表示は一度だけ（以降は「?」から）
    setTutorial('help');
  }, [mounted, profile, screen, tutorial]);

  // 学習画面に居る間だけ、選択中ドラマに時間を帰属させるための参照（作品別学習時間）。
  const studyDramaRef = useRef(null);
  // 全体学習時間も「学習画面に居る間」だけ計測する（コレクション/設定の閲覧は含めない・
  // 2026-07-03 実使用フィードバック#13。それまでは前景の全時間を積算していた）。
  const studyingRef = useRef(false);
  useEffect(() => {
    const studying =
      screen === 'vocab' || screen === 'quiz' || !!reviewWords || !!prepQuiz || !!prepLaunch || !!prepWalk;
    studyDramaRef.current = studying && drama ? drama.title : null;
    studyingRef.current = studying;
  }, [screen, drama, reviewWords, prepQuiz, prepLaunch, prepWalk]);

  // 学習時間（今から計測）: アプリを前景で開いている時間を秒で積算する（過去分は0）。
  // 離席（タブ非表示）は加算せず、長すぎる間隔は離席とみなして捨てる。
  // 学習画面に居る時は選択中ドラマにも帰属（作品別・詳細ページ用）。
  useEffect(() => {
    if (!mounted || !profile) return;
    let last = Date.now();
    const flush = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        last = Date.now();
        return;
      }
      const now = Date.now();
      const delta = (now - last) / 1000;
      last = now;
      if (delta > 0 && delta < 90 && studyingRef.current) {
        addStudySeconds(profile.id, delta); // 90秒超は離席→捨てる。学習画面滞在中のみ加算
        if (studyDramaRef.current) addDramaStudySeconds(profile.id, studyDramaRef.current, delta);
      }
    };
    const iv = setInterval(flush, 20000);
    const onVis = () => { last = Date.now(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('beforeunload', flush);
    return () => {
      flush();
      clearInterval(iv);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('beforeunload', flush);
    };
  }, [mounted, profile]);

  const value = {
    profile,
    settings,
    updateSettings,
    screen,
    setScreen,
    drama,
    setDrama,
    season,
    setSeason,
    episode,
    setEpisode,
    selectProfile,
    addProfile,
    deleteProfile,
    switchProfile,
    finishOnboarding,
    trialSource,
    startTrial,
    finishTrial,
    finishIntro,
    tour,
    startTour,
    endTour,
    markFirstRunDone,
    settingsOpen: screen === 'settings',
    openSettings,
    closeSettings,
    openWordbook,
    openJourney,
    journeyFocus,
    setJourneyFocus,
    closeWordbook,
    openCollection,
    collectionTabTick,
    closeCollection,
    openReviewHub,
    wordbookVersion,
    bumpWordbook,
    authOpen,
    authMode,
    sessionExpired,
    syncTrouble,
    leaveTrialForAccount,
    openAuth,
    closeAuth,
    onLoggedIn,
    loggedIn,
    signOut,
    cloudVersion,
    refreshFromCloud,
    openDrama,
    rememberEpisode,
    chooseService,
    searchQuery,
    setSearchQuery,
    vocabReturn,
    takeVocabStart,
    openSearch,
    startFromRecommend,
    startFromOmakase,
    goHome,
    mounted,
    quizData,
    setQuizData,
    quizReturn,
    startEpisodeQuiz,
    currentHistoryId,
    setCurrentHistoryId,
    reviewWords,
    reviewAll,
    reviewAgain,
    reviewAsPage,
    openReview,
    closeReview,
    openPrepReview,
    openCardDeck,
    cardDeck,
    prevScreen: screenTrackRef.current.prev,
    reviewVersion,
    goToQuiz,
    prepQuiz,
    openPrepQuiz,
    closePrepQuiz,
    prepLaunch,
    openPrepLaunch,
    closePrepLaunch,
    prepWalk,
    openPrepWalk,
    closePrepWalk,
    tutorial,
    openTutorial,
    closeTutorial,
    guideOpen,
    openGuide,
    closeGuide,
  };

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
