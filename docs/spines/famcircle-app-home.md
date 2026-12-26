# Spine: FamCircle, one shared code and two thin layers (website, phone), with the app's home on top

v9, 2026-12-26, before Agla, not approved. Agla on v8 (215516, verified): "Not approved. I don't see that you split existing to logic and two layers of UI. All data, apis, etc should be shared code. Don't file the tickets until I approve the spine." The nine tickets of v8 are withdrawn. No ticket exists for this plan and none is filed before his yes.
And 215509 (verified): "I remind you that the task is now create a thin UI. So all the logic, backend, database should be based on existing."
And 215593 (verified): "Yes, I think the web uploads content to firebase directly. So General will need to plan that the uploads goes to the backend and some paths work for web and app." Read as: the same paths for both (Compass 215596).
Manager: General. Builder: FamCircle. Platform expert: Mobile. Product: Compass.
Sources: 215516; 208762 ("honor the shared code, only thin layer of ui is separated"); 209091; 210766, 210954, 214555 (home and drawings approved); 215494.
Spec and drawing: Buddy repo, dev 6a799359, `agents/compass/specs/famcircle-mobile.md` (v0.21) and `famcircle-family-home.html`.

## Tail

On Agla's Android phone, in Hebrew, the app opens after login on photos, slides to calendar and blog, and he says so in his own words; and in the code no screen of website or phone calls the server or Firebase itself: the count, 143 today, reads 0. Read on demand as:
1. the count script of S1 on dev: 0, with an empty list of exceptions;
2. a login-audit record for his memberId with `client: "mobile"` and provider google.com, written after P7's build time and after P8's message was sent;
3. his word in the message record;
4. the website runs the split code: appCommit at https://aglamaz.com/api/health and https://famcircle.org/api/health contains S7c.

## Today, measured at dev c92a0bb

| What | Number |
|---|---|
| Shared part, `src/shared` | 10 files, 771 lines: types, addresses, the client that sends a call, login tokens, languages |
| Files of the website that call the server themselves | 58 |
| Direct calls in them | 143, to 70 different addresses |
| Files outside the server that use Firebase's web library directly | 11 |
| Calendar page | 1000 lines, about 730 before the first line of layout, 26 pieces of state, 10 calls |
| Photos page | 885 lines, about 750 before the layout, 17 pieces of state, 8 calls |
| Page of one entry of an event | 550 lines, 10 calls |
| Website and phone | both React 19 and TypeScript, so state and rules can be the same code |

How it is counted: every use of `apiFetch(`, `apiFetchSilent(` or `fetch(` (also with a type in between), without comments and declarations, in `.ts` and `.tsx` under `src`, except the server (`src/app/api`, `services`, `repositories`, `lib`, `integrations`, `templates`), `src/shared`, and the website's two sending files `utils/apiFetch.ts` and `utils/webApiClient.ts`. A few of them only load a picture or a file and not our server; S1 names those.

## The split

The existing code is moved, not written anew: a rule or a call goes to the shared part as it is in the website today, with its tests, and the website uses it from there. Only what does not exist yet is new: the phone's layout, its device parts, and what is kept without a connection. Server and database stay as they are, with one exception by Agla's word: files are no longer sent from the browser straight to Firebase but through our server (S3b).

| Layer | Where | Holds | Never holds |
|---|---|---|---|
| Shared | `src/shared` | types of every answer; one typed function per server call; login and session; the state of each screen (loading, paging, errors, hearts shown at once and taken back) as hooks and stores without layout; rules: month, Jewish date, who may edit, checks of a form, blog text; the list of texts | Next, the browser's page and its parts (`window`, `document`, `location`, `navigator`, `localStorage`, `sessionStorage`, `File`, `FileReader`, `Image`, canvas), `process.env`, Firebase's web library, react-native, Expo, or any import from `@/` outside `@/shared` |
| Device parts | contract in `src/shared/platform`; website `src/platform`, phone `mobile/src/platform` | the few things a device does its own way: upload a file, shrink a picture, keep a value, keep tokens, copy or share, open a link | rules, server calls |
| Website | `src/app`, `src/components` | layout, menus, keyboard and mouse | server calls, Firebase, date or permission rules |
| Phone | `mobile/` | native layout, gestures, navigation | the same |
| Server, stays as it is but for uploads (S3b) | `src/app/api`, `src/services`, `src/repositories` | the database and mail | it takes its answer types from the shared part |

