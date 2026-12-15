let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export async function restoreRememberedSession(): Promise<{
  accessToken: string;
  user: any;
} | null> {
  try {
    const res = await fetch('/auth/session', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'AjoComFi',
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.authenticated === false) return null;
    if (data?.accessToken && data?.user?.id) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function logoutSession(): Promise<void> {
  try {
    await fetch('/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'AjoComFi',
      },
    });
  } catch {
    // Ignore network error while clearing local session state
  }
}

export async function apiCall<T = any>(
  path: string,
  opts: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'AjoComFi',
    ...((opts.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const res = await fetch(path, {
    credentials: 'same-origin',
    ...opts,
    headers,
  });

  const text = await res.text();
  let data: any = null;
  let parseFailed = false;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    parseFailed = true;
    data = { message: text };
  }

  if (!res.ok) {
    const rawMsg = data?.message;
    const message = Array.isArray(rawMsg)
      ? rawMsg.join(', ')
      : rawMsg || `Request failed (${res.status})`;
    throw new Error(message);
  }

  if (parseFailed && text.trim()) {
    throw new Error('Unexpected response from server. Please try again.');
  }

  return data as T;
}

export function naira(amount: number | string | null | undefined): string {
  const n = Number(amount || 0);
  return '₦' + n.toLocaleString('en-NG', { maximumFractionDigits: 2 });
}

export function shortDate(d: string | Date | null | undefined): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
