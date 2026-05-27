import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { ExtractJwt, Strategy } from 'passport-jwt';

interface JwtPayload {
  sub: string;
  type: 'subscriber' | 'admin';
  email?: string;
  phone?: string;
  // Present on subscriber tokens issued after multi-user rollout.
  // Older tokens (issued pre-rollout) don't have it — falls back to
  // `sub` so existing sessions keep working until they refresh.
  user_id?: string;
  role?: 'owner' | 'member';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  validate(payload: JwtPayload) {
    return {
      // `id` stays the SUBSCRIBER id (the account). Every existing
      // controller scopes data by this — don't change without auditing
      // every consumer.
      id: payload.sub,
      type: payload.type,
      email: payload.email,
      phone: payload.phone,
      // New fields used by team/phone management endpoints. `user_id`
      // identifies the human acting; `role` gates owner-only actions.
      user_id: payload.user_id ?? payload.sub,
      role: payload.role ?? 'owner',
    };
  }
}
