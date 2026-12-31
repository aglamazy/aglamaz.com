// The server of the browser preview: the exported web app in a frame of phone width, and one
// API path passed on to the live site. Everything else under /api is refused.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const PREVIEW_HOST = '127.0.0.1';
const PROXIED_PATH = '/api/site';
const WIDTHS = [360, 412] as const;
const HEIGHT = 800;
/** The site's languages; the first is the app's own. */
const LOCALES = ['he', 'en', 'tr', 'ar'] as const;
const RTL = ['he', 'ar'];
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.map': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
};
/** The page can reach nothing but this server, so the preview can not call the site around the proxy. */
const POLICY = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'";

export interface PreviewServerOptions {
  /** The folder `expo export --platform web` wrote. */
  webRoot: string;
  /** The site the one proxied path is read from. */
  siteOrigin: string;
  fetchImpl?: typeof fetch;
}

type Locale = typeof LOCALES[number];
const localeOf = (url: URL): Locale => LOCALES.find((l) => l === url.searchParams.get('locale')) ?? LOCALES[0];

function framePage(width: number, locale: Locale): string {
  const link = (w: number, l: Locale, text: string) =>
    (w === width && l === locale ? `<strong>${text}</strong>` : `<a href="/?width=${w}&amp;locale=${l}">${text}</a>`);
  const choices = `${WIDTHS.map((w) => link(w, locale, `${w} px`)).join(' ')} | ${LOCALES.map((l) => link(width, l, l)).join(' ')}`;
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>FamCircle app preview</title><link rel="icon" href="data:,">
<style>body{margin:0;padding:16px;background:#e5e7eb;font-family:sans-serif;text-align:center}iframe{display:block;margin:12px auto;border:1px solid #6b7280;background:#fff}</style></head>
<body><div>FamCircle app preview, login works only on the phone. ${choices}</div>
<iframe title="app" src="/login?locale=${locale}" width="${width}" height="${HEIGHT}"></iframe></body>
</html>`;
}

export function createPreviewServer({ webRoot, siteOrigin, fetchImpl = fetch }: PreviewServerOptions): Server {
  const root = path.resolve(webRoot);

  const answer = (res: ServerResponse, status: number, type: string, body: string | Buffer) => {
    res.writeHead(status, {
      'content-type': type, 'cache-control': 'no-store', 'content-security-policy': POLICY, 'x-content-type-options': 'nosniff',
    });
    res.end(body);
  };

  async function proxy(res: ServerResponse, url: URL) {
    const target = new URL(PROXIED_PATH, siteOrigin);
    const locale = url.searchParams.get('locale');
    if (locale) target.searchParams.set('locale', locale);
    // A bare request: nothing of the browser's goes along, no cookie and no header.
    const upstream = await fetchImpl(target, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
    answer(res, upstream.status, upstream.headers.get('content-type') ?? 'application/json', Buffer.from(await upstream.arrayBuffer()));
  }

  async function serveApp(res: ServerResponse, pathname: string, locale: Locale) {
    const file = path.resolve(root, `.${pathname}`);
    if (file !== root && !file.startsWith(root + path.sep)) return answer(res, 403, TYPES['.json'], '{"error":"Refused"}');
    const type = TYPES[path.extname(file)];
    if (type && path.extname(file) !== '.html') {
      try {
        return answer(res, 200, type, await readFile(file));
      } catch {
        return answer(res, 404, TYPES['.json'], '{"error":"Not found"}');
      }
    }
    // Every screen of the app is the one exported page; the app reads the path itself.
    // The phone lays Hebrew and Arabic out right to left through I18nManager, which does nothing on the web.
    const direction = RTL.includes(locale) ? 'rtl' : 'ltr';
    const page = (await readFile(path.join(root, 'index.html'), 'utf8')).replace(/<html[^>]*>/, `<html lang="${locale}" dir="${direction}">`)
      .replace('</head>', '<link rel="icon" href="data:,"></head>');
    return answer(res, 200, TYPES['.html'], page);
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', `http://${PREVIEW_HOST}`);
    const pathname = decodeURIComponent(url.pathname);
    // Only a page opened from this address: another site's name must not lead here.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return answer(res, 403, TYPES['.json'], '{"error":"Refused"}');
    if (req.method !== 'GET') return answer(res, 405, TYPES['.json'], '{"error":"Only GET"}');
    if (pathname === PROXIED_PATH) return proxy(res, url);
    if (pathname === '/api' || pathname.startsWith('/api/')) return answer(res, 403, TYPES['.json'], '{"error":"Not in the preview"}');
    if (pathname === '/') {
      const width = WIDTHS.find((w) => String(w) === url.searchParams.get('width')) ?? WIDTHS[0];
      return answer(res, 200, TYPES['.html'], framePage(width, localeOf(url)));
    }
    return serveApp(res, pathname, localeOf(url));
  }

  return createServer((req, res) => {
    handle(req, res).catch((error) => {
      console.error(`[preview] ${error instanceof Error ? error.message : 'unknown error'}`);
      if (!res.headersSent) answer(res, 502, TYPES['.json'], '{"error":"Preview failed"}');
    });
  });
}
