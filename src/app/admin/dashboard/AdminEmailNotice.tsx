import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

interface AdminEmailNoticeProps {
  /** null until the server has answered. */
  hasOwner: boolean | null;
  email: string;
  saving: boolean;
  error: string;
  onEmail: (email: string) => void;
  onSave: () => void;
}

/** Shown to an admin while the site has no owner to send its notifications to. */
export default function AdminEmailNotice({ hasOwner, email, saving, error, onEmail, onSave }: AdminEmailNoticeProps) {
  const { t } = useTranslation();
  if (hasOwner !== false) return null;
  return (
    <div className="mt-6 border border-amber-200 bg-amber-50 rounded-lg p-4 flex flex-col gap-3">
      <div className="text-amber-800 font-semibold">
        {t('adminEmailMissing', { defaultValue: 'Admin email is missing' })}
      </div>
      <div className="text-amber-700 text-sm">
        {t('adminEmailMissingDesc', {
          defaultValue: 'Set an admin email to receive contact form and member approval notifications.',
        })}
      </div>
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="email"
          value={email}
          onChange={(e) => onEmail(e.target.value)}
          className="w-full sm:w-96 border border-amber-200 rounded-md px-3 py-2"
          placeholder={t('adminEmailPlaceholder', { defaultValue: 'admin@example.com' }) as string}
        />
        <Button onClick={onSave} disabled={saving} className="sm:w-auto">
          {saving ? (t('saving') || 'Saving...') : (t('save') || 'Save')}
        </Button>
      </div>
      {error && <div className="text-red-600 text-sm">{error}</div>}
    </div>
  );
}
