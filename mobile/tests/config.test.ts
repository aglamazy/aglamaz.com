import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig } from '../src/config';

const root = join(__dirname, '..');
assert.throws(() => readConfig({}), /EXPO_PUBLIC_API_BASE_URL.*EXPO_PUBLIC_FIREBASE_APP_ID/);
assert.throws(() => readConfig({ EXPO_PUBLIC_API_BASE_URL: 'https://aglamaz.com' }), /EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID/);

// eas.json carries every public value the app needs, so the build env is complete.
const eas = JSON.parse(readFileSync(join(root, 'eas.json'), 'utf8'));
const cfg = readConfig(eas.build.preview.env);
assert.equal(cfg.apiBaseUrl, 'https://aglamaz.com');
assert.equal(cfg.siteUrl, 'https://aglamaz.com');
assert.match(cfg.googleWebClientId, /\.apps\.googleusercontent\.com$/);

// Contracts: package name, no expo-updates.
const app = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'));
assert.equal(app.expo.android.package, 'com.aglamaz.famcircle');
// Icon, adaptive icon and splash screen: the tree on the site's green.
const splash = app.expo.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen')[1];
for (const image of [app.expo.icon, app.expo.android.adaptiveIcon.foregroundImage, splash.image]) {
  assert.equal(readFileSync(join(root, image)).subarray(1, 4).toString(), 'PNG', image);
}
assert.deepEqual([app.expo.android.adaptiveIcon.backgroundColor, splash.backgroundColor], ['#454F3B', '#454F3B']);
assert.ok(!readFileSync(join(root, 'package.json'), 'utf8').includes('expo-updates'));
console.log('config: fails on missing values, eas.json env complete, android.package, no expo-updates passed');
