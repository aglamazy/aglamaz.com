// famcircle#209 (mobile POC S2) client-side page check: after the shared-core extraction,
// /app still renders the home with its data, and no apiFetch/shared-client error reaches the
// console. Runs against localhost (playwright.config.ts webServer) as the test member from
// .env.local (DEV_TEST_USER / DEV_TEST_PASSWORD / FIREBASE_API_KEY); values are never printed.
import { test, expect, type Page } from '@playwright/test';
import dotenv from 'dotenv';

const env = dotenv.config({ path: '.env.local', quiet: true }).parsed ?? {};

// Selectors this check relies on.
const SITE_NAME = 'header > div.text-xl.font-semibold:visible'; // Header.tsx: site title
const ANNIVERSARIES_BLOCK = 'div.h-full:has(svg.lucide-calendar)'; // DashboardHome: "upcoming events" card
// Mobile and desktop shells are both in the DOM (CSS picks one), so only visible matches count.
const ANNIVERSARY_ITEM = `${ANNIVERSARIES_BLOCK} ul > li:visible`;
const PICTURE_TILE = 'div.h-full:has(svg.lucide-images) img:visible'; // DashboardHome: "photo highlights" card

// Errors the shared client and apiFetch throw or log: "[api] ...", "[apiFetch] ...",
// "Unauthorized (api)", "HTTP <status> ...".
const API_ERROR = /\[api\]|\[apiFetch\]|apiFetch|Unauthorized \(api\)|^HTTP \d{3}\b|Error: HTTP \d{3}/;

test.use({ channel: 'chrome' });

async function logInAsTestMember(page: Page) {
  for (const key of ['DEV_TEST_USER', 'DEV_TEST_PASSWORD', 'FIREBASE_API_KEY']) {
    if (!env[key]) throw new Error(`${key} is not set in .env.local`);
  }
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${env.FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: env.DEV_TEST_USER, password: env.DEV_TEST_PASSWORD, returnSecureToken: true }),
    },
  );
  const { idToken } = (await res.json()) as { idToken?: string };
  if (!idToken) throw new Error(`Firebase sign-in failed: HTTP ${res.status}`);
  // The page posts the ID token to the real login route, so the session cookies land in the browser.
  const status = await page.evaluate(async (token) => {
    const r = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    });
    return r.status;
  }, idToken);
  expect(status, 'POST /api/auth/login').toBe(200);
}

test('/app renders the home with its data and no api error in the console', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/en', { timeout: 120_000 });
  await logInAsTestMember(page);

  const apiErrors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' && API_ERROR.test(m.text())) apiErrors.push(m.text()); });
  page.on('pageerror', (e) => { if (API_ERROR.test(`${e.message}`)) apiErrors.push(`pageerror: ${e.message}`); });

  await page.goto('/app', { timeout: 120_000, waitUntil: 'load' });

  await expect(page.locator(SITE_NAME).first()).not.toBeEmpty({ timeout: 60_000 });
  await expect(page.locator(ANNIVERSARY_ITEM).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(PICTURE_TILE).first()).toBeVisible({ timeout: 60_000 });

  const siteName = (await page.locator(SITE_NAME).first().textContent())?.trim();
  const anniversaries = await page.locator(ANNIVERSARY_ITEM).count();
  const tiles = await page.locator(PICTURE_TILE).count();
  console.log(`[s2-home] site name length=${siteName?.length} anniversaries=${anniversaries} picture tiles=${tiles}`);

  await page.waitForTimeout(3_000); // late data calls
  expect(apiErrors, 'api errors in the console').toEqual([]);
  console.log('[s2-home] api errors in console: 0');
});
