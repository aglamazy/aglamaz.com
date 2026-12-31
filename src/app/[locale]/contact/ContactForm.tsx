'use client';
import { useEffect, useState } from 'react';
import { CheckCircle, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/utils/apiFetch';
import { useTranslation } from 'react-i18next';
import { useSpamProtection } from '@/hooks/useSpamProtection';
import { ApiRoute } from '@/utils/urls';
import { OUTSIDER_LIMITS } from '@/constants/outsiderLimits';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ContactForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(10);
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { honeyputInputProps, getSubmissionMetadata, resetProtection } = useSpamProtection('contact_honeyput');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();
    if (!trimmedName || !trimmedEmail || !trimmedMessage) {
      setError(t('pleaseFillAllFields'));
      return;
    }
    if (!emailPattern.test(trimmedEmail)) {
      setError(t('invalidEmail'));
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      const { honeyputValue, timeToSubmitMs } = getSubmissionMetadata();
      await apiFetch<void>(ApiRoute.SITE_CONTACT, {
        method: 'POST',
        body: {
          name: trimmedName,
          email: trimmedEmail,
          message: trimmedMessage,
          honeyputValue,
          timeToSubmitMs,
        },
      });
      setSuccess(true);
      setName('');
      setEmail('');
      setMessage('');
    } catch {
      setError(t('failedToSubmit'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (success) {
      setCountdown(10);
      const interval = setInterval(() => {
        setCountdown((c) => c - 1);
      }, 1000);
      const timeout = setTimeout(() => {
        router.push(`/${i18n.language}`);
      }, 10000);
      return () => {
        clearInterval(interval);
        clearTimeout(timeout);
      };
    }
  }, [success, router, i18n.language]);

  useEffect(() => {
    if (!success) {
      resetProtection();
    }
  }, [success, resetProtection]);

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8 text-center">
          <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">{t('contactThankYou')}</h3>
          <div className="text-gray-500 mt-2">{t('redirectingInSeconds', { count: countdown }) as string}</div>
          <button className="mt-4 underline" onClick={() => setSuccess(false)}>{t('sendAnother')}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8 space-y-4">
        <h1 className="text-2xl font-bold text-center">{t('contactUs')}</h1>
        {error && <div className="w-full p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}
        <input type="text" {...honeyputInputProps} />
        <div>
          <label className="block text-gray-700 text-sm mb-1" htmlFor="name">{t('name')}</label>
          <input id="name" type="text" value={name} onChange={e => setName(e.target.value)} maxLength={OUTSIDER_LIMITS.name}
            className="w-full border border-gray-200 rounded-lg px-3 py-2" disabled={isLoading} />
        </div>
        <div>
          <label className="block text-gray-700 text-sm mb-1" htmlFor="email">{t('email')}</label>
          <input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={OUTSIDER_LIMITS.email}
            className="w-full border border-gray-200 rounded-lg px-3 py-2" disabled={isLoading} />
        </div>
        <div>
          <label className="block text-gray-700 text-sm mb-1" htmlFor="message">{t('message')}</label>
          <textarea id="message" value={message} onChange={e => setMessage(e.target.value)} maxLength={OUTSIDER_LIMITS.message}
            className="w-full border border-gray-200 rounded-lg px-3 py-2" rows={5} disabled={isLoading}></textarea>
        </div>
        <button type="submit" className="w-full bg-gray-900 text-white py-2 rounded-lg font-semibold hover:bg-gray-800 transition disabled:opacity-50" disabled={isLoading}>
          {isLoading ? (<><Loader2 className="w-4 h-4 mr-2 animate-spin inline"/>{t('sending')}</>) : t('send')}
        </button>
      </form>
    </div>
  );
}
