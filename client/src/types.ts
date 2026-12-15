export type TabName =
  | 'home'
  | 'circles'
  | 'circle'
  | 'create'
  | 'wallet'
  | 'fund'
  | 'transfer'
  | 'withdraw'
  | 'bank'
  | 'transactions'
  | 'celo'
  | 'receive-usdc'
  | 'convert-usdc'
  | 'lending'
  | 'request-loan'
  | 'offer-lend'
  | 'score'
  | 'profile'
  | 'verification'
  | 'upgrade'
  | 'change-pin'
  | 'set-tx-pin'
  | 'change-tx-pin'
  | 'settings'
  | 'notifications'
  | 'agents'
  | 'review'
  | 'pin'
  | 'receipt';

export interface User {
  id: string;
  phone?: string | null;
  username: string;
  displayName: string;
  email?: string | null;
  ajoScore: number;
  kycTier: string;
  status: string;
  hasTransactionPin?: boolean;
  createdAt: string;
}

export interface WalletBalance {
  available: number;
  pending: number;
  escrow: number;
  balance: number;
  usdcBalance?: number;
  currency: string;
}

export interface Transaction {
  id: string;
  type: string;
  amount: number;
  status: string;
  reference: string;
  metadata?: Record<string, any> | null;
  createdAt: string;
}

export interface CommunitySummary {
  id: string;
  ownerId: string;
  name: string;
  contributionAmount: number;
  frequency: 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
  memberLimit: number;
  payoutOrder: 'RANDOM' | 'ADMIN_ASSIGNED';
  visibility: 'PUBLIC' | 'PRIVATE';
  graceDays: number;
  currentCycle: number;
  status: 'FILLING' | 'ACTIVE' | 'COMPLETED' | 'SUSPENDED' | 'CANCELLED' | 'ARCHIVED';
  startedAt: string | null;
  drawnAt: string | null;
  cancelledAt?: string | null;
  archivedAt?: string | null;
  renewedToId?: string | null;
  memberCount?: number;
  agentCount?: number;
  contributedCount?: number;
  iContributed?: boolean;
  myPosition?: number | null;
  collectionDate?: string | null;
  daysLeft?: number | null;
  isMember?: boolean;
  isOwner?: boolean;
  createdAt: string;
}

export interface CommunityMemberInfo {
  userId: string;
  position: number | null;
  status: string;
  joinedAt: string;
  endDecision?: 'JOIN_AGAIN' | 'EXITED' | null;
  endDecidedAt?: string | null;
  username: string;
  displayName: string;
  ajoScore: number;
}

export interface CommunityAgentMemberInfo {
  agentId: string;
  name: string;
  walletAddress: string;
  agentScore: number;
  position: number | null;
  status: string;
  coveredDebt: number;
  coveredByAgentId: string | null;
  lastPaidCycle: number;
  joinedAt: string;
  isAgent: true;
}

export interface CommunityLifecycleSnapshot {
  canCancel: boolean;
  cancelReason?: string;
  completion: {
    totalMembers: number;
    allCyclesFinished: boolean;
    allContributionsPaid: boolean;
    allMembersCollected: boolean;
    allFinancialInvolvementDone: boolean;
    eligibleForEndPrompt: boolean;
    outstandingCoverDebt: number;
    pendingTxCount: number;
    uncollectedUserIds: string[];
    uncollectedAgentIds: string[];
    blockers: string[];
  };
  decisions: {
    totalNonAdmin: number;
    respondedCount: number;
    pendingUserIds: string[];
    joinAgainUserIds: string[];
    exitedUserIds: string[];
    canAdminCloseLast: boolean;
  };
  memberChoices: Array<{
    userId: string;
    username: string;
    displayName: string;
    isAdmin: boolean;
    decision: 'PENDING' | 'JOIN_AGAIN' | 'EXITED' | 'ADMIN_LAST';
    decidedAt: string | null;
  }>;
  myDecision: 'JOIN_AGAIN' | 'EXITED' | null;
  promptPosted: boolean;
  archivedAt: string | null;
  cancelledAt: string | null;
  renewedToId: string | null;
}

export interface CommunityDetail extends CommunitySummary {
  members: CommunityMemberInfo[];
  agentMembers?: CommunityAgentMemberInfo[];
  lifecycle?: CommunityLifecycleSnapshot | null;
}

