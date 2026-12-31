// Draws the icon files in mobile/assets from the one tree in src/tree.ts. Run by hand after a change
// of the tree:  npx tsx mobile/scripts/make-icons.ts   (from the repo root, whose sharp it uses)
import path from 'node:path';
import sharp from 'sharp';
import { colors } from '../src/theme';
import { TREE_SHAPES } from '../src/tree';

const shapes = TREE_SHAPES.map((shape) => (shape.kind === 'circle'
  ? `<circle cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" fill="${shape.fill}"/>`
  : `<path d="${shape.d}" fill="${shape.fill ?? 'none'}"${shape.stroke ? ` stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}" stroke-linecap="round"` : ''}/>`)).join('');

/** The tree in the middle of a square; `part` is its share of the side. */
async function draw(name: string, part: number, background?: string) {
  const side = 1024, tree = side * part, edge = (side - tree) / 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}">`
    + (background ? `<rect width="${side}" height="${side}" fill="${background}"/>` : '')
    + `<svg x="${edge}" y="${edge}" width="${tree}" height="${tree}" viewBox="0 0 100 100">${shapes}</svg></svg>`;
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(path.join(__dirname, '..', 'assets', name));
}

async function main() {
  await draw('icon.png', 0.74, colors.sage700);
  // Android cuts the adaptive icon to a shape of its own: only the inner 66 of 108 dp are safe.
  await draw('adaptive-icon.png', 0.54);
  await draw('splash.png', 0.9);
}
main().catch((error) => { console.error(error); process.exit(1); });
