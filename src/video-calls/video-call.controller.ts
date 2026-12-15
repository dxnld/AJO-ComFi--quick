import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { VideoCallGateway } from './video-call.gateway';

@Controller('communities')
export class VideoCallController {
  constructor(private videoCalls: VideoCallGateway) {}

  @UseGuards(JwtAuthGuard)
  @Get(':communityId/call')
  async getCallState(@Param('communityId') communityId: string, @Req() req: any) {
    await this.videoCalls.assertCommunityCallAccess(communityId, req.user.sub);
    return this.videoCalls.getRoomSnapshot(communityId);
  }
}
