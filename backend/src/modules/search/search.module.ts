import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from '../../database/entities/client.entity';
import { Budget } from '../../database/entities/budget.entity';
import { FinancialRecord } from '../../database/entities/financial-record.entity';
import { Product } from '../../database/entities/product.entity';
import { SearchService } from './search.service';
import { SearchController } from './search.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Client, Budget, FinancialRecord, Product]),
  ],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
