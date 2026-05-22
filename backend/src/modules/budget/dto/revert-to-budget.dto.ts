import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Estornar uma OS de volta para orçamento editável.
 *
 * `force` is required to revert an OS already marked as `completed` —
 * the typical case (cliente já recebeu a fatura) is a real
 * business-level reversal that needs deliberate confirmation, not a
 * one-click action. `reason` is appended to the audit log so the
 * subscriber can explain after the fact ("erro de digitação",
 * "cliente pediu outra peça", etc.).
 */
export class RevertToBudgetDto {
  @ApiPropertyOptional({ example: 'Cliente pediu para alterar quantidade' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({
    description:
      'Required to revert an OS in "completed" service_status. Defaults to false.',
  })
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}
