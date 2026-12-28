import type { Language } from '../engine/types';

export const BLAST_COLORS = {
  origin: '#fff7ed',
  upstream: '#67e8f9',
  hop1: '#ff5d8f',
  hop2: '#ffa066',
  hop3Plus: '#ffe074',
  cycle: '#ff4d7d',
  god: '#ffd166',
};

export const DIR_PALETTE = [
  '#63b3ff', // celestial blue
  '#b692ff', // nebula violet
  '#4be3bd', // aurora mint
  '#ff9f68', // solar peach
  '#f48ec2', // rose plasma
  '#ffd166', // champagne gold
  '#5eead4', // glacier teal
  '#8c9eff', // pulsar indigo
  '#7ee787', // comet emerald
  '#ff7a9e', // supernova coral
  '#6ce5ff', // starlight cyan
  '#d5a0ff', // orchid nebula
];

export const LANGUAGE_COLORS: Record<Language, string> = {
  ts: '#63b3ff',
  tsx: '#6ce5ff',
  js: '#ffd166',
  jsx: '#ffe699',
  py: '#4be3bd',
  go: '#5eead4',
  rs: '#ff9f68',
  kt: '#c084fc',
  java: '#fb923c',
  swift: '#fb7185',
  other: '#94a3c8',
};

export const LANGUAGE_LABELS: Record<Language, string> = {
  ts: 'TypeScript',
  tsx: 'TSX',
  js: 'JavaScript',
  jsx: 'JSX',
  py: 'Python',
  go: 'Go',
  rs: 'Rust',
  kt: 'Kotlin',
  java: 'Java',
  swift: 'Swift',
  other: 'Other',
};

export interface RGB {
  r: number;
  g: number;
  b: number;
}

const rgbCache = new Map<string, RGB>();

export function hexToRgb(hex: string): RGB {
  const cached = rgbCache.get(hex);
  if (cached) return cached;

  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  const rgb: RGB = {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
  rgbCache.set(hex, rgb);
  return rgb;
}

export function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function getTopDirColor(topDir: string, orderedTopDirs: string[]): string {
  const idx = orderedTopDirs.indexOf(topDir);
  if (idx >= 0) return DIR_PALETTE[idx % DIR_PALETTE.length];
  let hash = 0;
  for (let i = 0; i < topDir.length; i++) {
    hash = (hash * 31 + topDir.charCodeAt(i)) >>> 0;
  }
  return DIR_PALETTE[hash % DIR_PALETTE.length];
}

export function getDownstreamColor(depth: number): string {
  if (depth <= 1) return BLAST_COLORS.hop1;
  if (depth === 2) return BLAST_COLORS.hop2;
  return BLAST_COLORS.hop3Plus;
}
