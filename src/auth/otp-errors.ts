export type NormalizedOtpTarget = {
  key: string;
  channel: 'email' | 'phone';
};

export function normalizeOtpTargetInput(
  target: string | { email?: string; phone?: string },
): { ok: true; value: NormalizedOtpTarget } | { ok: false; message: string } {
  const rawEmail =
    typeof target === 'string'
      ? target.includes('@')
        ? target.trim().toLowerCase()
        : ''
      : (target.email || '').trim().toLowerCase();

  if (rawEmail) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return { ok: false, message: 'Enter a valid email address' };
    }
    return { ok: true, value: { key: rawEmail, channel: 'email' } };
  }

  const rawPhone =
    typeof target === 'string'
      ? !target.includes('@')
        ? target.trim()
        : ''
      : (target.phone || '').trim();

  if (rawPhone) {
    if (rawPhone.includes('@')) {
      const lower = rawPhone.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower)) {
        return { ok: false, message: 'Enter a valid email address' };
      }
      return { ok: true, value: { key: lower, channel: 'email' } };
    }
    if (/^\+?[0-9]{10,15}$/.test(rawPhone)) {
      return { ok: true, value: { key: rawPhone, channel: 'phone' } };
    }
    if (/[a-zA-Z]/.test(rawPhone)) {
      return {
        ok: false,
        message:
          'Enter your account email address (usernames cannot receive verification codes)',
      };
    }
    return {
      ok: false,
      message: 'Enter a valid phone number (10-15 digits) or email address',
    };
  }

  return { ok: false, message: 'Enter an email address' };
}

export function formatResendOtpError(
  status: number,
  body?: { message?: string; name?: string } | null,
): string {
  const msg = (body?.message || '').trim();
  if (/only send testing emails/i.test(msg) || (status === 403 && /resend/i.test(msg))) {
    return 'Email verification provider is in sandbox mode and could not deliver to this address yet. Please try with a verified email or contact support.';
  }
  return msg || 'Failed to send verification email';
}
