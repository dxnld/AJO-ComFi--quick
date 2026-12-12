import { BadRequestException, Injectable } from '@nestjs/common';
import {
  calculateNgnToUsdcQuote,
  calculateUsdcToNgnQuote,
} from './usdc-conversion';

export const CELO_TEXTILE_CONTRACTS = {
  chainId: 42220,
  limitOrderReactor: '0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3',
  feeController: '0x356f4FBe18893997D2F893AE8860eD6060b4521d',
  permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
  tokens: {
    cNGN: {
      symbol: 'cNGN',
      address: '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f',
      decimals: 6,
    },
    USDT: {
      symbol: 'USDT',
      address: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e',
      decimals: 6,
    },
    USAT: {
      symbol: 'USAT',
      address: '0xD2ab3C9A02DBBAB236BfEC45D1d755DF4267F771',
      decimals: 6,
    },
    USDC: {
      symbol: 'USDC',
      address: '0xcebA9300f2b948710d2653dD7B07f33A8B32118C',
      decimals: 6,
    },
  },
} as const;

export interface LiveFxRate {
  pair: 'USDT_NGN';
  chainId: 42220;
  network: 'Celo Mainnet';
  ngnPerUsdt: number;
  bid: number | null;
  ask: number | null;
  availableUsdtLiquidity: number | null;
  source: 'textile_fx' | 'fallback';
  swapUrl: string;
  updatedAt: string;
}

@Injectable()
export class TextileService {
  private rateCache: { at: number; value: LiveFxRate } | null = null;

