import { OUTSIDER_LIMITS } from '@/constants/outsiderLimits';
import { assertSingleMailAddress } from '@/services/AgentsMailRenderer';

const FIELD_NAMES = { name: 'Name', email: 'Email', message: 'Message' } as const;
type Field = keyof typeof OUTSIDER_LIMITS;

/**
 * Reads what someone without a login typed: text, not empty, within the limits, and an email
 * that is exactly one address. A route calls it before it stores, sends or changes anything
 * and answers 400 with `error`. The values come back trimmed; use these, not the typed ones.
 */
export function readOutsiderInput<F extends Field>(
  typed: Record<F, unknown>,
): { values: Record<F, string>; error?: undefined } | { values?: undefined; error: string } {
  const values = {} as Record<F, string>;
  for (const field of Object.keys(typed) as F[]) {
    const value = typed[field];
    if (typeof value !== 'string' || !value.trim()) return { error: `${FIELD_NAMES[field]} is required` };
    values[field] = value.trim();
    if (values[field].length > OUTSIDER_LIMITS[field]) return { error: `${FIELD_NAMES[field]} is too long` };
    if (field === 'email') {
      try {
        assertSingleMailAddress(values[field]);
      } catch {
        return { error: 'Email is invalid' };
      }
    }
  }
  return { values };
}
