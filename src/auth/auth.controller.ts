import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';
import { AuthService } from '../auth.service';
import { JwtAuthGuard } from './jwt.guard';
import {
  REMEMBER_COOKIE_NAME,
  buildClearRememberCookieHeader,
  buildRememberSetCookieHeader,
  parseCookieValue,
  verifySameOriginMutation,
} from './remember-cookie';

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

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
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
  async register(
    @Body() d: RegisterDto,
    @Res({ passthrough: true }) res: any,
  ) {
    const result = await this.auth.register(
      d.email,
      d.username,
      d.displayName,
      d.pin,
      d.phone,
    );
    res.setHeader('Set-Cookie', buildClearRememberCookieHeader());
    return result;
  }

  @Post('login')
  async login(
    @Body() d: LoginDto,
    @Res({ passthrough: true }) res: any,
  ) {
    const result = await this.auth.login(
      (d.email || d.username || '').trim(),
      d.pin,
    );
    if (d.rememberMe) {
      const rememberToken = this.auth.signRememberToken(result.user.id);
      res.setHeader('Set-Cookie', buildRememberSetCookieHeader(rememberToken));
    } else {
      res.setHeader('Set-Cookie', buildClearRememberCookieHeader());
    }
    return result;
  }

  @Post('session')
  async restoreSession(
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
  ) {
    if (!verifySameOriginMutation(req.headers)) {
      throw new ForbiddenException('Origin verification failed');
    }
    const cookieToken = parseCookieValue(
      req.headers['cookie'],
      REMEMBER_COOKIE_NAME,
    );
    if (!cookieToken) {
      return { authenticated: false };
    }
    try {
      const session = await this.auth.restoreRememberedSession(cookieToken);
      return { authenticated: true, ...session };
    } catch {
      res.setHeader('Set-Cookie', buildClearRememberCookieHeader());
      return { authenticated: false };
    }
  }

  @Post('logout')
  logout(
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
  ) {
    if (!verifySameOriginMutation(req.headers)) {
      throw new ForbiddenException('Origin verification failed');
    }
    res.setHeader('Set-Cookie', buildClearRememberCookieHeader());
    return { ok: true };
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