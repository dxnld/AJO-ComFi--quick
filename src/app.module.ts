import './neon/neon.env';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { randomBytes } from 'crypto';

import { PrismaService } from './prisma.service';
import { PinGuard } from './pin.guard';

import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth.service';

import { OtpController } from './auth/otp.controller';
import { OtpService } from './auth/otp.service';

import { WalletController } from './wallet/wallet.controller';
import { WalletService } from './wallet/wallet.service';
import { WithdrawController } from './wallet/withdraw.controller';
import { PaystackController } from './wallet/paystack.controller';
import { PaystackService } from './wallet/paystack.service';

import { CommunityController } from './communities/community.controller';
import { CommunityCreateController } from './communities/community-create.controller';
import { CommunityDrawController } from './communities/community-draw.controller';
import { CommunityService } from './communities/community.service';
import { CommunityLifecycleService } from './communities/community-lifecycle.service';

import { MessageController } from './communities/message.controller';
import { MessageService } from './communities/message.service';

import { ContributionController } from './communities/contribution.controller';
import { ContributionService } from './communities/contribution.service';

import { ScoreService } from './score.service';
import { AjoScoreController } from './ajo-score/ajo-score.controller';

import { UsersController } from './users/users.controller';
import { ScoreReadController } from './users/score.controller';
import { KycController } from './kyc/kyc.controller';
import { NotificationsController } from './notifications/notifications.controller';

import { LendingController } from './lending/lending.controller';
import { LendingService } from './lending/lending.service';
import { CeloController } from './celo/celo.controller';
import { CeloService } from './celo/celo.service';
import { TextileService } from './celo/textile.service';
import { CeloAgentService, WellKnownAgentController } from './celo/agent.service';
import { NeonController } from './neon/neon.controller';
import { NeonService } from './neon/neon.service';
import { BeeAgentsController } from './bee-agents/bee-agents.controller';
import { BeeAgentsService } from './bee-agents/bee-agents.service';
import { VideoCallController } from './video-calls/video-call.controller';
import { VideoCallGateway } from './video-calls/video-call.gateway';

const RUNTIME_JWT_SECRET = process.env.JWT_SECRET || randomBytes(32).toString('hex');

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
    }),
    ScheduleModule.forRoot(),

    JwtModule.register({
      secret: RUNTIME_JWT_SECRET,
      signOptions: {
        expiresIn: '7d',
      },
    }),
  ],

  controllers: [
    KycController,
    NotificationsController,
    WithdrawController,
    ScoreReadController,
    CommunityDrawController,
    UsersController,
    CommunityCreateController,
    AuthController,
    OtpController,
    PaystackController,
    WalletController,
    CommunityController,
    MessageController,
    ContributionController,
    AjoScoreController,
    LendingController,
    CeloController,
    WellKnownAgentController,
    NeonController,
    BeeAgentsController,
    VideoCallController,
  ],

  providers: [
    PrismaService,
    PinGuard,
    AuthService,
    OtpService,
    PaystackService,
    WalletService,
    CommunityService,
    CommunityLifecycleService,
    MessageService,
    ContributionService,
    ScoreService,
    LendingService,
    CeloService,
    TextileService,
    CeloAgentService,
    NeonService,
    BeeAgentsService,
    VideoCallGateway,
  ],
})
export class AppModule {}
