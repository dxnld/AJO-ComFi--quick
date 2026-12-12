import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CommunityLifecycleService } from './community-lifecycle.service';

@Injectable()
export class MessageService {
  constructor(
    private prisma: PrismaService,
    @Optional() private lifecycle?: CommunityLifecycleService,
  ) {}

  private async assertCanAccess(communityId: string, userId: string) {
    const community = await this.prisma.community.findUnique({ where: { id: communityId } });
    if (!community) throw new NotFoundException('Community not found');
    if (community.ownerId === userId) return community;
    const member = await this.prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });
    if (!member) {
      throw new ForbiddenException('Join this circle to participate in circle chat');
    }
    return community;
  }

  async send(communityId: string, userId: string, content: string) {
    const community = await this.assertCanAccess(communityId, userId);
    if (community.status === 'CANCELLED' || community.status === 'ARCHIVED') {
      throw new BadRequestException('This group is closed and read-only');
    }
    const clean = (content || '').trim();
    if (!clean) {
      throw new ForbiddenException('Message cannot be empty');
    }
    return this.prisma.message.create({
      data: { communityId, userId, content: clean.slice(0, 1000) },
      include: { user: { select: { username: true, displayName: true } } },
    });
  }

  async findByCommunity(communityId: string) {
    if (this.lifecycle) {
      await this.lifecycle.ensureCompletionPromptIfEligible(communityId).catch(() => false);
    }
    return this.prisma.message.findMany({
      where: { communityId },
      orderBy: { createdAt: 'asc' },
      include: { user: { select: { username: true, displayName: true } } },
    });
  }
}
