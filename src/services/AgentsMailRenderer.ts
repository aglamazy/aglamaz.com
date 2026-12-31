import { renderMail, type MailContent, type MailKind, type MailLang, type MailInput } from 'agents-mail';

const MAIL_LOGO_PATH = '/mail/famcircle-tree.png';
const MAIL_BACKGROUND = '#eef0f3';
const MAIL_COLOR = '#454f3b';

export interface FamCircleMailInput {
  to: string;
  subject: string;
  locale: string;
  kind: MailKind;
  state?: string;
  siteName: string;
  siteBaseUrl: string;
  content: MailContent;
}

function asMailLanguage(locale: string): MailLang {
  const language = locale.split('-')[0].toLowerCase();
  if (language === 'he' || language === 'en' || language === 'ar' || language === 'tr') return language;
  throw new Error(`Unsupported mail locale: ${locale}`);
}

/** A recipient entered into a form must name exactly one mailbox. */
export function assertSingleMailAddress(address: string): void {
  if (!address || /[\r\n,;]/.test(address) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    throw new Error('Mail recipient must be one valid address');
  }
}

/** "the Levi family sent this" begins with a capital in a sentence of its own; Hebrew and Arabic have none. */
function startSentence(text: string, input: FamCircleMailInput): string {
  if (!text.startsWith(input.siteName)) return text;
  const [first] = input.siteName;
  return first.toLocaleUpperCase(input.locale) + text.slice(first.length);
}

/**
 * The sole FamCircle adapter for agents-mail. Callers must supply the site's stored canonical
 * origin; request hosts are deliberately not accepted here.
 */
export function toAgentsMailInput(input: FamCircleMailInput): MailInput {
  assertSingleMailAddress(input.to);
  const baseUrl = new URL(input.siteBaseUrl);
  if (baseUrl.protocol !== 'https:' || baseUrl.pathname !== '/' || baseUrl.search || baseUrl.hash) {
    throw new Error('Mail site base URL must be a plain https origin');
  }

  const { content } = input;
  const sentence = (text: string) => startSentence(text, input);
  return {
    to: input.to,
    subject: sentence(input.subject),
    shape: {
      brand: {
        name: input.siteName,
        logoUrl: `${baseUrl.origin}${MAIL_LOGO_PATH}`,
        color: MAIL_COLOR,
      },
      lang: asMailLanguage(input.locale),
      kind: input.kind,
      ...(input.state ? { state: input.state } : {}),
      background: MAIL_BACKGROUND,
    },
    content: {
      ...content,
      preview: sentence(content.preview),
      headline: sentence(content.headline),
      lead: sentence(content.lead),
      body: content.body.map(sentence),
      footer: sentence(content.footer),
    },
  };
}

export function renderFamCircleMail(input: FamCircleMailInput) {
  return renderMail(toAgentsMailInput(input));
}
