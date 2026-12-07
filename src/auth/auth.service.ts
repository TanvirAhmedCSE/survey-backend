import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResendCodeDto,
  ResetPasswordDto,
  UpdateProfileDto,
  VerifyEmailDto,
} from './auth.dto';

const CODE_TTL_MS = 10 * 60 * 1000; // code is valid for 10 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // minimum gap between two emails
const MAX_ATTEMPTS = 5; // wrong guesses allowed per code

type CodeUser = { id: string; name: string; email: string; verifySentAt: Date | null };
type ResetUser = { id: string; name: string; email: string; resetSentAt: Date | null };

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private mail: MailService,
  ) {}

  private sign(user: { id: string; email: string }) {
    return this.jwt.sign({ sub: user.id, email: user.email });
  }

  private session(user: { id: string; name: string; email: string }) {
    return {
      token: this.sign(user),
      user: { id: user.id, name: user.name, email: user.email },
    };
  }

  // Only a keyed hash of the code is stored, never the code itself.
  // "purpose" keeps a verify code from working as a reset code and the other way round.
  private hashCode(email: string, code: string, purpose: 'verify' | 'reset' = 'verify') {
    return createHmac('sha256', process.env.JWT_SECRET as string)
      .update(purpose === 'verify' ? `${email}:${code}` : `reset:${email}:${code}`)
      .digest('hex');
  }

  private inCooldown(sentAt: Date | null) {
    return !!sentAt && Date.now() - sentAt.getTime() < RESEND_COOLDOWN_MS;
  }

  private async issueCode(user: CodeUser) {
    const code = String(randomInt(100000, 1000000));
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        verifyCodeHash: this.hashCode(user.email, code),
        verifyExpiresAt: new Date(Date.now() + CODE_TTL_MS),
        verifyAttempts: 0,
        verifySentAt: new Date(),
      },
    });
    try {
      await this.mail.sendVerificationCode(user.email, user.name, code);
    } catch (e) {
      // Email was not sent, so do not make the user wait for the cooldown
      await this.prisma.user.update({ where: { id: user.id }, data: { verifySentAt: null } });
      throw e;
    }
  }

  private async issueResetCode(user: ResetUser) {
    const code = String(randomInt(100000, 1000000));
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        resetCodeHash: this.hashCode(user.email, code, 'reset'),
        resetExpiresAt: new Date(Date.now() + CODE_TTL_MS),
        resetAttempts: 0,
        resetSentAt: new Date(),
      },
    });
    try {
      await this.mail.sendPasswordResetCode(user.email, user.name, code);
    } catch (e) {
      await this.prisma.user.update({ where: { id: user.id }, data: { resetSentAt: null } });
      throw e;
    }
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing?.emailVerified) throw new ConflictException('Email already registered');

    const data = {
      name: dto.name.trim(),
      password: await bcrypt.hash(dto.password, 10),
    };
    // An unverified account is overwritten, so nobody can hold an email they do not own
    const user = existing
      ? await this.prisma.user.update({ where: { id: existing.id }, data })
      : await this.prisma.user.create({ data: { ...data, email } });

    if (!existing || !this.inCooldown(user.verifySentAt)) await this.issueCode(user);
    return { email: user.email, requiresVerification: true };
  }

  async verifyEmail(dto: VerifyEmailDto) {
    const email = dto.email.toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    const invalid = () => new BadRequestException('Invalid or expired code');

    if (!user) throw invalid();
    if (user.emailVerified) {
      throw new BadRequestException('Email is already verified. Please log in.');
    }
    if (!user.verifyCodeHash || !user.verifyExpiresAt || user.verifyExpiresAt.getTime() < Date.now()) {
      throw invalid();
    }
    if (user.verifyAttempts >= MAX_ATTEMPTS) {
      throw new BadRequestException('Too many wrong attempts. Please request a new code.');
    }

    const given = Buffer.from(this.hashCode(email, dto.code));
    const stored = Buffer.from(user.verifyCodeHash);
    const match = given.length === stored.length && timingSafeEqual(given, stored);

    if (!match) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { verifyAttempts: { increment: 1 } },
      });
      throw invalid();
    }

    const verified = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        verifyCodeHash: null,
        verifyExpiresAt: null,
        verifyAttempts: 0,
        verifySentAt: null,
      },
    });
    return this.session(verified);
  }

  // Always answers { ok: true } so the endpoint cannot be used to find registered emails
  async resendCode(dto: ResendCodeDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (!user || user.emailVerified || this.inCooldown(user.verifySentAt)) return { ok: true };
    await this.issueCode(user);
    return { ok: true };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    const ok = user && (await bcrypt.compare(dto.password, user.password));
    if (!user || !ok) throw new UnauthorizedException('Invalid email or password');

    if (!user.emailVerified) {
      throw new ForbiddenException({
        statusCode: 403,
        message: 'Please verify your email to continue',
        code: 'EMAIL_NOT_VERIFIED',
      });
    }
    return this.session(user);
  }

  // ---------------------------------------------------------------- settings

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { name: dto.name.trim() },
      select: { id: true, name: true, email: true },
    });
    return user;
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();

    // 400 (not 401): the frontend logs the user out on every 401
    if (!(await bcrypt.compare(dto.currentPassword, user.password))) {
      throw new BadRequestException('Current password is incorrect');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must be different from the current one');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { password: await bcrypt.hash(dto.newPassword, 10) },
    });
    return { ok: true };
  }

  // Always answers { ok: true } so the endpoint cannot be used to find registered emails
  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (!user || !user.emailVerified || this.inCooldown(user.resetSentAt)) return { ok: true };
    await this.issueResetCode(user);
    return { ok: true };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const email = dto.email.toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    const invalid = () => new BadRequestException('Invalid or expired code');

    if (!user || !user.emailVerified) throw invalid();
    if (!user.resetCodeHash || !user.resetExpiresAt || user.resetExpiresAt.getTime() < Date.now()) {
      throw invalid();
    }
    if (user.resetAttempts >= MAX_ATTEMPTS) {
      throw new BadRequestException('Too many wrong attempts. Please request a new code.');
    }

    const given = Buffer.from(this.hashCode(email, dto.code, 'reset'));
    const stored = Buffer.from(user.resetCodeHash);
    const match = given.length === stored.length && timingSafeEqual(given, stored);

    if (!match) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { resetAttempts: { increment: 1 } },
      });
      throw invalid();
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        password: await bcrypt.hash(dto.newPassword, 10),
        resetCodeHash: null,
        resetExpiresAt: null,
        resetAttempts: 0,
        resetSentAt: null,
      },
    });
    return { ok: true };
  }
}