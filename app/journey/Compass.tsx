'use client';

import { useState } from 'react';
import s from '../explore/explore.module.css';
import j from './journey.module.css';
import { HEART_MAX, confirmedHearts, heartCandidates, uid, type Draft, type Heart, type HeartCandidate } from '@/lib/mvp/journey';

interface Props { d: Draft; update: (fn: (x: Draft) => Draft) => void; setErr: (e: string | null) => void }

// Compass: わたしのこころが動くこと・大切にしたいことを残す場所。
// ・確定として並ぶのは、本人が書いたものと、候補から本人が「これだ」と選んだものだけ。
// ・候補(本人の記録から拾ったもの / AIの推測)は点線の枠で「選ぶまで確定しない」ことを明示する。
// ・行動計画や振り返り日は Action Plan で扱う。
export function CompassStage({ d, update }: Props) {
  const [text, setText] = useState('');
  const [editKey, setEditKey] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const hearts = d.hearts ?? [];
  const mine = confirmedHearts(d);
  const held = hearts.filter(h => h.status === 'held');
  const cands = heartCandidates(d);

  const add = (h: Omit<Heart, 'id' | 'at'>) => update(x => ({ ...x, hearts: [...(x.hearts ?? []), { ...h, id: uid('hr'), at: new Date().toISOString() }] }));
  const patch = (id: string, p: Partial<Heart>) => update(x => ({ ...x, hearts: (x.hearts ?? []).map(h => (h.id === id ? { ...h, ...p } : h)) }));
  const fromCand = (c: HeartCandidate, status: Heart['status']) => add({ text: c.text, source: c.source, status, edited: false, from: c.from });
  const startEdit = (key: string, t: string) => { setEditKey(key); setEditText(t.slice(0, HEART_MAX)); };
  const saveOwn = () => { const t = text.trim().slice(0, HEART_MAX); if (!t) return; add({ text: t, source: 'user_statement', status: 'confirmed', edited: false, from: null }); setText(''); };

  // 部品(コンポーネント)にすると入力のたびに作り直されて文字が打てなくなるため、関数として呼ぶ
  const editor = (onSave: (t: string) => void) => (
    <div className={j.row}>
      <input type="text" className={j.input} maxLength={HEART_MAX} value={editText} onChange={e => setEditText(e.target.value)} aria-label="自分の言葉で書き直す" />
      <button className={s.btn} disabled={!editText.trim()} onClick={() => { onSave(editText.trim()); setEditKey(null); }}>この言葉で残す</button>
      <button className={`${s.btn} ${s.ghost}`} onClick={() => setEditKey(null)}>やめる</button>
    </div>
  );

  return (
    <>
      <div>
        <div className={j.eyebrow}>Compass</div>
        <h1>わたしのこころが動くこと</h1>
      </div>
      <p className={s.lead}>心が動いたこと、大切にしたいことを、あなたの言葉で残す場所です。ここに並ぶのは、あなたが書いたものと、あなたが「これだ」と選んだものだけです。</p>

      <div className={s.card}>
        <strong>あなたの言葉で残す</strong>
        <input type="text" className={j.input} maxLength={HEART_MAX} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) saveOwn(); }}
          aria-label="こころが動くこと" placeholder="たとえば: 作っている時間 / 人の笑顔 / 朝の静けさ" />
        <div className={s.row}><button className={s.btn} disabled={!text.trim()} onClick={saveOwn}>残す</button></div>
      </div>

      <div className={s.card} data-testid="hearts">
        <strong>いま、こころが動くこと</strong>
        {mine.length === 0 && <span className={s.small}>まだありません。思いついたときに、ひとつずつで大丈夫です。</span>}
        <div className={j.chips}>
          {mine.map(h => editKey === h.id ? (
            <div key={h.id} style={{ width: "100%" }}>{editor(t => patch(h.id, { text: t.slice(0, HEART_MAX), edited: true, source: "user_statement" }))}</div>
          ) : (
            <span key={h.id} className={j.chip} data-testid="heart-chip">
              {h.text}
              {h.source === 'ai_hypothesis' && <span className={j.tag}>候補から選んだ</span>}
              <button className={j.chipBtn} onClick={() => startEdit(h.id, h.text)} aria-label={`${h.text}を書き直す`}>書き直す</button>
              <button className={j.chipBtn} onClick={() => patch(h.id, { status: 'deleted' })} aria-label={`${h.text}を外す`}>外す</button>
            </span>
          ))}
        </div>
      </div>

      {cands.length > 0 && (
        <div className={s.card}>
          <strong>もしかしたら…</strong>
          <span className={s.note}>あなたの記録から拾った候補です。「AIの推測」は外れていることもあります。あなたが選ぶまでは、ここには並びません。</span>
          {cands.map(c => (
            <div key={c.key} className={j.candidate} data-testid="heart-candidate">
              <span className={`${j.tag} ${c.source === 'ai_hypothesis' ? j.tagAi : ''}`}>{c.label}</span>
              {editKey === c.key
                ? editor(t => add({ text: t.slice(0, HEART_MAX), source: "user_statement", status: "confirmed", edited: true, from: c.from }))
                : <>
                    <div className={j.candText}>{c.text}</div>
                    <div className={s.row}>
                      <button className={s.btn} onClick={() => fromCand(c, 'confirmed')}>これだ</button>
                      <button className={`${s.btn} ${s.ghost}`} onClick={() => startEdit(c.key, c.text)}>書き直す</button>
                      <button className={`${s.btn} ${s.ghost}`} onClick={() => fromCand(c, 'deleted')}>ちがう</button>
                      <button className={`${s.btn} ${s.ghost}`} onClick={() => fromCand(c, 'held')}>保留</button>
                    </div>
                  </>}
            </div>
          ))}
        </div>
      )}

      {held.length > 0 && (
        <div className={s.card}>
          <strong>保留にしたもの</strong>
          {held.map(h => (
            <div key={h.id} className={s.item}>
              <div className={s.itemText}>{h.text}</div>
              <div className={s.row}>
                <button className={`${s.btn} ${s.ghost}`} onClick={() => patch(h.id, { status: 'confirmed' })}>これだ</button>
                <button className={`${s.btn} ${s.ghost}`} onClick={() => patch(h.id, { status: 'deleted' })}>ちがう</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <p className={s.note}>行動計画・優先したいこと・振り返り日は Action Plan にあります。Compass は計画とは別に、あなたの心の向きを残しておく場所です。</p>
      <div className={s.row}>
        {d.plan.generated && <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, stage: 'plan' }))}>Action Planへ</button>}
        <button className={`${s.btn} ${s.ghost}`} onClick={() => update(x => ({ ...x, stage: 'reflect' }))}>振り返りへ</button>
      </div>
    </>
  );
}
