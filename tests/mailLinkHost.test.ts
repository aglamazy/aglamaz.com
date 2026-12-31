import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const root = path.resolve(__dirname, '..');

// Run the real URL utility with an isolated environment and repository, without
// loading Firebase credentials or contacting a database.
function urlHarness(domain: string | null | undefined, env: Record<string, string> = {}) {
  const calls: unknown[][] = [];
  const exports: Record<string, any> = {};
  const source = fs.readFileSync(path.join(root, 'src/utils/serverUrls.ts'), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports,
    process: { env },
    require(name: string) {
      if (name === '@/entities/Routes') return { AppRoute: {} };
      if (name === './urls') return { routePaths: {} };
      if (name === '@/repositories/SiteRepository') return {
        SiteRepository: class {
          async getDomainBySiteId(...args: unknown[]) {
            calls.push(args);
            return domain;
          }
        },
      };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return { getBaseUrlForSite: exports.getBaseUrlForSite as (id: string) => Promise<string>, calls };
}

function scanApi(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? scanApi(full) : [full];
  });
}

async function main() {
  const stored = urlHarness('family.example.test');
  assert.equal(await stored.getBaseUrlForSite('record-site'), 'https://family.example.test');
  assert.equal(stored.calls.length, 1);
  assert.equal(stored.calls[0][0], 'record-site');
  assert.equal((stored.calls[0][1] as { cached: boolean }).cached, true);

  for (const domain of [undefined, null, '', '   ', 'family.test/path', 'family.test:3000',
    'user@family.test', 'family..test', 'https://family.test', 'localhost:3000']) {
    await assert.rejects(urlHarness(domain).getBaseUrlForSite('record-site'), /domain mapping/i);
  }

  const local = urlHarness(null, { LOCAL_SITE_DOMAIN: 'localhost:3000' });
  assert.equal(await local.getBaseUrlForSite('record-site'), 'http://localhost:3000');
  assert.equal(local.calls.length, 0);
  for (const domain of ['localhost:0', 'localhost:65536', 'localhost:abc', 'user@localhost:3000', 'localhost:3000/path']) {
    await assert.rejects(urlHarness(null, { LOCAL_SITE_DOMAIN: domain }).getBaseUrlForSite('record-site'));
  }
  const deployed = urlHarness('family.example.test', { VERCEL: '1', LOCAL_SITE_DOMAIN: 'localhost:3000' });
  assert.equal(await deployed.getBaseUrlForSite('record-site'), 'https://family.example.test');
  await assert.rejects(urlHarness('localhost:3000', { VERCEL: '1', LOCAL_SITE_DOMAIN: 'localhost:3000' }).getBaseUrlForSite('record-site'));

  const files = scanApi(path.join(root, 'src/app/api'));
  assert.ok(files.length > 50, 'API scan must cover the routes');
  const references = files.filter((file) => fs.readFileSync(file, 'utf8').includes('NEXT_PUBLIC_APP_URL'))
    .map((file) => path.relative(root, file));
  assert.deepEqual(references, ['src/app/api/auth/password/reset/route.ts']);
  console.log('mailLinkHost.test.ts: PASS');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
