import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SubscriberCategory } from '../../database/entities/subscriber-category.entity';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

// Default category set for new subscribers. This list was specified by
// the client (Mega Print) so the AI's category extraction lines up with
// how a real Brazilian small business thinks about its money. Names are
// in PT-BR. The grouping comments mirror the client's own taxonomy:
// Receitas / Operacional / Administrativo / Marketing e Vendas /
// Financeiro / Pessoal.
const DEFAULT_BRAZILIAN_MEI_CATEGORIES: Array<{ name: string; type: string }> =
  [
    // ── RECEITAS ──────────────────────────────────────────────
    { name: 'Vendas', type: 'income' },
    { name: 'Serviços', type: 'income' },
    { name: 'Comissão', type: 'income' },
    { name: 'Reembolsos', type: 'income' },
    { name: 'Outras Receitas', type: 'income' },
    // ── OPERACIONAL ───────────────────────────────────────────
    { name: 'Fornecedores', type: 'expense' },
    { name: 'Estoque', type: 'expense' },
    { name: 'Matéria-Prima', type: 'expense' },
    { name: 'Produção', type: 'expense' },
    { name: 'Equipamentos', type: 'expense' },
    { name: 'Manutenção', type: 'expense' },
    { name: 'Fretes', type: 'expense' },
    { name: 'Combustível', type: 'expense' },
    // ── ADMINISTRATIVO ────────────────────────────────────────
    { name: 'Funcionários', type: 'expense' },
    { name: 'Pró-Labore', type: 'expense' },
    { name: 'Impostos', type: 'expense' },
    { name: 'Contabilidade', type: 'expense' },
    { name: 'Aluguel', type: 'expense' },
    { name: 'Energia', type: 'expense' },
    { name: 'Água', type: 'expense' },
    { name: 'Internet', type: 'expense' },
    { name: 'Telefonia', type: 'expense' },
    { name: 'Softwares', type: 'expense' },
    { name: 'Assinaturas', type: 'expense' },
    // ── MARKETING E VENDAS ────────────────────────────────────
    { name: 'Marketing', type: 'expense' },
    { name: 'Publicidade', type: 'expense' },
    { name: 'Tráfego Pago', type: 'expense' },
    { name: 'Comissões de Venda', type: 'expense' },
    { name: 'Brindes', type: 'expense' },
    // ── FINANCEIRO ────────────────────────────────────────────
    { name: 'Cartão de Crédito', type: 'expense' },
    { name: 'Empréstimos', type: 'both' },
    { name: 'Juros', type: 'expense' },
    { name: 'Tarifas Bancárias', type: 'expense' },
    { name: 'Investimentos', type: 'both' },
    { name: 'Reserva Financeira', type: 'both' },
    // ── PESSOAL ───────────────────────────────────────────────
    { name: 'Alimentação', type: 'expense' },
    { name: 'Saúde', type: 'expense' },
    { name: 'Educação', type: 'expense' },
    { name: 'Transporte', type: 'expense' },
    { name: 'Moradia', type: 'expense' },
    { name: 'Lazer', type: 'expense' },
    // ── GERAL ─────────────────────────────────────────────────
    { name: 'Outros', type: 'both' },
  ];

@Injectable()
export class SubscriberCategoriesService {
  constructor(
    @InjectRepository(SubscriberCategory)
    private readonly categoryRepo: Repository<SubscriberCategory>,
  ) {}

  async findAll(subscriberId: string): Promise<SubscriberCategory[]> {
    return this.categoryRepo.find({
      where: { subscriber_id: subscriberId, is_active: true },
      order: { name: 'ASC' },
    });
  }

  async create(
    subscriberId: string,
    data: CreateCategoryDto,
  ): Promise<SubscriberCategory> {
    const existing = await this.categoryRepo.findOne({
      where: { subscriber_id: subscriberId, name: data.name },
    });
    if (existing) {
      throw new ConflictException('Já existe uma categoria com esse nome.');
    }

    const category = this.categoryRepo.create({
      subscriber_id: subscriberId,
      name: data.name,
      type: data.type ?? 'both',
    });

    return this.categoryRepo.save(category);
  }

  async update(
    subscriberId: string,
    categoryId: string,
    data: UpdateCategoryDto,
  ): Promise<SubscriberCategory> {
    const category = await this.categoryRepo.findOne({
      where: { id: categoryId, subscriber_id: subscriberId },
    });

    if (!category) {
      throw new NotFoundException('Categoria não encontrada.');
    }

    if (data.name !== undefined) category.name = data.name;
    if (data.type !== undefined) category.type = data.type;
    if (data.is_active !== undefined) category.is_active = data.is_active;

    return this.categoryRepo.save(category);
  }

  async remove(subscriberId: string, categoryId: string): Promise<void> {
    const category = await this.categoryRepo.findOne({
      where: { id: categoryId, subscriber_id: subscriberId },
    });

    if (!category) {
      throw new NotFoundException('Categoria não encontrada.');
    }

    await this.categoryRepo.remove(category);
  }

  /**
   * Bulk-create the standard Brazilian MEI category set for a subscriber.
   * Skips any names that already exist (idempotent — safe to call again).
   * Returns the full active list after seeding.
   */
  async seedDefaults(subscriberId: string): Promise<SubscriberCategory[]> {
    const existing = await this.categoryRepo.find({
      where: { subscriber_id: subscriberId },
    });
    const existingNames = new Set(existing.map((c) => c.name.toLowerCase()));

    const toCreate = DEFAULT_BRAZILIAN_MEI_CATEGORIES.filter(
      (def) => !existingNames.has(def.name.toLowerCase()),
    ).map((def) =>
      this.categoryRepo.create({
        subscriber_id: subscriberId,
        name: def.name,
        type: def.type,
      }),
    );

    if (toCreate.length > 0) {
      await this.categoryRepo.save(toCreate);
    }

    return this.findAll(subscriberId);
  }
}
