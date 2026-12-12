import { Body, Controller, ForbiddenException, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Min,
  Max,
} from 'class-validator';
import { CommunityService } from './community.service';
import { CommunityLifecycleService } from './community-lifecycle.service';
import { Frequency, PayoutOrder, CommunityVisibility } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt.guard';

class CreateCommunityDto {
  @IsString()
  @Length(2, 100)
  name!: string;

  @IsNumber()
  @Min(500)
  contributionAmount!: number;

  @IsIn(['WEEKLY', 'BIWEEKLY', 'MONTHLY'])
  frequency!: Frequency;

  @IsInt()
  @Min(2)
  @Max(1000)
  memberLimit!: number;

  @IsIn(['RANDOM', 'ADMIN_ASSIGNED'])
  payoutOrder!: PayoutOrder;

  @IsIn(['PUBLIC', 'PRIVATE'])
  visibility!: CommunityVisibility;

  @IsInt()
  @Min(1)
  @Max(7)
  graceDays!: number;
}

class EndDecisionDto {
  @IsIn(['JOIN_AGAIN', 'EXITED'])
  decision!: 'JOIN_AGAIN' | 'EXITED';
}

class CloseArchiveDto {
  @IsOptional()
  @IsIn(['CLOSE_AND_ARCHIVE', 'JOIN_AGAIN_AND_CLOSE'])
  action?: 'CLOSE_AND_ARCHIVE' | 'JOIN_AGAIN_AND_CLOSE';
}

@Controller('communities')
export class CommunityController {
  constructor(
    private communities: CommunityService,
    private lifecycle: CommunityLifecycleService,
  ) {}

  @Get()
  findAll(@Query('q') q?: string) {
    return this.communities.findAll(q);
  }

  @UseGuards(JwtAuthGuard)
  @Get('mine')
  mine(@Req() req: any) {
    return this.communities.findMine(req.user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Get('archive')
  archive(@Req() req: any) {
    return this.lifecycle.getArchiveList(req.user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':communityId/former-members')
  formerMembers(@Param('communityId') communityId: string, @Req() req: any) {
    return this.communities.formerMembers(communityId, req.user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':communityId')
  findOne(@Param('communityId') communityId: string, @Req() req: any) {
    return this.communities.findOne(communityId, req.user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Post('owner/:ownerId')
  create(
    @Param('ownerId') ownerId: string,
    @Body() d: CreateCommunityDto,
    @Req() req: any,
  ) {
    if (req.user.sub !== ownerId) {
      throw new ForbiddenException('You can only create communities as yourself');
    }
    return this.communities.create(ownerId, d);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':communityId/join/:userId')
  join(
    @Param('communityId') communityId: string,
    @Param('userId') userId: string,
    @Req() req: any,
  ) {
    if (req.user.sub !== userId) {
      throw new ForbiddenException('You can only join communities as yourself');
    }
    return this.communities.join(userId, communityId);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':communityId/cancel')
  cancel(@Param('communityId') communityId: string, @Req() req: any) {
    return this.lifecycle.cancelGroup(communityId, req.user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':communityId/end-decision')
  endDecision(
    @Param('communityId') communityId: string,
    @Body() d: EndDecisionDto,
    @Req() req: any,
  ) {
    return this.lifecycle.submitMemberDecision(communityId, req.user.sub, d.decision);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':communityId/close-archive')
  closeArchive(
    @Param('communityId') communityId: string,
    @Body() d: CloseArchiveDto,
    @Req() req: any,
  ) {
    return this.lifecycle.adminCloseAndArchive(
      communityId,
      req.user.sub,
      d?.action || 'CLOSE_AND_ARCHIVE',
    );
  }
}
