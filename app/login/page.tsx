'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';

// 本登録(メール)。匿名ログイン中なら、同じユーザーにメールを紐づけて今のデータを引き継ぐ。
export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setMsg(null);
    const { data: { session } } = await supabase.auth.getSession();
    const redirect = typeof window !== 'undefined' ? window.location.origin + '/login' : undefined;
    const isAnon = session?.user?.is_anonymous;
    const { error } = isAnon
      ? await supabase.auth.updateUser({ email }, { emailRedirectTo: redirect })
      : await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
    setMsg(error ? `送れませんでした: ${error.message}` : 'メールを送りました。届いたリンクを開くと登録(ログイン)できます。');
    setBusy(false);
  };

  return (
    <main style={{ maxWidth: 420, margin: '0 auto', padding: '40px 20px 120px', fontFamily: 'var(--fm, serif)' }}>
      <h1 style={{ fontSize: 20, fontWeight: 500 }}>メールで登録する</h1>
      <p style={{ fontSize: 13, lineHeight: 1.9, color: '#5d6d5f' }}>
        登録すると、ブラウザのデータを消しても記録が残ります。ログインせずに書いた記録を引き継ぐかどうかは、登録後に確認します(自動では引き継ぎません)。
      </p>
      <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="メールアドレス" aria-label="メールアドレス"
        style={{ width: '100%', boxSizing: 'border-box', padding: 12, borderRadius: 12, border: '1px solid #aab8aa', font: 'inherit' }} />
      <button onClick={submit} disabled={busy || !email.includes('@')}
        style={{ marginTop: 12, padding: '10px 20px', borderRadius: 999, border: 'none', background: '#5d7260', color: '#fff', font: 'inherit' }}>
        {busy ? '送信中…' : 'リンクを送る'}
      </button>
      {msg && <p style={{ fontSize: 13, marginTop: 16 }}>{msg}</p>}
      <p style={{ fontSize: 13, marginTop: 24 }}><a href="/account" style={{ color: '#4a5a4c' }}>アカウントと同期の状態を見る</a></p>
    </main>
  );
}
