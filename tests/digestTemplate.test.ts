/**
 * The digest's content rules, each one a correction by Agla on real data in July and August
 * 2026. They were first tested on the old HTML template; the builder is DigestMailTemplates now
 * (famcircle#229). The look itself belongs to the mail library.
 */
import assert from 'node:assert/strict';
import { buildDigestEmail, digestMailInput } from '../src/services/DigestMailTemplates';
import { digestEvent, digestOptions, digestPayload, digestPhoto, ORIGIN, picturesOf } from './helpers/digestFixture';

const sectionsOf = (rest = {}, locale = 'en') => digestMailInput(digestOptions('monthly', locale, rest)).content.sections!;
const itemOf = (entry: ReturnType<typeof digestEvent>, coming: boolean, locale = 'en') =>
  sectionsOf({ digest: digestPayload({ pastEvents: coming ? [] : [entry], comingEvents: coming ? [entry] : [], photos: [] }) }, locale)[0].items![0];

function sectionsInOrder() {
  assert.deepEqual(sectionsOf().map((section) => section.title.replace(/\s/g, ' ')), [
    'What happened: December 25, 2026 – January 1, 2027', 'Coming up in January 2027', 'Coming up in February 2027', 'Recent photos from the family',
  ]);
}

function eventsAndPhotosCarryPictures() {
  const [past, january, february, photos] = sectionsOf();
  assert.equal(past.items![0].picture?.url, 'https://store.example.test/sarah_400x400.jpg');
  assert.equal(january.items![0].picture?.url, 'https://store.example.test/moshe_400x400.jpg', 'the first picture a mail can hold');
  assert.equal(february.items![0].picture, undefined, 'no picture is no broken picture');
  assert.deepEqual(photos.pictures!.map((picture) => picture.alt), ['At the sea', 'A family photo, December 20, 2026']);
}

function descriptionAndDates() {
  const [past, january] = sectionsOf();
  // A memorial day shows the Hebrew date in Hebrew letters beside the other one; other events do not.
  assert.match(past.items![0].text!, /^December 28, 2026 \([א-ת].*\)\nA quiet visit\.$/);
  assert.equal(january.items![0].text, 'January 5, 2027', 'the year of the occurrence shown');
}

function birthdayLabel() {
  assert.equal(itemOf(digestEvent('a', 'birthday', 'אורן', [2027, 0, 5]), true, 'he').title, 'יום ההולדת של אורן');
  assert.equal(itemOf(digestEvent('a', 'birthday', 'מסיבת לילה!', [2027, 0, 5]), true, 'he').title, 'מסיבת לילה!');
}

function buttons() {
  const death = digestEvent('d', 'death', 'Yosef', [2027, 0, 5]);
  const open = digestEvent('d', 'death', 'Yosef', [2027, 0, 5], { isPublic: true });
  const birthday = digestEvent('b', 'birthday', 'Noa', [2027, 0, 5], { isPublic: true });
  assert.deepEqual(itemOf(birthday, true).button, { label: 'Write a blessing', url: `${ORIGIN}/app/blessing/b-page?rt=entry` });
  assert.deepEqual(itemOf(death, true).button, { label: 'Write a few words of memory', url: `${ORIGIN}/app/blessing/d-page?rt=entry` });
  assert.deepEqual(itemOf(open, false).button, { label: 'Open the memorial page', url: `${ORIGIN}/public/memorial/d-page` });
  for (const entry of [death, birthday]) {
    assert.equal(itemOf(entry, false).button, undefined, 'a private page is never linked');
  }
  assert.match(sectionsOf()[0].items![0].picture!.link!, /\/api\/track\/click\/count\?u=.*calendar/, 'its picture opens the calendar');
}

function entryStaysInsideTheCounting() {
  const { button, unsubscribe } = digestMailInput(digestOptions('monthly', 'en')).content;
  const counted = new URL(button!.url);
  assert.equal(counted.pathname, '/api/track/click/count');
  assert.equal(counted.searchParams.get('u'), `${ORIGIN}/app/calendar?rt=entry`);
  assert.equal(unsubscribe!.url, `${ORIGIN}/app/manage-preferences?rt=entry`);
  const uncounted = buildDigestEmail(digestOptions('monthly', 'en', { emailTrackingClickToken: undefined }));
  assert.ok(uncounted.text.includes(`${ORIGIN}/app/calendar?rt=entry`) && !uncounted.html.includes('/api/track/'));
  assert.ok(!uncounted.html.includes('/app/profile'));
}

function greetsTheReader() {
  assert.equal(digestMailInput(digestOptions('monthly', 'he')).content.headline, 'שלום Dana,');
}

function aFullMonthFitsInGmail() {
  // With nothing left out: the size of an ordinary month, not the limit's doing.
  const token = 'x'.repeat(740); // as long as a real signed token
  const events = (count: number, month: number) => Array.from({ length: count }, (_, i) =>
    digestEvent(`event-${month}-${i}`, 'birthday', `Made-up Name ${i}`, [2027, month, i + 1], { photoUrls: ['stored:sea'] }));
  const ids = ['1', '2', '3', '4', '5', '6'];
  const o = digestOptions('monthly', 'he', {
    readOnlyToken: token, emailTrackingClickToken: token, pictures: picturesOf('sea', ...ids),
    digest: digestPayload({ pastEvents: events(5, 0), comingEvents: events(10, 1), photos: ids.map((id) => digestPhoto(id)) }),
  });
  assert.equal(digestMailInput(o).content.sections!.flatMap((section) => section.items ?? []).length, 15);
  assert.ok(Buffer.byteLength(buildDigestEmail(o).html) < 100_000);
}

for (const test of [
  sectionsInOrder, eventsAndPhotosCarryPictures, descriptionAndDates, birthdayLabel, buttons,
  entryStaysInsideTheCounting, greetsTheReader, aFullMonthFitsInGmail,
]) {
  test();
  console.log(`digestTemplate.test: ${test.name} ok`);
}
