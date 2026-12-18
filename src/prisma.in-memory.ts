import { randomUUID } from 'crypto';

type Row = Record<string, any>;

function toNum(v: any): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

function matchValue(actual: any, expected: any): boolean {
  if (expected === undefined) return true;
  if (expected === null) return actual === null || actual === undefined;
  if (typeof expected === 'object' && !Array.isArray(expected) && !(expected instanceof Date)) {
    if ('in' in expected) {
      return Array.isArray(expected.in) && expected.in.includes(actual);
    }
    if ('not' in expected) {
      return actual !== expected.not;
    }
    if ('contains' in expected) {
      const a = String(actual ?? '');
      const b = String(expected.contains ?? '');
      return expected.mode === 'insensitive'
        ? a.toLowerCase().includes(b.toLowerCase())
        : a.includes(b);
    }
    if ('gte' in expected || 'gt' in expected || 'lte' in expected || 'lt' in expected) {
      const aVal = actual instanceof Date ? actual.getTime() : toNum(actual);
      if ('gte' in expected) {
        const b = expected.gte instanceof Date ? expected.gte.getTime() : toNum(expected.gte);
        if (!(aVal >= b)) return false;
      }
      if ('gt' in expected) {
        const b = expected.gt instanceof Date ? expected.gt.getTime() : toNum(expected.gt);
        if (!(aVal > b)) return false;
      }
      if ('lte' in expected) {
        const b = expected.lte instanceof Date ? expected.lte.getTime() : toNum(expected.lte);
        if (!(aVal <= b)) return false;
      }
      if ('lt' in expected) {
        const b = expected.lt instanceof Date ? expected.lt.getTime() : toNum(expected.lt);
        if (!(aVal < b)) return false;
      }
      return true;
    }
  }
  if (actual instanceof Date && expected instanceof Date) {
    return actual.getTime() === expected.getTime();
  }
  return actual === expected;
}

function matchesWhere(row: Row, where?: Row): boolean {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    if (v === undefined) continue;
    if (k === 'OR' && Array.isArray(v)) {
      if (!v.some((sub) => matchesWhere(row, sub))) return false;
      continue;
    }
    if (k === 'AND' && Array.isArray(v)) {
      if (!v.every((sub) => matchesWhere(row, sub))) return false;
      continue;
    }
    if (k === 'communityId_userId' && v && typeof v === 'object') {
      if (row.communityId !== v.communityId || row.userId !== v.userId) return false;
      continue;
    }
    if (k === 'communityId_userId_cycle' && v && typeof v === 'object') {
      if (
        row.communityId !== v.communityId ||
        row.userId !== v.userId ||
        row.cycle !== v.cycle
      ) {
        return false;
      }
      continue;
    }
    if (k === 'txHash_logIndex' && v && typeof v === 'object') {
      if (row.txHash !== v.txHash || row.logIndex !== v.logIndex) return false;
      continue;
    }
    if (k === 'agentId_communityId' && v && typeof v === 'object') {
      if (row.agentId !== v.agentId || row.communityId !== v.communityId) return false;
      continue;
    }
    if (!matchValue(row[k], v)) return false;
  }
  return true;
}

function applyData(row: Row, data: Row) {
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
      if ('increment' in v) {
        row[k] = toNum(row[k]) + toNum(v.increment);
        continue;
      }
      if ('decrement' in v) {
        row[k] = toNum(row[k]) - toNum(v.decrement);
        continue;
      }
      if ('set' in v) {
        row[k] = v.set;
        continue;
      }
    }
    row[k] = v;
  }
  if ('updatedAt' in row || true) {
    row.updatedAt = new Date();
  }
}

