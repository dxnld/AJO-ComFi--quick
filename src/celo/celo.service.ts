import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { toDataSuffix } from '@celo/attribution-tags';
import { ethers } from 'ethers';
import { PrismaService } from '../prisma.service';
import { assertWithin, assertBalanceCap } from '../kyc/limits';
import { TextileService } from './textile.service';
import {
  EvmDepositRoute,
  batchItems,
  computeScanChunks,
  computeTreasurySummary,
  getEvmDepositRoutes,
} from './deposit-scanner';
import {
  evaluateCeloTreasuryReadiness,
  evaluateCryptoWithdrawReadiness,
  hasValidTreasuryKey,
} from './celo-withdraw-guards';

const ERC20_ABI = [
  'function decimals() view returns (uint8)',
  'function balanceOf(address owner) view returns (uint256)',
  'function transfer(address to, uint256 value) returns (bool)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
];

const CELO_MAINNET_CHAIN_ID = 42220;
const CELO_MAINNET_RPC = 'https://forno.celo.org';
const CELO_MAINNET_CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const CELO_MAINNET_USDC = '0xcebA9300f2b948710d2653dD7B07f33A8B32118C';
const CELO_SEPOLIA_RPC = 'https://forno.celo-sepolia.celo-testnet.org';
const CELO_SEPOLIA_CNGN = '0x25ee8dCcDcF1b028FDC68dcFa89333c51A5C5335';

export const DEFAULT_CELO_BUILDER_TAG = 'celo_691a2f18554c';

export function resolveCeloBuilderTag(
  raw = process.env.CELO_BUILDER_TAG,
): string {
  const trimmed = (raw || '').trim();
  return trimmed || DEFAULT_CELO_BUILDER_TAG;
}

export function getCeloAttributionSuffixHex(
  raw = process.env.CELO_BUILDER_TAG,
): string {
  const tag = resolveCeloBuilderTag(raw);
  const cleanedHex = tag.replace(/^0x/i, '');
  if (
    /^[0-9a-fA-F]+8021802180218021$/i.test(cleanedHex) &&
    cleanedHex.length % 2 === 0
  ) {
    return cleanedHex;
  }
  const codes = tag
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const effectiveCodes = codes.length > 0 ? codes : [DEFAULT_CELO_BUILDER_TAG];
  return toDataSuffix(
    effectiveCodes.length === 1 ? effectiveCodes[0] : effectiveCodes,
  ).replace(/^0x/i, '');
}

export function appendAttributionSuffix(
  data: string,
  raw = process.env.CELO_BUILDER_TAG,
): string {
  const suffixHex = getCeloAttributionSuffixHex(raw);
  return `${data}${suffixHex}`;
}

@Injectable()
export class CeloService implements OnModuleInit, OnModuleDestroy {
  private scanTimer?: NodeJS.Timeout;
  private scanning = false;

  constructor(
    private prisma: PrismaService,
    private textile: TextileService,
  ) {}

  isEnabled(): boolean {
    return process.env.CELO_ENABLED !== 'false';
  }

  private makeProvider(rpcUrl: string, chainId: number): ethers.JsonRpcProvider {
    const req = new ethers.FetchRequest(rpcUrl);
    req.timeout = 6000;
    const network = ethers.Network.from(chainId);
    return new ethers.JsonRpcProvider(req, network, { staticNetwork: network });
  }

  private getTreasuryPublicAddress(): string | null {
    const explicit = (process.env.CELO_TREASURY_ADDRESS || '').trim();
    if (explicit && ethers.isAddress(explicit)) return explicit;
    const key = (process.env.CELO_TREASURY_PRIVATE_KEY || '').trim();
    if (!key) return null;
    try {
      return new ethers.Wallet(key).address;
    } catch {
      return null;
    }
  }

  private getActiveStablecoinRoutes(cfg: ReturnType<CeloService['config']>): EvmDepositRoute[] {
    return getEvmDepositRoutes({
      mainnet: cfg.chainId === CELO_MAINNET_CHAIN_ID,
      celoRpcUrl: cfg.rpcUrl,
      celoUsdcAddress: cfg.usdcAddress,
    });
  }

