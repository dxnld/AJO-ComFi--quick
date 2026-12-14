import { Body, Controller, Get, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { IsEmail, IsOptional, IsString, Length, Matches, MinLength } from 'class-validator';
import { AuthService } from '../auth.service';
import { JwtAuthGuard } from './jwt.guard';

class RegisterDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9]{10,15}$/)
  phone?: string;

  @IsString()
  @MinLength(2)
  username!: string;

  @IsString()
  @MinLength(2)
  displayName!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'PIN must be 6 digits' })
  pin!: string;
}

class LoginDto {
  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  username?: string;

  @IsString()
  @Length(6, 6)
  pin!: string;
}

class ChangePinDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Login PIN must be 6 digits' })
  currentPin!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Login PIN must be 6 digits' })
  newPin!: string;
}

class SetTransactionPinDto {
  @IsString()
  @Matches(/^\d{4}$/, { message: 'Transaction PIN must be 4 digits' })
  pin!: string;
}

class ChangeTransactionPinDto {
  @IsString()
  @Matches(/^\d{4}$/, { message: 'Transaction PIN must be 4 digits' })
  currentPin!: string;

  @IsString()
  @Matches(/^\d{4}$/, { message: 'Transaction PIN must be 4 digits' })
  newPin!: string;
}

class ResetTransactionPinDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Login PIN must be 6 digits' })
  loginPin!: string;

  @IsString()
  @Matches(/^\d{4}$/, { message: 'Transaction PIN must be 4 digits' })
  newPin!: string;
}

class ResetPinDto {
  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9]{10,15}$/)
  phone?: string;

  @IsString()
  @Matches(/^\d{6}$/)
  newPin!: string;
}

class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  displayName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @Matches(/^$|^\+?[0-9]{10,15}$/, {
    message: 'Phone must be 10-15 digits (e.g. +2348012345678)',
  })
  phone?: string;
}

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Post('register')
  register(@Body() d: RegisterDto) {
    return this.auth.register(d.email, d.username, d.displayName, d.pin, d.phone);
  }

  @Post('login')
  login(@Body() d: LoginDto) {
    return this.auth.login((d.email || d.username || '').trim(), d.pin);
  }

  @Post('demo-login')
  demoLogin() {
    return this.auth.demoLogin();
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: any) {
    return this.auth.me(req.user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('profile')
  updateProfile(@Body() d: UpdateProfileDto, @Req() req: any) {
    return this.auth.updateProfile(req.user.sub, d.displayName, d.email, d.phone);
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-pin')
  changePin(@Body() d: ChangePinDto, @Req() req: any) {
    return this.auth.changePin(req.user.sub, d.currentPin, d.newPin);
  }

  @UseGuards(JwtAuthGuard)
  @Post('set-transaction-pin')
  setTransactionPin(@Body() d: SetTransactionPinDto, @Req() req: any) {
    return this.auth.setTransactionPin(req.user.sub, d.pin);
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-transaction-pin')
  changeTransactionPin(@Body() d: ChangeTransactionPinDto, @Req() req: any) {
    return this.auth.changeTransactionPin(req.user.sub, d.currentPin, d.newPin);
  }

  @UseGuards(JwtAuthGuard)
  @Post('reset-transaction-pin')
  resetTransactionPin(@Body() d: ResetTransactionPinDto, @Req() req: any) {
    return this.auth.resetTransactionPin(req.user.sub, d.loginPin, d.newPin);
  }

  @Post('reset-pin')
  resetPin(@Body() d: ResetPinDto) {
    return this.auth.resetPin({ email: d.email, phone: d.phone }, d.newPin);
  }
}