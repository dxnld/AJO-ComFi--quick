export type MemberEndDecision = 'JOIN_AGAIN' | 'EXITED';

export interface CanCancelInput {
  ownerId: string;
  actorUserId: string;
  status: string;
  drawnAt: Date | string | null;
  contributionCount: number;
}

export interface CanCancelResult {
  allowed: boolean;
  reason?: string;
}

export function canAdminCancelCommunity(input: CanCancelInput): CanCancelResult {
  if (input.ownerId !== input.actorUserId) {
    return { allowed: false, reason: 'Only the group admin can cancel this circle' };
  }
  if (input.status === 'CANCELLED') {
    return { allowed: false, reason: 'This group has already been cancelled' };
  }
  if (input.status === 'ARCHIVED') {
    return { allowed: false, reason: 'This group has already been archived' };
  }
  if (input.status === 'COMPLETED') {
    return { allowed: false, reason: 'Cannot cancel a completed group' };
  }
  if (input.status !== 'FILLING' && input.status !== 'ACTIVE') {
    return { allowed: false, reason: `Cannot cancel a group with status ${input.status}` };
  }
  if (input.drawnAt) {
    return {
      allowed: false,
      reason: 'Cannot cancel a group after the payout draw has been completed',
    };
  }
  if (input.contributionCount > 0) {
    return {
      allowed: false,
      reason: 'Cannot cancel a group after contributions have started',
    };
  }
  return { allowed: true };
}

export interface FinancialCompletionInput {
  community: {
    id: string;
    status: string;
    drawnAt: Date | string | null;
    currentCycle: number;
    contributionAmount: number;
  };
  humanMembers: Array<{
    userId: string;
    position: number;
    status: string;
    endDecision?: string | null;
  }>;
  agentMembers: Array<{
    agentId: string;
    position: number;
    status: string;
    lastPaidCycle: number;
    coveredDebt: number;
  }>;
  contributions: Array<{
    userId: string;
    cycle: number;
  }>;
  completedHumanPayoutUserIds: string[];
  completedAgentPayoutIds: string[];
  pendingCommunityTxCount: number;
}

export interface FinancialCompletionStatus {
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
}

export function evaluateFinancialCompletion(
  input: FinancialCompletionInput,
): FinancialCompletionStatus {
  const activeHumans = input.humanMembers.filter((m) => m.status === 'ACTIVE');
  const activeAgents = input.agentMembers.filter((a) => a.status === 'ACTIVE');
  const totalMembers = activeHumans.length + activeAgents.length;

  const blockers: string[] = [];

  const allCyclesFinished =
    Boolean(input.community.drawnAt) &&
    input.community.status === 'COMPLETED' &&
    totalMembers > 0 &&
    input.community.currentCycle > totalMembers;

  if (!allCyclesFinished) {
    blockers.push('Not all cycles have finished yet');
  }

  let allContributionsPaid = totalMembers > 0;
  if (totalMembers > 0) {
    for (let cycle = 1; cycle <= totalMembers; cycle++) {
      const humanCount = new Set(
        input.contributions.filter((c) => c.cycle === cycle).map((c) => c.userId),
      ).size;
      const agentCount = activeAgents.filter((a) => a.lastPaidCycle >= cycle).length;
      if (humanCount + agentCount < totalMembers) {
        allContributionsPaid = false;
        break;
      }
    }
  }
  if (!allContributionsPaid) {
    blockers.push('Not all cycle contributions are recorded');
  }

  const paidHumans = new Set(input.completedHumanPayoutUserIds);
  const paidAgents = new Set(input.completedAgentPayoutIds);

  const uncollectedUserIds = activeHumans
    .filter((m) => !paidHumans.has(m.userId))
    .map((m) => m.userId);
  const uncollectedAgentIds = activeAgents
    .filter((a) => !paidAgents.has(a.agentId))
    .map((a) => a.agentId);

  const allMembersCollected =
    totalMembers > 0 &&
    uncollectedUserIds.length === 0 &&
    uncollectedAgentIds.length === 0;

  if (!allMembersCollected) {
    blockers.push('Not every member has collected their payout yet');
  }

  const outstandingCoverDebt = Number(
    input.agentMembers
      .reduce((sum, a) => sum + Math.max(0, Number(a.coveredDebt || 0)), 0)
      .toFixed(2),
  );
  if (outstandingCoverDebt > 0) {
    blockers.push('Outstanding agent cover debt has not been cleared');
  }

  const pendingTxCount = Math.max(0, Number(input.pendingCommunityTxCount || 0));
  if (pendingTxCount > 0) {
    blockers.push('There are still pending financial transactions for this group');
  }

  const allFinancialInvolvementDone =
    allCyclesFinished &&
    allContributionsPaid &&
    allMembersCollected &&
    outstandingCoverDebt === 0 &&
    pendingTxCount === 0;

  const eligibleForEndPrompt =
    allFinancialInvolvementDone &&
    input.community.status !== 'CANCELLED' &&
    input.community.status !== 'ARCHIVED';

  return {
    totalMembers,
    allCyclesFinished,
    allContributionsPaid,
    allMembersCollected,
    allFinancialInvolvementDone,
    eligibleForEndPrompt,
    outstandingCoverDebt,
    pendingTxCount,
    uncollectedUserIds,
    uncollectedAgentIds,
    blockers,
  };
}

