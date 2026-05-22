import { PartialType, OmitType } from '@nestjs/swagger';
import { CreateBudgetDto } from './create-budget.dto';

/**
 * Edit an existing orçamento (items, client, description, validity,
 * etc.). The service guards which fields are mutable based on the
 * document's current state (e.g. items are frozen once it becomes an
 * OS); this DTO accepts everything and the service is the gatekeeper.
 *
 * `document_type` is intentionally omitted — the only way to change
 * type is via the explicit convert/revert endpoints, never via PATCH.
 */
export class UpdateBudgetDto extends PartialType(
  OmitType(CreateBudgetDto, ['document_type'] as const),
) {}
