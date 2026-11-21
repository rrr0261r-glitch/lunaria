'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import j from '../journey.module.css';
import { Moon } from './Moon';
import {
  EXEC_LABELS, JOURNEY_STATUS_LABELS, STAGES, confirmedHearts, confirmedInsights, journeyStatus, journeySummary,
  type Draft, type JourneyStatus, type JourneySummary, type Stage,
} from '@/lib/mvp/journey';
import {
  applyCloudVersion, completeArchived, endJourney, findLocal, localStore, mergeIndex, resumeJourney,
  type JourneyEntry,
} from '@/lib/mvp/journey-store';
import { loadCloudJourneys, loadCloudSnapshot, type CloudListState } from '@/lib/mvp/journeys-cloud';
import { allHearts, recurringHearts, thenAndNow, ym, ymd } from '@/lib/mvp/my-journey';
import { syncDraft } from '@/lib/mvp/sync';

const STAGE_NAME = Object.fromEntries(STAGES) as Record<Stage, string>;
const FLOWERS = ['fg-jasmine', 'fg-lavender', 'fg-tulip-open', 'u-comfrey', 'u-crocus', 'u-kiku', 'category-flower'];
const flowerOf = (id: string) => `/onboarding/${FLOWERS[[...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % FLOWERS.length]}.webp`;
const ST_CLASS: Record<JourneyStatus, string> = { active: j.stActive, paused: j.stPaused, completed: j.stCompleted, ended: j.stEnded };
const CARD_CLASS: Record<JourneyStatus, string> = { active: j.jcardNow, paused: j.jcardPaused, completed: j.jcardDone, ended: '' };

type ListState = 'loading' | CloudListState | 'offline';

function useJourneys() {
  const [entries, setEntries] = useState<JourneyEntry[] | null>(null);
  const [state, setState] = useState<ListState>('loading');
  const [indexAt, setIndexAt] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    const local = () => [localStore.current(), localStore.archive(), localStore.cache()] as const;
    // まず端末の内容と、前回のクラウド一覧の控えで表示(オフラインでも見える)
    const idx = localStore.index();
    setEntries(mergeIndex(...local(), idx?.rows ?? []));
    setIndexAt(idx?.at ?? null);
    const r = await loadCloudJourneys();
    if (r.state === 'loaded') {
      localStore.saveIndex(r.rows);
      setEntries(mergeIndex(...local(), r.rows));
      setIndexAt(new Date().toISOString());
      setState('loaded');
    } else {
      setState(r.state === 'failed' && typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : r.state);
    }
  }, []);
  useEffect(() => { const t = setTimeout(() => { void refresh(); }, 0); return () => clearTimeout(t); }, [refresh]);
  return { entries, state, indexAt, refresh };
}

export default function MyJourney() {
  const id = useSearchParams().get('id');
  const { entries, state, indexAt, refresh } = useJourneys();
  return (
    <div className={j.wrap}>
      <div className={j.inner}>
        {id
          ? <Detail key={id} id={id} entry={entries?.find(e => e.id === id) ?? null} loading={entries === null} refresh={refresh} />
          : <List entries={entries} state={state} indexAt={indexAt} />}
      </div>
    </div>
  );
}

// ── 一覧 ──

