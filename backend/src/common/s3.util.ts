/**
 * Resolve a stored S3 reference into a usable URL.
 *
 * `logo_url` (and similar columns) historically stored a mix of:
 *   - bare keys:            subscribers/<id>/logo/<ts>.png
 *   - plain object URLs:    https://<bucket>.s3.<region>.amazonaws.com/<key>
 *   - pre-signed URLs:      <plain url>?X-Amz-Algorithm=...&X-Amz-Signature=...
 *
 * The bucket has Block Public Access on, so neither the plain object URL
 * nor an expired pre-signed URL works. The only thing that reliably
 * resolves is a *freshly* signed GET URL — so on every read we extract
 * the key (from whichever form was stored) and re-sign it.
 *
 * Going forward, callers should store the bare key and let this helper
 * produce the URL at read time.
 */
export async function signS3GetUrl(
  stored: string | null | undefined,
  expiresInSeconds = 7 * 24 * 3600, // 7 days = SigV4 max
): Promise<string | null> {
  if (!stored) return null;

  const region = process.env.AWS_REGION ?? 'sa-east-1';
  const bucket = process.env.AWS_S3_BUCKET ?? 'bosszap-files';

  let key = stored.trim();

  // If it's an S3 URL (plain or pre-signed), pull the key out of the path.
  const m = key.match(/amazonaws\.com\/(.+?)(?:\?|$)/i);
  if (m) {
    key = decodeURIComponent(m[1]);
  } else if (/^https?:\/\//i.test(key)) {
    // Some other absolute URL we don't own — leave it untouched.
    return key;
  }

  const { S3Client, GetObjectCommand } = await import('@aws-sdk/client-s3');
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');

  const s3 = new S3Client({ region });
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), {
    expiresIn: expiresInSeconds,
  });
}

/** Build the bare object key for a subscriber logo upload. */
export function subscriberLogoKey(subscriberId: string, ext: string): string {
  return `subscribers/${subscriberId}/logo/${Date.now()}.${ext.toLowerCase()}`;
}
