import type { MailContent } from 'agents-mail';
import { assertSingleMailAddress, renderFamCircleMail, type FamCircleMailInput } from './AgentsMailRenderer';
import { CONFIRMATION_LINK_HOURS } from '@/constants/confirmationLink';
import { familyMailGreeting, footerWithContact, footerWithPlatform, resolveFamilyMailLocale, type FamilyMailLocale, type FamilyMailOptions } from './FamilyMailTemplates';

/** General 244766: these routes may use the site language, then Hebrew. */
export function resolveAccountMailLocale(locale: unknown, siteLocale?: string): FamilyMailLocale {
  if (typeof locale === 'string' && ['he', 'en', 'tr', 'ar'].includes(locale)) return locale as FamilyMailLocale;
  return resolveFamilyMailLocale(siteLocale);
}

/** Accept the configured single mailbox, with or without its display name. Never read env here. */
export function mailSenderAddress(configured?: string): string {
  if (!configured || /[\r\n]/.test(configured)) throw new Error('Mail sender is missing or invalid');
  const bracketed = /^[^<>]*<([^<>]+)>$/.exec(configured.trim());
  const address = (bracketed ? bracketed[1] : configured).trim();
  assertSingleMailAddress(address);
  if (/[<>]/.test(address)) throw new Error('Mail sender is invalid');
  return address;
}

