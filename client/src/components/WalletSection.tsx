import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock,
  Coins,
  CreditCard,
  DollarSign,
  Download,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  Plus,
  ReceiptText,
  Send,
  Target,
} from 'lucide-react';
import { apiCall, naira, shortDate } from '../api';
import {
  BankAccount,
  CeloStatus,
  CommunitySummary,
  PaystackBankItem,
  PaystackStatus,
  ReceiptData,
  ReviewData,
  TabName,
  TextileRateInfo,
  Transaction,
  User,
  WalletBalance,
} from '../types';
import {
  CeloAgentPanel,
  CeloDepositPanel,
  CryptoWithdrawPanel,
  UsdcReceivePanel,
  formatCrypto,
  formatUsdc,
} from './CeloPage';

function isUsdcDepositTx(t: Transaction): boolean {
  return (
    t.type === 'DEPOSIT' &&
    (t.metadata?.rail === 'CELO_USDC' ||
      t.metadata?.rail === 'EVM_USDC' ||
      t.metadata?.rail === 'CELO_USDT' ||
      t.metadata?.rail === 'CELO_CUSD')
  );
}

function isCryptoWithdrawTx(t: Transaction): boolean {
  return t.type === 'WITHDRAWAL' && t.metadata?.rail === 'CRYPTO_WITHDRAW';
}

function txTitle(t: Transaction): string {
  const m = t.metadata || {};
  if (t.type === 'PAYOUT') {
    return m.communityName ? `Payout from ${m.communityName}` : 'Circle payout';
  }
  if (t.type === 'CONTRIBUTION') {
    return m.communityName ? `Paid into ${m.communityName}` : 'Circle contribution';
  }
  if (t.type === 'TRANSFER_OUT') {
    return m.toUsername ? `Sent to @${m.toUsername}` : 'Transfer sent';
  }
  if (t.type === 'TRANSFER_IN') {
    return m.fromUsername ? `From @${m.fromUsername}` : 'Transfer received';
  }
  if (t.type === 'USDC_CONVERSION') {
    return m.rail === 'NGN_TO_USDC'
      ? 'Converted Naira to USDC'
      : 'Converted USDC to Naira';
  }
  if (t.type === 'DEPOSIT') {
    if (isUsdcDepositTx(t)) {
      const sym = m.asset || 'USDC';
      const net = m.shortNetwork || m.network || 'Celo';
      return `${sym} received (${net})`;
    }
    return m.rail === 'CELO_CNGN' ? 'cNGN deposit (Celo)' : 'Added money';
  }
  if (t.type === 'WITHDRAWAL') {
    if (m.rail === 'CRYPTO_WITHDRAW') {
      const sym = m.asset || 'USDC';
      const net = m.shortNetwork || m.network || 'Crypto';
      return `${sym} withdrawal (${net})`;
    }
    if (m.rail === 'CELO_CNGN') return 'cNGN withdrawal (Celo)';
    return m.bankName ? `Withdrawal to ${m.bankName}` : 'Bank withdrawal';
  }
  return t.type.replace(/_/g, ' ');
}

function receiptFromTx(t: Transaction): ReceiptData {
  const usdcDep = isUsdcDepositTx(t);
  const cryptoWd = isCryptoWithdrawTx(t);
  const cryptoTx = usdcDep || cryptoWd;
  const sym = t.metadata?.asset || 'USDC';
  const net = t.metadata?.network || 'Celo Mainnet';
  return {
    title: txTitle(t),
    amount: cryptoTx ? 0 : Number(t.amount || 0),
    amountDisplay: cryptoTx ? formatCrypto(t.amount, sym) : undefined,
    reference: t.reference,
    status: t.status,
    date: shortDate(t.createdAt),
    fee:
      t.type === 'USDC_CONVERSION' && t.metadata?.feeNgn
        ? naira(Number(t.metadata.feeNgn))
        : '₦0',
    details: [
      { label: 'Category', value: t.type.replace(/_/g, ' ') },
      ...(usdcDep
        ? [
            { label: 'Asset', value: `${sym} on ${net}` },
            { label: 'Credited to USDC balance', value: formatUsdc(t.amount) },
          ]
        : []),
      ...(cryptoWd
        ? [
            { label: 'Asset', value: `${sym} on ${net}` },
            ...(t.metadata?.toAddress
              ? [{ label: 'Destination', value: String(t.metadata.toAddress) }]
              : []),
            ...(t.metadata?.txHash
              ? [{ label: 'Tx hash', value: String(t.metadata.txHash) }]
              : []),
          ]
        : []),
      ...(t.type === 'USDC_CONVERSION' && t.metadata?.amountUsdc
        ? t.metadata?.rail === 'NGN_TO_USDC'
          ? [
              {
                label: 'USDC received',
                value: formatUsdc(Number(t.metadata.amountUsdc)),
              },
              {
                label: 'Exchange rate',
                value: `1 USDC = ₦${Number(t.metadata.rateNgnPerUsdc || 0).toLocaleString('en-NG')}`,
              },
            ]
          : [
              {
                label: 'USDC converted',
                value: formatUsdc(Number(t.metadata.amountUsdc)),
              },
              {
                label: 'Exchange rate',
                value: `1 USDC = ₦${Number(t.metadata.rateNgnPerUsdc || 0).toLocaleString('en-NG')}`,
              },
            ]
        : []),
      ...(t.metadata?.toUsername
        ? [{ label: 'Recipient', value: `@${t.metadata.toUsername}` }]
        : []),
      ...(t.metadata?.bankName
        ? [{ label: 'Bank', value: String(t.metadata.bankName) }]
        : []),
    ],
    back: 'transactions',
  };
}