export interface MemberCloseDecisionInput {
  ownerId: string;
  members: Array<{
    userId: string;
    status: string;
    endDecision?: string | null;
  }>;
}

export interface MemberCloseDecisionSummary {
  totalNonAdmin: number;
  respondedCount: number;
  pendingUserIds: string[];
  joinAgainUserIds: string[];
  exitedUserIds: string[];
  canAdminCloseLast: boolean;
}

export function evaluateMemberDecisionsForAdminClose(
  input: MemberCloseDecisionInput,
): MemberCloseDecisionSummary {
  const activeNonAdmin = input.members.filter(
    (m) => m.status === 'ACTIVE' && m.userId !== input.ownerId,
  );
  const joinAgainUserIds: string[] = [];
  const exitedUserIds: string[] = [];
  const pendingUserIds: string[] = [];

  for (const m of activeNonAdmin) {
    if (m.endDecision === 'JOIN_AGAIN') {
      joinAgainUserIds.push(m.userId);
    } else if (m.endDecision === 'EXITED') {
      exitedUserIds.push(m.userId);
    } else {
      pendingUserIds.push(m.userId);
    }
  }

  const respondedCount = joinAgainUserIds.length + exitedUserIds.length;
  return {
    totalNonAdmin: activeNonAdmin.length,
    respondedCount,
    pendingUserIds,
    joinAgainUserIds,
    exitedUserIds,
    canAdminCloseLast: pendingUserIds.length === 0,
  };
}

export function buildNextRoundName(currentName: string): string {
  const trimmed = (currentName || 'Ajo Circle').trim();
  const match = trimmed.match(/^(.*)\s+\(Round\s+(\d+)\)$/i);
  if (match) {
    const base = match[1].trim();
    const nextRound = Number(match[2]) + 1;
    return `${base} (Round ${nextRound})`.slice(0, 100);
  }
  return `${trimmed} (Round 2)`.slice(0, 100);
}

export interface ArchiveMemberInput {
  communityId: string;
  userId: string;
  username: string;
  displayName: string;
  finalScore: number;
  payoutPosition: number | null;
  totalContributed: number;
  totalCollected: number;
  decision: 'JOIN_AGAIN' | 'EXITED' | 'ADMIN_CLOSED' | 'ADMIN_JOIN_AGAIN';
  reason?: string;
}

export function buildArchivedMemberSnapshot(input: ArchiveMemberInput) {
  return {
    communityId: input.communityId,
    userId: input.userId,
    username: input.username,
    displayName: input.displayName,
    finalScore: Number(input.finalScore || 500),
    payoutPosition: input.payoutPosition,
    totalContributed: Number(Number(input.totalContributed || 0).toFixed(2)),
    totalCollected: Number(Number(input.totalCollected || 0).toFixed(2)),
    decision: input.decision,
    reason: input.reason || input.decision,
  };
}
