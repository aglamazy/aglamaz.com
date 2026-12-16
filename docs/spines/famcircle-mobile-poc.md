# Spine: FamCircle mobile POC (Android APK, login + family home)

Manager: General. Developer: FamCircle (queue FamCircle, account ag-general, home ~/develop/Aglamaz/FamCircle).
Platform expert: Mobile. Sources: Agla 180830, 180841, 180852, 180866, 180887, 180905, 180910.
Product spec: Mobile 180912. Platform input: Mobile's implementation page
(https://claude.ai/artifact/1PpfvjMdRLUb7f32jy2ZEt), contracts reviewed by General 180893 and Zach 180898.
Code facts: aglamazy/aglamaz.com dev 2252926.

## Tail

Agla's Android phone runs an APK built by EAS from branch `mobile`. He logs in with his own aglamaz.com
email and password, and the family home shows aglamaz.com's family. Read on demand as:
1. a login-audit record for his memberId with `client: "mobile"` and provider `password`, written after the APK build date (S3 adds the field);
2. `curl -sI https://aglamaz.com/he` answers 200 (web unchanged).

## Tasks

Each task: owner · needs before start · delivers · proof (readable on demand).

### S1. FamCircle: measure Agla's sign-in providers
- Needs: nothing. Done in the dry run, read-only.
- Delivers: the provider ids on Agla's Firebase user (for example `password`, `google.com`), and whether
  the Email/Password provider is enabled for the project. Print provider ids only: no email, uid, token or key.
- Proof: the two values written on the row.
- If `password` is missing, add an Agla act before the tail: set a password once through /auth/password/reset.

### S2. FamCircle, dev: shared core extraction (platform input, fixes 1 to 6)
- Needs: nothing.
- Delivers: `src/shared/{api,stores,routes,i18n,auth,entities}`. Web imports it as `@/shared/*` with no
  alias change. `createApiClient({ baseUrl, getAccessToken, refresh, getSiteId, onAuthFailure })` with a web adapter.
  The stores hold state and actions only, with the client injected; a web-only `hydrateFromDom()` covers
  `__USER__`, `__MEMBER__`, `__SITE_INFO__` and `__READONLY__`. The entities are pure: `User.ts` loses
  apiFetchSilent, and Blessing/Anniversary switch to `import type` from LocalizationService.client.
  Routes, urls and i18n core move into shared; `mobile` goes into the tsconfig exclude and the eslint ignore lists.
- Proof: the dev sha; `npm test` green through batchq (its log path); `grep -rlE "from ['\"]next/|\bwindow\.|\bdocument\.|react-dom" src/shared | wc -l` = 0;
  `npm run build` green through batchq; on the local dev server `/app` loads the home for a logged-in member (Playwright or curl of each of the 7 home endpoints with a cookie, all 200).

### S3. FamCircle, dev: server change (parallel to S2)
- Needs: nothing.
- Delivers:
  - `src/utils/serverAuth.ts:31` falls back to `Authorization: Bearer <access JWT>` when there is no cookie. It reads `headers()` behind a `__setMockHeaders` hook, like the cookie hook.
  - `api/auth/me`: the same fallback.
  - `api/auth/login` with body `{idToken, client:"mobile"}` answers `{token, refreshToken}`. Without `client` the answer stays byte-identical: `{token}` plus cookies.
  - `api/auth/refresh` with body `{refreshToken}` answers `{ok, token, refreshToken}`, sets no cookies, and fails with reason `invalid_body_token`. The cookie path stays unchanged.
  - The login audit also records `client` (`"mobile"` or `"web"`).
- Proof: the dev sha. Tests green through batchq: a Bearer test per home endpoint (7) plus me, and a web-unchanged test (login and refresh response fields and Set-Cookie the same as before).
  Local check: `curl -s -X POST localhost:3000/api/auth/refresh -H 'content-type: application/json' -d '{"refreshToken":"x"}'` shows `invalid_body_token`.

### S4. Agla: dev→main merge that carries S2 and S3 (his act, the normal batch)
- Needs: S2 and S3 on dev; General gives him the compare link `github.com/aglamazy/aglamaz.com/compare/main...dev`, checked as pushed and mergeable.
- Delivers: S2 and S3 live on aglamaz.com.
- Proof: `curl -s -X POST https://aglamaz.com/api/auth/refresh -H 'content-type: application/json' -d '{"refreshToken":"x"}'` shows reason `invalid_body_token`. It shows `missing_cookie` before S3 is live.

### S5. Agla: FamCircle lane allow rule `Bash(npm exec --no -- eas:*)` (his act)
- Needs: Buddy's agreement (Mobile measured it); Shuki's review. Grants go through /permissions, typed by Agla in the lane's own session (ant_executor#3103), so this is his act.
- Delivers: FamCircle can run eas-cli only from the pinned devDependency (`npm exec --no` never downloads).
- Proof: the rule line in the FamCircle lane's settings file (read with `grep -c "npm exec --no -- eas"`).

### S6. Bob@ub02: fleet Expo account and token minted
- Needs: the fleet mailbox Beth reads, as Beth names it (dry run, asked 12-16). Bob@ub02 measures whether expo.dev signup demands a human step (captcha or phone). Until it is measured, assume yes: a run-all item that Buddy prepares and Agla's press does.
- Delivers: an Expo account; an access token minted in the Expo console and handed to Zach for custody (never printed). A human-only signup step becomes a run-all item that Buddy prepares; it is then an Agla act, counted below.
- Proof: the account name on the row; Zach's custody peek (len/last-4) in S7.

### S7a. Root writer: add the allowlist entry (dry run: Zach 180929)
- Needs: nothing. `/etc/fleet-secret/allowlist.json` is root:root 644, so Zach cannot write it.
- Owner: Ant, or an agla-run item Zach stages, which Buddy runs in run-all. Named in the dry run.
- Delivers: the `general-expo-token` entry exactly as in S7.
- Proof: `python3 -c "import json;print([e['id'] for e in json.load(open('/etc/fleet-secret/allowlist.json'))['entries'] if e['id']=='general-expo-token'])"` (or that file's shape) shows the id.

### S7b. General: the token directory
- Needs: nothing.
- Delivers: `/mnt/work/ag-general/mobile/`, owned by ag-general, mode 700, with a README giving owner General, this spine and an expiry at the POC's end.
- Proof: `stat -c '%U %a' /mnt/work/ag-general/mobile` → `ag-general 700`.

### S7. Zach: EXPO_TOKEN into custody and placed for ag-general
- Needs: S6, S7a, S7b. Outside wait: the custodian#381 chain (`oct keys install` on ub02); see Outside waits.
- Delivers: allowlist entry `general-expo-token` (lane general, account ag-general, path `/mnt/work/ag-general/mobile/.env.expo`, key EXPO_TOKEN, form env, rotate console), installed.
- Proof: `oct keys peek general` lists expo-token as placed (len/last-4 only).

### S8. FamCircle, branch `mobile`: the Expo app (blocked by S2)
- Needs: S2 on dev, with `mobile` branched from it.
- Delivers: `mobile/` with Expo (current SDK), expo-router and TypeScript, with its own phone UI. Login: Firebase JS SDK signInWithEmailAndPassword, then shared/auth (`client:"mobile"`), then expo-secure-store. Home: the shared stores and the API client with a Bearer adapter against https://aglamaz.com. `getSiteId` = GET {base}/api/site. eas-cli is pinned in mobile/package.json. Only public config goes in eas.json, and the build script sources the env file (`set -a; . /mnt/work/ag-general/mobile/.env.expo; set +a`).
- Proof: the sha on `mobile`; `npm --prefix mobile test` green through batchq; `npx expo export --platform android` from a clean clone with no root node_modules exits 0 (the case EAS sees, since the root has the private agents-observe git dependency).

### S9. FamCircle, branch `mobile`: eas init, credentials, APK build (blocked by S5, S7, S8)
- Delivers: an EAS project, an Android keystore held by EAS, an APK and its install link.
- Proof: `npm exec --no -- eas whoami` as ag-general with the env file sourced shows the account; `npm exec --no -- eas build:list --platform android --limit 1 --json --non-interactive` shows status FINISHED and the artifact URL, which goes on the row.

### S10. Tail, Agla: install the APK and log in (blocked by S9 and S4)
- Delivers: the tail.
- Proof: the tail's two lines, read by FamCircle (login audit) and written on the row.

## Contracts

| Value | Shape | Owner | Readers |
|---|---|---|---|
| Access token | The existing access JWT as `Authorization: Bearer`, 60 min; the app refreshes on 401 | FamCircle (S3) issues | app (S8) |
| Login / refresh | Login `{idToken, client:"mobile"}` → `{token, refreshToken}`; refresh `{refreshToken}` → `{ok, token, refreshToken}`, no cookies; refresh token 30 days. Web path byte-identical | FamCircle (S3) | app (S8) |
| API base and family | https://aglamaz.com; family = GET /api/site (by host) | FamCircle | app |
| Shared imports | `@/shared/*` → `src/shared/*` | FamCircle (S2) | web, app (Metro watchFolders + tsconfig path) |
| EXPO_TOKEN | env file `/mnt/work/ag-general/mobile/.env.expo`, one line `EXPO_TOKEN=…`, owned by ag-general, sourced by the build script | Bob mints (S6), Zach places (S7) | FamCircle eas build (S9) |

## Agla's acts (counted)

1. Approve the spine (by its tail).
2. S5: type the eas allow rule in the FamCircle lane's /permissions.
3. S4: the dev→main merge in the normal batch.
4. S10: install the APK (allow "install unknown apps" once) and log in.
5. Only if needed: S7a as a run-all item (if Ant cannot write it); an Expo signup step that demands a human (S6, as a run-all item); a password reset (S1).

## Outside waits

- custodian#381 (approved, running): `oct keys install` on ub02. Its own chain has two tasks Agla has not approved: ant_executor#3740 (root-only gate) and buddy_infra#1814 (Octopus main merge). Both are on his list through Buddy. S7 is blocked on custodian#381, and S7 is filed only once those two are approved, or the spine runs up to S7 and holds there with a named state. Everything else is inside the spine.

## What the host must have

- ub02, account ag-general: `/mnt/work/ag-general/mobile/.env.expo` (S7). Manifest check: `oct keys peek general` lists expo-token as placed.
- The FamCircle lane settings: the eas allow rule (S5). Check: the grep in S5's proof.
- Nothing else on any host: no Android SDK and no emulator; the build runs in EAS cloud (Bob 180853: no fleet box has Android tools).

## Not in this spine

- Merging `mobile` to dev/main: a row of its own, once Agla calls the POC a success.
- 11 .tsx files that call raw fetch(): a follow-up row.
- Refresh-token revocation (verifyRefreshToken never reads refreshStore): a finding with Buddy (180894, 180903), waiting on Agla.
- npm workspaces (apps/web, packages/shared): after the POC.