  async getLiveRate(): Promise<LiveFxRate> {
    if (
      this.rateCache &&
      this.rateCache.value.source === 'textile_fx' &&
      Date.now() - this.rateCache.at < 15_000
    ) {
      return this.rateCache.value;
    }

    let ngnPerUsdt = 0;
    let bid: number | null = null;
    let ask: number | null = null;
    let availableUsdtLiquidity: number | null = null;
    let source: 'textile_fx' | 'fallback' = 'fallback';

    const [tickerRes, previewRes] = await Promise.all([
      fetch('https://api.textilecredit.com/tickers?ticker_id=USDT_NGN', {
        signal: AbortSignal.timeout(1200),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('https://app.textilecredit.com/api/v2/rfq/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chainId: 42220,
          sellToken: CELO_TEXTILE_CONTRACTS.tokens.USDT.address,
          buyToken: CELO_TEXTILE_CONTRACTS.tokens.cNGN.address,
          sellAmount: '5000000',
        }),
        signal: AbortSignal.timeout(4000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    if (Array.isArray(tickerRes) && tickerRes[0]) {
      const t = tickerRes[0];
      const parsedLast = Number(t.last_price);
      if (parsedLast > 0) {
        ngnPerUsdt = parsedLast;
        bid = Number(t.bid) || null;
        ask = Number(t.ask) || null;
        source = 'textile_fx';
      }
    }

    const data = previewRes?.data;
    if (data?.status === 'preview') {
      const buyCngn = Number(data.buyAmount) / 1e6;
      const sellUsdt = Number(data.sellAmount) / 1e6;
      if (sellUsdt > 0 && buyCngn > 0) {
        ngnPerUsdt = Number((buyCngn / sellUsdt).toFixed(2));
        source = 'textile_fx';
      }
      if (data.availableSellAmount) {
        availableUsdtLiquidity = Number(
          (Number(data.availableSellAmount) / 1e6).toFixed(2),
        );
      }
    }

    const result: LiveFxRate = {
      pair: 'USDT_NGN',
      chainId: 42220,
      network: 'Celo Mainnet',
      ngnPerUsdt: ngnPerUsdt || 1440,
      bid,
      ask,
      availableUsdtLiquidity,
      source,
      swapUrl:
        'https://app.textilecredit.com/s/swap?sell=USDT&buy=cNGN&chainId=42220',
      updatedAt: new Date().toISOString(),
    };
    if (source === 'textile_fx') {
      this.rateCache = { at: Date.now(), value: result };
    }
    return result;
  }

  async previewQuote(
    direction: 'USDT_TO_CNGN' | 'CNGN_TO_USDT',
    amount: number,
  ) {
    if (!(amount > 0)) {
      throw new BadRequestException('Amount must be greater than zero');
    }

    const isUsdtIn = direction === 'USDT_TO_CNGN';
    const sellToken = isUsdtIn
      ? CELO_TEXTILE_CONTRACTS.tokens.USDT
      : CELO_TEXTILE_CONTRACTS.tokens.cNGN;
    const buyToken = isUsdtIn
      ? CELO_TEXTILE_CONTRACTS.tokens.cNGN
      : CELO_TEXTILE_CONTRACTS.tokens.USDT;

    if (isUsdtIn && amount < 1) {
      throw new BadRequestException(
        'Textile FX mainnet quotes require at least 1 USDT',
      );
    }
    if (!isUsdtIn && amount < 1500) {
      throw new BadRequestException(
        'Textile FX mainnet quotes require at least 1,500 cNGN',
      );
    }

    const atomicSell = BigInt(Math.round(amount * 10 ** sellToken.decimals)).toString();

    try {
      const res = await fetch('https://app.textilecredit.com/api/v2/rfq/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chainId: 42220,
          sellToken: sellToken.address,
          buyToken: buyToken.address,
          sellAmount: atomicSell,
        }),
        signal: AbortSignal.timeout(8000),
      });

      const body = await res.json().catch(() => null);
      const data = body?.data;

      if (res.ok && data?.status === 'preview') {
        const sellHuman = Number(data.sellAmount) / 10 ** sellToken.decimals;
        const buyHuman = Number(data.buyAmount) / 10 ** buyToken.decimals;
        const feeHuman = Number(data.feeAmount || 0) / 10 ** sellToken.decimals;
        const availHuman = data.availableSellAmount
          ? Number(data.availableSellAmount) / 10 ** sellToken.decimals
          : null;
        const ngnPerUsdt = isUsdtIn
          ? Number((buyHuman / sellHuman).toFixed(2))
          : Number((sellHuman / buyHuman).toFixed(2));

        return {
          status: 'preview',
          source: 'textile_fx',
          chainId: 42220,
          direction,
          sellSymbol: sellToken.symbol,
          buySymbol: buyToken.symbol,
          sellAmount: Number(sellHuman.toFixed(4)),
          buyAmount: Number(buyHuman.toFixed(4)),
          feeAmount: Number(feeHuman.toFixed(6)),
          ngnPerUsdt,
          availableSellLiquidity: availHuman
            ? Number(availHuman.toFixed(2))
            : null,
          reactorAddress: CELO_TEXTILE_CONTRACTS.limitOrderReactor,
          swapUrl: `https://app.textilecredit.com/s/swap?sell=${sellToken.symbol}&buy=${buyToken.symbol}&chainId=42220`,
          quotedAt: new Date().toISOString(),
        };
      }
    } catch {
      // fall through to ticker-derived estimate if RFQ is temporarily busy
    }

    const rate = await this.getLiveRate();
    const fee = Number((amount * 0.0002).toFixed(6));
    const netSell = amount - fee;
    const buyAmount = isUsdtIn
      ? Number((netSell * rate.ngnPerUsdt).toFixed(2))
      : Number((netSell / rate.ngnPerUsdt).toFixed(4));

    return {
      status: 'indicative',
      source: rate.source,
      chainId: 42220,
      direction,
      sellSymbol: sellToken.symbol,
      buySymbol: buyToken.symbol,
      sellAmount: amount,
      buyAmount,
      feeAmount: fee,
      ngnPerUsdt: rate.ngnPerUsdt,
      availableSellLiquidity: rate.availableUsdtLiquidity,
      reactorAddress: CELO_TEXTILE_CONTRACTS.limitOrderReactor,
      swapUrl: `https://app.textilecredit.com/s/swap?sell=${sellToken.symbol}&buy=${buyToken.symbol}&chainId=42220`,
      quotedAt: new Date().toISOString(),
    };
  }

  async quoteUsdcToNgn(amountUsdc: number) {
    if (!Number.isFinite(amountUsdc) || amountUsdc < 0.01) {
      throw new BadRequestException('Minimum USDC amount is 0.01 USDC');
    }
    const rate = await this.getLiveRate();
    const math = calculateUsdcToNgnQuote(amountUsdc, rate.ngnPerUsdt, 2);
    return {
      ...math,
      source: rate.source,
      chainId: 42220 as const,
      network: 'Celo Mainnet' as const,
      quotedAt: new Date().toISOString(),
    };
  }

  async quoteNgnToUsdc(amountNgn: number) {
    if (!Number.isFinite(amountNgn) || amountNgn < 100) {
      throw new BadRequestException('Minimum Naira amount is ₦100');
    }
    const rate = await this.getLiveRate();
    const math = calculateNgnToUsdcQuote(amountNgn, rate.ngnPerUsdt, 2);
    return {
      ...math,
      source: rate.source,
      chainId: 42220 as const,
      network: 'Celo Mainnet' as const,
      quotedAt: new Date().toISOString(),
    };
  }
}
