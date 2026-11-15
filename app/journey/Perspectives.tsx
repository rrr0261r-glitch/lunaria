'use client';

import { useState } from 'react';
import s from '../explore/explore.module.css';
import { ai } from '@/lib/mvp/client';
import { VIEWPOINT_LABELS, uid, type Draft, type PerspectiveLog, type Stage, type Viewpoint } from '@/lib/mvp/journey';

type Option = { viewpoint: Viewpoint; label: string };

/**
 * 「別の見方を見る」(任意)。
 *  ・本人が押したときだけ出す。必須の質問票にしない
 *  ・3〜4件を並列に(順位なし)+「どれでもない」「わからない」「自分の言葉で書く」
 *  ・AIの選択肢は仮説として、本人の選択・記述と分けて記録する
 */
export function PerspectivePanel({ d, update, stage, target, targetId, onAdopt, setErr }: {
  d: Draft;
  update: (fn: (x: Draft) => Draft) => void;
  stage: Stage;
  target: string;
  targetId: string | null;
  /** 選んだ見方・書いた言葉を、その画面の項目として取り込む(例: Discovery のカード) */
  onAdopt?: (x: Draft, picked: Option[], own: string) => Draft;
  setErr: (e: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opts, setOpts] = useState<Option[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState('');
  const [none, setNone] = useState(false);
  const [notSure, setNotSure] = useState(false);
  const [done, setDone] = useState(false);

  const fetchOpts = async () => {
    setOpen(true); setBusy(true); setErr(null); setDone(false);
    const res = await ai<Option[]>('perspectives', {
      target,
      messages: d.messages.slice(-12).map(m => ({ role: m.role, content: m.content })),
    });
    if (res) { setOpts(res); setPicked([]); setOwn(''); setNone(false); setNotSure(false); }
    else setErr('別の見方をうまく出せませんでした。書いた内容はそのまま残っています。');
    setBusy(false);
  };

  const toggle = (label: string) => { setNone(false); setNotSure(false); setPicked(p => (p.includes(label) ? p.filter(x => x !== label) : [...p, label])); };

  const save = () => {
    if (!opts) return;
    const ownText = own.trim();
    const log: PerspectiveLog = {
      id: uid('pv'), at: new Date().toISOString(), stage, target, targetId,
      options: opts, selected: picked, own: ownText, noneFit: none, notSure,
    };
    const pickedOpts = opts.filter(o => picked.includes(o.label));
    update(x => {
      const withLog = { ...x, perspectives: [...(x.perspectives ?? []), log] };
      return onAdopt && (pickedOpts.length || ownText) ? onAdopt(withLog, pickedOpts, ownText) : withLog;
    });
    setDone(true); setOpts(null); setOpen(false);
  };

  const canSave = picked.length > 0 || !!own.trim() || none || notSure;

  if (!open) {
    return (
      <div className={s.row}>
        <button className={`${s.btn} ${s.ghost}`} disabled={busy || !target.trim()} onClick={fetchOpts}>別の見方を見る</button>
        {done && <span className={s.note}>記録しました。選ばなくても、閉じても大丈夫です。</span>}
      </div>
    );
  }

  return (
    <div className={s.card} role="group" aria-label="別の見方">
      <strong>別の見方(AIの仮説)</strong>
      <span className={s.note}>どれが正しいということはありません。ぴんと来るものがあれば選んでください(いくつでも・選ばなくても)。</span>
      {busy && <span className={s.small}>考えています…</span>}
      {opts?.map(o => (
        <label key={o.label} className={s.opt}>
          <input type="checkbox" checked={picked.includes(o.label)} onChange={() => toggle(o.label)} />
          <span><span className={`${s.badge} ${s.badgeAi}`}>{VIEWPOINT_LABELS[o.viewpoint]}</span> {o.label}</span>
        </label>
      ))}
      {opts && (
        <>
          <label className={s.opt}><input type="checkbox" checked={none} onChange={() => { setNone(v => !v); setPicked([]); setNotSure(false); }} /><span>どれでもない</span></label>
          <label className={s.opt}><input type="checkbox" checked={notSure} onChange={() => { setNotSure(v => !v); setPicked([]); setNone(false); }} /><span>わからない</span></label>
          <input type="text" value={own} onChange={e => setOwn(e.target.value)} aria-label="自分の言葉で書く" placeholder="自分の言葉で書く(任意)" />
        </>
      )}
      <div className={s.row}>
        <button className={s.btn} disabled={!canSave} onClick={save}>これで記録する</button>
        <button className={`${s.btn} ${s.ghost}`} onClick={() => { setOpen(false); setOpts(null); }}>閉じる</button>
      </div>
    </div>
  );
}
