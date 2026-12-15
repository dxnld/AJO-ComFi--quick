import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Delete,
  Fingerprint,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { apiCall, naira, shortDate } from '../api';
import { NotificationItem, PinFlow, ReceiptData, ReviewData } from '../types';

export const ReviewScreen: React.FC<{
  data: ReviewData;
  onBack: () => void;
  onProceedToPin: (flow: PinFlow) => void;
}> = ({ data, onBack, onProceedToPin }) => {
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
        <h1 className="font-display text-lg font-bold">
          {data.screenTitle || 'Review'}
        </h1>
      </div>

      <div className="wallet-hero rounded-2xl p-5 space-y-1">
        <p className="text-xs text-emerald-100/80">
          {data.summaryVerb || data.subtitle}
        </p>
        <div className="num text-3xl font-extrabold tracking-tight">
          {data.amountDisplay || naira(data.amount)}
        </div>
        <p className="text-xs text-emerald-100/85">
          {data.summaryTarget || data.title}
        </p>
      </div>

      <div className="surface-card rounded-2xl px-5 divide-y divide-[var(--c-border)]">
        {data.rows.map((r) => (
          <div
            key={r.label}
            className="py-3.5 flex items-center justify-between gap-4 text-sm"
          >
            <span className="text-[var(--c-muted)]">{r.label}</span>
            <span className="font-semibold text-right break-all">
              {r.value}
            </span>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() =>
          onProceedToPin({
            title: data.title,
            summaryVerb: data.summaryVerb || data.subtitle,
            summaryTarget: data.summaryTarget || data.title,
            amount: data.amount,
            amountDisplay: data.amountDisplay,
            label: data.pinLabel,
            back: data.back,
            exec: data.exec,
          })
        }
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
      >
        <Lock className="w-4 h-4" />
        Continue to PIN
      </button>
    </div>
  );
};

export const PinScreen: React.FC<{
  flow: PinFlow;
  onBack: () => void;
  onForgotPin: () => void;
  onReceipt: (receipt: ReceiptData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ flow, onBack, onForgotPin, onReceipt, onNotify }) => {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const submitPin = async (code: string) => {
    if (busy || code.length !== 4) return;
    setBusy(true);
    setPinError(null);
    try {
      const receipt = await flow.exec(code);
      setPin('');
      onReceipt(receipt);
    } catch (e: any) {
      setPinError(e.message || 'That transaction PIN is not right.');
      onNotify(e.message, true);
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const pushDigit = (digit: string) => {
    if (busy || pin.length >= 4) return;
    setPinError(null);
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) {
      void submitPin(next);
    }
  };

  const popDigit = () => {
    if (busy || pin.length === 0) return;
    setPinError(null);
    setPin((prev) => prev.slice(0, -1));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        popDigit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="max-w-md mx-auto space-y-6 py-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-lg font-bold">Confirm transaction PIN</h1>
      </div>

      <div className="surface-card rounded-2xl p-5 text-center space-y-1">
        <p className="text-xs text-[var(--c-muted)]">
          {flow.summaryVerb || flow.label}
        </p>
        {(typeof flow.amount === 'number' || flow.amountDisplay) && (
          <div className="num text-3xl font-extrabold tracking-tight">
            {flow.amountDisplay || naira(flow.amount ?? 0)}
          </div>
        )}
        <p className="text-xs text-[var(--c-muted)]">
          {flow.summaryTarget || flow.title}
        </p>
      </div>

      <div className="text-center space-y-4">
        <p
          className={`text-xs font-medium ${
            pinError ? 'text-red-400' : 'text-[var(--c-muted)]'
          }`}
        >
          {pinError || 'Enter your 4-digit transaction PIN'}
        </p>

        <div className="flex items-center justify-center gap-4 py-1">
          {Array.from({ length: 4 }).map((_, idx) => {
            const filled = idx < pin.length;
            return (
              <span
                key={idx}
                className={`w-3.5 h-3.5 rounded-full transition-colors border ${
                  pinError
                    ? 'bg-red-400 border-red-400'
                    : filled
                      ? 'bg-[var(--c-lilac)] border-[var(--c-lilac)]'
                      : 'border-[var(--c-muted)]/50 bg-transparent'
                }`}
              />
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 max-w-xs mx-auto pt-2">
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            disabled={busy}
            onClick={() => pushDigit(k)}
            className="h-14 rounded-2xl surface-card text-xl font-bold num hover:bg-[var(--c-surface-2)] active:scale-95 transition-transform disabled:opacity-50"
          >
            {k}
          </button>
        ))}

        <div className="h-14 flex items-center justify-center text-[var(--c-lilac)]">
          <Fingerprint className="w-5 h-5 opacity-70" />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => pushDigit('0')}
          className="h-14 rounded-2xl surface-card text-xl font-bold num hover:bg-[var(--c-surface-2)] active:scale-95 transition-transform disabled:opacity-50"
        >
          0
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={popDigit}
          aria-label="Delete digit"
          className="h-14 rounded-2xl flex items-center justify-center text-[var(--c-lilac)] hover:bg-[var(--c-surface)] active:scale-95 transition-transform"
        >
          <Delete className="w-5 h-5" />
        </button>
      </div>

      <div className="text-center">
        <button
          type="button"
          onClick={onForgotPin}
          className="text-xs font-semibold text-[var(--c-lilac)] hover:underline"
        >
          Forgot transaction PIN?
        </button>
      </div>
    </div>
  );
};

export const ReceiptScreen: React.FC<{
  receipt: ReceiptData;
  onDone: () => void;
  onReport?: () => void;
}> = ({ receipt, onDone, onReport }) => {
  return (
    <div className="max-w-md mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onDone}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-lg font-bold">Receipt</h1>
      </div>

      <div className="text-center space-y-2 py-2">
        <div className="w-12 h-12 rounded-full surface-card mx-auto flex items-center justify-center text-[var(--c-lilac)]">
          <Check className="w-6 h-6" />
        </div>
        <div className="num text-3xl font-extrabold tracking-tight">
          {receipt.amountDisplay || naira(receipt.amount)}
        </div>
        <p className="text-xs font-medium text-[var(--c-muted)]">
          {receipt.status === 'SUCCESS' || receipt.status === 'COMPLETED'
            ? 'Successful'
            : receipt.status}
        </p>
      </div>

      <div className="surface-card rounded-2xl px-5 divide-y divide-[var(--c-border)] text-sm">
        <div className="py-3.5 flex justify-between gap-3">
          <span className="text-[var(--c-muted)]">Type</span>
          <span className="font-medium text-right">{receipt.title}</span>
        </div>
        {receipt.details.map((d) => (
          <div key={d.label} className="py-3.5 flex justify-between gap-3">
            <span className="text-[var(--c-muted)]">{d.label}</span>
            <span className="font-medium text-right break-all">{d.value}</span>
          </div>
        ))}
        <div className="py-3.5 flex justify-between gap-3">
          <span className="text-[var(--c-muted)]">Date</span>
          <span className="font-medium text-right">
            {receipt.date || shortDate(new Date())}
          </span>
        </div>
        <div className="py-3.5 flex justify-between gap-3">
          <span className="text-[var(--c-muted)]">Fee</span>
          <span className="num font-medium text-right">{receipt.fee || '₦0'}</span>
        </div>
        <div className="py-3.5 flex justify-between gap-3">
          <span className="text-[var(--c-muted)]">Reference</span>
          <span className="num font-medium text-right break-all">
            {receipt.reference}
          </span>
        </div>
      </div>

      <div className="space-y-2.5 pt-2">
        {onReport && (
          <button
            type="button"
            onClick={onReport}
            className="w-full min-h-[46px] rounded-xl surface-card text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[var(--c-surface-2)]"
          >
            <AlertCircle className="w-4 h-4 text-[var(--c-muted)]" />
            Report a problem
          </button>
        )}
        <button
          type="button"
          onClick={onDone}
          className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
        >
          <ShieldCheck className="w-4 h-4" />
          Done
        </button>
      </div>
    </div>
  );
};

export const NotificationsScreen: React.FC<{
  items: NotificationItem[];
  onBack: () => void;
  onRefresh: () => Promise<void>;
}> = ({ items, onBack, onRefresh }) => {
  const [filter, setFilter] = useState<'all' | 'tx' | 'cycles' | 'app'>('all');

  const markAllRead = async () => {
    await apiCall('/notifications/read', { method: 'POST' });
    await onRefresh();
  };

  const filtered = items.filter((n) => {
    if (filter === 'all') return true;
    const text = `${n.title} ${n.body}`.toLowerCase();
    if (filter === 'tx') {
      return (
        text.includes('transfer') ||
        text.includes('deposit') ||
        text.includes('payout') ||
        text.includes('withdraw') ||
        text.includes('loan')
      );
    }
    if (filter === 'cycles') {
      return (
        text.includes('draw') ||
        text.includes('cycle') ||
        text.includes('ajo') ||
        text.includes('payment')
      );
    }
    return (
      !text.includes('transfer') &&
      !text.includes('draw') &&
      !text.includes('cycle')
    );
  });

  const unreadCount = items.filter((n) => !n.read).length;

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="font-display text-lg font-bold">Alerts</h1>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="text-xs font-semibold text-[var(--c-lilac)] hover:underline"
        >
          Mark all read
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', 'All'],
            ['tx', 'Transactions'],
            ['cycles', 'Cycles'],
            ['app', 'App'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`min-h-[36px] rounded-full px-4 text-xs font-semibold transition-colors ${
              filter === id
                ? 'btn-lilac'
                : 'surface-card text-[var(--c-muted)] hover:text-[var(--c-text)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <p className="text-xs text-[var(--c-muted)] num">
        {unreadCount} unread
      </p>

      {filtered.length === 0 ? (
        <div className="surface-card rounded-2xl p-6 text-center text-xs text-[var(--c-muted)]">
          Nothing here yet.
        </div>
      ) : (
        <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
          {filtered.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start gap-3 ${n.read ? 'opacity-70' : ''}`}
            >
              <span
                className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                  n.read ? 'bg-[var(--c-muted)]/35' : 'bg-[var(--c-lilac)]'
                }`}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-sm font-bold">{n.title}</div>
                <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                  {n.body}
                </p>
                <div className="text-[11px] text-[var(--c-muted)] pt-0.5">
                  {shortDate(n.createdAt)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
