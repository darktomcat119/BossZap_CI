import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { Subscriber } from '../../database/entities/subscriber.entity';
import { AdminUser } from '../../database/entities/admin-user.entity';
import { Plan } from '../../database/entities/plan.entity';
import { AccountUser } from '../../database/entities/account-user.entity';
import { AccountPhone } from '../../database/entities/account-phone.entity';
import { PaymentService } from '../payments/payment.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { signS3GetUrl, subscriberLogoKey } from '../../common/s3.util';
import {
  normalizePhone,
  phoneLookupVariants,
} from '../subscribers/subscribers.service';

const SALT_ROUNDS = 12;

interface TokenPayload {
  sub: string;
  type: 'subscriber' | 'admin';
  email?: string;
  phone?: string;
  user_id?: string;
  role?: 'owner' | 'member';
}

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
}

export interface RegisterResult extends AuthTokens {
  checkout_url?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(Subscriber)
    private readonly subscriberRepo: Repository<Subscriber>,
    @InjectRepository(AdminUser)
    private readonly adminRepo: Repository<AdminUser>,
    @InjectRepository(Plan)
    private readonly planRepo: Repository<Plan>,
    @InjectRepository(AccountUser)
    private readonly accountUserRepo: Repository<AccountUser>,
    @InjectRepository(AccountPhone)
    private readonly accountPhoneRepo: Repository<AccountPhone>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly paymentService: PaymentService,
    private readonly whatsapp: WhatsappService,
  ) {}

  async registerSubscriber(
    email: string,
    password: string,
    phone: string,
    ownerName: string,
    planName?: string,
  ): Promise<RegisterResult> {
    // Canonicalize the phone before anything else — WhatsApp sends one
    // form ("5567992117522"), web signup another ("+5567992117522") —
    // and check ALL known variants so a re-signup with a differently
    // formatted number doesn't create a duplicate account (which would
    // split the user's data between two subscriber records).
    const normalizedPhone = normalizePhone(phone);
    const existing = await this.subscriberRepo.findOne({
      where: [{ email }, { phone: In(phoneLookupVariants(phone)) }],
    });
    if (existing) {
      throw new ConflictException('E-mail ou telefone já cadastrado.');
    }

    // Look up selected plan (default to Pro)
    const selectedPlanName = planName || 'Pro';
    const plan = await this.planRepo.findOne({
      where: {
        name:
          selectedPlanName.charAt(0).toUpperCase() +
          selectedPlanName.slice(1).toLowerCase(),
        is_active: true,
      },
    });

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const subscriber = this.subscriberRepo.create({
      email,
      password_hash: passwordHash,
      phone: normalizedPhone,
      owner_name: ownerName,
      preferred_language: 'pt-BR',
      status: 'onboarding',
      plan_id: plan?.id ?? null,
    });
    await this.subscriberRepo.save(subscriber);

    // Multi-user: create the owner row in account_users + the primary
    // phone in account_phones. The subscriber columns above are kept
    // as denormalized fallbacks for legacy code paths; account_users /
    // account_phones are the source of truth from now on.
    const ownerUser = this.accountUserRepo.create({
      subscriber_id: subscriber.id,
      email: email.toLowerCase(),
      password_hash: passwordHash,
      name: ownerName,
      role: 'owner',
      status: 'active',
    });
    await this.accountUserRepo.save(ownerUser);

    await this.accountPhoneRepo.save(
      this.accountPhoneRepo.create({
        subscriber_id: subscriber.id,
        phone: normalizedPhone,
        label: 'Principal',
        is_primary: true,
        status: 'active',
        activated_at: new Date(),
      }),
    );

    const tokens = this.generateTokens({
      sub: subscriber.id,
      type: 'subscriber',
      email: subscriber.email ?? undefined,
      phone: subscriber.phone,
      user_id: ownerUser.id,
      role: 'owner',
    });

    // Create Stripe checkout session if plan found
    let checkoutUrl: string | undefined;
    if (plan) {
      try {
        const result = await this.paymentService.createSubscription(
          subscriber.id,
          plan.id,
        );
        checkoutUrl = result.checkoutUrl;
      } catch (error) {
        this.logger.warn(
          `Could not create checkout for subscriber=${subscriber.id}: ${error}`,
        );
      }
    }

    return { ...tokens, checkout_url: checkoutUrl };
  }

  async loginSubscriber(email: string, password: string): Promise<AuthTokens> {
    // Multi-user: look up the credential in account_users (any owner OR
    // member can log in). The subscriber record is loaded second, to
    // build the JWT phone claim and confirm the account isn't suspended.
    const user = await this.accountUserRepo.findOne({
      where: { email: email.toLowerCase() },
    });
    if (!user || !user.password_hash || user.status !== 'active') {
      throw new UnauthorizedException('E-mail ou senha incorretos.');
    }

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      throw new UnauthorizedException('E-mail ou senha incorretos.');
    }

    const subscriber = await this.subscriberRepo.findOne({
      where: { id: user.subscriber_id },
    });
    if (!subscriber) {
      throw new UnauthorizedException('Conta não encontrada.');
    }

    // Cheap touch — useful for the team-management UI showing last login.
    await this.accountUserRepo.update(user.id, { last_login_at: new Date() });

    return this.generateTokens({
      sub: subscriber.id,
      type: 'subscriber',
      email: user.email,
      phone: subscriber.phone,
      user_id: user.id,
      role: user.role,
    });
  }

  async loginAdmin(email: string, password: string): Promise<AuthTokens> {
    const admin = await this.adminRepo.findOne({
      where: { email },
    });
    if (!admin) {
      throw new UnauthorizedException('E-mail ou senha incorretos.');
    }

    const isValid = await bcrypt.compare(password, admin.password_hash);
    if (!isValid) {
      throw new UnauthorizedException('E-mail ou senha incorretos.');
    }

    return this.generateTokens({
      sub: admin.id,
      type: 'admin',
      email: admin.email,
    });
  }

  /**
   * Janete May 21 ask: "esqueci minha senha não tem no login". Generates
   * a single-use reset token, stores it on the account_user, and sends
   * a WhatsApp message with the reset link to the ACCOUNT'S primary
   * phone (members route through the owner since we don't store a
   * per-member phone). Always returns success — never reveals whether
   * the email exists.
   */
  async forgotPassword(rawEmail: string): Promise<void> {
    const email = (rawEmail ?? '').toLowerCase().trim();
    if (!email) return;

    const user = await this.accountUserRepo.findOne({ where: { email } });
    if (!user || user.status !== 'active') {
      // Soft-fail silently — don't leak which emails exist. We still
      // burn the same wall-clock cost as the happy path below.
      this.logger.log(`forgotPassword no-op for ${email}`);
      return;
    }

    const token = crypto.randomBytes(24).toString('hex');
    // 1 hour expiry — short enough that a leaked link is mostly harmless
    // by the time anyone exploits it, long enough that a slow phone /
    // WhatsApp queue doesn't lock people out.
    const expires = new Date(Date.now() + 60 * 60 * 1000);
    await this.accountUserRepo.update(user.id, {
      password_reset_token: token,
      password_reset_expires_at: expires,
    });

    // Look up the account's primary phone — that's where the reset link
    // goes. Members get reached through the owner (the owner sees the
    // link in WhatsApp and forwards it however they want).
    const primary = await this.accountPhoneRepo.findOne({
      where: { subscriber_id: user.subscriber_id, is_primary: true, status: 'active' },
    });
    if (!primary) {
      this.logger.warn(
        `forgotPassword: no primary phone for subscriber ${user.subscriber_id}`,
      );
      return;
    }

    const appUrl =
      this.configService.get<string>('APP_URL') ?? 'https://app.bosszap.com.br';
    const resetUrl = `${appUrl}/pt-BR/reset-password?token=${token}`;
    const subscriber = await this.subscriberRepo.findOne({
      where: { id: user.subscriber_id },
    });
    const businessName = subscriber?.business_name ?? 'sua conta BossZap';
    const targetName = user.name ?? user.email;

    const text =
      `🔐 *Recuperação de senha — ${businessName}*\n\n` +
      `Recebemos um pedido pra resetar a senha do usuário *${targetName}*.\n\n` +
      `Pra criar uma nova senha, clique aqui (válido por 1 hora):\n` +
      `${resetUrl}\n\n` +
      `Se não foi você quem pediu, pode ignorar esta mensagem — a senha atual continua valendo. 🙏`;

    try {
      await this.whatsapp.sendText({
        to: primary.phone,
        text,
        subscriberId: user.subscriber_id,
        priority: 'P1',
      });
    } catch (err) {
      this.logger.warn(
        `Failed to send password reset to ${primary.phone}: ${(err as Error).message}`,
      );
    }
  }

  async resetPassword(
    token: string,
    newPassword: string,
  ): Promise<{ email: string }> {
    if (!token) throw new BadRequestException('Token inválido.');
    if (!newPassword || newPassword.length < 8) {
      throw new BadRequestException(
        'A nova senha precisa ter pelo menos 8 caracteres.',
      );
    }

    const user = await this.accountUserRepo.findOne({
      where: { password_reset_token: token },
    });
    if (!user) {
      throw new BadRequestException('Link inválido ou já usado.');
    }
    if (
      !user.password_reset_expires_at ||
      user.password_reset_expires_at < new Date()
    ) {
      throw new BadRequestException(
        'Link expirado. Solicite uma nova recuperação de senha.',
      );
    }

    const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await this.accountUserRepo.update(user.id, {
      password_hash: hash,
      password_reset_token: null,
      password_reset_expires_at: null,
    });

    // Keep the legacy subscribers.password_hash mirror in sync for the
    // owner — old code paths that still read it (admin reset, etc.)
    // stay correct.
    if (user.role === 'owner') {
      await this.subscriberRepo.update(user.subscriber_id, {
        password_hash: hash,
      });
    }

    return { email: user.email };
  }

  async refreshToken(token: string): Promise<AuthTokens> {
    try {
      const payload = this.jwtService.verify<TokenPayload>(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
      return this.generateTokens({
        sub: payload.sub,
        type: payload.type,
        email: payload.email,
        phone: payload.phone,
        user_id: payload.user_id,
        role: payload.role,
      });
    } catch {
      throw new UnauthorizedException('Sessão expirada. Faça login novamente.');
    }
  }

  async getSubscriberProfile(subscriberId: string) {
    const subscriber = await this.subscriberRepo.findOne({
      where: { id: subscriberId },
      relations: ['plan'],
    });
    if (!subscriber) {
      throw new UnauthorizedException('Conta não encontrada.');
    }
    const { password_hash, ...profile } = subscriber;
    // `logo_url` is stored as a bare S3 key (or a legacy URL form) — turn
    // it into a freshly signed GET URL so it actually resolves.
    profile.logo_url = await signS3GetUrl(profile.logo_url);
    return profile;
  }

  async updateSubscriberProfile(
    subscriberId: string,
    data: Partial<Subscriber>,
  ) {
    const { password_hash, id, phone, ...allowed } = data as any;
    await this.subscriberRepo.update(subscriberId, allowed);
    return this.getSubscriberProfile(subscriberId);
  }

  async uploadSubscriberLogo(
    subscriberId: string,
    file: { buffer: Buffer; mimetype: string; originalname: string; size: number },
  ): Promise<{ logo_url: string }> {
    if (!file || !file.buffer) {
      throw new UnauthorizedException('Nenhum arquivo enviado.');
    }
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.mimetype)) {
      throw new UnauthorizedException(
        'Formato não suportado. Use PNG, JPG ou WEBP.',
      );
    }
    const maxBytes = 2 * 1024 * 1024; // 2 MB
    if (file.size > maxBytes) {
      throw new UnauthorizedException('Arquivo muito grande (máx. 2 MB).');
    }

    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');

    const region = process.env.AWS_REGION ?? 'sa-east-1';
    const bucket = process.env.AWS_S3_BUCKET ?? 'bosszap-files';
    const ext =
      file.originalname.match(/\.(png|jpe?g|webp)$/i)?.[1] ||
      file.mimetype.split('/')[1];
    const key = subscriberLogoKey(subscriberId, ext);

    const s3 = new S3Client({ region });
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
      }),
    );

    // Persist the bare object key. The bucket has Block Public Access on,
    // and a pre-signed URL can't live longer than 7 days, so we sign a
    // fresh GET URL on every read instead (see getSubscriberProfile).
    await this.subscriberRepo.update(subscriberId, { logo_url: key });
    const url = await signS3GetUrl(key);
    return { logo_url: url ?? '' };
  }

  private generateTokens(payload: TokenPayload): AuthTokens {
    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.jwtService.sign(payload, {
      expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRATION', '7d'),
    });
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
    };
  }
}
