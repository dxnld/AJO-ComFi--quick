import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import {
  buildArchivedMemberSnapshot,
  buildNextRoundName,
  canAdminCancelCommunity,
  evaluateFinancialCompletion,
  evaluateMemberDecisionsForAdminClose,
  FinancialCompletionStatus,
  MemberCloseDecisionSummary,
  MemberEndDecision,
} from './community-lifecycle.rules';

export interface CommunityLifecycleSnapshot {
  canCancel: boolean;
  cancelReason?: string;
  completion: FinancialCompletionStatus;
  decisions: MemberCloseDecisionSummary;
  memberChoices: Array<{
    userId: string;
    username: string;
    displayName: string;
    isAdmin: boolean;
    decision: 'PENDING' | 'JOIN_AGAIN' | 'EXITED' | 'ADMIN_LAST';
    decidedAt: Date | null;
  }>;
  myDecision: MemberEndDecision | null;
  promptPosted: boolean;
  archivedAt: Date | null;
  cancelledAt: Date | null;
  renewedToId: string | null;
}

@Injectable()
export class CommunityLifecycleService {
  constructor(private prisma: PrismaService) {}

  async computeLifecycleSnapshot(
    communityId: string,
    viewerUserId?: string,
  ): Promise<CommunityLifecycleSnapshot> {
    const community: any = await this.prisma.community.findUnique({
      where: { id: communityId },
      include: { members: true },
    });
    if (!community) {
      throw new NotFoundException('Community not found');
    }

    const humanMembers: any[] = Array.isArray(community.members) ? community.members : [];
    const activeHumans = humanMembers.filter((m) => m.status === 'ACTIVE');

    const agentRows: any[] =
      (await (this.prisma as any).agentCircleMembership
        ?.findMany({ where: { communityId } })
        .catch(() => [])) ?? [];
    const activeAgents = agentRows.filter((a) => a.status === 'ACTIVE');

    const contributions = await this.prisma.contribution.findMany({
      where: { communityId },
      select: { userId: true, cycle: true, amount: true },
    });

    const userIds = Array.from(
      new Set([community.ownerId, ...humanMembers.map((m) => m.userId)]),
    );

    const [users, txRows, agentPayoutActions] = await Promise.all([
      userIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, username: true, displayName: true, ajoScore: true },
          })
        : [],
      userIds.length
        ? this.prisma.transaction.findMany({
            where: {
              userId: { in: userIds },
              type: { in: ['PAYOUT', 'CONTRIBUTION', 'TRANSFER_IN', 'TRANSFER_OUT'] },
            },
            select: { userId: true, type: true, status: true, amount: true, metadata: true },
          })
        : [],
      activeAgents.length && (this.prisma as any).agentAction
        ? (this.prisma as any).agentAction
            .findMany({
              where: {
                agentId: { in: activeAgents.map((a) => a.agentId) },
                actionType: 'CIRCLE_PAYOUT',
                decision: 'EXECUTED',
              },
              select: { agentId: true, metadata: true },
            })
            .catch(() => [])
        : [],
    ]);

    const communityTxs = txRows.filter(
      (t: any) => t?.metadata && t.metadata.communityId === communityId,
    );
    const pendingCommunityTxCount = communityTxs.filter(
      (t: any) => t.status === 'PENDING',
    ).length;
    const completedHumanPayoutUserIds: string[] = Array.from(
      new Set<string>(
        communityTxs
          .filter((t: any) => t.type === 'PAYOUT' && t.status === 'COMPLETED')
          .map((t: any) => String(t.userId)),
      ),
    );
    const completedAgentPayoutIds: string[] = Array.from(
      new Set<string>(
        (agentPayoutActions || [])
          .filter((a: any) => a?.metadata && a.metadata.communityId === communityId)
          .map((a: any) => String(a.agentId)),
      ),
    );

    const completion = evaluateFinancialCompletion({
      community: {
        id: community.id,
        status: community.status,
        drawnAt: community.drawnAt,
        currentCycle: community.currentCycle,
        contributionAmount: Number(community.contributionAmount),
      },
      humanMembers: activeHumans.map((m) => ({
        userId: m.userId,
        position: m.position,
        status: m.status,
        endDecision: m.endDecision ?? null,
      })),
      agentMembers: activeAgents.map((a) => ({
        agentId: a.agentId,
        position: a.position,
        status: a.status,
        lastPaidCycle: Number(a.lastPaidCycle || 0),
        coveredDebt: Number(a.coveredDebt || 0),
      })),
      contributions: contributions.map((c) => ({
        userId: c.userId,
        cycle: c.cycle,
      })),
      completedHumanPayoutUserIds,
      completedAgentPayoutIds,
      pendingCommunityTxCount,
    });

    const decisions = evaluateMemberDecisionsForAdminClose({
      ownerId: community.ownerId,
      members: activeHumans.map((m) => ({
        userId: m.userId,
        status: m.status,
        endDecision: m.endDecision ?? null,
      })),
    });

    const userMap = new Map(users.map((u) => [u.id, u]));
    const memberChoices = activeHumans
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((m) => {
        const u = userMap.get(m.userId);
        const isAdmin = m.userId === community.ownerId;
        const decision: 'PENDING' | 'JOIN_AGAIN' | 'EXITED' | 'ADMIN_LAST' = isAdmin
          ? 'ADMIN_LAST'
          : m.endDecision === 'JOIN_AGAIN'
            ? 'JOIN_AGAIN'
            : m.endDecision === 'EXITED'
              ? 'EXITED'
              : 'PENDING';
        return {
          userId: m.userId,
          username: u?.username || 'member',
          displayName: u?.displayName || 'Member',
          isAdmin,
          decision,
          decidedAt: m.endDecidedAt || null,
        };
      });

    const cancelCheck = canAdminCancelCommunity({
      ownerId: community.ownerId,
      actorUserId: viewerUserId || '',
      status: community.status,
      drawnAt: community.drawnAt,
      contributionCount: contributions.length,
    });

    const viewerMembership = viewerUserId
      ? activeHumans.find((m) => m.userId === viewerUserId)
      : null;

    return {
      canCancel: cancelCheck.allowed,
      ...(cancelCheck.reason ? { cancelReason: cancelCheck.reason } : {}),
      completion,
      decisions,
      memberChoices,
      myDecision:
        viewerMembership?.endDecision === 'JOIN_AGAIN' ||
        viewerMembership?.endDecision === 'EXITED'
          ? viewerMembership.endDecision
          : null,
      promptPosted: Boolean(community.renewalPromptPostedAt),
      archivedAt: community.archivedAt || null,
      cancelledAt: community.cancelledAt || null,
      renewedToId: community.renewedToId || null,
    };
  }

  async ensureCompletionPromptIfEligible(communityId: string): Promise<boolean> {
    const community: any = await this.prisma.community.findUnique({
      where: { id: communityId },
      include: { members: true },
    });
    if (
      !community ||
      community.status !== 'COMPLETED' ||
      community.renewalPromptPostedAt ||
      community.archivedAt ||
      community.cancelledAt
    ) {
      return false;
    }

    const snapshot = await this.computeLifecycleSnapshot(communityId, community.ownerId);
    if (!snapshot.completion.eligibleForEndPrompt) {
      return false;
    }

    const claimed = await this.prisma.community.updateMany({
      where: {
        id: communityId,
        status: 'COMPLETED',
        renewalPromptPostedAt: null,
      },
      data: { renewalPromptPostedAt: new Date() },
    });
    if (claimed.count !== 1) return false;

    const activeHumans = (community.members || []).filter((m: any) => m.status === 'ACTIVE');
    await this.prisma.message.create({
      data: {
        communityId,
        userId: community.ownerId,
        content:
          '[All Cycles Complete] Every member has collected their payout and all financial commitments are settled. Choose "Join again" or "Exit group" below — the admin will accept last to close and archive this group.',
      },
    });

    if (activeHumans.length > 0) {
      await this.prisma.notification
        .createMany({
          data: activeHumans.map((m: any) => ({
            userId: m.userId,
            title: `${community.name} cycle finished`,
            body: 'All members have been paid out. Open the group chat to choose Join again or Exit group.',
          })),
        })
        .catch(() => {});
    }

    return true;
  }

  async cancelGroup(communityId: string, actorUserId: string) {
    const community: any = await this.prisma.community.findUnique({
      where: { id: communityId },
      include: { members: true },
    });
    if (!community) {
      throw new NotFoundException('Community not found');
    }

    const contributionCount = await this.prisma.contribution.count({
      where: { communityId },
    });
    const check = canAdminCancelCommunity({
      ownerId: community.ownerId,
      actorUserId,
      status: community.status,
      drawnAt: community.drawnAt,
      contributionCount,
    });
    if (!check.allowed) {
      if (community.ownerId !== actorUserId) {
        throw new ForbiddenException(check.reason);
      }
      throw new BadRequestException(check.reason);
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.community.updateMany({
        where: {
          id: communityId,
          ownerId: actorUserId,
          drawnAt: null,
          status: { in: ['FILLING', 'ACTIVE'] },
        },
        data: {
          status: 'CANCELLED',
          cancelledAt: now,
        },
      });
      if (updated.count !== 1) {
        throw new BadRequestException(
          'Cannot cancel this group after the payout draw has started',
        );
      }

      if ((tx as any).agentCircleMembership) {
        await (tx as any).agentCircleMembership
          .updateMany({
            where: { communityId, status: 'ACTIVE' },
            data: { status: 'REMOVED' },
          })
          .catch(() => {});
      }

      await tx.message.create({
        data: {
          communityId,
          userId: actorUserId,
          content:
            '[Group Cancelled] The group admin cancelled this circle before the payout draw.',
        },
      });

      const membersToNotify = (community.members || []).filter(
        (m: any) => m.status === 'ACTIVE',
      );
      if (membersToNotify.length > 0) {
        await tx.notification.createMany({
          data: membersToNotify.map((m: any) => ({
            userId: m.userId,
            title: 'Group cancelled',
            body: `"${community.name}" was cancelled by the admin before the payout draw.`,
          })),
        });
      }
    });

    return {
      cancelled: true,
      communityId,
      status: 'CANCELLED',
      cancelledAt: now,
    };
  }

  async submitMemberDecision(
    communityId: string,
    userId: string,
    decision: MemberEndDecision,
  ) {
    if (decision !== 'JOIN_AGAIN' && decision !== 'EXITED') {
      throw new BadRequestException('Decision must be JOIN_AGAIN or EXITED');
    }

    const community: any = await this.prisma.community.findUnique({
      where: { id: communityId },
      include: { members: true },
    });
    if (!community) {
      throw new NotFoundException('Community not found');
    }
    if (community.status !== 'COMPLETED') {
      throw new BadRequestException(
        'Members can only choose Join again or Exit after all cycles complete',
      );
    }
    if (community.ownerId === userId) {
      throw new BadRequestException(
        'As group admin, you accept last to close and archive once all other members respond',
      );
    }

    const membership = (community.members || []).find(
      (m: any) => m.userId === userId && m.status === 'ACTIVE',
    );
    if (!membership) {
      throw new ForbiddenException('You are not an active member of this group');
    }

    const snapshot = await this.computeLifecycleSnapshot(communityId, userId);
    if (!snapshot.completion.eligibleForEndPrompt) {
      throw new BadRequestException(
        snapshot.completion.blockers[0] ||
          'All members must collect payouts and settle financial obligations first',
      );
    }

    await this.ensureCompletionPromptIfEligible(communityId);

    const now = new Date();
    await this.prisma.communityMember.update({
      where: { communityId_userId: { communityId, userId } },
      data: {
        endDecision: decision,
        endDecidedAt: now,
      },
    });

    const label = decision === 'JOIN_AGAIN' ? 'Join again' : 'Exit group';
    await this.prisma.message.create({
      data: {
        communityId,
        userId,
        content: `[Member Decision] Selected: ${label}`,
      },
    });

    const updatedSnapshot = await this.computeLifecycleSnapshot(communityId, userId);
    if (updatedSnapshot.decisions.canAdminCloseLast) {
      await this.prisma.notification
        .create({
          data: {
            userId: community.ownerId,
            title: 'Ready to close group',
            body: `All members in "${community.name}" have chosen Join again or Exit. Accept last to close and archive the group.`,
          },
        })
        .catch(() => {});
    }

    return {
      saved: true,
      decision,
      lifecycle: updatedSnapshot,
    };
  }

  async adminCloseAndArchive(
    communityId: string,
    adminUserId: string,
    action: 'CLOSE_AND_ARCHIVE' | 'JOIN_AGAIN_AND_CLOSE',
  ) {
    const community: any = await this.prisma.community.findUnique({
      where: { id: communityId },
      include: { members: true },
    });
    if (!community) {
      throw new NotFoundException('Community not found');
    }
    if (community.ownerId !== adminUserId) {
      throw new ForbiddenException('Only the group admin can close and archive this group');
    }
    if (community.status === 'ARCHIVED') {
      throw new BadRequestException('This group is already closed and archived');
    }
    if (community.status === 'CANCELLED') {
      throw new BadRequestException('Cancelled groups cannot be archived as completed');
    }
    if (community.status !== 'COMPLETED') {
      throw new BadRequestException(
        'Cannot close group until all cycles are completed and payouts collected',
      );
    }

    const snapshot = await this.computeLifecycleSnapshot(communityId, adminUserId);
    if (!snapshot.completion.eligibleForEndPrompt) {
      throw new BadRequestException(
        snapshot.completion.blockers[0] ||
          'All payouts and financial obligations must be completed before closing',
      );
    }
    if (!snapshot.decisions.canAdminCloseLast) {
      throw new BadRequestException(
        'Waiting for every member to choose Join again or Exit group before the admin accepts last to close',
      );
    }

    if (
      action === 'JOIN_AGAIN_AND_CLOSE' &&
      snapshot.decisions.joinAgainUserIds.length === 0
    ) {
      throw new BadRequestException(
        'No other members chose Join again. Use Close & Archive instead.',
      );
    }

    const activeHumans = (community.members || []).filter((m: any) => m.status === 'ACTIVE');
    const userIds = activeHumans.map((m: any) => m.userId);
    const [users, contributions, payoutTxs] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, username: true, displayName: true, ajoScore: true },
      }),
      this.prisma.contribution.findMany({
        where: { communityId },
        select: { userId: true, amount: true },
      }),
      this.prisma.transaction.findMany({
        where: { userId: { in: userIds }, type: 'PAYOUT', status: 'COMPLETED' },
        select: { userId: true, amount: true, metadata: true },
      }),
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const contribByUser = new Map<string, number>();
    for (const c of contributions) {
      contribByUser.set(
        c.userId,
        (contribByUser.get(c.userId) || 0) + Number(c.amount || 0),
      );
    }
    const collectedByUser = new Map<string, number>();
    for (const t of payoutTxs as any[]) {
      if (t?.metadata && t.metadata.communityId === communityId) {
        collectedByUser.set(
          t.userId,
          (collectedByUser.get(t.userId) || 0) + Number(t.amount || 0),
        );
      }
    }

    const now = new Date();
    const outcome = await this.prisma.$transaction(async (tx) => {
      let renewedCommunityId: string | null = null;
      let renewedName: string | null = null;

      if (action === 'JOIN_AGAIN_AND_CLOSE') {
        const returningIds = [
          adminUserId,
          ...snapshot.decisions.joinAgainUserIds.filter((id) => id !== adminUserId),
        ];
        renewedName = buildNextRoundName(community.name);
        const created = await tx.community.create({
          data: {
            ownerId: adminUserId,
            name: renewedName,
            contributionAmount: community.contributionAmount,
            frequency: community.frequency,
            memberLimit: community.memberLimit,
            payoutOrder: community.payoutOrder,
            visibility: community.visibility,
            graceDays: community.graceDays,
            currentCycle: 1,
            status: returningIds.length >= community.memberLimit ? 'ACTIVE' : 'FILLING',
          },
        });
        renewedCommunityId = created.id;

        for (let i = 0; i < returningIds.length; i++) {
          await tx.communityMember.create({
            data: {
              communityId: created.id,
              userId: returningIds[i],
              position: i + 1,
              status: 'ACTIVE',
            },
          });
        }
      }

      const archivedUpdate = await tx.community.updateMany({
        where: { id: communityId, status: 'COMPLETED' },
        data: {
          status: 'ARCHIVED',
          archivedAt: now,
          ...(renewedCommunityId ? { renewedToId: renewedCommunityId } : {}),
        },
      });
      if (archivedUpdate.count !== 1) {
        throw new BadRequestException('Group could not be closed because it is not in COMPLETED state');
      }

      const existingArchive = await tx.formerMember.findMany({
        where: { communityId },
        select: { userId: true },
      });
      const existingArchivedUsers = new Set(existingArchive.map((e) => e.userId));

      for (const m of activeHumans) {
        if (existingArchivedUsers.has(m.userId)) continue;
        const u = userMap.get(m.userId);
        const isAdmin = m.userId === adminUserId;
        const decision: 'JOIN_AGAIN' | 'EXITED' | 'ADMIN_CLOSED' | 'ADMIN_JOIN_AGAIN' =
          isAdmin
            ? action === 'JOIN_AGAIN_AND_CLOSE'
              ? 'ADMIN_JOIN_AGAIN'
              : 'ADMIN_CLOSED'
            : m.endDecision === 'JOIN_AGAIN'
              ? 'JOIN_AGAIN'
              : 'EXITED';

        const snap = buildArchivedMemberSnapshot({
          communityId,
          userId: m.userId,
          username: u?.username || 'member',
          displayName: u?.displayName || 'Member',
          finalScore: u?.ajoScore ?? 500,
          payoutPosition: m.position ?? null,
          totalContributed: contribByUser.get(m.userId) || 0,
          totalCollected: collectedByUser.get(m.userId) || 0,
          decision,
        });

        await tx.formerMember.create({
          data: {
            ...snap,
            removedAt: now,
          },
        });
      }

      await tx.message.create({
        data: {
          communityId,
          userId: adminUserId,
          content: renewedCommunityId
            ? `[Group Closed & Archived] Admin accepted last to close this group and save all ${activeHumans.length} members to the archive list. Returning members have been added to "${renewedName}".`
            : `[Group Closed & Archived] Admin accepted last to close this group and save all ${activeHumans.length} members' details to the archive list.`,
        },
      });

      if (userIds.length > 0) {
        await tx.notification.createMany({
          data: userIds.map((uid: string) => ({
            userId: uid,
            title: 'Group closed & archived',
            body: renewedCommunityId
              ? `"${community.name}" has been archived and "${renewedName}" is open for returning members.`
              : `"${community.name}" has been closed by the admin and member details are saved in the archive list.`,
          })),
        });
      }

      return { renewedCommunityId, renewedName };
    });

    return {
      closed: true,
      archived: true,
      communityId,
      status: 'ARCHIVED',
      archivedAt: now,
      ...outcome,
    };
  }

  async getArchiveList(userId: string) {
    const memberships = await this.prisma.communityMember.findMany({
      where: { userId },
      select: { communityId: true },
    });
    const formerRefs = await this.prisma.formerMember.findMany({
      where: { userId },
      select: { communityId: true },
    });
    const ids = Array.from(
      new Set([
        ...memberships.map((m) => m.communityId),
        ...formerRefs.map((f) => f.communityId),
      ]),
    );

    const archivedCircles = await this.prisma.community.findMany({
      where: {
        OR: [{ ownerId: userId }, ...(ids.length ? [{ id: { in: ids } }] : [])],
        status: { in: ['ARCHIVED', 'CANCELLED'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (archivedCircles.length === 0) return [];

    const archivedIds = archivedCircles.map((c) => c.id);
    const formerRows = await this.prisma.formerMember.findMany({
      where: { communityId: { in: archivedIds } },
      orderBy: [{ payoutPosition: 'asc' }, { removedAt: 'desc' }],
    });

    const missingUserIds = Array.from(
      new Set(formerRows.filter((f: any) => !f.username).map((f) => f.userId)),
    );
    const missingUsers = missingUserIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: missingUserIds } },
          select: { id: true, username: true, displayName: true, ajoScore: true },
        })
      : [];
    const uMap = new Map(missingUsers.map((u) => [u.id, u]));

    const formerByComm = new Map<string, any[]>();
    for (const f of formerRows as any[]) {
      const list = formerByComm.get(f.communityId) || [];
      const fallbackUser = uMap.get(f.userId);
      list.push({
        id: f.id,
        userId: f.userId,
        username: f.username || fallbackUser?.username || 'member',
        displayName: f.displayName || fallbackUser?.displayName || 'Member',
        finalScore: f.finalScore ?? fallbackUser?.ajoScore ?? 500,
        payoutPosition: f.payoutPosition ?? null,
        totalContributed:
          f.totalContributed !== null && f.totalContributed !== undefined
            ? Number(f.totalContributed)
            : null,
        totalCollected:
          f.totalCollected !== null && f.totalCollected !== undefined
            ? Number(f.totalCollected)
            : null,
        decision: f.decision || f.reason || 'ARCHIVED',
        reason: f.reason || null,
        removedAt: f.removedAt,
      });
      formerByComm.set(f.communityId, list);
    }

    return archivedCircles.map((c: any) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      contributionAmount: Number(c.contributionAmount),
      frequency: c.frequency,
      memberLimit: c.memberLimit,
      isOwner: c.ownerId === userId,
      createdAt: c.createdAt,
      startedAt: c.startedAt,
      drawnAt: c.drawnAt,
      cancelledAt: c.cancelledAt || null,
      archivedAt: c.archivedAt || null,
      renewedToId: c.renewedToId || null,
      members: formerByComm.get(c.id) || [],
    }));
  }
}