function List({ entries, state, indexAt }: { entries: JourneyEntry[] | null; state: ListState; indexAt: string | null }) {
  const summaries = useMemo(() => (entries ?? []).map(e => e.summary), [entries]);
  const hearts = useMemo(() => allHearts(summaries), [summaries]);
  const again = useMemo(() => recurringHearts(summaries), [summaries]);
  if (!entries) return null;
  const now = entries.filter(e => e.summary.status === 'active' || e.summary.status === 'paused');
  const past = entries.filter(e => !now.includes(e));

  return (
    <>
      <Link className={j.back} href="/journey">← 旅路にもどる</Link>
      <header>
        <div className={j.eyebrow}>My Journey</div>
        <h1 className={j.title}>あなたが歩いてきた道のり</h1>
        <p className={j.lead}>これまでの旅を、あなたの言葉で並べています。消えることはありません。順番も、速さも、くらべるものではありません。</p>
      </header>

      {state === 'offline' && <div className={j.offline} role="status">オフライン: {indexAt ? `${ymd(indexAt)} に同期した内容です` : 'この端末にある内容です'}</div>}

      {entries.length === 0 ? (
        <div className={`${j.panel} ${j.empty}`}>
          <Moon reached={[]} size={56} />
          <p className={j.lead}>まだ旅の記録はありません。<br />いま考えていることを、ひとことから始められます。</p>
          <div className={j.row} style={{ justifyContent: 'center' }}><Link className={j.btn} href="/journey">Journey をはじめる</Link></div>
        </div>
      ) : (<>
        <PathView entries={entries} />

        {now.length > 0 && (
          <section className={j.section}>
            <div className={j.sectionTitle}>いま歩いている旅</div>
            <div className={j.cards}>{now.map(e => <JourneyCard key={e.id} e={e} />)}</div>
          </section>
        )}
        {past.length > 0 && (
          <section className={j.section}>
            <div className={j.sectionTitle}>これまでの旅</div>
            <div className={`${j.cards} ${j.cardsTwo}`}>{past.map(e => <JourneyCard key={e.id} e={e} />)}</div>
          </section>
        )}

        <section className={j.section}>
          <div className={j.sectionTitle}>心が動いたことの小箱</div>
          <div className={j.panel}>
            {hearts.length === 0
              ? <span className={j.small}>Compass で「こころが動くこと」を残すと、ここに集まります。</span>
              : <div className={j.chips}>{hearts.map(h => <span key={h} className={j.chip}>{h}</span>)}</div>}
            {again.map(a => (
              <div key={a.text} className={j.discover}>
                「{a.text}」は、{a.journeys.slice(0, -1).map(x => ym(x.startedAt)).join('・')}にはじめた旅でも大切にしていました。
              </div>
            ))}
            <span className={j.note}>あなたが Compass で確かめた言葉だけが入ります。</span>
          </div>
        </section>
      </>)}

      <p className={j.note}>
        {state === 'loaded' && 'クラウドに同期した旅も、ここに並んでいます。'}
        {state === 'signed_out' && 'この端末の旅を表示しています。ログインすると、別の端末で歩いた旅もここに並びます。'}
        {state === 'failed' && 'クラウドの旅を読み込めませんでした。この端末にある旅を表示しています。'}
      </p>
    </>
  );
}

