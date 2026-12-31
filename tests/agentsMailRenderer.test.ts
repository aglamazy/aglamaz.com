import assert from 'node:assert/strict';
import { assertSingleMailAddress, renderFamCircleMail } from '@/services/AgentsMailRenderer';

const content = {
  preview: 'Your account needs confirmation.',
  headline: 'Confirm your account',
  lead: 'One more step is needed.',
  body: ['Use the secure button below to continue.'],
  button: { label: 'Confirm account', url: 'https://aglamaz.com/auth/confirm?token=example' },
  footer: 'You received this mail because you asked to create an account.',
};

const mail = renderFamCircleMail({
  to: 'member@example.test',
  subject: 'Confirm your account',
  locale: 'en',
  kind: 'login',
  siteName: 'Example family',
  siteBaseUrl: 'https://aglamaz.com',
  content,
});
assert.equal(mail.to, 'member@example.test');
assert.match(mail.html, /https:\/\/aglamaz\.com\/mail\/famcircle-tree\.png/);
assert.match(mail.text, /Confirm account/);
assert.throws(() => assertSingleMailAddress('first@example.test,second@example.test'));
assert.throws(() => renderFamCircleMail({
  to: 'member@example.test',
  subject: 'Confirm your account',
  locale: 'en',
  kind: 'login',
  siteName: 'Example family',
  siteBaseUrl: 'http://localhost:3000',
  content,
}));

console.log('agentsMailRenderer.test.ts: PASS');