A new screen on the phone is then layout only. Going to another screen is no device part: shared code returns the result ("session ended"), the layout goes.

## Tasks A: split the existing website, ten tasks

Common to all rows: branch dev; outside `mobile/` only `src/shared`, its tests, the web files that now import from it, `public/locales` (new texts), the test line in the root package.json and docs change. Checks run through batchq. Tests use made-up data only: the repo is public. Agla's own login is never used by a lane.
Website unhurt, on every row that touches `src/shared`: `npm test`, `npx tsc --noEmit`, `npx next build --webpack` exit 0.
Every S row also keeps the phone whole: mobile typecheck, mobile tests and `export:android` exit 0, with a check file that imports every module of `src/shared`.
Every S row: the website looks and behaves as before. Shown by S1's record: same calls (method, address, body), same pictures at 390 and 1280 px in Hebrew and English. A difference is a fault or is named in "Known faults". The count of direct calls only falls, and stands on the row.

### S1. FamCircle: the fence and the record
- Needs: nothing.
- Delivers: a script that counts as described under "How it is counted" and lists imports of `firebase/` outside the device parts (11 files today), run in `npm test`: a new one fails the test; a lint rule that forbids the imports named above in `src/shared`; a stand-in server with made-up data and a run that opens each screen of the website on localhost and stores its calls and pictures as the "before".
- The record, one folder per screen: `calls.json` with method, address, sorted query and body of every call in the order of sending, with ids and times of the made-up data fixed; one picture each at 390 and 1280 px in Hebrew and English, clock and motion stopped. "Equal" means: `calls.json` the same byte for byte, pictures without a differing pixel; each difference is named on the row with its reason.
- The map, `docs/shared-calls.csv`: file, line, address, method, and the name of the shared function it becomes. S2 works it off line by line.
- `src/shared` is checked with TypeScript's strict from the first day (the website is not strict, the phone is), and uses only what React 19.2 has. The lint forbids there all that the layer table names; the two types that today come from `@/services` and `@/utils` (Anniversary.ts, Blessing.ts) move. The count also reads `mobile/app` and `mobile/src`.
- A separate `mobile/tsconfig.typecheck.json` that points react and the shared packages to `mobile/node_modules`; tests of shared hooks live in the root tests.
- Proof: the count (143 expected, or the corrected number with its reason); a deliberate extra call fails; the record holds every member screen, public page and admin page, and the sign-up, invitation, welcome and review pages; the missing ones named.

