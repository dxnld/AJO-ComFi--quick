import { Injectable, BadRequestException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { randomUUID } from 'crypto';
import { ScoreService } from '../score.service';
import { CeloAgentService } from '../celo/agent.service';
import { CommunityLifecycleService } from './community-lifecycle.service';

@Injectable()
export class ContributionService {
  constructor(
    private prisma: PrismaService,
    private score: ScoreService,
    @Optional() private agent?: CeloAgentService,
    @Optional() private lifecycle?: CommunityLifecycleService,
  ) {}

  async contribute(communityId: string, userId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const community = await tx.community.findUnique({
        where: { id: communityId },
      });

      if (!community) {
        throw new BadRequestException('Community not found');
      }
      if (community.status !== 'ACTIVE') {
        throw new BadRequestException(
          'This Ajo has not started yet. It starts when all members have joined.',
        );
      }

      if (!community.drawnAt) {
        throw new BadRequestException('The admin must run the draw before contributions can start.');
      }

      const activeMembers = await tx.communityMember.count({
        where: { communityId, status: 'ACTIVE' },
      });
      if (community.currentCycle > activeMembers) {
        throw new BadRequestException('This Ajo has completed all its cycles');
      }

      const membership = await tx.communityMember.findUnique({
        where: { communityId_userId: { communityId, userId } },
      });

      if (!membership) {
        throw new BadRequestException('You are not a member of this community');
      }

      const existing = await tx.contribution.findUnique({
        where: {
          communityId_userId_cycle: {
            communityId,
            userId,
            cycle: community.currentCycle,
          },
        },
      });

      if (existing) {
        throw new BadRequestException('Already contributed this cycle');
      }

      const contribAmount = Number(community.contributionAmount);
      const debited = await tx.wallet.updateMany({
        where: { userId, available: { gte: contribAmount } },
        data: { available: { decrement: contribAmount } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient wallet balance');
      }

      await tx.transaction.create({
        data: {
          userId,
          type: 'CONTRIBUTION',
          amount: contribAmount,
          status: 'COMPLETED',
          reference: `CTR-${randomUUID()}`,
          metadata: { communityId, cycle: community.currentCycle },
        },
      });

      const contribution = await tx.contribution.create({
        data: {
          communityId,
          userId,
          amount: contribAmount,
          cycle: community.currentCycle,
        },
      });

      const memberCount = await tx.communityMember.count({
        where: { communityId, status: 'ACTIVE' },
      });

      const contributedCount = await tx.contribution.count({
        where: { communityId, cycle: community.currentCycle },
      });

      let cycleComplete = false;
      let payout: any = null;
      if (contributedCount >= memberCount) {
        cycleComplete = true;
        const potAmount = contribAmount * memberCount;
        const recipient = await tx.communityMember.findFirst({
          where: { communityId, position: community.currentCycle },
        });
        if (recipient) {
          await tx.wallet.update({
            where: { userId: recipient.userId },
            data: { available: { increment: potAmount } },
          });
          const reference = 'PAY-' + randomUUID();
          await tx.transaction.create({
            data: {
              userId: recipient.userId,
              type: 'PAYOUT',
              amount: potAmount,
              status: 'COMPLETED',
              reference,
              metadata: { communityId, cycle: community.currentCycle },
            },
          });
          payout = { userId: recipient.userId, amount: potAmount, reference };
        }
        const isLastCycle = community.currentCycle >= memberCount;
        await tx.community.update({
          where: { id: communityId },
          data: {
            currentCycle: { increment: 1 },
            ...(isLastCycle ? { status: 'COMPLETED' } : {}),
          },
        });
      }

      return { contribution, cycleComplete, payout };
    });

    try {
      const c = await this.prisma.community.findUnique({ where: { id: communityId } });
      if (c && c.startedAt) {
        const periodMs =
          (c.frequency === 'MONTHLY' ? 30 : c.frequency === 'BIWEEKLY' ? 14 : 7) * 86400000;
        const cycle = result.contribution.cycle;
        const cycleStart = new Date(c.startedAt).getTime() + (cycle - 1) * periodMs;
        const due = cycleStart + periodMs;
        const graceEnd = due + c.graceDays * 86400000;
        const now = Date.now();
        let event = 'ON_TIME_CONTRIBUTION';
        if (now <= cycleStart + periodMs / 2) event = 'EARLY_CONTRIBUTION';
        else if (now > graceEnd) event = 'LATE_AFTER_GRACE';
        else if (now > due) event = 'LATE_WITHIN_GRACE';
        await this.score.apply(userId, event);
        if (result.cycleComplete) {
          const members = await this.prisma.communityMember.findMany({
            where: { communityId, status: 'ACTIVE' },
          });
          for (const m of members) await this.score.apply(m.userId, 'CYCLE_COMPLETED');
        }
      }
    } catch {
      // scoring must never break a contribution
    }
    try {
      if (result.cycleComplete) {
        const named = await this.prisma.community.findUnique({
          where: { id: communityId },
          select: { name: true },
        });
        const name = named?.name || 'your Ajo';
        const ms = await this.prisma.communityMember.findMany({
          where: { communityId, status: 'ACTIVE' },
          select: { userId: true },
        });
        const rows = ms.map((m) => {
          const paid = result.payout && m.userId === result.payout.userId;
          return {
            userId: m.userId,
            title: paid ? 'You received your payout' : 'Cycle complete',
            body: paid
              ? 'You received ₦' + Number(result.payout.amount).toLocaleString('en-NG') + ' from ' + name + '.'
              : 'A cycle of ' + name + ' is complete and the pot has been paid out.',
          };
        });
        await this.prisma.notification.createMany({ data: rows });
        if (result.payout) {
          const recipient = await this.prisma.user
            .findUnique({
              where: { id: result.payout.userId },
              select: { username: true },
            })
            .catch(() => null);
          await this.agent?.onCycleCompleted(
            name,
            result.contribution.cycle,
            Number(result.payout.amount || 0),
            recipient?.username,
          );
        }
        await this.lifecycle?.ensureCompletionPromptIfEligible(communityId);
      }
    } catch {
      // notifications must never break a contribution
    }
    return result;
  }

  async findByCommunity(communityId: string) {
    return this.prisma.contribution.findMany({
      where: { communityId },
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { username: true, displayName: true } } },
    });
  }
}
