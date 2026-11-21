// 進み具合を「満ちていく月」で見せる(数字や%は出さない)。8つの画面のうち、記録がある画面の数で満ちる。
import { STAGES, type Stage } from '@/lib/mvp/journey';

const NAME = Object.fromEntries(STAGES) as Record<Stage, string>;

export function moonPath(f: number, cx: number, cy: number, r: number): string {
  const x = Math.min(1, Math.max(0, f));
  if (x <= 0) return '';
  const rx = r * Math.abs(1 - 2 * x);
  const sweep = x < 0.5 ? 0 : 1;
  return `M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} A ${rx} ${r} 0 0 ${sweep} ${cx} ${cy - r} Z`;
}

export function Moon({ reached, size = 40, done = false }: { reached: Stage[]; size?: number; done?: boolean }) {
  const c = size / 2, r = c - 2;
  const f = done ? 1 : reached.length / STAGES.length;
  const label = reached.length ? `記録がある画面: ${reached.map(k => NAME[k]).join('・')}` : 'まだ記録はありません';
  return (
    <svg className="moon" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <circle cx={c} cy={c} r={r} fill="#e6e9e1" stroke="rgba(93,114,96,.35)" strokeWidth="1" />
      {f > 0 && <path d={moonPath(f, c, c, r)} fill={done ? '#e9cf8f' : '#f1dcae'} />}
      <circle cx={c} cy={c} r={r} fill="none" stroke="rgba(93,114,96,.25)" strokeWidth="1" />
    </svg>
  );
}