  private config() {
    const chainId = Number(process.env.CELO_CHAIN_ID || CELO_MAINNET_CHAIN_ID);
    const mainnet = chainId === CELO_MAINNET_CHAIN_ID;
    return {
      enabled: this.isEnabled(),
      chainId,
      network: mainnet ? 'Celo Mainnet' : 'Celo Sepolia Testnet',
      explorerUrl: mainnet ? 'https://celoscan.io' : 'https://sepolia.celoscan.io',
      rpcUrl:
        process.env.CELO_RPC_URL ||
        (mainnet ? CELO_MAINNET_RPC : CELO_SEPOLIA_RPC),
      cngnAddress:
        process.env.CELO_CNGN_ADDRESS ||
        (mainnet ? CELO_MAINNET_CNGN : CELO_SEPOLIA_CNGN),
      usdcAddress:
        process.env.CELO_USDC_ADDRESS || (mainnet ? CELO_MAINNET_USDC : ''),
      depositConfigured: Boolean(process.env.CELO_MASTER_MNEMONIC),
      withdrawConfigured: hasValidTreasuryKey(process.env.CELO_TREASURY_PRIVATE_KEY),
      treasuryAddress: this.getTreasuryPublicAddress(),
      attributionConfigured: Boolean(resolveCeloBuilderTag()),
      onramperConfigured: Boolean(
        (process.env.ONRAMPER_API_KEY || process.env.VITE_ONRAMPER_API_KEY || '').trim(),
      ),
      minWithdraw: 500,
      maxWithdraw: 50000,
      minCryptoWithdraw: 0.5,
      maxCryptoWithdraw: 100000,
    };
  }

  status() {
    const cfg = this.config();
    const { rpcUrl: _rpc, ...publicStatus } = cfg;
    const routes = this.getActiveStablecoinRoutes(cfg).map(
      ({ rpcUrl: _routeRpc, maxRange: _mr, confirmLag: _cl, initialLookback: _il, refPrefix: _rp, txRail: _tr, ...pub }) => pub,
    );
    return {
      ...publicStatus,
      routes,
    };
  }

  onModuleInit() {
    this.scanTimer = setInterval(() => {
      const cfg = this.config();
      if (cfg.enabled && cfg.depositConfigured && cfg.rpcUrl && cfg.cngnAddress) {
        void this.scanDeposits().catch(() => {});
      }
    }, 30000);
    this.scanTimer.unref();
  }

  onModuleDestroy() {
    if (this.scanTimer) clearInterval(this.scanTimer);
  }

  async transfers(userId: string) {
    const rows = await this.prisma.celoTransfer.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    return rows.map((r: any) => ({
      ...r,
      asset: r.asset || 'CNGN',
      amountAsset:
        r.amountAsset !== null && r.amountAsset !== undefined
          ? Number(r.amountAsset)
          : Number(r.amountNgn || 0),
      amountNgn: Number(r.amountNgn || 0),
    }));
  }

  async getDepositAddress(userId: string) {
    if (!this.isEnabled()) {
      throw new ForbiddenException('Celo cNGN rail is currently disabled');
    }
    const existing = await this.prisma.celoAddress.findUnique({ where: { userId } });
    if (existing) {
      return {
        address: existing.address,
        ...this.status(),
      };
    }

    const mnemonic = process.env.CELO_MASTER_MNEMONIC;
    if (!mnemonic) {
      throw new BadRequestException(
        'Celo deposit address derivation requires CELO_MASTER_MNEMONIC to be configured on the server.',
      );
    }

    const all = await this.prisma.celoAddress.findMany({
      orderBy: { index: 'desc' },
      take: 1,
    });
    const nextIndex = all.length > 0 ? all[0].index + 1 : 0;
    const wallet = ethers.HDNodeWallet.fromPhrase(
      mnemonic,
      undefined,
      `m/44'/60'/0'/0/${nextIndex}`,
    );

    const created = await this.prisma.celoAddress.create({
      data: {
        userId,
        index: nextIndex,
        address: wallet.address,
      },
    });

    return {
      address: created.address,
      ...this.status(),
    };
  }

