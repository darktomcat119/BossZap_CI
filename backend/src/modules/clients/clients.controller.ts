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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClientsService } from './clients.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';

interface AuthenticatedUser {
  id: string;
}

@ApiTags('Clients')
@Controller('clients')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ClientsController {
  constructor(private readonly clientsService: ClientsService) {}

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
}
