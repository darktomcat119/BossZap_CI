import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AccountService } from './account.service';

interface AuthenticatedUser {
  id: string; // subscriber_id
  user_id: string; // account_user.id
  role: 'owner' | 'member';
}

@ApiTags('Account')
@Controller('account')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  // ── Phones ────────────────────────────────────────────────────────

  @Get('phones')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all phones on the current account' })
  listPhones(@Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    return this.account.listPhones(user.id);
  }

  @Post('phones')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Add a phone to the account. mode=dashboard activates immediately; mode=whatsapp_invite returns a confirmation_token the new owner must reply with CONFIRMAR <token> from that phone.',
  })
  addPhone(
    @Req() req: Request,
    @Body()
    body: {
      phone: string;
      label?: string | null;
      mode?: 'dashboard' | 'whatsapp_invite';
    },
  ) {
    const user = req.user as AuthenticatedUser;
    if (user.role !== 'owner') {
      throw new BadRequestException(
        'Apenas o proprietário da conta pode adicionar números.',
      );
    }
    if (!body.phone) throw new BadRequestException('Telefone obrigatório.');
    return this.account.addPhone(
      user.id,
      body.phone,
      body.label ?? null,
      body.mode ?? 'dashboard',
      user.user_id,
    );
  }

  @Delete('phones/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a non-primary phone from the account' })
  async removePhone(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    const user = req.user as AuthenticatedUser;
    await this.account.removePhone(user.id, id, user.role);
  }

  // ── Users ─────────────────────────────────────────────────────────

  @Get('users')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List dashboard users on the current account' })
  listUsers(@Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    return this.account.listUsers(user.id);
  }

  @Post('users')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Invite a new dashboard user. Returns an invite_token that the new user pastes into /invite/accept along with their chosen password.',
  })
  inviteUser(
    @Req() req: Request,
    @Body()
    body: { email: string; name?: string | null; role?: 'member' },
  ) {
    const user = req.user as AuthenticatedUser;
    if (!body.email) throw new BadRequestException('E-mail obrigatório.');
    return this.account.inviteUser(
      user.id,
      body.email,
      body.name ?? null,
      body.role ?? 'member',
      user.user_id,
      user.role,
    );
  }

  @Delete('users/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a user from the account (owner-only)' })
  async removeUser(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    const user = req.user as AuthenticatedUser;
    await this.account.removeUser(user.id, id, user.user_id, user.role);
  }

  // ── Self ─────────────────────────────────────────────────────────

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  getMe(@Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    return this.account.getMe(user.user_id);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  updateMe(
    @Req() req: Request,
    @Body() body: { name?: string | null; email?: string },
  ) {
    const user = req.user as AuthenticatedUser;
    return this.account.updateOwnProfile(user.user_id, body);
  }

  @Post('me/password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @Req() req: Request,
    @Body() body: { current_password: string; new_password: string },
  ): Promise<void> {
    const user = req.user as AuthenticatedUser;
    if (!body.current_password || !body.new_password) {
      throw new BadRequestException(
        'Senha atual e nova senha são obrigatórias.',
      );
    }
    await this.account.changeOwnPassword(
      user.user_id,
      body.current_password,
      body.new_password,
    );
  }

  // ── Public invite accept (no auth) ───────────────────────────────

  @Post('invite/accept')
  @ApiOperation({
    summary:
      'Public endpoint to accept a dashboard invite. Sets the password and activates the account_user.',
  })
  async acceptInvite(
    @Body() body: { token: string; password: string },
  ) {
    if (!body.token || !body.password) {
      throw new BadRequestException('Token e senha são obrigatórios.');
    }
    return this.account.acceptInvite(body.token, body.password);
  }
}