  async withdraw(userId: string, toAddress: string, amount: number) {
    if (!this.isEnabled()) {
      throw new ForbiddenException('Celo cNGN rail is currently disabled');
    }
    const cfg = this.config();
    const treasuryKey = (process.env.CELO_TREASURY_PRIVATE_KEY || '').trim();
    const readiness = evaluateCeloTreasuryReadiness({
      treasuryKey,
      toAddress,
      amount,
      minWithdraw: cfg.minWithdraw,
      maxWithdraw: cfg.maxWithdraw,
    });
    if (!readiness.ok) {
      throw new BadRequestException(readiness.message);
    }

    await assertWithin(this.prisma, userId, 'WITHDRAWAL', amount);
    const reference = `CELO-${randomUUID()}`;

    await this.prisma.$transaction(async (tx) => {
      const debited = await tx.wallet.updateMany({
        where: { userId, available: { gte: amount } },
        data: { available: { decrement: amount } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient balance');
      }
      await tx.transaction.create({
        data: {
          userId,
          type: 'WITHDRAWAL',
          amount,
          status: 'PENDING',
          reference,
          metadata: { rail: 'CELO_CNGN', toAddress, chainId: cfg.chainId },
        },
      });
    });

    try {
      const provider = new ethers.JsonRpcProvider(cfg.rpcUrl);
      const signer = new ethers.Wallet(treasuryKey, provider);
      const token = new ethers.Contract(cfg.cngnAddress, ERC20_ABI, signer);
      const decimals = Number(await token.decimals());
      const value = ethers.parseUnits(amount.toFixed(Math.min(6, decimals)), decimals);
      const populated = await token.transfer.populateTransaction(
        toAddress,
        value,
      );
      populated.data = appendAttributionSuffix(populated.data);
      const txResp = await signer.sendTransaction(populated);
      await this.prisma.$transaction([
        this.prisma.celoTransfer.create({
          data: {
            userId,
            direction: 'WITHDRAWAL',
            txHash: txResp.hash,
            logIndex: 0,
            toAddress,
            asset: 'CNGN',
            amountAsset: amount,
            amountNgn: amount,
            status: 'COMPLETED',
          },
        }),
        this.prisma.transaction.update({
          where: { reference },
          data: {
            status: 'COMPLETED',
            metadata: { rail: 'CELO_CNGN', toAddress, txHash: txResp.hash, chainId: cfg.chainId },
          },
        }),
      ]);
      return {
        reference,
        txHash: txResp.hash,
        status: 'COMPLETED',
        amount,
        toAddress,
        currency: 'NGN',
      };
    } catch (err: any) {
      await this.prisma.$transaction([
        this.prisma.wallet.update({
          where: { userId },
          data: { available: { increment: amount } },
        }),
        this.prisma.transaction.update({
          where: { reference },
          data: { status: 'FAILED' },
        }),
      ]);
      throw new BadRequestException(err?.shortMessage || 'Celo transfer failed; balance refunded');
    }
  }

  async withdrawCrypto(
    userId: string,
    toAddress: string,
    amountCrypto: number,
    routeId = 'base_usdc',
  ) {
    if (!this.isEnabled()) {
      throw new ForbiddenException('Crypto rail is currently disabled');
    }

    const cfg = this.config();
    const routes = this.getActiveStablecoinRoutes(cfg);
    const cleanRouteId = (routeId || 'base_usdc').trim().toLowerCase();
    const route = routes.find((r) => r.id === cleanRouteId);
    const cleanAmount = Number(Number(amountCrypto).toFixed(6));
    const treasuryKey = (process.env.CELO_TREASURY_PRIVATE_KEY || '').trim();

    const readiness = evaluateCryptoWithdrawReadiness({
      treasuryKey,
      toAddress,
      amount: cleanAmount,
      minCrypto: cfg.minCryptoWithdraw,
      maxCrypto: cfg.maxCryptoWithdraw,
      routeFound: Boolean(route),
      symbol: route?.symbol,
    });
    if (!readiness.ok) {
      throw new BadRequestException(readiness.message);
    }

    const activeRoute = route!;
    const rate = await this.textile.getLiveRate();
    const ngnEquivalent = Number((cleanAmount * rate.ngnPerUsdt).toFixed(2));
    await assertWithin(this.prisma, userId, 'WITHDRAWAL', ngnEquivalent);

    const reference = `CRYPTO-${randomUUID()}`;
    const baseMeta = {
      rail: 'CRYPTO_WITHDRAW',
      routeId: activeRoute.id,
      asset: activeRoute.symbol,
      assetCode: activeRoute.assetCode,
      network: activeRoute.network,
      shortNetwork: activeRoute.shortNetwork,
      explorerUrl: activeRoute.explorerUrl,
      toAddress,
      chainId: activeRoute.chainId,
      amountCrypto: cleanAmount,
      ngnEquivalent,
    };

    await this.prisma.$transaction(async (tx) => {
      const debited = await tx.wallet.updateMany({
        where: { userId, usdcBalance: { gte: cleanAmount } },
        data: { usdcBalance: { decrement: cleanAmount } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient USDC balance');
      }
      await tx.transaction.create({
        data: {
          userId,
          type: 'WITHDRAWAL',
          amount: cleanAmount,
          status: 'PENDING',
          reference,
          metadata: baseMeta,
        },
      });
    });

    try {
      const provider = this.makeProvider(activeRoute.rpcUrl, activeRoute.chainId);
      const signer = new ethers.Wallet(treasuryKey, provider);
      const token = new ethers.Contract(activeRoute.tokenAddress, ERC20_ABI, signer);
      const treasuryRawBal = await token.balanceOf(signer.address).catch(() => null);
      if (treasuryRawBal !== null) {
        const treasuryBal = Number(ethers.formatUnits(treasuryRawBal, activeRoute.decimals));
        if (treasuryBal < cleanAmount) {
          const msg = `Payout wallet (${signer.address.slice(0, 6)}...${signer.address.slice(-4)}) holds ${treasuryBal.toFixed(4)} ${activeRoute.symbol} on ${activeRoute.shortNetwork}; balance refunded`;
          const e: any = new Error(msg);
          e.shortMessage = msg;
          throw e;
        }
      }
      const value = ethers.parseUnits(
        cleanAmount.toFixed(Math.min(6, activeRoute.decimals)),
        activeRoute.decimals,
      );
      const populated = await token.transfer.populateTransaction(toAddress, value);
      if (activeRoute.chainId === CELO_MAINNET_CHAIN_ID && populated.data) {
        populated.data = appendAttributionSuffix(populated.data);
      }
      const txResp = await signer.sendTransaction(populated);

      await this.prisma.$transaction([
        this.prisma.celoTransfer.create({
          data: {
            userId,
            direction: 'WITHDRAWAL',
            txHash: txResp.hash,
            logIndex: 0,
            toAddress,
            asset: activeRoute.assetCode,
            amountAsset: cleanAmount,
            amountNgn: ngnEquivalent,
            status: 'COMPLETED',
          },
        }),
        this.prisma.transaction.update({
          where: { reference },
          data: {
            status: 'COMPLETED',
            metadata: { ...baseMeta, txHash: txResp.hash },
          },
        }),
      ]);

      return {
        reference,
        txHash: txResp.hash,
        status: 'COMPLETED',
        amount: cleanAmount,
        symbol: activeRoute.symbol,
        network: activeRoute.network,
        explorerUrl: activeRoute.explorerUrl,
        toAddress,
        currency: activeRoute.symbol,
      };
    } catch (err: any) {
      await this.prisma.$transaction([
        this.prisma.wallet.update({
          where: { userId },
          data: { usdcBalance: { increment: cleanAmount } },
        }),
        this.prisma.transaction.update({
          where: { reference },
          data: { status: 'FAILED' },
        }),
      ]);
      throw new BadRequestException(
        err?.shortMessage || 'Crypto transfer failed; balance refunded',
      );
    }
  }

  async convertUsdcToNgn(userId: string, amountUsdc: number) {
    if (!this.isEnabled()) {
      throw new ForbiddenException('Celo digital asset rail is currently disabled');
    }
    if (!Number.isFinite(amountUsdc) || amountUsdc < 0.01 || amountUsdc > 100000) {
      throw new BadRequestException(
        'Conversion amount must be between 0.01 and 100,000 USDC',
      );
    }

    const quote = await this.textile.quoteUsdcToNgn(amountUsdc);
    if (!(quote.netNgn > 0)) {
      throw new BadRequestException('Conversion amount is too small');
    }

    await assertBalanceCap(this.prisma, userId, quote.netNgn);
    const reference = `CNV-${randomUUID()}`;

    const updated = await this.prisma.$transaction(async (tx) => {
      const debited = await tx.wallet.updateMany({
        where: { userId, usdcBalance: { gte: quote.amountUsdc } },
        data: { usdcBalance: { decrement: quote.amountUsdc } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient USDC balance');
      }

      const wallet = await tx.wallet.update({
        where: { userId },
        data: { available: { increment: quote.netNgn } },
      });

      await tx.transaction.create({
        data: {
          userId,
          type: 'USDC_CONVERSION',
          amount: quote.netNgn,
          status: 'COMPLETED',
          reference,
          metadata: {
            rail: 'USDC_TO_NGN',
            asset: 'USDC',
            amountUsdc: quote.amountUsdc,
            rateNgnPerUsdc: quote.rateNgnPerUsdc,
            feeBps: quote.feeBps,
            feeUsdc: quote.feeUsdc,
            feeNgn: quote.feeNgn,
            grossNgn: quote.grossNgn,
            netNgn: quote.netNgn,
            source: quote.source,
          },
        },
      });

      return wallet;
    });

    try {
      await this.prisma.notification.create({
        data: {
          userId,
          title: 'USDC converted to Naira',
          body: `Converted ${quote.amountUsdc} USDC to ₦${quote.netNgn.toLocaleString('en-NG')} in your AJO Naira wallet.`,
        },
      });
    } catch {
      // non-fatal
    }

    return {
      reference,
      status: 'COMPLETED',
      ...quote,
      available: Number(updated.available),
      usdcBalance: Number((updated as any).usdcBalance || 0),
      currency: 'NGN',
    };
  }

  async convertNgnToUsdc(userId: string, amountNgn: number) {
    if (!this.isEnabled()) {
      throw new ForbiddenException('Celo digital asset rail is currently disabled');
    }
    if (!Number.isFinite(amountNgn) || amountNgn < 100 || amountNgn > 10000000) {
      throw new BadRequestException(
        'Conversion amount must be between ₦100 and ₦10,000,000',
      );
    }

    const quote = await this.textile.quoteNgnToUsdc(amountNgn);
    if (!(quote.netUsdc > 0)) {
      throw new BadRequestException('Conversion amount is too small');
    }

    const reference = `CNV-${randomUUID()}`;

    const updated = await this.prisma.$transaction(async (tx) => {
      const debited = await tx.wallet.updateMany({
        where: { userId, available: { gte: quote.amountNgn } },
        data: { available: { decrement: quote.amountNgn } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient Naira balance');
      }

      const wallet = await tx.wallet.update({
        where: { userId },
        data: { usdcBalance: { increment: quote.netUsdc } },
      });

      await tx.transaction.create({
        data: {
          userId,
          type: 'USDC_CONVERSION',
          amount: quote.amountNgn,
          status: 'COMPLETED',
          reference,
          metadata: {
            rail: 'NGN_TO_USDC',
            asset: 'USDC',
            amountNgn: quote.amountNgn,
            amountUsdc: quote.netUsdc,
            rateNgnPerUsdc: quote.rateNgnPerUsdc,
            feeBps: quote.feeBps,
            feeNgn: quote.feeNgn,
            feeUsdc: quote.feeUsdc,
            netNgn: quote.netNgn,
            netUsdc: quote.netUsdc,
            source: quote.source,
          },
        },
      });

      return wallet;
    });

    try {
      await this.prisma.notification.create({
        data: {
          userId,
          title: 'Naira converted to USDC',
          body: `Converted ₦${quote.amountNgn.toLocaleString('en-NG')} to ${quote.netUsdc} USDC.`,
        },
      });
    } catch {
      // non-fatal
    }

    return {
      reference,
      status: 'COMPLETED',
      ...quote,
      available: Number(updated.available),
      usdcBalance: Number((updated as any).usdcBalance || 0),
      currency: 'USDC',
    };
  }

  private async scanTokenDeposits(
    provider: ethers.JsonRpcProvider,
    byAddr: Map<string, any>,
    confirmedBlock: number,
    chainId: number,
    asset: 'CNGN' | 'USDC',
    tokenAddress: string,
    cursorId: 'cngn' | 'usdc',
  ): Promise<number> {
    if (!tokenAddress || !ethers.isAddress(tokenAddress) || byAddr.size === 0) {
      return 0;
    }

    const cursor = await this.prisma.celoCursor.findUnique({ where: { id: cursorId } });
    const chunks = computeScanChunks(cursor?.lastBlock ?? null, confirmedBlock, 4000, 25);
    if (chunks.length === 0) return 0;

    const token = new ethers.Contract(tokenAddress, ERC20_ABI, provider);
    const decimals = Number(await token.decimals());
    const addrBatches = batchItems(
      Array.from(byAddr.values()).map((a) => a.address),
      50,
    );

    let creditedCount = 0;

    for (const chunk of chunks) {
      for (const batch of addrBatches) {
        const filter = token.filters.Transfer(null, batch);
        const logs = await token.queryFilter(filter, chunk.fromBlock, chunk.toBlock);

        for (const log of logs) {
          const parsed = token.interface.parseLog(log);
          if (!parsed) continue;
          const to = String(parsed.args[1]).toLowerCase();
          const owner = byAddr.get(to);
          if (!owner) continue;

          const amountAsset = Number(ethers.formatUnits(parsed.args[2], decimals));
          if (!(amountAsset > 0)) continue;

          const txHash = log.transactionHash;
          const logIndex = log.index;
          const existing = await this.prisma.celoTransfer.findUnique({
            where: { txHash_logIndex: { txHash, logIndex } },
          });
          if (existing) continue;

          if (asset === 'CNGN') {
            await this.prisma.$transaction([
              this.prisma.celoTransfer.create({
                data: {
                  userId: owner.userId,
                  direction: 'DEPOSIT',
                  txHash,
                  logIndex,
                  toAddress: owner.address,
                  asset: 'CNGN',
                  amountAsset,
                  amountNgn: amountAsset,
                  status: 'COMPLETED',
                },
              }),
              this.prisma.wallet.update({
                where: { userId: owner.userId },
                data: { available: { increment: amountAsset } },
              }),
              this.prisma.transaction.create({
                data: {
                  userId: owner.userId,
                  type: 'DEPOSIT',
                  amount: amountAsset,
                  status: 'COMPLETED',
                  reference: `CNGN-${txHash.slice(0, 12)}-${logIndex}`,
                  metadata: {
                    rail: 'CELO_CNGN',
                    asset: 'CNGN',
                    txHash,
                    logIndex,
                    chainId,
                  },
                },
              }),
              this.prisma.notification.create({
                data: {
                  userId: owner.userId,
                  title: 'cNGN deposit received',
                  body: `₦${amountAsset.toLocaleString('en-NG')} has been credited to your wallet via Celo cNGN.`,
                },
              }),
            ]);
            creditedCount += 1;
          } else {
            await this.prisma.$transaction([
              this.prisma.celoTransfer.create({
                data: {
                  userId: owner.userId,
                  direction: 'DEPOSIT',
                  txHash,
                  logIndex,
                  toAddress: owner.address,
                  asset: 'USDC',
                  amountAsset,
                  amountNgn: 0,
                  status: 'COMPLETED',
                },
              }),
              this.prisma.wallet.update({
                where: { userId: owner.userId },
                data: { usdcBalance: { increment: amountAsset } },
              }),
              this.prisma.transaction.create({
                data: {
                  userId: owner.userId,
                  type: 'DEPOSIT',
                  amount: amountAsset,
                  status: 'COMPLETED',
                  reference: `USDC-${txHash.slice(0, 12)}-${logIndex}`,
                  metadata: {
                    rail: 'CELO_USDC',
                    asset: 'USDC',
                    amountUsdc: amountAsset,
                    txHash,
                    logIndex,
                    chainId,
                  },
                },
              }),
              this.prisma.notification.create({
                data: {
                  userId: owner.userId,
                  title: 'USDC received on Celo',
                  body: `${amountAsset.toLocaleString('en-US', { maximumFractionDigits: 6 })} USDC has been credited to your USDC balance on Celo.`,
                },
              }),
            ]);
            creditedCount += 1;
          }
        }
      }

      await this.prisma.celoCursor.upsert({
        where: { id: cursorId },
        create: { id: cursorId, lastBlock: chunk.toBlock },
        update: { lastBlock: chunk.toBlock },
      });
    }

    return creditedCount;
  }

  private async scanStablecoinRoute(
    route: EvmDepositRoute,
    byAddr: Map<string, any>,
  ): Promise<{ creditedCount: number; confirmedBlock?: number }> {
    if (!route.tokenAddress || !ethers.isAddress(route.tokenAddress) || byAddr.size === 0) {
      return { creditedCount: 0 };
    }

    const provider = this.makeProvider(route.rpcUrl, route.chainId);
    const latest = await provider.getBlockNumber();
    const confirmedBlock = latest - route.confirmLag;
    if (confirmedBlock <= 0) {
      return { creditedCount: 0 };
    }

    const cursor = await this.prisma.celoCursor.findUnique({
      where: { id: route.cursorId },
    });
    const chunks = computeScanChunks(
      cursor?.lastBlock ?? null,
      confirmedBlock,
      route.maxRange,
      25,
      route.initialLookback,
    );
    if (chunks.length === 0) {
      return { creditedCount: 0, confirmedBlock };
    }

    const token = new ethers.Contract(route.tokenAddress, ERC20_ABI, provider);
    const addrBatches = batchItems(
      Array.from(byAddr.values()).map((a) => a.address),
      50,
    );

    let creditedCount = 0;

    for (const chunk of chunks) {
      for (const batch of addrBatches) {
        const filter = token.filters.Transfer(null, batch);
        const logs = await token.queryFilter(filter, chunk.fromBlock, chunk.toBlock);

        for (const log of logs) {
          const parsed = token.interface.parseLog(log);
          if (!parsed) continue;
          const to = String(parsed.args[1]).toLowerCase();
          const owner = byAddr.get(to);
          if (!owner) continue;

          const amountAsset = Number(ethers.formatUnits(parsed.args[2], route.decimals));
          if (!(amountAsset > 0)) continue;

          const txHash = log.transactionHash;
          const logIndex = log.index;
          const existing = await this.prisma.celoTransfer.findUnique({
            where: { txHash_logIndex: { txHash, logIndex } },
          });
          if (existing) continue;

          const creditAmount = Number(amountAsset.toFixed(6));
          if (!(creditAmount > 0)) continue;

          await this.prisma.$transaction([
            this.prisma.celoTransfer.create({
              data: {
                userId: owner.userId,
                direction: 'DEPOSIT',
                txHash,
                logIndex,
                toAddress: owner.address,
                asset: route.assetCode,
                amountAsset: creditAmount,
                amountNgn: 0,
                status: 'COMPLETED',
              },
            }),
            this.prisma.wallet.update({
              where: { userId: owner.userId },
              data: { usdcBalance: { increment: creditAmount } },
            }),
            this.prisma.transaction.create({
              data: {
                userId: owner.userId,
                type: 'DEPOSIT',
                amount: creditAmount,
                status: 'COMPLETED',
                reference: `${route.refPrefix}-${txHash.slice(0, 12)}-${logIndex}`,
                metadata: {
                  rail: route.txRail,
                  network: route.network,
                  shortNetwork: route.shortNetwork,
                  asset: route.symbol,
                  assetCode: route.assetCode,
                  amountUsdc: creditAmount,
                  explorerUrl: route.explorerUrl,
                  txHash,
                  logIndex,
                  chainId: route.chainId,
                },
              },
            }),
            this.prisma.notification.create({
              data: {
                userId: owner.userId,
                title: `${route.symbol} received on ${route.shortNetwork}`,
                body: `${creditAmount.toLocaleString('en-US', { maximumFractionDigits: 6 })} ${route.symbol} on ${route.network} has been credited to your USDC treasury balance.`,
              },
            }),
          ]);
          creditedCount += 1;
        }
      }

      await this.prisma.celoCursor.upsert({
        where: { id: route.cursorId },
        create: { id: route.cursorId, lastBlock: chunk.toBlock },
        update: { lastBlock: chunk.toBlock },
      });
    }

    return { creditedCount, confirmedBlock };
  }

  async scanDeposits(): Promise<{
    scanned: boolean;
    creditedCount: number;
    confirmedBlock?: number;
  }> {
    if (this.scanning) {
      return { scanned: false, creditedCount: 0 };
    }
    this.scanning = true;
    let creditedCount = 0;
    try {
      const cfg = this.config();
      if (!cfg.enabled || !cfg.depositConfigured || !cfg.rpcUrl) {
        return { scanned: false, creditedCount: 0 };
      }
      const addresses = await this.prisma.celoAddress.findMany();
      if (addresses.length === 0) {
        return { scanned: true, creditedCount: 0 };
      }

      const byAddr = new Map(addresses.map((a) => [a.address.toLowerCase(), a]));
      const celoProvider = this.makeProvider(cfg.rpcUrl, cfg.chainId);
      const celoLatest = await celoProvider.getBlockNumber().catch(() => 0);
      const confirmedBlock = celoLatest > 5 ? celoLatest - 5 : 0;

      const cngnPromise =
        confirmedBlock > 0 && cfg.cngnAddress
          ? this.scanTokenDeposits(
              celoProvider,
              byAddr,
              confirmedBlock,
              cfg.chainId,
              'CNGN',
              cfg.cngnAddress,
              'cngn',
            ).catch(() => 0)
          : Promise.resolve(0);

      const routes = this.getActiveStablecoinRoutes(cfg);
      const routeResults = await Promise.allSettled([
        cngnPromise,
        ...routes.map((route) => this.scanStablecoinRoute(route, byAddr)),
      ]);

      for (const res of routeResults) {
        if (res.status === 'fulfilled') {
          if (typeof res.value === 'number') {
            creditedCount += res.value;
          } else {
            creditedCount += res.value.creditedCount;
          }
        }
      }

      return {
        scanned: true,
        creditedCount,
        ...(confirmedBlock > 0 ? { confirmedBlock } : {}),
      };
    } finally {
      this.scanning = false;
    }
  }

  async scanDepositsForUser(userId: string) {
    const scan = await this.scanDeposits();
    const [wallet, transfers] = await Promise.all([
      this.prisma.wallet.findUnique({ where: { userId } }),
      this.transfers(userId),
    ]);
    return {
      ...scan,
      available: Number(wallet?.available ?? 0),
      usdcBalance: Number((wallet as any)?.usdcBalance ?? 0),
      transfers,
    };
  }

  async getTreasurySummary(userId: string) {
    const cfg = this.config();
    const excludeDemo = process.env.DEMO_LOGIN_ENABLED !== 'true';
    const [userWallet, agg, rate] = await Promise.all([
      this.prisma.wallet.findUnique({ where: { userId } }),
      this.prisma.wallet.aggregate({
        where: excludeDemo
          ? {
              user: {
                AND: [
                  { username: { not: 'judgedemo' } },
                  { email: { not: 'judge.demo@ajocomfi.app' } },
                ],
              },
            }
          : undefined,
        _sum: {
          available: true,
          pending: true,
          escrow: true,
          usdcBalance: true,
        },
      }),
      this.textile.getLiveRate(),
    ]);

    const summary = computeTreasurySummary({
      userWallet: {
        available: Number(userWallet?.available ?? 0),
        pending: Number(userWallet?.pending ?? 0),
        escrow: Number((userWallet as any)?.escrow ?? 0),
        usdcBalance: Number((userWallet as any)?.usdcBalance ?? 0),
      },
      platformTotals: {
        available: Number(agg?._sum?.available ?? 0),
        pending: Number(agg?._sum?.pending ?? 0),
        escrow: Number((agg as any)?._sum?.escrow ?? 0),
        usdcBalance: Number((agg as any)?._sum?.usdcBalance ?? 0),
      },
      rateNgnPerUsdc: rate.ngnPerUsdt,
    });

    return {
      ...summary,
      treasuryAddress: cfg.treasuryAddress,
      rateSource: rate.source,
      updatedAt: rate.updatedAt,
    };
  }
}
