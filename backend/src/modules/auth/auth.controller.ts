import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  UseGuards,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiConsumes,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString, MaxLength, IsIn, Matches } from 'class-validator';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { TrialGuardService } from '../subscribers/trial-guard.service';

class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  business_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  owner_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  @IsIn(['es', 'en', 'pt-BR'])
  preferred_language?: string;

  // PIX/CNPJ/bank — Brazilian payment fields (Janete May 26 ask).
  @IsOptional()
  @IsString()
  @MaxLength(255)
  pix_key?: string;

  @IsOptional()
  @IsString()
  @IsIn(['cpf', 'cnpj', 'phone', 'email', 'random'])
  pix_key_type?: 'cpf' | 'cnpj' | 'phone' | 'email' | 'random';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  bank_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(18)
  cnpj?: string;

  // Brand color (Janete May 26 ask). Validated as #RGB or #RRGGBB so a
  // bad value can't break the PDF renderer.
  @IsOptional()
  @IsString()
  @Matches(/^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$/, {
    message: 'primary_color must be a hex color like #RGB or #RRGGBB',
  })
  primary_color?: string;
}

@ApiTags('Auth - Subscriber')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly trialGuard: TrialGuardService,
  ) {}

  @Post('register')
  // Signup spam ceiling — 5/hour per IP. A bot trying to mass-create
  // accounts to exhaust DB or whatsapp_business_profile slots will hit
  // this; a legit user retrying once or twice is fine.
  @Throttle({ default: { limit: 5, ttl: 60 * 60 * 1000 } })
  @ApiOperation({ summary: 'Register new subscriber' })
  async register(@Body() dto: RegisterDto) {
    return this.authService.registerSubscriber(
      dto.email,
      dto.password,
      dto.phone,
      dto.owner_name,
      dto.plan,
    );
  }

  @Post('login')
  // Brute-force ceiling. 10 attempts in 5 minutes — gives someone with
  // a typo enough room without letting a script grind through password lists.
  @Throttle({ default: { limit: 10, ttl: 5 * 60 * 1000 } })
  @ApiOperation({ summary: 'Subscriber login' })
  async login(@Body() dto: LoginDto) {
    return this.authService.loginSubscriber(dto.email, dto.password);
  }

  @Post('forgot-password')
  // Reset-link / WhatsApp-message spam ceiling. Each call burns one
  // WhatsApp send; 5/hour is enough for the rare legitimate case.
  @Throttle({ default: { limit: 5, ttl: 60 * 60 * 1000 } })
  @ApiOperation({
    summary:
      'Request a password reset. Always returns success (no email-enumeration leak). When the email matches an account_user, a reset link is sent to the account\'s primary WhatsApp number.',
  })
  async forgotPassword(@Body() body: { email: string }) {
    await this.authService.forgotPassword(body?.email ?? '');
    return { success: true };
  }

  @Post('reset-password')
  @ApiOperation({
    summary:
      'Consume a password-reset token and set a new password. The token is single-use and expires after 1 hour.',
  })
  async resetPassword(@Body() body: { token: string; new_password: string }) {
    return this.authService.resetPassword(body?.token ?? '', body?.new_password ?? '');
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Refresh access token' })
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshToken(dto.refresh_token);
  }

  @Post('logout')
  @ApiOperation({ summary: 'Client-side logout (no server state to clear)' })
  logout() {
    return { success: true };
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current subscriber profile' })
  async getProfile(@Req() req: any) {
    return this.authService.getSubscriberProfile(req.user.id);
  }

  @Get('trial-status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Subscription / trial state for the current account — drives the dashboard trial banner and "limit reached" UX.',
  })
  async getTrialStatus(@Req() req: any) {
    return this.trialGuard.getStatus(req.user.id);
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update subscriber profile' })
  async updateProfile(@Req() req: any, @Body() dto: UpdateProfileDto) {
    return this.authService.updateSubscriberProfile(req.user.id, dto);
  }

  @Post('profile/logo')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Upload business logo (PNG/JPG/WEBP, max 2MB). Returns signed URL.',
  })
  @UseInterceptors(
    FileInterceptor('logo', {
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  async uploadLogo(
    @Req() req: any,
    @UploadedFile()
    file: {
      buffer: Buffer;
      mimetype: string;
      originalname: string;
      size: number;
    },
  ) {
    return this.authService.uploadSubscriberLogo(req.user.id, file);
  }
}
