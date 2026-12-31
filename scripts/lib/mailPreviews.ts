/**
 * Every mail type of the app in every language, on invented people, links and pictures
 * (famcircle#229, Do 4). It builds inputs only: no database, no setting, no sending.
 */
import type { FamCircleMailInput } from '@/services/AgentsMailRenderer';
import * as account from '@/services/AccountMailTemplates';
import { digestMailInput, digestRehearsalMailInput, type DigestMailOptions } from '@/services/DigestMailTemplates';
import * as family from '@/services/FamilyMailTemplates';
import type { DigestEventWithPhotos } from '@/services/DigestCompilerService';

export const PREVIEW_LOCALES = ['he', 'en', 'tr', 'ar'] as const;
export const PREVIEW_ORIGIN = 'https://family.example.test';
/** Width, height and colour of the invented pictures; the command draws them. */
export const PREVIEW_PICTURES = [
  [400, 267, '#7a9e7e'], [267, 400, '#c08a5b'], [400, 300, '#6d8fb3'], [400, 400, '#b07a9a'], [400, 225, '#8a8f5c'], [300, 400, '#5f8f8f'],
] as const;

const people = {
  he: { site: 'משפחת לוי', reader: 'נועה', author: 'דוד לוי', birthday: 'סבא משה', death: 'סבתא שרה', wedding: 'דן ומירה', title: 'הטיול לגליל', words: 'היינו שם כולם, גם הקטנים.\nיצאנו מוקדם וחזרנו עם שקיעה.', caption: 'כולם על החוף', feedback: 'כדאי להוסיף תמונה מהטיול.', message: 'שלום, אני בת דודה של משה ואשמח להצטרף.' },
  en: { site: 'the Levi family', reader: 'Noa', author: 'David Levi', birthday: 'Grandpa Moshe', death: 'Grandma Sarah', wedding: 'Dan & Mira', title: 'Our trip to the Galilee', words: 'We were all there, the little ones too.\nWe left early and came back with the sunset.', caption: 'Everybody on the beach', feedback: 'Please add a picture from the trip.', message: 'Hello, I am a cousin of Moshe and would love to join.' },
  tr: { site: 'Levi ailesi', reader: 'Elif', author: 'Deniz Levi', birthday: 'Musa Dede', death: 'Sara Nine', wedding: 'Can ve Mira', title: 'Kuzey gezimiz', words: 'Hepimiz oradaydık, küçükler de.\nErken çıktık, gün batımında döndük.', caption: 'Herkes sahilde', feedback: 'Geziden bir fotoğraf ekler misin?', message: 'Merhaba, Musa’nın kuzeniyim ve katılmak isterim.' },
  ar: { site: 'عائلة ليفي', reader: 'ليلى', author: 'داود ليفي', birthday: 'الجد موسى', death: 'الجدة سارة', wedding: 'سامي ومريم', title: 'رحلتنا إلى الجليل', words: 'كنا جميعًا هناك، حتى الصغار.\nخرجنا مبكرًا وعدنا مع الغروب.', caption: 'الجميع على الشاطئ', feedback: 'من فضلك أضف صورة من الرحلة.', message: 'مرحبًا، أنا ابنة عم موسى وأود الانضمام.' },
};

const picture = (n: number) => ({ url: `${PREVIEW_ORIGIN}/pictures/${n + 1}.png`, width: PREVIEW_PICTURES[n][0], height: PREVIEW_PICTURES[n][1] });

