import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { BudgetService } from './budget.service';

/**
 * Public, unauthenticated read-only view of a shared budget. Auth is the
 * unguessable token in the path. Deliberately a separate controller so
 * the JWT guard on BudgetController doesn't apply here.
 */
@ApiTags('Public')
@Controller('public/budgets')
export class PublicBudgetController {
  constructor(private readonly budgetService: BudgetService) {}

  @Get(':token')
  @ApiOperation({ summary: 'Read-only shared budget by token' })
  async getByToken(@Param('token') token: string) {
    const { budget, business } = await this.budgetService.getPublicBudget(token);
    // Whitelist what the public page needs — never expose internal ids
    // beyond what's harmless, and nothing about other budgets/clients.
    return {
      business,
      budget: {
        document_type: budget.document_type,
        document_number: budget.document_number,
        client_name: budget.client_name,
        description: budget.description,
        items: budget.items,
        subtotal_amount: budget.subtotal_amount,
        discount_amount: budget.discount_amount,
        total_amount: budget.total_amount,
        status: budget.status,
        valid_until: budget.valid_until,
        notes: budget.notes,
        pdf_url: budget.pdf_url,
        created_at: budget.created_at,
      },
    };
  }
}
