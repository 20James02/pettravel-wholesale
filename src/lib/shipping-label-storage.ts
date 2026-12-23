import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

export const MAX_SHIPPING_LABEL_BYTES = 5 * 1024 * 1024; // 5MB
const LOCAL_LABELS_DIR = path.join(process.cwd(), "storage", "shipping-labels");

function getPrivateR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET_NAME?.trim();

  if (accountId && accessKeyId && secretAccessKey && bucket) {
    return { accountId, accessKeyId, secretAccessKey, bucket };
  }
  return null;
}

let cachedClient: S3Client | null = null;
function getR2Client(cfg: {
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
 * Magic-byte verification for shipping label uploads (PDF, PNG, JPEG, WebP).
 */
export function detectShippingLabelFile(buf: Buffer): {
  ext: "pdf" | "png" | "jpg" | "webp";
  mime: string;
} | null {
  if (buf.length < 12) return null;
  // PDF: %PDF-
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { ext: "pdf", mime: "application/pdf" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // PNG: 89 50 4E 47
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

export function buildShippingLabelStorageKey(
  orderCode: string,
  ext: "pdf" | "png" | "jpg" | "webp"
): string {
  const safeCode = orderCode.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || "order";
  return `label-${safeCode}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
}

export async function saveShippingLabel(
  storageKey: string,
  buffer: Buffer,
  mimeType: string
): Promise<"r2" | "local"> {
  const safeKey = path.basename(storageKey);
  const r2 = getPrivateR2Config();

  if (r2) {
    const client = getR2Client(r2);
    await client.send(
      new PutObjectCommand({
        Bucket: r2.bucket,
        Key: `shipping-labels/${safeKey}`,
        Body: buffer,
        ContentType: mimeType,
      })
    );
    return "r2";
  }

  await fs.mkdir(LOCAL_LABELS_DIR, { recursive: true });
  await fs.writeFile(path.join(LOCAL_LABELS_DIR, safeKey), buffer);
  return "local";
}

export async function readShippingLabel(storageKey: string): Promise<Buffer | null> {
  const safeKey = path.basename(storageKey);
  const r2 = getPrivateR2Config();

  if (r2) {
    try {
      const client = getR2Client(r2);
      const res = await client.send(
        new GetObjectCommand({
          Bucket: r2.bucket,
          Key: `shipping-labels/${safeKey}`,
        })
      );
      if (!res.Body) return null;
      const bytes = await res.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch {
      return null;
    }
  }

  try {
    return await fs.readFile(path.join(LOCAL_LABELS_DIR, safeKey));
  } catch {
    return null;
  }
}

export async function deleteShippingLabel(storageKey: string): Promise<void> {
  if (!storageKey) return;
  const safeKey = path.basename(storageKey);
  const r2 = getPrivateR2Config();

  if (r2) {
    try {
      const client = getR2Client(r2);
      await client.send(
        new DeleteObjectCommand({
          Bucket: r2.bucket,
          Key: `shipping-labels/${safeKey}`,
        })
      );
    } catch {
      // ignore missing
    }
    return;
  }

  try {
    await fs.unlink(path.join(LOCAL_LABELS_DIR, safeKey));
  } catch {
    // ignore missing
  }
}
