import { createHmac, randomInt, timingSafeEqual } from 'crypto';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_SENDS_PER_HOUR = 5;

/** Same message for wrong, expired, locked or missing codes so attackers learn nothing. */
export const OTP_INVALID_MESSAGE = 'Invalid or expired code';

export function generateOtpCode(): string {
  // crypto-random, zero padded so codes like 004217 are possible
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function getOtpSecret(): string {
  const secret = process.env.OTP_SECRET || process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('OTP_SECRET (or JWT_SECRET) must be set in production');
  }
  return 'dev-only-otp-secret';
}

/**
 * HMAC (not a bare hash): a 6-digit code has only 1,000,000 possibilities, so a
 * plain SHA-256 of it could be reversed instantly if the database leaked. The
 * server-side secret makes a leaked table useless on its own.
 */
export function hashOtp(target: string, code: string): string {
  return createHmac('sha256', getOtpSecret())
    .update(`${target}:${code}`)
    .digest('hex');
}

export function otpMatches(
  target: string,
  submittedCode: string,
  storedHash: string,
): boolean {
  const expected = Buffer.from(storedHash, 'hex');
  const given = Buffer.from(hashOtp(target, (submittedCode || '').trim()), 'hex');
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Demo codes may only ever be shown outside production. */
export function canExposeDemoCode(): boolean {
  return process.env.NODE_ENV !== 'production';
}
