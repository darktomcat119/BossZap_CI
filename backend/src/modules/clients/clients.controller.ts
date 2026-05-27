import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  BadRequestException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
  ApiConsumes,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClientsService } from './clients.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { MediaService } from '../whatsapp/media.service';
import { EventsGateway } from '../websocket/events.gateway';

interface AuthenticatedUser {
  id: string;
}

@ApiTags('Clients')
@Controller('clients')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ClientsController {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly media: MediaService,
    private readonly events: EventsGateway,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List clients for the subscriber' })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'includeInactive', required: false, type: Boolean })
  async findAll(
    @Req() req: Request,
    @Query('search') search?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    const user = req.user as AuthenticatedUser;
    const clients = await this.clientsService.findAll(user.id, {
      search,
      activeOnly: includeInactive !== 'true',
    });
    return this.clientsService.withSignedAvatars(clients);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single client by id' })
  async findOne(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.clientsService.withSignedAvatar(
      await this.clientsService.findById(user.id, id),
    );
  }

  @Get(':id/summary')
  @ApiOperation({ summary: 'Client record + budget totals (all-time + open)' })
  async getSummary(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const user = req.user as AuthenticatedUser;
    const summary = await this.clientsService.getSummary(user.id, id);
    summary.client = await this.clientsService.withSignedAvatar(summary.client);
    return summary;
  }

  @Post()
  @ApiOperation({ summary: 'Create a client' })
  async create(@Req() req: Request, @Body() data: CreateClientDto) {
    const user = req.user as AuthenticatedUser;
    return this.clientsService.withSignedAvatar(
      await this.clientsService.create(user.id, data),
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a client' })
  async update(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() data: UpdateClientDto,
  ) {
    const user = req.user as AuthenticatedUser;
    return this.clientsService.withSignedAvatar(
      await this.clientsService.update(user.id, id, data),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a client' })
  async remove(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const user = req.user as AuthenticatedUser;
    await this.clientsService.remove(user.id, id);
  }

  @Post(':id/avatar')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Upload a client photo from the CRM (PNG / JPG / WEBP, max 5MB). Server resizes + recompresses before S3.',
  })
  @UseInterceptors(
    FileInterceptor('photo', {
      // 5MB cap covers normal phone shots after browser-side JPG
      // recompression. The server-side sharp pass below shrinks it
      // further to 512×512 / mozjpeg q82 before hitting S3.
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadAvatar(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile()
    file: {
      buffer: Buffer;
      mimetype: string;
      originalname: string;
      size: number;
    },
  ) {
    const user = req.user as AuthenticatedUser;
    if (!file || !file.buffer) {
      throw new BadRequestException('Nenhuma imagem enviada.');
    }
    if (!this.media.isValidImageType(file.mimetype)) {
      throw new BadRequestException(
        'Formato não suportado. Use PNG, JPG ou WEBP.',
      );
    }

    // Reuse the same resize + S3 pipeline as the WhatsApp-driven flow
    // so manual CRM uploads get the same compression.
    const key = await this.media.uploadAndStoreImage(
      file.buffer,
      user.id,
      `clients/${id}`,
    );
    const updated = await this.clientsService.setAvatar(user.id, id, key);
    const signed = await this.clientsService.withSignedAvatar(updated);
    // Broadcast to any other open tabs / devices logged in as this
    // subscriber. The Clientes page subscribes and patches the row
    // in place — no F5 needed.
    this.events.emitClientUpdated(user.id, signed);
    return signed;
  }
}
