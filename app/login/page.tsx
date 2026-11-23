'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

type Mode = 'register' | 'login';

// メールで登録 / ログイン(どちらもメールのリンクで完了)
//  ・はじめて登録: 匿名ログイン中なら、同じユーザーにメールを紐づける(updateUser)。そうでなければ新規作成
//  ・登録済みのメールでログイン: signInWithOtp(新規作成はしない)。匿名のままでは既存のメールを紐づけられないため
//  ログインせずに書いた端末の記録を引き継ぐかどうかは、ログイン後に /account で本人が選ぶ(自動では引き継がない)
export default function LoginPage() {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session && !session.user.is_anonymous));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const submit = async () => {
    setBusy(true);
    setMsg(null);
    const redirect = typeof window !== 'undefined' ? window.location.origin + '/login' : undefined;
    let error: { message: string } | null = null;
    if (mode === 'login') {
      ({ error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect, shouldCreateUser: false } }));
    } else {
      const { data: { session } } = await supabase.auth.getSession();
      ({ error } = session?.user?.is_anonymous
        ? await supabase.auth.updateUser({ email }, { emailRedirectTo: redirect })
        : await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } }));
    }
    const already = !!error && /already|registered|exists/i.test(error.message);
    setMsg(
      !error ? 'メールを送りました。届いたリンクを開くと完了します(このページに戻ります)。'
      : already ? 'このメールアドレスは登録済みです。「登録済みのメールでログイン」を選んでください。'
      : mode === 'login' && /signups? not allowed|not found|user/i.test(error.message) ? 'このメールアドレスはまだ登録されていません。「はじめて登録する」を選んでください。'
      : `送れませんでした: ${error.message}`,
    );
    setBusy(false);
  };

  const tab = (m: Mode, label: string) => (
    <button type="button" onClick={() => { setMode(m); setMsg(null); }} aria-pressed={mode === m}
      style={{ minHeight: 44, padding: '8px 16px', borderRadius: 999, border: '1px solid #aab8aa', background: mode === m ? '#5d7260' : 'transparent', color: mode === m ? '#fff' : '#4a5a4c', font: 'inherit', fontSize: 13 }}>
      {label}
    </button>
  );

  return (
    <main style={{ maxWidth: 420, margin: '0 auto', padding: '40px 20px 120px', fontFamily: 'var(--fm, serif)' }}>
      <h1 style={{ fontSize: 20, fontWeight: 500 }}>メールで登録・ログイン</h1>
      {signedIn && <p role="status">ログイン済みです。</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
        {tab('login', '登録済みのメールでログイン')}
        {tab('register', 'はじめて登録する')}
      </div>
      <p style={{ fontSize: 13, lineHeight: 1.9, color: '#5d6d5f' }}>
        {mode === 'register'
          ? '登録すると、ブラウザのデータを消しても記録が残ります。ログインせずに書いた記録を引き継ぐかどうかは、登録後に確認します(自動では引き継ぎません)。'
          : '登録済みのメールアドレスに、ログイン用のリンクを送ります。この端末でログインせずに書いた記録は、ログイン後に引き継ぐかどうかを選べます。'}
      </p>
      <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="メールアドレス" aria-label="メールアドレス"
        style={{ width: '100%', boxSizing: 'border-box', padding: 12, borderRadius: 12, border: '1px solid #aab8aa', font: 'inherit' }} />
      <button onClick={submit} disabled={busy || !email.includes('@')}
        style={{ marginTop: 12, padding: '10px 20px', borderRadius: 999, border: 'none', background: '#5d7260', color: '#fff', font: 'inherit' }}>
        {busy ? '送信中…' : 'リンクを送る'}
      </button>
      {msg && <p style={{ fontSize: 13, marginTop: 16 }} role="status">{msg}</p>}
      <p style={{ fontSize: 13, marginTop: 24 }}><a href="/account" style={{ color: '#4a5a4c' }}>アカウントと同期の状態を見る</a></p>
      <p style={{ fontSize: 14, marginTop: 12 }}><Link href="/" style={{ color: '#4a5a4c' }}>本に戻る</Link></p>
    </main>
  );
}
