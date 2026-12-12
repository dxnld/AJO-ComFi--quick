export interface BlockChunk {
  fromBlock: number;
  toBlock: number;
}

export interface EvmDepositRoute {
  id: string;
  cursorId: string;
  chainId: number;
  network: string;
  shortNetwork: string;
  symbol: 'USDC' | 'USDT' | 'cUSD';
  assetCode: string;
  tokenAddress: string;
  decimals: number;
  rpcUrl: string;
  explorerUrl: string;
  maxRange: number;
  confirmLag: number;
  initialLookback: number;
  refPrefix: string;
  txRail: string;
  channels: string[];
}

export const DEFAULT_MAX_LOG_RANGE = 4000;
export const INITIAL_LOOKBACK_BLOCKS = 500;

export function getEvmDepositRoutes(overrides?: {
  celoRpcUrl?: string;
  celoUsdcAddress?: string;
  celoUsdtAddress?: string;
  celoCusdAddress?: string;
  baseRpcUrl?: string;
  arbitrumRpcUrl?: string;
  polygonRpcUrl?: string;
  optimismRpcUrl?: string;
  mainnet?: boolean;
}): EvmDepositRoute[] {
  const mainnet = overrides?.mainnet !== false;
  if (!mainnet) {
    return [];
  }

  const celoRpc =
    overrides?.celoRpcUrl || process.env.CELO_RPC_URL || 'https://forno.celo.org';
  const baseRpc =
    overrides?.baseRpcUrl ||
    process.env.BASE_RPC_URL ||
    'https://base-rpc.publicnode.com';
  const arbitrumRpc =
    overrides?.arbitrumRpcUrl ||
    process.env.ARBITRUM_RPC_URL ||
    'https://arb1.arbitrum.io/rpc';
  const polygonRpc =
    overrides?.polygonRpcUrl ||
    process.env.POLYGON_RPC_URL ||
    'https://polygon-bor-rpc.publicnode.com';
  const optimismRpc =
    overrides?.optimismRpcUrl ||
    process.env.OPTIMISM_RPC_URL ||
    'https://optimism-rpc.publicnode.com';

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
      rpcUrl: baseRpc,
      explorerUrl: 'https://basescan.org',
      maxRange: 4000,
      confirmLag: 5,
      initialLookback: 500,
      refPrefix: 'BASEUSDC',
      txRail: 'EVM_USDC',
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
      rpcUrl: arbitrumRpc,
      explorerUrl: 'https://arbiscan.io',
      maxRange: 4000,
      confirmLag: 10,
      initialLookback: 1000,
      refPrefix: 'ARBUSDC',
      txRail: 'EVM_USDC',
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
      rpcUrl: polygonRpc,
      explorerUrl: 'https://polygonscan.com',
      maxRange: 2000,
      confirmLag: 10,
      initialLookback: 500,
      refPrefix: 'POLYUSDC',
      txRail: 'EVM_USDC',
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
      rpcUrl: optimismRpc,
      explorerUrl: 'https://optimistic.etherscan.io',
      maxRange: 4000,
      confirmLag: 5,
      initialLookback: 500,
      refPrefix: 'OPUSDC',
      txRail: 'EVM_USDC',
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
        overrides?.celoUsdcAddress ||
        process.env.CELO_USDC_ADDRESS ||
        '0xcebA9300f2b948710d2653dD7B07f33A8B32118C',
      decimals: 6,
      rpcUrl: celoRpc,
      explorerUrl: 'https://celoscan.io',
      maxRange: 4000,
      confirmLag: 5,
      initialLookback: 500,
      refPrefix: 'USDC',
      txRail: 'CELO_USDC',
      channels: ['MiniPay', 'Valora', 'Coinbase', 'Wallet'],
    },
    {
      id: 'celo_usdt',
      cursorId: 'celo_usdt',
      chainId: 42220,
      network: 'Celo Mainnet',
      shortNetwork: 'Celo',
      symbol: 'USDT',
      assetCode: 'CELO_USDT',
      tokenAddress:
        overrides?.celoUsdtAddress ||
        '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e',
      decimals: 6,
      rpcUrl: celoRpc,
      explorerUrl: 'https://celoscan.io',
      maxRange: 4000,
      confirmLag: 5,
      initialLookback: 500,
      refPrefix: 'CELOUSDT',
      txRail: 'CELO_USDT',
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
      tokenAddress:
        overrides?.celoCusdAddress ||
        '0x765DE816845861e75A25fCA122bb6898B8B1282a',
      decimals: 18,
      rpcUrl: celoRpc,
      explorerUrl: 'https://celoscan.io',
      maxRange: 4000,
      confirmLag: 5,
      initialLookback: 500,
      refPrefix: 'CELOCUSD',
      txRail: 'CELO_CUSD',
      channels: ['MiniPay', 'Valora', 'Wallet'],
    },
  ];
}