interface Copy { subject: string; preview: string; headline: string; lead: string; body: string; button?: string }
function words(subject: string, preview: string, headline: string, lead: string, body: string, button?: string): Copy {
  return { subject, preview, headline, lead, body, button };
}
function siteWords(copy: Copy, site: string): Copy {
  const fill = (s: string) => s.replaceAll('{hours}', String(CONFIRMATION_LINK_HOURS)).replaceAll('{site}', () => site);
  return { subject: fill(copy.subject), preview: fill(copy.preview), headline: fill(copy.headline), lead: fill(copy.lead), body: fill(copy.body), ...(copy.button ? { button: fill(copy.button) } : {}) };
}
function mail(o: FamilyMailOptions, kind: FamCircleMailInput['kind'], copy: Copy, content: Pick<MailContent, 'footer'> & Partial<MailContent>, state?: string, reader: 'member' | 'admin' = 'member'): FamCircleMailInput {
  const locale = resolveFamilyMailLocale(o.locale);
  // A login mail holds no second link (rule 5.5): it names the contact page in its own footer.
  const footer = kind === 'login' ? content.footer
    : reader === 'admin' ? footerWithPlatform(content.footer, locale) : footerWithContact(content.footer, locale, o.siteBaseUrl);
  return {
    to: o.to, locale, siteName: o.siteName, siteBaseUrl: o.siteBaseUrl,
    subject: copy.subject, kind, ...(state ? { state } : {}),
    content: { preview: copy.preview, headline: copy.headline, lead: copy.lead, body: [copy.body], ...content, footer },
  };
}
const loginCopy = {
  signup: {
    he: words('אימות ההרשמה ל{site}', 'הקישור עובד {hours} שעות.', 'נשאר רק לאשר את כתובת המייל', 'ביקשו להירשם ל{site} עם הכתובת הזאת.', 'אם זה לא היית את/ה, אין צורך לעשות דבר.', 'אישור הכתובת'),
    en: words('Confirm your sign-up to {site}', 'The link works for {hours} hours.', 'One step left: confirm your address', 'Someone asked to sign up to {site} with this address.', 'If this was not you, do nothing.', 'Confirm the address'),
    tr: words('{site} kaydını onayla', 'Bağlantı {hours} saat çalışır.', 'Son bir adım: e-posta adresini onayla', 'Bu adresle {site} sitesine kaydolmak için bir istek geldi.', 'Bu isteği sen yapmadıysan hiçbir şey yapmana gerek yok.', 'Adresi onayla'),
    ar: words('تأكيد التسجيل في {site}', 'يعمل الرابط لمدة {hours} ساعة.', 'بقيت خطوة واحدة: تأكيد بريدك', 'طلب أحدهم التسجيل في {site} بهذا العنوان.', 'إذا لم تكن أنت، فلا تفعل شيئًا.', 'تأكيد العنوان'),
  },
  invite: {
    he: words('אישור ההצטרפות ל{site}', 'הקישור עובד {hours} שעות.', 'ההזמנה שלך כמעט הושלמה', 'כדי להצטרף ל{site} נשאר לאשר את כתובת המייל.', 'אם לא ציפית להזמנה, אין צורך לעשות דבר.', 'אישור ההצטרפות'),
    en: words('Confirm that you join {site}', 'The link works for {hours} hours.', 'Your invitation is almost complete', 'To join {site}, please confirm your address.', 'If you did not expect an invitation, do nothing.', 'Confirm and join'),
    tr: words('{site} sitesine katılımını onayla', 'Bağlantı {hours} saat çalışır.', 'Davetin neredeyse tamamlandı', '{site} sitesine katılmak için e-posta adresini onaylaman gerekiyor.', 'Bir davet beklemiyorsan hiçbir şey yapmana gerek yok.', 'Onayla ve katıl'),
    ar: words('تأكيد الانضمام إلى {site}', 'يعمل الرابط لمدة {hours} ساعة.', 'دعوتك أوشكت على الاكتمال', 'للانضمام إلى {site}، بقي أن تؤكد بريدك.', 'إذا لم تكن تتوقع دعوة، فلا تفعل شيئًا.', 'التأكيد والانضمام'),
  },
  reset: {
    he: words('איפוס הסיסמה שלך ב־FamCircle', 'הקישור עובד זמן קצר.', 'בחירת סיסמה חדשה', 'קיבלנו בקשה לאפס את הסיסמה של החשבון הזה.', 'אם זה לא היית את/ה, אין צורך לעשות דבר. הסיסמה נשארת כמו שהיא.', 'בחירת סיסמה'),
    en: words('Reset your FamCircle password', 'The link works for a short time.', 'Choose a new password', 'We received a request to reset the password of this account.', 'If this was not you, do nothing. Your password stays as it is.', 'Choose a password'),
    tr: words('FamCircle şifreni sıfırla', 'Bağlantı kısa bir süre çalışır.', 'Yeni bir şifre seç', 'Bu hesabın şifresini sıfırlamak için bir istek aldık.', 'Bu isteği sen yapmadıysan hiçbir şey yapmana gerek yok. Şifren aynı kalır.', 'Şifre seç'),
    ar: words('إعادة تعيين كلمة مرورك في FamCircle', 'يعمل الرابط لفترة قصيرة.', 'اختر كلمة مرور جديدة', 'تلقينا طلبًا لإعادة تعيين كلمة مرور هذا الحساب.', 'إذا لم تكن أنت، فلا تفعل شيئًا. ستبقى كلمة مرورك كما هي.', 'اختيار كلمة مرور'),
  },
} as const;
/** Rule 5.3, in the opened mail: how long the link works, and that it works once. */
const linkLife = {
  confirmation: {
    he: `הקישור עובד ${CONFIRMATION_LINK_HOURS} שעות, ופעם אחת בלבד.`,
    en: `The link works for ${CONFIRMATION_LINK_HOURS} hours and only once.`,
    tr: `Bağlantı ${CONFIRMATION_LINK_HOURS} saat ve yalnızca bir kez çalışır.`,
    ar: `يعمل الرابط لمدة ${CONFIRMATION_LINK_HOURS} ساعة ولمرة واحدة فقط.`,
  },
  // Firebase makes this link and sets its time; we can not read it, so no number stands here.
  reset: {
    he: 'הקישור עובד זמן קצר, ופעם אחת בלבד. אם הוא כבר לא עובד, אפשר לבקש קישור חדש.',
    en: 'The link works for a short time and only once. If it no longer works, ask for a new one.',
    tr: 'Bağlantı kısa bir süre ve yalnızca bir kez çalışır. Artık çalışmıyorsa yenisini isteyebilirsin.',
    ar: 'يعمل الرابط لفترة قصيرة ولمرة واحدة فقط. إذا لم يعد يعمل، فاطلب رابطًا جديدًا.',
  },
} as const;
/** Rule 2.10 without a second link (rule 5.5): the contact page is named by its title on the site. */
const loginContact = {
  he: 'יש שאלה? אפשר לכתוב למי שמנהלים את האתר בדף ״צור קשר״ שבאתר.',
  en: 'Questions? Write to the people who run the site, on its page “Contact Us”.',
  tr: 'Sorun mu var? Sitedeki “Bize Ulaşın” sayfasından siteyi yönetenlere yazabilirsin.',
  ar: 'لديك سؤال؟ اكتب إلى القائمين على الموقع من صفحة «تواصل معنا» في الموقع.',
} as const;
const loginFooter = {
  he: { signup: (site: string) => `נשלח מ${site} כי הכתובת הזאת נרשמה באתר.\n${loginContact.he}`, invite: (site: string) => `נשלח מ${site} כי הכתובת הזאת נמסרה בדף ההזמנה.\n${loginContact.he}`, reset: () => 'נשלח מ־FamCircle כי ביקשו לאפס סיסמה לכתובת הזאת.', notice: (from: string) => `אנחנו שולחים מיילים כאלה רק מהכתובת ${from}. מייל כזה מכל כתובת אחרת הוא מזויף.` },
  en: { signup: (site: string) => `${site} sent this because this address was entered on its sign-up page.\n${loginContact.en}`, invite: (site: string) => `${site} sent this because this address was entered on the invitation page.\n${loginContact.en}`, reset: () => 'FamCircle sent this because a password reset was requested for this address.', notice: (from: string) => `We send mails like this from ${from} only. One from any other address is false.` },
  tr: { signup: (site: string) => `Bu adres kayıt sayfasına girildiği için bu e-posta ${site} sitesinden gönderildi.\n${loginContact.tr}`, invite: (site: string) => `Bu adres davet sayfasına girildiği için bu e-posta ${site} sitesinden gönderildi.\n${loginContact.tr}`, reset: () => 'Bu adres için şifre sıfırlama istendiği için FamCircle bu e-postayı gönderdi.', notice: (from: string) => `Böyle e-postaları yalnızca ${from} adresinden göndeririz. Başka bir adresten gelen böyle bir e-posta sahtedir.` },
  ar: { signup: (site: string) => `أرسل ${site} هذه الرسالة لأن هذا العنوان أُدخل في صفحة التسجيل.\n${loginContact.ar}`, invite: (site: string) => `أرسل ${site} هذه الرسالة لأن هذا العنوان أُدخل في صفحة الدعوة.\n${loginContact.ar}`, reset: () => 'أرسل FamCircle هذه الرسالة لأن أحدهم طلب إعادة تعيين كلمة المرور لهذا العنوان.', notice: (from: string) => `نرسل رسائل كهذه من العنوان ${from} فقط. أي رسالة كهذه من عنوان آخر مزيفة.` },
} as const;
export interface VerificationMailOptions extends FamilyMailOptions { verificationUrl: string; fromAddress: string }
function verificationMailInput(o: VerificationMailOptions, type: 'signup' | 'invite'): FamCircleMailInput {
  const l = resolveFamilyMailLocale(o.locale), copy = siteWords(loginCopy[type][l], o.siteName);
  return mail(o, 'login', copy, {
    body: [linkLife.confirmation[l], copy.body],
    footer: loginFooter[l][type](o.siteName), notice: loginFooter[l].notice(mailSenderAddress(o.fromAddress)),
    button: { label: copy.button!, url: o.verificationUrl },
  });
}
export function signupVerificationMailInput(o: VerificationMailOptions) { return verificationMailInput(o, 'signup'); }
export function buildSignupVerificationEmail(o: VerificationMailOptions) { return renderFamCircleMail(signupVerificationMailInput(o)); }
export function inviteVerificationMailInput(o: VerificationMailOptions) { return verificationMailInput(o, 'invite'); }
export function buildInviteVerificationEmail(o: VerificationMailOptions) { return renderFamCircleMail(inviteVerificationMailInput(o)); }
export interface PasswordResetMailOptions { to: string; locale?: string; resetUrl: string; fromAddress: string }
export function passwordResetMailInput(o: PasswordResetMailOptions): FamCircleMailInput {
  const l = resolveFamilyMailLocale(o.locale), copy = loginCopy.reset[l];
  // Fixed platform brand and origin: the adapter yields the fixed famcircle.org PNG URL.
  return mail({ to: o.to, locale: l, siteName: 'FamCircle', siteBaseUrl: 'https://famcircle.org' }, 'login', copy, {
    body: [linkLife.reset[l], copy.body],
    footer: footerWithPlatform(loginFooter[l].reset(), l), notice: loginFooter[l].notice(mailSenderAddress(o.fromAddress)),
    button: { label: copy.button!, url: o.resetUrl },
  });
}
export function buildPasswordResetEmail(o: PasswordResetMailOptions) { return renderFamCircleMail(passwordResetMailInput(o)); }

