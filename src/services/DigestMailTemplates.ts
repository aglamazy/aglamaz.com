import type { MailItem, MailPicture, MailSection } from 'agents-mail';
import type { AnniversaryEvent } from '@/entities/Anniversary';
import type { DigestCadence } from '@/repositories/DigestSendRepository';
import type { GalleryPhoto } from '@/repositories/GalleryPhotoRepository';
import type { CadenceDigestPayload, DigestEventWithPhotos } from './DigestCompilerService';
import type { MailPictureFile } from './MailPictureService';
import { formatHebrewDisplay } from '@/utils/hebrew';
import { renderFamCircleMail, type FamCircleMailInput } from './AgentsMailRenderer';
import { buildClickTrackingUrl } from './EmailTrackingService';
import {
  familyEventTitle, familyMailGreeting, footerWithContact, footerWithPlatform, resolveFamilyMailLocale, type FamilyMailLocale, type FamilyMailOptions,
} from './FamilyMailTemplates';

/** One section of the mail library holds six pictures. */
const MAX_RECENT_PHOTOS = 6;

/**
 * The HTML of a mail is under 100,000 bytes (rule 4.11): Gmail cuts a larger one off, and the
 * footer and the counting picture with it. The room is for the counting picture, about 1 KB,
 * which the carrier adds afterwards.
 */
const MAX_HTML_BYTES = 100_000 - 3_000;

type Shown = 'both' | 'events' | 'photos' | 'none';

