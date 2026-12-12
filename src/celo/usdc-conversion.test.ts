import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  calculateNgnToUsdcQuote,
  calculateUsdcToNgnQuote,
  estimateUsdcIndicativeNgn,
} from './usdc-conversion';

describe('calculateUsdcToNgnQuote', () => {
  it('computes gross, 2 bps fee, and net NGN accurately', () => {
    const q = calculateUsdcToNgnQuote(100, 1450, 2);
    assert.equal(q.amountUsdc, 100);
    assert.equal(q.rateNgnPerUsdc, 1450);
    assert.equal(q.feeBps, 2);
    assert.equal(q.feeUsdc, 0.02);
    assert.equal(q.grossNgn, 145000);
    assert.equal(q.feeNgn, 29);
    assert.equal(q.netNgn, 144971);
  });

  it('rounds fractional USDC to 6 decimals and NGN to 2 decimals', () => {
    const q = calculateUsdcToNgnQuote(12.3456789, 1440.17, 2);
    assert.equal(q.amountUsdc, 12.345679);
    assert.ok(q.netNgn > 0 && q.netNgn <= q.grossNgn);
    assert.equal(Number((q.grossNgn - q.feeNgn).toFixed(2)), q.netNgn);
  });

  it('rejects non-positive USDC amounts or invalid rates', () => {
    assert.throws(() => calculateUsdcToNgnQuote(0, 1440));
    assert.throws(() => calculateUsdcToNgnQuote(-5, 1440));
    assert.throws(() => calculateUsdcToNgnQuote(10, 0));
  });
});

describe('calculateNgnToUsdcQuote', () => {
  it('computes fee and net USDC accurately', () => {
    const q = calculateNgnToUsdcQuote(145000, 1450, 2);
    assert.equal(q.amountNgn, 145000);
    assert.equal(q.rateNgnPerUsdc, 1450);
    assert.equal(q.feeNgn, 29);
    assert.equal(q.netNgn, 144971);
    assert.equal(q.grossUsdc, 100);
    assert.equal(q.netUsdc, 99.98);
  });

  it('rejects non-positive NGN amounts or invalid rates', () => {
    assert.throws(() => calculateNgnToUsdcQuote(0, 1450));
    assert.throws(() => calculateNgnToUsdcQuote(-100, 1450));
    assert.throws(() => calculateNgnToUsdcQuote(1000, 0));
  });
});

describe('estimateUsdcIndicativeNgn', () => {
  it('returns 0 for empty or invalid balances and multiplies otherwise', () => {
    assert.equal(estimateUsdcIndicativeNgn(0, 1440), 0);
    assert.equal(estimateUsdcIndicativeNgn(-1, 1440), 0);
    assert.equal(estimateUsdcIndicativeNgn(25.5, 1440), 36720);
  });
});
