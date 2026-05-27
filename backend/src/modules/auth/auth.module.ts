import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Subscriber } from '../../database/entities/subscriber.entity';
import { AdminUser } from '../../database/entities/admin-user.entity';
import { Plan } from '../../database/entities/plan.entity';
import { AccountUser } from '../../database/entities/account-user.entity';
import { AccountPhone } from '../../database/entities/account-phone.entity';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { AdminAuthController } from './admin-auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { SubscribersModule } from '../subscribers/subscribers.module';
import { PaymentsModule } from '../payments/payments.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRATION', '15m'),
        },
      }),
    }),
    TypeOrmModule.forFeature([Subscriber, AdminUser, Plan, AccountUser, AccountPhone]),
    SubscribersModule,
    PaymentsModule,
    // WhatsappModule provides WhatsappService for password-reset link
    // delivery (no SMTP yet — reset links go out via WhatsApp).
    WhatsappModule,
  ],
  controllers: [AuthController, AdminAuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
