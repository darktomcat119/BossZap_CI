import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class UpdateServiceStatusDto {
  @ApiProperty({
    enum: ['pending', 'in_progress', 'completed', 'cancelled'],
  })
  @IsIn(['pending', 'in_progress', 'completed', 'cancelled'])
  service_status: string;
}
