# Spine: FamCircle mobile POC (Android APK, login + family home)

Manager: General. Developer: FamCircle (queue FamCircle, account ag-general, home ~/develop/Aglamaz/FamCircle).
Platform expert: Mobile. Sources: Agla 180830, 180841, 180852 ("Do it in mobile branch, will be merged when
successful"), 180866, 180887, 180905, 180910, 180915 (MD reviewed by Mobile, Dasi, FamCircle, Librarian if needed, before rows).
Product spec: Mobile 180912, replaced by the amendment 181052 (Google login, per Agla 180963; page version 1797430781-1bc9). Platform input: https://claude.ai/artifact/1PpfvjMdRLUb7f32jy2ZEt.
Reviews folded in: General 180893, Zach 180898/180929, Bob 180926/180956, Beth 180954, Ant 180955, Buddy 180958/180979, Dasi 180972/180993 (PASS), custodian 180980/180990, FamCircle 180981/180994, Ant 180991/181012, Shuki 180996, Bob 181001, custodian 181011, Shuki 181014 (S5 PASS), FamCircle 181013, Dasi 181039 (delta PASS), FamCircle 181040 (S1 d), Buddy 181071/181086 (D1), Mobile 181021/181035 (agree v6 with the S9f fix; Agla 180963 Google login, D2), Mobile 180935, Shuki 180922 (via Mobile 180936),
Dasi 180932 (via Mobile 180941), FamCircle 180951. Code facts: aglamazy/aglamaz.com dev 2252926.

## Decisions open with Agla (Mobile asked him in one message, 180941)

- D1 decided (Buddy 181071, confirmed 181086): S2, the shared-code refactor, stays on branch `mobile` until Agla calls the POC a success; nothing of it ships to aglamaz.com before then. S3 ships through dev after famcircle#207.
- D2 answered (Agla 180963): revocation is an ordinary dev ticket outside the spine, famcircle#207 "Refresh tokens revocable" (approved, Dasi passed). S4 is blocked by famcircle#207; there is no S3r.
- D3 answered (Agla 185838, 2026-12-18): the Expo account uses the address in that message, a plus-address of his own Gmail, so Beth's reader can carry the verification mail with no hand of his. Rows and this document quote the message id, never the address. The S6 chain was filed on 2026-12-23 (table below).
- Login is Google (Agla 180963: "Aglamaz.com uses Google login"). The app signs in with native Google sign-in; email/password is not the POC's path.

## Tail

Agla's Android phone runs an APK built by EAS from branch `mobile`. He logs in with his own aglamaz.com
Google account, and the family home shows aglamaz.com's family. Read on demand as:
1. a login-audit record for his memberId with `client: "mobile"` and provider `google.com`, written after S9's build time (S3 adds the field);
2. Agla's own word in his thread, "I see my family" (the home half of the success criterion; the data path itself was proved in S8b);
3. no-regression check, true before the spine as well: `curl -sI https://aglamaz.com/he` answers 200.
Only the tail uses Agla's login. Every lane tests with the test member (S1).

## Tasks

Each task: owner · needs · delivers · proof (readable on demand). Rows on `mobile` cite Agla 180852.

### S1. FamCircle: pre-measurements (done in the dry run, read-only)
- Measured (180951, 180981):
  - Agla's provider ids are `google.com,password`, and Email/Password is enabled=true;
  - (a) a test member exists: DEV_TEST_USER is a Firebase user with provider `password` and a member record on the aglamaz.com site. It already exists, so the spine creates no member and needs no invite;
  - (b) identitytoolkit with the public web key and no Referer → 200 (no referrer restriction).
- (d) measured (FamCircle 181040): one user holds roles/owner; the service accounts hold Firebase service-agent and firebaseauth.admin roles; no lane identity is bound. The Firebase CLI is unauthenticated and has no apps:android:list; the app's service credential can list Android apps through the Firebase Management REST API (count=0 today). So S9f is the console owner's act: Agla.
- (e) measured yes (FamCircle 181055): the Google provider's web client id (S8's webClientId; public). Read it with the app's service credential (firebaseauth.admin) from the Identity Toolkit admin API `projects/<id>/defaultSupportedIdpConfigs/google.com` (field clientId). It is absent from the repo's web config (FamCircle 181040).
- (c) the JWT siteId (from NEXT_SITE_ID) vs GET /api/site's id cannot be measured read-only (it needs a production login). It moves to S8b.
- Proof: the values above, on the row.

