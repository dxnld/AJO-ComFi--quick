export const REMEMBER_COOKIE_NAME = 'ajo_remember';
export const REMEMBER_COOKIE_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days

export function parseCookieValue(
  cookieHeader: string | undefined | null,
  cookieName: string = REMEMBER_COOKIE_NAME,
): string | null {
  if (!cookieHeader || !cookieName) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === cookieName) {
      const val = part.slice(idx + 1).trim();
      try {
        return val ? decodeURIComponent(val) : null;
      } catch {
        return val || null;
      }
    }
  }
  return null;
}

export function buildRememberSetCookieHeader(
  token: string,
  maxAgeSeconds: number = REMEMBER_COOKIE_MAX_AGE_SEC,
): string {
  const safeMaxAge = Math.max(0, Math.floor(maxAgeSeconds));
  const encoded = encodeURIComponent(token);
  return `${REMEMBER_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${safeMaxAge}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function buildClearRememberCookieHeader(): string {
  return `${REMEMBER_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
}

function firstHeaderValue(
  val: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export function verifySameOriginMutation(
  headers: Record<string, string | string[] | undefined>,
): boolean {
  const xRequestedWith = firstHeaderValue(headers['x-requested-with'])?.trim();
  const origin = firstHeaderValue(headers['origin'])?.trim();
  const forwardedHost = firstHeaderValue(headers['x-forwarded-host'])
    ?.split(',')[0]
    ?.trim();
  const host = (forwardedHost || firstHeaderValue(headers['host']) || '').trim();

  let originMatchesHost = false;
  if (origin && host) {
    try {
      const parsed = new URL(origin);
      originMatchesHost = parsed.host.toLowerCase() === host.toLowerCase();
    } catch {
      return false;
    }
  }

  // If Origin is present, it MUST match our Host/X-Forwarded-Host
  if (origin && !originMatchesHost) {
    return false;
  }

  // Require either a verified matching Origin OR our custom X-Requested-With header
  return originMatchesHost || xRequestedWith === 'AjoComFi';
}
