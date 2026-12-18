import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { OtpIpLimitGuard } from './otp-ip-limit.guard';
import { OtpService } from './otp.service';

@Controller('auth')
@UseGuards(OtpIpLimitGuard)
export class OtpController {
  constructor(private otp: OtpService) {}

  @Post('send-otp')
  sendOtp(@Body('email') email?: string, @Body('phone') phone?: string) {
    return this.otp.sendOtp({ email, phone });
  }

  @Post('verify-otp')
  verifyOtp(
    @Body('code') code: string,
    @Body('email') email?: string,
    @Body('phone') phone?: string,
  ) {
    return this.otp.verifyOtp({ email, phone }, code);
  }
}
