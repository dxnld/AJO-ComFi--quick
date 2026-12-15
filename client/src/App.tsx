import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Bot,
  Check,
  CircleDollarSign,
  Home,
  Moon,
  Plus,
  Send,
  ShieldCheck,
  Sun,
  Target,
  Wallet as WalletIcon,
} from 'lucide-react';
import {
  apiCall,
  getAuthToken,
  logoutSession,
  naira,
  restoreRememberedSession,
  setAuthToken,
  shortDate,
} from './api';
import {
  BankAccount,
  CeloStatus,
  CommunitySummary,
  IncomingCallAlert,
  KycInfo,
  NotificationItem,
  PendingCallLaunch,
  PinFlow,
  ReceiptData,
  ReviewData,
  ScoreEventItem,
  TabName,
  Transaction,
  User,
  WalletBalance,
} from './types';
import { IncomingCallBanner } from './components/IncomingCallBanner';
import {
  initCallAudioUnlock,
  startIncomingRingtone,
  stopCallTones,
} from './utils/callRingtone';
import { AuthView } from './components/AuthView';
import { LegalModal } from './components/LegalModal';
import {
  BankAccountPage,
  FundPage,
  TransactionsPage,
  TransferPage,
  WalletSection,
  WithdrawPage,
} from './components/WalletSection';
import {
  CeloPage,
  UsdcConvertPage,
  UsdcReceivePage,
  formatCrypto,
} from './components/CeloPage';
import {
  CircleDetailView,
  CirclesListView,
  CreateCircleView,
} from './components/CirclesSection';
import {
  LendingSection,
  OfferLendPage,
  RequestLoanPage,
} from './components/LendingSection';
import {
  AjoScoreView,
  ChangePinView,
  ChangeTransactionPinView,
  ProfileView,
  SettingsView,
  UpgradeTierView,
  VerificationView,
} from './components/ProfileAndSettings';
import {
  NotificationsScreen,
  PinScreen,
  ReceiptScreen,
  ReviewScreen,
} from './components/FlowScreens';
import { SetTransactionPinScreen } from './components/SetTransactionPinScreen';
import { AjoLogo, SegmentedRing } from './components/AjoLogo';
import { OfflineIndicator, PWAInstallButton } from './components/PWABanners';
import { AgentsSection } from './components/AgentsSection';

