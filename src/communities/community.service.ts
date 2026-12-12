import { Injectable, BadRequestException, ForbiddenException, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { Frequency, PayoutOrder, CommunityVisibility } from '@prisma/client';
import { CommunityLifecycleService } from './community-lifecycle.service';

@Injectable()
export class CommunityService {
  constructor(
    private prisma: PrismaService,
    @Optional() private lifecycle?: CommunityLifecycleService,
  ) {}

  async create(
    ownerId: string,
    data: {
      name: string;
      contributionAmount: number;
      frequency: Frequency;
      memberLimit: number;
      payoutOrder: PayoutOrder;
      visibility: CommunityVisibility;
      graceDays: number;
    },
  ) {
    if (data.graceDays < 1 || data.graceDays > 7) {
      throw new BadRequestException('Grace period must be 1-7 days');
    }

    return this.prisma.$transaction(async (tx) => {
      const community = await tx.community.create({
        data: {
          ...data,
          ownerId,
          status: 'FILLING',
          currentCycle: 1,
        },
      });
      await tx.communityMember.create({
        data: {
          communityId: community.id,
          userId: ownerId,
          position: 1,
          status: 'ACTIVE',
        },
      });
      return community;
    });
  }

  async join(userId: string, communityId: string) {
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.community.findUnique({
        where: { id: communityId },
        include: { members: true },
      });

      if (!c || c.status !== 'FILLING') {
        throw new BadRequestException('Community is not accepting members');
      }

      const agentCount =
        (await (tx as any).agentCircleMembership
          ?.count({ where: { communityId, status: 'ACTIVE' } })
          .catch(() => 0)) ?? 0;

      const totalExisting = c.members.length + agentCount;

      if (totalExisting >= c.memberLimit) {
        throw new BadRequestException('Community is full');
      }

      if (c.members.some((m) => m.userId === userId)) {
        throw new BadRequestException('Already a member');
      }

      await tx.communityMember.create({
        data: {
          communityId,
          userId,
          position: totalExisting + 1,
          status: 'ACTIVE',
        },
      });

      const count = totalExisting + 1;

      if (count >= c.memberLimit) {
        await tx.community.update({
          where: { id: communityId },
          data: { status: 'ACTIVE' },
        });
      }

      return {
        joined: true,
        members: count,
      };
    });
  }

  private async getAgentMembershipsByCommunity(communityIds: string[]) {
    if (!communityIds.length || !(this.prisma as any).agentCircleMembership) {
      return new Map<string, any[]>();
    }
    const rows = await (this.prisma as any).agentCircleMembership
      .findMany({
        where: { communityId: { in: communityIds }, status: 'ACTIVE' },
        include: { agent: true },
      })
      .catch(() => []);
    const map = new Map<string, any[]>();
    for (const row of rows) {
      const list = map.get(row.communityId) || [];
      list.push(row);
      map.set(row.communityId, list);
    }
    return map;
  }

  async findAll(q?: string) {
    const rawCommunities = await this.prisma.community.findMany({
      where: {
        visibility: 'PUBLIC',
        status: { in: ['FILLING', 'ACTIVE', 'COMPLETED'] },
        ...(q ? { name: { contains: q.trim(), mode: 'insensitive' } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: { members: true },
    });
    const communities = rawCommunities.filter(
      (c: any) => c.status !== 'ARCHIVED' && c.status !== 'CANCELLED',
    );
    const agentMap = await this.getAgentMembershipsByCommunity(
      communities.map((c: any) => c.id),
    );
    return communities.map((c: any) => {
      const humanCount = Array.isArray(c.members) ? c.members.length : 0;
      const agentCount = (agentMap.get(c.id) || []).length;
      return {
        ...c,
        contributionAmount: Number(c.contributionAmount),
        memberCount: humanCount + agentCount,
        agentCount,
        members: undefined,
      };
    });
  }

  async findMine(userId: string) {
    const memberships = await this.prisma.communityMember.findMany({
      where: { userId },
      select: { communityId: true, position: true, status: true },
    });
    const memberMap = new Map<string, any>(
      memberships.map((m) => [m.communityId, m]),
    );
    const memberIds = Array.from(memberMap.keys());
    const rawAll = await this.prisma.community.findMany({
      where: {
        OR: [{ ownerId: userId }, { id: { in: memberIds } }],
        status: { in: ['FILLING', 'ACTIVE', 'COMPLETED'] },
      },
      orderBy: { createdAt: 'desc' },
      include: { members: true },
    });
    const all = rawAll.filter(
      (c: any) => c.status !== 'ARCHIVED' && c.status !== 'CANCELLED',
    );
    const agentMap = await this.getAgentMembershipsByCommunity(
      all.map((c: any) => c.id),
    );

    return Promise.all(
      all.map(async (c: any) => {
        const membersList: any[] = Array.isArray(c.members) ? c.members : [];
        const agentList: any[] = agentMap.get(c.id) || [];
        const activeCount =
          membersList.filter((m) => m.status === 'ACTIVE').length +
          agentList.length;
        const cycle = Math.min(c.currentCycle, activeCount || 1);
        const contribs = await this.prisma.contribution.findMany({
          where: { communityId: c.id, cycle },
          select: { userId: true },
        });
        const agentPaidCount = agentList.filter(
          (a) => Number(a.lastPaidCycle) >= cycle,
        ).length;
        const mine = memberMap.get(c.id);
        let collectionDate: Date | null = null;
        let daysLeft: number | null = null;
        if (c.drawnAt && c.startedAt && mine?.position) {
          const d = new Date(c.startedAt);
          if (c.frequency === 'MONTHLY') d.setMonth(d.getMonth() + mine.position);
          else d.setDate(d.getDate() + mine.position * (c.frequency === 'BIWEEKLY' ? 14 : 7));
          collectionDate = d;
          daysLeft = Math.max(0, Math.ceil((d.getTime() - Date.now()) / 86400000));
        }

        return {
          ...c,
          contributionAmount: Number(c.contributionAmount),
          memberCount: membersList.length + agentList.length,
          agentCount: agentList.length,
          contributedCount: contribs.length + agentPaidCount,
          iContributed: contribs.some((x) => x.userId === userId),
          myPosition: c.drawnAt ? (mine?.position ?? null) : null,
          collectionDate,
          daysLeft,
          isMember: memberMap.has(c.id),
          isOwner: c.ownerId === userId,
          members: undefined,
        };
      }),
    );
  }

  async formerMembers(communityId: string, userId: string) {
    const c = await this.prisma.community.findUnique({ where: { id: communityId } });
    if (!c) throw new NotFoundException('Community not found');
    const me = await this.prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });
    if (!me && c.ownerId !== userId) {
      throw new ForbiddenException('Only members can view former members');
    }
    const rows: any[] = await this.prisma.formerMember.findMany({
      where: { communityId },
      orderBy: [{ payoutPosition: 'asc' }, { removedAt: 'desc' }],
    });
    const missingUserIds = Array.from(
      new Set(rows.filter((r) => !r.username).map((r) => r.userId)),
    );
    const missingUsers = missingUserIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: missingUserIds } },
          select: { id: true, username: true, displayName: true, ajoScore: true },
        })
      : [];
    const uMap = new Map(missingUsers.map((u) => [u.id, u]));
    return rows.map((f) => {
      const u = uMap.get(f.userId);
      return {
        id: f.id,
        userId: f.userId,
        username: f.username || u?.username || 'member',
        displayName: f.displayName || u?.displayName || 'Member',
        finalScore: f.finalScore ?? u?.ajoScore ?? 500,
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
      };
    });
  }

  async findOne(communityId: string, userId: string) {
    const c: any = await this.prisma.community.findUnique({
      where: { id: communityId },
      include: { members: true },
    });
    if (!c) throw new NotFoundException('Community not found');
    const membersList: any[] = Array.isArray(c.members) ? c.members : [];
    const isMember = membersList.some((m) => m.userId === userId);
    if (c.visibility === 'PRIVATE' && !isMember && c.ownerId !== userId) {
      throw new ForbiddenException('Private circle');
    }
    if (this.lifecycle && (isMember || c.ownerId === userId)) {
      await this.lifecycle.ensureCompletionPromptIfEligible(communityId).catch(() => false);
    }
    const userIds = membersList.map((m) => m.userId);
    const [users, agentMap, lifecycle] = await Promise.all([
      userIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, username: true, displayName: true, ajoScore: true },
          })
        : [],
      this.getAgentMembershipsByCommunity([communityId]),
      this.lifecycle && (isMember || c.ownerId === userId)
        ? this.lifecycle.computeLifecycleSnapshot(communityId, userId).catch(() => null)
        : Promise.resolve(null),
    ]);
    const agentRows = agentMap.get(communityId) || [];
    const userMap = new Map(users.map((u) => [u.id, u]));
    return {
      ...c,
      contributionAmount: Number(c.contributionAmount),
      memberCount: membersList.length + agentRows.length,
      agentCount: agentRows.length,
      isMember,
      isOwner: c.ownerId === userId,
      lifecycle,
      members: membersList
        .slice()
        .sort((a, b) => a.position - b.position)
        .map((m) => ({
          userId: m.userId,
          position: c.drawnAt ? m.position : null,
          status: m.status,
          joinedAt: m.joinedAt,
          endDecision: m.endDecision || null,
          endDecidedAt: m.endDecidedAt || null,
          username: userMap.get(m.userId)?.username || 'member',
          displayName: userMap.get(m.userId)?.displayName || 'Member',
          ajoScore: userMap.get(m.userId)?.ajoScore ?? 500,
        })),
      agentMembers: agentRows
        .slice()
        .sort((a, b) => a.position - b.position)
        .map((am) => ({
          agentId: am.agentId,
          name: am.agent?.name || 'Bee Agent',
          walletAddress: am.agent?.walletAddress || '',
          agentScore: Number(am.agent?.agentScore ?? 620),
          position: c.drawnAt ? am.position : null,
          status: am.status,
          coveredDebt: Number(am.coveredDebt || 0),
          coveredByAgentId: am.coveredByAgentId || null,
          lastPaidCycle: Number(am.lastPaidCycle || 0),
          joinedAt: am.joinedAt,
          isAgent: true as const,
        })),
    };
  }
}