### S2. FamCircle: every server call is one shared function
- Needs: S1.
- Delivers: in `src/shared/api` one typed function per line of S1's map, with the answer's type used by the server too; the website's screens use them. No other change in a screen.
- One start function receives the client and the device parts; no call is bound to the website when a file is loaded. A failed call carries its status, and a call can be marked "401 does not lead to login".
- `mobile/package.json` gets each package that `src/shared` imports, in the website's version (zustand 5.0.8, main entry only, no zustand/middleware; marked 15.0.12 with S6; i18next and react-i18next with S3).
- Proof: direct calls outside the shared part 0 (the login pages' Firebase sign-in and the uploads excepted, by name, until S3 to S5); the record is equal.

### S3. FamCircle: session, member, site, permissions
- Needs: S2.
- Delivers: shared stores for the login, the member, the site and read-only links; one function per question "may this member ...", used by every screen; language, direction and the loading of texts; what is remembered between visits and when it is deleted.
- Session contract, the existing `src/shared/auth/session.ts` and `api/client.ts` made complete: get a token, refresh once for all waiting calls, save, end with a reason. The existing answers stay: 401 refreshes once and repeats, a lost race (409) reads the newer tokens, a second 401 ends the session, no connection and 5xx do not end it.
- Device contract, `src/shared/platform`, with the website's side in this row and the phone's in P1, P5 and the next version: `readPart(handle, from, length)` gives the bytes of a part of a file; `choosePictures` and `shrinkPicture(handle, maxWidth, quality)`, with HEIC and the crop; `keep(key)` and `tokens` read, write, delete, all async; `copyText`, `shareText`, `openLink`; `isOnline` and "the app is in front again" with a notice of change; `signInWithGoogle`; language and time zone of the device; the settings given at the start (server address, Firebase values). A picture is an opaque handle, never a File. Each contract is tested with a second, made-up phone side. The picture part is the website's present code (`resizeToWebp`, `heicConvert.ts`) moved behind it.
- The end of a session, one place for both: every shared store has a reset and all are called (today sign-out clears only login and member; the website is saved by its page load, the app lives on). Order: read the token, delete everything here, then tell the server (`refresh/logout`, which takes it in the body).
- Texts: `public/locales` stays the one source and is added to the folders Metro watches; the phone's fixed Hebrew texts go.
- What stays in each layout: the address bar, links into the app, the back button. The rule which screen an address means is shared.
- Proof: tests per permission for guest, waiting, member, owner and admin; the record is equal.

### S3b. FamCircle: every upload goes through our server, one path for website and app
- Needs: S3. Shuki reads the sha before the merge to dev.
- Today: photos, videos, pictures of events and entries, and the profile picture go from the browser straight to Firebase (`ImageStore.ts`, `PhotoUploadModal.tsx`, `EditUserDetails.tsx`, the calendar page, the two entry pages); only the blog's pictures go through the server (`content-images`).
- The limit: the host takes at most 4.5 MB in one request (Vercel's document, read 26 December 2026; 20 MB only as a public beta with more memory). A video may have 50 MB. So a file goes in parts of 4 MB (exactly 4,194,304 bytes), one after the other; Google's storage takes parts in this way when each but the last is a multiple of 256 KB (Google's document on resumable uploads).
- Delivers: 1. start: `POST /api/site/{siteId}/uploads` with what it is for (gallery, event, entry, profile, post), type and size; the server checks login, membership, kind, type and size (picture 15 MB, video 50 MB, as today), chooses the folder of today and a name that never repeats, opens the upload at Google and gives back a sealed ticket, never Google's own address, which alone would allow writing. 2. parts: `PUT .../uploads/{ticket}`; the answer says how much has arrived, so a broken upload goes on from there. 3. the last part gives the address that an entry stores, in today's form.
- The ticket: sealed (encrypted and signed) by the server with a key derived from a secret it already has, so no new setting and nothing stored. In it: Google's address, site, member, purpose, type, size, path, the secret part of the file's later address, and an end after 24 hours. Any server copy can open it, also after a restart or a release. Used by another member or after its end it is refused.
- Going on: a question "how much has arrived?" without a part; the next part starts where the server says, because Google may keep less than was sent. If the answer to the last part was lost, asking again gives the address and no error. When the ticket has ended or Google no longer knows the upload, it starts anew.
- Stopping: the member stops, the server ends the upload at Google. Left lying: Google ends it by itself after one week; no file exists before the last part. A finished file whose entry was never saved stays unseen in the storage, as today.
- The shared client sends bytes unchanged (`application/octet-stream`) with the stop signal; today it turns all but text into JSON. The device contract also gives size, type and name of a handle; the phone's `readPart` reads only the part, never the whole file.
- One shared function `upload(handle, purpose, onProgress, stop)` on top of it, used by all places above and by the blog; a picture is made smaller before sending, as today, and passes in one part. `content-images` stays until nothing calls it.
- Existing files and links stay. Firebase's sign-in for the storage is no longer used by the website; its library stays only for the login.
- Proof: tests with a made-up storage: a file of 50 MB arrives byte for byte in 13 parts; stop and go on; a part sent twice; the same bytes when a 401 repeats a part; the lost last answer; a ticket after its end and after a restart of the server; stopping ends the upload at Google; a ticket of another member, another site or a changed one is refused; too large, wrong type and a guest are refused; two videos at the same moment get two names. The largest request sent is below 4.5 MB. The record differs only in the upload calls, listed on the row. With a test member on famcircle.org, after the first website release: one picture and one made-up video of 45 MB, added and played.

### S4. FamCircle: photos
- Needs: S3b; famcircle#240 done (it cures the website now; with S3b the server gives the name).
- Delivers: everything of the photos screens except layout; a store can start from kept content with its date; "ask this entry's page again, once" for addresses that have ended: feed and paging, hearts, names, edit, delete, adding with upload and its progress. The website's photos page, the new-photo page and the photo windows become layout. The rules:
  - feed: one entry per item with author, date, event name, description, its pictures and videos; paging by `before` without a lost or double entry: the next page is asked with the last date plus 1 ms, entries already known (by id) are dropped, and when a full page brings nothing new the same page is asked again with a doubled limit; the feed ends only when a page comes back shorter than its limit; an entry with no picture and no video is not shown (the server sends such events; the website shows nothing for them), and when a page brings nothing to show, the next page is asked at once, until there is something to show or the feed ends;
  - likes: `LikeRequestTracker` and the like types move here and the website imports them from here; which of the two like calls belongs to a picture, with its address and body; a video's index is the number of pictures in its entry plus its place among the videos: the gallery call accepts it, the event call counts pictures only and answers 400, so a video in an event entry has no heart; the like shown at once and taken back when the call fails;
- Proof: tests for each rule, among them 12 entries of one date at page size 5, all once; a page of empty entries, then one with a picture; a video in a gallery and in an event entry; upload that stops and goes on; the record is equal.

### S5. FamCircle: calendar and events
- Needs: S3b.
- Delivers: everything of the calendar screens except layout; the store can start from kept content with its date; the Jewish date always comes from the server's answer, never from the phone's own Intl (`hebrew.ts` stays on the server): month, search, the event and its yearly entries, the event form with its checks, the Jewish date, pictures of an entry. Of the rules:
  - calendar: month grid (week starts on Sunday, as on the website), days with an event, the month's list sorted by day, events and occurrences of one day without a double;
- Search, how the day is found: the stored yearly dates only suggest where to look; the month call decides. If the month does not hold the event, ask the month before and the month after; without a stored date for the year, start from the month of its everyday date. If the day found is already past, the same for next year. Not found: the event's own date, never an endless search. Tests: a stored date in the wrong month, a missing year, a date that passed this month (Mobile 215608).
- Proof: tests for month borders, leap years of both calendars, an event kept by the Jewish date, search; the record is equal.

### S6. FamCircle: blog
- Needs: S3b; famcircle#224 done (its cleaning of HTML in `src/shared` is what this row extends).
- Delivers: everything of the blog screens except layout: list, post, writing and editing, translation, review, subscription. Title, author, date and first line are prepared once for both. The website keeps showing the text with its `BlogPostBody`, as today; the plain data below is for the phone:
  - blog: title, author name, date, first line as plain text; one way for both kinds, as on the website: Markdown becomes HTML with `marked` 15.0.12 (the website's version, also added to mobile/package.json, because Metro finds packages only there), then the cleaning of famcircle#224, extended, gives plain data: headings, paragraphs, line breaks, bold, italic, underline, lists, quotes, links, pictures. An unknown tag goes but its text stays; only script, style and iframe go with their content. Links http, https and mailto; pictures https only; relative addresses are resolved against the site's address;
- Proof: tests with a Markdown and an HTML post, a quote and a table that lose no word, a script and a javascript: link that are dropped; the record is equal.

### S7a. FamCircle: the family's front page, blessing and memorial pages
- Needs: S4, S5, S6.
- Delivers: the same split for the page after login, blessing and memorial pages, public pages with a form (contact, subscribe, join).
- Proof: tests for the rules moved; the record is equal; the count has fallen by the calls of these pages.

### S7b. FamCircle: members, profile, settings, invitation and sign-up
- Needs: S3b.
- Delivers: the same for members, profile with picture, notifications, settings, invitation, welcome, sign-up with its verification, review of a post. Firebase's sign-in stays only in the website's device part.
- Proof: as S7a; each way of sign-in and sign-up is in the record.

### S7c. FamCircle: Dropbox import, Geni and the admin pages; the list is empty
- Needs: S7a, S7b.
- Delivers: the same for these; the list of exceptions is removed from S1's script.
- Proof: the count reads 0; `firebase/` is imported only in the website's device parts; the record is equal; with the first test member (famcircle#228) on localhost against the sample family one walk through all member screens.

### Website releases: two, no rows (a merge is no task, Agla 210169)
After S6 and after S7c, so that no release is too large to judge. For each: the compare link, the list of what changed, and the way back (the merge undone); Agla merges; both sites are checked within minutes.

## Tasks B: the phone's layer, eight tasks

The phone's state and rules come only from the shared part; a P row that needs a rule that is not there adds it there, with its test.

### P1. FamCircle: the frame with three sliding screens
- Needs: S3. famcircle#224 done.
- The phone's side of S3's contracts: tokens, sign-in, language, links. Texts of all four languages from the shared source.
- Delivers: react-native-pager-view, `layoutDirection` from the shared direction rule and `offscreenPageLimit` 2 (all three screens stay alive), in the version `npx expo install --check` names (Mobile: 9.0.7); opens on photos; a press in the menu and a slide do the same; Hebrew and Arabic with the calendar on the right, English and Turkish mirrored; each screen keeps its place; top bar with tree, site name and the member's letter; the letter opens language and sign-out; sign-out goes to the front page; Android back: from calendar or blog to photos, from photos out of the app; the two screens for a login that is not a member, with contact and sign-out, no menu and no family call.
- The pager has no web version (Mobile 211022): for the preview our own small `.web` stand-in, which proves our order rule and not the library.
- For the browser preview: a data set of made-up answers for the seven calls above, only in files the web build picks, with a marker string. The preview proxy stays as famcircle#223 made it.
- Proof: preview pictures at 360 and 412 px of each of the three screens and both non-member screens, Hebrew and English, paths on the row; mobile tests: the start screen, the order per direction, the two pager values above, back in each case, and that a pending or not-applied status makes no photo, calendar or blog call; `export:android` exits 0 with count 0 of the marker, and the web output has 1 or more.

### P2. FamCircle: photos
- Needs: P1, S4.
- Delivers: the feed as drawn; one picture with heart and names, several as a grid of up to three with "+N" and small like counts; full screen as a route of its own in the app's Stack, never inside the pager (there a slide past the last picture moves the screen behind), with sliding between the pictures, each with heart and names (a video in an event entry has none, S4), closed by back; the list of names shows the names the server gives, at most 3 per picture, and "and N more" from the count; only the open picture and its two neighbours are mounted, whatever the size of the entry (one imported event holds 1041 pictures, `src/app/app/photos/page.tsx:49`); if pager-view is used here, we window its pages ourselves, because it takes every child it is given; the code that limits the mounted pictures is common to the phone and the preview, not inside a `.web` file; expo-image ~58.0.19 for all pictures, two sizes are asked, 400x400 for the grid and 1200x1200 for a single picture and full screen, as the website's photos page does (the server checks and signs every picture once per size; how long that takes for the largest entry is not measured, the loading state shows meanwhile); a picture that fails to load asks for its page of the feed again, once (the 1-hour addresses); video with expo-video ~58.0.14: picture and length are made on the phone (`generateThumbnailsAsync`) only for a video on screen, one at a time, until then or on failure a dark tile with a play sign; made-up data brings its own; more loads while scrolling; loading, empty, error.
- How much data one video picture costs is not measured in this version: the web build makes no video pictures and no lane has an Android phone.
- Proof: preview pictures of each state; tests: with a stand-in for the thumbnail call, two videos on screen give one call at a time, a video off screen gives none, and a failed call leaves the dark tile with the play sign; back closes full screen; an expired address is asked again once and not twice; likes are asked only for pictures on screen and once each; a failed like goes back; the last page stops the loading; memory: the list draws only what is near the screen (200 made-up entries, count of mounted entries on the row); one made-up entry with 1041 pictures, opened at the first and at the last: count of mounted pictures on the row, at most 3. Both counts are taken in the browser preview.

### P3. FamCircle: calendar
- Needs: P1, S5.
- Delivers: the month grid with dots, arrows for the month, the month's list with date, weekday and title; loading, empty, error. An event cannot be pressed yet and does not look as if it could.
- Proof: preview pictures of a month with events, an empty one and December to January; a test that no sideways slide on the grid changes the month.

### P4. FamCircle: blog list and open post
- Needs: P1, S6. The list and the open post are approved (Agla 214555).
- Delivers: list with title, author, date, first line; a press opens the post as a route of its own in the app's Stack: title, author, date, the text with its pictures in native elements, no web view and no script; the text's direction follows the language of the post, not of the app; a picture that fails shows a quiet tile; back returns to the same place; loading, empty, error.
- Proof: preview pictures of each state and of one Markdown and one HTML post, and of an English post in the Hebrew app; test that a script tag and a javascript: link in either form are dropped; test that a post without an author record shows no empty name and no email.

### P5. FamCircle: without a connection
- Needs: P2, P3, P4.
- Uses S3's one end of a session and adds the kept files to it, not a second one; the phone's side of files and connection. Test besides those below: A signs out and B logs in without closing the app; the stores in memory hold nothing of A.
- Delivers: each screen shows what was seen last, with its date and a retry; hearts off; at most 30 photo entries in small size and 50 MB; of each entry at most the three pictures of its grid, of a video nothing: it shows the dark tile with the play sign (no published way writes expo-video's picture to a file); full screen then shows only the kept pictures; another member who logs in on the same phone sees nothing of the one before (next point). Of the blog the text is kept, the pictures inside posts are not. Kept are the picture files themselves, not their addresses, in the app's private folder through expo-file-system. The picture library keeps nothing on disk: `cachePolicy` memory everywhere, no React Native Image for family pictures, expo-video's `useCaching` off; sign-out also calls `clearMemoryCache` and `clearDiskCache`. `allowBackup` false in app.json (not set today, Expo's default is true); the secure-store plugin's backup rules stay. What is kept and deleted is decided in common code, not in a `.web` file; expo-file-system does nothing on the web, so the preview gets a small stand-in.
- Delivers, the end of a session, in one common place: tokens and everything kept are deleted at sign-out and whenever the app itself sends the member to the login screen: a refused refresh (`src/shared/auth/session.ts:99`), a lost race (409, `session.ts:94`) and a second 401 after a good refresh (`src/shared/api/client.ts:61`); today these clear the tokens only in part. Order: first our own tokens and folder, then Google, then Firebase, each on its own, so that one that throws does not stop the next. Nothing is written after the end of a session: a download or a refresh still running then is thrown away. At a start without a login the folder is deleted, and also when a member with another id logs in. No connection, a timeout or a server error (5xx) is not an end of a session: what is kept stays.
- Proof: preview pictures of the three screens without a connection (kept content, date, retry); tests: hearts are off and full screen shows only the kept pictures; member A's content is kept, the session ends by a refused refresh, member B logs in: B sees nothing of A, and A's photos, calendar and blog are gone from the folder; the same deletion after a 409 and after a second 401; the Google sign-out throws, the Firebase sign-out throws: 0 files each time; sign-out during a running download leaves 0 files, during a running refresh no tokens; files but no tokens at start: 0 files after; the refresh fails without a network and with 500: the content is still there and is shown; the 31st entry pushes out the oldest; an entry with 1041 pictures keeps 3 files and the other 29 entries stay; over 50 MB the oldest go; after sign-out the folder holds 0 files and both cache calls were made; the cache settings above are read by a test; `allowBackup` is false in the manifest that `expo prebuild` makes, run in a temporary copy; no `mobile/android` folder is committed, because the build would then use it and no longer app.json (from the APK it is read in P7's own row).

### P6. FamCircle: the app's own calls as a test member
- Needs: S2, famcircle#228 done.
- Delivers: `contract-smoke` extended to all calls of the table, run against https://famcircle.org with the first test member; one like given and taken back, only on the test photo. The event like call is not sent (famcircle#228 makes no event picture); a unit test in S4 to S6 covers its address and body.
- Proof: the output on the row, statuses only: every call 200, except the event like, which is not sent; the like count the same before and after.

### P7. FamCircle: the APK
- Needs: P5, P6, famcircle#227 done.
- Delivers: as famcircle#226: clean clone of dev, profile preview, version 0.3.0, versionCode above the last one (from app.json: eas.json names no `appVersionSource`). Native libraries were added, so it is a new build and no update of the old one.
- Proof: FINISHED, sha on dev, link with its end date; signing SHA-1 as on famcircle#215; 0 files named .env* in the inspect folder; marker count 0; `allowBackup` false.

### P8. Tail. FamCircle: Agla's phone
- Needs: P7, S7c live on the website.
- One short message in General's thread with Agla (214863), once, with the APK link and its end date. Install over the old app, do not uninstall. Then press your letter at the top, sign out, and log in again with Google: the app opens on photos. Then, in Hebrew: slide both ways; a group of pictures in full screen (slide past the last one: nothing else moves); a video; a heart; one blog post written in Markdown (the phone's own JavaScript engine is not in the preview); the back gesture from the edge; last, after all three screens were open once, flight mode: each screen shows its last content with the date. These are the points the browser preview cannot prove, the Hebrew direction of the pager first among them.
- Before sending, the message names an entry with several pictures, one with a video and a Markdown post on aglamaz.com, if a lane can know them without a member's login; otherwise it describes them in words, and a kind that does not exist there is left out and named on the row.
- His word per point stands on the row, or "he did not say". What the drawing promised and does not work on the phone is a defect: it reopens the row that promised it, and the tail does not close on it.
- Then the row is released with a --wip naming the wait; General carries it.
- Proof: the tail above. A wish for a change is a new row through Compass.

## Order

S1 -> S2 -> S3 -> S3b -> S4, S5, S6 and S7b side by side -> S7a -> S7c. P1 after S3; P2, P3, P4 each after P1 and its own S row; then P5 -> P7 -> P8. P6 after S2.

## Known faults of the website, found while reading

The shared code has one behaviour, so each needs a word: repair it in the split, or keep it.
1. Calendar search: for a yearly event kept by the Jewish date it goes to the everyday date it was entered with, not to this year's (`calendar/page.tsx`, handleSearchSelect).
2. Photo feed: the next page asks for "earlier than the last date", so entries of that same date can be missing (`photos/page.tsx:156`, `GalleryPhotoRepository.ts:99`). The rule in S4 cures it.
3. The calendar's weekday names are English in every language.
Wanted (Compass 215564, spec v0.21 section 6.4): 1. a yearly event leads to its next date, today included, by its own calendar, and the mark stands on the day where the grid shows it; an event that happens once leads to its own date. 2. Every entry appears exactly once, newest date first, entries of one date in the same order on every load. 3. Weekday names in the language of the page; the first day of the week stays. None of the three needs a change on the server: for the search, the event's stored yearly dates name the month and the month call then gives the exact day, and the feed is asked with the last date plus 1 ms, known ids dropped (S4).
Proposal: repair all three in the split (Compass agrees). Agla decides, in the one ask.

## Out

- The plus and the three dots on the phone: their drawings come as the next version; after this split and S3b they are layout and the phone's `choosePictures`, `shrinkPicture` and `readPart`.
- Closing the storage against direct writing (the Firebase rules): only after the second website release, when nothing writes there directly any more. A row of its own with Zach, asked for then; it makes the storage safer.
- No change of the database, of a server answer or of an address, but for the new upload calls of S3b.

## Facts from the code

| Need | Call | Note |
|---|---|---|
| Member, waiting, not asked | `SITE_MEMBER_INFO` | answers status member, pending, not_applied |
| Photo feed | `SITE_PICTURES` | items, event names, authors by user id; `before` (a date) pages at a steady cost, `offset` gets slower with depth; `before` is strictly "earlier than" (`GalleryPhotoRepository.ts:99`) and many dates carry no time, so entries of the last date on a page fall out of the next one; the addresses of the resized pictures end after 1 hour (`FirebaseStorageService.ts:61`); a video comes as an address only, no picture, no length |
| Likes shown | `SITE_PICTURES_LIKES` | one request for the pictures on screen, answers per picture index |
| Give or take a like | `SITE_PHOTO_IMAGE_LIKES`, `SITE_ANNIVERSARY_EVENT_IMAGE_LIKES` | gallery and event pictures have different calls |
| Calendar month | `SITE_ANNIVERSARIES`, `SITE_CALENDAR_OCCURRENCES` | month counts from 0; the server already resolves the Jewish date for the month |
| Blog list and post | `SITE_BLOG` | the title is in `localized`, not in `post`; only the author's id comes; every post comes with its whole text, in Markdown (`contentFormat` md, the default for new posts) or HTML, pictures inside |
| Author's name of a post | `SITE_MEMBERS_PUBLIC` | open to members; carries emails too, which the app neither shows nor stores |

The current home reads the title from the wrong field and shows events without a date. S5 and S6 cure both, each with a test that fails on today's code.

## Agla's acts

1. His yes to this page; then tickets, Mobile, Dasi; then one Run on the tail.
2. Two merges of the website.
3. Two looks on his phone: the front page (famcircle#227), then P8.

## Outside waits

- famcircle#223 to #228, custodian#461: approved, not started. ant_executor#3892, bob#949: not approved (asked in 210973). They come with the one Run.
- famcircle#240: running.

## Open, for the owners' answers

| Owner | Question | Answer |
|---|---|---|
| Mobile | Do shared hooks and stores run in the app, is the border right, P rows | 215591, 215608: yes, its lines a to l are in; S3b: 215631, yes with four lines, which are in; not measured: that the hooks really run in the app (P1's preview shows it) |
| FamCircle | Is the count right, are the S rows cut right, what is missing? | 215597: has all it needs; S3b: 215630, its three points (end, restart, clean-up) are in |
| Compass | Known faults 1 to 3: the wanted behaviour | 215564, in |