export function everyMail(locale: (typeof PREVIEW_LOCALES)[number]): Array<{ name: string; input: FamCircleMailInput }> {
  const p = people[locale];
  const to = 'noa@example.test', outsider = { name: p.author, email: 'visitor@example.test', message: p.message };
  const base = { to, locale, siteName: p.site, siteBaseUrl: PREVIEW_ORIGIN };
  const login = { ...base, fromAddress: 'family@example.test', verificationUrl: `${PREVIEW_ORIGIN}/auth/verify/invented-code` };
  const link = (path: string) => `${PREVIEW_ORIGIN}${path}`;

  const event = (id: string, type: 'birthday' | 'wedding' | 'death', name: string, year: number, month: number, day: number, rest: { photo?: number; words?: string } = {}): DigestEventWithPhotos => ({
    event: { id, siteId: 'invented', ownerId: 'invented', name, type, year, month, day, isAnnual: true, date: null, createdAt: null, description: rest.words },
    photoUrls: rest.photo === undefined ? [] : [`stored-${rest.photo}`], blessingPageSlug: id, blessingPageIsPublic: true,
  });
  const digest = (cadence: 'weekly' | 'monthly', empty = false): DigestMailOptions => ({
    ...base, cadence, recipientName: p.reader, calendarUrl: link('/app/calendar'), galleryUrl: link('/app/photos'), manageUrl: link('/app/manage-preferences'),
    readOnlyToken: 'invented-entry', emailTrackingClickToken: 'invented-counter',
    pictures: new Map(PREVIEW_PICTURES.map((_, n) => [`stored-${n}`, picture(n)])),
    digest: {
      siteId: 'invented',
      pastRange: cadence === 'weekly' ? { startDate: new Date(2027, 1, 26), endDate: new Date(2027, 2, 5) } : { startDate: new Date(2027, 1, 1), endDate: new Date(2027, 1, 28) },
      comingRange: cadence === 'weekly' ? { startDate: new Date(2027, 2, 5), endDate: new Date(2027, 3, 5) } : { startDate: new Date(2027, 2, 1), endDate: new Date(2027, 3, 30) },
      pastEvents: empty ? [] : [event('sarah', 'death', p.death, 2027, 1, 27, { photo: 1, words: p.words })],
      comingEvents: empty ? [] : [event('moshe', 'birthday', p.birthday, 2027, 2, 12, { photo: 3 }), event('dan', 'wedding', p.wedding, 2027, 3, 2)],
      photos: empty ? [] : PREVIEW_PICTURES.map((_, n) => ({
        id: `${n}`, siteId: 'invented', createdBy: 'invented', createdAt: null, deletedAt: null, description: n === 0 ? p.caption : undefined,
        date: { toDate: () => new Date(2027, 1, 20 + n) }, imagesWithDimensions: [{ url: `stored-${n}`, width: 1600, height: 1200 }],
      })) as unknown as DigestMailOptions['digest']['photos'],
    },
  });
  /** More events than a mail can hold, so that the line about the others is seen. */
  const fullMonth = (): DigestMailOptions => {
    const month = digest('monthly'), token = 'invented-entry-'.repeat(50);
    return { ...month, readOnlyToken: token, emailTrackingClickToken: token, digest: { ...month.digest,
      comingEvents: Array.from({ length: 50 }, (_, i) => event(`event-${i}`, 'birthday', `${p.birthday} ${i + 1}`, 2027, 2 + Math.floor(i / 25), 1 + (i % 25), { words: p.words, photo: i % 6 })) } };
  };
  const reminderEvents = [
    { eventId: 'moshe', type: 'birthday' as const, eventName: p.birthday, picture: picture(3) },
    { eventId: 'dan', type: 'wedding' as const, eventName: p.wedding, yearsMarried: 25 },
    { eventId: 'sarah', type: 'death' as const, eventName: p.death, memorialUrl: link('/public/memorial/sarah'), picture: picture(1) },
  ];
  const reminder = { ...base, date: new Date(2027, 2, 12), calendarUrl: link('/app/calendar'), manageLink: link('/manage/invented-code') };

  return [
    ...(['birthday', 'wedding', 'death', 'other'] as const).map((eventType) => ({ name: `blessing-invite-${eventType}`, input: family.honoreeInviteMailInput({ ...base, eventType, honoreeName: p.reader, authorName: p.author, blessingLinkUrl: link('/public/blessing-view/invented-code') }) })),
    ...[false, true].map((monthly) => ({ name: monthly ? 'blog-review-monthly' : 'blog-review', input: family.blogReviewMailInput({ ...base, monthly, postTitle: p.title, reviewUrl: link('/review/invented-code') }) })),
    ...(['approved', 'changes_requested', 'denied'] as const).map((decision) => ({ name: `blog-decision-${decision}`, input: family.blogDecisionMailInput({ ...base, decision, authorName: p.reader, postTitle: p.title, feedback: p.feedback, postUrl: link(decision === 'approved' ? '/app/blog' : '/app/blog/invented/edit') }) })),
    { name: 'digest-weekly', input: digestMailInput(digest('weekly')) },
    { name: 'digest-weekly-empty', input: digestMailInput(digest('weekly', true)) },
    { name: 'digest-monthly', input: digestMailInput(digest('monthly')) },
    { name: 'digest-monthly-full', input: digestMailInput(fullMonth()) },
    { name: 'digest-check', input: digestRehearsalMailInput({ ...digest('weekly'), readOnlyToken: undefined, emailTrackingClickToken: undefined, sendsAt: new Date(Date.UTC(2027, 2, 5, 6)), recipients: [{ email: to, locale, choseLanguage: true }, { email: 'dan@example.test', locale: 'he', choseLanguage: false }] }) },
    ...(['photo', 'blessing', 'post'] as const).map((contentType, n) => ({ name: `tag-${contentType}`, input: family.tagMailInput({ ...base, contentType, firstName: p.reader, taggedByName: p.author, contentLink: link({ photo: '/app/photos', blessing: '/app/blessing/moshe', post: '/app/blog' }[contentType]), ...(contentType === 'post' ? {} : { picture: picture(n) }) }) })),
    { name: 'reminder-one', input: family.inDayMailInput({ ...reminder, events: reminderEvents.slice(0, 1) }) },
    { name: 'reminder-three', input: family.inDayMailInput({ ...reminder, events: reminderEvents }) },
    { name: 'welcome', input: account.welcomeMailInput({ ...base, firstName: p.reader, appUrl: link('/app') }) },
    { name: 'admin-contact-form', input: account.contactFormMailInput({ ...base, ...outsider }) },
    { name: 'admin-pending-member', input: account.pendingMemberMailInput({ ...base, ...outsider, actionUrl: link('/admin/pending-members') }) },
    { name: 'admin-new-member', input: account.newMemberMailInput({ ...base, ...outsider, role: 'member', actionUrl: link('/admin/site-members') }) },
    { name: 'admin-guest-blessing', input: account.guestBlessingMailInput({ ...base, ...outsider, message: p.words, actionUrl: link('/admin') }) },
    { name: 'password-reset', input: account.passwordResetMailInput({ to, locale, fromAddress: login.fromAddress, resetUrl: 'https://login.example.test/reset?code=invented' }) },
    { name: 'invite-verification', input: account.inviteVerificationMailInput(login) },
    { name: 'signup-verification', input: account.signupVerificationMailInput(login) },
  ];
}
