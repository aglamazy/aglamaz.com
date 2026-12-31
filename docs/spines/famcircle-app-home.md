# Spine: FamCircle app, home after login (calendar, photos, blog)

v8, 2026-12-26, dry run complete; Agla ordered the spine (214555): Mobile reviews it, then he approves. Mobile's review of v4 (214660) is in; H3 and H6 changed after Dasi's check, agreed by Mobile (214779, 214846); H9 and the tail's first line changed after Dasi's check. Nothing runs before his yes. Manager: General. Builder: FamCircle. Platform expert: Mobile (reads the rows before Dasi). Product: Compass.
Sources: Agla 210766, 210954 and 214555 (shape, drawing and open post approved; 214555 is the order to make this spine, not its approval), 211416 (one plus, comes with the forms), 208762 and 209091 (shared code, only a thin UI layer apart), 207932 (page by page).
Spec and drawing: Buddy repo, dev bc251d2f, `agents/compass/specs/famcircle-mobile.md` (v0.17, sections 4 to 7, without the parts it marks as a later version) and `famcircle-family-home.html`.
Code read at dev 82e4829; until 1982c81 only Firebase rules and this file changed. Nothing here was run.

## Tail

On Agla's Android phone, in Hebrew, the app opens after login on photos, slides to calendar and blog, and he says so in his own words. Read on demand as:
1. a login-audit record for his memberId with `client: "mobile"` and provider google.com, written after H8's build time and after H9's message was sent (a refresh writes no such record);
2. his word in the message record, id quoted on the tail row;
3. true before as well: https://aglamaz.com/he answers 200.

## In and out

- In: the three screens as drawn, the bottom menu, the letter menu, the two screens for a login that is not a member, last content without a connection.
- Out, each comes with its own drawing: adding a photo, editing (three dots), calendar search, year arrows, Today, event details. Likes and sharing of a blog post are out too: the server has only an anonymous counter for them.
- Out: the three forms (photo, event, post) and the website release the photos need. Agla has not seen those drawings.
- No dead button: the plus and the three dots come with their forms, so this version does not show them, and an empty feed says that there are no photos yet without offering to add one. Agla is told this in the one ask.
- No change on the server and no production release: every call exists. The website keeps its look and behaviour.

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

The current home reads the title from the wrong field and shows events without a date. H1 cures both, each with a test that fails on today's code.

## Tasks

Common to all rows: branch dev; outside `mobile/` only `src/shared`, its tests, the web files that now import from it, `public/locales` (new texts), the test line in the root package.json and docs change. Checks run through batchq. Tests use made-up data only: the repo is public. Agla's own login is never used by a lane.
Website unhurt, on every row that touches `src/shared`: `npm test`, `npx tsc --noEmit`, `npx next build --webpack` exit 0.

### H1. FamCircle: the shared logic of the three screens
- Needs: famcircle#225 done (language and direction in `src/shared`).
- Delivers, in `src/shared`, plain functions and types without React or DOM:
  - feed: one entry per item with author, date, event name, description, its pictures and videos; paging by `before` without a lost or double entry: the next page is asked with the last date plus 1 ms, entries already known (by id) are dropped, and when a full page brings nothing new the same page is asked again with a doubled limit; the feed ends only when a page comes back shorter than its limit; an entry with no picture and no video is not shown (the server sends such events; the website shows nothing for them), and when a page brings nothing to show, the next page is asked at once, until there is something to show or the feed ends;
  - likes: `LikeRequestTracker` and the like types move here and the website imports them from here; which of the two like calls belongs to a picture, with its address and body; a video's index is the number of pictures in its entry plus its place among the videos: the gallery call accepts it, the event call counts pictures only and answers 400, so a video in an event entry has no heart; the like shown at once and taken back when the call fails;
  - calendar: month grid (week starts on Sunday, as on the website), days with an event, the month's list sorted by day, events and occurrences of one day without a double;
  - blog: title, author name, date, first line as plain text; one way for both kinds, as on the website: Markdown becomes HTML with `marked` 15.0.12 (the website's version, also added to mobile/package.json, because Metro finds packages only there), then the cleaning of famcircle#224, extended, gives plain data: headings, paragraphs, line breaks, bold, italic, underline, lists, quotes, links, pictures. An unknown tag goes but its text stays; only script, style and iframe go with their content. Links http, https and mailto; pictures https only; relative addresses are resolved against the site's address;
  - face after login from the member status; order of the three screens per direction;
  - new texts in the four label files: "not a member" title and line, from the table in the spec's section 5.1 (`{{name}}` is the site's name from /api/site). Hebrew is approved; the Turkish and the Arabic were checked by no native reader: that stands on the row;
