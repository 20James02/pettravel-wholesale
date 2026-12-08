import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

function getR2MediaConfig() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_MEDIA_BUCKET_NAME?.trim() || "pettravel-media";
  const publicBaseUrl = process.env.R2_PUBLIC_MEDIA_URL?.trim().replace(/\/+$/, "");

  if (accountId && accessKeyId && secretAccessKey && bucket && publicBaseUrl) {
    return { accountId, accessKeyId, secretAccessKey, bucket, publicBaseUrl };
  }
  return null;
}

let cachedClient: S3Client | null = null;
function getClient(cfg: {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
}): S3Client {
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: "auto",
      endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }
  return cachedClient;
}

/**
 * Detect real image type via magic bytes (JPEG, PNG, WebP).
 */
export function detectImageType(buf: Buffer): {
  ext: "jpg" | "png" | "webp";
  mime: string;
} | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return { ext: "png", mime: "image/png" };
  }
  // WebP: RIFF....WEBP
  if (
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

export async function uploadMediaImage(
  buffer: Buffer,
  folder: "products" | "avatars" | "branding" | "blog" = "products"
): Promise<{ url: string; backend: "r2" | "local" }> {
  const detected = detectImageType(buffer);
  if (!detected) {
    throw new Error("Định dạng ảnh không hợp lệ (chỉ hỗ trợ JPG, PNG, WebP)");
  }

  const fileName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${detected.ext}`;
  const objectKey = `${folder}/${fileName}`;
  const r2 = getR2MediaConfig();

  if (r2) {
    const client = getClient(r2);
    await client.send(
      new PutObjectCommand({
        Bucket: r2.bucket,
        Key: objectKey,
        Body: buffer,
        ContentType: detected.mime,
        CacheControl: "public, max-age=31536000, immutable",
      })
    );
    return {
      url: `${r2.publicBaseUrl}/${objectKey}`,
      backend: "r2",
    };
  }

  // Local dev fallback
  const targetDir = path.join(LOCAL_UPLOAD_DIR, folder);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, fileName), buffer);
  return {
    url: `/uploads/${folder}/${fileName}`,
    backend: "local",
  };
}
