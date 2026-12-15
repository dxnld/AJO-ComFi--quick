import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  evaluateCeloTreasuryReadiness,
  evaluateCryptoWithdrawReadiness,
  hasValidTreasuryKey,
} from './celo-withdraw-guards';
import { CeloService } from './celo.service';
import { createInMemoryPrisma } from '../prisma.in-memory';

const TEST_TREASURY_KEY =
  '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_TO_ADDRESS = '0x000000000000000000000000000000000000dead';

test('hasValidTreasuryKey distinguishes empty, malformed, and valid hex keys', () => {
  assert.equal(hasValidTreasuryKey(''), false);
  assert.equal(hasValidTreasuryKey('not-a-private-key'), false);
  assert.equal(hasValidTreasuryKey(TEST_TREASURY_KEY), true);
});

test('evaluateCeloTreasuryReadiness rejects malformed treasury keys before debiting wallet', () => {
  const res = evaluateCeloTreasuryReadiness({
    treasuryKey: 'bad-key',
    toAddress: TEST_TO_ADDRESS,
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
    treasuryKey: TEST_TREASURY_KEY,
    toAddress: TEST_TO_ADDRESS,
    amount: 1000,
    minWithdraw: 500,
    maxWithdraw: 50000,
  });
  assert.deepEqual(res, { ok: true });
});

test('evaluateCryptoWithdrawReadiness validates route, address, crypto bounds, and treasury key', () => {
  const badRoute = evaluateCryptoWithdrawReadiness({
    treasuryKey: TEST_TREASURY_KEY,
    toAddress: TEST_TO_ADDRESS,
    amount: 5,
    minCrypto: 0.5,
    maxCrypto: 100000,
    routeFound: false,
    symbol: 'USDC',
  });
  assert.equal(badRoute.ok, false);
  if (!badRoute.ok) assert.match(badRoute.message, /unsupported/i);

  const badAddr = evaluateCryptoWithdrawReadiness({
    treasuryKey: TEST_TREASURY_KEY,
    toAddress: 'not-an-address',
    amount: 5,
    minCrypto: 0.5,
    maxCrypto: 100000,
    routeFound: true,
    symbol: 'USDC',
  });
  assert.equal(badAddr.ok, false);
  if (!badAddr.ok) assert.match(badAddr.message, /invalid destination/i);

  const tooSmall = evaluateCryptoWithdrawReadiness({
    treasuryKey: TEST_TREASURY_KEY,
    toAddress: TEST_TO_ADDRESS,
    amount: 0.1,
    minCrypto: 0.5,
    maxCrypto: 100000,
    routeFound: true,
    symbol: 'USDT',
  });
  assert.equal(tooSmall.ok, false);
  if (!tooSmall.ok) assert.match(tooSmall.message, /0\.5 and 100,000 USDT/i);

  const missingKey = evaluateCryptoWithdrawReadiness({
    treasuryKey: '',
    toAddress: TEST_TO_ADDRESS,
    amount: 5,
    minCrypto: 0.5,
    maxCrypto: 100000,
    routeFound: true,
    symbol: 'USDC',
  });
  assert.equal(missingKey.ok, false);
  if (!missingKey.ok) assert.match(missingKey.message, /not configured/i);

  const valid = evaluateCryptoWithdrawReadiness({
    treasuryKey: TEST_TREASURY_KEY,
    toAddress: TEST_TO_ADDRESS,
    amount: 5,
    minCrypto: 0.5,
    maxCrypto: 100000,
    routeFound: true,
    symbol: 'USDC',
  });
  assert.deepEqual(valid, { ok: true });
});

function makeServiceWithUser(opts?: {
  usdcBalance?: number;
  kycTier?: string;
  ngnPerUsdt?: number;
}) {
  const prisma = createInMemoryPrisma();
  const textileStub: any = {
    getLiveRate: async () => ({
      pair: 'USDT_NGN',
      chainId: 42220,
      network: 'Celo Mainnet',
      ngnPerUsdt: opts?.ngnPerUsdt ?? 1500,
      bid: null,
      ask: null,
      availableUsdtLiquidity: 10000,
      source: 'fallback',
      swapUrl: 'https://app.textile.fi',
      updatedAt: new Date().toISOString(),
    }),
  };
  const service = new CeloService(prisma, textileStub);
  return { prisma, service };
}

