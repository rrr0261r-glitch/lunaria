'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import s from '../explore/explore.module.css';
import { supabase } from '@/lib/supabase';
import { GUEST, currentScope } from '@/lib/account/scope';
import { adoptGuest, decline, guestSummary, readDecision, shouldAsk, type GuestSummary } from '@/lib/account/adopt';
import SyncBadge from '../components/SyncBadge';
import { SYNC_NOW_EVENT, readSyncState, writeSyncState } from '@/lib/sync/client';

export default function AccountView() {
  const [scope, setScope] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [guest, setGuest] = useState<GuestSummary | null>(null);
  const [ask, setAsk] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmOut, setConfirmOut] = useState(false);

  const refresh = () => {
    const sc = currentScope();
    setScope(sc);
    setGuest(guestSummary(window.localStorage));
    setAsk(shouldAsk(window.localStorage, sc));
    setDeclined(sc !== GUEST && readDecision(window.localStorage, sc)?.decision === 'declined');
  };
  useEffect(() => {
    const t = setTimeout(refresh, 0);
    supabase.auth.getSession().then(({ data }) => { if (data.session?.user && !data.session.user.is_anonymous) setEmail(data.session.user.email ?? null); }).catch(() => {});
    return () => clearTimeout(t);
  }, []);

  const adopt = () => {
    if (!scope || scope === GUEST) return;
    const r = adoptGuest(window.localStorage, scope);
    setMsg(r.ok ? `引き継ぎました(${r.moved}件)。このアカウントの記録として同期されます。` : '引き継げませんでした(端末の保存容量などを確認してください)。記録は消えていません。');
    if (r.ok) { writeSyncState({ ...readSyncState(), status: 'pending' }); window.dispatchEvent(new CustomEvent(SYNC_NOW_EVENT)); }
    refresh();
  };
  const no = () => { if (scope && scope !== GUEST) { decline(window.localStorage, scope); setMsg('引き継がないことにしました。未ログインの記録は、この端末に残っています。'); refresh(); } };
  const logout = async () => {
    await supabase.auth.signOut();
    try { sessionStorage.clear(); } catch { /* 無視 */ }
    window.location.href = '/account'; // 画面に残った状態を捨てて読み込み直す
  };

  if (!scope) return <div className={s.wrap} />;
  const loggedIn = scope !== GUEST;
  const g = guest!;
  return (
    <div className={s.wrap}>
      <div className={s.inner}>
        <h1>アカウントと記録</h1>
        <div className={s.card}>
          <strong>いまの状態</strong>
          <span className={s.small} data-testid="account-state">{loggedIn ? `ログイン中${email ? `(${email})` : ''}` : '未ログイン(この端末だけの記録)'}</span>
          <span className={s.note}>記録はアカウントごとに分けて保存しています。同じ端末で別のアカウントにログインしても、ほかの人の記録は表示されません。</span>
          <SyncBadge />
          <div className={s.row}>
            {loggedIn
              ? (confirmOut
                  ? <><span className={s.small}>ログアウトすると、このアカウントの記録は画面から消えます(この端末とクラウドには残ります)。</span>
                      <button className={s.btn} onClick={logout}>ログアウトする</button>
                      <button className={`${s.btn} ${s.ghost}`} onClick={() => setConfirmOut(false)}>やめる</button></>
                  : <button className={`${s.btn} ${s.ghost}`} onClick={() => setConfirmOut(true)}>ログアウト</button>)
              : <Link className={`${s.btn} ${s.ghost}`} href="/login">メールで登録・ログイン</Link>}
          </div>
        </div>

        {loggedIn && g.keys > 0 && (
          <div className={s.card} data-testid="adopt-card">
            <strong>ログインせずに書いた記録</strong>
            <span className={s.small}>この端末に、ログインせずに書いた記録があります: Journal {g.journalDays}日分・Journey {g.journeys}件・Reflect {g.reflects}件・仮説 {g.hypotheses}件。</span>
            <span className={s.note}>あなたが書いたものであれば、このアカウントに引き継げます。このアカウントにすでにある記録は上書きしません(同じ日の Journal は、空いている項目だけを補い、両方の版を履歴に残します)。引き継いだ記録は、この端末の「未ログインの記録」からは外れます。</span>
            {ask || declined ? (
              <div className={s.row}>
                <button className={s.btn} onClick={adopt}>このアカウントに引き継ぐ</button>
                {!declined && <button className={`${s.btn} ${s.ghost}`} onClick={no}>引き継がない</button>}
              </div>
            ) : null}
            {declined && <span className={s.note}>以前「引き継がない」を選びました。気が変わったら、いつでも引き継げます。</span>}
          </div>
        )}
        {msg && <div className={s.card} role="status" data-testid="account-msg"><span className={s.small}>{msg}</span></div>}
        <Link className={s.small} href="/history">記録を見る</Link>
        <Link className={s.small} href="/">本に戻る</Link>
      </div>
    </div>
  );
}