const welcomeCopy = {
  he: words('ברוכים הבאים ל{site}', 'אפשר להיכנס לאתר המשפחה.', 'ההצטרפות שלך אושרה', 'ההצטרפות שלך ל{site} אושרה.', 'באתר מחכים לך התמונות, לוח השנה והברכות של המשפחה.', 'כניסה לאתר'),
  en: words('Welcome to {site}', 'You can enter the family site now.', 'Your membership was approved', 'Your membership of {site} was approved.', "The family's photos, calendar and blessings are waiting for you there.", 'Open the site'),
  tr: words('{site} sitesine hoş geldin', 'Artık aile sitesine girebilirsin.', 'Üyeliğin onaylandı', '{site} üyeliğin onaylandı.', 'Ailenin fotoğrafları, takvimi ve güzel dilekleri orada seni bekliyor.', 'Siteyi aç'),
  ar: words('أهلًا بك في {site}', 'يمكنك الآن دخول موقع العائلة.', 'تمت الموافقة على انضمامك', 'تمت الموافقة على انضمامك إلى {site}.', 'صور العائلة وتقويمها ورسائلها بانتظارك هناك.', 'فتح الموقع'),
} as const;
const welcomeExtra = {
  he: { state: 'אושר', footer: (site: string) => `נשלח מ${site} כי הצטרפת לאתר המשפחה.` },
  en: { state: 'Approved', footer: (site: string) => `${site} sent this because you joined the family site.` },
  tr: { state: 'Onaylandı', footer: (site: string) => `Aile sitesine katıldığın için bu e-posta ${site} sitesinden gönderildi.` },
  ar: { state: 'تمت الموافقة', footer: (site: string) => `أرسل ${site} هذه الرسالة لأنك انضممت إلى موقع العائلة.` },
} as const;
export interface WelcomeMailOptions extends FamilyMailOptions { firstName?: string; appUrl: string }
export function welcomeMailInput(o: WelcomeMailOptions): FamCircleMailInput {
  const l = resolveFamilyMailLocale(o.locale), copy = siteWords(welcomeCopy[l], o.siteName);
  return mail(o, 'done', copy, { body: [familyMailGreeting(l, o.firstName), copy.body], footer: welcomeExtra[l].footer(o.siteName), button: { label: copy.button!, url: o.appUrl } }, welcomeExtra[l].state);
}
export function buildWelcomeEmail(o: WelcomeMailOptions) { return renderFamCircleMail(welcomeMailInput(o)); }