function PathView({ entries }: { entries: JourneyEntry[] }) {
  const list = [...entries].sort((a, b) => a.summary.startedAt.localeCompare(b.summary.startedAt)).slice(-8);
  const W = 320, H = 92, n = list.length;
  const xs = list.map((_, i) => (n === 1 ? W / 2 : 28 + (i * (W - 56)) / (n - 1)));
  const ys = list.map((_, i) => 40 + (i % 2 === 0 ? -8 : 8));
  const d = `M 6 44 C 60 20, 100 68, 160 44 S 260 20, 314 44`;
  return (
    <div className={j.path} aria-label="道のりの小径(古い旅から順)">
      <svg className={j.pathSvg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
        <path d={d} fill="none" stroke="rgba(127,150,127,.45)" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" />
        {list.map((e, i) => (
          <a key={e.id} href={`#j-${e.id}`} className={j.pathStone} aria-label={`${ymd(e.summary.startedAt)} の旅`}>
            <g transform={`translate(${xs[i] - 14}, ${ys[i] - 14})`}><Moon reached={e.summary.reached} size={28} done={e.summary.status === 'completed'} /></g>
            <text x={xs[i]} y={ys[i] + 30} textAnchor="middle" className={j.pathLabel}>{e.summary.startedAt.slice(5, 7).replace(/^0/, '')}月</text>
          </a>
        ))}
      </svg>
    </div>
  );
}

function Title({ s }: { s: JourneySummary }) {
  if (!s.title) return <div className={j.jtitle} style={{ color: 'var(--mute)' }}>(まだ言葉はありません)</div>;
  return <div className={`${j.jtitle} ${j.jtitleQuote}`}>{s.title.length > 70 ? `${s.title.slice(0, 70)}…` : s.title}</div>;
}

function JourneyCard({ e }: { e: JourneyEntry }) {
  const s = e.summary;
  return (
    <Link id={`j-${e.id}`} href={`/journey/my?id=${encodeURIComponent(e.id)}`} className={`${j.jcard} ${CARD_CLASS[s.status]} ${j.rise}`} data-testid="journey-card">
      <Image className={j.flower} src={flowerOf(e.id)} alt="" width={86} height={86} />
      <div className={j.jhead}>
        <Moon reached={s.reached} size={34} done={s.status === 'completed'} />
        <span className={`${j.status} ${ST_CLASS[s.status]}`}>{e.where === 'current' && (s.status === 'active' || s.status === 'paused') ? 'いまの旅' : JOURNEY_STATUS_LABELS[s.status]}</span>
      </div>
      <Title s={s} />
      <div className={j.meta}>
        {s.theme && <span>{s.theme}</span>}
        <span>{ymd(s.startedAt)} から</span>
        {!e.local && <span>☁ クラウド</span>}
      </div>
      {s.status !== 'completed' && s.status !== 'ended' && <div className={j.where}>いまは {STAGE_NAME[s.stage]} のあたり</div>}
      {s.hearts.length > 0 && <div className={j.chips}>{s.hearts.slice(0, 3).map(h => <span key={h} className={j.chip}>{h}</span>)}</div>}
    </Link>
  );
}

// ── 1つの旅を振り返る ──

function Detail({ id, entry, loading, refresh }: { id: string; entry: JourneyEntry | null; loading: boolean; refresh: () => Promise<void> }) {
  const router = useRouter();
  const [d, setD] = useState<Draft | null>(null);
  const [where, setWhere] = useState<'current' | 'archive' | 'cache' | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
  const [confirmDone, setConfirmDone] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const inCloud = !!entry?.inCloud;
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      const found = findLocal(id);
      // 端末にだけある旅はそのまま。クラウドにもあれば取り寄せて、新しい方を取り込む(どちらの版も消さない)
      if (found && !inCloud) { if (alive) { setD(found.draft); setWhere(found.where); setState('ok'); } return; }
      const snap = await loadCloudSnapshot(id);
      if (!alive) return;
      if (snap && found) { const r = applyCloudVersion(found, snap); setD(r.draft); setWhere(r.where); setState('ok'); return; }
      if (snap) { localStore.putCache(snap); setD(snap); setWhere('cache'); setState('ok'); return; }
      if (found) { setD(found.draft); setWhere(found.where); setState('ok'); return; }
      setState('missing');
    }, 0);
    return () => { alive = false; clearTimeout(t); };
  }, [id, inCloud]);

  if (state === 'loading' || (loading && !d)) return <p className={j.lead}>ひらいています…</p>;
  if (!d) {
    return (
      <>
        <Link className={j.back} href="/journey/my">← My Journey</Link>
        <div className={j.panel}>
          {entry ? <><Title s={entry.summary} /><span className={j.small}>{ymd(entry.summary.startedAt)} から ・ {JOURNEY_STATUS_LABELS[entry.summary.status]}</span></> : null}
          <span className={j.small}>{entry ? 'この旅の全体は、まだこの端末にありません。通信できるときに開くと、くわしく見返せます。' : 'この旅は見つかりませんでした。'}</span>
        </div>
      </>
    );
  }

  const status = journeyStatus(d);
  // 詳細ではその場の全体から計算する(一覧の要約より新しいことがある)
  const sum = journeySummary(d);
  const { then, now } = thenAndNow(d);
  const hearts = confirmedHearts(d);
  const p = d.plan;
  const insights = confirmedInsights(d);

  const resume = () => {
    if (where === 'current') { router.push('/journey'); return; }
    if (!resumeJourney(d)) { setMsg('この端末に保存できませんでした。容量を確認してください。'); return; }
    router.push('/journey');
  };
  const complete = async () => {
    let ended: Draft | null = null;
    if (where === 'current') {
      const r = endJourney(d, localStore.archive(), 'completed');
      if (!localStore.saveArchive(r.archive) || !localStore.saveCurrent(r.current)) { setMsg('この端末に保存できませんでした。'); return; }
      ended = r.ended;
    } else if (where === 'archive') {
      const r = completeArchived(localStore.archive(), d.id);
      if (!r.ended || !localStore.saveArchive(r.archive)) { setMsg('この端末に保存できませんでした。'); return; }
      ended = r.ended;
    } else {
      // クラウドから取り寄せた旅: この端末の保管庫に入れて完了にする(消さない)
      const at = new Date().toISOString();
      ended = { ...d, endedAt: d.endedAt ?? at, endReason: 'completed', pausedAt: null, updatedAt: at };
      if (!localStore.saveArchive([ended, ...localStore.archive().filter(a => a.id !== d.id)])) { setMsg('この端末に保存できませんでした。'); return; }
    }
    setD(ended); setWhere(where === 'current' ? 'archive' : where === 'cache' ? 'archive' : where); setConfirmDone(false);
    setMsg('完了として残しました。いつでもここから見返せます。');
    const r = await syncDraft(ended);
    if (r.ok) localStore.markSynced(ended.id, ended.updatedAt);
    void refresh();
  };

  return (
    <>
      <Link className={j.back} href="/journey/my">← My Journey</Link>
      <header className={j.section}>
        <div className={j.jhead}>
          <Moon reached={sum.reached} size={44} done={status === 'completed'} />
          <span className={`${j.status} ${ST_CLASS[status]}`}>{where === 'current' ? 'いまの旅' : JOURNEY_STATUS_LABELS[status]}</span>
        </div>
        <Title s={sum} />
        <div className={j.meta}>
          {d.theme && <span>{d.theme}</span>}
          <span>{ymd(d.createdAt)} から</span>
          {d.endedAt && <span>{ymd(d.endedAt)} {status === 'completed' ? '完了' : 'に終えた'}</span>}
          {where === 'cache' && <span>☁ クラウドから</span>}
        </div>
      </header>
      {msg && <div className={j.discover} role="status">{msg}</div>}
      {d.conflictOf && <div className={j.offline}>別の端末と同時に変わったため、この端末の版として残したものです(クラウドには送りません)。</div>}

      {then && (
        <div className={j.then} aria-label="あのときの言葉といまの言葉">
          <div className={j.thenDate}>{ymd(then.at)} ・ {then.from}</div>
          <div className={j.thenText}>「{then.text}」</div>
          {now ? (<>
            <div className={j.arrow}>↓</div>
            <div className={j.thenDate}>{ymd(now.at)} ・ {now.from}</div>
            <div className={j.thenText}>「{now.text}」</div>
          </>) : <div className={j.note}>振り返りを書くと、そのときの言葉がここに並びます。</div>}
        </div>
      )}

      <section className={j.panel}>
        <strong>Compass ・ こころが動くこと</strong>
        {hearts.length === 0
          ? <span className={j.small}>まだありません。</span>
          : <div className={j.chips}>{hearts.map(h => <span key={h.id} className={j.chip}>{h.text}</span>)}</div>}
      </section>

      <section className={j.panel}>
        <strong>Action Plan</strong>
        {!p.generated ? <span className={j.small}>行動計画はまだありません。</span> : (<>
          {p.goal && <div className={j.small}>目標: {p.goal}</div>}
          {p.deadline && <div className={j.small}>期限: {ymd(p.deadline)}{p.status !== 'confirmed' && '(未確定)'}</div>}
          {p.milestones.map(m => {
            const ts = p.tasks.filter(t => t.milestoneId === m.id);
            return (
              <div key={m.id} className={j.small}>
                {m.title}{' '}
                <span className={j.dots} aria-label={`${ts.filter(t => t.state === 'done').length}件完了 / ${ts.length}件`}>
                  {ts.map(t => <span key={t.id} className={`${j.dot} ${t.state === 'done' ? j.dotOn : ''}`} />)}
                </span>
              </div>
            );
          })}
          {d.compass.nextReflectionOn && <div className={j.note}>次の振り返り日: {ymd(d.compass.nextReflectionOn)}</div>}
        </>)}
      </section>

      <section className={j.panel}>
        <strong>Reflection</strong>
        {d.reflections.length === 0 ? <span className={j.small}>振り返りはまだありません。</span> : (
          <div className={j.timeline}>
            {d.reflections.map(r => (
              <div key={r.id} className={j.tl}>
                <span className={j.tlDot} />
                <div className={j.tlBody}>
                  <div className={j.note}>{ymd(r.at)} ・ {EXEC_LABELS[r.execution]} ・ {p.tasks.find(t => t.id === r.taskId)?.title ?? ''}</div>
                  {[r.did, r.result, r.feeling, r.discovery].filter(x => x?.trim()).map((x, i) => <div key={i}>{x}</div>)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {insights.length > 0 && (
        <section className={j.panel}>
          <strong>Evolution ・ あなたが認めた変化</strong>
          {insights.map(i => <div key={i.id} className={j.small}>{i.text}</div>)}
        </section>
      )}

      <div className={j.row}>
        {status !== 'completed' && <button className={j.btn} onClick={resume}>{where === 'current' ? '続きをひらく' : '続きから再開'}</button>}
        {status !== 'completed' && !d.conflictOf && (!confirmDone
          ? <button className={`${j.btn} ${j.ghost}`} onClick={() => setConfirmDone(true)}>完了として残す</button>
          : <>
              <span className={j.small}>ひと区切りにして、完了として残します。記録は消えません。</span>
              <button className={j.btn} onClick={complete}>完了として残す(確定)</button>
              <button className={`${j.btn} ${j.ghost}`} onClick={() => setConfirmDone(false)}>やめる</button>
            </>)}
      </div>
      {status !== 'completed' && where !== 'current' && <p className={j.note}>再開すると、いまの旅はそのまま「これまでの旅」に残ります。</p>}
    </>
  );
}

