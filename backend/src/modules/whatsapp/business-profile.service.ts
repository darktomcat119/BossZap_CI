import { Injectable, Logger, BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Thin wrapper around Meta's
 * `/{PHONE_NUMBER_ID}/whatsapp_business_profile` endpoint.
 *
 * Read returns the public-facing profile that any WhatsApp user sees
 * when they tap on the BossZap business contact: about text, address,
 * description, email, vertical (business category), websites, and the
 * URL of the profile photo. Write patches the same fields.
 *
 * Photo upload is intentionally NOT in this service — Meta requires a
 * two-step session upload (POST /uploads → POST profile/photo with the
 * session handle) that's worth a dedicated module with multipart
 * handling. Text fields cover Janete's main ask: "How can we add a
 * photo and a fixed name to our Bosszap profile, like large companies
 * already do" (May 21).
 *
 * The display name is set at the Meta Business Manager (and requires a
 * 1-3 day review) — not editable via this API.
 */

const ALLOWED_VERTICALS = [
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
] as const;
export type WhatsappVertical = (typeof ALLOWED_VERTICALS)[number];

export interface WhatsappBusinessProfile {
  about?: string | null;
  address?: string | null;
  description?: string | null;
  email?: string | null;
  vertical?: WhatsappVertical | null;
  websites?: string[] | null;
  profile_picture_url?: string | null;
}

@Injectable()
export class BusinessProfileService {
  private readonly logger = new Logger(BusinessProfileService.name);
  private readonly phoneNumberId: string;
  private readonly accessToken: string;
  private readonly apiUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.phoneNumberId = this.configService.get<string>(
      'WABA_PHONE_NUMBER_ID',
      '',
    );
    this.accessToken = this.configService.get<string>('WABA_ACCESS_TOKEN', '');
    this.apiUrl = `https://graph.facebook.com/v18.0/${this.phoneNumberId}/whatsapp_business_profile`;
  }

  async get(): Promise<WhatsappBusinessProfile> {
    const fields =
      'about,address,description,email,vertical,websites,profile_picture_url';
    const res = await fetch(`${this.apiUrl}?fields=${fields}`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
    if (!res.ok) {
      const body = await safeText(res);
      this.logger.warn(`WhatsApp profile GET ${res.status}: ${body}`);
      throw new BadGatewayException('WhatsApp profile fetch failed');
    }
    const payload = (await res.json()) as { data?: WhatsappBusinessProfile[] };
    const profile = payload.data?.[0] ?? {};
    return profile;
  }

  /**
   * Patch the profile. Only sends keys that are explicitly present in
   * `update` — undefined values are skipped so a single-field edit
   * doesn't wipe everything else. Empty string clears a field.
   */
  async patch(update: WhatsappBusinessProfile): Promise<void> {
    const body: Record<string, unknown> = {
      messaging_product: 'whatsapp',
    };
    if (update.about !== undefined) body.about = update.about ?? '';
    if (update.address !== undefined) body.address = update.address ?? '';
    if (update.description !== undefined)
      body.description = update.description ?? '';
    if (update.email !== undefined) body.email = update.email ?? '';
    if (update.vertical !== undefined && update.vertical) {
      if (!ALLOWED_VERTICALS.includes(update.vertical)) {
        throw new BadGatewayException(`Invalid vertical: ${update.vertical}`);
      }
      body.vertical = update.vertical;
    }
    if (update.websites !== undefined) {
      // Meta accepts up to 2 websites.
      body.websites = (update.websites ?? []).slice(0, 2);
    }

    const res = await fetch(this.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.accessToken}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await safeText(res);
      this.logger.warn(`WhatsApp profile PATCH ${res.status}: ${text}`);
      throw new BadGatewayException(
        `WhatsApp profile update failed (${res.status}): ${text}`,
      );
    }
    this.logger.log(
      `WhatsApp profile updated: keys=${Object.keys(body).filter((k) => k !== 'messaging_product').join(',')}`,
    );
  }
}

async function safeText(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 500);
  } catch {
    return '<unreadable>';
  }
}
