import { Cormorant_Garamond, Great_Vibes, Noto_Serif_JP } from 'next/font/google';

// Self-hosted at build time, so every device gets the same book-like type.
export const serifJp = Noto_Serif_JP({
  weight: ['400', '500', '600'],
  display: 'swap',
  preload: false,
  variable: '--font-serif-jp',
});

export const garamond = Cormorant_Garamond({
  weight: ['500', '600'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-garamond',
});

export const script = Great_Vibes({
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-script',
});

export const fontVariables = `${serifJp.variable} ${garamond.variable} ${script.variable}`;
