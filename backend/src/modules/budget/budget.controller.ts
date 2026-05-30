import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  HttpCode,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BudgetService } from './budget.service';
import { TrialGuardService } from '../subscribers/trial-guard.service';
import { CreateBudgetDto } from './dto/create-budget.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { UpdateBudgetStatusDto } from './dto/update-budget-status.dto';
import { UpdateServiceStatusDto } from './dto/update-service-status.dto';
import { RevertToBudgetDto } from './dto/revert-to-budget.dto';

interface AuthenticatedUser {
  id: string;
  type: string;
  email?: string;
  phone?: string;
}

@ApiTags('Budgets')
@Controller('budgets')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class BudgetController {
  constructor(
    private readonly budgetService: BudgetService,
    private readonly trialGuard: TrialGuardService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a budget or service order' })
  async create(@Req() req: Request, @Body() data: CreateBudgetDto) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.create(user.id, data);
  }

  @Get('summary/pending')
  @ApiOperation({ summary: 'Count and total value of open (draft/sent) budgets' })
  async getPendingSummary(@Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.getPendingSummary(user.id);
  }

  @Get('pipeline')
  @ApiOperation({
    summary: 'Budgets grouped by status + conversion metrics',
  })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  async getPipeline(
    @Req() req: Request,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.getPipeline(user.id, { startDate, endDate });
  }

  @Get('service-board')
  @ApiOperation({
    summary: 'Service orders grouped by work status (count + total)',
  })
  async getServiceBoard(@Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.getServiceBoard(user.id);
  }

  @Get()
  @ApiOperation({
    summary: 'List budgets with filters and pagination',
  })
  @ApiQuery({
    name: 'documentType',
    required: false,
    enum: ['budget', 'service_order'],
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['draft', 'sent', 'accepted', 'rejected'],
  })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async findAll(
    @Req() req: Request,
    @Query('documentType') documentType?: string,
    @Query('status') status?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const user = req.user as AuthenticatedUser;
    const result = await this.budgetService.findAll(user.id, {
      documentType,
      status,
      startDate,
      endDate,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
    });
    await Promise.all(
      result.budgets.map((b) => this.budgetService.withSignedPdf(b)),
    );
    return result;
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a budget by ID' })
  async findById(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.withSignedPdf(
      await this.budgetService.findById(user.id, id),
    );
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update budget status' })
  async updateStatus(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateBudgetStatusDto,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.withSignedPdf(
      await this.budgetService.updateStatus(user.id, id, body.status),
    );
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Edit an orçamento (items, client, etc). Blocked for service orders and accepted/rejected budgets.',
  })
  async update(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateBudgetDto,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.withSignedPdf(
      await this.budgetService.update(user.id, id, body),
    );
  }

  @Post(':id/convert-to-os')
  @ApiOperation({
    summary:
      'Promote an accepted orçamento into a service order (number suffixed -OS)',
  })
  async convertToOS(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.withSignedPdf(
      await this.budgetService.convertToOS(user.id, id),
    );
  }

  @Post(':id/revert-to-budget')
  @ApiOperation({
    summary:
      'Estornar uma OS de volta para orçamento editável (suffix -R{n})',
  })
  async revertToBudget(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RevertToBudgetDto,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.withSignedPdf(
      await this.budgetService.revertToBudget(user.id, id, {
        reason: body.reason,
        force: body.force,
      }),
    );
  }

  @Get(':id/history')
  @ApiOperation({ summary: 'Audit trail for a budget / OS' })
  async getHistory(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.getHistory(user.id, id);
  }

  @Patch(':id/service-status')
  @ApiOperation({ summary: 'Update a service order work status' })
  async updateServiceStatus(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateServiceStatusDto,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.budgetService.withSignedPdf(
      await this.budgetService.updateServiceStatus(
        user.id,
        id,
        body.service_status,
      ),
    );
  }

  @Post(':id/share')
  @ApiOperation({ summary: 'Get/create the public share token for a budget' })
  async share(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const user = req.user as AuthenticatedUser;
    const token = await this.budgetService.getOrCreateShareToken(user.id, id);
    return { share_token: token };
  }

  @Post(':id/pdf')
  // Rate-limit PDF generation tightly — each call hits S3 + PDFKit
  // and a tight loop here is the cheapest abuse vector against our
  // infra budget. 10/min is comfortable for a human, painful for a bot.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Generate PDF and return download URL. Gated by TrialGuardService — trial accounts get 5 PDFs total; expired trials return 403 with subscribe CTA. Rate-limited 10/min.',
  })
  async generatePdf(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const user = req.user as AuthenticatedUser;
    await this.trialGuard.assertPdfAllowed(user.id);
    const url = await this.budgetService.generatePdf(user.id, id);
    return { pdf_url: url };
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a budget or service order' })
  async delete(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    const user = req.user as AuthenticatedUser;
    await this.budgetService.delete(user.id, id);
  }
}