const digestCopy = {
  he: {
    weekly: { subject: (site: string, date: string) => `השבוע ב${site}: ${date}`, lead: 'האירועים של המשפחה, מהשבוע האחרון ועד החודש הקרוב.' },
    monthly: { subject: (site: string, date: string) => `החודש ב${site}: ${date}`, lead: 'האירועים של המשפחה, מהחודש שעבר ועד סוף החודש הבא.' },
    preview: { both: 'מה היה, מה מחכה בהמשך, וכמה תמונות.', events: 'מה היה ומה מחכה בהמשך.', photos: 'כמה תמונות אחרונות מהמשפחה.', none: 'יש מקום לתאריך חדש או לתמונה.' },
    leadPhotos: 'הפעם אין אירועים בלוח, אבל יש כמה תמונות מהמשפחה.', leadNone: 'אין אירועים בלוח המשפחתי בתקופה הזאת.',
    headline: { both: 'מה קרה במשפחה ומה מתקרב', events: 'מה קרה במשפחה ומה מתקרב', photos: 'כמה תמונות מהמשפחה', none: 'הפעם שקט בלוח המשפחתי' },
    bodyComing: 'לאירועים הקרובים אפשר כבר לכתוב ברכה או מילות זיכרון.', bodyPast: 'אפשר לפתוח כל אירוע ולראות את הפרטים שלו.', more: 'יש עוד אירועים בלוח השנה.', bodyNone: 'אפשר להוסיף באתר תאריך חשוב, או תמונה שהמשפחה תשמח לראות.',
    past: (range: string) => `מה היה: ${range}`, month: (month: string) => `אירועים ב${month}`, photos: 'תמונות אחרונות מהמשפחה',
    calendar: 'פתיחת לוח השנה', bless: 'כתיבת ברכה', remember: 'כתיבת מילות זיכרון', memorial: 'דף הזיכרון',
    photoAlt: (date: string) => `תמונה מהמשפחה, ${date}`, manage: 'העדפות המיילים שלך', footer: (site: string) => `נשלח מ${site} כי יש לך חשבון באתר המשפחה.`,
  },
  en: {
    weekly: { subject: (site: string, date: string) => `This week at ${site}: ${date}`, lead: 'Your family’s occasions, from the past week to the month ahead.' },
    monthly: { subject: (site: string, date: string) => `This month at ${site}: ${date}`, lead: 'Your family’s occasions, from last month to the end of next month.' },
    preview: { both: 'What happened, what comes next, and a few photos.', events: 'What happened and what comes next.', photos: 'A few recent photos from the family.', none: 'There is room for a new date or a photo.' },
    leadPhotos: 'The calendar is empty this time, but there are a few family photos.', leadNone: 'There are no occasions on the family calendar for this period.',
    headline: { both: 'What happened in the family, and what is coming', events: 'What happened in the family, and what is coming', photos: 'A few photos from the family', none: 'A quiet time on the family calendar' },
    bodyComing: 'You can already write a blessing or a few words of memory for the coming occasions.', bodyPast: 'Open any occasion to see its details.', more: 'There are more occasions on the calendar.', bodyNone: 'You can add an important date to the site, or a photo the family will love to see.',
    past: (range: string) => `What happened: ${range}`, month: (month: string) => `Coming up in ${month}`, photos: 'Recent photos from the family',
    calendar: 'Open calendar', bless: 'Write a blessing', remember: 'Write a few words of memory', memorial: 'Open the memorial page',
    photoAlt: (date: string) => `A family photo, ${date}`, manage: 'Your mail preferences', footer: (site: string) => `${site} sent this because you have an account on the family site.`,
  },
  tr: {
    weekly: { subject: (site: string, date: string) => `${site}, bu hafta: ${date}`, lead: 'Geçen haftadan önümüzdeki aya kadar ailenin özel günleri.' },
    monthly: { subject: (site: string, date: string) => `${site}, bu ay: ${date}`, lead: 'Geçen aydan gelecek ayın sonuna kadar ailenin özel günleri.' },
    preview: { both: 'Neler oldu, sırada ne var ve birkaç fotoğraf.', events: 'Neler oldu ve sırada ne var.', photos: 'Aileden son birkaç fotoğraf.', none: 'Yeni bir tarih ya da fotoğraf için yer var.' },
    leadPhotos: 'Bu kez takvim boş, ama aileden birkaç fotoğraf var.', leadNone: 'Bu dönem için aile takviminde özel bir gün yok.',
    headline: { both: 'Ailede neler oldu, neler yaklaşıyor', events: 'Ailede neler oldu, neler yaklaşıyor', photos: 'Aileden birkaç fotoğraf', none: 'Aile takviminde sakin bir dönem' },
    bodyComing: 'Yaklaşan günler için şimdiden güzel bir dilek ya da anma sözü yazabilirsin.', bodyPast: 'Ayrıntılarını görmek için istediğin günü açabilirsin.', more: 'Takvimde başka özel günler de var.', bodyNone: 'Siteye önemli bir tarih ya da ailenin görmekten mutlu olacağı bir fotoğraf ekleyebilirsin.',
    past: (range: string) => `Neler oldu: ${range}`, month: (month: string) => `Yaklaşan günler: ${month}`, photos: 'Aileden son fotoğraflar',
    calendar: 'Takvimi aç', bless: 'Bir dilek yaz', remember: 'Anma sözü yaz', memorial: 'Anma sayfasını aç',
    photoAlt: (date: string) => `Aileden bir fotoğraf, ${date}`, manage: 'E-posta tercihlerin', footer: (site: string) => `Aile sitesinde hesabın olduğu için bu e-posta ${site} sitesinden gönderildi.`,
  },
  ar: {
    weekly: { subject: (site: string, date: string) => `هذا الأسبوع في ${site}: ${date}`, lead: 'مناسبات عائلتك، من الأسبوع الماضي حتى الشهر القادم.' },
    monthly: { subject: (site: string, date: string) => `هذا الشهر في ${site}: ${date}`, lead: 'مناسبات عائلتك، من الشهر الماضي حتى نهاية الشهر القادم.' },
    preview: { both: 'ما حدث وما هو قادم وبعض الصور.', events: 'ما حدث وما هو قادم.', photos: 'بعض الصور الأخيرة من العائلة.', none: 'هناك متسع لتاريخ جديد أو صورة.' },
    leadPhotos: 'التقويم فارغ هذه المرة، لكن هناك بعض الصور من العائلة.', leadNone: 'لا توجد مناسبات في تقويم العائلة لهذه الفترة.',
    headline: { both: 'ما حدث في العائلة وما هو قادم', events: 'ما حدث في العائلة وما هو قادم', photos: 'بعض الصور من العائلة', none: 'فترة هادئة في تقويم العائلة' },
    bodyComing: 'يمكنك من الآن كتابة تهنئة أو كلمات للذكرى للمناسبات القادمة.', bodyPast: 'افتح أي مناسبة للاطلاع على تفاصيلها.', more: 'هناك مناسبات أخرى في التقويم.', bodyNone: 'يمكنك إضافة تاريخ مهم إلى الموقع، أو صورة ستسعد العائلة برؤيتها.',
    past: (range: string) => `ما حدث: ${range}`, month: (month: string) => `مناسبات ${month}`, photos: 'صور أخيرة من العائلة',
    calendar: 'فتح التقويم', bless: 'كتابة تهنئة', remember: 'كتابة كلمات للذكرى', memorial: 'فتح صفحة الذكرى',
    photoAlt: (date: string) => `صورة من العائلة، ${date}`, manage: 'تفضيلات رسائلك', footer: (site: string) => `أرسل ${site} هذه الرسالة لأن لديك حسابًا على موقع العائلة.`,
  },
} as const;

