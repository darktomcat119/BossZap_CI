import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { Subscriber } from '../../database/entities/subscriber.entity';
import { Plan } from '../../database/entities/plan.entity';
import { AccountUser } from '../../database/entities/account-user.entity';
import { AccountPhone } from '../../database/entities/account-phone.entity';
import { normalizePhone } from '../subscribers/subscribers.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';

const SALT_ROUNDS = 12;
const INVITE_EXPIRY_DAYS = 7;
// 24h to confirm a WhatsApp-invited phone before it auto-expires —
// Janete's team isn't always around the bot in real-time.
const PHONE_CONFIRMATION_EXPIRY_HOURS = 24;

export type AddPhoneMode = 'dashboard' | 'whatsapp_invite';

export interface PhoneRow {
  id: string;
  phone: string;
  label: string | null;
  is_primary: boolean;
  status: 'active' | 'pending';
  invited_at: Date | null;
  activated_at: Date | null;
  created_at: Date;
}

export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  role: 'owner' | 'member';
  status: 'active' | 'invited' | 'suspended';
  last_login_at: Date | null;
  created_at: Date;
}

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    @InjectRepository(Subscriber)
    private readonly subscriberRepo: Repository<Subscriber>,
    @InjectRepository(Plan)
    private readonly planRepo: Repository<Plan>,
    @InjectRepository(AccountUser)
    private readonly userRepo: Repository<AccountUser>,
    @InjectRepository(AccountPhone)
    private readonly phoneRepo: Repository<AccountPhone>,
    private readonly whatsapp: WhatsappService,
  ) {}

  // ── Phones ────────────────────────────────────────────────────────

  async listPhones(subscriberId: string): Promise<PhoneRow[]> {
    const phones = await this.phoneRepo.find({
      where: { subscriber_id: subscriberId },
      order: { is_primary: 'DESC', created_at: 'ASC' },
    });
    return phones.map((p) => ({
      id: p.id,
      phone: p.phone,
      label: p.label,
      is_primary: p.is_primary,
      status: p.status,
      invited_at: p.invited_at,
      activated_at: p.activated_at,
      created_at: p.created_at,
    }));
  }

  async addPhone(
    subscriberId: string,
    rawPhone: string,
    label: string | null,
    mode: AddPhoneMode,
    invitedByUserId: string,
  ): Promise<PhoneRow & { confirmation_token?: string }> {
    const phone = normalizePhone(rawPhone);
    if (!/^\d{10,15}$/.test(phone)) {
      throw new BadRequestException('Telefone inválido.');
    }

    await this.enforcePhoneCap(subscriberId);

    // A phone can only belong to one account, ever. If it's already
    // taken — by this account or another — surface a clear conflict.
    const existing = await this.phoneRepo.findOne({ where: { phone } });
    if (existing) {
      if (existing.subscriber_id === subscriberId) {
        throw new ConflictException('Este número já está nesta conta.');
      }
      throw new ConflictException(
        'Este número já está vinculado a outra conta.',
      );
    }

    const isInvite = mode === 'whatsapp_invite';
    // Short 6-char token — easier for a human to retype if the message
    // gets mangled. Security comes from "must reply FROM the invited
    // phone", not token entropy alone.
    const token = isInvite ? crypto.randomBytes(3).toString('hex').toUpperCase() : null;
    const entry = this.phoneRepo.create({
      subscriber_id: subscriberId,
      phone,
      label,
      is_primary: false,
      status: isInvite ? 'pending' : 'active',
      invited_by_user_id: invitedByUserId,
      confirmation_token: token,
      invited_at: isInvite ? new Date() : null,
      activated_at: isInvite ? null : new Date(),
    });
    const saved = await this.phoneRepo.save(entry);

    // Fire-and-forget the invite message. We don't await — if WhatsApp
    // is briefly down, the row still exists and the dashboard shows it
    // as pending; the owner can re-trigger the invite later.
    if (isInvite && token) {
      void this.sendInviteMessage(subscriberId, phone, token, label).catch(
        (err) => {
          this.logger.warn(
            `Failed to send phone invite to ${phone}: ${(err as Error).message}`,
          );
        },
      );
    }

    return {
      id: saved.id,
      phone: saved.phone,
      label: saved.label,
      is_primary: saved.is_primary,
      status: saved.status,
      invited_at: saved.invited_at,
      activated_at: saved.activated_at,
      created_at: saved.created_at,
      ...(token ? { confirmation_token: token } : {}),
    };
  }

  private async sendInviteMessage(
    subscriberId: string,
    phone: string,
    token: string,
    label: string | null,
  ): Promise<void> {
    const subscriber = await this.subscriberRepo.findOne({
      where: { id: subscriberId },
    });
    const businessName = subscriber?.business_name ?? 'sua empresa';
    const greet = label ? `Olá, ${label}! 👋` : 'Olá! 👋';
    const text =
      `${greet}\n\nVocê foi convidado(a) para usar o *BossZap* da ` +
      `*${businessName}*. Com esse acesso, todas as mensagens que você ` +
      `enviar aqui passam a ser registradas na conta da empresa ` +
      `(orçamentos, agenda, financeiro etc.).\n\n` +
      `Pra confirmar e ativar seu acesso, responda exatamente:\n\n` +
      `*CONFIRMAR ${token}*\n\n` +
      `O convite expira em 24 horas. Se não foi você quem pediu, é só ignorar essa mensagem. 🙏`;
    await this.whatsapp.sendText({
      to: phone,
      text,
      subscriberId,
      priority: 'P1',
    });
  }

  async removePhone(
    subscriberId: string,
    phoneId: string,
    requesterRole: 'owner' | 'member',
  ): Promise<void> {
    if (requesterRole !== 'owner') {
      throw new ForbiddenException(
        'Apenas o proprietário da conta pode remover números.',
      );
    }
    const entry = await this.phoneRepo.findOne({
      where: { id: phoneId, subscriber_id: subscriberId },
    });
    if (!entry) throw new NotFoundException('Telefone não encontrado.');
    if (entry.is_primary) {
      throw new BadRequestException(
        'Não é possível remover o número principal da conta.',
      );
    }
    await this.phoneRepo.delete(entry.id);
  }

  /**
   * Look up a pending invite by the confirmation token a user pasted
   * back. Used by the WhatsApp confirm command and (eventually) a
   * deep-link variant.
   */
  async findPendingByToken(token: string): Promise<AccountPhone | null> {
    return this.phoneRepo.findOne({
      where: { confirmation_token: token, status: 'pending' },
    });
  }

  /**
   * Activate a pending phone when the new owner replies CONFIRMAR from
   * that phone. The reply phone MUST match the invited phone — anyone
   * else replying with a leaked token gets a 403.
   */
  async confirmPhone(
    token: string,
    replyingPhone: string,
  ): Promise<AccountPhone> {
    const entry = await this.findPendingByToken(token);
    if (!entry) throw new NotFoundException('Convite não encontrado.');

    const expiry = new Date(
      (entry.invited_at ?? entry.created_at).getTime() +
        PHONE_CONFIRMATION_EXPIRY_HOURS * 60 * 60 * 1000,
    );
    if (Date.now() > expiry.getTime()) {
      throw new BadRequestException('Convite expirado.');
    }

    if (normalizePhone(replyingPhone) !== entry.phone) {
      throw new ForbiddenException(
        'Este convite é para outro número de telefone.',
      );
    }

    entry.status = 'active';
    entry.confirmation_token = null;
    entry.activated_at = new Date();
    return this.phoneRepo.save(entry);
  }

  // ── Users ─────────────────────────────────────────────────────────

  async listUsers(subscriberId: string): Promise<UserRow[]> {
    const users = await this.userRepo.find({
      where: { subscriber_id: subscriberId },
      order: { role: 'ASC', created_at: 'ASC' },
    });
    return users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      status: u.status,
      last_login_at: u.last_login_at,
      created_at: u.created_at,
    }));
  }

  async inviteUser(
    subscriberId: string,
    email: string,
    name: string | null,
    role: 'owner' | 'member',
    inviterId: string,
    inviterRole: 'owner' | 'member',
  ): Promise<{ id: string; email: string; invite_token: string }> {
    if (inviterRole !== 'owner') {
      throw new ForbiddenException(
        'Apenas o proprietário da conta pode convidar usuários.',
      );
    }
    if (role === 'owner') {
      // Ownership transfer is a separate flow with stronger checks; we
      // don't let invites create a second owner.
      throw new BadRequestException(
        'Convites só podem criar membros. Para transferir a propriedade, use a página de configurações da conta.',
      );
    }

    await this.enforceUserCap(subscriberId);

    const normalizedEmail = email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new BadRequestException('E-mail inválido.');
    }

    const existing = await this.userRepo.findOne({
      where: { email: normalizedEmail },
    });
    if (existing) {
      throw new ConflictException(
        'Este e-mail já está cadastrado em uma conta BossZap.',
      );
    }

    const token = crypto.randomBytes(24).toString('hex');
    const expiry = new Date(
      Date.now() + INVITE_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
    );
    const user = await this.userRepo.save(
      this.userRepo.create({
        subscriber_id: subscriberId,
        email: normalizedEmail,
        name,
        role,
        status: 'invited',
        invited_by_user_id: inviterId,
        invite_token: token,
        invite_expires_at: expiry,
      }),
    );

    return { id: user.id, email: user.email, invite_token: token };
  }

  async acceptInvite(
    token: string,
    password: string,
  ): Promise<{ user_id: string; email: string; subscriber_id: string }> {
    if (password.length < 8) {
      throw new BadRequestException('A senha deve ter pelo menos 8 caracteres.');
    }
    const user = await this.userRepo.findOne({
      where: { invite_token: token, status: 'invited' },
    });
    if (!user) throw new NotFoundException('Convite inválido ou já usado.');
    if (user.invite_expires_at && user.invite_expires_at < new Date()) {
      throw new BadRequestException('Convite expirado.');
    }

    user.password_hash = await bcrypt.hash(password, SALT_ROUNDS);
    user.status = 'active';
    user.invite_token = null;
    user.invite_expires_at = null;
    await this.userRepo.save(user);

    return {
      user_id: user.id,
      email: user.email,
      subscriber_id: user.subscriber_id,
    };
  }

  async removeUser(
    subscriberId: string,
    userId: string,
    requesterId: string,
    requesterRole: 'owner' | 'member',
  ): Promise<void> {
    if (requesterRole !== 'owner') {
      throw new ForbiddenException(
        'Apenas o proprietário da conta pode remover usuários.',
      );
    }
    if (userId === requesterId) {
      throw new BadRequestException(
        'Você não pode remover a si mesmo. Transfira a propriedade primeiro.',
      );
    }
    const user = await this.userRepo.findOne({
      where: { id: userId, subscriber_id: subscriberId },
    });
    if (!user) throw new NotFoundException('Usuário não encontrado.');
    if (user.role === 'owner') {
      throw new BadRequestException(
        'Não é possível remover o proprietário da conta.',
      );
    }
    await this.userRepo.delete(user.id);
  }

  async getMe(userId: string): Promise<UserRow & { subscriber_id: string }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Usuário não encontrado.');
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      status: user.status,
      last_login_at: user.last_login_at,
      created_at: user.created_at,
      subscriber_id: user.subscriber_id,
    };
  }

  async updateOwnProfile(
    userId: string,
    data: { name?: string | null; email?: string },
  ): Promise<UserRow> {
    const patch: Partial<AccountUser> = {};
    if (data.name !== undefined) patch.name = data.name;
    if (data.email !== undefined) {
      const normalized = data.email.toLowerCase().trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        throw new BadRequestException('E-mail inválido.');
      }
      const clash = await this.userRepo.findOne({
        where: { email: normalized },
      });
      if (clash && clash.id !== userId) {
        throw new ConflictException('E-mail já está em uso.');
      }
      patch.email = normalized;
    }
    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('Nada para atualizar.');
    }
    await this.userRepo.update(userId, patch);
    const fresh = await this.userRepo.findOne({ where: { id: userId } });
    return {
      id: fresh!.id,
      email: fresh!.email,
      name: fresh!.name,
      role: fresh!.role,
      status: fresh!.status,
      last_login_at: fresh!.last_login_at,
      created_at: fresh!.created_at,
    };
  }

  async changeOwnPassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    if (newPassword.length < 8) {
      throw new BadRequestException('A nova senha deve ter pelo menos 8 caracteres.');
    }
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user || !user.password_hash) {
      throw new NotFoundException('Usuário não encontrado.');
    }
    const valid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!valid) throw new ForbiddenException('Senha atual incorreta.');

    user.password_hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await this.userRepo.save(user);
  }

  // ── Caps ──────────────────────────────────────────────────────────

  private async enforcePhoneCap(subscriberId: string): Promise<void> {
    const cap = await this.getPlanCap(subscriberId, 'phones');
    const count = await this.phoneRepo.count({
      where: { subscriber_id: subscriberId },
    });
    if (count >= cap) {
      throw new ForbiddenException(
        `Seu plano permite até ${cap} ${cap === 1 ? 'número' : 'números'}. Faça upgrade para adicionar mais.`,
      );
    }
  }

  private async enforceUserCap(subscriberId: string): Promise<void> {
    const cap = await this.getPlanCap(subscriberId, 'users');
    // Count invited rows too — a pending invite still occupies a seat.
    const count = await this.userRepo.count({
      where: { subscriber_id: subscriberId },
    });
    if (count >= cap) {
      throw new ForbiddenException(
        `Seu plano permite até ${cap} ${cap === 1 ? 'usuário' : 'usuários'}. Faça upgrade para convidar mais.`,
      );
    }
  }

  private async getPlanCap(
    subscriberId: string,
    kind: 'phones' | 'users',
  ): Promise<number> {
    const subscriber = await this.subscriberRepo.findOne({
      where: { id: subscriberId },
    });
    if (!subscriber) throw new NotFoundException('Conta não encontrada.');
    if (!subscriber.plan_id) {
      // No plan = trial / onboarding → single seat, encourages picking
      // a plan before scaling the team.
      return 1;
    }
    const plan = await this.planRepo.findOne({
      where: { id: subscriber.plan_id },
    });
    if (!plan) return 1;
    return kind === 'phones'
      ? plan.max_phones_per_account
      : plan.max_users_per_account;
  }
}
