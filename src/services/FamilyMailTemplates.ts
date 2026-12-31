import type { AnniversaryType } from '@/entities/Anniversary';
import type { MailContent } from 'agents-mail';
import type { MailPictureFile } from './MailPictureService';
import { PLATFORM_CONTACT_ADDRESS } from '@/constants/platformContact';
import { renderFamCircleMail, type FamCircleMailInput } from './AgentsMailRenderer';

export type FamilyMailLocale = 'he' | 'en' | 'tr' | 'ar';
/** Piece 2 policy: preserve the existing Hebrew default for missing/unknown locales. */
export function resolveFamilyMailLocale(locale?: string): FamilyMailLocale {
  const language = locale?.split('-')[0].toLowerCase();
  return language === 'en' || language === 'tr' || language === 'ar' || language === 'he' ? language : 'he';
}
export interface FamilyMailOptions {
  to: string;
  locale?: string;
  siteName: string;
  siteBaseUrl: string;
}

/**
 * A name was typed by the person who signed up, maybe with somebody else's address. A mail greets
 * by name only when it can be one: letters of any language and their marks, space, hyphen,
 * apostrophe (' and ’), geresh and gershayim. No link or address can be written with these
 * (Shuki 246834).
 */
function nameToGreet(typed?: string): string | undefined {
  return typed && /^[\p{L}\p{M} '’\u05F3\u05F4-]+$/u.test(typed) && /\p{L}/u.test(typed) ? typed : undefined;
}

const contactLine = {
  he: 'יש שאלה? אפשר לכתוב למי שמנהלים את האתר:',
  en: 'Questions? Write to the people who run the site:',
  tr: 'Sorun mu var? Siteyi yönetenlere yazabilirsin:',
  ar: 'لديك سؤال؟ اكتب إلى القائمين على الموقع:',
} as const;
/** The footer, and under it how to reach a person: the site's contact page, open without a login (rule 2.10). */
export function footerWithContact(footer: string, locale: FamilyMailLocale, siteBaseUrl: string): string {
  return `${footer}\n${contactLine[locale]} ${siteBaseUrl.replace(/\/$/, '')}/${locale}/contact`;
}

const platformLine = {
  he: (address: string) => `יש שאלה? אפשר לכתוב לכתובת ${address}.`,
  en: (address: string) => `Questions? Write to ${address}.`,
  tr: (address: string) => `Sorun mu var? ${address} adresine yazabilirsin.`,
  ar: (address: string) => `لديك سؤال؟ اكتب إلى ${address}.`,
} as const;
/** For an admin, who is the site's contact, and for a mail without a site: FamCircle's own address, once there is one. */
export function footerWithPlatform(footer: string, locale: FamilyMailLocale, address = PLATFORM_CONTACT_ADDRESS): string {
  return address ? `${footer}\n${platformLine[locale](address)}` : footer;
}

const common = {
  he: { waiting: 'ממתין לך', done: 'פורסם', stopped: 'לא אושר', feedback: 'משוב ממנהל/ת האתר', calendar: 'פתיחת לוח השנה', manage: 'העדפות התזכורות שלך', greeting: (name?: string) => name ? `שלום ${name},` : 'שלום,', events: { birthday: 'פתיחת יום ההולדת', wedding: 'פתיחת יום הנישואים', death: 'פתיחת יום הזיכרון', other: 'פתיחת האירוע' } },
  en: { waiting: 'Waiting for you', done: 'Published', stopped: 'Not approved', feedback: 'Feedback from your site admin', calendar: 'Open calendar', manage: 'Your reminder preferences', greeting: (name?: string) => name ? `Hi ${name},` : 'Hi,', events: { birthday: 'Open the birthday', wedding: 'Open the wedding anniversary', death: 'Open the memorial day', other: 'Open the event' } },
  tr: { waiting: 'Seni bekliyor', done: 'Yayımlandı', stopped: 'Onaylanmadı', feedback: 'Site yöneticinin notu', calendar: 'Takvimi aç', manage: 'Hatırlatıcı tercihlerin', greeting: (name?: string) => name ? `Merhaba ${name},` : 'Merhaba,', events: { birthday: 'Doğum gününü aç', wedding: 'Evlilik yıldönümünü aç', death: 'Anma gününü aç', other: 'Etkinliği aç' } },
  ar: { waiting: 'بانتظارك', done: 'تم النشر', stopped: 'لم تتم الموافقة', feedback: 'ملاحظات من مسؤول الموقع', calendar: 'فتح التقويم', manage: 'تفضيلات التذكير', greeting: (name?: string) => name ? `مرحبًا ${name}،` : 'مرحبًا،', events: { birthday: 'فتح عيد الميلاد', wedding: 'فتح ذكرى الزواج', death: 'فتح يوم الذكرى', other: 'فتح المناسبة' } },
} as const;

function quote(label: string, text?: string) {
  return text?.trim() ? [{ label, text }] : [];
}
function input(options: FamilyMailOptions, subject: string, kind: FamCircleMailInput['kind'], content: MailContent, state?: string, reader: 'member' | 'admin' = 'member'): FamCircleMailInput {
  const locale = resolveFamilyMailLocale(options.locale);
  return {
    ...options, locale, subject, kind, ...(state ? { state } : {}),
    content: {
      ...content,
      footer: reader === 'admin' ? footerWithPlatform(content.footer, locale) : footerWithContact(content.footer, locale, options.siteBaseUrl),
    },
  };
}

const inviteCopy = {
  he: { occasion: { birthday: 'ליום ההולדת שלך', wedding: 'ליום הנישואים שלך', death: 'לזכר יקיריך', other: '' }, headline: (occasion: string) => `המשפחה כתבה לך ברכות${occasion}`, subject: (site: string, occasion: string) => `המשפחה כתבה לך ברכות${occasion} ב${site}`, lead: (author: string, occasion: string) => `${author} ובני המשפחה כתבו לך ברכות${occasion}.`, preview: 'הברכות מחכות לך בקישור פרטי לקריאה.', body: 'אפשר לקרוא את הברכות בלי להיכנס לחשבון. הקישור לקריאה בלבד ותקף ל־48 שעות.', button: 'קריאת הברכות שלך', footer: (site: string) => `נשלח מ${site} כי בן או בת משפחה הזמינו אותך לקרוא את הברכות.` },
  en: { occasion: { birthday: 'for your birthday', wedding: 'for your wedding anniversary', death: 'in memory of your loved ones', other: '' }, headline: (occasion: string) => `Your family wrote you blessings${occasion}`, subject: (site: string, occasion: string) => `${site}: your family wrote you blessings${occasion}`, lead: (author: string, occasion: string) => `${author} and the family wrote you blessings${occasion}.`, preview: 'Your blessings are waiting at your private reading link.', body: 'You can read the blessings without signing in. The link is read-only and works for 48 hours.', button: 'Read your blessings', footer: (site: string) => `${site} sent this because a family member invited you to read their blessings.` },
  tr: { occasion: { birthday: 'doğum günün için', wedding: 'evlilik yıldönümün için', death: 'sevdiklerinin anısına', other: '' }, headline: (occasion: string) => `Ailen sana${occasion} güzel dilekler yazdı`, subject: (site: string, occasion: string) => `Ailen ${site} sitesinde${occasion} güzel dilekler yazdı`, lead: (author: string, occasion: string) => `${author} ve ailen${occasion} güzel dilekler yazdı.`, preview: 'Dilekler özel okuma bağlantında seni bekliyor.', body: 'Dilekleri giriş yapmadan okuyabilirsin. Bağlantı yalnızca okumak içindir ve 48 saat geçerlidir.', button: 'Dilekleri oku', footer: (site: string) => `Bir aile üyesi seni dilekleri okumaya davet ettiği için bu e-posta ${site} sitesinden gönderildi.` },
  ar: { occasion: { birthday: 'بعيد ميلادك', wedding: 'بذكرى زواجك', death: 'في ذكرى أحبائك', other: '' }, headline: (occasion: string) => `كتبت لك عائلتك رسائل${occasion}`, subject: (site: string, occasion: string) => `كتبت لك عائلتك رسائل${occasion} على ${site}`, lead: (author: string, occasion: string) => `${author} والعائلة كتبوا لك رسائل${occasion}.`, preview: 'رسائل العائلة بانتظارك عبر رابط القراءة الخاص.', body: 'يمكنك قراءة الرسائل دون تسجيل الدخول. الرابط للقراءة فقط وصالح لمدة 48 ساعة.', button: 'قراءة الرسائل', footer: (site: string) => `أرسل ${site} هذه الرسالة لأن أحد أفراد العائلة دعاك لقراءة رسائلهم.` },
} as const;
export interface HonoreeMailOptions extends FamilyMailOptions {
  honoreeName: string; authorName: string; eventType: AnniversaryType; blessingLinkUrl: string;
}
export function honoreeInviteMailInput(o: HonoreeMailOptions): FamCircleMailInput {
  const l = resolveFamilyMailLocale(o.locale), c = common[l], t = inviteCopy[l];
  const occasion = t.occasion[o.eventType] ? ` ${t.occasion[o.eventType]}` : '';
  return input(o, t.subject(o.siteName, occasion), 'request', {
    preview: t.preview, headline: t.headline(occasion), lead: t.lead(o.authorName, occasion), body: [familyMailGreeting(l, o.honoreeName), t.body],
    button: { label: t.button, url: o.blessingLinkUrl }, footer: t.footer(o.siteName),
  }, c.waiting);
}
export function buildHonoreeInviteEmail(o: HonoreeMailOptions) { return renderFamCircleMail(honoreeInviteMailInput(o)); }

const reviewCopy = {
  he: { subject: 'פוסט מחכה לבדיקה שלך', monthlySubject: 'טיוטת החודש מחכה לבדיקה שלך', preview: 'הפוסט יפורסם רק אחרי האישור שלך.', headline: 'יש פוסט חדש לקריאה', monthlyHeadline: 'טיוטת החודש מוכנה לקריאה', lead: (title: string) => `הפוסט ״${title}״ מחכה לקריאה ולאישור שלך.`, monthlyLead: (title: string) => `הטיוטה ״${title}״ נכתבה מתוך הפעילות המשפחתית של החודש.`, body: 'אפשר לקרוא את הטיוטה, לאשר אותה, לבקש שינויים או להחליט שלא לפרסם.', button: 'קריאת הטיוטה', footer: (site: string) => `נשלח מ${site} כי את/ה מנהל/ת אתר המשפחה.` },
  en: { subject: 'A post is waiting for your review', monthlySubject: 'This month’s draft is waiting for your review', preview: 'The post will be published only after you approve it.', headline: 'A new post is ready to read', monthlyHeadline: 'This month’s draft is ready to read', lead: (title: string) => `The post “${title}” is waiting for you to read and approve it.`, monthlyLead: (title: string) => `The draft “${title}” was written from this month’s family activity.`, body: 'Read the draft, then approve it, ask for changes or choose not to publish it.', button: 'Read the draft', footer: (site: string) => `${site} sent this because you are an admin of the family site.` },
  tr: { subject: 'Bir yazı incelemeni bekliyor', monthlySubject: 'Bu ayın taslağı incelemeni bekliyor', preview: 'Yazı ancak sen onayladıktan sonra yayımlanacak.', headline: 'Yeni bir yazı okunmaya hazır', monthlyHeadline: 'Bu ayın taslağı okunmaya hazır', lead: (title: string) => `“${title}” yazısı okumanı ve onayını bekliyor.`, monthlyLead: (title: string) => `“${title}” taslağı bu ayki aile etkinliklerinden hazırlandı.`, body: 'Taslağı okuyup onaylayabilir, değişiklik isteyebilir veya yayımlamamayı seçebilirsin.', button: 'Taslağı oku', footer: (site: string) => `Aile sitesinin yöneticisi olduğun için bu e-posta ${site} sitesinden gönderildi.` },
  ar: { subject: 'تدوينة بانتظار مراجعتك', monthlySubject: 'مسودة هذا الشهر بانتظار مراجعتك', preview: 'لن تُنشر التدوينة إلا بعد موافقتك.', headline: 'تدوينة جديدة جاهزة للقراءة', monthlyHeadline: 'مسودة هذا الشهر جاهزة للقراءة', lead: (title: string) => `التدوينة «${title}» بانتظار قراءتك وموافقتك.`, monthlyLead: (title: string) => `كُتبت المسودة «${title}» من نشاط العائلة هذا الشهر.`, body: 'اقرأ المسودة، ثم وافق عليها أو اطلب تغييرات أو اختر عدم نشرها.', button: 'قراءة المسودة', footer: (site: string) => `أرسل ${site} هذه الرسالة لأنك مسؤول موقع العائلة.` },
} as const;
export interface BlogReviewMailOptions extends FamilyMailOptions { postTitle: string; reviewUrl: string; monthly: boolean }
export function blogReviewMailInput(o: BlogReviewMailOptions): FamCircleMailInput {
  const l = resolveFamilyMailLocale(o.locale), c = common[l], t = reviewCopy[l];
  return input(o, `${o.siteName}: ${o.monthly ? t.monthlySubject : t.subject}`, 'request', {
    preview: t.preview, headline: o.monthly ? t.monthlyHeadline : t.headline,
    lead: o.monthly ? t.monthlyLead(o.postTitle) : t.lead(o.postTitle), body: [t.body],
    button: { label: t.button, url: o.reviewUrl }, footer: t.footer(o.siteName),
  }, c.waiting, 'admin');
}
export function buildBlogReviewEmail(o: BlogReviewMailOptions) { return renderFamCircleMail(blogReviewMailInput(o)); }

const decisionCopy = {
  he: { approved: { subject: 'הפוסט שלך פורסם', lead: (title?: string) => `הפוסט שלך${title ? ` ״${title}״` : ''} אושר ופורסם.`, body: 'אפשר לקרוא אותו באתר המשפחה, יחד עם שאר הפוסטים.' }, changes_requested: { subject: 'יש בקשה לשינויים בפוסט שלך', lead: (title?: string) => `מנהל/ת האתר ביקש/ה שינויים בפוסט שלך${title ? ` ״${title}״` : ''}.`, body: 'אפשר לקרוא את המשוב, לערוך את הפוסט ולשלוח אותו שוב לבדיקה.' }, denied: { subject: 'הפוסט שלך לא אושר', lead: (title?: string) => `מנהל/ת האתר החליט/ה לא לפרסם את הפוסט שלך${title ? ` ״${title}״` : ''}.`, body: 'אפשר לערוך את הפוסט ולנסות כיוון אחר.' }, preview: 'הפוסט והחלטת מנהל/ת האתר מחכים לך באתר המשפחה.', read: 'קריאה באתר', button: 'פתיחת הפוסט שלך', footer: (site: string) => `נשלח מ${site} כי כתבת את הפוסט שנבדק.` },
  en: { approved: { subject: 'Your post was published', lead: (title?: string) => `Your post${title ? ` “${title}”` : ''} was approved and published.`, body: 'You can read it on the family site, together with the other posts.' }, changes_requested: { subject: 'Your post needs some changes', lead: (title?: string) => `Your site admin asked for changes to your post${title ? ` “${title}”` : ''}.`, body: 'Read the feedback, edit your post and send it for review again.' }, denied: { subject: 'Your post was not approved', lead: (title?: string) => `Your site admin chose not to publish your post${title ? ` “${title}”` : ''}.`, body: 'You can edit your post and try a different approach.' }, preview: 'Your post and your site admin’s decision are on the family site.', read: 'Read it on the site', button: 'Open your post', footer: (site: string) => `${site} sent this because you wrote the reviewed post.` },
  tr: { approved: { subject: 'Yazın yayımlandı', lead: (title?: string) => `${title ? `“${title}” y` : 'Y'}azın onaylandı ve yayımlandı.`, body: 'Yazını aile sitesinde, diğer yazılarla birlikte okuyabilirsin.' }, changes_requested: { subject: 'Yazında birkaç değişiklik istendi', lead: (title?: string) => `Site yöneticin ${title ? `“${title}” ` : ''}yazında değişiklik istedi.`, body: 'Notu okuyup yazını düzenleyebilir ve yeniden incelemeye gönderebilirsin.' }, denied: { subject: 'Yazın onaylanmadı', lead: (title?: string) => `Site yöneticin ${title ? `“${title}” ` : ''}yazını yayımlamamayı seçti.`, body: 'Yazını düzenleyip farklı bir yaklaşım deneyebilirsin.' }, preview: 'Yazın ve site yöneticinin kararı aile sitesinde.', read: 'Sitede oku', button: 'Yazını aç', footer: (site: string) => `İncelenen yazıyı sen yazdığın için bu e-posta ${site} sitesinden gönderildi.` },
  ar: { approved: { subject: 'نُشرت تدوينتك', lead: (title?: string) => `تمت الموافقة على تدوينتك${title ? ` «${title}»` : ''} ونشرها.`, body: 'يمكنك قراءتها على موقع العائلة، مع بقية التدوينات.' }, changes_requested: { subject: 'طُلبت بعض التغييرات على تدوينتك', lead: (title?: string) => `طلب مسؤول الموقع تغييرات على تدوينتك${title ? ` «${title}»` : ''}.`, body: 'اقرأ الملاحظات وعدّل التدوينة ثم أرسلها للمراجعة مرة أخرى.' }, denied: { subject: 'لم تتم الموافقة على تدوينتك', lead: (title?: string) => `اختار مسؤول الموقع عدم نشر تدوينتك${title ? ` «${title}»` : ''}.`, body: 'يمكنك تعديل التدوينة وتجربة فكرة أخرى.' }, preview: 'تدوينتك وقرار مسؤول الموقع بانتظارك على موقع العائلة.', read: 'قراءتها على الموقع', button: 'فتح تدوينتك', footer: (site: string) => `أرسل ${site} هذه الرسالة لأنك كتبت التدوينة التي تمت مراجعتها.` },
} as const;
export interface BlogDecisionMailOptions extends FamilyMailOptions { authorName?: string; postTitle?: string; decision: 'approved' | 'changes_requested' | 'denied'; feedback?: string; postUrl: string }
export function blogDecisionMailInput(o: BlogDecisionMailOptions): FamCircleMailInput {
  const l = resolveFamilyMailLocale(o.locale), c = common[l], t = decisionCopy[l], copy = t[o.decision];
  const quoted = o.decision === 'approved' ? [] : quote(c.feedback, o.feedback);
  return input(o, copy.subject, o.decision === 'approved' ? 'done' : 'request', {
    preview: t.preview, headline: copy.subject, lead: copy.lead(o.postTitle), body: [familyMailGreeting(l, o.authorName), copy.body],
    ...(quoted.length ? { quoted } : {}), button: { label: o.decision === 'approved' ? t.read : t.button, url: o.postUrl }, footer: t.footer(o.siteName),
  }, o.decision === 'approved' ? c.done : o.decision === 'denied' ? c.stopped : c.waiting);
}
export function buildBlogDecisionEmail(o: BlogDecisionMailOptions) { return renderFamCircleMail(blogDecisionMailInput(o)); }

export type TaggedContentType = 'blessing' | 'photo' | 'post';
const tagCopy = {
  he: { headline: (type: string) => `תייגו אותך ב${type}`, title: (name: string, type: string) => `${name} תייג/ה אותך ב${type}`, photo: 'התמונה שבתיוג', preview: 'יש תיוג חדש שלך באתר המשפחה.', body: 'אפשר לפתוח את התיוג ולראות מה המשפחה שיתפה.', button: 'צפייה בתיוג', footer: (site: string) => `נשלח מ${site} כי בן או בת משפחה תייגו אותך.`, types: { blessing: 'ברכה', photo: 'תמונה', post: 'פוסט' } },
  en: { headline: (type: string) => `You were tagged in a ${type}`, title: (name: string, type: string) => `${name} tagged you in a ${type}`, photo: 'The picture in the tag', preview: 'You have a new tag on your family site.', body: 'Open the tag to see what your family shared.', button: 'View the tag', footer: (site: string) => `${site} sent this because a family member tagged you.`, types: { blessing: 'blessing', photo: 'photo', post: 'post' } },
  tr: { headline: (type: string) => `Bir ${type} etiketlendin`, title: (name: string, type: string) => `${name} seni bir ${type} etiketledi`, photo: 'Etiketteki fotoğraf', preview: 'Aile sitende yeni bir etiketin var.', body: 'Ailenin ne paylaştığını görmek için etiketi açabilirsin.', button: 'Etiketi gör', footer: (site: string) => `Bir aile üyesi seni etiketlediği için bu e-posta ${site} sitesinden gönderildi.`, types: { blessing: 'tebrikte', photo: 'fotoğrafta', post: 'yazıda' } },
  ar: { headline: (type: string) => `تمت الإشارة إليك في ${type}`, title: (name: string, type: string) => `أشار إليك ${name} في ${type}`, photo: 'الصورة التي في الإشارة', preview: 'هناك إشارة جديدة إليك على موقع العائلة.', body: 'افتح الإشارة لترى ما شاركته عائلتك.', button: 'عرض الإشارة', footer: (site: string) => `أرسل ${site} هذه الرسالة لأن أحد أفراد العائلة أشار إليك.`, types: { blessing: 'تهنئة', photo: 'صورة', post: 'تدوينة' } },
} as const;
export interface TagMailOptions extends FamilyMailOptions { firstName: string; taggedByName: string; contentType: TaggedContentType; contentLink: string; picture?: MailPictureFile }
export function tagMailInput(o: TagMailOptions): FamCircleMailInput {
  const l = resolveFamilyMailLocale(o.locale), t = tagCopy[l];
  const title = t.title(o.taggedByName, t.types[o.contentType]);
  return input(o, title, 'report', {
    preview: t.preview, headline: t.headline(t.types[o.contentType]), lead: `${title}.`, body: [familyMailGreeting(l, o.firstName), t.body],
    ...(o.picture ? { pictures: [{ ...o.picture, alt: t.photo, link: o.contentLink }] } : {}),
    button: { label: t.button, url: o.contentLink }, footer: t.footer(o.siteName),
  });
}
export function buildTagNotificationEmail(o: TagMailOptions) { return renderFamCircleMail(tagMailInput(o)); }

export interface InDayEventItem { eventId: string; type: AnniversaryType; eventName: string; yearsMarried?: number; memorialUrl?: string; picture?: MailPictureFile }
function hebrewYearsPhrase(years: number): string {
  if (years === 1) return 'שנה אחת';
  if (years === 2) return 'שנתיים';
  return `${years} שנים`;
}
const reminderCopy = {
  he: { count: (n: number) => `${n} אירועים משפחתיים`, preview: 'ימי הולדת, ימי נישואים וימי זיכרון בלוח המשפחתי.', headline: 'תזכורת מלוח השנה המשפחתי', body: 'אפשר לפתוח כל אירוע כדי לראות את הפרטים שלו.', footer: (site: string) => `נשלח מ${site} כי בחרת לקבל תזכורות מלוח השנה המשפחתי.`, birthday: (name: string) => `יום ההולדת של ${name}`, death: (name: string) => `יום הזיכרון של ${name}`, wedding: (name: string, years?: number) => years && years > 0 ? `${name}: ${hebrewYearsPhrase(years)} לנישואים` : `יום הנישואים של ${name}` },
  en: { count: (n: number) => `${n} family occasions`, preview: 'Birthdays, wedding anniversaries and memorial days on your family calendar.', headline: 'A reminder from your family calendar', body: 'Open any occasion to see its details.', footer: (site: string) => `${site} sent this because you chose to receive family calendar reminders.`, birthday: (name: string) => `${name}’s birthday`, death: (name: string) => `Memorial day of ${name}`, wedding: (name: string, years?: number) => years && years > 0 ? `${name}: ${years} year${years === 1 ? '' : 's'} of marriage` : `${name}’s wedding anniversary` },
  tr: { count: (n: number) => `${n} aile etkinliği`, preview: 'Aile takvimindeki doğum günleri, evlilik yıldönümleri ve anma günleri.', headline: 'Aile takviminden bir hatırlatma', body: 'Ayrıntılarını görmek için istediğin etkinliği açabilirsin.', footer: (site: string) => `Aile takvimi hatırlatıcılarını seçtiğin için bu e-posta ${site} sitesinden gönderildi.`, birthday: (name: string) => `${name} için doğum günü`, death: (name: string) => `${name} için anma günü`, wedding: (name: string, years?: number) => years && years > 0 ? `${name}: evlilikte ${years} yıl` : `${name} için evlilik yıldönümü` },
  ar: { count: (n: number) => `${n} مناسبات عائلية`, preview: 'أعياد الميلاد وذكرى الزواج وأيام الذكرى في تقويم العائلة.', headline: 'تذكير من تقويم العائلة', body: 'افتح أي مناسبة للاطلاع على تفاصيلها.', footer: (site: string) => `أرسل ${site} هذه الرسالة لأنك اخترت تلقي تذكيرات تقويم العائلة.`, birthday: (name: string) => `عيد ميلاد ${name}`, death: (name: string) => `يوم ذكرى ${name}`, wedding: (name: string, years?: number) => years && years > 0 ? `${name}: ${years} ${years >= 3 && years <= 10 ? 'سنوات' : 'سنة'} من الزواج` : `ذكرى زواج ${name}` },
} as const;
/** "Dana’s birthday": an event's title in a mail. The name stands as text; "other" is the name alone. */
export function familyEventTitle(locale: FamilyMailLocale, type: AnniversaryType, name: string, yearsMarried?: number): string {
  const t = reminderCopy[locale];
  return type === 'other' ? name : type === 'wedding' ? t.wedding(name, yearsMarried) : t[type](name);
}
export interface InDayMailOptions extends FamilyMailOptions { events: InDayEventItem[]; date: Date; calendarUrl: string; manageLink: string }
export function inDayMailInput(o: InDayMailOptions): FamCircleMailInput {
  const l = resolveFamilyMailLocale(o.locale), c = common[l], t = reminderCopy[l];
  // Date-only occurrence: retain the planner's calendar day, without timezone conversion.
  const day = new Date(Date.UTC(o.date.getFullYear(), o.date.getMonth(), o.date.getDate()));
  const date = new Intl.DateTimeFormat(l, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(day);
  const subjectDate = new Intl.DateTimeFormat(l, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(day);
  const items = o.events.map((e) => {
    const title = familyEventTitle(l, e.type, e.eventName, e.yearsMarried), url = e.memorialUrl || o.calendarUrl;
    return { title, ...(e.picture ? { picture: { ...e.picture, alt: title, link: url } } : {}), button: { label: c.events[e.type], url } };
  });
  return input(o, `${items.length === 1 ? items[0].title : t.count(items.length)} — ${subjectDate}`, 'report', {
    preview: t.preview, headline: t.headline, lead: date, body: [t.body], items,
    button: { label: c.calendar, url: o.calendarUrl },
    // Keep the existing signed preference link; this manages an opted-in reminder.
    unsubscribe: { label: c.manage, url: o.manageLink }, footer: t.footer(o.siteName),
  });
}
export function buildInDayReminderEmail(o: InDayMailOptions) { return renderFamCircleMail(inDayMailInput(o)); }

export function familyMailGreeting(locale: string | undefined, name?: string): string {
  return common[resolveFamilyMailLocale(locale)].greeting(nameToGreet(name));
}