### S2. FamCircle, branch `mobile`: shared core extraction (Agla 180852; Buddy 181071)
- Needs: nothing. D1 is decided: `mobile` (Buddy 181071). Branch `mobile` is created from dev.
- Delivers: `src/shared/{api,stores,routes,i18n,auth,entities}`, imported as `@/shared/*` (→ src/shared/*; no alias change):
  - `createApiClient({ baseUrl, getAccessToken, refresh, getSiteId, onAuthFailure })` with a web adapter;
  - stores with state and actions only, and a web-only `hydrateFromDom()` (`__USER__`, `__MEMBER__`, `__SITE_INFO__`, `__READONLY__`);
  - pure entities: User.ts loses apiFetchSilent; Blessing/Anniversary switch to `import type` from LocalizationService.client;
  - routes, urls and the i18n core move into shared;
  - `mobile` goes into the tsconfig exclude and the eslint ignore lists.
- Proof: the sha. Through batchq: `npm test` green and `npm run build` green. `grep -rlE "from ['\"]next/|\bwindow\.|\bdocument\.|react-dom" src/shared | wc -l` = 0. Client-side page check, run by the FamCircle lane itself, with its output on the row: a Playwright run on localhost at S2's sha, logged in as the test member, shows /app rendering the home with its data: the site name, at least one picture tile and the anniversaries block (selectors named in the test). It also checks that no apiFetch error was logged to the console.

### S3. FamCircle, dev: server change (parallel to S2; ships to aglamaz.com)
- Needs: nothing.
- Delivers:
  - `src/utils/serverAuth.ts:31`: fallback to `Authorization: Bearer <access JWT>` when there is no cookie, read through a `__setMockHeaders` hook. Precedence: the cookie wins when both come.
  - `api/auth/me`: the same fallback.
  - `api/auth/login` with `{idToken, client:"mobile"}` answers `{token, refreshToken}`, and verifyIdToken runs with checkRevoked=true. Without `client` the answer is byte-identical: `{token}` plus cookies.
  - `api/auth/refresh` with body `{refreshToken}` answers `{ok, token, refreshToken}` and sets no cookies. Reasons on failure: `invalid_body_token` (the body token fails signature or parse); `expired_body_token` (the body token has expired); `wrong_type_body_token` (an access JWT sent as a refresh token). The cookie path is unchanged.
  - The login audit records `client` (`"mobile"` or `"web"`).
  - No CORS headers are added.
- Proof: the dev sha. Tests green through batchq:
  - positive: Bearer, per home endpoint (7) and for me;
  - web-unchanged: login and refresh response fields and Set-Cookie are as before;
  - audit: login with client:"mobile" writes `client:"mobile"`; login without it writes `client:"web"`;
  - refresh reasons: each of the three body inputs above gets its exact reason;
  - negative (Shuki 9.2): a refresh JWT sent as Bearer → 401; an expired token → 401; a bad signature → 401; a member of site A → 403 on site B; cookie plus Bearer → the cookie identity is used; no Access-Control-* header on any auth route.
  - Local: `curl -s -X POST localhost:3000/api/auth/refresh -H 'content-type: application/json' -d '{"refreshToken":"x"}'` shows `invalid_body_token`.

### S4. Agla: dev→main merge that carries S3 (not S2, which stays on `mobile`); his act, the normal batch
- Needs: S3 on dev; famcircle#207 (approved, outside the spine; S4 is blocked on it). General hands him the compare link `github.com/aglamazy/aglamaz.com/compare/main...dev`, checked as pushed and mergeable.
- Proof: `curl -s -X POST https://aglamaz.com/api/auth/refresh -H 'content-type: application/json' -d '{"refreshToken":"x"}'` shows reason `invalid_body_token` (`missing_cookie` before).

### S5. Agla: the FamCircle lane allow rules (his act; Shuki reviews first)
- Needs: Shuki's review of the exact lines. Grants go through /permissions, typed by Agla in the lane's own session (ant_executor#3103).
- Delivers: `Bash(npm exec --no -- eas whoami:*)`, `…eas init:*`, `…eas credentials:*` and `…eas build:*`. No `eas update` (Dasi, Shuki).
- Settings file: /home/ag-general/develop/Aglamaz/FamCircle/.claude/settings.local.json (project, not the user file). Shuki PASS 181014.
- Proof: `grep -c "npm exec --no -- eas" /home/ag-general/develop/Aglamaz/FamCircle/.claude/settings.local.json` = 4, and no line with `update`. This is a record, not a control: the file already allows `Bash(python3:*)`. The control that keeps code off the phone without a reinstall is S8's `grep -c expo-updates mobile/package.json` = 0.

### S6. Zach: Expo account and robot token, straight into custody
- Changed 2026-12-23: Zach, not Bob, because making a credential is Zach's act (who-does; Agla 190701; Dasi on draft 4023ddfb). The former S7c, the custody capture, is part of this task: a token is shown once, so it goes into custody as it is made.
- Needs: nothing open. The account's email is D3, answered: read it in message 185838 and never copy it to a row, a log or a commit. Beth 180954: there is no fleet mailbox; Beth reads only Agla's personal Gmail.
- Bob 180956 measured: signup is email-first, with GitHub/Google buttons and no captcha at load. The next step mails a code or link.
- The mail step is Agla's hand (Zach 199473: Beth's safety check refused to pass on a verification link from a mail on 2026-12-23). Zach has everything else ready and the page waiting, then asks Agla live, at a time that suits Agla, for that one single-use code; about one minute.
- How no secret reaches a session transcript (Zach 199473): Zach writes a Playwright script for ub02. It makes the password itself, fills the pages, writes password, 2FA seed, recovery codes and token straight into custody files, and prints only yes or no per step, never page text. Shuki reads it and must pass it before its first run on Expo's pages. It has not been tried there.
- Named risk (Bob 180983): a captcha after submitting, a changed page, or Expo refusing a plus-address can only be seen by submitting. The script then stops and says which step. Zach quotes it on the row and consults General, the spine's manager; a person does that step in a browser, and the script goes on from there. No attempt to get around a captcha.
- Named risk (Bob 181001; Expo's docs don't say): robot users may need an Expo organization. If the console offers no robot on the personal account, S6 creates an organization owned by the same account and makes the robot there with the narrowest role that can create a project and build. A personal access token is not the fallback.
- Delivers: an Expo account with 2FA on, and a robot-user access token with the narrowest role (not a personal token), captured with rotate_secret.py capture-to-file into custody at /home/yaakov/develop/Buddy/secrets/env/expo-token.env (EXPO_TOKEN); never printed, never in argv. The account's password, the 2FA TOTP seed and the recovery codes are custody-only: mode 600, no allowlist entry, never placed on a box (custodian 180990), so the account and the keystore EAS holds for it survive any session.
- Proof: on the row, Shuki's PASS on the script with its sha256; the account name, "2FA on" and the robot user's role; and a custody listing with name, mode 600 and length for each custody file (token, password, seed, codes), never a value. EXPO_TOKEN is proved working by `eas whoami` in S9.

### S7a1. Ant, Octopus dev: the allowlist entry in source (Ant 180955 offered it on a row; Zach has no Octopus clone, 180980)
- Needs: S6 (Ant 180991: the custody file must exist first). Shuki reads the entry text before Ant commits (Ant 180991); that is a message, not a row, because Shuki also approves the exact dev sha for the merge in S7a2 (review rows are not filed: Buddy 191915, quoted on bob#887).
- Delivers: in Agents-Head/Octopus `tools/fleet-secret/allowlist.json`, the entry `general-expo-token`: host ub02, lane general, key_name expo-token, custody_path /home/yaakov/develop/Buddy/secrets/env/expo-token.env, account ag-general, path /mnt/work/ag-general/mobile/expo/.env.expo, key EXPO_TOKEN, form env, rotate {"provider":"console"}. The exact field set follows the file at the time of the commit. Ant measured (180991) that the path passes path_refusal for form env and that every entry needs `host`. Measured 2026-12-23 on ub02: 25 entries installed (from main af09ed3c), none for expo.
- Proof: the Octopus dev sha, the entry's id read from that file at that sha, and tests/test_fleet_secret.py green.

### S7a2. Bob: `oct merge` of Octopus dev into main with S7a1, and the read-back on ub02
- Changed 2026-12-23: this was Agla's merge plus a separate root install by Bob (S7a3). Octopus (project ant_executor) now has an active merge list: Buddy or Shuki approves the exact dev sha, Bob merges as yaakov. ub02's cicd installs the fleet-secret package from Octopus main by itself. Precedent: bob#887 (2026-12-21, main af09ed3c, installed on ub02 in the same minute). buddy_infra#1814 and #1817, the old route, are cancelled.
- Needs: S7a1. The approval at the dev head is a precondition `oct merge` itself enforces, asked by message to Shuki, not an edge.
- Delivers: the dev head is read and holds S7a1's commit; Shuki approves that sha; `oct merge ant_executor`; after the ub02 cicd run, the read-back. It may share a batch with other Octopus commits.
- Proof: the new main sha, with `git merge-base --is-ancestor <S7a1 sha> <main sha>` exit 0; and /etc/fleet-secret/allowlist.json on ub02 has the sha256 of tools/fleet-secret/allowlist.json at that main sha and shows the id `general-expo-token`. If cicd did not install within its normal run: NOTED MISSING with the cicd log line, sent to Octopus; no hand install.

### S7a3. Dropped 2026-12-23: no root install by hand
- ub02's cicd installs the allowlist from Octopus main; the read-back is part of S7a2. There is no row.

### S7b. General: the token and build directory
- Delivers: `/mnt/work/ag-general/mobile/` with sibling subdirectories `expo/` (the token; any keystore download) and `clone/` (the build tree), all owned by ag-general, mode 700, with a README giving owner General, this spine and an expiry at the POC verdict.
- Proof: `stat -c '%U %a' /mnt/work/ag-general/mobile /mnt/work/ag-general/mobile/expo /mnt/work/ag-general/mobile/clone` → `ag-general 700` on each.

### S7c. Dropped 2026-12-23: the custody capture is part of S6
- There is no row.

### S7. Zach: EXPO_TOKEN placed for ag-general
- Needs: S6, S7a2, S7b. The earlier outside wait custodian#381 is completed (2026-12-21); it proved the same route.
- Delivers: `oct keys install general expo-token` as yaakov on ub02, which writes /mnt/work/ag-general/mobile/expo/.env.expo. The seed and the codes are not placed (custody only, S6).
- Proof: the install line (changed|unchanged and the form), and the expo-token line of `oct keys peek general`: key_present true, matches_custody true, mode 600, owner ag-general. No value, no part of one.

### S8. FamCircle, branch `mobile`: the Expo app
- Needs: S2 on `mobile`; S3 on dev, with dev merged into `mobile` so the local server at the contract smoke carries S3; S1 (a) and (b). (c) is measured in S8b, after this task.
- Delivers: `mobile/` with Expo (the current SDK, which must ship React 19 to match the web), expo-router, TypeScript and its own phone UI.
  - Metro: `watchFolders=[<root>/src/shared]`, `resolver.nodeModulesPaths=[mobile/node_modules]`, `disableHierarchicalLookup=true`. The alias works through `experiments.tsconfigPaths` (or babel module-resolver).
  - Every package src/shared imports (zustand, i18next, md5, …) is declared in mobile/package.json at the web's versions.
  - Login (Agla 180963, Google): `@react-native-google-signin/google-signin` with its Expo config plugin (EAS build, not Expo Go), then `GoogleAuthProvider.credential(idToken)`, then `signInWithCredential` on `initializeAuth(inMemoryPersistence)`, then shared/auth `{idToken, client:"mobile"}`, then the token pair in expo-secure-store. webClientId is the Google provider's web client id from S1 (e) (public, in eas.json env).
  - The contract smoke (below) logs in the test member with its password through the Firebase REST API. It proves the server path, not the Google screen.
  - Home: the shared stores and the Bearer API client against https://aglamaz.com; `getSiteId` = GET {base}/api/site.
  - Locale he: `I18nManager.forceRTL(true)` at startup, covered by a unit test. There is no screenshot here: no host has an emulator.
  - app.json `android.package` = `com.aglamaz.famcircle` (a contract; permanent once in a store).
  - No expo-updates. mobile/package-lock.json committed; install with `--ignore-scripts` where the build allows.
  - eas-cli and expo pinned as devDependencies, run only as `npm exec --no -- …`.
- Proof: the sha on `mobile`. Through batchq: `npm --prefix mobile test` green, and `npm exec --no -- expo export --platform android` from a clean clone in /mnt/work/ag-general/mobile/clone with no root node_modules exits 0. `grep -c expo-updates mobile/package.json` = 0. Contract smoke (Dasi): a node script, `mobile/scripts/contract-smoke.ts`, runs the same shared/auth and createApiClient code as the test member against localhost at S3's sha: login with client:"mobile", refresh with the body, then the 7 home calls with Bearer, all 200. Its output goes on the row.

### S8b. FamCircle: contract smoke against aglamaz.com (blocked by S4 and S8)
- Delivers: the same contract-smoke script, run once against https://aglamaz.com as the test member. It also measures S1 (c): the decoded access-JWT siteId equals GET https://aglamaz.com/api/site's id. That login writes one audit record for the test member (`client:"mobile"`), which is expected.
- Proof: the script's output on the row: every call 200, and siteId equal yes/no. If no, the spine stops and the contract is fixed before S10.

### S9. FamCircle, branch `mobile`: EAS project and APK (blocked by S5, S7, S8)
- Delivers:
  - eas.json: profile preview with `android.buildType: "apk"` and `distribution: "internal"`; `cli.requireCommit: true`; plus an `.easignore`.
  - `eas init --non-interactive` writes projectId into app.json (committed on `mobile`).
  - The build runs from a clean clone in /mnt/work/ag-general/mobile/clone (a sibling of expo/, so the token never sits in the tree eas uploads; Shuki 180996), after `set -a; . /mnt/work/ag-general/mobile/expo/.env.expo; set +a`.
  - No `--auto-submit`, no build:cancel/delete. If `eas credentials` downloads the keystore, it stays under /mnt/work/ag-general/mobile/expo (700), never in clone/.
  - The Android keystore is generated and held by EAS, accepted for the POC (a key loss blocks updates). Read 2026-12-23 in the source of the pinned eas-cli 28.5.0 (CreateKeystore): with `--non-interactive` the first build generates the keystore itself, so no interactive step is needed. Not yet seen in a run.
  - Starting point: branch `mobile` at e6c1d46 has eas.json with the env of profile preview only, and no .easignore, buildType, distribution or requireCommit yet.
- Proof:
  - `npm exec --no -- eas whoami` shows the fleet account;
  - `npm exec --no -- eas build:list --platform android --limit 1 --json --non-interactive` shows FINISHED, the artifact URL and an .apk;
  - no `.env*` in what uploads: `npm exec --no -- eas build:inspect --platform android --profile preview --stage archive --output /mnt/work/ag-general/mobile/inspect` at the same commit, then `find /mnt/work/ag-general/mobile/inspect -name '.env*' | wc -l` = 0.

### S9f. Agla (the only console owner, S1 d): register the Android app in Firebase (his act; blocked by S9)
- Needs: S9's keystore SHA-1. Primary path: `npm exec --no -- eas credentials --platform android`, which shows it. Fallback: the openssl one-liner on the APK's v1 signature (`unzip -p app.apk 'META-INF/*.RSA' | openssl pkcs7 -inform DER -print_certs | openssl x509 -noout -fingerprint -sha1`), which may find nothing because minSdk ≥ 24 builds are often v2/v3 only (Mobile 181035). The row says which path worked. `eas credentials` is treated as interactive: FamCircle runs it in its own terminal session, picks profile preview, copies only the SHA-1 line that it displays, and leaves without changing anything. FamCircle hands Agla the package name and the SHA-1 in one message, with the exact console page.
- Delivers: an Android app registered in the Firebase project: package com.aglamaz.famcircle plus that SHA-1, which creates the Android OAuth client that native Google sign-in needs. The APK need not be rebuilt.
- Proof (read by FamCircle with the app's service credential, Firebase Management REST): `projects/<id>/androidApps` lists packageName com.aglamaz.famcircle (count 1), and `androidApps/<appId>/sha` lists one SHA-1 equal to S9's. Ids and fingerprints only on the row.

### S10. Tail, Agla: install the APK and log in (blocked by S9, S9f, S4 and S8b)
- Proof: the tail's lines, read by FamCircle and written on the row.

## Rows (Agla's one press on the tail approves the open chain)

| Task | Row | Blocked by | State 2026-12-23 |
|---|---|---|---|
| S3 | famcircle#208 | none | completed |
| S2 | famcircle#209 | none | completed (branch `mobile`) |
| S4 | famcircle#210 | famcircle#207, famcircle#208 | completed |
| S8 | famcircle#212 | famcircle#208, famcircle#209 | completed (2cc7990) |
| S8b | famcircle#213 | famcircle#210, famcircle#212 | completed (siteId equal: yes) |
| S5 | famcircle#211 | none | filed, unapproved |
| S7b | general#83 | none | filed, unapproved |
| S6 | custodian#428 | none | filed, unapproved |
| S7a1 | ant_executor#3867 | custodian#428 | filed, unapproved |
| S7a2 | bob#907 | ant_executor#3867 | filed, unapproved |
| S7 | custodian#429 | custodian#428, bob#907, general#83 | filed, unapproved |
| S9 | famcircle#215 | famcircle#211, custodian#429 | filed, unapproved |
| S9f | famcircle#216 | famcircle#215 | filed, unapproved |
| S10 (tail) | famcircle#217 | famcircle#215, famcircle#216 | filed, unapproved |
| S7a3 | none | | dropped, part of S7a2 |
| S7c | none | | dropped, part of S6 |

## Contracts

| Value | Shape | Owner | Readers |
|---|---|---|---|
| Access token | The existing access JWT as `Authorization: Bearer`, 60 min; refresh on 401; the cookie wins if both come | FamCircle (S3) | app (S8) |
| Login / refresh | Login `{idToken, client:"mobile"}` → `{token, refreshToken}`; refresh `{refreshToken}` → `{ok, token, refreshToken}`, no cookies; 30 days. Web path byte-identical. Any holder of a valid Firebase ID token can ask with client:"mobile" (checkRevoked=true) | FamCircle (S3) | app |
| API base and family | https://aglamaz.com; family = GET /api/site (by host), equal to the JWT siteId (S1 c) | FamCircle | app |
| Shared imports | `@/shared/*` → `src/shared/*` | FamCircle (S2) | web, app |
| Android package | `com.aglamaz.famcircle` | FamCircle (S8) | EAS, the phone |
| EXPO_TOKEN | `/mnt/work/ag-general/mobile/expo/.env.expo`, one line `EXPO_TOKEN=…`, ag-general, mode 600, sourced by the build script; a robot token | Zach mints (S6) and places (S7) | S9 |

## Agla's acts (counted)

1. Done: D3 (185838), D2 (famcircle#207); D1 was decided by Buddy (181071).
2. Approve the spine (by its tail).
3. S5: type the four eas allow rules in the FamCircle lane's /permissions.
4. Done: S4, the dev→main merge (famcircle#210).
5. S10: install the APK (allow "install unknown apps" once) and log in.
6. S9f: register the Android app in the Firebase console (package plus SHA-1; he is the only owner, S1 d).
7. No longer his: S7a2, the Octopus merge, goes through the merge list (Shuki approves, Bob merges).
8. S6: read one signup code from his mail to Zach, live, about one minute; and a captcha, if one appears.

## Outside waits

- famcircle#207: completed; S4 (famcircle#210) carried it and S3 to production on 2026-12-18.

- custodian#381: completed 2026-12-21. buddy_infra#1814 and #1817 are cancelled; S7a2 carries its own merge. Nothing outside the spine is waited on any more.

## What the host must have (deploy-requires)

- `setting EXPO_TOKEN in /mnt/work/ag-general/mobile/expo/.env.expo (ub02, ag-general)`. Check: `oct keys peek general` shows expo-token present and matching custody.
- `grant Bash(npm exec --no -- eas {whoami,init,credentials,build}:*) in the FamCircle lane settings (ub02)`. Check: S5's grep.
- `object allowlist entry general-expo-token in /etc/fleet-secret/allowlist.json (ub02)`. Check: S7a2's read.
- `object /mnt/work/ag-general/mobile{,/expo,/clone} (ub02), ag-general 700`. Check: S7b's stat.
- `object Android app com.aglamaz.famcircle + EAS keystore SHA-1 in the Firebase project named by NEXT_PUBLIC_FIREBASE_PROJECT_ID (FamCircle .env.local); this creates the Android OAuth client`. Check: S9f's Management REST listing.
- Nothing else on any host: no Android SDK and no emulator; the build runs in EAS cloud (Bob 180853).

## Not in this spine

- Merging `mobile`: its own row, once Agla calls the POC a success (180852).
- 11 .tsx files with raw fetch(): a follow-up row.
- npm workspaces (apps/web, packages/shared), with Librarian: after the POC.
- Refresh-token revocation: famcircle#207, an ordinary dev ticket (Agla 180963); S4 waits on it.
