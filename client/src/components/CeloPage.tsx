import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bot,
  Check,
  Coins,
  Copy,
  ExternalLink,
  RefreshCw,
  Send,
  ShieldCheck,
  Wallet as WalletIcon,
} from 'lucide-react';
import { apiCall, naira, shortDate } from '../api';
import {
  CeloAgentStatus,
  CeloStatus,
  CeloTransferItem,
  EvmDepositRouteInfo,
  NgnToUsdcQuoteResult,
  ReviewData,
  TabName,
  TextileQuoteResult,
  TextileRateInfo,
  UsdcQuoteResult,
  WalletBalance,
} from '../types';

export function formatUsdc(v: number | undefined | null): string {
  return formatCrypto(v, 'USDC');
}

export function formatCrypto(
  v: number | undefined | null,
  symbol = 'USDC',
): string {
  const n = Number(v || 0);
  return `${n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  })} ${symbol}`;
}

function getCryptoRoutes(celoStatus: CeloStatus | null): EvmDepositRouteInfo[] {
  if (celoStatus?.routes?.length) return celoStatus.routes;
  return [
    {
      id: 'base_usdc',
      cursorId: 'base_usdc',
      chainId: 8453,
      network: 'Base',
      shortNetwork: 'Base',
      symbol: 'USDC',
      assetCode: 'BASE_USDC',
      tokenAddress: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
      decimals: 6,
      explorerUrl: 'https://basescan.org',
      channels: ['Bybit', 'Coinbase', 'Wallet'],
    },
    {
      id: 'arbitrum_usdc',
      cursorId: 'arbitrum_usdc',
      chainId: 42161,
      network: 'Arbitrum One',
      shortNetwork: 'Arbitrum',
      symbol: 'USDC',
      assetCode: 'ARB_USDC',
      tokenAddress: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
      decimals: 6,
      explorerUrl: 'https://arbiscan.io',
      channels: ['Bybit', 'Wallet'],
    },
    {
      id: 'polygon_usdc',
      cursorId: 'polygon_usdc',
      chainId: 137,
      network: 'Polygon PoS',
      shortNetwork: 'Polygon',
      symbol: 'USDC',
      assetCode: 'POLY_USDC',
      tokenAddress: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
      decimals: 6,
      explorerUrl: 'https://polygonscan.com',
      channels: ['Bybit', 'Wallet'],
    },
    {
      id: 'optimism_usdc',
      cursorId: 'optimism_usdc',
      chainId: 10,
      network: 'Optimism',
      shortNetwork: 'Optimism',
      symbol: 'USDC',
      assetCode: 'OP_USDC',
      tokenAddress: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
      decimals: 6,
      explorerUrl: 'https://optimistic.etherscan.io',
      channels: ['Bybit', 'Wallet'],
    },
    {
      id: 'celo_usdc',
      cursorId: 'usdc',
      chainId: 42220,
      network: 'Celo Mainnet',
      shortNetwork: 'Celo',
      symbol: 'USDC',
      assetCode: 'USDC',
      tokenAddress:
        celoStatus?.usdcAddress || '0xcebA9300f2b948710d2653dD7B07f33A8B32118C',
      decimals: 6,
      explorerUrl: 'https://celoscan.io',
      channels: ['MiniPay', 'Valora', 'Wallet'],
    },
    {
      id: 'celo_usdt',
      cursorId: 'celo_usdt',
      chainId: 42220,
      network: 'Celo Mainnet',
      shortNetwork: 'Celo',
      symbol: 'USDT',
      assetCode: 'CELO_USDT',
      tokenAddress: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e',
      decimals: 6,
      explorerUrl: 'https://celoscan.io',
      channels: ['MiniPay', 'Valora', 'Wallet'],
    },
    {
      id: 'celo_cusd',
      cursorId: 'celo_cusd',
      chainId: 42220,
      network: 'Celo Mainnet',
      shortNetwork: 'Celo',
      symbol: 'cUSD',
      assetCode: 'CELO_CUSD',
      tokenAddress: '0x765DE816845861e75A25fCA122bb6898B8B1282a',
      decimals: 18,
      explorerUrl: 'https://celoscan.io',
      channels: ['MiniPay', 'Valora', 'Wallet'],
    },
  ];
}

function getExplorerBase(celoStatus: CeloStatus | null): string {
  return (
    celoStatus?.explorerUrl ||
    (celoStatus?.chainId === 42220
      ? 'https://celoscan.io'
      : 'https://sepolia.celoscan.io')
  );
}