export function createInMemoryPrisma(): any {
  const db: Record<string, Row[]> = {
    user: [],
    wallet: [],
    transaction: [],
    community: [
      {
        id: 'comm-lagos-tech-savers',
        ownerId: 'system',
        name: 'Lagos Tech Savers',
        contributionAmount: 10000,
        frequency: 'WEEKLY',
        memberLimit: 5,
        payoutOrder: 'RANDOM',
        visibility: 'PUBLIC',
        graceDays: 2,
        currentCycle: 1,
        status: 'FILLING',
        startedAt: null,
        drawnAt: null,
        createdAt: new Date(Date.now() - 86400000 * 3),
      },
      {
        id: 'comm-market-cooperative',
        ownerId: 'system',
        name: 'Lekki Market Cooperative',
        contributionAmount: 25000,
        frequency: 'MONTHLY',
        memberLimit: 6,
        payoutOrder: 'ADMIN_ASSIGNED',
        visibility: 'PUBLIC',
        graceDays: 3,
        currentCycle: 1,
        status: 'FILLING',
        startedAt: null,
        drawnAt: null,
        createdAt: new Date(Date.now() - 86400000 * 2),
      },
    ],
    communityMember: [],
    scoreEvent: [],
    loan: [],
    message: [],
    otp: [],
    contribution: [],
    bankAccount: [],
    notification: [],
    formerMember: [],
    loanListing: [],
    loanBid: [],
    lendLoan: [],
    celoAddress: [],
    celoTransfer: [],
    celoCursor: [],
    agent: [],
    agentAction: [],
    agentLoan: [],
    agentCircleMembership: [],
    agentScoreEvent: [],
    agentPaperPosition: [],
  };

  const defaultsFor = (model: string, data: Row): Row => {
    const base: Row = {
      id: data.id || randomUUID(),
      createdAt: data.createdAt || new Date(),
    };
    if (model === 'user') {
      return {
        ajoScore: 500,
        kycTier: 'TIER0',
        status: 'ACTIVE',
        pinFails: 0,
        pinLockedUntil: null,
        transactionPinHash: null,
        txPinFails: 0,
        txPinLockedUntil: null,
        ...base,
        ...data,
      };
    }
    if (model === 'wallet') {
      return {
        available: 0,
        pending: 0,
        escrow: 0,
        usdcBalance: 0,
        updatedAt: new Date(),
        ...base,
        ...data,
      };
    }
    if (model === 'celoTransfer') {
      return {
        asset: 'CNGN',
        amountAsset: null,
        ...base,
        ...data,
      };
    }
    if (model === 'community') {
      return {
        currentCycle: 1,
        status: 'FILLING',
        startedAt: null,
        drawnAt: null,
        cancelledAt: null,
        archivedAt: null,
        renewalPromptPostedAt: null,
        renewedToId: null,
        ...base,
        ...data,
      };
    }
    if (model === 'communityMember') {
      return {
        status: 'ACTIVE',
        joinedAt: new Date(),
        endDecision: null,
        endDecidedAt: null,
        ...base,
        ...data,
      };
    }
    if (model === 'otp') {
      return { verified: false, attempts: 0, ...base, ...data };
    }
    if (model === 'notification') {
      return { read: false, ...base, ...data };
    }
    if (model === 'bankAccount') {
      return { updatedAt: new Date(), ...base, ...data };
    }
    if (model === 'loanListing') {
      return { status: 'OPEN', ...base, ...data };
    }
    if (model === 'loanBid') {
      return { status: 'PENDING', ...base, ...data };
    }
    if (model === 'lendLoan') {
      return { status: 'ACTIVE', repaidAt: null, ...base, ...data };
    }
    if (model === 'agent') {
      return {
        status: 'ACTIVE',
        agentScore: 620,
        simulatedBalance: 0,
        incomeBalance: 0,
        maxLoanAmount: 25000,
        reservePct: 20,
        dailyCapNgn: 200000,
        erc8004AgentId: null,
        updatedAt: new Date(),
        ...base,
        ...data,
      };
    }
    if (model === 'agentAction') {
      return { amount: 0, txHash: null, metadata: null, ...base, ...data };
    }
    if (model === 'agentLoan') {
      return { status: 'ACTIVE', repaidAt: null, decisionReason: null, ...base, ...data };
    }
    if (model === 'agentCircleMembership') {
      return {
        status: 'ACTIVE',
        coveredDebt: 0,
        coveredByAgentId: null,
        lastPaidCycle: 0,
        joinedAt: new Date(),
        ...base,
        ...data,
      };
    }
    if (model === 'agentScoreEvent') {
      return { reason: null, ...base, ...data };
    }
    if (model === 'agentPaperPosition') {
      return {
        status: 'OPEN',
        pnlNgn: 0,
        exitPrice: null,
        openedAt: new Date(),
        closedAt: null,
        ...base,
        ...data,
      };
    }
    return { ...base, ...data };
  };

  const hydrate = (model: string, row: Row, args?: any): Row => {
    if (!row) return row;
    let out: Row = { ...row };
    if (args?.include) {
      if (args.include.members) {
        out.members = db.communityMember.filter((m) => m.communityId === row.id);
      }
      if (args.include.user) {
        const u = db.user.find((x) => x.id === row.userId) || null;
        if (u && typeof args.include.user === 'object' && args.include.user.select) {
          const picked: Row = {};
          for (const k of Object.keys(args.include.user.select)) {
            if (args.include.user.select[k]) picked[k] = u[k];
          }
          out.user = picked;
        } else {
          out.user = u;
        }
      }
      if (args.include.bids) {
        out.bids = db.loanBid.filter((b) => b.listingId === row.id);
      }
      if (args.include.listing) {
        out.listing = db.loanListing.find((l) => l.id === row.listingId) || null;
      }
      if (args.include.agent) {
        out.agent = db.agent.find((a) => a.id === row.agentId) || null;
      }
    }
    if (args?.select) {
      const picked: Row = {};
      for (const k of Object.keys(args.select)) {
        if (args.select[k]) picked[k] = out[k];
      }
      return picked;
    }
    return out;
  };

  const sortRows = (rows: Row[], orderBy?: any): Row[] => {
    if (!orderBy) return rows;
    const entries = Object.entries(orderBy);
    if (entries.length === 0) return rows;
    const [field, dir] = entries[0];
    return [...rows].sort((a, b) => {
      const av = a[field] instanceof Date ? a[field].getTime() : a[field];
      const bv = b[field] instanceof Date ? b[field].getTime() : b[field];
      if (av === bv) return 0;
      const cmp = av < bv ? -1 : 1;
      return dir === 'desc' ? -cmp : cmp;
    });
  };

  const makeModel = (model: string) => ({
    findMany: async (args: any = {}) => {
      let rows = db[model].filter((r) => matchesWhere(r, args.where));
      rows = sortRows(rows, args.orderBy);
      if (typeof args.take === 'number') rows = rows.slice(0, args.take);
      return rows.map((r) => hydrate(model, r, args));
    },
    findFirst: async (args: any = {}) => {
      let rows = db[model].filter((r) => matchesWhere(r, args.where));
      rows = sortRows(rows, args.orderBy);
      const found = rows[0];
      return found ? hydrate(model, found, args) : null;
    },
    findUnique: async (args: any = {}) => {
      const found = db[model].find((r) => matchesWhere(r, args.where));
      return found ? hydrate(model, found, args) : null;
    },
    create: async (args: any) => {
      const row = defaultsFor(model, args.data || {});
      db[model].push(row);
      return hydrate(model, row, args);
    },
    createMany: async (args: any) => {
      const items = Array.isArray(args?.data) ? args.data : [];
      for (const item of items) {
        db[model].push(defaultsFor(model, item));
      }
      return { count: items.length };
    },
    update: async (args: any) => {
      const found = db[model].find((r) => matchesWhere(r, args.where));
      if (!found) throw new Error(`${model} record not found`);
      applyData(found, args.data || {});
      return hydrate(model, found, args);
    },
    updateMany: async (args: any) => {
      const matched = db[model].filter((r) => matchesWhere(r, args.where));
      for (const r of matched) applyData(r, args.data || {});
      return { count: matched.length };
    },
    upsert: async (args: any) => {
      const found = db[model].find((r) => matchesWhere(r, args.where));
      if (found) {
        applyData(found, args.update || {});
        return hydrate(model, found, args);
      }
      const created = defaultsFor(model, args.create || {});
      db[model].push(created);
      return hydrate(model, created, args);
    },
    delete: async (args: any) => {
      const idx = db[model].findIndex((r) => matchesWhere(r, args.where));
      if (idx === -1) throw new Error(`${model} record not found`);
      const [removed] = db[model].splice(idx, 1);
      return removed;
    },
    deleteMany: async (args: any = {}) => {
      const before = db[model].length;
      db[model] = db[model].filter((r) => !matchesWhere(r, args.where));
      return { count: before - db[model].length };
    },
    count: async (args: any = {}) => {
      return db[model].filter((r) => matchesWhere(r, args.where)).length;
    },
    aggregate: async (args: any = {}) => {
      const rows = db[model].filter((r) => matchesWhere(r, args.where));
      const res: Row = {};
      if (args._sum) {
        res._sum = {};
        for (const k of Object.keys(args._sum)) {
          res._sum[k] = rows.reduce((acc, r) => acc + toNum(r[k]), 0);
        }
      }
      return res;
    },
  });

  const client: any = {
    $connect: async () => {},
    $disconnect: async () => {},
    $transaction: async (fnOrArray: any) => {
      if (typeof fnOrArray === 'function') {
        return fnOrArray(client);
      }
      if (Array.isArray(fnOrArray)) {
        return Promise.all(fnOrArray);
      }
      return [];
    },
  };

  for (const model of Object.keys(db)) {
    client[model] = makeModel(model);
  }

  return client;
}
