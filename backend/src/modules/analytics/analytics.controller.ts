import {
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AnalyticsService } from './analytics.service';

interface AuthenticatedUser {
  id: string;
}

@ApiTags('Analytics')
@Controller('analytics')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('insights')
  @ApiOperation({
    summary: 'Computed business insights for the dashboard "IA do Boss" panel',
  })
  @ApiQuery({ name: 'lang', required: false, enum: ['pt-BR', 'es', 'en'] })
  async getInsights(@Req() req: Request, @Query('lang') lang?: string) {
    const user = req.user as AuthenticatedUser;
    return this.analyticsService.getDashboardInsights(user.id, lang ?? 'pt-BR');
  }
}
