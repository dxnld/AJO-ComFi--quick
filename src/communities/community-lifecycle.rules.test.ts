import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  buildArchivedMemberSnapshot,
  buildNextRoundName,
  canAdminCancelCommunity,
  evaluateFinancialCompletion,
  evaluateMemberDecisionsForAdminClose,
} from './community-lifecycle.rules';

test('canAdminCancelCommunity allows owner before draw in FILLING or ACTIVE status', () => {
  assert.deepEqual(
    canAdminCancelCommunity({
      ownerId: 'u1',
      actorUserId: 'u1',
      status: 'FILLING',
      drawnAt: null,
      contributionCount: 0,
    }),
    { allowed: true },
  );

  assert.deepEqual(
    canAdminCancelCommunity({
      ownerId: 'u1',
      actorUserId: 'u1',
      status: 'ACTIVE',
      drawnAt: null,
      contributionCount: 0,
    }),
    { allowed: true },
  );
});

test('canAdminCancelCommunity blocks non-admins and blocks after draw', () => {
  const nonAdmin = canAdminCancelCommunity({
    ownerId: 'u1',
    actorUserId: 'u2',
    status: 'FILLING',
    drawnAt: null,
    contributionCount: 0,
  });
  assert.equal(nonAdmin.allowed, false);
  assert.match(nonAdmin.reason || '', /Only the group admin/);

  const afterDraw = canAdminCancelCommunity({
    ownerId: 'u1',
    actorUserId: 'u1',
    status: 'ACTIVE',
    drawnAt: new Date(),
    contributionCount: 0,
  });
  assert.equal(afterDraw.allowed, false);
  assert.match(afterDraw.reason || '', /after the payout draw/);

  const withContribs = canAdminCancelCommunity({
    ownerId: 'u1',
    actorUserId: 'u1',
    status: 'ACTIVE',
    drawnAt: null,
    contributionCount: 1,
  });
  assert.equal(withContribs.allowed, false);
});

test('evaluateFinancialCompletion requires all cycles, payouts, and zero pending/cover debt', () => {
  const baseInput = {
    community: {
      id: 'c1',
      status: 'COMPLETED',
      drawnAt: new Date(),
      currentCycle: 3,
      contributionAmount: 5000,
    },
    humanMembers: [
      { userId: 'u1', position: 1, status: 'ACTIVE' },
      { userId: 'u2', position: 2, status: 'ACTIVE' },
    ],
    agentMembers: [],
    contributions: [
      { userId: 'u1', cycle: 1 },
      { userId: 'u2', cycle: 1 },
      { userId: 'u1', cycle: 2 },
      { userId: 'u2', cycle: 2 },
    ],
    completedHumanPayoutUserIds: ['u1', 'u2'],
    completedAgentPayoutIds: [],
    pendingCommunityTxCount: 0,
  };

  const ready = evaluateFinancialCompletion(baseInput);
  assert.equal(ready.allCyclesFinished, true);
  assert.equal(ready.allContributionsPaid, true);
  assert.equal(ready.allMembersCollected, true);
  assert.equal(ready.allFinancialInvolvementDone, true);
  assert.equal(ready.eligibleForEndPrompt, true);
  assert.equal(ready.blockers.length, 0);

  const missingPayout = evaluateFinancialCompletion({
    ...baseInput,
    completedHumanPayoutUserIds: ['u1'],
  });
  assert.equal(missingPayout.allMembersCollected, false);
  assert.equal(missingPayout.eligibleForEndPrompt, false);
  assert.deepEqual(missingPayout.uncollectedUserIds, ['u2']);

  const pendingTx = evaluateFinancialCompletion({
    ...baseInput,
    pendingCommunityTxCount: 1,
  });
  assert.equal(pendingTx.allFinancialInvolvementDone, false);
  assert.equal(pendingTx.eligibleForEndPrompt, false);

  const unpaidCoverDebt = evaluateFinancialCompletion({
    ...baseInput,
    community: { ...baseInput.community, currentCycle: 4 },
    agentMembers: [
      { agentId: 'a1', position: 3, status: 'ACTIVE', lastPaidCycle: 3, coveredDebt: 5000 },
    ],
    contributions: [
      ...baseInput.contributions,
      { userId: 'u1', cycle: 3 },
      { userId: 'u2', cycle: 3 },
    ],
    completedAgentPayoutIds: ['a1'],
  });
  assert.equal(unpaidCoverDebt.outstandingCoverDebt, 5000);
  assert.equal(unpaidCoverDebt.allFinancialInvolvementDone, false);
  assert.equal(unpaidCoverDebt.eligibleForEndPrompt, false);
});

test('evaluateMemberDecisionsForAdminClose ensures admin accepts last', () => {
  const waiting = evaluateMemberDecisionsForAdminClose({
    ownerId: 'admin1',
    members: [
      { userId: 'admin1', status: 'ACTIVE', endDecision: null },
      { userId: 'm1', status: 'ACTIVE', endDecision: 'JOIN_AGAIN' },
      { userId: 'm2', status: 'ACTIVE', endDecision: null },
    ],
  });
  assert.equal(waiting.canAdminCloseLast, false);
  assert.deepEqual(waiting.pendingUserIds, ['m2']);
  assert.deepEqual(waiting.joinAgainUserIds, ['m1']);

  const unlocked = evaluateMemberDecisionsForAdminClose({
    ownerId: 'admin1',
    members: [
      { userId: 'admin1', status: 'ACTIVE', endDecision: null },
      { userId: 'm1', status: 'ACTIVE', endDecision: 'JOIN_AGAIN' },
      { userId: 'm2', status: 'ACTIVE', endDecision: 'EXITED' },
    ],
  });
  assert.equal(unlocked.canAdminCloseLast, true);
  assert.equal(unlocked.respondedCount, 2);
  assert.deepEqual(unlocked.joinAgainUserIds, ['m1']);
  assert.deepEqual(unlocked.exitedUserIds, ['m2']);
});

test('buildNextRoundName and buildArchivedMemberSnapshot format cleanly', () => {
  assert.equal(buildNextRoundName('Lagos Savers'), 'Lagos Savers (Round 2)');
  assert.equal(buildNextRoundName('Lagos Savers (Round 2)'), 'Lagos Savers (Round 3)');

  const snap = buildArchivedMemberSnapshot({
    communityId: 'c1',
    userId: 'u2',
    username: 'terh2',
    displayName: 'Terh Partner',
    finalScore: 550,
    payoutPosition: 2,
    totalContributed: 10000,
    totalCollected: 10000,
    decision: 'JOIN_AGAIN',
  });
  assert.equal(snap.username, 'terh2');
  assert.equal(snap.finalScore, 550);
  assert.equal(snap.payoutPosition, 2);
  assert.equal(snap.decision, 'JOIN_AGAIN');
});