export type AdminMailType = 'contact_form' | 'pending_member' | 'new_member' | 'guest_blessing';
const adminCopy = {
  contact_form: {
    he: words('הודעה חדשה מטופס יצירת הקשר של {site}', 'ההודעה והפרטים למענה נמצאים בפנים.', 'מישהו כתב לכם דרך האתר', 'כדי לענות, כתבו לכתובת שלמטה.', 'ההודעה המלאה מופיעה כאן כפי שנכתבה.'),
    en: words('New message from the contact form of {site}', 'The message and how to answer are inside.', 'Someone wrote to you through the site', 'To answer, write to the address below.', 'The full message is shown here as it was written.'),
    tr: words('{site} iletişim formundan yeni mesaj', 'Mesaj ve yanıtlamak için gereken bilgiler içeride.', 'Birisi sana site üzerinden yazdı', 'Yanıtlamak için aşağıdaki adrese yazabilirsin.', 'Mesajın tamamı burada yazıldığı gibi görünüyor.'),
    ar: words('رسالة جديدة من نموذج التواصل في {site}', 'الرسالة وطريقة الرد عليها بالداخل.', 'كتب إليك أحدهم عبر الموقع', 'للرد، اكتب إلى العنوان أدناه.', 'تظهر الرسالة كاملة هنا كما كُتبت.'),
  },
  pending_member: {
    he: words('בקשת הצטרפות חדשה ל{site}', 'הבקשה מחכה לאישור שלך.', 'מישהו מבקש להצטרף', 'מי שביקש להצטרף ייכנס לאתר רק אחרי האישור שלך.', 'אפשר לאשר או לדחות את הבקשה בדף הבקשות.', 'לדף הבקשות'),
    en: words('New request to join {site}', 'The request is waiting for your approval.', 'Someone asks to join', 'They can enter the site only after you approve.', 'You can approve or decline on the requests page.', 'Open the requests'),
    tr: words('{site} sitesine yeni katılım isteği', 'İstek onayını bekliyor.', 'Birisi katılmak istiyor', 'Katılmak isteyen kişi ancak sen onayladıktan sonra siteye girebilir.', 'İstekler sayfasında onaylayabilir veya reddedebilirsin.', 'İstekleri aç'),
    ar: words('طلب جديد للانضمام إلى {site}', 'الطلب بانتظار موافقتك.', 'يريد أحدهم الانضمام', 'لن يدخل صاحب الطلب إلى الموقع إلا بعد موافقتك.', 'يمكنك الموافقة أو الرفض في صفحة الطلبات.', 'فتح الطلبات'),
  },
  new_member: {
    he: words('חבר/ה חדש/ה ב{site}', 'אין צורך לעשות דבר.', 'מישהו הצטרף לאתר', 'ההצטרפות הושלמה דרך קישור הזמנה.', 'אפשר לראות את כל החברים בדף החברים.', 'רשימת החברים'),
    en: words('New member at {site}', 'Nothing for you to do.', 'Someone joined the site', 'They joined through an invitation link.', 'You can see everybody on the members page.', 'Open the member list'),
    tr: words('{site} sitesinde yeni bir üye', 'Bir şey yapmana gerek yok.', 'Birisi siteye katıldı', 'Bir davet bağlantısıyla katıldı.', 'Üyeler sayfasında herkesi görebilirsin.', 'Üye listesini aç'),
    ar: words('عضو جديد في {site}', 'لا تحتاج إلى فعل شيء.', 'انضم أحدهم إلى الموقع', 'انضم عبر رابط دعوة.', 'يمكنك رؤية الجميع في صفحة الأعضاء.', 'فتح قائمة الأعضاء'),
  },
  guest_blessing: {
    he: words('זיכרון חדש בדף הזיכרון של {site}', 'אפשר לקרוא אותו כאן.', 'מבקר/ת כתב/ה בדף הזיכרון', 'הזיכרון כבר מופיע בדף הציבורי, וכל אחד יכול לקרוא אותו.', 'אם צריך, אפשר להסיר אותו מרשימת הברכות.', 'לניהול האתר'),
    en: words('New memory on the memorial page of {site}', 'You can read it here.', 'A visitor wrote on the memorial page', 'It is already on the public page, where everybody can read it.', 'If needed, you can remove it from the list of blessings.', 'Open the admin page'),
    tr: words('{site} anma sayfasında yeni bir anı', 'Buradan okuyabilirsin.', 'Bir ziyaretçi anma sayfasına yazdı', 'Yazdıkları herkese açık sayfada; herkes okuyabilir.', 'Gerekirse güzel dilekler listesinden kaldırabilirsin.', 'Yönetim sayfasını aç'),
    ar: words('ذكرى جديدة في صفحة الذكرى في {site}', 'يمكنك قراءتها هنا.', 'كتب زائر في صفحة الذكرى', 'تظهر الكلمات بالفعل في الصفحة العامة، ويمكن للجميع قراءتها.', 'إذا لزم الأمر، يمكنك إزالتها من قائمة الرسائل.', 'فتح صفحة الإدارة'),
  },
} as const;
const adminExtra = {
  he: { contact: 'הפרטים שהשאירו לנו, ואיש לא בדק אותם', message: 'ההודעה', memory: 'מה שנכתב', waiting: 'ממתין לך', role: 'תפקיד', member: 'חבר/ה', admin: 'מנהל/ת', footer: (site: string) => `נשלח מ${site} כי את/ה מנהל/ת אתר המשפחה.` },
  en: { contact: 'Details the visitor gave; nobody checked them', message: 'The message', memory: 'What was written', waiting: 'Waiting for you', role: 'Role', member: 'Member', admin: 'Admin', footer: (site: string) => `${site} sent this because you are an admin of the family site.` },
  tr: { contact: 'Ziyaretçinin verdiği bilgiler; kimse kontrol etmedi', message: 'Mesaj', memory: 'Yazılanlar', waiting: 'Seni bekliyor', role: 'Rol', member: 'Üye', admin: 'Yönetici', footer: (site: string) => `Aile sitesinin yöneticisi olduğun için bu e-posta ${site} sitesinden gönderildi.` },
  ar: { contact: 'معلومات قدّمها الزائر ولم يتحقق منها أحد', message: 'الرسالة', memory: 'ما كُتب', waiting: 'بانتظارك', role: 'الدور', member: 'عضو', admin: 'مسؤول', footer: (site: string) => `أرسل ${site} هذه الرسالة لأنك مسؤول موقع العائلة.` },
} as const;
export interface AdminMailOptions extends FamilyMailOptions {
  name?: string; email?: string; message?: string; role?: string; actionUrl?: string;
}
function adminMailInput(o: AdminMailOptions, type: AdminMailType): FamCircleMailInput {
  const l = resolveFamilyMailLocale(o.locale), copy = siteWords(adminCopy[type][l], o.siteName), extra = adminExtra[l];
  const name = o.name?.trim().slice(0, 60), email = o.email?.trim();
  const content: Pick<MailContent, 'footer'> & Partial<MailContent> = { footer: extra.footer(o.siteName) };
  if (name || email) content.contact = { label: extra.contact, ...(name ? { name } : {}), ...(email ? { email } : {}) };
  if (type === 'contact_form' || type === 'guest_blessing') {
    if (!o.message?.trim()) throw new Error('Admin mail message is missing');
    content.quoted = [{ label: type === 'contact_form' ? extra.message : extra.memory, text: o.message }];
  }
  if (copy.button) {
    if (!o.actionUrl) throw new Error('Admin mail action URL is missing');
    content.button = { label: copy.button, url: o.actionUrl };
  }
  if (type === 'new_member' && (o.role === 'member' || o.role === 'admin')) {
    content.facts = [{ label: extra.role, value: extra[o.role] }];
  }
  return mail(o, type === 'pending_member' ? 'request' : 'report', copy, content, type === 'pending_member' ? extra.waiting : undefined, 'admin');
}
export function contactFormMailInput(o: AdminMailOptions) { return adminMailInput(o, 'contact_form'); }
export function buildContactFormEmail(o: AdminMailOptions) { return renderFamCircleMail(contactFormMailInput(o)); }
export function pendingMemberMailInput(o: AdminMailOptions) { return adminMailInput(o, 'pending_member'); }
export function buildPendingMemberEmail(o: AdminMailOptions) { return renderFamCircleMail(pendingMemberMailInput(o)); }
export function newMemberMailInput(o: AdminMailOptions) { return adminMailInput(o, 'new_member'); }
export function buildNewMemberEmail(o: AdminMailOptions) { return renderFamCircleMail(newMemberMailInput(o)); }
export function guestBlessingMailInput(o: AdminMailOptions) { return adminMailInput(o, 'guest_blessing'); }
export function buildGuestBlessingEmail(o: AdminMailOptions) { return renderFamCircleMail(guestBlessingMailInput(o)); }
