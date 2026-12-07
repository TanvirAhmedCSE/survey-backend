import { BadRequestException, Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  CustomThemeDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResendCodeDto,
  ResetPasswordDto,
  UpdateProfileDto,
  VerifyEmailDto,
} from './auth.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import { CurrentUser } from './current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { isCloudUrl } from '../surveys/questions.util';

@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
    private prisma: PrismaService,
  ) {}

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('verify-email')
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.auth.verifyEmail(dto);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('resend-code')
  resendCode(@Body() dto: ResendCodeDto) {
    return this.auth.resendCode(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }

  // frontend can call this on page refresh to restore the session
  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: { id: string }) {
    return this.prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, name: true, email: true },
    });
  }

  @UseGuards(JwtAuthGuard)
  @Patch('profile')
  updateProfile(@CurrentUser() user: { id: string }, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(user.id, dto);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @UseGuards(JwtAuthGuard)
  @Patch('password')
  changePassword(@CurrentUser() user: { id: string }, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.id, dto);
  }

  // saved settings of the "Custom" template: { color?, logo? }
  @UseGuards(JwtAuthGuard)
  @Get('custom-theme')
  async customTheme(@CurrentUser() user: { id: string }) {
    const u = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { customTheme: true },
    });
    return u?.customTheme ?? {};
  }

  @UseGuards(JwtAuthGuard)
  @Patch('custom-theme')
  async setCustomTheme(@CurrentUser() user: { id: string }, @Body() dto: CustomThemeDto) {
    if (dto.logo !== undefined && !isCloudUrl(dto.logo)) {
      throw new BadRequestException('Logo must be an uploaded image');
    }
    const u = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { customTheme: true },
    });
    const next = {
      ...((u?.customTheme as Record<string, unknown>) ?? {}),
      ...(dto.color !== undefined && { color: dto.color }),
      ...(dto.logo !== undefined && { logo: dto.logo }),
    };
    await this.prisma.user.update({
      where: { id: user.id },
      data: { customTheme: next as any },
    });
    return next;
  }
}