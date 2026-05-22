import {
  Body,
  Controller,
  Get,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import {
  BusinessProfileService,
  WhatsappVertical,
} from '../whatsapp/business-profile.service';

const VERTICAL_OPTIONS = [
  'UNDEFINED',
  'AUTO',
  'BEAUTY',
  'APPAREL',
  'EDU',
  'ENTERTAIN',
  'EVENT_PLAN',
  'FINANCE',
  'GROCERY',
  'GOVT',
  'HOTEL',
  'HEALTH',
  'NONPROFIT',
  'PROF_SERVICES',
  'RETAIL',
  'TRAVEL',
  'RESTAURANT',
  'NOT_A_BIZ',
  'OTHER',
];

class UpdateWhatsappProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(139) // Meta's about field cap
  about?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  description?: string;

  @IsOptional()
  // Allow empty (clear) OR a valid email.
  @ValidateIf((_o, v) => v !== '' && v !== null && v !== undefined)
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsIn(VERTICAL_OPTIONS)
  vertical?: WhatsappVertical;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  websites?: string[];
}

@ApiTags('Admin - WhatsApp Profile')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('admin/whatsapp-profile')
export class AdminWhatsappProfileController {
  constructor(private readonly service: BusinessProfileService) {}

  @Get()
  @ApiOperation({
    summary:
      "Get the BossZap WhatsApp Business Profile (what every contact sees on first tap)",
  })
  get() {
    return this.service.get();
  }

  @Patch()
  @ApiOperation({
    summary:
      'Update the WhatsApp Business Profile (about / address / description / email / vertical / websites). Display name + photo are not editable here — see Meta Business Manager.',
  })
  update(@Body() dto: UpdateWhatsappProfileDto) {
    return this.service.patch(dto).then(() => this.service.get());
  }
}