function greetingForHour(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function txLabel(t: Transaction): string {
  const m = t.metadata || {};
  if (t.type === 'PAYOUT') {
    return m.communityName ? `Payout from ${m.communityName}` : 'Circle payout';
  }
  if (t.type === 'CONTRIBUTION') {
    return m.communityName ? `Paid into ${m.communityName}` : 'Paid into circle';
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
    if (
      m.rail === 'CELO_USDC' ||
      m.rail === 'EVM_USDC' ||
      m.rail === 'CELO_USDT' ||
      m.rail === 'CELO_CUSD'
    ) {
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
  return (t.type || 'TRANSACTION').replace(/_/g, ' ');
}

export const App: React.FC = () => {
  const [dark, setDark] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<TabName>('home');
  const [history, setHistory] = useState<TabName[]>([]);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(
    null,
  );
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);

  const [wallet, setWallet] = useState<WalletBalance>({
    available: 0,
    pending: 0,
    escrow: 0,
    balance: 0,
    usdcBalance: 0,
    currency: 'NGN',
  });
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [myCircles, setMyCircles] = useState<CommunitySummary[]>([]);
  const [publicCircles, setPublicCircles] = useState<CommunitySummary[]>([]);
  const [circleQ, setCircleQ] = useState('');
  const [activeCircleId, setActiveCircleId] = useState<string | null>(null);
  const [bank, setBank] = useState<BankAccount | null>(null);
  const [kyc, setKyc] = useState<KycInfo | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [scoreEvents, setScoreEvents] = useState<ScoreEventItem[]>([]);
  const [celoStatus, setCeloStatus] = useState<CeloStatus | null>(null);

  const [reviewFor, setReviewFor] = useState<ReviewData | null>(null);
  const [pinFor, setPinFor] = useState<PinFlow | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [showSetTxPin, setShowSetTxPin] = useState(false);
  const [pendingReviewAfterTxPin, setPendingReviewAfterTxPin] =
    useState<ReviewData | null>(null);
  const [pendingPaystackRef, setPendingPaystackRef] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('paystack_ref') || params.get('reference');
  });

  const [incomingCall, setIncomingCall] = useState<IncomingCallAlert | null>(null);
  const [pendingCallLaunch, setPendingCallLaunch] =
    useState<PendingCallLaunch | null>(null);
  const [activeCallCommunityId, setActiveCallCommunityId] = useState<string | null>(
    null,
  );
  const userWsRef = useRef<WebSocket | null>(null);
  const activeCallCommunityIdRef = useRef<string | null>(null);
  const ringTimeoutRef = useRef<number | undefined>(undefined);
  const dismissedRingsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    initCallAudioUnlock();
  }, []);

  useEffect(() => {
    activeCallCommunityIdRef.current = activeCallCommunityId;
  }, [activeCallCommunityId]);

  const triggerIncomingRing = useCallback((call: IncomingCallAlert) => {
    if (!call?.communityId) return;
    if (activeCallCommunityIdRef.current === call.communityId) return;
    const key = `${call.communityId}:${call.startedAt || ''}`;
    if (dismissedRingsRef.current.has(key)) return;

    setIncomingCall((curr) => {
      if (
        curr &&
        curr.communityId === call.communityId &&
        curr.startedAt === call.startedAt
      ) {
        return curr;
      }
      startIncomingRingtone();
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = window.setTimeout(() => {
        stopCallTones();
        setIncomingCall((latest) =>
          latest?.communityId === call.communityId ? null : latest,
        );
      }, 45_000);
      return call;
    });
  }, []);

  useEffect(() => {
    if (!user?.id) {
      stopCallTones();
      window.clearTimeout(ringTimeoutRef.current);
      dismissedRingsRef.current.clear();
      setIncomingCall(null);
      setPendingCallLaunch(null);
      setActiveCallCommunityId(null);
      return;
    }

    const token = getAuthToken();
    if (!token) return;

    let cancelled = false;
    let heartbeat: number | undefined;
    let reconnectTimer: number | undefined;
    let pollTimer: number | undefined;

    const checkRingingFallback = async () => {
      if (cancelled) return;
      try {
        const res = await apiCall<{ calls: IncomingCallAlert[] }>(
          '/communities/calls/ringing',
        );
        if (cancelled) return;
        const next = res?.calls?.[0];
        if (next) {
          triggerIncomingRing(next);
        }
      } catch {
        // Ignore transient network errors during background poll
      }
    };

    const connectUserInbox = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/video`);
      userWsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: 'auth-user', token }));
        window.clearInterval(heartbeat);
        heartbeat = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        let msg: any;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (msg.type === 'incoming-call' && msg.call?.communityId) {
          const call = msg.call as IncomingCallAlert;
          const key = `${call.communityId}:${call.startedAt || ''}`;
          // Allow explicit re-ring from caller unless user declined on server (gateway filters declined users)
          dismissedRingsRef.current.delete(key);
          triggerIncomingRing(call);
        } else if (
          (msg.type === 'call-ended' || msg.type === 'call-dismissed') &&
          typeof msg.communityId === 'string'
        ) {
          setIncomingCall((curr) => {
            if (curr?.communityId === msg.communityId) {
              stopCallTones();
              window.clearTimeout(ringTimeoutRef.current);
              return null;
            }
            return curr;
          });
        }
      };

      ws.onclose = () => {
        window.clearInterval(heartbeat);
        if (userWsRef.current === ws) {
          userWsRef.current = null;
        }
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connectUserInbox, 3_000);
        }
      };
    };

    connectUserInbox();
    void checkRingingFallback();
    pollTimer = window.setInterval(() => {
      void checkRingingFallback();
    }, 8_000);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeat);
      window.clearTimeout(reconnectTimer);
      window.clearInterval(pollTimer);
      window.clearTimeout(ringTimeoutRef.current);
      stopCallTones();
      if (userWsRef.current) {
        userWsRef.current.close();
        userWsRef.current = null;
      }
    };
  }, [user?.id, triggerIncomingRing]);

  const handleAcceptIncomingCall = (mode: 'video' | 'audio') => {
    if (!incomingCall) return;
    const call = incomingCall;
    dismissedRingsRef.current.add(`${call.communityId}:${call.startedAt || ''}`);
    stopCallTones();
    window.clearTimeout(ringTimeoutRef.current);
    setIncomingCall(null);
    setActiveCircleId(call.communityId);
    setPendingCallLaunch({
      communityId: call.communityId,
      mode,
      key: Date.now(),
    });
    navigate('circle');
  };

  const handleDeclineIncomingCall = () => {
    if (!incomingCall) return;
    const targetCommunityId = incomingCall.communityId;
    dismissedRingsRef.current.add(
      `${targetCommunityId}:${incomingCall.startedAt || ''}`,
    );
    stopCallTones();
    window.clearTimeout(ringTimeoutRef.current);
    setIncomingCall(null);
    const ws = userWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'decline-call',
          communityId: targetCommunityId,
        }),
      );
    }
  };

  const handleConsumeCallLaunch = useCallback(() => {
    setPendingCallLaunch(null);
  }, []);

  useEffect(() => {
    if (!pendingPaystackRef || !user) return;
    const ref = pendingPaystackRef;
    setPendingPaystackRef(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('paystack_ref');
    url.searchParams.delete('reference');
    url.searchParams.delete('trxref');
    window.history.replaceState({}, '', url.pathname + url.search);
    apiCall<{ amount: number }>(`/wallet/${user.id}/fund/verify`, {
      method: 'POST',
      body: JSON.stringify({ reference: ref }),
    })
      .then(async (res) => {
        await refreshData(user);
        notify(`Added ${naira(res.amount)} to wallet via Paystack`);
      })
      .catch((err: any) => {
        notify(err.message, true);
      });
  }, [pendingPaystackRef, user?.id]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    document.body.dataset.tab = tab;
  }, [tab]);

  const notify = (text: string, bad = false) => {
    setToast({ text, bad });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4200);
  };

  const navigate = (next: TabName) => {
    if (next === tab) return;
    setHistory((prev) => [...prev.slice(-15), tab]);
    setTab(next);
  };

  const goBack = () => {
    setHistory((prev) => {
      if (prev.length === 0) {
        setTab('home');
        return [];
      }
      const copy = [...prev];
      const last = copy.pop()!;
      setTab(last);
      return copy;
    });
  };

  const refreshData = async (currentUser?: User): Promise<User | null> => {
    const active = currentUser || user;
    if (!active) return null;

    const [
      meRes,
      balRes,
      txRes,
      mineRes,
      pubRes,
      bankRes,
      kycRes,
      notifRes,
      scoreRes,
      celoRes,
    ] = await Promise.all([
      apiCall<User>('/auth/me').catch(() => active),
      apiCall<WalletBalance>(`/wallet/${active.id}`),
      apiCall<Transaction[]>(`/wallet/${active.id}/transactions`),
      apiCall<CommunitySummary[]>('/communities/mine'),
      apiCall<CommunitySummary[]>('/communities'),
      apiCall<BankAccount | null>(`/wallet/${active.id}/bank`).catch(
        () => null,
      ),
      apiCall<KycInfo>('/kyc/me').catch(() => null),
      apiCall<{ unread: number; items: NotificationItem[] }>(
        '/notifications',
      ).catch(() => ({ unread: 0, items: [] })),
      apiCall<{ ajoScore: number; events: ScoreEventItem[] }>(
        '/ajo-score/me',
      ).catch(() => ({ ajoScore: active.ajoScore, events: [] })),
      apiCall<CeloStatus>('/celo/status').catch(() => null),
    ]);

    const resolved =
      meRes && typeof meRes === 'object' && 'id' in meRes && meRes.id
        ? meRes
        : active;
    setUser(resolved);
    setWallet(balRes);
    setTransactions(txRes);
    setMyCircles(mineRes);
    setPublicCircles(pubRes);
    setBank(bankRes);
    setKyc(kycRes);
    setNotifications(notifRes.items);
    setUnreadCount(notifRes.unread);
    setScoreEvents(scoreRes.events);
    setCeloStatus(celoRes);
    return resolved;
  };

  const handleAuthSuccess = async (loggedIn: User) => {
    setTab('home');
    setHistory([]);
    setPendingReviewAfterTxPin(null);
    const resolved =
      (await refreshData(loggedIn).catch(() => loggedIn)) || loggedIn;
    setUser((prev) => prev || resolved);
    if (!resolved.hasTransactionPin) {
      setShowSetTxPin(true);
    } else {
      setShowSetTxPin(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await restoreRememberedSession();
        if (!active || !saved) return;
        setAuthToken(saved.accessToken);
        await handleAuthSuccess(saved.user);
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = () => {
    void logoutSession();
    setAuthToken(null);
    setUser(null);
    setShowSetTxPin(false);
    setPendingReviewAfterTxPin(null);
    setReviewFor(null);
    setPinFor(null);
    setReceipt(null);
    setTab('home');
    setHistory([]);
  };

  const reviewThenPin = (data: ReviewData) => {
    if (!user?.hasTransactionPin) {
      setPendingReviewAfterTxPin(data);
      setShowSetTxPin(true);
      notify(
        'Set your 4-digit transaction PIN before any transaction can pass.',
        true,
      );
      return;
    }
    setReviewFor(data);
    navigate('review');
  };

  const openCircle = (id: string) => {
    setActiveCircleId(id);
    navigate('circle');
  };

  const openReceipt = (r: ReceiptData) => {
    setReceipt(r);
    navigate('receipt');
  };

  const handleJoinCircle = async (id: string) => {
    if (!user) return;
    try {
      await apiCall(`/communities/${id}/join/${user.id}`, {
        method: 'POST',
      });
      notify('Joined Ajo circle');
      await refreshData();
      openCircle(id);
    } catch (e: any) {
      notify(e.message, true);
    }
  };

  const handleQuickPayCircle = (c: CommunitySummary) => {
    if (!user) return;
    const amount = Number(c.contributionAmount);
    reviewThenPin({
      screenTitle: 'Review payment',
      summaryVerb: 'Paying into circle',
      summaryTarget: c.name,
      title: `Pay ${naira(amount)} to ${c.name}`,
      subtitle: `Cycle ${c.currentCycle} of ${c.memberLimit}`,
      amount,
      rows: [
        { label: 'Circle', value: c.name },
        { label: 'Cycle', value: String(c.currentCycle) },
        { label: 'Fee', value: '₦0' },
      ],
      back: 'home',
      pinLabel: `to ${c.name}`,
      exec: async (pin) => {
        const res = await apiCall(
          `/communities/${c.id}/contribute/${user.id}`,
          {
            method: 'POST',
            body: JSON.stringify({ pin }),
          },
        );
        await refreshData();
        return {
          title: res.cycleComplete
            ? 'Contribution & payout complete'
            : 'Contribution paid',
          amount,
          reference: res.contribution?.id || 'CONTRIB',
          status: 'COMPLETED',
          fee: '₦0',
          details: [
            { label: 'Circle', value: c.name },
            { label: 'Cycle', value: String(res.contribution?.cycle || '') },
          ],
          back: 'home',
        };
      },
    });
  };

  const rawName = (user?.displayName || user?.username || 'Member').trim();
  const firstName = rawName.split(/\s+/)[0] || user?.username || 'Member';
  const initials = (firstName.charAt(0) || 'M').toUpperCase();

  return (
    <>
      {toast && (
        <div
          role="status"
          className={`fixed top-20 right-4 z-50 max-w-sm rounded-2xl px-4 py-3 text-xs sm:text-sm font-semibold shadow-lg border ${
            toast.bad
              ? 'bg-red-600 text-white border-red-500'
              : 'bg-emerald-700 text-white border-emerald-600'
          }`}
        >
          {toast.text}
        </div>
      )}

      <LegalModal kind={legal} onClose={() => setLegal(null)} />
      <OfflineIndicator />

      {user && incomingCall && (
        <IncomingCallBanner
          call={incomingCall}
          onAccept={handleAcceptIncomingCall}
          onDecline={handleDeclineIncomingCall}
        />
      )}

      {user && showSetTxPin && !user.hasTransactionPin && (
        <SetTransactionPinScreen
          isModal
          onSuccess={(updatedUser) => {
            setUser(updatedUser);
            setShowSetTxPin(false);
            if (pendingReviewAfterTxPin) {
              const next = pendingReviewAfterTxPin;
              setPendingReviewAfterTxPin(null);
              setReviewFor(next);
              navigate('review');
            }
          }}
          onDismiss={() => setShowSetTxPin(false)}
          onLogout={handleLogout}
          onNotify={notify}
        />
      )}

      {booting ? (
        <div className="min-h-screen flex flex-col items-center justify-center gap-3.5 px-4">
          <AjoLogo size={64} />
          <div className="font-display text-base font-bold">AJO ComFi</div>
          <p className="text-xs text-[var(--c-muted)]">Checking saved session...</p>
        </div>
      ) : !user ? (
        <AuthView
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
          onSuccess={handleAuthSuccess}
          onNotify={notify}
          onOpenLegal={setLegal}
        />
      ) : (
        <div className="min-h-screen flex flex-col pb-24 lg:pb-8">
          <header className="sticky top-0 z-30 border-b border-[var(--c-border)] bg-[var(--c-bg)]/95 backdrop-blur-md">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => navigate('profile')}
                className="flex items-center gap-3 text-left min-w-0 hover:opacity-85"
                aria-label="Open profile"
              >
                <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-display text-sm font-bold shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[var(--c-muted)] leading-tight">
                    {greetingForHour()}
                  </div>
                  <div className="font-display text-sm font-bold truncate leading-tight mt-0.5">
                    {firstName}
                  </div>
                </div>
              </button>

              <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
                {(
                  [
                    ['home', 'Home'],
                    ['circles', 'Circles'],
                    ['wallet', 'Wallet'],
                    ['lending', 'Lending'],
                    ['agents', 'Agents'],
                  ] as const
                ).map(([id, label]) => {
                  const active =
                    tab === id ||
                    (id === 'circles' &&
                      (tab === 'circle' || tab === 'create')) ||
                    (id === 'wallet' &&
                      (tab === 'fund' ||
                        tab === 'transfer' ||
                        tab === 'withdraw' ||
                        tab === 'bank' ||
                        tab === 'transactions' ||
                        tab === 'celo' ||
                        tab === 'receive-usdc' ||
                        tab === 'convert-usdc')) ||
                    (id === 'lending' &&
                      (tab === 'request-loan' || tab === 'offer-lend'));
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => navigate(id)}
                      className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                        active
                          ? 'border-[var(--c-nav-bar)] text-[var(--c-text)] font-semibold'
                          : 'border-transparent text-[var(--c-muted)] hover:text-[var(--c-text)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </nav>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => navigate('score')}
                  className="min-h-[38px] rounded-full surface-card px-3.5 text-xs font-bold flex items-center gap-1.5 hover:bg-[var(--c-surface-2)]"
                  aria-label="Open Ajo Score"
                >
                  <ShieldCheck className="w-4 h-4 text-[var(--c-lilac)]" />
                  <span className="num">{user.ajoScore}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('notifications')}
                  className="relative w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
                  aria-label="Alerts"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--c-accent)] text-white text-[10px] font-bold flex items-center justify-center num">
                      {unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDark((d) => !d)}
                  className="hidden sm:flex w-10 h-10 rounded-full surface-card items-center justify-center hover:bg-[var(--c-surface-2)]"
                  aria-label="Toggle theme"
                >
                  {dark ? (
                    <Sun className="w-4 h-4" />
                  ) : (
                    <Moon className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </header>

          <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5">
            {tab === 'home' && (
              <div className="max-w-2xl mx-auto space-y-5">
                <div className="wallet-hero rounded-3xl p-5 sm:p-6 space-y-4">
                  <div>
                    <p className="text-xs text-emerald-100/80">
                      Available balance
                    </p>
                    <div className="num text-4xl font-extrabold mt-1 tracking-tight">
                      {naira(wallet.available)}
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-emerald-100/80">
                        Pending{' '}
                        <span className="num font-semibold text-white">
                          {naira(wallet.pending)}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate('verification')}
                        className="px-2.5 py-1 rounded-full bg-black/25 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1 hover:bg-black/35"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                        Tier {kyc?.tier ?? 1} verified
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => navigate('fund')}
                      className="btn-lilac min-h-[46px] rounded-xl px-4 text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      Fund
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('transfer')}
                      className="min-h-[46px] rounded-xl bg-black/25 border border-white/15 text-white px-4 text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-black/35 whitespace-nowrap"
                    >
                      <Send className="w-4 h-4" />
                      Send
                    </button>
                  </div>
                </div>

                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold">
                      Needs you today
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('circles')}
                      className="text-xs font-semibold text-[var(--c-lilac)] hover:underline"
                    >
                      All circles
                    </button>
                  </div>

                  {myCircles.filter((c) => c.status !== 'CANCELLED' && c.status !== 'ARCHIVED').length === 0 ? (
                    <div className="surface-card rounded-2xl p-5 space-y-3">
                      <div>
                        <div className="text-sm font-bold">
                          Join or create a circle
                        </div>
                        <p className="text-xs text-[var(--c-muted)] mt-0.5">
                          Start from the Circles tab to save together.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('circles')}
                        className="btn-primary min-h-[42px] rounded-xl px-4 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                      >
                        <Target className="w-4 h-4" />
                        Go to Circles
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {myCircles
                        .filter((c) => c.status !== 'CANCELLED' && c.status !== 'ARCHIVED')
                        .slice(0, 4)
                        .map((c) => {
                        const paidCount = c.contributedCount ?? 0;
                        const total = c.memberCount || c.memberLimit;
                        const needsPay =
                          c.status === 'ACTIVE' &&
                          Boolean(c.drawnAt) &&
                          !c.iContributed;
                        const unpaidOthers = Math.max(0, total - paidCount - 1);
                        return (
                          <div
                            key={c.id}
                            className="surface-card rounded-2xl p-4 space-y-3.5"
                          >
                            <button
                              type="button"
                              onClick={() => openCircle(c.id)}
                              className="w-full text-left flex items-center gap-3.5"
                            >
                              <SegmentedRing
                                total={total}
                                paidCount={paidCount}
                                minePaid={Boolean(c.iContributed)}
                                size={58}
                                strokeWidth={5}
                                centerLabel={
                                  <span className="num text-xs font-bold">
                                    {paidCount}/{total}
                                  </span>
                                }
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-bold truncate">
                                  {c.name}
                                </div>
                                {needsPay ? (
                                  <>
                                    <div className="text-xs font-semibold mt-0.5 num">
                                      {naira(c.contributionAmount)} due
                                    </div>
                                    <div className="text-xs text-[var(--c-muted)] mt-0.5">
                                      {unpaidOthers > 0
                                        ? `You and ${unpaidOthers} other${unpaidOthers > 1 ? 's' : ''} have not paid`
                                        : 'Waiting for your payment'}
                                    </div>
                                  </>
                                ) : c.iContributed ? (
                                  <>
                                    <div className="text-xs font-semibold text-emerald-400 mt-0.5 inline-flex items-center gap-1">
                                      <Check className="w-3.5 h-3.5" />
                                      You have paid this cycle
                                    </div>
                                    {c.collectionDate && (
                                      <div className="text-xs text-[var(--c-muted)] mt-0.5">
                                        You collect on{' '}
                                        {shortDate(c.collectionDate)}
                                        {typeof c.daysLeft === 'number'
                                          ? `, in ${c.daysLeft} days`
                                          : ''}
                                      </div>
                                    )}
                                  </>
                                ) : (
                                  <div className="text-xs text-[var(--c-muted)] mt-0.5">
                                    {c.status === 'FILLING'
                                      ? `${total}/${c.memberLimit} joined · waiting to fill`
                                      : c.status === 'COMPLETED'
                                        ? 'All cycles finished · open chat to join again or exit'
                                        : 'Waiting for payout draw'}
                                  </div>
                                )}
                              </div>
                            </button>

                            {needsPay && (
                              <button
                                type="button"
                                onClick={() => handleQuickPayCircle(c)}
                                className="btn-primary w-full min-h-[44px] rounded-xl text-sm font-semibold"
                              >
                                Pay {naira(c.contributionAmount)}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="space-y-2.5">
                  <h2 className="font-display text-base font-bold">
                    Recent activity
                  </h2>
                  {transactions.length === 0 ? (
                    <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)]">
                      No recent activity yet. Add money to your wallet or join an
                      Ajo circle to get started.
                    </div>
                  ) : (
                    <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
                      {transactions.slice(0, 4).map((t) => {
                        const isCryptoTx =
                          (t.type === 'DEPOSIT' &&
                            (t.metadata?.rail === 'CELO_USDC' ||
                              t.metadata?.rail === 'EVM_USDC' ||
                              t.metadata?.rail === 'CELO_USDT' ||
                              t.metadata?.rail === 'CELO_CUSD')) ||
                          (t.type === 'WITHDRAWAL' &&
                            t.metadata?.rail === 'CRYPTO_WITHDRAW');
                        const cryptoSym = t.metadata?.asset || 'USDC';
                        const incoming =
                          t.type === 'DEPOSIT' ||
                          t.type === 'PAYOUT' ||
                          t.type === 'TRANSFER_IN' ||
                          (t.type === 'USDC_CONVERSION' &&
                            t.metadata?.rail !== 'NGN_TO_USDC');
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() =>
                              openReceipt({
                                title: txLabel(t),
                                amount: isCryptoTx ? 0 : Number(t.amount),
                                amountDisplay: isCryptoTx
                                  ? formatCrypto(t.amount, cryptoSym)
                                  : undefined,
                                reference: t.reference,
                                status: t.status,
                                date: shortDate(t.createdAt),
                                fee: '₦0',
                                details: [],
                                back: 'home',
                              })
                            }
                            className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-[var(--c-surface-2)] first:rounded-t-2xl last:rounded-b-2xl"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center shrink-0">
                                {incoming ? (
                                  <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                                ) : (
                                  <ArrowUpRight className="w-4 h-4 text-[var(--c-muted)]" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold truncate">
                                  {txLabel(t)}
                                </div>
                                <div className="text-xs text-[var(--c-muted)]">
                                  {shortDate(t.createdAt)}
                                </div>
                              </div>
                            </div>
                            <span className="num text-sm font-bold shrink-0">
                              {incoming ? '+' : '-'}
                              {isCryptoTx
                                ? formatCrypto(t.amount, cryptoSym)
                                : naira(t.amount)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                <PWAInstallButton variant="card" />
              </div>
            )}

            {tab === 'circles' && (
              <CirclesListView
                myCircles={myCircles}
                publicCircles={publicCircles}
                circleQ={circleQ}
                onSearchChange={setCircleQ}
                onOpenCircle={openCircle}
                onJoinCircle={handleJoinCircle}
                onOpenCreate={() => navigate('create')}
              />
            )}

            {tab === 'create' && (
              <CreateCircleView
                user={user}
                onBack={goBack}
                onCreated={async (id) => {
                  await refreshData();
                  setActiveCircleId(id);
                  setTab('circle');
                }}
                onNotify={notify}
              />
            )}

            {tab === 'circle' && activeCircleId && (
              <CircleDetailView
                communityId={activeCircleId}
                user={user}
                pendingCallLaunch={pendingCallLaunch}
                onConsumeCallLaunch={handleConsumeCallLaunch}
                onCallActiveChange={setActiveCallCommunityId}
                onBack={goBack}
                onRefreshGlobal={() => refreshData()}
                onReviewThenPin={reviewThenPin}
                onNotify={notify}
              />
            )}

            {tab === 'wallet' && (
              <WalletSection
                wallet={wallet}
                transactions={transactions}
                myCircles={myCircles}
                celoStatus={celoStatus}
                onNavigate={navigate}
                onOpenReceipt={openReceipt}
              />
            )}

            {tab === 'fund' && (
              <FundPage
                user={user}
                wallet={wallet}
                celoStatus={celoStatus}
                onBack={goBack}
                onNavigate={navigate}
                onRefresh={() => refreshData()}
                onNotify={notify}
              />
            )}

            {tab === 'transfer' && (
              <TransferPage
                user={user}
                wallet={wallet}
                transactions={transactions}
                onBack={goBack}
                onRefresh={() => refreshData()}
                onReviewThenPin={reviewThenPin}
                onNotify={notify}
              />
            )}

            {tab === 'withdraw' && (
              <WithdrawPage
                user={user}
                wallet={wallet}
                bank={bank}
                celoStatus={celoStatus}
                onBack={goBack}
                onNavigate={navigate}
                onRefresh={() => refreshData()}
                onReviewThenPin={reviewThenPin}
                onNotify={notify}
              />
            )}

            {tab === 'bank' && (
              <BankAccountPage
                user={user}
                bank={bank}
                onBack={goBack}
                onRefresh={() => refreshData()}
                onNotify={notify}
              />
            )}

            {tab === 'transactions' && (
              <TransactionsPage
                user={user}
                transactions={transactions}
                onBack={goBack}
                onRefresh={() => refreshData()}
                onOpenReceipt={openReceipt}
                onNotify={notify}
              />
            )}

            {tab === 'celo' && (
              <CeloPage
                celoStatus={celoStatus}
                onBack={goBack}
                onRefresh={() => refreshData()}
                onReviewThenPin={reviewThenPin}
                onNotify={notify}
              />
            )}

            {tab === 'receive-usdc' && (
              <UsdcReceivePage
                celoStatus={celoStatus}
                wallet={wallet}
                onBack={goBack}
                onNavigate={navigate}
                onRefresh={() => refreshData()}
                onNotify={notify}
              />
            )}

            {tab === 'convert-usdc' && (
              <UsdcConvertPage
                wallet={wallet}
                onBack={goBack}
                onNavigate={navigate}
                onRefresh={() => refreshData()}
                onReviewThenPin={reviewThenPin}
                onNotify={notify}
              />
            )}

            {tab === 'lending' && (
              <LendingSection
                user={user}
                onNavigate={navigate}
                onRefresh={() => refreshData()}
                onReviewThenPin={reviewThenPin}
                onNotify={notify}
              />
            )}

            {tab === 'request-loan' && (
              <RequestLoanPage
                onBack={goBack}
                onRefresh={() => refreshData()}
                onReviewThenPin={reviewThenPin}
              />
            )}

            {tab === 'offer-lend' && (
              <OfferLendPage
                wallet={wallet}
                onBack={goBack}
                onRefresh={() => refreshData()}
                onReviewThenPin={reviewThenPin}
              />
            )}

            {tab === 'score' && (
              <AjoScoreView
                user={user}
                scoreEvents={scoreEvents}
                onBack={goBack}
              />
            )}

            {tab === 'profile' && (
              <ProfileView
                user={user}
                kyc={kyc}
                bank={bank}
                onBack={goBack}
                onNavigate={navigate}
                onRefresh={() => refreshData()}
                onLogout={handleLogout}
                onNotify={notify}
              />
            )}

            {tab === 'verification' && (
              <VerificationView
                kyc={kyc}
                onBack={goBack}
                onUpgrade={() => navigate('upgrade')}
              />
            )}

            {tab === 'upgrade' && (
              <UpgradeTierView
                kyc={kyc}
                onBack={goBack}
                onRefresh={() => refreshData()}
                onNotify={notify}
              />
            )}

            {tab === 'change-pin' && (
              <ChangePinView onBack={goBack} onNotify={notify} />
            )}

            {tab === 'set-tx-pin' && (
              <SetTransactionPinScreen
                onSuccess={(updatedUser) => {
                  setUser(updatedUser);
                  setShowSetTxPin(false);
                  goBack();
                }}
                onDismiss={goBack}
                onNotify={notify}
              />
            )}

            {tab === 'change-tx-pin' && (
              <ChangeTransactionPinView
                onBack={goBack}
                onUpdated={(updatedUser) => setUser(updatedUser)}
                onNotify={notify}
              />
            )}

            {tab === 'settings' && (
              <SettingsView
                dark={dark}
                onSetTheme={setDark}
                onBack={goBack}
                onOpenLegal={setLegal}
              />
            )}

            {tab === 'notifications' && (
              <NotificationsScreen
                items={notifications}
                onBack={goBack}
                onRefresh={() => refreshData()}
              />
            )}

            {tab === 'agents' && (
              <AgentsSection
                user={user}
                publicCircles={publicCircles}
                myCircles={myCircles}
                onRefreshGlobal={() => refreshData()}
                onReviewThenPin={reviewThenPin}
                onNotify={notify}
              />
            )}

            {tab === 'review' && reviewFor && (
              <ReviewScreen
                data={reviewFor}
                onBack={goBack}
                onProceedToPin={(flow) => {
                  if (!user.hasTransactionPin) {
                    setPendingReviewAfterTxPin(reviewFor);
                    setShowSetTxPin(true);
                    notify(
                      'Set your 4-digit transaction PIN before any transaction can pass.',
                      true,
                    );
                    return;
                  }
                  setPinFor(flow);
                  setTab('pin');
                }}
              />
            )}

            {tab === 'pin' && pinFor && (
              <PinScreen
                flow={pinFor}
                onBack={goBack}
                onForgotPin={() => {
                  setPinFor(null);
                  setReviewFor(null);
                  navigate('change-tx-pin');
                  notify(
                    'Reset your 4-digit transaction PIN using your 6-digit login PIN.',
                  );
                }}
                onReceipt={(r) => {
                  setReceipt(r);
                  setPinFor(null);
                  setReviewFor(null);
                  setTab('receipt');
                }}
                onNotify={notify}
              />
            )}

            {tab === 'receipt' && receipt && (
              <ReceiptScreen
                receipt={receipt}
                onReport={() =>
                  notify('Support ticket logged with reference ' + receipt.reference)
                }
                onDone={() => {
                  const dest = receipt.back || 'home';
                  setReceipt(null);
                  setTab(dest);
                }}
              />
            )}
          </main>

          <nav
            className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--c-border)] bg-[var(--c-bg)]/95 backdrop-blur-md grid grid-cols-5 h-16"
            aria-label="Primary navigation"
          >
            {(
              [
                ['home', 'Home', Home],
                ['circles', 'Circles', Target],
                ['wallet', 'Wallet', WalletIcon],
                ['lending', 'Lending', CircleDollarSign],
                ['agents', 'Agents', Bot],
              ] as const
            ).map(([id, label, Icon]) => {
              const active =
                tab === id ||
                (id === 'circles' && (tab === 'circle' || tab === 'create')) ||
                (id === 'wallet' &&
                  (tab === 'fund' ||
                    tab === 'transfer' ||
                    tab === 'withdraw' ||
                    tab === 'bank' ||
                    tab === 'transactions' ||
                    tab === 'celo' ||
                    tab === 'receive-usdc' ||
                    tab === 'convert-usdc')) ||
                (id === 'lending' &&
                  (tab === 'request-loan' || tab === 'offer-lend'));
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium whitespace-nowrap ${
                    active
                      ? 'text-[var(--c-text)] font-semibold'
                      : 'text-[var(--c-muted)]'
                  }`}
                >
                  {active && (
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-[var(--c-nav-bar)]" />
                  )}
                  <Icon className="w-5 h-5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </>
  );
};