export interface DigestMailOptions extends FamilyMailOptions {
  cadence: DigestCadence;
  /** The words the family typed are already in the reader's language (DigestMailService). */
  digest: CadenceDigestPayload;
  /** By the address stored on the site; an address without an entry has no picture in the mail. */
  pictures: ReadonlyMap<string, MailPictureFile>;
  recipientName?: string;
  calendarUrl: string;
  galleryUrl: string;
  /** The preferences page a read-only visitor can open, never /app/profile (famcircle#128). */
  manageUrl: string;
  /** This reader's read-only entry (famcircle#127); left out where there is no reader. */
  readOnlyToken?: string;
  /** This reader's counting token for the calendar links; left out in a preview. */
  emailTrackingClickToken?: string;
}

function withEntry(address: string, token?: string): string {
  if (!token) return address;
  const url = new URL(address);
  url.searchParams.set('rt', token);
  return url.toString();
}

const LONG_DATE = { day: 'numeric', month: 'long', year: 'numeric' } as const;

function eventDate(event: AnniversaryEvent, locale: FamilyMailLocale): string {
  // month/day/year are already those of the occurrence shown, not of the year it was typed in.
  const day = new Date(event.year, event.month, event.day);
  const date = new Intl.DateTimeFormat(locale, LONG_DATE).format(day);
  const hebrew = event.type === 'death' ? formatHebrewDisplay(day) : '';
  return hebrew ? `${date} (${hebrew})` : date;
}

function photoDate(photo: GalleryPhoto, locale: FamilyMailLocale): string {
  const date = photo.date?.toDate ? photo.date.toDate() : new Date(photo.date as unknown as string);
  return new Intl.DateTimeFormat(locale, LONG_DATE).format(date);
}

/** A name that already is the title of a party stands as it is. */
const PARTY_TITLE = /מסיב|חגיג|יום.?הולדת|party|celebration|birthday/i;

function eventTitle(event: AnniversaryEvent, locale: FamilyMailLocale): string {
  if (event.type === 'birthday' && PARTY_TITLE.test(event.name)) return event.name;
  return familyEventTitle(locale, event.type, event.name);
}

function groupByMonth(entries: DigestEventWithPhotos[]): DigestEventWithPhotos[][] {
  const groups: DigestEventWithPhotos[][] = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && last[0].event.month === entry.event.month && last[0].event.year === entry.event.year) last.push(entry);
    else groups.push([entry]);
  }
  return groups;
}

/**
 * The first number of events left out with which the mail fits. The last of the coming ones go
 * first, then the oldest of the past. A mail that fits is built as if there were no limit.
 */
