// The app's own screens in a browser, at phone width (famcircle#223):
//   npm --prefix mobile run preview                 http://127.0.0.1:3110
//   npm --prefix mobile run preview -- --port 3111  when 3110 is taken
// It listens on 127.0.0.1 only and runs until Ctrl+C. Login works only on the phone.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createPreviewServer, PREVIEW_HOST } from './previewServer';

const DEFAULT_PORT = 3110;
const mobileRoot = path.resolve(__dirname, '..');
// Not in dist/: that is the phone export's folder, and the two must not mix.
const webRoot = path.join(mobileRoot, '.expo', 'web-preview');

function portFrom(argv: string[]): number {
  if (argv.length === 0) return DEFAULT_PORT;
  const port = Number(argv[1]);
  if (argv.length === 2 && argv[0] === '--port' && Number.isInteger(port) && port > 1023 && port < 65536) return port;
  throw new Error('usage: npm --prefix mobile run preview [-- --port 1024-65535]');
}

function main() {
  const port = portFrom(process.argv.slice(2));
  // The phone build's own public settings, except that the API is this server.
  const settings = JSON.parse(readFileSync(path.join(mobileRoot, 'eas.json'), 'utf8')).build.preview.env as Record<string, string>;
  const siteOrigin = settings.EXPO_PUBLIC_API_BASE_URL;
  const built = spawnSync('npx', ['--no-install', 'expo', 'export', '--platform', 'web', '--output-dir', webRoot], {
    cwd: mobileRoot, stdio: 'inherit',
    env: { ...process.env, ...settings, EXPO_PUBLIC_API_BASE_URL: `http://${PREVIEW_HOST}:${port}`, EXPO_NO_TELEMETRY: '1' },
  });
  if (built.status !== 0) throw new Error('the web build failed, see above');

  const server = createPreviewServer({ webRoot, siteOrigin });
  server.on('error', (error: NodeJS.ErrnoException) => {
    console.error(error.code === 'EADDRINUSE' ? `[preview] port ${port} is taken: add -- --port 3111` : `[preview] ${error.message}`);
    process.exit(1);
  });
  server.listen(port, PREVIEW_HOST, () => console.log(`[preview] http://${PREVIEW_HOST}:${port}  (Ctrl+C stops it)`));
}

try {
  main();
} catch (error) {
  console.error(`[preview] ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
