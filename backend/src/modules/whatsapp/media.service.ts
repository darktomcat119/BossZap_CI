import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WhatsappService } from './whatsapp.service';

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

// Server-side resize policy (May 22, 2026). Whatsapp Cloud delivers
// images at whatever resolution the user's camera shot (often 12 MP
// JPGs at 3-5 MB each). For our use cases — a tiny logo in PDFs and a
// circular avatar in the CRM — anything above 1024px is wasted bytes.
// Resize before S3 so the bucket stays lean, PDF generation stays fast,
// and CRM list pages don't push 5 MB of avatars to the browser.
const MAX_DIMENSION_BY_PURPOSE: Record<string, number> = {
  logo: 1024, // shown larger in PDF header — needs to stay crisp
};
const DEFAULT_MAX_DIMENSION = 512;
const JPEG_QUALITY = 82;

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly openaiApiKey: string;
  private readonly s3Bucket: string;
  private readonly s3Region: string;

  constructor(
    private readonly whatsappService: WhatsappService,
    private readonly configService: ConfigService,
  ) {
    this.openaiApiKey = this.configService.get<string>('OPENAI_API_KEY', '');
    this.s3Bucket = this.configService.get<string>(
      'AWS_S3_BUCKET',
      'bosszap-files',
    );
    this.s3Region = this.configService.get<string>('AWS_REGION', 'sa-east-1');
  }

  async transcribeAudio(mediaId: string): Promise<string> {
    this.logger.log(`Transcribing audio ${mediaId}`);

    const mediaUrl = await this.whatsappService.getMediaUrl(mediaId);
    const audioBuffer = await this.whatsappService.downloadMedia(mediaUrl);

    const formData = new FormData();
    const audioBlob = new Blob([new Uint8Array(audioBuffer) as any], {
      type: 'audio/ogg',
    });
    formData.append('file', audioBlob, 'audio.ogg');
    formData.append('model', 'whisper-1');

    const response = await fetch(
      'https://api.openai.com/v1/audio/transcriptions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.openaiApiKey}`,
        },
        body: formData,
      },
    );

    if (!response.ok) {
      const error = await response.text();
      this.logger.error(`Whisper API error: ${error}`);
      throw new Error(`Whisper transcription failed: ${error}`);
    }

    const result = (await response.json()) as { text: string };
    this.logger.log(`Audio transcribed: ${result.text.substring(0, 50)}...`);
    return result.text;
  }

  async processAndStoreImage(
    mediaId: string,
    subscriberId: string,
    purpose: string,
  ): Promise<string> {
    this.logger.log(`Processing image ${mediaId} for ${subscriberId}`);

    const mediaUrl = await this.whatsappService.getMediaUrl(mediaId);
    const imageBuffer = await this.whatsappService.downloadMedia(mediaUrl);

    // Resize + recompress before upload. Best-effort: if sharp fails
    // for any reason (corrupt file, unsupported codec) we fall back to
    // the original bytes so the user's upload still works.
    const resized = await this.resizeImage(imageBuffer, purpose).catch((err) => {
      this.logger.warn(
        `Image resize failed for ${mediaId} (${purpose}): ${
          err instanceof Error ? err.message : String(err)
        }. Falling back to original bytes.`,
      );
      return imageBuffer;
    });

    const key = `subscribers/${subscriberId}/${purpose}/` + `${Date.now()}.jpg`;

    await this.uploadToS3(resized, key, 'image/jpeg');

    this.logger.log(
      `Image stored at key ${key} ` +
        `(${imageBuffer.length} → ${resized.length} bytes, ` +
        `${Math.round((1 - resized.length / imageBuffer.length) * 100)}% saved)`,
    );
    // Return the bare object key — the bucket has Block Public Access on,
    // so consumers (e.g. logo_url) must sign a fresh GET URL on read
    // rather than persisting a plain or pre-signed URL. See common/s3.util.
    return key;
  }

  /**
   * Web/CRM-driven variant of processAndStoreImage. Takes a raw buffer
   * (from a multipart upload) instead of fetching from WhatsApp,
   * applies the same resize + S3 pipeline, and returns the bare S3
   * key. Used by the CRM "upload photo" button for clients that
   * Janete hasn't WhatsApp'd yet.
   */
  async uploadAndStoreImage(
    buffer: Buffer,
    subscriberId: string,
    purpose: string,
  ): Promise<string> {
    this.logger.log(
      `Uploading image (${buffer.length} bytes) for ${subscriberId} → ${purpose}`,
    );
    const resized = await this.resizeImage(buffer, purpose).catch((err) => {
      this.logger.warn(
        `Image resize failed (${purpose}): ${
          err instanceof Error ? err.message : String(err)
        }. Falling back to original bytes.`,
      );
      return buffer;
    });
    const key = `subscribers/${subscriberId}/${purpose}/${Date.now()}.jpg`;
    await this.uploadToS3(resized, key, 'image/jpeg');
    this.logger.log(
      `Image stored at key ${key} ` +
        `(${buffer.length} → ${resized.length} bytes, ` +
        `${Math.round((1 - resized.length / buffer.length) * 100)}% saved)`,
    );
    return key;
  }

  /**
   * Resize an image buffer to a sensible max dimension for the given
   * purpose, recompress as JPG at quality 82, strip EXIF/metadata.
   * Returns the new buffer. Uses sharp via dynamic import so the
   * heavy native module isn't loaded unless an image actually comes
   * through this code path.
   */
  private async resizeImage(
    input: Buffer,
    purpose: string,
  ): Promise<Buffer> {
    // The first key segment determines the policy: "logo" → 1024,
    // "clients/<id>" → 512 (default), "documents/<id>" → 512.
    const head = purpose.split('/')[0];
    const maxDim = MAX_DIMENSION_BY_PURPOSE[head] ?? DEFAULT_MAX_DIMENSION;

    const sharp = (await import('sharp')).default;
    return sharp(input)
      .rotate() // honour EXIF orientation before stripping metadata
      .resize({
        width: maxDim,
        height: maxDim,
        fit: 'inside', // never upscale; preserve aspect ratio
        withoutEnlargement: true,
      })
      .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
      .toBuffer();
  }

  async uploadToS3(
    buffer: Buffer,
    key: string,
    contentType: string,
  ): Promise<string> {
    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');

    const s3 = new S3Client({ region: this.s3Region });

    await s3.send(
      new PutObjectCommand({
        Bucket: this.s3Bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      }),
    );

    return (
      `https://${this.s3Bucket}.s3.` + `${this.s3Region}.amazonaws.com/${key}`
    );
  }

  async uploadPdfToS3(
    buffer: Buffer,
    subscriberId: string,
    filename: string,
  ): Promise<string> {
    const key = `subscribers/${subscriberId}/documents/${filename}`;
    return this.uploadToS3(buffer, key, 'application/pdf');
  }

  isValidImageType(mimeType: string): boolean {
    return ALLOWED_IMAGE_TYPES.includes(mimeType);
  }
}