export const WalletSection: React.FC<{
  wallet: WalletBalance;
  transactions: Transaction[];
  myCircles: CommunitySummary[];
  celoStatus: CeloStatus | null;
  onNavigate: (tab: TabName) => void;
  onOpenReceipt: (r: ReceiptData) => void;
}> = ({ wallet, transactions, myCircles, celoStatus, onNavigate, onOpenReceipt }) => {
  const [hidden, setHidden] = useState(false);
  const [fxRate, setFxRate] = useState<TextileRateInfo | null>(null);

  useEffect(() => {
    apiCall<TextileRateInfo>('/celo/fx/rate')
      .then(setFxRate)
      .catch(() => {});
  }, [wallet.available, wallet.usdcBalance, wallet.escrow]);

  const mask = (v: string) => (hidden ? '₦••••••' : v);
  const maskUsdc = (v: string) => (hidden ? '•••• USDC' : v);

  const usdcBalance = Number(wallet.usdcBalance || 0);
  const effectiveRate = fxRate?.ngnPerUsdt || 0;
  const indicativeNgn =
    effectiveRate > 0 && usdcBalance > 0
      ? Number((usdcBalance * effectiveRate).toFixed(2))
      : 0;

  const received = transactions
    .filter(
      (t) =>
        (t.type === 'DEPOSIT' && !isUsdcDepositTx(t)) ||
        t.type === 'PAYOUT' ||
        t.type === 'TRANSFER_IN' ||
        (t.type === 'USDC_CONVERSION' && t.metadata?.rail !== 'NGN_TO_USDC'),
    )
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const spent = transactions
    .filter(
      (t) =>
        (t.type === 'WITHDRAWAL' && !isCryptoWithdrawTx(t)) ||
        t.type === 'CONTRIBUTION' ||
        t.type === 'TRANSFER_OUT' ||
        (t.type === 'USDC_CONVERSION' && t.metadata?.rail === 'NGN_TO_USDC'),
    )
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const totalContrib = transactions
    .filter((t) => t.type === 'CONTRIBUTION')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const payoutsReceived = transactions
    .filter((t) => t.type === 'PAYOUT')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const activeCommitments = myCircles.filter(
    (c) =>
      c.status !== 'COMPLETED' &&
      c.status !== 'CANCELLED' &&
      c.status !== 'ARCHIVED',
  );

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <h1 className="font-display text-2xl font-extrabold tracking-tight">
        Wallet
      </h1>

      <div className="wallet-hero rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-2 gap-4 items-start">
          <div className="min-w-0">
            <div className="min-h-[28px] flex items-center">
              <span className="text-xs text-emerald-100/80">
                Naira balance
              </span>
            </div>
            <div className="num text-2xl sm:text-3xl font-extrabold tracking-tight mt-1 break-words">
              {mask(naira(wallet.available))}
            </div>
            <div className="text-[11px] text-emerald-100/75 mt-1 leading-snug">
              Spendable NGN · circles &amp; transfers
            </div>
          </div>

          <div className="min-w-0 border-l border-white/15 pl-4">
            <div className="min-h-[28px] flex items-center justify-between gap-2">
              <span className="text-xs text-emerald-100/80">
                USDC balance
              </span>
              <button
                type="button"
                onClick={() => setHidden((h) => !h)}
                className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center hover:bg-white/25 shrink-0"
                aria-label={hidden ? 'Show balance' : 'Hide balance'}
              >
                {hidden ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <div className="num text-2xl sm:text-3xl font-extrabold tracking-tight mt-1 break-words">
              {maskUsdc(formatUsdc(usdcBalance))}
            </div>
            <div className="text-[11px] text-emerald-100/75 mt-1 leading-snug">
              {usdcBalance > 0 && indicativeNgn > 0
                ? `Est. ≈ ${mask(naira(indicativeNgn))} · convert anytime`
                : 'Base · Arbitrum · Polygon · Celo'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs">
          <div>
            <div className="text-emerald-100/75">Total received</div>
            <div className="num text-sm font-bold mt-0.5">
              {mask(naira(received))}
            </div>
          </div>
          <div>
            <div className="text-emerald-100/75">Total spent</div>
            <div className="num text-sm font-bold mt-0.5">
              {mask(naira(spent))}
            </div>
          </div>
        </div>

        <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2 pt-1">
          <button
            type="button"
            onClick={() => onNavigate('fund')}
            className="btn-lilac flex-1 min-w-0 min-h-[44px] rounded-xl px-2 sm:px-3 text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Add money</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('withdraw')}
            className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-black/25 border border-white/15 text-white px-2 sm:px-3 text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 hover:bg-black/35 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Withdraw</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('convert-usdc')}
            className="flex-[1.35] min-w-0 min-h-[44px] rounded-xl bg-black/25 border border-white/15 text-white px-2 sm:px-3 text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 hover:bg-black/35 whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Convert USDC</span>
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('transfer')}
          className="btn-lilac min-h-[42px] rounded-full px-5 text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
        >
          <Send className="w-4 h-4" />
          Transfer
        </button>
        <button
          type="button"
          onClick={() => onNavigate('transactions')}
          className="text-sm font-semibold text-[var(--c-lilac)] inline-flex items-center gap-1.5 hover:underline"
        >
          <ReceiptText className="w-4 h-4" />
          Transactions
        </button>
      </div>

      <section className="space-y-2.5">
        <h2 className="font-display text-base font-bold">Last 3 transactions</h2>
        {transactions.length === 0 ? (
          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)]">
            No transactions yet.
          </div>
        ) : (
          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {transactions.slice(0, 3).map((t) => {
              const cryptoTx = isUsdcDepositTx(t) || isCryptoWithdrawTx(t);
              const sym = t.metadata?.asset || 'USDC';
              const incoming =
                t.type === 'DEPOSIT' ||
                t.type === 'PAYOUT' ||
                t.type === 'TRANSFER_IN' ||
                (t.type === 'USDC_CONVERSION' &&
                  t.metadata?.rail !== 'NGN_TO_USDC');
              const pending = t.status === 'PENDING';
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenReceipt(receiptFromTx(t))}
                  className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-[var(--c-surface-2)] first:rounded-t-2xl last:rounded-b-2xl"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center shrink-0">
                      {pending ? (
                        <Clock className="w-4 h-4 text-[var(--c-muted)]" />
                      ) : incoming ? (
                        <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 text-[var(--c-muted)]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">
                        {txTitle(t)}
                      </div>
                      <div className="text-xs text-[var(--c-muted)]">
                        {shortDate(t.createdAt)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num text-sm font-bold">
                      {incoming ? '+' : '-'}
                      {cryptoTx ? formatCrypto(t.amount, sym) : naira(t.amount)}
                    </div>
                    <div
                      className={`text-[11px] font-medium ${
                        pending ? 'text-[var(--c-lilac)]' : 'text-[var(--c-muted)]'
                      }`}
                    >
                      {t.status === 'SUCCESS' || t.status === 'COMPLETED'
                        ? 'Successful'
                        : t.status}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-base font-bold">Where your money is</h2>
        <div className="surface-card rounded-2xl px-4 divide-y divide-[var(--c-border)]">
          {[
            [
              'Naira balance (Available)',
              'Money you can spend now in NGN',
              mask(naira(wallet.available)),
            ],
            [
              'USDC balance',
              'Digital dollars you can convert to Naira anytime',
              maskUsdc(formatUsdc(usdcBalance)),
            ],
            [
              'Reserved',
              'Set aside for your next Ajo payments',
              mask(naira(wallet.escrow)),
            ],
            [
              'Pending',
              'Withdrawals on the way to your bank',
              mask(naira(wallet.pending)),
            ],
            [
              'Total contributions',
              'Paid into all your Ajo groups',
              mask(naira(totalContrib)),
            ],
            [
              'Total payouts received',
              'Collected from completed cycles',
              mask(naira(payoutsReceived)),
            ],
          ].map(([title, sub, val]) => (
            <div
              key={title}
              className="py-3.5 flex items-center justify-between gap-4"
            >
              <div>
                <div className="text-sm font-medium">{title}</div>
                <div className="text-xs text-[var(--c-muted)]">{sub}</div>
              </div>
              <div className="num text-sm font-bold shrink-0">{val}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold">AJO Card</h2>
          <span className="px-2.5 py-0.5 rounded-full surface-muted text-[11px] font-semibold text-[var(--c-muted)] inline-flex items-center gap-1">
            <Lock className="w-3 h-3" />
            Coming soon
          </span>
        </div>
        <div className="surface-card rounded-2xl p-4 flex items-center justify-between gap-3 opacity-85">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold">
                Virtual &amp; Physical AJO Card
              </div>
              <div className="text-xs text-[var(--c-muted)]">
                Spend your available Naira balance once an approved card issuer
                is connected. Unavailable for now.
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold">
            My Ajo commitments
          </h2>
          <span className="text-xs text-[var(--c-muted)] num">
            {activeCommitments.length} groups
          </span>
        </div>
        {activeCommitments.length === 0 ? (
          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)]">
            Nothing due right now.
          </div>
        ) : (
          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {activeCommitments.map((c) => {
              const covered =
                Boolean(c.iContributed) ||
                Number(wallet.available) >= Number(c.contributionAmount);
              return (
                <div
                  key={c.id}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold">{c.name}</div>
                    <div className="text-xs text-[var(--c-muted)]">
                      {c.iContributed
                        ? `Paid for cycle ${c.currentCycle}`
                        : `Next contribution · ${c.frequency.toLowerCase()}`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="num text-sm font-bold">
                      {naira(c.contributionAmount)}
                    </div>
                    <span
                      className={`inline-block mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        covered
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {c.iContributed ? 'Paid' : covered ? 'Covered' : 'Low balance'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      {celoStatus?.enabled && <CeloAgentPanel celoStatus={celoStatus} />}
    </div>
  );
};

export const FundPage: React.FC<{
  user: User;
  wallet?: WalletBalance;
  celoStatus?: CeloStatus | null;
  onBack: () => void;
  onNavigate?: (tab: TabName) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ user, wallet, celoStatus, onBack, onNavigate, onRefresh, onNotify }) => {
  const [method, setMethod] = useState<'bank' | 'card' | 'celo' | 'usdc'>(
    celoStatus?.enabled ? 'usdc' : 'bank',
  );
  const [userPicked, setUserPicked] = useState(false);

  useEffect(() => {
    if (!userPicked && celoStatus?.enabled && method === 'bank') {
      setMethod('usdc');
    }
  }, [celoStatus?.enabled, method, userPicked]);

  const pickMethod = (next: 'bank' | 'card' | 'celo' | 'usdc') => {
    setUserPicked(true);
    setMethod(next);
  };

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
        <h1 className="font-display text-lg font-bold">Add money</h1>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-semibold text-[var(--c-muted)]">
          Pay with
        </div>
        <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
          <button
            type="button"
            onClick={() => pickMethod('bank')}
            className="w-full p-4 flex items-center justify-between gap-3 text-left first:rounded-t-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl surface-muted flex items-center justify-center text-[var(--c-muted)]">
                <Landmark className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold">Bank transfer</div>
                <div className="text-xs text-[var(--c-muted)]">
                  Paystack bank transfer
                </div>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full surface-muted text-[11px] font-semibold text-[var(--c-muted)] inline-flex items-center gap-1 shrink-0">
              <Lock className="w-3 h-3" />
              Coming soon
            </span>
          </button>

          <button
            type="button"
            onClick={() => pickMethod('card')}
            className={`w-full p-4 flex items-center justify-between gap-3 text-left ${
              celoStatus?.enabled ? '' : 'last:rounded-b-2xl'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl surface-muted flex items-center justify-center text-[var(--c-muted)]">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold">Debit card</div>
                <div className="text-xs text-[var(--c-muted)]">
                  Paystack card checkout
                </div>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full surface-muted text-[11px] font-semibold text-[var(--c-muted)] inline-flex items-center gap-1 shrink-0">
              <Lock className="w-3 h-3" />
              Coming soon
            </span>
          </button>

          {celoStatus?.enabled && (
            <button
              type="button"
              onClick={() => pickMethod('celo')}
              className="w-full p-4 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl surface-muted flex items-center justify-center text-emerald-400">
                  <Coins className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold">
                    Celo cNGN ({celoStatus.network})
                  </div>
                  <div className="text-xs text-[var(--c-muted)]">
                    Deposit stablecoin directly · 1 cNGN = ₦1
                  </div>
                </div>
              </div>
              {method === 'celo' && <Check className="w-4 h-4 text-[var(--c-lilac)]" />}
            </button>
          )}

          {celoStatus?.enabled && (
            <button
              type="button"
              onClick={() => pickMethod('usdc')}
              className="w-full p-4 flex items-center justify-between gap-3 text-left last:rounded-b-2xl"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl surface-muted flex items-center justify-center text-emerald-400">
                  <DollarSign className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold">
                    Deposit USDC / USDT (Bybit · MiniPay · Celo)
                  </div>
                  <div className="text-xs text-[var(--c-muted)]">
                    Base, Arbitrum, Polygon, Optimism &amp; Celo into USDC
                  </div>
                </div>
              </div>
              {method === 'usdc' && <Check className="w-4 h-4 text-[var(--c-lilac)]" />}
            </button>
          )}
        </div>
      </div>

      {method === 'celo' && celoStatus?.enabled ? (
        <CeloDepositPanel celoStatus={celoStatus} />
      ) : method === 'usdc' && celoStatus?.enabled ? (
        <UsdcReceivePanel
          celoStatus={celoStatus}
          wallet={wallet}
          onConvert={onNavigate ? () => onNavigate('convert-usdc') : undefined}
          onRefresh={onRefresh}
          onNotify={onNotify}
        />
      ) : (
        <div className="surface-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold">
                  Paystack deposits
                </h2>
                <p className="text-xs text-[var(--c-muted)]">
                  Bank transfer &amp; debit card top-ups
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full surface-muted text-[11px] font-semibold text-[var(--c-muted)] shrink-0">
              Coming soon
            </span>
          </div>
          <p className="text-xs text-[var(--c-muted)] leading-relaxed">
            Paystack deposits are blocked for now while only live digital
            dollar deposits are active. Use real USDC, USDT, or cUSD to fund
            your wallet and convert to Naira anytime.
          </p>
          {celoStatus?.enabled && (
            <button
              type="button"
              onClick={() => pickMethod('usdc')}
              className="btn-primary w-full min-h-[46px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
            >
              <DollarSign className="w-4 h-4" />
              Deposit USDC / USDT instead
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const TransferPage: React.FC<{
  user: User;
  wallet: WalletBalance;
  transactions: Transaction[];
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({
  user,
  wallet,
  transactions,
  onBack,
  onRefresh,
  onReviewThenPin,
  onNotify,
}) => {
  const [toUsername, setToUsername] = useState('');
  const [lookupName, setLookupName] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  const recentUsernames = useMemo(() => {
    const names = transactions
      .filter((t) => t.type === 'TRANSFER_OUT' && t.metadata?.toUsername)
      .map((t) => String(t.metadata!.toUsername));
    return Array.from(new Set(names)).slice(0, 4);
  }, [transactions]);

  const handleLookup = async (val: string) => {
    setToUsername(val);
    setLookupName(null);
    const clean = val.trim().toLowerCase();
    if (clean.length < 2) return;
    try {
      const u = await apiCall<{ displayName: string }>(
        `/users/by-username/${encodeURIComponent(clean)}`,
      );
      setLookupName(u.displayName);
    } catch {
      setLookupName(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!toUsername.trim()) return onNotify('Enter recipient username', true);
    if (!(num >= 1)) return onNotify('Enter a valid amount', true);

    const targetLabel = lookupName
      ? `${lookupName} · @${toUsername.trim()}`
      : `@${toUsername.trim()}`;

    onReviewThenPin({
      screenTitle: 'Review transfer',
      summaryVerb: 'You are sending',
      summaryTarget: `to ${lookupName || '@' + toUsername.trim()}`,
      title: `Transfer to @${toUsername.trim()}`,
      subtitle: 'Sending',
      amount: num,
      rows: [
        { label: 'To', value: targetLabel },
        { label: 'Amount', value: naira(num) },
        { label: 'Fee', value: '₦0' },
        ...(note.trim() ? [{ label: 'Note', value: note.trim() }] : []),
        { label: 'Total', value: naira(num) },
      ],
      back: 'transfer',
      pinLabel: `to ${targetLabel}`,
      exec: async (pin) => {
        const res = await apiCall(`/wallet/${user.id}/transfer`, {
          method: 'POST',
          body: JSON.stringify({
            toUsername: toUsername.trim(),
            amount: num,
            pin,
          }),
        });
        await onRefresh();
        return {
          title: 'Transfer sent',
          amount: num,
          reference: res.reference || res.transactionId,
          status: res.status || 'SUCCESS',
          fee: '₦0',
          details: [{ label: 'To', value: targetLabel }],
          back: 'wallet',
        };
      },
    });
  };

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
          <h1 className="font-display text-lg font-bold">Transfer</h1>
          <p className="text-xs text-[var(--c-muted)]">
            Send to another AJO ComFi member
          </p>
        </div>
      </div>

      {recentUsernames.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs text-[var(--c-muted)]">Recent</div>
          <div className="flex flex-wrap gap-2">
            {recentUsernames.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => handleLookup(u)}
                className="min-h-[34px] rounded-full surface-card px-3.5 text-xs font-medium hover:bg-[var(--c-surface-2)]"
              >
                @{u}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Recipient username
        </label>
        <input
          type="text"
          required
          value={toUsername}
          onChange={(e) => handleLookup(e.target.value)}
          placeholder="Recipient username"
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1">
          {lookupName ? (
            <span className="text-emerald-400 font-semibold">{lookupName}</span>
          ) : (
            'Check the username before you send.'
          )}
        </p>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Amount (₦)
        </label>
        <input
          type="number"
          min={1}
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0"
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1 num">
          Available: {naira(wallet.available)}
        </p>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Note (optional)
        </label>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Market stall"
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
      </div>

      <button
        type="submit"
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5"
      >
        <ChevronRight className="w-4 h-4" />
        Review
      </button>
    </form>
  );
};

export const WithdrawPage: React.FC<{
  user: User;
  wallet: WalletBalance;
  bank: BankAccount | null;
  celoStatus?: CeloStatus | null;
  onBack: () => void;
  onNavigate: (tab: TabName) => void;
  onRefresh: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({
  user,
  wallet,
  bank,
  celoStatus,
  onBack,
  onNavigate,
  onRefresh,
  onReviewThenPin,
  onNotify,
}) => {
  const [method, setMethod] = useState<'bank' | 'crypto'>('bank');
  const [amount, setAmount] = useState('');

  const numAmount = Number(amount || 0);
  const fee = numAmount >= 500 ? 0 : 0;
  const receive = Math.max(0, numAmount - fee);

  const handleWithdraw = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bank || !bank.accountNumber) {
      return onNotify('Add your bank account first', true);
    }
    if (!(numAmount >= 500)) {
      return onNotify('Minimum withdrawal is ₦500', true);
    }
    const maskedBank = `${bank.bankName || 'Bank'} ····${bank.accountNumber.slice(-4)}`;
    onReviewThenPin({
      screenTitle: 'Review withdrawal',
      summaryVerb: 'You are withdrawing',
      summaryTarget: `to your ${bank.bankName} account`,
      title: `Withdrawal to ${bank.bankName}`,
      subtitle: 'Withdrawing',
      amount: numAmount,
      rows: [
        { label: 'Bank', value: maskedBank },
        { label: 'Account name', value: bank.accountName },
        { label: 'Fee', value: naira(fee) },
        { label: 'You receive', value: naira(receive) },
      ],
      back: 'withdraw',
      pinLabel: `to ${maskedBank}`,
      exec: async (pin) => {
        const res = await apiCall(`/wallet/${user.id}/withdraw`, {
          method: 'POST',
          body: JSON.stringify({ amount: numAmount, pin }),
        });
        await onRefresh();
        return {
          title: 'Withdrawal submitted',
          amount: numAmount,
          reference: res.reference,
          status: res.status,
          fee: naira(fee),
          details: [
            { label: 'Bank', value: maskedBank },
            { label: 'Account name', value: bank.accountName },
          ],
          back: 'wallet',
        };
      },
    });
  };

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
          <h1 className="font-display text-lg font-bold">Withdraw</h1>
          <p className="text-xs text-[var(--c-muted)]">
            {method === 'crypto'
              ? 'Send USDC, USDT, or cUSD directly on Base, Arbitrum, Polygon, Optimism, or Celo'
              : 'Money goes only to your own bank account'}
          </p>
        </div>
      </div>

      {celoStatus?.enabled && (
        <div className="grid grid-cols-2 gap-2 surface-card rounded-2xl p-1.5">
          <button
            type="button"
            onClick={() => setMethod('bank')}
            className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              method === 'bank'
                ? 'btn-lilac'
                : 'text-[var(--c-muted)] hover:text-[var(--c-text)]'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            Bank account
          </button>
          <button
            type="button"
            onClick={() => setMethod('crypto')}
            className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              method === 'crypto'
                ? 'btn-lilac'
                : 'text-[var(--c-muted)] hover:text-[var(--c-text)]'
            }`}
          >
            <Coins className="w-3.5 h-3.5" />
            Crypto
          </button>
        </div>
      )}

      {method === 'crypto' && celoStatus?.enabled ? (
        <CryptoWithdrawPanel
          celoStatus={celoStatus}
          wallet={wallet}
          backTab="withdraw"
          onNavigate={onNavigate}
          onRefresh={onRefresh}
          onReviewThenPin={onReviewThenPin}
          onNotify={onNotify}
        />
      ) : (
        <form onSubmit={handleWithdraw} className="space-y-5">
          <div className="surface-card rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
                <Landmark className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                {bank && bank.accountNumber ? (
                  <>
                    <div className="text-sm font-bold truncate">
                      {bank.bankName || 'Bank'} ····{bank.accountNumber.slice(-4)}
                    </div>
                    <div className="text-xs text-[var(--c-muted)] truncate">
                      {bank.accountName}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-sm font-bold">
                      No bank account saved
                    </div>
                    <div className="text-xs text-[var(--c-muted)]">
                      Add your own NUBAN account
                    </div>
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('bank')}
              className="text-xs font-semibold text-[var(--c-lilac)] hover:underline shrink-0"
            >
              {bank ? 'Change' : 'Add'}
            </button>
          </div>

          <div>
            <label className="block text-xs text-[var(--c-muted)] mb-1.5">
              Amount (₦)
            </label>
            <input
              type="number"
              min={500}
              max={1000000}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Minimum 500"
              className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
            />
            <p className="text-[11px] text-[var(--c-muted)] mt-1 num">
              Available: {naira(wallet.available)}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['Quarter', Math.floor(wallet.available * 0.25)],
                ['Half', Math.floor(wallet.available * 0.5)],
                ['All', Math.floor(wallet.available)],
              ] as const
            ).map(([label, val]) => (
              <button
                key={label}
                type="button"
                onClick={() => setAmount(val > 0 ? String(val) : '')}
                className="min-h-[36px] rounded-full surface-card px-4 text-xs font-semibold hover:bg-[var(--c-surface-2)]"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="surface-card rounded-2xl px-4 divide-y divide-[var(--c-border)] text-sm">
            <div className="py-3 flex items-center justify-between">
              <span className="text-[var(--c-muted)]">Fee</span>
              <span className="num font-semibold">{naira(fee)}</span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="text-[var(--c-muted)]">You will receive</span>
              <span className="num font-bold">{naira(receive)}</span>
            </div>
          </div>

          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
            Withdrawals take a short time to reach your bank. You can follow the
            status under Transactions.
          </div>

          <button
            type="submit"
            className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <ChevronRight className="w-4 h-4" />
            Review
          </button>
        </form>
      )}
    </div>
  );
};

export const BankAccountPage: React.FC<{
  user: User;
  bank: BankAccount | null;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ user, bank, onBack, onRefresh, onNotify }) => {
  const [banks, setBanks] = useState<PaystackBankItem[]>([]);
  const [bankCode, setBankCode] = useState(bank?.bankCode || '');
  const [bankName, setBankName] = useState(bank?.bankName || '');
  const [accountNumber, setAccountNumber] = useState(bank?.accountNumber || '');
  const [accountName, setAccountName] = useState(
    bank?.accountName || user.displayName || '',
  );
  const [resolving, setResolving] = useState(false);
  const [resolvedName, setResolvedName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiCall<PaystackBankItem[]>('/wallet/banks')
      .then((list) => {
        setBanks(list);
        if (!bank?.bankCode && bank?.bankName) {
          const match = list.find(
            (b) => b.name.toLowerCase() === bank.bankName.toLowerCase(),
          );
          if (match) setBankCode(match.code);
        }
      })
      .catch(() => {});
  }, [bank?.bankCode, bank?.bankName]);

  const handleBankSelect = (code: string) => {
    setBankCode(code);
    setResolvedName(null);
    const selected = banks.find((b) => b.code === code);
    if (selected) {
      setBankName(selected.name);
    }
  };

  const handleResolve = async () => {
    if (!bankCode) return onNotify('Select your bank first', true);
    if (!/^\d{10}$/.test(accountNumber.trim())) {
      return onNotify('Enter a 10-digit account number first', true);
    }
    setResolving(true);
    try {
      const res = await apiCall<{ accountName: string }>(
        '/wallet/banks/resolve',
        {
          method: 'POST',
          body: JSON.stringify({
            accountNumber: accountNumber.trim(),
            bankCode,
          }),
        },
      );
      setAccountName(res.accountName);
      setResolvedName(res.accountName);
      onNotify(`Verified: ${res.accountName}`);
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setResolving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName.trim()) {
      return onNotify('Select your bank', true);
    }
    if (!/^\d{10}$/.test(accountNumber.trim())) {
      return onNotify('Account number must be 10 digits', true);
    }
    setSaving(true);
    try {
      await apiCall(`/wallet/${user.id}/bank`, {
        method: 'PUT',
        body: JSON.stringify({
          bankName: bankName.trim(),
          ...(bankCode ? { bankCode } : {}),
          accountNumber: accountNumber.trim(),
          accountName: accountName.trim(),
        }),
      });
      await onRefresh();
      onNotify('Bank account saved');
      onBack();
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="max-w-lg mx-auto space-y-5">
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
          <h1 className="font-display text-lg font-bold">Bank account</h1>
          <p className="text-xs text-[var(--c-muted)]">
            Where your Paystack bank withdrawals are sent
          </p>
        </div>
      </div>

      <div>
        <label
          htmlFor="bank-select"
          className="block text-xs text-[var(--c-muted)] mb-1.5"
        >
          Bank
        </label>
        {banks.length > 0 ? (
          <select
            id="bank-select"
            required
            value={bankCode}
            onChange={(e) => handleBankSelect(e.target.value)}
            className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
          >
            <option value="">Select Nigerian bank</option>
            {banks.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            required
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            placeholder="e.g. Guaranty Trust Bank"
            className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
          />
        )}
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Account number
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            maxLength={10}
            required
            value={accountNumber}
            onChange={(e) => {
              setAccountNumber(e.target.value.replace(/\D/g, ''));
              setResolvedName(null);
            }}
            placeholder="0124584821"
            className="flex-1 min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
          />
          {bankCode && (
            <button
              type="button"
              disabled={resolving || accountNumber.length !== 10}
              onClick={handleResolve}
              className="min-h-[48px] rounded-xl surface-card px-4 text-xs font-semibold hover:bg-[var(--c-surface-2)] shrink-0 disabled:opacity-50"
            >
              {resolving ? 'Checking...' : 'Verify name'}
            </button>
          )}
        </div>
        <p className="text-[11px] text-[var(--c-muted)] mt-1">
          {bankCode === '001'
            ? 'Test bank 001: enter 0000000000 and click Verify name'
            : '10-digit NUBAN account number'}
        </p>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Account name
        </label>
        <input
          type="text"
          required
          value={accountName}
          onChange={(e) => setAccountName(e.target.value)}
          placeholder={user.displayName}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        {resolvedName && (
          <p className="text-[11px] text-emerald-400 font-semibold mt-1">
            Verified via Paystack: {resolvedName}
          </p>
        )}
      </div>

      <div className="surface-card rounded-2xl p-4 flex items-center gap-3">
        <Check className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
        <div>
          <div className="text-xs font-bold uppercase">
            {accountName || user.displayName}
          </div>
          <div className="text-[11px] text-[var(--c-muted)]">
            Matches your profile name ({user.displayName})
          </div>
        </div>
      </div>

      <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
        The account name must match the name on your AJO ComFi profile.
      </div>

      <button
        type="submit"
        disabled={saving}
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
      >
        <Check className="w-4 h-4" />
        {saving ? 'Saving...' : 'Save bank account'}
      </button>
    </form>
  );
};

export const TransactionsPage: React.FC<{
  user: User;
  transactions: Transaction[];
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onOpenReceipt: (r: ReceiptData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ user, transactions, onBack, onRefresh, onOpenReceipt, onNotify }) => {
  const [filter, setFilter] = useState<
    'all' | 'in' | 'out' | 'contrib' | 'payout'
  >('all');
  const [expandedId, setExpandedId] = useState<string | null>(
    transactions[0]?.id || null,
  );
  const [checkingRef, setCheckingRef] = useState<string | null>(null);

  useEffect(() => {
    onRefresh().catch(() => {});
  }, []);

  useEffect(() => {
    if (!expandedId && transactions[0]?.id) {
      setExpandedId(transactions[0].id);
    }
  }, [transactions]);

  const handleCheckPaystack = async (t: Transaction) => {
    setCheckingRef(t.reference);
    try {
      if (t.type === 'DEPOSIT') {
        const res = await apiCall<{ amount: number; status: string }>(
          `/wallet/${user.id}/fund/verify`,
          {
            method: 'POST',
            body: JSON.stringify({ reference: t.reference }),
          },
        );
        await onRefresh();
        onNotify(`Payment confirmed · added ${naira(res.amount)}`);
      } else if (t.type === 'WITHDRAWAL') {
        const res = await apiCall<{ status: string; amount: number }>(
          `/wallet/${user.id}/withdraw/verify`,
          {
            method: 'POST',
            body: JSON.stringify({ reference: t.reference }),
          },
        );
        await onRefresh();
        if (res.status === 'COMPLETED') {
          onNotify(`Payout of ${naira(res.amount)} completed`);
        } else if (res.status === 'FAILED' || res.status === 'REVERSED') {
          onNotify(
            `Payout ${res.status.toLowerCase()} · ${naira(res.amount)} refunded to wallet`,
            true,
          );
        } else {
          onNotify('Payout is still processing with Paystack');
        }
      }
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setCheckingRef(null);
    }
  };

  const filtered = transactions.filter((t) => {
    if (filter === 'all') return true;
    if (filter === 'in') {
      return (
        t.type === 'DEPOSIT' ||
        t.type === 'PAYOUT' ||
        t.type === 'TRANSFER_IN' ||
        (t.type === 'USDC_CONVERSION' && t.metadata?.rail !== 'NGN_TO_USDC')
      );
    }
    if (filter === 'out') {
      return (
        t.type === 'WITHDRAWAL' ||
        t.type === 'CONTRIBUTION' ||
        t.type === 'TRANSFER_OUT' ||
        (t.type === 'USDC_CONVERSION' && t.metadata?.rail === 'NGN_TO_USDC')
      );
    }
    if (filter === 'contrib') return t.type === 'CONTRIBUTION';
    return t.type === 'PAYOUT';
  });

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-lg font-bold">Transactions</h1>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', 'All'],
            ['in', 'Money in'],
            ['out', 'Money out'],
            ['contrib', 'Contributions'],
            ['payout', 'Payouts'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold ${
              filter === id
                ? 'btn-lilac'
                : 'surface-card text-[var(--c-muted)] hover:text-[var(--c-text)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card rounded-2xl p-6 text-center text-xs text-[var(--c-muted)]">
          No matching transactions.
        </div>
      ) : (
        <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
          {filtered.map((t) => {
            const cryptoTx = isUsdcDepositTx(t) || isCryptoWithdrawTx(t);
            const sym = t.metadata?.asset || 'USDC';
            const incoming =
              t.type === 'DEPOSIT' ||
              t.type === 'PAYOUT' ||
              t.type === 'TRANSFER_IN' ||
              (t.type === 'USDC_CONVERSION' &&
                t.metadata?.rail !== 'NGN_TO_USDC');
            const isContribOrPayout =
              t.type === 'CONTRIBUTION' || t.type === 'PAYOUT';
            const expanded = expandedId === t.id;
            const pendingPaystack =
              t.status === 'PENDING' &&
              t.metadata?.rail === 'PAYSTACK' &&
              (t.type === 'DEPOSIT' || t.type === 'WITHDRAWAL');
            return (
              <div key={t.id} className="p-4 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : t.id)}
                  className="w-full text-left flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center shrink-0">
                      {isContribOrPayout && t.type === 'CONTRIBUTION' ? (
                        <Target className="w-4 h-4 text-[var(--c-lilac)]" />
                      ) : incoming ? (
                        <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 text-[var(--c-muted)]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">
                        {txTitle(t)}
                      </div>
                      <div className="text-xs text-[var(--c-muted)]">
                        {shortDate(t.createdAt)} ·{' '}
                        {t.status === 'SUCCESS' || t.status === 'COMPLETED'
                          ? 'Successful'
                          : t.status}
                      </div>
                    </div>
                  </div>
                  <div className="num text-sm font-bold shrink-0">
                    {incoming ? '+' : '-'}
                    {cryptoTx ? formatCrypto(t.amount, sym) : naira(t.amount)}
                  </div>
                </button>

                {expanded && (
                  <div className="pl-12 pt-1 space-y-1.5 text-xs text-[var(--c-muted)]">
                    <div>
                      Status:{' '}
                      <span className="text-[var(--c-text)] font-medium">
                        {t.status === 'SUCCESS' || t.status === 'COMPLETED'
                          ? 'Successful'
                          : t.status}
                      </span>
                    </div>
                    <div className="num">Reference: {t.reference}</div>
                    <div className="flex flex-wrap items-center gap-3 pt-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(receiptFromTx(t))}
                        className="text-[var(--c-lilac)] font-semibold hover:underline"
                      >
                        View receipt
                      </button>
                      {pendingPaystack && (
                        <button
                          type="button"
                          disabled={checkingRef === t.reference}
                          onClick={() => handleCheckPaystack(t)}
                          className="btn-lilac rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                        >
                          {checkingRef === t.reference
                            ? 'Checking Paystack...'
                            : t.type === 'DEPOSIT'
                              ? 'Verify Paystack payment'
                              : 'Check payout status'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
