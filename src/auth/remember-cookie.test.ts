import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  REMEMBER_COOKIE_NAME,
  buildClearRememberCookieHeader,
  buildRememberSetCookieHeader,
  parseCookieValue,
  verifySameOriginMutation,
} from './remember-cookie';

describe('remember-cookie helpers', () => {
  it('parses cookie values cleanly and handles missing cookies', () => {
    assert.equal(parseCookieValue(undefined, REMEMBER_COOKIE_NAME), null);
    assert.equal(
      parseCookieValue('foo=bar; ajo_remember=tok%2E123; baz=1', REMEMBER_COOKIE_NAME),
      'tok.123',
    );
    assert.equal(parseCookieValue('foo=bar', REMEMBER_COOKIE_NAME), null);
  });

  it('builds HttpOnly Secure SameSite=None Partitioned Set-Cookie headers', () => {
    const setHeader = buildRememberSetCookieHeader('jwt.abc.def', 3600);
    assert.match(setHeader, /^ajo_remember=jwt\.abc\.def;/);
    assert.match(setHeader, /Max-Age=3600/);
    assert.match(setHeader, /HttpOnly/);
    assert.match(setHeader, /Secure/);
    assert.match(setHeader, /SameSite=None/);
    assert.match(setHeader, /Partitioned/);

    const clearHeader = buildClearRememberCookieHeader();
    assert.match(clearHeader, /^ajo_remember=;/);
    assert.match(clearHeader, /Max-Age=0/);
    assert.match(clearHeader, /HttpOnly/);
    assert.match(clearHeader, /SameSite=None/);
    assert.match(clearHeader, /Partitioned/);
  });

  it('verifies same-origin or custom header on cookie-backed mutations', () => {
    assert.equal(
      verifySameOriginMutation({
        origin: 'https://ais-dev.example.run.app',
        'x-forwarded-host': 'ais-dev.example.run.app',
        'x-requested-with': 'AjoComFi',
      }),
      true,
    );
    assert.equal(
      verifySameOriginMutation({
        origin: 'https://evil.example.com',
        host: 'localhost:3000',
        'x-requested-with': 'AjoComFi',
      }),
      false,
    );
    assert.equal(
      verifySameOriginMutation({
        host: 'localhost:3000',
      }),
      false,
    );
    assert.equal(
      verifySameOriginMutation({
        host: 'localhost:3000',
        'x-requested-with': 'AjoComFi',
      }),
      true,
    );
  });
});