- Proof: the sha; unit tests in the root `npm test` for each point above, among them the two faults of today's home, a post with a quote and a table that loses no word, and a feed of 12 entries with one same date at a page size of 5, where all 12 come once each; a full page of empty entries and then one with a picture, where the picture comes without a scroll; a video in a gallery entry (its index) and one in an event entry (no heart); address and body of the event like; the website unhurt; `grep -rlE "from ['\"]next/|\bwindow\.|\bdocument\.|react-dom" src/shared` finds no file.

### H2. FamCircle: the frame with three sliding screens
- Needs: H1. famcircle#224 done (top bar, logo, bottom menu of the front page).
- Delivers: react-native-pager-view, `layoutDirection` from the shared direction rule and `offscreenPageLimit` 2 (all three screens stay alive), in the version `npx expo install --check` names (Mobile: 9.0.7); opens on photos; a press in the menu and a slide do the same; Hebrew and Arabic with the calendar on the right, English and Turkish mirrored; each screen keeps its place; top bar with tree, site name and the member's letter; the letter opens language and sign-out; sign-out goes to the front page; Android back: from calendar or blog to photos, from photos out of the app; the two screens for a login that is not a member, with contact and sign-out, no menu and no family call.
- The pager has no web version (Mobile 211022): for the preview our own small `.web` stand-in, which proves our order rule and not the library.
- For the browser preview: a data set of made-up answers for the seven calls above, only in files the web build picks, with a marker string. The preview proxy stays as famcircle#223 made it.
- Proof: preview pictures at 360 and 412 px of each of the three screens and both non-member screens, Hebrew and English, paths on the row; mobile tests: the start screen, the order per direction, the two pager values above, back in each case, and that a pending or not-applied status makes no photo, calendar or blog call; `export:android` exits 0 with count 0 of the marker, and the web output has 1 or more.

### H3. FamCircle: photos
- Needs: H2.
- Delivers: the feed as drawn; one picture with heart and names, several as a grid of up to three with "+N" and small like counts; full screen as a route of its own in the app's Stack, never inside the pager (there a slide past the last picture moves the screen behind), with sliding between the pictures, each with heart and names (a video in an event entry has none, H1), closed by back; the list of names shows the names the server gives, at most 3 per picture, and "and N more" from the count; only the open picture and its two neighbours are mounted, whatever the size of the entry (one imported event holds 1041 pictures, `src/app/app/photos/page.tsx:49`); if pager-view is used here, we window its pages ourselves, because it takes every child it is given; the code that limits the mounted pictures is common to the phone and the preview, not inside a `.web` file; expo-image ~58.0.19 for all pictures, two sizes are asked, 400x400 for the grid and 1200x1200 for a single picture and full screen, as the website's photos page does (the server checks and signs every picture once per size; how long that takes for the largest entry is not measured, the loading state shows meanwhile); a picture that fails to load asks for its page of the feed again, once (the 1-hour addresses); video with expo-video ~58.0.14: picture and length are made on the phone (`generateThumbnailsAsync`) only for a video on screen, one at a time, until then or on failure a dark tile with a play sign; made-up data brings its own; more loads while scrolling; loading, empty, error.
- How much data one video picture costs is not measured in this version: the web build makes no video pictures and no lane has an Android phone.
- Proof: preview pictures of each state; tests: with a stand-in for the thumbnail call, two videos on screen give one call at a time, a video off screen gives none, and a failed call leaves the dark tile with the play sign; back closes full screen; an expired address is asked again once and not twice; likes are asked only for pictures on screen and once each; a failed like goes back; the last page stops the loading; memory: the list draws only what is near the screen (200 made-up entries, count of mounted entries on the row); one made-up entry with 1041 pictures, opened at the first and at the last: count of mounted pictures on the row, at most 3. Both counts are taken in the browser preview.

### H4. FamCircle: calendar
- Needs: H2.
- Delivers: the month grid with dots, arrows for the month, the month's list with date, weekday and title; loading, empty, error. An event cannot be pressed yet and does not look as if it could.
- Proof: preview pictures of a month with events, an empty one and December to January; a test that no sideways slide on the grid changes the month.

### H5. FamCircle: blog list and open post
- Needs: H2. The list and the open post are approved (Agla 214555).
- Delivers: list with title, author, date, first line; a press opens the post as a route of its own in the app's Stack: title, author, date, the text with its pictures in native elements, no web view and no script; the text's direction follows the language of the post, not of the app; a picture that fails shows a quiet tile; back returns to the same place; loading, empty, error.
- Proof: preview pictures of each state and of one Markdown and one HTML post, and of an English post in the Hebrew app; test that a script tag and a javascript: link in either form are dropped; test that a post without an author record shows no empty name and no email.

### H6. FamCircle: without a connection
- Needs: H3, H4, H5.
- Delivers: each screen shows what was seen last, with its date and a retry; hearts off; at most 30 photo entries in small size and 50 MB; of each entry at most the three pictures of its grid, of a video nothing: it shows the dark tile with the play sign (no published way writes expo-video's picture to a file); full screen then shows only the kept pictures; another member who logs in on the same phone sees nothing of the one before (next point). Of the blog the text is kept, the pictures inside posts are not. Kept are the picture files themselves, not their addresses, in the app's private folder through expo-file-system. The picture library keeps nothing on disk: `cachePolicy` memory everywhere, no React Native Image for family pictures, expo-video's `useCaching` off; sign-out also calls `clearMemoryCache` and `clearDiskCache`. `allowBackup` false in app.json (not set today, Expo's default is true); the secure-store plugin's backup rules stay. What is kept and deleted is decided in common code, not in a `.web` file; expo-file-system does nothing on the web, so the preview gets a small stand-in.
- Delivers, the end of a session, in one common place: tokens and everything kept are deleted at sign-out and whenever the app itself sends the member to the login screen: a refused refresh (`src/shared/auth/session.ts:99`), a lost race (409, `session.ts:94`) and a second 401 after a good refresh (`src/shared/api/client.ts:61`); today these clear the tokens only in part. Order: first our own tokens and folder, then Google, then Firebase, each on its own, so that one that throws does not stop the next. Nothing is written after the end of a session: a download or a refresh still running then is thrown away. At a start without a login the folder is deleted, and also when a member with another id logs in. No connection, a timeout or a server error (5xx) is not an end of a session: what is kept stays.
- Proof: preview pictures of the three screens without a connection (kept content, date, retry); tests: hearts are off and full screen shows only the kept pictures; member A's content is kept, the session ends by a refused refresh, member B logs in: B sees nothing of A, and A's photos, calendar and blog are gone from the folder; the same deletion after a 409 and after a second 401; the Google sign-out throws, the Firebase sign-out throws: 0 files each time; sign-out during a running download leaves 0 files, during a running refresh no tokens; files but no tokens at start: 0 files after; the refresh fails without a network and with 500: the content is still there and is shown; the 31st entry pushes out the oldest; an entry with 1041 pictures keeps 3 files and the other 29 entries stay; over 50 MB the oldest go; after sign-out the folder holds 0 files and both cache calls were made; the cache settings above are read by a test; `allowBackup` is false in the manifest that `expo prebuild` makes, run in a temporary copy; no `mobile/android` folder is committed, because the build would then use it and no longer app.json (from the APK it is read in H8's own row).

### H7. FamCircle: the app's own calls as a test member
- Needs: H1. famcircle#228 done (two made-up test members on the sample site famcircle.org).
- Delivers: `contract-smoke` extended to all calls of the table, run against https://famcircle.org with the first test member; one like given and taken back, only on the test photo. The event like call is not sent (famcircle#228 makes no event picture); a unit test in H1 covers its address and body.
- Proof: the output on the row, statuses only: every call 200, except the event like, which is not sent; the like count the same before and after.

### H8. FamCircle: the APK
- Needs: H6, H7, famcircle#227 done (page 1 seen by Agla, so that one APK is judged at a time).
- Delivers: as famcircle#226: clean clone of dev, profile preview, version 0.3.0, versionCode above the last one (from app.json: eas.json names no `appVersionSource`). Native libraries were added, so it is a new build and no update of the old one.
- Proof: FINISHED, sha on dev, link with its end date; signing SHA-1 as on famcircle#215; 0 files named .env* in the inspect folder; marker count 0; `allowBackup` false.

### H9. Tail. FamCircle: Agla's phone
- Needs: H8.
- One short message in FamCircle's thread, once, with the APK link and its end date. Install over the old app, do not uninstall. Then press your letter at the top, sign out, and log in again with Google: the app opens on photos. Then, in Hebrew: slide both ways; a group of pictures in full screen (slide past the last one: nothing else moves); a video; a heart; one blog post written in Markdown (the phone's own JavaScript engine is not in the preview); the back gesture from the edge; last, after all three screens were open once, flight mode: each screen shows its last content with the date. These are the points the browser preview cannot prove, the Hebrew direction of the pager first among them.
- Before sending, the message names an entry with several pictures, one with a video and a Markdown post on aglamaz.com, if a lane can know them without a member's login; otherwise it describes them in words, and a kind that does not exist there is left out and named on the row.
- His word per point stands on the row, or "he did not say". What the drawing promised and does not work on the phone is a defect: it reopens the row that promised it, and the tail does not close on it.
- Then the row is released with a --wip naming the wait; General carries it.
- Proof: the tail above. A wish for a change is a new row through Compass.

## Order

H1 -> H2 -> H3, H4, H5 side by side -> H6 -> H8 -> H9. H7 runs beside H2 to H5.

## Contracts

| What | Owner | Read by |
|---|---|---|
| functions and types of H1 in `src/shared` | H1 | H2 to H7, the website |
| the made-up data set and its marker | H2 | H3, H4, H5, H8 |
| Expo token file, allow rules, signing key | as in famcircle#215 | H8 |
| first test member in FamCircle's local env file | famcircle#228 | H7 |

## Agla's acts: 3

1. One approve and Run of the spine, by its tail.
2. Approve and Run of ant_executor#3892 and bob#949, if still open then (asked in 210973).
3. Install and look (H9).

## Outside waits

- famcircle#223 to #227 (page 1): approved; Run was asked in 210410.
- famcircle#228 and custodian#461: approved; they wait for ant_executor#3892 and bob#949, asked in 210973, both still not approved on 2026-12-26. Only H7, and H8 after it, wait for them. They are named in the one ask, so that nothing in the spine waits on an unapproved row once he has approved.
- Mobile: a wait on Agla for a real Android phone exists only in H9; no lane has one.

## What the host must have

Nothing new: the build tools and the token are those of famcircle#215.

## Open points

- O1 CLOSED: the list, a press opens the post (Agla 214555 on the drawing, read so by Compass 214574).
- O2, O3 CLOSED (Mobile 211022): expo-video and expo-image as above; the direction is proved only on the phone (H9).
- O4 CLOSED (2026-12-25): no branch touches the files of H1.
- Compass has no access to this repo (211034); it checks the texts from a message.

## Dry run

Each owner answers in one line per row: "I have all I need" or "missing: X", with what was measured.

| Owner | Rows | Answer |
|---|---|---|
| FamCircle | H1 to H9 | 211246: has all it needs |
| Mobile | H2, H3, H6, H8 as expert | 211062: H2, H3, H6, H8 have all they need; H5 too with the changes of v3; review of v4 (Agla 214555): 214660, yes for all rows with its points a to f, which are in v5 |
| Compass | texts of H1, O1 | 211034: all but H5 have what they need; H5 free since 214574 |