export function computeScanChunks(
  lastBlock: number | null,
  confirmedBlock: number,
  maxRange = DEFAULT_MAX_LOG_RANGE,
  maxChunks = 25,
  initialLookback = INITIAL_LOOKBACK_BLOCKS,
): BlockChunk[] {
  if (!Number.isFinite(confirmedBlock) || confirmedBlock <= 0) {
    return [];
  }

  const safeRange = Math.max(1, Math.floor(maxRange));
  const safeMaxChunks = Math.max(1, Math.floor(maxChunks));
  const safeLookback = Math.max(1, Math.floor(initialLookback));
  const start =
    lastBlock !== null && Number.isFinite(lastBlock) && lastBlock >= 0
      ? Math.floor(lastBlock) + 1
      : Math.max(0, Math.floor(confirmedBlock) - safeLookback);

  if (start > confirmedBlock) {
    return [];
  }

  const chunks: BlockChunk[] = [];
  let cursor = start;
  while (cursor <= confirmedBlock && chunks.length < safeMaxChunks) {
    const end = Math.min(confirmedBlock, cursor + safeRange - 1);
    chunks.push({ fromBlock: cursor, toBlock: end });
    cursor = end + 1;
  }

  return chunks;
}

export function batchItems<T>(items: T[], batchSize = 50): T[][] {
  if (!items.length) return [];
  const size = Math.max(1, Math.floor(batchSize));
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export interface WalletTotalsInput {
  available: number;
  pending: number;
  escrow: number;
  usdcBalance: number;
}

export interface TreasurySummary {
  rateNgnPerUsdc: number;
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

function round6(n: number): number {
  return Number(n.toFixed(6));
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export function computeTreasurySummary(params: {
  userWallet: WalletTotalsInput;
  platformTotals: WalletTotalsInput;
  rateNgnPerUsdc: number;
}): TreasurySummary {
  const rate =
    Number.isFinite(params.rateNgnPerUsdc) && params.rateNgnPerUsdc > 0
      ? params.rateNgnPerUsdc
      : 1440;

  const uAvail = Math.max(0, Number(params.userWallet.available || 0));
  const uPend = Math.max(0, Number(params.userWallet.pending || 0));
  const uEscrow = Math.max(0, Number(params.userWallet.escrow || 0));
  const uUsdc = Math.max(0, Number(params.userWallet.usdcBalance || 0));
  const uNairaTotal = round2(uAvail + uPend + uEscrow);
  const uNairaAsUsdc = round6(uNairaTotal / rate);
  const uTotalHeldUsdc = round6(uUsdc + uNairaAsUsdc);
  const uTotalHeldNaira = round2(uNairaTotal + uUsdc * rate);

  const pAvail = Math.max(0, Number(params.platformTotals.available || 0));
  const pPend = Math.max(0, Number(params.platformTotals.pending || 0));
  const pEscrow = Math.max(0, Number(params.platformTotals.escrow || 0));
  const pUsdc = Math.max(0, Number(params.platformTotals.usdcBalance || 0));
  const pNairaTotal = round2(pAvail + pPend + pEscrow);
  const nairaBackedUsdcHold = round6(pNairaTotal / rate);
  const directUsdcHold = round6(pUsdc);
  const totalTreasuryUsdc = round6(directUsdcHold + nairaBackedUsdcHold);

  return {
    rateNgnPerUsdc: round2(rate),
    user: {
      nairaAvailable: round2(uAvail),
      nairaPending: round2(uPend),
      nairaEscrow: round2(uEscrow),
      nairaTotal: uNairaTotal,
      usdcBalance: round6(uUsdc),
      nairaAsUsdc: uNairaAsUsdc,
      totalHeldUsdc: uTotalHeldUsdc,
      totalHeldNaira: uTotalHeldNaira,
    },
    treasury: {
      accountingUnit: 'USDC',
      totalTreasuryUsdc,
      directUsdcHold,
      nairaBackedUsdcHold,
      totalNairaLiability: pNairaTotal,
    },
  };
}
