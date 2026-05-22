import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SearchService } from './search.service';

interface AuthenticatedUser {
  id: string;
}

@ApiTags('Search')
@Controller('search')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @ApiOperation({
    summary: 'Global search across clients, budgets, transactions, products',
  })
  @ApiQuery({ name: 'q', required: true, type: String })
  async search(@Req() req: Request, @Query('q') q: string) {
    const user = req.user as AuthenticatedUser;
    return this.searchService.search(user.id, q ?? '');
  }
}
