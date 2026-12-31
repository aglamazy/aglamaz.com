#!/usr/bin/env tsx
/**
 * Writes every mail of the app, in every language, as one HTML and one text file
 * (famcircle#229, Do 4):   npm run mail:previews
 * Another folder:          npm run mail:previews -- --out /some/folder
 *
 * Invented data only. It needs no mail key and no database, and it sends nothing.
 * One thing differs from the mail that would go out: the logo and the invented pictures point
 * to files beside the HTML, because their addresses do not exist.
 */
import { chmodSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { checkMail } from 'agents-mail';
import { renderFamCircleMail, toAgentsMailInput } from '../src/services/AgentsMailRenderer';
import { everyMail, PREVIEW_LOCALES, PREVIEW_ORIGIN, PREVIEW_PICTURES } from './lib/mailPreviews';

const FOLDER = '/mnt/work/ag-general/mail-previews/famcircle';
const KEEP_DAYS = 30;

function outFolder(argv: string[]): string {
  if (argv.length === 0) return FOLDER;
  if (argv.length === 2 && argv[0] === '--out' && path.isAbsolute(argv[1])) return argv[1];
  throw new Error('usage: mail-previews.ts [--out /absolute/folder]');
}

async function main() {
  const folder = outFolder(process.argv.slice(2));
  const write = (name: string, content: string | Buffer) => {
    writeFileSync(path.join(folder, name), content);
    chmodSync(path.join(folder, name), 0o644); // readable for the person who looks at them
  };
  for (const dir of [folder, path.join(folder, 'pictures')]) {
    mkdirSync(dir, { recursive: true });
    chmodSync(dir, 0o755);
  }
  const logo = path.join(folder, 'pictures', 'logo.png');
  copyFileSync(path.join(__dirname, '../public/mail/famcircle-tree.png'), logo);
  chmodSync(logo, 0o644);
  for (const [n, [width, height, background]] of PREVIEW_PICTURES.entries()) {
    write(`pictures/${n + 1}.png`, await sharp({ create: { width, height, channels: 3, background } }).png().toBuffer());
  }

  let mails = 0;
  const findings: string[] = [];
  for (const locale of PREVIEW_LOCALES) {
    for (const { name, input } of everyMail(locale)) {
      findings.push(...checkMail(toAgentsMailInput(input)).map((f) => `${name}.${locale}: ${f.field}: ${f.finding}`));
      const { subject, html, text } = renderFamCircleMail(input);
      write(`${name}.${locale}.html`, html
        .replaceAll(`src="${PREVIEW_ORIGIN}/pictures/`, 'src="pictures/')
        .replace(/src="https:\/\/[^"]*\/mail\/famcircle-tree\.png"/, 'src="pictures/logo.png"'));
      write(`${name}.${locale}.txt`, `${subject}\n\n${text}`);
      mails += 1;
    }
  }
  const expires = new Date(Date.now() + KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  write('OWNER', `owner: FamCircle lane (ag-general)\nrow: famcircle#229, mail previews on invented data\nexpires: ${expires}\n`);

  console.log(`[mail-previews] ${mails} mails (${mails / PREVIEW_LOCALES.length} kinds, ${PREVIEW_LOCALES.length} languages), ${mails * 2} files in ${folder}`);
  if (findings.length) throw new Error(`checkMail found:\n${findings.join('\n')}`);
  console.log('[mail-previews] checkMail: no finding');
}

main().catch((error) => {
  console.error('[mail-previews] failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
