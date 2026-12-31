// The tree of the approved sample (Buddy repo, famcircle-v2-page1.html, symbol "tree"), once for the
// page (TreeLogo) and for the icon files (scripts/make-icons.ts). Drawn on a field of 100 x 100.
export type TreeShape =
  | { kind: 'path'; d: string; fill?: string; stroke?: string; strokeWidth?: number }
  | { kind: 'circle'; cx: number; cy: number; r: number; fill: string };

const leaf = (fill: string) => ([cx, cy, r]: [number, number, number]): TreeShape => ({ kind: 'circle', cx, cy, r, fill });

export const TREE_SHAPES: readonly TreeShape[] = [
  { kind: 'path', d: 'M47 92c2-14 1-24-1-33l-15-13 3-4 14 9 1-19h4l1 21 14-13 4 4-17 17c-1 9 0 19 3 31z', fill: '#c9a06a' },
  ...([[50, 20, 14], [27, 38, 13], [74, 37, 13]] as [number, number, number][]).map(leaf('#a9c08d')),
  ...([[35, 22, 9], [66, 20, 9], [16, 53, 8], [85, 52, 8]] as [number, number, number][]).map(leaf('#dfe9cf')),
  { kind: 'circle', cx: 50, cy: 38, r: 7, fill: '#f0b95a' },
  { kind: 'path', d: 'M26 93q24-7 48 0', stroke: '#a9c08d', strokeWidth: 3 },
];