function leaveOutUntilItFits(o: DigestMailOptions, build: (o: DigestMailOptions, more: boolean) => FamCircleMailInput) {
  const { pastEvents, comingEvents } = o.digest;
  const without = (count: number): DigestMailOptions => ({
    ...o,
    digest: {
      ...o.digest,
      comingEvents: comingEvents.slice(0, Math.max(0, comingEvents.length - count)),
      pastEvents: pastEvents.slice(Math.max(0, count - comingEvents.length)),
    },
  });
  const fits = (count: number) =>
    Buffer.byteLength(renderFamCircleMail(build(without(count), count > 0)).html) <= MAX_HTML_BYTES;
  let low = 0, high = pastEvents.length + comingEvents.length;
  if (fits(0)) return { options: o, more: false };
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (fits(middle)) high = middle;
    else low = middle;
  }
  return { options: without(high), more: true };
}

export function digestMailInput(o: DigestMailOptions): FamCircleMailInput {
  const { options, more } = leaveOutUntilItFits(o, wholeDigestInput);
  return wholeDigestInput(options, more);
}

/** `more`: events were left out, so the mail says that the calendar has them. */
function wholeDigestInput(o: DigestMailOptions, more: boolean): FamCircleMailInput {
  const locale = resolveFamilyMailLocale(o.locale);
  const t = digestCopy[locale];
  const { digest } = o;
  const origin = new URL(o.calendarUrl).origin;
  const calendarEntry = withEntry(o.calendarUrl, o.readOnlyToken);
  // Counting goes around the entry link: the address it leads on to must still hold the entry.
  const calendarUrl = o.emailTrackingClickToken
    ? buildClickTrackingUrl(origin, o.emailTrackingClickToken, calendarEntry)
    : calendarEntry;
  const galleryUrl = withEntry(o.galleryUrl, o.readOnlyToken);

  /**
   * A button only where the event has a page of its own. The library prints a button's address
   * three times, and with the entry and the counting in it an address is 700 to 1700 signs: a
   * calendar button on every event took a mail of 15 events over the size Gmail shows (102 KB).
   * The calendar has the mail's main button.
   */
  const buttonFor = ({ event, blessingPageSlug, blessingPageIsPublic }: DigestEventWithPhotos, coming: boolean) => {
    if (coming && blessingPageSlug) {
      return {
        label: event.type === 'death' ? t.remember : t.bless,
        url: withEntry(`${origin}/app/blessing/${blessingPageSlug}`, o.readOnlyToken),
      };
    }
    // Only a public memorial page may be linked (famcircle#81).
    if (event.type === 'death' && blessingPageSlug && blessingPageIsPublic) {
      return { label: t.memorial, url: `${origin}/public/memorial/${blessingPageSlug}` };
    }
    return undefined;
  };
  const itemFor = (entry: DigestEventWithPhotos, coming: boolean): MailItem => {
    const title = eventTitle(entry.event, locale);
    const button = buttonFor(entry, coming);
    const file = entry.photoUrls.map((url) => o.pictures.get(url)).find((found) => found !== undefined);
    const description = entry.event.description?.trim();
    const date = eventDate(entry.event, locale);
    return {
      title,
      text: description ? `${date}\n${description}` : date,
      ...(file ? { picture: { ...file, alt: title, link: button?.url ?? calendarUrl } } : {}),
      ...(button ? { button } : {}),
    };
  };
  const photos: MailPicture[] = digest.photos.flatMap((photo) => {
    const file = o.pictures.get(photo.imagesWithDimensions?.[0]?.url);
    const caption = (photo as GalleryPhoto & { description?: string }).description?.trim();
    return file ? [{ ...file, alt: caption || t.photoAlt(photoDate(photo, locale)), link: galleryUrl }] : [];
  }).slice(0, MAX_RECENT_PHOTOS);

  const range = new Intl.DateTimeFormat(locale, LONG_DATE).formatRange(digest.pastRange.startDate, digest.pastRange.endDate);
  const monthYear = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });
  const sections: MailSection[] = [
    ...(digest.pastEvents.length ? [{ title: t.past(range), items: digest.pastEvents.map((entry) => itemFor(entry, false)) }] : []),
    ...groupByMonth(digest.comingEvents).map((entries) => ({
      title: t.month(monthYear.format(new Date(entries[0].event.year, entries[0].event.month, 1))),
      items: entries.map((entry) => itemFor(entry, true)),
    })),
    ...(photos.length ? [{ title: t.photos, pictures: photos }] : []),
  ];

  const hasEvents = more || digest.pastEvents.length + digest.comingEvents.length > 0;
  const shown: Shown = hasEvents ? (photos.length ? 'both' : 'events') : (photos.length ? 'photos' : 'none');
  // The coming range starts on the day (weekly) or in the month (monthly) the digest is about.
  const about = (o.cadence === 'weekly' ? new Intl.DateTimeFormat(locale, LONG_DATE) : monthYear).format(digest.comingRange.startDate);

  return {
    to: o.to, locale, siteName: o.siteName, siteBaseUrl: o.siteBaseUrl, kind: 'report',
    subject: t[o.cadence].subject(o.siteName, about),
    content: {
      preview: t.preview[shown],
      headline: t.headline[shown],
      lead: hasEvents ? t[o.cadence].lead : shown === 'photos' ? t.leadPhotos : t.leadNone,
      body: [familyMailGreeting(locale, o.recipientName), digest.comingEvents.length ? t.bodyComing : hasEvents ? t.bodyPast : t.bodyNone, ...(more ? [t.more] : [])],
      button: { label: t.calendar, url: calendarUrl },
      ...(sections.length ? { sections } : {}),
      unsubscribe: { label: t.manage, url: withEntry(o.manageUrl, o.readOnlyToken) },
      footer: footerWithContact(t.footer(o.siteName), locale, o.siteBaseUrl),
    },
  };
}
export function buildDigestEmail(o: DigestMailOptions) { return renderFamCircleMail(digestMailInput(o)); }

