// Line icons for the main navigation, drawn to match the home artwork.
export type DockIconName = 'home' | 'journey' | 'actions' | 'topics' | 'account';

const stroke = { stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export function DockIcon({ name, className, fillClassName }: { name: DockIconName; className?: string; fillClassName?: string }) {
  if (name === 'actions') {
    return (
      <svg className={className} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <circle cx="32" cy="32" r="27" {...stroke} strokeWidth="1.3" />
        {[[32, 5], [59, 32], [32, 59], [5, 32]].map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2" fill="currentColor" />)}
        <path d="M32 12 35 29 52 32 35 35 32 52 29 35 12 32 29 29Z" fill="currentColor" fillOpacity=".92" />
        <path d="M32 32 43 21M32 32 43 43M32 32 21 43M32 32 21 21" {...stroke} strokeWidth="1.1" opacity=".8" />
        <path d="M32 26 34 30 38 32 34 34 32 38 30 34 26 32 30 30Z" fill="#b97a34" />
      </svg>
    );
  }

  return (
    <svg className={className} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      {name === 'home' && (
        <>
          <path className={fillClassName} d="M4.5 15.5 16 5l11.5 10.5M7 13.5V27h6v-4.5a3 3 0 0 1 6 0V27h6V13.5" {...stroke} />
          <path d="M16 10.5 17 13.6l3 1-3 1L16 18.6 15 15.6l-3-1 3-1Z" fill="currentColor" />
        </>
      )}
      {name === 'journey' && (
        <>
          <circle cx="16" cy="16" r="11.5" {...stroke} />
          <circle cx="16" cy="16" r="8.8" {...stroke} strokeWidth=".8" opacity=".6" />
          <path d="M20.6 11.4 17.4 17.4 11.4 20.6 14.6 14.6Z" {...stroke} strokeWidth="1.1" />
          <path d="M20.6 11.4 14.6 14.6 17.4 17.4Z" fill="currentColor" />
        </>
      )}
      {name === 'topics' && (
        <>
          <circle cx="11" cy="10.5" r="4.3" {...stroke} />
          <circle cx="21" cy="10.5" r="4.3" {...stroke} />
          <path d="M3.5 26.5v-1.5a7.5 7.5 0 0 1 15 0v1.5M13.5 26.5v-1.5a7.5 7.5 0 0 1 15 0v1.5" {...stroke} />
        </>
      )}
      {name === 'account' && (
        <>
          <circle cx="16" cy="10.5" r="5.2" {...stroke} />
          <path d="M6 26.5a10 8 0 0 1 20 0Z" {...stroke} />
        </>
      )}
    </svg>
  );
}