test('CeloService.status exposes multi-chain routes beyond Celo', () => {
  const { service } = makeServiceWithUser();
  const prevChain = process.env.CELO_CHAIN_ID;
  process.env.CELO_CHAIN_ID = '42220';
  try {
    const status = service.status();
    const routeIds = status.routes.map((r: any) => r.id);
    assert.ok(routeIds.includes('base_usdc'));
    assert.ok(routeIds.includes('arbitrum_usdc'));
    assert.ok(routeIds.includes('polygon_usdc'));
    assert.ok(routeIds.includes('optimism_usdc'));
    assert.ok(routeIds.includes('celo_usdc'));
    assert.ok(routeIds.includes('celo_usdt'));
    assert.ok(routeIds.includes('celo_cusd'));
    assert.equal(status.minCryptoWithdraw, 0.5);
    assert.equal(status.maxCryptoWithdraw, 100000);
  } finally {
    if (prevChain === undefined) delete process.env.CELO_CHAIN_ID;
    else process.env.CELO_CHAIN_ID = prevChain;
  }
});

test('CeloService.withdrawCrypto rejects insufficient USDC balance and unknown routes', async () => {
  const { prisma, service } = makeServiceWithUser();
  const prevKey = process.env.CELO_TREASURY_PRIVATE_KEY;
  const prevChain = process.env.CELO_CHAIN_ID;
  process.env.CELO_TREASURY_PRIVATE_KEY = TEST_TREASURY_KEY;
  process.env.CELO_CHAIN_ID = '42220';

  try {
    await prisma.user.create({
      data: {
        id: 'u-crypto-1',
        username: 'cryptouser1',
        displayName: 'Crypto User',
        kycTier: 'TIER1',
        pinHash: 'h',
      },
    });
    await prisma.wallet.create({
      data: {
        userId: 'u-crypto-1',
        available: 50000,
        usdcBalance: 2,
      },
    });

    await assert.rejects(
      () => service.withdrawCrypto('u-crypto-1', TEST_TO_ADDRESS, 5, 'solana_usdc'),
      /unsupported crypto network/i,
    );

    await assert.rejects(
      () => service.withdrawCrypto('u-crypto-1', TEST_TO_ADDRESS, 5, 'base_usdc'),
      /insufficient usdc balance/i,
    );
  } finally {
    if (prevKey === undefined) delete process.env.CELO_TREASURY_PRIVATE_KEY;
    else process.env.CELO_TREASURY_PRIVATE_KEY = prevKey;
    if (prevChain === undefined) delete process.env.CELO_CHAIN_ID;
    else process.env.CELO_CHAIN_ID = prevChain;
  }
});

test('CeloService.withdrawCrypto atomically refunds usdcBalance when on-chain send fails', async () => {
  const { prisma, service } = makeServiceWithUser({ ngnPerUsdt: 1500 });
  const prevKey = process.env.CELO_TREASURY_PRIVATE_KEY;
  const prevChain = process.env.CELO_CHAIN_ID;
  process.env.CELO_TREASURY_PRIVATE_KEY = TEST_TREASURY_KEY;
  process.env.CELO_CHAIN_ID = '42220';

  try {
    await prisma.user.create({
      data: {
        id: 'u-crypto-2',
        username: 'cryptouser2',
        displayName: 'Crypto User 2',
        kycTier: 'TIER1',
        pinHash: 'h',
      },
    });
    await prisma.wallet.create({
      data: {
        userId: 'u-crypto-2',
        available: 0,
        usdcBalance: 12.5,
      },
    });

    let capturedChainId = 0;
    (service as any).makeProvider = (_rpcUrl: string, chainId: number) => {
      capturedChainId = chainId;
      throw Object.assign(new Error('Simulated RPC outage'), {
        shortMessage: 'Simulated RPC outage; balance refunded',
      });
    };

    await assert.rejects(
      () => service.withdrawCrypto('u-crypto-2', TEST_TO_ADDRESS, 5, 'base_usdc'),
      /Simulated RPC outage; balance refunded/,
    );

    assert.equal(capturedChainId, 8453);
    const walletAfter = await prisma.wallet.findUnique({ where: { userId: 'u-crypto-2' } });
    assert.equal(walletAfter.usdcBalance, 12.5);

    const txs = await prisma.transaction.findMany({ where: { userId: 'u-crypto-2' } });
    assert.equal(txs.length, 1);
    assert.equal(txs[0].status, 'FAILED');
    assert.equal(txs[0].metadata.rail, 'CRYPTO_WITHDRAW');
    assert.equal(txs[0].metadata.network, 'Base');
  } finally {
    if (prevKey === undefined) delete process.env.CELO_TREASURY_PRIVATE_KEY;
    else process.env.CELO_TREASURY_PRIVATE_KEY = prevKey;
    if (prevChain === undefined) delete process.env.CELO_CHAIN_ID;
    else process.env.CELO_CHAIN_ID = prevChain;
  }
});