const rehearsalCopy = {
  he: { subject: (subject: string) => `לבדיקה: ${subject}`, scheduled: (when: string) => `זו בדיקה. המייל עצמו יישלח לבני המשפחה ב־${when}.`, now: 'זו בדיקה. כך ייראה המייל אם יישלח עכשיו.', fix: 'אם משהו לא נכון, אפשר לתקן אותו באתר לפני השליחה. בני המשפחה לא קיבלו את הבדיקה הזאת.', who: 'מי יקבלו את המייל', group: (language: string, own: boolean, count: number) => `${language}: ${count} (${own ? 'השפה שבחרו' : 'שפת האתר'})`, nobody: 'כרגע אף אחד לא בחר לקבל אותו', languages: { he: 'עברית', en: 'אנגלית', tr: 'טורקית', ar: 'ערבית' } },
  en: { subject: (subject: string) => `To check: ${subject}`, scheduled: (when: string) => `This is a check. The mail itself goes to the family on ${when}.`, now: 'This is a check. The mail would look like this if it were sent now.', fix: 'If something is wrong, you can correct it on the site before the mail goes out. The family did not get this check.', who: 'Who will get the mail', group: (language: string, own: boolean, count: number) => `${language}: ${count} (${own ? 'the language they chose' : 'the site’s language'})`, nobody: 'Nobody has chosen to get it right now', languages: { he: 'Hebrew', en: 'English', tr: 'Turkish', ar: 'Arabic' } },
  tr: { subject: (subject: string) => `Kontrol için: ${subject}`, scheduled: (when: string) => `Bu bir kontrol. E-postanın kendisi aileye şu tarihte gidecek: ${when}.`, now: 'Bu bir kontrol. E-posta şimdi gönderilseydi böyle görünürdü.', fix: 'Yanlış bir şey varsa, e-posta gitmeden önce sitede düzeltebilirsin. Aile bu kontrolü almadı.', who: 'E-postayı kimler alacak', group: (language: string, own: boolean, count: number) => `${language}: ${count} (${own ? 'kendi seçtikleri dil' : 'sitenin dili'})`, nobody: 'Şu anda almayı seçen kimse yok', languages: { he: 'İbranice', en: 'İngilizce', tr: 'Türkçe', ar: 'Arapça' } },
  ar: { subject: (subject: string) => `للمراجعة: ${subject}`, scheduled: (when: string) => `هذه مراجعة. ستُرسل الرسالة نفسها إلى العائلة في ${when}.`, now: 'هذه مراجعة. هكذا ستبدو الرسالة لو أُرسلت الآن.', fix: 'إذا كان هناك خطأ، يمكنك تصحيحه على الموقع قبل الإرسال. لم تتلقَّ العائلة هذه المراجعة.', who: 'من سيتلقى الرسالة', group: (language: string, own: boolean, count: number) => `${language}: ${count} (${own ? 'اللغة التي اختاروها' : 'لغة الموقع'})`, nobody: 'لم يختر أحد تلقيها حاليًا', languages: { he: 'العبرية', en: 'الإنجليزية', tr: 'التركية', ar: 'العربية' } },
} as const;

