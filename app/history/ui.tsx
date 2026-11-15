'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import s from '../explore/explore.module.css';
import h from './history.module.css';
import { aiMeta } from '@/lib/mvp/client';
import { MOCK_NOTICE } from '@/lib/ai/mode';
import SyncBadge from '../components/SyncBadge';
import { DKIND_LABELS, DKINDS, VIEWPOINT_LABELS, type DKind, type Viewpoint } from '@/lib/mvp/journey';
import type { HistoryRecord } from '@/lib/history/model';
import { HYP_KIND_LABEL, HYP_STATUS_LABEL, shownText, type HypAction, type Hypothesis } from '@/lib/history/hypotheses';

export const recHref = (id: string) => `/history?rec=${encodeURIComponent(id)}`;

const TABS: [string, string][] = [['/history', '記録'], ['/history/reflect', 'Reflect'], ['/history/evolution', 'Evolution'], ['/history/discovery', 'Discovery']];

export function HistoryNav() {
  const path = usePathname();
  return (
    <>
      <nav className={h.subnav} aria-label="記録の画面">
        {TABS.map(([href, name]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{name}</Link>)}
        <Link href="/account">アカウント</Link>
      </nav>
      <SyncBadge />
    </>
  );
}

export function MockNote() {
  return <div className={s.mock} role="note">{MOCK_NOTICE}。APIキー未設定の開発モードで、記録の言葉から決まった規則で作った例です。</div>;
}

/** 本人の原文の一部(引用)。日付・記録元・元の記録へのリンクつき */
export function RecordQuote({ id, rec, quote, extra }: { id: string; rec: HistoryRecord | undefined; quote: string; extra?: React.ReactNode }) {
  if (!rec) {
    return (
      <div className={h.record} data-evidence={id}>
        <div className={h.meta}><span className={h.badgeMuted}>根拠の記録</span></div>
        <div className={s.small}>この記録は削除されたか、この端末にありません。</div>
      </div>
    );
  }
  return (
    <div className={h.record} data-evidence={id}>
      <div className={h.meta}><span>{rec.date}</span><span className={h.badgeMuted}>{rec.label}</span><span className={h.badgeOwn}>あなたの言葉</span></div>
      <div className={h.recordText}>「{quote}」</div>
      {extra}
      <Link className={h.link} href={recHref(id)}>この記録を開く</Link>
    </div>
  );
}

/** 記録の全文 */
export function RecordFull({ rec, selected }: { rec: HistoryRecord; selected?: boolean }) {
  const back = rec.source === 'journal' ? ['/calendar', 'Journal(暦)を開く'] : rec.source === 'journey' ? ['/journey', 'Journey を開く'] : ['/history/reflect', 'Reflect を開く'];
  return (
    <article id={`rec-${rec.id}`} data-record-id={rec.id} className={`${h.record} ${selected ? h.selected : ''}`}>
      <div className={h.meta}>
        <span data-testid="rec-date">{rec.date}</span>
        <span className={h.badgeMuted} data-testid="rec-source">{rec.label}</span>
        <span className={h.badgeOwn}>あなたの言葉</span>
        {rec.origin === 'cloud' && <span className={h.badgeMuted}>クラウド</span>}
        {rec.moodColor && <span aria-label="この日の色" style={{ width: 12, height: 12, borderRadius: '50%', background: rec.moodColor, display: 'inline-block' }} />}
      </div>
      {rec.parts.map((p, i) => (
        <div key={i}><div className={h.partLabel}>{p.label}</div><div className={h.recordText}>{p.text}</div></div>
      ))}
      {rec.context && <div className={s.note}>補足({rec.context})※原文ではありません</div>}
      <div className={s.row}>
        {!selected && <Link className={h.link} href={recHref(rec.id)}>この記録だけを見る</Link>}
        <Link className={h.link} href={back[0]}>{back[1]}</Link>
      </div>
    </article>
  );
}

/** AI の仮説。確認・編集・保留・却下・別の見方・(任意)Journey のカードへ送る */
export function HypothesisCard({ hyp, byId, onAct, onSend }: {
  hyp: Hypothesis;
  byId: Map<string, HistoryRecord>;
  onAct: (a: HypAction) => void;
  onSend?: (kind: DKind) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [kind, setKind] = useState<DKind>(hyp.kind === 'tension' ? 'tradeoff' : 'unconfirmed');
  if (hyp.status === 'rejected') {
    return (
      <div className={h.ai} id={hyp.id} data-hyp={hyp.key} data-status="rejected">
        <div className={h.meta}><span className={h.badgeAi}>AIの仮説</span><span className={h.badgeMuted}>却下</span></div>
        <div className={`${h.aiText} ${s.itemDel}`}>{shownText(hyp)}</div>
        <span className={s.note}>却下しました。同じ候補は再び出さず、確定したこととしても扱いません。</span>
        <div className={s.row}><button className={`${s.btn} ${s.ghost}`} onClick={() => onAct({ type: 'reopen' })}>却下を取り消す</button></div>
      </div>
    );
  }
  return (
    <div className={h.ai} id={hyp.id} data-hyp={hyp.key} data-status={hyp.status}>
      <div className={h.meta}>
        <span className={h.badgeAi}>{hyp.userText ? 'あなたが書き直した気づき' : 'AIの仮説'}</span>
        {hyp.origin === 'mock' && <span className={h.badgeMuted}>モック</span>}
        <span className={h.badgeMuted}>{HYP_KIND_LABEL[hyp.kind]}</span>
        <span className={h.badgeMuted} data-testid="hyp-status">{HYP_STATUS_LABEL[hyp.status]}</span>
      </div>
      {editing ? (
        <>
          <textarea rows={3} aria-label="仮説を書き直す" value={text} onChange={e => setText(e.target.value)} />
          <div className={s.row}>
            <button className={s.btn} disabled={!text.trim()} onClick={() => { onAct({ type: 'edit', text }); setEditing(false); }}>この言葉で残す</button>
            <button className={`${s.btn} ${s.ghost}`} onClick={() => setEditing(false)}>やめる</button>
          </div>
        </>
      ) : (
        <>
          <div className={h.aiText}>{shownText(hyp)}</div>
          {hyp.userText && <div className={h.aiOriginal}>元のAIの文: {hyp.text}</div>}
        </>
      )}
      <span className={s.note}>根拠にした、あなたの言葉:</span>
      {hyp.evidence.map((e, i) => <RecordQuote key={`${e.id}-${i}`} id={e.id} rec={byId.get(e.id)} quote={e.quote} />)}
      {hyp.view && (
        <div className={s.small}>
          別の見方: {hyp.view.selected.length ? hyp.view.selected.join(' / ') : ''}{hyp.view.own ? ` / あなたの言葉: ${hyp.view.own}` : ''}{hyp.view.noneFit ? 'どれでもない' : ''}{hyp.view.notSure ? 'わからない' : ''}
        </div>
      )}
      {!editing && (
        <div className={s.row}>
          {hyp.status !== 'confirmed' && <button className={`${s.btn} ${s.ghost}`} onClick={() => onAct({ type: 'confirm' })}>しっくりくる</button>}
          <button className={`${s.btn} ${s.ghost}`} onClick={() => { setText(shownText(hyp)); setEditing(true); }}>書き直す</button>
          {hyp.status !== 'held' && <button className={`${s.btn} ${s.ghost}`} onClick={() => onAct({ type: 'hold' })}>保留</button>}
          <button className={`${s.btn} ${s.ghost}`} onClick={() => onAct({ type: 'reject' })}>違う(却下)</button>
        </div>
      )}
      {!editing && <ViewChooser target={shownText(hyp)} onSave={v => onAct({ type: 'view', view: v })} />}
      {onSend && !editing && (
        hyp.linkedCard ? (
          <span className={s.note}>Journey の Discovery にカードとして送りました(Journey で承認するまで未確認です)。<Link className={h.link} href="/journey">Journey を開く</Link></span>
        ) : (
          <div className={s.row}>
            <select className={h.select} aria-label="送るカードの種類" value={kind} onChange={e => setKind(e.target.value as DKind)}>
              {DKINDS.map(k => <option key={k} value={k}>{DKIND_LABELS[k]}</option>)}
            </select>
            <button className={`${s.btn} ${s.ghost}`} onClick={() => onSend(kind)}>Journey のカードに送る</button>
          </div>
        )
      )}
    </div>
  );
}

type Opt = { viewpoint: Viewpoint; label: string };

/** 「別の見方を見る」(任意)。3〜4件 + どれでもない / わからない / 自分で書く */
export function ViewChooser({ target, onSave }: { target: string; onSave: (v: { options: Opt[]; selected: string[]; own: string; noneFit: boolean; notSure: boolean; at: string }) => void }) {
  const [opts, setOpts] = useState<Opt[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState('');
  const [none, setNone] = useState(false);
  const [notSure, setNotSure] = useState(false);
  const open = async () => {
    setBusy(true); setErr(false);
    const r = await aiMeta<Opt[]>('perspectives', { target, messages: [] });
    if (r) { setOpts(r.data); setPicked([]); setOwn(''); setNone(false); setNotSure(false); } else setErr(true);
    setBusy(false);
  };
  if (!opts) {
    return (
      <div className={s.row}>
        <button className={`${s.btn} ${s.ghost}`} disabled={busy} onClick={open}>{busy ? '考えています…' : '別の見方を見る(任意)'}</button>
        {err && <span className={s.small}>別の見方をうまく出せませんでした。</span>}
      </div>
    );
  }
  return (
    <div className={s.card}>
      <span className={s.small}>ほかに考えられる見方です。正解はありません。選ばなくても大丈夫です。</span>
      {opts.map(o => (
        <label key={o.label} className={s.opt}>
          <input type="checkbox" checked={picked.includes(o.label)} onChange={() => { setNone(false); setNotSure(false); setPicked(p => (p.includes(o.label) ? p.filter(x => x !== o.label) : [...p, o.label])); }} />
          <span><span className={h.badgeAi}>{VIEWPOINT_LABELS[o.viewpoint]}</span> {o.label}</span>
        </label>
      ))}
      <label className={s.opt}><input type="checkbox" checked={none} onChange={() => { setNone(v => !v); setPicked([]); setNotSure(false); }} /><span>どれでもない</span></label>
      <label className={s.opt}><input type="checkbox" checked={notSure} onChange={() => { setNotSure(v => !v); setPicked([]); setNone(false); }} /><span>わからない</span></label>
      <input type="text" aria-label="自分の言葉で書く" placeholder="自分の言葉で書く(任意)" value={own} onChange={e => setOwn(e.target.value)} />
      <div className={s.row}>
        <button className={s.btn} onClick={() => { onSave({ options: opts, selected: picked, own: own.trim(), noneFit: none, notSure, at: new Date().toISOString() }); setOpts(null); }}>この見方を残す</button>
        <button className={`${s.btn} ${s.ghost}`} onClick={() => setOpts(null)}>閉じる</button>
      </div>
    </div>
  );
}

export function EmptyHistory() {
  return (
    <div className={s.card}>
      <strong>まだ記録はありません</strong>
      <span className={s.small}>Journal(今日・暦)や Journey で書いた言葉が、ここに日付の順に並びます。占星術や生年月日の入力は必要ありません。</span>
      <div className={s.row}>
        <Link className={h.link} href="/">今日を書く</Link>
        <Link className={h.link} href="/journey">Journey で話す</Link>
        <Link className={h.link} href="/history/reflect">いまの気持ちから書く</Link>
      </div>
    </div>
  );
}
