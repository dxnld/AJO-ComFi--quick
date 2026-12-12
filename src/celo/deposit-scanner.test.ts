import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  batchItems,
  computeScanChunks,
  computeTreasurySummary,
  getEvmDepositRoutes,
} from './deposit-scanner';

test('computeScanChunks initializes with lookback window when no cursor exists', () => {
  const chunks = computeScanChunks(null, 85_000_000);
  assert.deepEqual(chunks, [{ fromBlock: 84_999_500, toBlock: 85_000_000 }]);
});

test('computeScanChunks splits multi-week backlogs into <= 4000-block chunks', () => {
  const chunks = computeScanChunks(1000, 10_500, 4000, 10);
  assert.deepEqual(chunks, [
    { fromBlock: 1001, toBlock: 5000 },
    { fromBlock: 5001, toBlock: 9000 },
    { fromBlock: 9001, toBlock: 10500 },
  ]);
  for (const c of chunks) {
    assert.ok(c.toBlock - c.fromBlock + 1 <= 4000);
  }
});

test('computeScanChunks returns empty array when cursor is up to date', () => {
  assert.deepEqual(computeScanChunks(5000, 5000), []);
  assert.deepEqual(computeScanChunks(5001, 5000), []);
});

test('computeScanChunks caps chunks per sweep to avoid RPC flooding', () => {
  const chunks = computeScanChunks(0, 1_000_000, 4000, 5);
  assert.equal(chunks.length, 5);
  assert.equal(chunks[0].fromBlock, 1);
  assert.equal(chunks[4].toBlock, 20_000);
});

test('batchItems partitions address lists cleanly', () => {
  assert.deepEqual(batchItems(['a', 'b', 'c', 'd', 'e'], 2), [
    ['a', 'b'],
    ['c', 'd'],
    ['e'],
  ]);
  assert.deepEqual(batchItems([], 10), []);
});

test('getEvmDepositRoutes includes Bybit USDC networks and MiniPay Celo stablecoins', () => {
  const routes = getEvmDepositRoutes({ mainnet: true });
  const ids = routes.map((r) => r.id);
  assert.ok(ids.includes('base_usdc'));
  assert.ok(ids.includes('arbitrum_usdc'));
  assert.ok(ids.includes('polygon_usdc'));
  assert.ok(ids.includes('optimism_usdc'));
  assert.ok(ids.includes('celo_usdc'));
  assert.ok(ids.includes('celo_usdt'));
  assert.ok(ids.includes('celo_cusd'));
  const cusd = routes.find((r) => r.id === 'celo_cusd');
  assert.equal(cusd?.decimals, 18);
});

test('computeTreasurySummary shows user Naira/USDC breakdown and unified USDC treasury hold', () => {
  const summary = computeTreasurySummary({
    userWallet: { available: 150000, pending: 0, escrow: 50000, usdcBalance: 100 },
    platformTotals: { available: 300000, pending: 0, escrow: 150000, usdcBalance: 250 },
    rateNgnPerUsdc: 1500,
  });

  assert.equal(summary.user.nairaAvailable, 150000);
  assert.equal(summary.user.nairaEscrow, 50000);
  assert.equal(summary.user.nairaTotal, 200000);
  assert.equal(summary.user.usdcBalance, 100);
  assert.equal(summary.user.totalHeldNaira, 350000);
  assert.equal(summary.user.nairaAsUsdc, 133.333333);
  assert.equal(summary.user.totalHeldUsdc, 233.333333);

  assert.equal(summary.treasury.accountingUnit, 'USDC');
  assert.equal(summary.treasury.directUsdcHold, 250);
  assert.equal(summary.treasury.nairaBackedUsdcHold, 300);
  assert.equal(summary.treasury.totalTreasuryUsdc, 550);
});
