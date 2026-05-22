import {
  IsString,
  IsOptional,
  IsIn,
  IsArray,
  IsEmail,
  IsNumber,
  IsUUID,
  MaxLength,
  ValidateNested,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class BudgetItemDto {
  @ApiProperty({ example: 'Pintura externa' })
  @IsString()
  description: string;

  @ApiProperty({ example: 2 })
  @IsNumber()
  quantity: number;

  @ApiProperty({ example: 150.0 })
  @IsNumber()
  unit_price: number;
}

export class CreateBudgetDto {
  @ApiPropertyOptional({
    example: 'budget',
    enum: ['budget', 'service_order'],
    default: 'budget',
  })
  @IsOptional()
  @IsIn(['budget', 'service_order'])
  document_type?: string = 'budget';

  @ApiPropertyOptional({
    description: 'Link to an existing clients-table record (CRM).',
  })
  @IsOptional()
  @IsUUID()
  client_id?: string;

  @ApiPropertyOptional({ example: 'João Silva', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  client_name?: string;

  @ApiPropertyOptional({ example: '+5511999999999', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  client_phone?: string;

  @ApiPropertyOptional({ example: 'joao@email.com' })
  @IsOptional()
  @IsEmail()
  client_email?: string;

  @ApiPropertyOptional({ example: 'Reforma completa do banheiro' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ type: [BudgetItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BudgetItemDto)
  items: BudgetItemDto[];

  @ApiPropertyOptional({
    example: '2026-04-15',
    description: 'ISO date (YYYY-MM-DD)',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'valid_until must be a valid ISO date (YYYY-MM-DD)',
  })
  valid_until?: string;

  @ApiPropertyOptional({ example: 'Pagamento em 2x' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({
    description:
      'Service-order work status. Only meaningful when document_type=service_order. Defaults to "pending" for service orders.',
    enum: ['pending', 'in_progress', 'completed', 'cancelled'],
  })
  @IsOptional()
  @IsIn(['pending', 'in_progress', 'completed', 'cancelled'])
  service_status?: string;

  @ApiPropertyOptional({ example: '2026-05-20', description: 'ISO date' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduled_start must be a valid ISO date (YYYY-MM-DD)',
  })
  scheduled_start?: string;

  @ApiPropertyOptional({ example: '2026-05-25', description: 'ISO date' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduled_end must be a valid ISO date (YYYY-MM-DD)',
  })
  scheduled_end?: string;

  @ApiPropertyOptional({
    example: 100,
    description:
      'Fixed discount amount in BRL. If discount_percentage is also given, this value wins.',
  })
  @IsOptional()
  @IsNumber()
  discount_amount?: number;

  @ApiPropertyOptional({
    example: 10,
    description:
      'Percentage discount (0-100). Resolved server-side to a fixed amount if discount_amount is not provided.',
  })
  @IsOptional()
  @IsNumber()
  discount_percentage?: number;

  @ApiPropertyOptional({
    example: 3800,
    description:
      'Target final total in BRL. When set, the server computes the discount as `subtotal - target_total` and ignores discount_amount/discount_percentage. Maps to the user saying "quero que o total seja R$ X".',
  })
  @IsOptional()
  @IsNumber()
  target_total?: number;
}