const CeloNetworkBanner: React.FC<{
  celoStatus: CeloStatus;
}> = ({ celoStatus }) => {
  const [copiedToken, setCopiedToken] = useState(false);
  const explorerBase = getExplorerBase(celoStatus);

  const copyContract = async () => {
    await navigator.clipboard.writeText(celoStatus.cngnAddress);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 1800);
  };

  return (
    <div className="wallet-hero rounded-3xl p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-100">
          <Coins className="w-4 h-4" />
          {celoStatus.network}
        </span>
        <span className="px-2.5 py-0.5 rounded-full bg-black/25 border border-white/15 text-[11px] font-semibold num">
          Chain {celoStatus.chainId}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <div>
          <div className="text-xs text-emerald-100/75">Conversion rate</div>
          <div className="num text-2xl font-extrabold mt-0.5">
            1 cNGN = ₦1.00
          </div>
        </div>
        <span className="text-[11px] text-emerald-100/80 inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
          10-block finality
        </span>
      </div>

      <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2 text-[11px]">
        <div className="min-w-0">
          <div className="text-emerald-100/70">cNGN contract</div>
          <div className="num truncate text-white/95 font-medium">
            {celoStatus.cngnAddress}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={copyContract}
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
            aria-label="Copy contract address"
          >
            {copiedToken ? (
              <Check className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          <a
            href={`${explorerBase}/token/${celoStatus.cngnAddress}`}
            target="_blank"
            rel="noreferrer"
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
            aria-label="View cNGN contract on Celoscan"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
};

export const CeloDepositPanel: React.FC<{
  celoStatus: CeloStatus;
}> = ({ celoStatus }) => {
  const [depositAddr, setDepositAddr] = useState<string | null>(null);
  const [addrError, setAddrError] = useState<string | null>(null);
  const [deposits, setDeposits] = useState<CeloTransferItem[]>([]);
  const [copiedAddr, setCopiedAddr] = useState(false);

  const [fxRate, setFxRate] = useState<TextileRateInfo | null>(null);
  const [usdtInput, setUsdtInput] = useState('10');
  const [quote, setQuote] = useState<TextileQuoteResult | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);

  const explorerBase = getExplorerBase(celoStatus);

  useEffect(() => {
    if (!celoStatus.enabled) return;

    apiCall<TextileRateInfo>('/celo/fx/rate')
      .then(setFxRate)
      .catch(() => {});

    apiCall<TextileQuoteResult>('/celo/fx/quote', {
      method: 'POST',
      body: JSON.stringify({ direction: 'USDT_TO_CNGN', amount: 10 }),
    })
      .then(setQuote)
      .catch(() => {});

    apiCall<CeloTransferItem[]>('/celo/transfers')
      .then((list) =>
        setDeposits(
          Array.isArray(list)
            ? list.filter((t) => t.direction === 'DEPOSIT' && t.asset !== 'USDC')
            : [],
        ),
      )
      .catch(() => {});

    if (!celoStatus.depositConfigured) {
      setDepositAddr(null);
      setAddrError(null);
      return;
    }

    apiCall<{ address: string }>('/celo/deposit-address')
      .then((res) => {
        setDepositAddr(res.address);
        setAddrError(null);
      })
      .catch((e) => setAddrError(e.message));
  }, [celoStatus.enabled, celoStatus.depositConfigured]);

  const handleCopy = async () => {
    if (!depositAddr) return;
    await navigator.clipboard.writeText(depositAddr);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 1800);
  };

  const handlePreviewQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(usdtInput);
    if (!(num >= 1)) {
      setQuoteErr('Enter at least 1 USD₮ for a Textile FX quote.');
      return;
    }
    setQuoting(true);
    setQuoteErr(null);
    try {
      const res = await apiCall<TextileQuoteResult>('/celo/fx/quote', {
        method: 'POST',
        body: JSON.stringify({ direction: 'USDT_TO_CNGN', amount: num }),
      });
      setQuote(res);
    } catch (err: any) {
      setQuoteErr(err?.message || 'Unable to fetch quote');
    } finally {
      setQuoting(false);
    }
  };

  return (
    <div className="space-y-4">
      <CeloNetworkBanner celoStatus={celoStatus} />

      <section className="surface-card rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-emerald-400" />
            <h2 className="font-display text-base font-bold">
              Textile FX corridor (USD₮ → cNGN)
            </h2>
          </div>
          {fxRate && (
            <span className="text-[11px] font-semibold text-emerald-400 num">
              1 USD₮ ≈ ₦{fxRate.ngnPerUsdt.toLocaleString('en-NG')}
            </span>
          )}
        </div>

        <p className="text-xs text-[var(--c-muted)] leading-relaxed">
          Have USD₮ on Celo? Preview a live Textile FX swap into cNGN, then
          send the received cNGN directly to your AJO deposit address below.
        </p>

        <form onSubmit={handlePreviewQuote} className="flex gap-2">
          <input
            type="number"
            min={1}
            step="0.5"
            value={usdtInput}
            onChange={(e) => setUsdtInput(e.target.value)}
            placeholder="USD₮ amount"
            className="flex-1 min-h-[42px] rounded-xl surface-muted px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
          />
          <button
            type="submit"
            disabled={quoting}
            className="btn-lilac min-h-[42px] rounded-xl px-4 text-xs font-semibold shrink-0 disabled:opacity-50"
          >
            {quoting ? 'Quoting...' : 'Quote cNGN'}
          </button>
        </form>

        {quoteErr && (
          <p className="text-xs text-amber-400">{quoteErr}</p>
        )}

        {quote && (
          <div className="rounded-xl surface-muted p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--c-muted)]">You receive</span>
              <span className="num text-sm font-bold text-emerald-400">
                {naira(quote.buyAmount)} ({quote.buyAmount.toLocaleString('en-NG')} cNGN)
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--c-muted)]">
              <span>Rate · Protocol fee</span>
              <span className="num">
                ₦{quote.ngnPerUsdt.toLocaleString('en-NG')}/USD₮ · {quote.feeAmount} {quote.sellSymbol}
              </span>
            </div>
            {fxRate?.availableUsdtLiquidity && (
              <div className="flex items-center justify-between text-[11px] text-[var(--c-muted)]">
                <span>Textile FX Celo liquidity</span>
                <span className="num">
                  ${fxRate.availableUsdtLiquidity.toLocaleString('en-US')} USD₮
                </span>
              </div>
            )}
            <a
              href={quote.swapUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 w-full min-h-[38px] rounded-lg surface-card px-3 text-xs font-semibold flex items-center justify-center gap-1.5 text-[var(--c-lilac)] hover:bg-[var(--c-surface-2)]"
            >
              Swap USD₮ → cNGN on Textile FX
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </section>

      <section className="surface-card rounded-2xl p-5 space-y-3">
        <h2 className="font-display text-base font-bold">
          Your cNGN deposit address
        </h2>
        <p className="text-xs text-[var(--c-muted)] leading-relaxed">
          Send cNGN on {celoStatus.network} to this address. Confirmed
          transfers credit your Naira balance automatically at 1:1.
        </p>

        {!celoStatus.depositConfigured ? (
          <div className="rounded-xl surface-muted p-3.5 text-xs text-[var(--c-muted)] leading-relaxed">
            Your personal cNGN deposit address will appear here once the Celo
            deposit service is configured in this environment.
          </div>
        ) : depositAddr ? (
          <div className="flex items-center justify-between gap-3 rounded-xl surface-muted p-3.5">
            <span className="num text-xs sm:text-sm break-all">
              {depositAddr}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg surface-card shrink-0 hover:bg-[var(--c-surface-2)]"
              aria-label="Copy deposit address"
            >
              {copiedAddr ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        ) : (
          <p className="text-xs text-amber-500">
            {addrError || 'Generating your deposit address...'}
          </p>
        )}
      </section>

      {deposits.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display text-sm font-bold">
            Recent cNGN deposits
          </h3>
          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {deposits.slice(0, 5).map((t) => (
              <div
                key={t.id}
                className="p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center shrink-0">
                    <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">cNGN deposit</div>
                    <div className="text-xs text-[var(--c-muted)] num">
                      {shortDate(t.createdAt)}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="num text-sm font-bold">
                    +{naira(t.amountNgn)}
                  </div>
                  <a
                    href={`${explorerBase}/tx/${t.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--c-lilac)] hover:underline"
                  >
                    Celoscan
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export const CryptoWithdrawPanel: React.FC<{
  celoStatus: CeloStatus;
  wallet?: WalletBalance;
  backTab?: TabName;
  onNavigate?: (tab: TabName) => void;
  onRefresh: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({
  celoStatus,
  wallet,
  backTab = 'withdraw',
  onNavigate,
  onRefresh,
  onReviewThenPin,
  onNotify,
}) => {
  const routes = getCryptoRoutes(celoStatus);
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    routes[0]?.id || 'base_usdc',
  );
  const selectedRoute =
    routes.find((r) => r.id === selectedRouteId) || routes[0];

  const [toAddress, setToAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [withdrawals, setWithdrawals] = useState<CeloTransferItem[]>([]);
  const [fxRate, setFxRate] = useState<TextileRateInfo | null>(null);

  const explorerBase = getExplorerBase(celoStatus);
  const minCrypto = celoStatus.minCryptoWithdraw ?? 0.5;
  const maxCrypto = celoStatus.maxCryptoWithdraw ?? 100000;
  const heldUsdc = Number(wallet?.usdcBalance || 0);
  const heldNaira = Number(wallet?.available || 0);

  useEffect(() => {
    if (!celoStatus.enabled) return;
    apiCall<TextileRateInfo>('/celo/fx/rate')
      .then(setFxRate)
      .catch(() => {});
    apiCall<CeloTransferItem[]>('/celo/transfers')
      .then((list) =>
        setWithdrawals(
          Array.isArray(list)
            ? list.filter((t) => t.direction === 'WITHDRAWAL' && t.asset !== 'CNGN')
            : [],
        ),
      )
      .catch(() => {});
  }, [celoStatus.enabled]);

  const numericAmount = Number(amount || 0);
  const ngnApprox =
    fxRate?.ngnPerUsdt && numericAmount > 0
      ? numericAmount * fxRate.ngnPerUsdt
      : null;

  const handleWithdraw = (e: React.FormEvent) => {
    e.preventDefault();
    if (!celoStatus.withdrawConfigured) {
      return onNotify(
        'Live crypto payouts await payout wallet configuration on the server.',
        true,
      );
    }
    if (!selectedRoute) {
      return onNotify('Select a crypto network and asset', true);
    }
    const cleanAddr = toAddress.trim();
    const num = Number(Number(amount).toFixed(6));
    if (!/^0x[a-fA-F0-9]{40}$/.test(cleanAddr)) {
      return onNotify('Enter a valid 0x wallet address', true);
    }
    if (!(num >= minCrypto && num <= maxCrypto)) {
      return onNotify(
        `Amount must be between ${minCrypto} and ${maxCrypto.toLocaleString('en-US')} ${selectedRoute.symbol}`,
        true,
      );
    }
    if (wallet && num > heldUsdc) {
      return onNotify(
        `Insufficient USDC balance (available: ${formatUsdc(heldUsdc)})`,
        true,
      );
    }

    const formattedCrypto = formatCrypto(num, selectedRoute.symbol);
    const shortAddr = `${cleanAddr.slice(0, 6)}...${cleanAddr.slice(-4)}`;
    onReviewThenPin({
      screenTitle: 'Review crypto withdrawal',
      summaryVerb: `Sending ${selectedRoute.symbol}`,
      summaryTarget: `${selectedRoute.shortNetwork} · ${shortAddr}`,
      title: `Withdraw ${formattedCrypto}`,
      subtitle: `${selectedRoute.network} · ${shortAddr}`,
      amount: num,
      amountDisplay: formattedCrypto,
      rows: [
        { label: 'Asset', value: selectedRoute.symbol },
        {
          label: 'Network',
          value: `${selectedRoute.network} (Chain ${selectedRoute.chainId})`,
        },
        { label: 'Destination', value: shortAddr },
        { label: 'Fee', value: '₦0' },
        { label: 'You receive', value: formattedCrypto },
      ],
      back: backTab,
      pinLabel: `to send ${formattedCrypto} on ${selectedRoute.shortNetwork}`,
      exec: async (pin) => {
        const res = await apiCall('/celo/crypto/withdraw', {
          method: 'POST',
          body: JSON.stringify({
            toAddress: cleanAddr,
            amount: num,
            routeId: selectedRoute.id,
            pin,
          }),
        });
        await onRefresh();
        apiCall<CeloTransferItem[]>('/celo/transfers')
          .then((list) =>
            setWithdrawals(
              Array.isArray(list)
                ? list.filter(
                    (t) => t.direction === 'WITHDRAWAL' && t.asset !== 'CNGN',
                  )
                : [],
            ),
          )
          .catch(() => {});
        setToAddress('');
        setAmount('');
        const sentCrypto = formatCrypto(
          Number(res.amount || num),
          res.symbol || selectedRoute.symbol,
        );
        return {
          title: `${res.symbol || selectedRoute.symbol} withdrawal sent`,
          amount: 0,
          amountDisplay: sentCrypto,
          reference: res.reference,
          status: res.status || 'COMPLETED',
          fee: '₦0',
          details: [
            {
              label: 'Network',
              value: res.network || selectedRoute.network,
            },
            { label: 'Destination', value: res.toAddress || cleanAddr },
            { label: 'Tx hash', value: res.txHash || 'Submitted' },
          ],
          back: 'wallet',
        };
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="wallet-hero rounded-3xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-100">
            <Coins className="w-4 h-4" />
            Crypto balance
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-black/25 border border-white/15 text-[11px] font-semibold whitespace-nowrap">
            Multi-chain EVM
          </span>
        </div>

        <div>
          <div className="text-xs text-emerald-100/75">Available USDC</div>
          <div className="num text-3xl font-extrabold mt-0.5">
            {formatUsdc(heldUsdc)}
          </div>
          <p className="text-[11px] text-emerald-100/80 mt-1">
            Withdraw directly to any 0x wallet on Base, Arbitrum, Polygon,
            Optimism, or Celo — no conversion through cNGN required.
          </p>
        </div>

        {onNavigate && (
          <div className="flex flex-wrap gap-2 pt-0.5">
            {heldNaira >= 100 && (
              <button
                type="button"
                onClick={() => onNavigate('convert-usdc')}
                className="btn-lilac min-h-[38px] rounded-xl px-3.5 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Convert Naira → USDC
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('receive-usdc')}
              className="min-h-[38px] rounded-xl bg-black/25 border border-white/15 text-white px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-black/35"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              Deposit crypto
            </button>
          </div>
        )}
      </div>

      <section className="surface-card rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">
            Select network &amp; token
          </h2>
          <span className="text-[11px] font-semibold text-emerald-400">
            Direct on-chain payout
          </span>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-[var(--c-muted)]">
            Base · Arbitrum · Polygon · Optimism (USDC)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {routes
              .filter((r) => r.chainId !== 42220)
              .map((route) => {
                const active = route.id === selectedRoute?.id;
                return (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => setSelectedRouteId(route.id)}
                    className={`rounded-xl px-3 py-2 text-left border transition-colors ${
                      active
                        ? 'border-[var(--c-accent)] bg-emerald-500/15'
                        : 'border-[var(--c-border)] surface-muted hover:bg-[var(--c-surface-2)]'
                    }`}
                  >
                    <div className="text-xs font-bold">
                      {route.shortNetwork} · {route.symbol}
                    </div>
                    <div className="text-[10px] text-[var(--c-muted)] mt-0.5 truncate">
                      Chain {route.chainId}
                    </div>
                  </button>
                );
              })}
          </div>

          <div className="text-[11px] font-semibold text-[var(--c-muted)] pt-1">
            Celo Network (USDC · USDT · cUSD)
          </div>
          <div className="grid grid-cols-3 gap-2">
            {routes
              .filter((r) => r.chainId === 42220)
              .map((route) => {
                const active = route.id === selectedRoute?.id;
                return (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => setSelectedRouteId(route.id)}
                    className={`rounded-xl px-3 py-2 text-left border transition-colors ${
                      active
                        ? 'border-[var(--c-accent)] bg-emerald-500/15'
                        : 'border-[var(--c-border)] surface-muted hover:bg-[var(--c-surface-2)]'
                    }`}
                  >
                    <div className="text-xs font-bold">
                      {route.shortNetwork} · {route.symbol}
                    </div>
                    <div className="text-[10px] text-[var(--c-muted)] mt-0.5 truncate">
                      Chain {route.chainId}
                    </div>
                  </button>
                );
              })}
          </div>
        </div>

        {selectedRoute && (
          <div className="rounded-xl surface-muted px-3.5 py-2.5 space-y-1 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--c-muted)]">Selected network</span>
              <span className="font-semibold">
                {selectedRoute.network} · {selectedRoute.symbol}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--c-muted)]">Token contract</span>
              <a
                href={`${selectedRoute.explorerUrl}/token/${selectedRoute.tokenAddress}`}
                target="_blank"
                rel="noreferrer"
                className="num text-[var(--c-lilac)] hover:underline truncate max-w-[200px]"
              >
                {selectedRoute.tokenAddress.slice(0, 8)}...
                {selectedRoute.tokenAddress.slice(-6)}
              </a>
            </div>
          </div>
        )}
      </section>

      <form
        onSubmit={handleWithdraw}
        className="surface-card rounded-2xl p-5 space-y-4"
      >
        <h2 className="font-display text-base font-bold">
          Send {selectedRoute?.symbol || 'USDC'} on{' '}
          {selectedRoute?.shortNetwork || 'Base'}
        </h2>

        {!celoStatus.withdrawConfigured && (
          <div className="rounded-xl surface-muted p-3 text-xs text-[var(--c-muted)] leading-relaxed">
            Live crypto payouts await payout wallet configuration on the server.
          </div>
        )}

        <div>
          <label className="block text-xs text-[var(--c-muted)] mb-1.5">
            Destination wallet address (0x...)
          </label>
          <input
            type="text"
            required
            value={toAddress}
            onChange={(e) => setToAddress(e.target.value)}
            placeholder="0x... (Base, Arbitrum, Polygon, Optimism, or Celo)"
            className="w-full min-h-[46px] rounded-xl surface-muted px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--c-muted)] mb-1.5">
            Amount ({selectedRoute?.symbol || 'USDC'} · min {minCrypto})
          </label>
          <input
            type="number"
            min={minCrypto}
            max={maxCrypto}
            step="any"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="5.00"
            className="w-full min-h-[46px] rounded-xl surface-muted px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
          />
          <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-[var(--c-muted)] num">
            <span>Available: {formatUsdc(heldUsdc)}</span>
            {ngnApprox !== null && (
              <span>≈ {naira(ngnApprox)}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            {[1, 5, 10].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setAmount(String(v))}
                className="min-h-[32px] rounded-full surface-muted px-3 text-xs font-semibold num hover:bg-[var(--c-surface-2)]"
              >
                {v} {selectedRoute?.symbol || 'USDC'}
              </button>
            ))}
            {heldUsdc >= minCrypto && (
              <>
                {heldUsdc * 0.5 >= minCrypto && (
                  <button
                    type="button"
                    onClick={() =>
                      setAmount(String(Number((heldUsdc * 0.5).toFixed(6))))
                    }
                    className="min-h-[32px] rounded-full surface-muted px-3 text-xs font-semibold hover:bg-[var(--c-surface-2)]"
                  >
                    Half
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAmount(String(Number(heldUsdc.toFixed(6))))}
                  className="min-h-[32px] rounded-full surface-muted px-3 text-xs font-semibold hover:bg-[var(--c-surface-2)]"
                >
                  All
                </button>
              </>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={!celoStatus.withdrawConfigured}
          className="btn-primary w-full min-h-[46px] rounded-xl px-5 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
          Review {selectedRoute?.symbol || 'USDC'} withdrawal
        </button>
      </form>

      {withdrawals.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display text-sm font-bold">
            Recent crypto withdrawals
          </h3>
          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {withdrawals.slice(0, 5).map((t) => {
              const info = describeAssetCode(t.asset, explorerBase);
              const sym = info.label.split(' · ')[0] || 'USDC';
              return (
                <div
                  key={t.id}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center shrink-0">
                      <ArrowUpRight className="w-4 h-4 text-[var(--c-lilac)]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">{info.label}</div>
                      <div className="text-xs text-[var(--c-muted)] num truncate">
                        {shortDate(t.createdAt)} ·{' '}
                        {(t.toAddress || '').slice(0, 6)}...
                        {(t.toAddress || '').slice(-4)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num text-sm font-bold">
                      -{formatCrypto(t.amountAsset ?? t.amountNgn, sym)}
                    </div>
                    <a
                      href={`${info.explorerUrl}/tx/${t.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--c-lilac)] hover:underline"
                    >
                      Explorer
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

export const CeloWithdrawPanel = CryptoWithdrawPanel;

export const CeloAgentPanel: React.FC<{
  celoStatus: CeloStatus | null;
  onNotify?: (msg: string, bad?: boolean) => void;
}> = ({ celoStatus, onNotify }) => {
  const [agent, setAgent] = useState<CeloAgentStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState<string | null>(null);

  const loadAgent = () => {
    apiCall<CeloAgentStatus>('/celo/agent/status')
      .then(setAgent)
      .catch(() => {});
  };

  useEffect(() => {
    if (celoStatus?.enabled === false) return;
    loadAgent();
  }, [celoStatus?.enabled]);

  if (!agent) return null;

  const explorerBase = getExplorerBase(celoStatus);
  const shortReg = `${agent.erc8004.identityRegistry.slice(0, 6)}...${agent.erc8004.identityRegistry.slice(-4)}`;
  const shortReactor = `${agent.textileFx.contracts.limitOrderReactor.slice(0, 6)}...${agent.textileFx.contracts.limitOrderReactor.slice(-4)}`;

  const handleEvaluate = async () => {
    setChecking(true);
    setCheckMsg(null);
    try {
      await apiCall('/celo/agent/evaluate', { method: 'POST' });
      loadAgent();
      setCheckMsg('Corridor & circle health check logged');
      onNotify?.('Corridor & circle check completed');
    } catch (err: any) {
      const msg = err?.message || 'Unable to run agent check';
      setCheckMsg(msg);
      onNotify?.(msg, true);
    } finally {
      setChecking(false);
    }
  };

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-[var(--c-lilac)]" />
          <h2 className="font-display text-base font-bold">
            AJO Settlement &amp; FX Agent
          </h2>
        </div>
        <span className="text-[11px] text-[var(--c-muted)] num">
          {agent.network} · {agent.chainId}
        </span>
      </div>

      <div className="surface-card rounded-2xl p-4 space-y-3.5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl surface-muted p-3 space-y-1">
            <div className="text-[11px] text-[var(--c-muted)]">
              ERC-8004 Identity
            </div>
            <div className="font-semibold flex items-center justify-between gap-2">
              <span className="num">
                {agent.erc8004.agentId
                  ? `Agent #${agent.erc8004.agentId}`
                  : shortReg}
              </span>
              {agent.erc8004.verifiedOnChain ? (
                <span className="text-emerald-400 text-[11px]">Verified</span>
              ) : (
                <span className="text-amber-400 text-[11px]">
                  {agent.erc8004.agentId ? 'Pending RPC' : 'Ready to mint'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-3 pt-0.5 text-[11px]">
              <a
                href="/.well-known/agent-registration.json"
                target="_blank"
                rel="noreferrer"
                className="text-[var(--c-lilac)] hover:underline inline-flex items-center gap-1"
              >
                Registration JSON
                <ExternalLink className="w-3 h-3" />
              </a>
              {agent.erc8004.scanUrl && (
                <a
                  href={agent.erc8004.scanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-400 hover:underline inline-flex items-center gap-1"
                >
                  8004scan
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          <div className="rounded-xl surface-muted p-3 space-y-1">
            <div className="text-[11px] text-[var(--c-muted)]">
              Textile FX &amp; Attribution
            </div>
            <div className="font-semibold flex items-center justify-between gap-2">
              <span className="num">
                1 USD₮ = ₦{agent.textileFx.rate.ngnPerUsdt.toLocaleString('en-NG')}
              </span>
              <span
                className={`text-[11px] ${
                  agent.attribution.configured
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }`}
              >
                {agent.attribution.configured ? 'ERC-8021 Active' : 'Tag unset'}
              </span>
            </div>
            <div className="text-[11px] text-[var(--c-muted)] num truncate">
              Reactor {shortReactor} · {agent.attribution.sdk}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleEvaluate}
          disabled={checking}
          className="w-full min-h-[40px] rounded-xl surface-muted hover:bg-[var(--c-surface-2)] px-4 text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          {checking ? 'Checking corridor & circles...' : 'Run Corridor & Circle Check'}
        </button>
        {checkMsg && (
          <p className="text-[11px] text-emerald-400 text-center">{checkMsg}</p>
        )}

        {agent.recentRuns.length > 0 && (
          <div className="space-y-2 pt-1 border-t border-[var(--c-border)]">
            <div className="text-[11px] font-semibold text-[var(--c-muted)] flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              Agent activity
            </div>
            <div className="space-y-2">
              {agent.recentRuns.slice(0, 3).map((r) => (
                <div key={r.id} className="rounded-xl surface-muted p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{r.title}</span>
                    <span className="text-[11px] text-[var(--c-muted)] num">
                      {shortDate(r.createdAt)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--c-muted)] leading-relaxed">
                    {r.summary}
                  </p>
                  {r.txHash && (
                    <a
                      href={`${explorerBase}/tx/${r.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--c-lilac)] hover:underline"
                    >
                      View on Celoscan
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

interface Props {
  celoStatus: CeloStatus | null;
  mode?: 'deposit' | 'withdraw';
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}

export const CeloPage: React.FC<Props> = ({
  celoStatus,
  mode = 'deposit',
  onBack,
  onRefresh,
  onReviewThenPin,
  onNotify,
}) => {
  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="font-display text-lg font-bold">
            {mode === 'withdraw' ? 'Withdraw crypto' : 'Add cNGN'}
          </h1>
          <p className="text-xs text-[var(--c-muted)]">
            {mode === 'withdraw' ? (
              'Base · Arbitrum · Polygon · Optimism · Celo'
            ) : (
              <>
                {celoStatus?.network || 'Celo Mainnet'} · Chain{' '}
                <span className="num">{celoStatus?.chainId || 42220}</span>
              </>
            )}
          </p>
        </div>
      </div>

      {!celoStatus?.enabled ? (
        <div className="surface-card rounded-2xl p-6 text-sm text-[var(--c-muted)] space-y-2">
          <div className="font-semibold text-[var(--c-text)]">
            Crypto rail disabled
          </div>
          <p className="text-xs">
            Set <span className="num">CELO_ENABLED=true</span> on the server to
            enable on-chain stablecoin deposits and withdrawals.
          </p>
        </div>
      ) : mode === 'withdraw' ? (
        <CryptoWithdrawPanel
          celoStatus={celoStatus}
          backTab="celo"
          onRefresh={onRefresh}
          onReviewThenPin={onReviewThenPin}
          onNotify={onNotify}
        />
      ) : (
        <CeloDepositPanel celoStatus={celoStatus} />
      )}
    </div>
  );
};

const CHAIN_META: Record<
  number,
  {
    name: string;
    shortName: string;
    explorerUrl: string;
    rpcUrl: string;
    nativeCurrency: { name: string; symbol: string; decimals: number };
  }
> = {
  8453: {
    name: 'Base',
    shortName: 'Base',
    explorerUrl: 'https://basescan.org',
    rpcUrl: 'https://base-rpc.publicnode.com',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  },
  42161: {
    name: 'Arbitrum One',
    shortName: 'Arbitrum',
    explorerUrl: 'https://arbiscan.io',
    rpcUrl: 'https://arb1.arbitrum.io/rpc',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  },
  137: {
    name: 'Polygon PoS',
    shortName: 'Polygon',
    explorerUrl: 'https://polygonscan.com',
    rpcUrl: 'https://polygon-bor-rpc.publicnode.com',
    nativeCurrency: { name: 'POL', symbol: 'POL', decimals: 18 },
  },
  10: {
    name: 'Optimism',
    shortName: 'Optimism',
    explorerUrl: 'https://optimistic.etherscan.io',
    rpcUrl: 'https://optimism-rpc.publicnode.com',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  },
  42220: {
    name: 'Celo Mainnet',
    shortName: 'Celo',
    explorerUrl: 'https://celoscan.io',
    rpcUrl: 'https://forno.celo.org',
    nativeCurrency: { name: 'CELO', symbol: 'CELO', decimals: 18 },
  },
};

function describeAssetCode(asset: string | undefined, defaultExplorer: string) {
  switch (asset) {
    case 'BASE_USDC':
      return { label: 'USDC · Base', explorerUrl: 'https://basescan.org' };
    case 'ARB_USDC':
      return { label: 'USDC · Arbitrum', explorerUrl: 'https://arbiscan.io' };
    case 'POLY_USDC':
      return { label: 'USDC · Polygon', explorerUrl: 'https://polygonscan.com' };
    case 'OP_USDC':
      return {
        label: 'USDC · Optimism',
        explorerUrl: 'https://optimistic.etherscan.io',
      };
    case 'CELO_USDT':
      return { label: 'USDT · Celo', explorerUrl: 'https://celoscan.io' };
    case 'CELO_CUSD':
      return { label: 'cUSD · Celo', explorerUrl: 'https://celoscan.io' };
    case 'USDC':
    default:
      return { label: 'USDC · Celo', explorerUrl: defaultExplorer };
  }
}

function encodeErc20Transfer(toAddress: string, amountStr: string, decimals: number): string {
  const clean = amountStr.trim();
  if (!/^\d+(\.\d+)?$/.test(clean)) {
    throw new Error('Enter a valid positive amount');
  }
  const [whole, frac = ''] = clean.split('.');
  const paddedFrac = (frac + '0'.repeat(decimals)).slice(0, decimals);
  const units = BigInt(whole || '0') * 10n ** BigInt(decimals) + BigInt(paddedFrac || '0');
  if (units <= 0n) {
    throw new Error('Amount must be greater than zero');
  }
  const addrHex = toAddress.replace(/^0x/i, '').toLowerCase().padStart(64, '0');
  const amtHex = units.toString(16).padStart(64, '0');
  return `0xa9059cbb${addrHex}${amtHex}`;
}

export const UsdcReceivePanel: React.FC<{
  celoStatus: CeloStatus;
  wallet?: WalletBalance;
  onConvert?: () => void;
  onRefresh?: () => Promise<void>;
  onNotify?: (msg: string, bad?: boolean) => void;
}> = ({ celoStatus, wallet, onConvert, onRefresh, onNotify }) => {
  const [depositAddr, setDepositAddr] = useState<string | null>(null);
  const [addrError, setAddrError] = useState<string | null>(null);
  const [usdcDeposits, setUsdcDeposits] = useState<CeloTransferItem[]>([]);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletAmount, setWalletAmount] = useState('10');

  const routes: EvmDepositRouteInfo[] = getCryptoRoutes(celoStatus);

  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    routes[0]?.id || 'base_usdc',
  );
  const selectedRoute =
    routes.find((r) => r.id === selectedRouteId) || routes[0];

  const explorerBase = getExplorerBase(celoStatus);
  const hasInjectedWallet =
    typeof window !== 'undefined' && Boolean((window as any).ethereum);
  const isMiniPayBrowser =
    typeof window !== 'undefined' && Boolean((window as any).ethereum?.isMiniPay);
  const onramperKey = import.meta.env.VITE_ONRAMPER_API_KEY;

  useEffect(() => {
    if (!celoStatus.enabled) return;

    apiCall<CeloTransferItem[]>('/celo/transfers')
      .then((list) =>
        setUsdcDeposits(
          Array.isArray(list)
            ? list.filter((t) => t.direction === 'DEPOSIT' && t.asset !== 'CNGN')
            : [],
        ),
      )
      .catch(() => {});

    if (!celoStatus.depositConfigured) {
      setDepositAddr(null);
      setAddrError(null);
      return;
    }

    apiCall<{ address: string }>('/celo/deposit-address')
      .then((res) => {
        setDepositAddr(res.address);
        setAddrError(null);
      })
      .catch((e) => setAddrError(e.message));
  }, [celoStatus.enabled, celoStatus.depositConfigured]);

  const handleCopy = async () => {
    if (!depositAddr) return;
    await navigator.clipboard.writeText(depositAddr);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 1800);
  };

  const handleCheckDeposit = async () => {
    setScanning(true);
    try {
      const res = await apiCall<{
        scanned: boolean;
        creditedCount: number;
        transfers: CeloTransferItem[];
      }>('/celo/scan', { method: 'POST' });
      if (Array.isArray(res.transfers)) {
        setUsdcDeposits(
          res.transfers.filter(
            (t) => t.direction === 'DEPOSIT' && t.asset !== 'CNGN',
          ),
        );
      }
      if (onRefresh) await onRefresh();
      onNotify?.(
        res.creditedCount > 0
          ? `Credited ${res.creditedCount} new stablecoin deposit${res.creditedCount > 1 ? 's' : ''} to your USDC balance`
          : 'Checked Base, Arbitrum, Polygon, Optimism & Celo — no new confirmed deposits yet',
      );
    } catch (e: any) {
      onNotify?.(e.message || 'Could not check deposits right now', true);
    } finally {
      setScanning(false);
    }
  };

  const handleWalletDeposit = async () => {
    if (!depositAddr || !selectedRoute) return;
    const eth = (window as any).ethereum;
    if (!eth) {
      return onNotify?.('Open inside MiniPay, MetaMask, or a Web3 wallet browser to deposit directly.', true);
    }
    setWalletBusy(true);
    try {
      const data = encodeErc20Transfer(
        depositAddr,
        walletAmount,
        selectedRoute.decimals,
      );
      const accounts: string[] = await eth.request({
        method: 'eth_requestAccounts',
      });
      const from = accounts?.[0];
      if (!from) throw new Error('No wallet account selected');

      const chainHex = `0x${selectedRoute.chainId.toString(16)}`;
      try {
        await eth.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: chainHex }],
        });
      } catch (switchErr: any) {
        if (switchErr?.code === 4902 && CHAIN_META[selectedRoute.chainId]) {
          const m = CHAIN_META[selectedRoute.chainId];
          await eth.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: chainHex,
                chainName: m.name,
                rpcUrls: [m.rpcUrl],
                blockExplorerUrls: [m.explorerUrl],
                nativeCurrency: m.nativeCurrency,
              },
            ],
          });
        } else if (switchErr?.code === 4001) {
          throw new Error('Network switch cancelled in wallet');
        }
      }

      const txHash: string = await eth.request({
        method: 'eth_sendTransaction',
        params: [
          {
            from,
            to: selectedRoute.tokenAddress,
            data,
          },
        ],
      });
      onNotify?.(
        `Sent ${walletAmount} ${selectedRoute.symbol} on ${selectedRoute.shortNetwork}. Confirming...`,
      );
      setTimeout(() => {
        void handleCheckDeposit();
      }, 4500);
      void txHash;
    } catch (e: any) {
      onNotify?.(e?.message || 'Wallet transfer cancelled', true);
    } finally {
      setWalletBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="wallet-hero rounded-3xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-100">
            <Coins className="w-4 h-4" />
            USDC Balance
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-black/25 border border-white/15 text-[11px] font-semibold whitespace-nowrap">
            Bybit · MiniPay
          </span>
        </div>

        <div>
          <div className="text-xs text-emerald-100/75">Available USDC</div>
          <div className="num text-3xl font-extrabold mt-0.5">
            {formatUsdc(wallet?.usdcBalance)}
          </div>
          <p className="text-[11px] text-emerald-100/80 mt-1">
            USDC, USDT (Celo) &amp; cUSD deposits consolidate 1:1 into your USDC
            balance until you convert to Naira.
          </p>
        </div>

        {onConvert && Number(wallet?.usdcBalance || 0) > 0 && (
          <button
            type="button"
            onClick={onConvert}
            className="btn-lilac min-h-[42px] rounded-xl px-4 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Convert to Naira
          </button>
        )}
      </div>

      <section className="surface-card rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">
            Deposit route (Bybit &amp; MiniPay)
          </h2>
          <span className="text-[11px] font-semibold text-emerald-400">
            Same address on all chains
          </span>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-[var(--c-muted)]">
            Bybit &amp; Exchanges (USDC)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {routes
              .filter((r) => r.chainId !== 42220)
              .map((route) => {
                const active = route.id === selectedRoute?.id;
                return (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => setSelectedRouteId(route.id)}
                    className={`rounded-xl px-3 py-2 text-left border transition-colors ${
                      active
                        ? 'border-[var(--c-accent)] bg-emerald-500/15'
                        : 'border-[var(--c-border)] surface-muted hover:bg-[var(--c-surface-2)]'
                    }`}
                  >
                    <div className="text-xs font-bold">
                      {route.shortNetwork} · {route.symbol}
                    </div>
                    <div className="text-[10px] text-[var(--c-muted)] mt-0.5 truncate">
                      {route.channels.join(' · ')}
                    </div>
                  </button>
                );
              })}
          </div>

          <div className="text-[11px] font-semibold text-[var(--c-muted)] pt-1">
            MiniPay &amp; Celo Native
          </div>
          <div className="grid grid-cols-3 gap-2">
            {routes
              .filter((r) => r.chainId === 42220)
              .map((route) => {
                const active = route.id === selectedRoute?.id;
                return (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => setSelectedRouteId(route.id)}
                    className={`rounded-xl px-3 py-2 text-left border transition-colors ${
                      active
                        ? 'border-[var(--c-accent)] bg-emerald-500/15'
                        : 'border-[var(--c-border)] surface-muted hover:bg-[var(--c-surface-2)]'
                    }`}
                  >
                    <div className="text-xs font-bold">
                      {route.shortNetwork} · {route.symbol}
                    </div>
                    <div className="text-[10px] text-[var(--c-muted)] mt-0.5 truncate">
                      {route.channels.join(' · ')}
                    </div>
                  </button>
                );
              })}
          </div>
        </div>

        <p className="text-xs text-[var(--c-muted)] leading-relaxed">
          From <strong>Bybit</strong>, pick <strong>USDC</strong> on{' '}
          <strong>Base</strong>, <strong>Arbitrum One</strong>,{' '}
          <strong>Polygon</strong>, or <strong>Optimism</strong> and send to the
          address below. From <strong>MiniPay / Valora</strong>, send{' '}
          <strong>USDC, USDT, or cUSD</strong> on <strong>Celo</strong>.
        </p>

        {!celoStatus.depositConfigured ? (
          <div className="rounded-xl surface-muted p-3.5 text-xs text-[var(--c-muted)] leading-relaxed">
            Your personal receiving address will appear here once the deposit
            key is configured on the server.
          </div>
        ) : depositAddr ? (
          <div className="flex items-center justify-between gap-3 rounded-xl surface-muted p-3.5">
            <span className="num text-xs sm:text-sm break-all">
              {depositAddr}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg surface-card shrink-0 hover:bg-[var(--c-surface-2)]"
              aria-label="Copy deposit address"
            >
              {copiedAddr ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        ) : (
          <p className="text-xs text-amber-500">
            {addrError || 'Preparing your receiving address...'}
          </p>
        )}

        {selectedRoute && (
          <div className="rounded-xl surface-muted px-3.5 py-2.5 space-y-1 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--c-muted)]">Selected network</span>
              <span className="font-semibold">
                {selectedRoute.network} · {selectedRoute.symbol}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--c-muted)]">Token contract</span>
              <a
                href={`${selectedRoute.explorerUrl}/token/${selectedRoute.tokenAddress}`}
                target="_blank"
                rel="noreferrer"
                className="num text-[var(--c-lilac)] hover:underline truncate max-w-[200px]"
              >
                {selectedRoute.tokenAddress.slice(0, 8)}...
                {selectedRoute.tokenAddress.slice(-6)}
              </a>
            </div>
          </div>
        )}

        {celoStatus.depositConfigured && (
          <button
            type="button"
            disabled={scanning}
            onClick={() => void handleCheckDeposit()}
            className="w-full min-h-[42px] rounded-xl surface-muted border border-[var(--c-border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--c-surface-2)] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning
              ? 'Scanning Base, Arbitrum, Polygon & Celo...'
              : 'Check for deposit'}
          </button>
        )}
      </section>

      {celoStatus.depositConfigured && depositAddr && (
        <section className="surface-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold flex items-center gap-1.5">
              <WalletIcon className="w-4 h-4 text-emerald-400" />
              {isMiniPayBrowser
                ? 'Deposit from MiniPay'
                : 'Deposit from MiniPay / Web3 Wallet'}
            </h3>
            <span className="text-[11px] text-[var(--c-muted)]">
              {selectedRoute?.shortNetwork} · {selectedRoute?.symbol}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={walletAmount}
              onChange={(e) => setWalletAmount(e.target.value)}
              placeholder="Amount"
              className="w-28 min-h-[42px] rounded-xl surface-muted px-3 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
            />
            <button
              type="button"
              disabled={walletBusy || !hasInjectedWallet}
              onClick={() => void handleWalletDeposit()}
              className="btn-primary flex-1 min-h-[42px] rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
            >
              {walletBusy
                ? 'Confirm in wallet...'
                : hasInjectedWallet
                  ? `Send ${selectedRoute?.symbol} on ${selectedRoute?.shortNetwork}`
                  : 'Open in MiniPay or MetaMask browser'}
            </button>
          </div>
          {onramperKey && (
            <a
              href={`https://buy.onramper.com/?apiKey=${encodeURIComponent(onramperKey)}&onlyCryptos=usdc_celo&wallets=celo_usdc:${depositAddr}`}
              target="_blank"
              rel="noreferrer"
              className="btn-lilac w-full min-h-[42px] rounded-xl px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              Buy with Card / Bank via Onramper
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </section>
      )}

      {usdcDeposits.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display text-sm font-bold">
            Recent incoming USDC / stablecoins
          </h3>
          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {usdcDeposits.slice(0, 8).map((t) => {
              const info = describeAssetCode(t.asset, explorerBase);
              return (
                <div
                  key={t.id}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center shrink-0">
                      <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">{info.label}</div>
                      <div className="text-xs text-[var(--c-muted)] num">
                        {shortDate(t.createdAt)} ·{' '}
                        {t.status === 'COMPLETED' ? 'Confirmed' : t.status}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num text-sm font-bold text-emerald-400">
                      +{formatUsdc(t.amountAsset)}
                    </div>
                    <a
                      href={`${info.explorerUrl}/tx/${t.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--c-lilac)] hover:underline"
                    >
                      Receipt
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

export const UsdcReceivePage: React.FC<{
  celoStatus: CeloStatus | null;
  wallet: WalletBalance;
  onBack: () => void;
  onNavigate: (tab: TabName) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ celoStatus, wallet, onBack, onNavigate, onRefresh, onNotify }) => {
  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="font-display text-lg font-bold">
            Deposit USDC / Stablecoins
          </h1>
          <p className="text-xs text-[var(--c-muted)]">
            Bybit (Base · Arbitrum · Polygon · Optimism) &amp; MiniPay (Celo)
          </p>
        </div>
      </div>

      {!celoStatus?.enabled ? (
        <div className="surface-card rounded-2xl p-6 text-sm text-[var(--c-muted)]">
          USDC receiving is currently unavailable.
        </div>
      ) : (
        <UsdcReceivePanel
          celoStatus={celoStatus}
          wallet={wallet}
          onConvert={() => onNavigate('convert-usdc')}
          onRefresh={onRefresh}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};

export const UsdcConvertPage: React.FC<{
  wallet: WalletBalance;
  onBack: () => void;
  onNavigate: (tab: TabName) => void;
  onRefresh: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ wallet, onBack, onNavigate, onRefresh, onReviewThenPin, onNotify }) => {
  const heldUsdc = Number(wallet.usdcBalance || 0);
  const heldNaira = Number(wallet.available || 0);

  const [direction, setDirection] = useState<'USDC_TO_NGN' | 'NGN_TO_USDC'>(
    'USDC_TO_NGN',
  );
  const [amount, setAmount] = useState(
    heldUsdc > 0 ? String(Math.min(heldUsdc, 10)) : '',
  );
  const [usdcQuote, setUsdcQuote] = useState<UsdcQuoteResult | null>(null);
  const [ngnQuote, setNgnQuote] = useState<NgnToUsdcQuoteResult | null>(null);
  const [quoting, setQuoting] = useState(false);

  const numAmount = Number(amount || 0);

  const switchDirection = (next: 'USDC_TO_NGN' | 'NGN_TO_USDC') => {
    setDirection(next);
    if (next === 'USDC_TO_NGN') {
      setAmount(heldUsdc > 0 ? String(Math.min(heldUsdc, 10)) : '');
    } else {
      setAmount(heldNaira >= 100 ? String(Math.min(heldNaira, 5000)) : '');
    }
  };

  useEffect(() => {
    let active = true;
    setQuoting(true);
    if (direction === 'USDC_TO_NGN') {
      const previewAmt = numAmount >= 0.01 ? numAmount : 1;
      apiCall<UsdcQuoteResult>('/celo/usdc/quote', {
        method: 'POST',
        body: JSON.stringify({ amount: previewAmt }),
      })
        .then((q) => {
          if (active) setUsdcQuote(q);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setQuoting(false);
        });
    } else {
      const previewAmt = numAmount >= 100 ? numAmount : 1000;
      apiCall<NgnToUsdcQuoteResult>('/celo/ngn-to-usdc/quote', {
        method: 'POST',
        body: JSON.stringify({ amount: previewAmt }),
      })
        .then((q) => {
          if (active) setNgnQuote(q);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setQuoting(false);
        });
    }
    return () => {
      active = false;
    };
  }, [direction, numAmount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (direction === 'USDC_TO_NGN') {
      if (!(numAmount >= 0.01)) {
        return onNotify('Minimum conversion is 0.01 USDC', true);
      }
      if (numAmount > heldUsdc) {
        return onNotify('Insufficient USDC balance', true);
      }

      try {
        const freshQuote = await apiCall<UsdcQuoteResult>('/celo/usdc/quote', {
          method: 'POST',
          body: JSON.stringify({ amount: numAmount }),
        });

        onReviewThenPin({
          screenTitle: 'Review conversion',
          summaryVerb: 'Converting USDC to Naira',
          summaryTarget: 'to your AJO Naira wallet',
          title: `Convert ${formatUsdc(freshQuote.amountUsdc)}`,
          subtitle: 'Credits your available AJO Naira balance',
          amount: freshQuote.netNgn,
          rows: [
            { label: 'USDC amount', value: formatUsdc(freshQuote.amountUsdc) },
            {
              label: 'Exchange rate',
              value: `1 USDC = ₦${freshQuote.rateNgnPerUsdc.toLocaleString('en-NG')}`,
            },
            {
              label: 'Conversion fee',
              value: `${naira(freshQuote.feeNgn)} (${(freshQuote.feeBps / 100).toFixed(2)}%)`,
            },
            { label: 'Destination', value: 'AJO Naira Wallet' },
            { label: 'You receive', value: naira(freshQuote.netNgn) },
          ],
          back: 'convert-usdc',
          pinLabel: `to convert ${formatUsdc(freshQuote.amountUsdc)}`,
          exec: async (pin) => {
            const res = await apiCall('/celo/usdc/convert', {
              method: 'POST',
              body: JSON.stringify({ amount: freshQuote.amountUsdc, pin }),
            });
            await onRefresh();
            return {
              title: 'USDC converted to Naira',
              amount: Number(res.netNgn || freshQuote.netNgn),
              reference: res.reference,
              status: res.status || 'COMPLETED',
              fee: naira(Number(res.feeNgn ?? freshQuote.feeNgn)),
              details: [
                {
                  label: 'USDC converted',
                  value: formatUsdc(Number(res.amountUsdc || freshQuote.amountUsdc)),
                },
                {
                  label: 'Exchange rate',
                  value: `1 USDC = ₦${Number(res.rateNgnPerUsdc || freshQuote.rateNgnPerUsdc).toLocaleString('en-NG')}`,
                },
                { label: 'Credited to', value: 'AJO Naira Wallet' },
              ],
              back: 'wallet',
            };
          },
        });
      } catch (err: any) {
        onNotify(err?.message || 'Unable to preview conversion', true);
      }
      return;
    }

    if (!(numAmount >= 100)) {
      return onNotify('Minimum conversion is ₦100', true);
    }
    if (numAmount > heldNaira) {
      return onNotify('Insufficient Naira balance', true);
    }

    try {
      const freshQuote = await apiCall<NgnToUsdcQuoteResult>(
        '/celo/ngn-to-usdc/quote',
        {
          method: 'POST',
          body: JSON.stringify({ amount: numAmount }),
        },
      );

      onReviewThenPin({
        screenTitle: 'Review conversion',
        summaryVerb: 'Converting Naira to USDC',
        summaryTarget: 'to your USDC balance',
        title: `Convert ${naira(freshQuote.amountNgn)}`,
        subtitle: 'Credits your USDC balance',
        amount: freshQuote.amountNgn,
        rows: [
          { label: 'Naira amount', value: naira(freshQuote.amountNgn) },
          {
            label: 'Exchange rate',
            value: `1 USDC = ₦${freshQuote.rateNgnPerUsdc.toLocaleString('en-NG')}`,
          },
          {
            label: 'Conversion fee',
            value: `${naira(freshQuote.feeNgn)} (${(freshQuote.feeBps / 100).toFixed(2)}%)`,
          },
          { label: 'Destination', value: 'USDC Balance' },
          { label: 'You receive', value: formatUsdc(freshQuote.netUsdc) },
        ],
        back: 'convert-usdc',
        pinLabel: `to convert ${naira(freshQuote.amountNgn)} to USDC`,
        exec: async (pin) => {
          const res = await apiCall('/celo/ngn-to-usdc/convert', {
            method: 'POST',
            body: JSON.stringify({ amount: freshQuote.amountNgn, pin }),
          });
          await onRefresh();
          const receivedUsdc = Number(res.netUsdc || freshQuote.netUsdc);
          return {
            title: 'Naira converted to USDC',
            amount: 0,
            amountDisplay: formatUsdc(receivedUsdc),
            reference: res.reference,
            status: res.status || 'COMPLETED',
            fee: naira(Number(res.feeNgn ?? freshQuote.feeNgn)),
            details: [
              {
                label: 'Naira converted',
                value: naira(Number(res.amountNgn || freshQuote.amountNgn)),
              },
              {
                label: 'Exchange rate',
                value: `1 USDC = ₦${Number(res.rateNgnPerUsdc || freshQuote.rateNgnPerUsdc).toLocaleString('en-NG')}`,
              },
              { label: 'Credited to', value: 'USDC Balance' },
            ],
            back: 'wallet',
          };
        },
      });
    } catch (err: any) {
      onNotify(err?.message || 'Unable to preview conversion', true);
    }
  };

  const isUsdcToNgn = direction === 'USDC_TO_NGN';
  const activeQuote = isUsdcToNgn ? usdcQuote : ngnQuote;
  const canSubmit = isUsdcToNgn
    ? heldUsdc > 0 && numAmount >= 0.01 && numAmount <= heldUsdc
    : heldNaira >= 100 && numAmount >= 100 && numAmount <= heldNaira;

  return (
    <form onSubmit={handleSubmit} className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="font-display text-lg font-bold">Convert currency</h1>
          <p className="text-xs text-[var(--c-muted)]">
            {isUsdcToNgn
              ? 'Move USDC into your spendable AJO Naira wallet'
              : 'Convert spendable Naira into USDC'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 surface-card rounded-2xl p-1.5">
        <button
          type="button"
          onClick={() => switchDirection('USDC_TO_NGN')}
          className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors ${
            isUsdcToNgn
              ? 'btn-lilac'
              : 'text-[var(--c-muted)] hover:text-[var(--c-text)]'
          }`}
        >
          USDC → Naira
        </button>
        <button
          type="button"
          onClick={() => switchDirection('NGN_TO_USDC')}
          className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors ${
            !isUsdcToNgn
              ? 'btn-lilac'
              : 'text-[var(--c-muted)] hover:text-[var(--c-text)]'
          }`}
        >
          Naira → USDC
        </button>
      </div>

      <div className="surface-card rounded-2xl p-4 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs text-[var(--c-muted)]">
            {isUsdcToNgn ? 'Available USDC' : 'Available Naira'}
          </div>
          <div className="num text-xl font-extrabold mt-0.5">
            {isUsdcToNgn ? formatUsdc(heldUsdc) : naira(heldNaira)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(isUsdcToNgn ? 'receive-usdc' : 'fund')}
          className="text-xs font-semibold text-[var(--c-lilac)] hover:underline"
        >
          {isUsdcToNgn ? 'Receive USDC' : 'Add money'}
        </button>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          {isUsdcToNgn
            ? 'Amount to convert (USDC)'
            : 'Amount to convert (₦)'}
        </label>
        <input
          type="number"
          min={isUsdcToNgn ? 0.01 : 100}
          step={isUsdcToNgn ? '0.01' : '1'}
          max={isUsdcToNgn ? 100000 : 10000000}
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={isUsdcToNgn ? '0.00' : '1000'}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-base font-semibold num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        {isUsdcToNgn && heldUsdc > 0 && (
          <div className="flex flex-wrap gap-2 mt-2">
            {(
              [
                ['Quarter', Number((heldUsdc * 0.25).toFixed(2))],
                ['Half', Number((heldUsdc * 0.5).toFixed(2))],
                ['All', heldUsdc],
              ] as const
            ).map(([label, val]) => (
              <button
                key={label}
                type="button"
                onClick={() => setAmount(val > 0 ? String(val) : '')}
                className="min-h-[34px] rounded-full surface-card px-4 text-xs font-semibold hover:bg-[var(--c-surface-2)]"
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {!isUsdcToNgn && heldNaira >= 100 && (
          <div className="flex flex-wrap gap-2 mt-2">
            {(
              [
                ['₦1,000', 1000],
                ['₦5,000', 5000],
                ['Half', Math.floor(heldNaira * 0.5)],
                ['All', Math.floor(heldNaira)],
              ] as const
            )
              .filter(([, val]) => val >= 100 && val <= heldNaira)
              .map(([label, val]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setAmount(String(val))}
                  className="min-h-[34px] rounded-full surface-card px-4 text-xs font-semibold hover:bg-[var(--c-surface-2)]"
                >
                  {label}
                </button>
              ))}
          </div>
        )}
      </div>

      {activeQuote && (
        <div className="surface-card rounded-2xl px-4 divide-y divide-[var(--c-border)] text-sm">
          <div className="py-3 flex items-center justify-between">
            <span className="text-[var(--c-muted)]">Exchange rate</span>
            <span className="num font-semibold">
              1 USDC = ₦{activeQuote.rateNgnPerUsdc.toLocaleString('en-NG')}
            </span>
          </div>
          <div className="py-3 flex items-center justify-between">
            <span className="text-[var(--c-muted)]">
              Fee ({(activeQuote.feeBps / 100).toFixed(2)}%)
            </span>
            <span className="num font-semibold">
              {(isUsdcToNgn ? numAmount >= 0.01 : numAmount >= 100)
                ? naira(activeQuote.feeNgn)
                : '₦0'}
            </span>
          </div>
          <div className="py-3 flex items-center justify-between">
            <span className="text-[var(--c-muted)]">
              {isUsdcToNgn ? 'Credited to Naira balance' : 'Credited to USDC balance'}
            </span>
            <span className="num font-bold text-emerald-400">
              {quoting
                ? 'Updating...'
                : isUsdcToNgn
                  ? numAmount >= 0.01 && usdcQuote
                    ? naira(usdcQuote.netNgn)
                    : '₦0'
                  : numAmount >= 100 && ngnQuote
                    ? formatUsdc(ngnQuote.netUsdc)
                    : '0.00 USDC'}
            </span>
          </div>
        </div>
      )}

      <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
        {isUsdcToNgn
          ? 'Converted Naira goes straight into your AJO wallet balance so you can pay Ajo contributions, transfer to members, or withdraw to your bank.'
          : 'Converted USDC sits in your USDC balance and can be converted back to Naira anytime.'}
      </div>

      <button
        type="submit"
        disabled={!canSubmit}
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
      >
        <ArrowLeftRight className="w-4 h-4" />
        Review conversion
      </button>
    </form>
  );
};
