const shapes = {
  calendar: 'M5 8h22v19H5z M5 13h22 M10 5v6 M22 5v6 M10 17h3 M19 17h3 M10 22h3 M19 22h3',
  journal: 'M16 8c-3-3-8-3-12-2v19c4-1 9-1 12 2 3-3 8-3 12-2V6c-4-1-9-1-12 2z M16 8v19 M7 8v14 M25 8v14',
  journey: 'M16 4a12 12 0 1 0 0 24 12 12 0 0 0 0-24z M22 10l-4 8-8 4 4-8z M16 2v4 M16 26v4 M2 16h4 M26 16h4',
  story: 'M5 13h22v13H5z M5 13l-2-5 22-5 2 5z M10 7l4 4 M19 5l4 4 M5 17h22 M15 20l4 2-4 2z',
};

export function ChapterIcon({ name, className }: { name: keyof typeof shapes; className?: string }) {
  return (
    <svg className={className} width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d={shapes[name]} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
