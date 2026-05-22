import {
  Controller,
  Post,
  Get,
  Req,
  Param,
  Body,
  Headers,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiExcludeEndpoint,
} from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PixService } from './pix.service';

interface AuthenticatedUser {
  id: string;
}

@ApiTags('Pix')
@Controller('pix')
export class PixController {
  constructor(private readonly pixService: PixService) {}

  @Post('budgets/:id/charge')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create (or reuse) a Pix charge for a budget' })
  async createCharge(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.pixService.createChargeForBudget(user.id, id);
  }

  @Get('budgets/:id/charge')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Latest Pix charge for a budget' })
  async getCharge(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.pixService.getChargeForBudget(user.id, id);
  }

  // Gateway callback — no JWT. A real PSP adapter verifies the
  // signature inside parseWebhook().
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async webhook(
    @Req() req: Request,
    @Headers() headers: Record<string, string>,
    @Body() body: unknown,
  ): Promise<{ received: boolean }> {
    await this.pixService.handleWebhook(body, headers);
    return { received: true };
  }
}
