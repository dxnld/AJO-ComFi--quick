import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  evaluateCeloTreasuryReadiness,
  hasValidTreasuryKey,
} from './celo-withdraw-guards';

test('hasValidTreasuryKey distinguishes empty, malformed, and valid hex keys', () => {
  assert.equal(hasValidTreasuryKey(''), false);
  assert.equal(hasValidTreasuryKey('not-a-private-key'), false);
  assert.equal(
    hasValidTreasuryKey(
      '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    ),
    true,
  );
});

test('evaluateCeloTreasuryReadiness rejects malformed treasury keys before debiting wallet', () => {
  const res = evaluateCeloTreasuryReadiness({
    treasuryKey: 'bad-key',
    toAddress: '0x000000000000000000000000000000000000dead',
    amount: 1000,
    minWithdraw: 500,
    maxWithdraw: 50000,
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.match(res.message, /invalid or not yet activated/i);
  }
});

test('evaluateCeloTreasuryReadiness accepts valid address, amount, and key', () => {
  const res = evaluateCeloTreasuryReadiness({
    treasuryKey:
      '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    toAddress: '0x000000000000000000000000000000000000dead',
    amount: 1000,
    minWithdraw: 500,
    maxWithdraw: 50000,
  });
  assert.deepEqual(res, { ok: true });
});