export interface DigestRehearsalOptions extends DigestMailOptions {
  /** When the real mail goes out; null = "as if it were sent now". */
  sendsAt: Date | null;
  recipients: Array<{ email: string; locale: string; choseLanguage: boolean }>;
}

/** As long as a real entry or counting token (703 to 743 signs, by the length of the ids). */
const TOKEN_ROOM = 'x'.repeat(745);

/**
 * The admin's check: the digest as the family gets it, with one note and one section after it.
 * It has no personal links and so would hold more events than the real mail; it is measured with
 * them, so that the admin sees the same events as the readers. Names and tokens differ in length,
 * so in a digest that is just at the limit one reader may still have one event more or less.
 */
export function digestRehearsalMailInput(o: DigestRehearsalOptions): FamCircleMailInput {
  const real = leaveOutUntilItFits({ ...o, readOnlyToken: TOKEN_ROOM, emailTrackingClickToken: TOKEN_ROOM }, wholeDigestInput);
  const shown = { ...o, digest: real.options.digest };
  // The list of readers has no upper end; only a very long one takes further events away.
  const { options, more } = leaveOutUntilItFits(shown, (part, left) => withRehearsalNote(wholeDigestInput(part, left), o));
  return withRehearsalNote(wholeDigestInput(options, real.more || more), o);
}

function withRehearsalNote(mail: FamCircleMailInput, o: DigestRehearsalOptions): FamCircleMailInput {
  const locale = resolveFamilyMailLocale(o.locale);
  const t = rehearsalCopy[locale];
  const groups = new Map<string, string[]>();
  for (const { email, locale: language, choseLanguage } of o.recipients) {
    const key = `${resolveFamilyMailLocale(language)}:${choseLanguage}`;
    groups.set(key, [...(groups.get(key) ?? []), email]);
  }
  const items = [...groups].map(([key, emails]) => {
    const [language, own] = key.split(':') as [FamilyMailLocale, string];
    return { title: t.group(t.languages[language], own === 'true', emails.length), text: emails.join('\n') };
  });
  const when = o.sendsAt
    && `${new Intl.DateTimeFormat(locale, { ...LONG_DATE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }).format(o.sendsAt)} UTC`;
  return {
    ...mail,
    subject: t.subject(mail.subject),
    content: {
      ...mail.content,
      sections: [...(mail.content.sections ?? []), { title: t.who, items: items.length ? items : [{ title: t.nobody }] }],
      footer: footerWithPlatform(digestCopy[locale].footer(o.siteName), locale),
      notice: `${when ? t.scheduled(when) : t.now}\n${t.fix}`,
    },
  };
}
export function buildDigestRehearsalEmail(o: DigestRehearsalOptions) { return renderFamCircleMail(digestRehearsalMailInput(o)); }
