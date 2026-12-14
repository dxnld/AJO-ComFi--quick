import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { formatResendOtpError, normalizeOtpTargetInput } from './otp-errors';

test('normalizeOtpTargetInput rejects plain usernames with actionable message', () => {
  const res = normalizeOtpTargetInput({ phone: 'terh2' });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.match(res.message, /usernames cannot receive/i);
  }
});

test('normalizeOtpTargetInput normalizes valid email and phone targets', () => {
  const emailRes = normalizeOtpTargetInput({ email: '  Terh@Example.com ' });
  assert.deepEqual(emailRes, {
    ok: true,
    value: { key: 'terh@example.com', channel: 'email' },
  });

  const phoneRes = normalizeOtpTargetInput({ phone: '+2348012345678' });
  assert.deepEqual(phoneRes, {
    ok: true,
    value: { key: '+2348012345678', channel: 'phone' },
  });
});

test('formatResendOtpError translates Resend sandbox mode errors cleanly', () => {
  const msg = formatResendOtpError(403, {
    message: 'You can only send testing emails to your own email address.',
  });
  assert.match(msg, /sandbox mode/i);
});