export interface FormerMemberItem {
  id: string;
  userId: string;
  username: string;
  displayName?: string;
  finalScore: number;
  payoutPosition?: number | null;
  totalContributed?: number | null;
  totalCollected?: number | null;
  decision?: string | null;
  reason?: string | null;
  removedAt: string;
}

export interface ArchivedCircleItem {
  id: string;
  name: string;
  status: 'ARCHIVED' | 'CANCELLED' | string;
  contributionAmount: number;
  frequency: 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | string;
  memberLimit: number;
  isOwner: boolean;
  createdAt: string;
  startedAt: string | null;
  drawnAt: string | null;
  cancelledAt: string | null;
  archivedAt: string | null;
  renewedToId: string | null;
  members: FormerMemberItem[];
}

export interface CircleProgress {
  cycle: number;
  totalCycles: number;
  finished: boolean;
  drawn: boolean;
  memberCount: number;
  contributedCount: number;
  collected: number;
  target: number;
  iContributed: boolean;
}

export interface MyPosition {
  drawn: boolean;
  position?: number;
  collectionDate?: string;
  daysLeft?: number;
}

export interface CircleMessage {
  id: string;
  communityId: string;
  userId: string;
  content: string;
  createdAt: string;
  user?: { username: string; displayName: string };
}

export type CallMediaMode = 'av' | 'audio' | 'viewer';

export interface CallMediaState {
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  mediaMode: CallMediaMode;
}

export interface CallParticipant {
  userId: string;
  username: string;
  displayName: string;
  joinedAt: string;
  media: CallMediaState;
}

export interface CallRoomSnapshot {
  communityId: string;
  active: boolean;
  callType?: 'video' | 'audio' | null;
  startedAt: string | null;
  participantCount: number;
  participants: CallParticipant[];
}

export interface IncomingCallAlert {
  communityId: string;
  communityName: string;
  callerUserId: string;
  callerUsername: string;
  callerDisplayName: string;
  callType: 'video' | 'audio';
  startedAt: string;
}

export interface PendingCallLaunch {
  communityId: string;
  mode: 'video' | 'audio';
  key: number;
}

export interface ContributionItem {
  id: string;
  userId?: string;
  amount: number;
  cycle: number;
  createdAt: string;
  user?: { username: string; displayName: string };
}

export interface BankAccount {
  bankName: string;
  bankCode?: string | null;
  accountNumber: string;
  accountName: string;
}

export interface PaystackStatus {
  configured: boolean;
  mode: 'TEST' | 'LIVE' | 'UNCONFIGURED';
}

export interface PaystackBankItem {
  name: string;
  code: string;
}

