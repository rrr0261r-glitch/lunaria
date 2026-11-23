// Hand-drawn touches on the open book of the home scene (decorative only).

export function Quill({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path
        d="M6 60C18 46 30 32 52 6c4 10 2 22-6 30-7 7-16 10-24 11"
        stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"
      />
      <path
        d="M52 6c-14 6-26 18-34 34M44 14l-2 9 7-2M38 21l-1 9 7-2M32 28l-1 8 7-1M27 35l-1 7 6-1"
        stroke="currentColor" strokeWidth=".9" strokeLinecap="round" strokeLinejoin="round" opacity=".75"
      />
    </svg>
  );
}

export function FilmStrip({ className }: { className?: string }) {
  const frames = [0, 1, 2, 3];
  return (
    <svg className={className} viewBox="0 0 120 40" fill="none" aria-hidden="true">
      <rect x="2" y="4" width="116" height="32" rx="2" stroke="currentColor" strokeWidth="1.2" />
      {frames.map(i => (
        <rect key={i} x={9 + i * 27} y="12" width="21" height="16" rx="1" stroke="currentColor" strokeWidth="1" />
      ))}
      {Array.from({ length: 14 }, (_, i) => (
        <g key={i} fill="currentColor" opacity=".8">
          <rect x={5 + i * 8} y="6.5" width="3.4" height="2.6" rx=".6" />
          <rect x={5 + i * 8} y="30.9" width="3.4" height="2.6" rx=".6" />
        </g>
      ))}
    </svg>
  );
}

function Blossom({ x, y, r, rotate = 0 }: { x: number; y: number; r: number; rotate?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate})`}>
      {[0, 72, 144, 216, 288].map(angle => (
        <ellipse key={angle} cx="0" cy={-r * .62} rx={r * .42} ry={r * .62} transform={`rotate(${angle})`} fill="#fffaf0" stroke="#d8c3a2" strokeWidth=".6" />
      ))}
      <circle r={r * .26} fill="#e2b45a" />
    </g>
  );
}

export function Blossoms({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 60" aria-hidden="true">
      <path d="M8 50c20-6 40-8 66-20M60 36c6-8 16-12 26-12" stroke="#9c8a5a" strokeWidth=".8" fill="none" opacity=".7" />
      <Blossom x={22} y={44} r={9} rotate={12} />
      <Blossom x={64} y={30} r={12} rotate={-8} />
      <Blossom x={100} y={20} r={8} rotate={30} />
      <circle cx="84" cy="44" r="2.2" fill="#fffaf0" stroke="#d8c3a2" strokeWidth=".5" />
      <circle cx="44" cy="52" r="1.6" fill="#fffaf0" stroke="#d8c3a2" strokeWidth=".5" />
    </svg>
  );
}

export function Sprig({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M10 44C18 32 26 20 38 6" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M17 33c-6-1-9-5-9-10 6 1 9 5 9 10zM22 25c-5-2-7-7-6-11 5 2 7 6 6 11zM28 17c-4-3-5-7-3-11 4 3 5 7 3 11z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
      <path d="M20 36c6 0 10-3 12-8-6 0-10 3-12 8zM26 28c5-1 9-4 10-9-5 1-9 4-10 9z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
    </svg>
  );
}

export function LongArrow({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 30 12" fill="none" aria-hidden="true">
      <path d="M1 6h27M22 1.5 28.5 6 22 10.5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
