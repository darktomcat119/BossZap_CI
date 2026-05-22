import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Client } from '../../database/entities/client.entity';
import { Budget } from '../../database/entities/budget.entity';
import { FinancialRecord } from '../../database/entities/financial-record.entity';
import { Product } from '../../database/entities/product.entity';

export type SearchKind =
  | 'client'
  | 'budget'
  | 'service_order'
  | 'transaction'
  | 'product';

export interface SearchHit {
  kind: SearchKind;
  id: string;
  label: string;
  sublabel: string | null;
  href: string; // dashboard route to navigate to
}

@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(Client) private readonly clientRepo: Repository<Client>,
    @InjectRepository(Budget) private readonly budgetRepo: Repository<Budget>,
    @InjectRepository(FinancialRecord)
    private readonly financialRepo: Repository<FinancialRecord>,
    @InjectRepository(Product)
    private readonly productRepo: Repository<Product>,
  ) {}

  async search(
    subscriberId: string,
    rawQuery: string,
  ): Promise<{ results: SearchHit[] }> {
    const q = (rawQuery ?? '').trim();
    if (q.length < 2) return { results: [] };
    const like = `%${q.toLowerCase()}%`;
    const likeRaw = `%${q}%`;
    const fmtBRL = (n: unknown) =>
      new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(Number(n) || 0);

    const [clients, budgets, txns, products] = await Promise.all([
      this.clientRepo
        .createQueryBuilder('c')
        .where('c.subscriber_id = :sid', { sid: subscriberId })
        .andWhere('c.is_active = TRUE')
        .andWhere(
          '(LOWER(c.name) LIKE :like OR c.phone LIKE :likeRaw OR LOWER(c.email) LIKE :like OR c.document LIKE :likeRaw)',
          { like, likeRaw },
        )
        .orderBy('c.updated_at', 'DESC')
        .take(5)
        .getMany(),
      this.budgetRepo
        .createQueryBuilder('b')
        .where('b.subscriber_id = :sid', { sid: subscriberId })
        .andWhere(
          '(LOWER(b.client_name) LIKE :like OR LOWER(b.document_number) LIKE :like OR LOWER(b.description) LIKE :like)',
          { like },
        )
        .orderBy('b.created_at', 'DESC')
        .take(6)
        .getMany(),
      this.financialRepo
        .createQueryBuilder('fr')
        .where('fr.subscriber_id = :sid', { sid: subscriberId })
        .andWhere(
          '(LOWER(fr.description) LIKE :like OR LOWER(fr.reference_person) LIKE :like OR LOWER(fr.category) LIKE :like)',
          { like },
        )
        .orderBy('fr.record_date', 'DESC')
        .take(5)
        .getMany(),
      this.productRepo
        .createQueryBuilder('p')
        .where('p.subscriber_id = :sid', { sid: subscriberId })
        .andWhere('p.is_active = TRUE')
        .andWhere('(LOWER(p.name) LIKE :like OR p.sku LIKE :likeRaw)', {
          like,
          likeRaw,
        })
        .orderBy('p.name', 'ASC')
        .take(5)
        .getMany(),
    ]);

    const results: SearchHit[] = [];

    for (const c of clients) {
      results.push({
        kind: 'client',
        id: c.id,
        label: c.name,
        sublabel: c.phone || c.email || null,
        href: '/clientes',
      });
    }
    for (const b of budgets) {
      const isOS = b.document_type === 'service_order';
      results.push({
        kind: isOS ? 'service_order' : 'budget',
        id: b.id,
        label:
          (b.document_number ? `${b.document_number} · ` : '') +
          (b.client_name || (isOS ? 'Ordem de serviço' : 'Orçamento')),
        sublabel: fmtBRL(b.total_amount),
        href: isOS ? '/ordens' : '/documents',
      });
    }
    for (const fr of txns) {
      results.push({
        kind: 'transaction',
        id: fr.id,
        label: fr.description || fr.category || fr.reference_person || 'Lançamento',
        sublabel:
          (fr.type === 'income' ? '+ ' : '- ') + fmtBRL(fr.amount),
        href: '/financial',
      });
    }
    for (const p of products) {
      results.push({
        kind: 'product',
        id: p.id,
        label: p.name,
        sublabel: fmtBRL(p.price),
        href: '/catalog',
      });
    }

    return { results };
  }
}