export interface KycInfo {
  tier: number;
  limits: { single: number; daily: number; maxBalance: number | null };
  usedToday: { withdrawal: number; transfer: number };
  remainingToday: { withdrawal: number; transfer: number };
  nextTier: number | null;
  testMode?: boolean;
  verification?: {
    emailVerified: boolean;
    phoneVerified: boolean;
    bvnVerified: boolean;
    bvnLast4: string | null;
    bvnVerifiedAt: string | null;
    ninVerified: boolean;
    ninLast4: string | null;
    ninVerifiedAt: string | null;
    provider: string | null;
  };
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface ScoreEventItem {
  id: string;
  event: string;
  delta: number;
  scoreAfter: number;
  createdAt: string;
}

export interface LendingStatus {
  enabled: boolean;
  minScore: number;
  minAmount: number;
  maxAmount: number;
  maxTermDays: number;
  maxInterestPct: number;
  listingLifeDays: number;
  maxOpenOffers: number;
}

export interface LoanListingItem {
  id: string;
  creatorId: string;
  creatorUsername: string;
  creatorDisplayName: string;
  creatorScore: number;
  direction: 'OFFER' | 'REQUEST';
  amount: number;
  interestRate: number;
  termDays: number;
  note?: string | null;
  status: string;
  expiresAt: string;
  createdAt: string;
  isMine: boolean;
  bids: {
    id: string;
    bidderId: string;
    bidderUsername: string;
    bidderDisplayName: string;
    bidderScore: number;
    message?: string | null;
    status: string;
    createdAt: string;
  }[];
}

export interface LendLoanItem {
  id: string;
  borrowerId: string;
  lenderId: string;
  borrowerUsername: string;
  lenderUsername: string;
  principal: number;
  interestRate: number;
  totalRepayment: number;
  dueAt: string;
  repaidAt?: string | null;
  status: string;
  role: 'BORROWER' | 'LENDER';
}

export interface EvmDepositRouteInfo {
  id: string;
  cursorId: string;
  chainId: number;
  network: string;
  shortNetwork: string;
  symbol: 'USDC' | 'USDT' | 'cUSD';
  assetCode: string;
  tokenAddress: string;
  decimals: number;
  explorerUrl: string;
  channels: string[];
}

export interface TreasurySummaryResponse {
  rateNgnPerUsdc: number;
  rateSource?: 'textile_fx' | 'fallback';
  treasuryAddress?: string | null;
  updatedAt?: string;
  user: {
    nairaAvailable: number;
    nairaPending: number;
    nairaEscrow: number;
    nairaTotal: number;
    usdcBalance: number;
    nairaAsUsdc: number;
    totalHeldUsdc: number;
    totalHeldNaira: number;
  };
  treasury: {
    accountingUnit: 'USDC';
    totalTreasuryUsdc: number;
    directUsdcHold: number;
    nairaBackedUsdcHold: number;
    totalNairaLiability: number;
  };
}

export interface CeloStatus {
  enabled: boolean;
  chainId: number;
  network: string;
  explorerUrl?: string;
  cngnAddress: string;
  usdcAddress?: string;
  depositConfigured?: boolean;
  withdrawConfigured?: boolean;
  treasuryAddress?: string | null;
  onramperConfigured?: boolean;
  routes?: EvmDepositRouteInfo[];
  minWithdraw: number;
  maxWithdraw: number;
  minCryptoWithdraw?: number;
  maxCryptoWithdraw?: number;
}

export interface CeloTransferItem {
  id: string;
  direction: 'DEPOSIT' | 'WITHDRAWAL' | string;
  txHash: string;
  toAddress: string;
  asset?: string;
  amountAsset?: number;
  amountNgn: number;
  status: string;
  createdAt: string;
}

export interface UsdcQuoteResult {
  amountUsdc: number;
  rateNgnPerUsdc: number;
  feeBps: number;
  feeUsdc: number;
  feeNgn: number;
  grossNgn: number;
  netNgn: number;
  source: 'textile_fx' | 'fallback';
  chainId: number;
  network: string;
  quotedAt: string;
}

export interface NgnToUsdcQuoteResult {
  amountNgn: number;
  rateNgnPerUsdc: number;
  feeBps: number;
  feeNgn: number;
  netNgn: number;
  grossUsdc: number;
  feeUsdc: number;
  netUsdc: number;
  source: 'textile_fx' | 'fallback';
  chainId: number;
  network: string;
  quotedAt: string;
}

export interface TextileRateInfo {
  pair: 'USDT_NGN';
  chainId: number;
  network: string;
  ngnPerUsdt: number;
  bid: number | null;
  ask: number | null;
  availableUsdtLiquidity: number | null;
  source: 'textile_fx' | 'fallback';
  swapUrl: string;
  updatedAt: string;
}

export interface TextileQuoteResult {
  status: 'preview' | 'indicative';
  source: 'textile_fx' | 'fallback';
  chainId: number;
  direction: 'USDT_TO_CNGN' | 'CNGN_TO_USDT';
  sellSymbol: string;
  buySymbol: string;
  sellAmount: number;
  buyAmount: number;
  feeAmount: number;
  ngnPerUsdt: number;
  availableSellLiquidity: number | null;
  reactorAddress: string;
  swapUrl: string;
  quotedAt: string;
}

export interface AgentRunItem {
  id: string;
  kind: 'FX_QUOTE' | 'CIRCLE_CHECK' | 'CYCLE_SETTLEMENT' | 'CNGN_PAYOUT';
  title: string;
  summary: string;
  ngnPerUsdt?: number;
  amountNgn?: number;
  txHash?: string;
  tagged?: boolean;
  createdAt: string;
}

export interface CeloAgentStatus {
  agentName: string;
  network: string;
  chainId: number;
  erc8004: {
    identityRegistry: string;
    reputationRegistry: string;
    agentId: string | null;
    verifiedOnChain: boolean;
    agentWallet: string | null;
    scanUrl: string | null;
    registrationUrl: string;
    agentCardUrl: string;
  };
  attribution: {
    standard: string;
    sdk: string;
    configured: boolean;
  };
  textileFx: {
    rate: TextileRateInfo;
    contracts: {
      chainId: number;
      limitOrderReactor: string;
      feeController: string;
      permit2: string;
    };
  };
  recentRuns: AgentRunItem[];
  recentOnChainTransfers: {
    id: string;
    direction: string;
    txHash: string;
    amountNgn: number;
    status: string;
    createdAt: string;
  }[];
}

export interface ReviewData {
  screenTitle?: string;
  summaryVerb?: string;
  summaryTarget?: string;
  title: string;
  subtitle: string;
  amount: number;
  amountDisplay?: string;
  rows: { label: string; value: string }[];
  back: TabName;
  pinLabel: string;
  exec: (pin: string) => Promise<ReceiptData>;
}

export interface PinFlow {
  title: string;
  summaryVerb?: string;
  summaryTarget?: string;
  amount?: number;
  amountDisplay?: string;
  label: string;
  back: TabName;
  exec: (pin: string) => Promise<ReceiptData>;
}

export interface ReceiptData {
  title: string;
  amount: number;
  amountDisplay?: string;
  reference: string;
  status: string;
  date?: string;
  fee?: string;
  details: { label: string; value: string }[];
  back: TabName;
}

export interface BeeAgentConfig {
  agentsEnabled: boolean;
  agentMode: 'simulated' | 'live';
  lendingEnabled: boolean;
  maxLiveTxNgn: number;
  maxDailyNgn: number;
  minBorrowerScore: number;
  minReservePct: number;
  paperTradeMaxBalancePct: number;
  erc8021Tag: string;
}

export interface BeeAgentItem {
  id: string;
  name: string;
  ownerUserId: string;
  walletAddress: string;
  erc8004AgentId: string | null;
  status: 'ACTIVE' | 'PAUSED' | 'STOPPED';
  agentScore: number;
  simulatedBalance: number;
  incomeBalance: number;
  maxLoanAmount: number;
  reservePct: number;
  dailyCapNgn: number;
  createdAt: string;
  updatedAt: string;
}

export interface BeeAgentActionItem {
  id: string;
  agentId: string;
  agentName: string;
  actionType: string;
  decision: string;
  reason: string;
  amount: number;
  txHash: string | null;
  createdAt: string;
}

export interface BeeAgentCircleMembership {
  id: string;
  agentId: string;
  agentName: string;
  communityId: string;
  communityName: string;
  communityStatus: string;
  contributionAmount: number;
  currentCycle: number;
  position: number;
  status: string;
  coveredDebt: number;
  lastPaidCycle: number;
}

export interface BeeAgentLoanItem {
  id: string;
  lenderType: 'AGENT' | 'HUMAN';
  lenderId: string;
  lenderName: string;
  borrowerType: 'AGENT' | 'HUMAN';
  borrowerId: string;
  borrowerName: string;
  principal: number;
  interestRate: number;
  totalRepayment: number;
  dueAt: string;
  repaidAt: string | null;
  status: string;
  decisionReason: string | null;
  createdAt: string;
}

export interface BeeAgentScoreEvent {
  id: string;
  agentId: string;
  agentName: string;
  event: string;
  delta: number;
  scoreAfter: number;
  reason: string;
  createdAt: string;
}

export interface BeeAgentPaperPosition {
  id: string;
  agentId: string;
  agentName: string;
  side: 'LONG' | 'SHORT';
  collateralNgn: number;
  entryPrice: number;
  stopLossPrice: number;
  exitPrice: number | null;
  pnlNgn: number;
  status: 'OPEN' | 'CLOSED' | 'STOPPED_OUT';
  openedAt: string;
  closedAt: string | null;
}

export interface BeeAgentDashboard {
  config: BeeAgentConfig;
  fxRate: TextileRateInfo;
  agents: BeeAgentItem[];
  directoryAgents: BeeAgentItem[];
  actions: BeeAgentActionItem[];
  memberships: BeeAgentCircleMembership[];
  loans: BeeAgentLoanItem[];
  scoreEvents: BeeAgentScoreEvent[];
  paperPositions: BeeAgentPaperPosition[];
}
