// Shows the signed-in member the digest as the real send would build it for them (Agla,
// 2026-07-21): same data, same builder, same links. Sends nothing.
import { withMemberGuard } from '@/lib/withMemberGuard';
import { prepareDigestMail } from '@/services/DigestMailService';
import { buildDigestEmail } from '@/services/DigestMailTemplates';
import { generateReadToken } from '@/services/ReadTokenService';
import { SiteRepository } from '@/repositories/SiteRepository';
import type { IMember } from '@/entities/Member';
import { GuardContext } from '@/app/api/types';

export const dynamic = 'force-dynamic';

const getHandler = async (request: Request, context: GuardContext) => {
  const params = await context.params;
  const siteId = params?.siteId as string;
  if (!siteId || context.member?.siteId !== siteId) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const url = new URL(request.url);
  const cadence = url.searchParams.get('cadence') === 'weekly' ? 'weekly' : 'monthly';

  const siteRepo = new SiteRepository();
  const site = await siteRepo.get(siteId);
  if (!site) return Response.json({ error: 'Site not found' }, { status: 404 });

  const member = context.member as unknown as IMember;
  const locale = member.defaultLocale || site.defaultLocale;
  if (!locale) return Response.json({ error: 'Site has no default language' }, { status: 400 });

  const optionsFor = await prepareDigestMail(siteId, cadence, new Date(), site);
  const { html } = buildDigestEmail(await optionsFor({
    to: member.email,
    locale,
    recipientName: member.firstName || member.displayName || member.email,
    readOnlyToken: generateReadToken({ memberId: member.uid, siteId }),
  }));

  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
};

export const GET = withMemberGuard(getHandler);
