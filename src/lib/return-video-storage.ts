import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const MAX_RETURN_VIDEO_BYTES = 50 * 1024 * 1024; // 50MB
export const RETURN_VIDEO_TTL_DAYS = 15; // Auto-delete after 15 days

const LOCAL_VIDEOS_DIR = path.join(process.cwd(), "storage", "return-videos");

export const ALLOWED_VIDEO_MIMES: Record<string, "mp4" | "mov" | "webm"> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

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

export function buildReturnVideoStorageKey(
  orderCode: string,
  ext: "mp4" | "mov" | "webm"
): string {
  const safeCode = orderCode.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || "order";
  return `ret-${safeCode}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
}

export function computeReturnVideoExpiry(): Date {
  return new Date(Date.now() + RETURN_VIDEO_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Generates a 10-minute direct-to-R2 Presigned PUT URL for unboxing video uploads
 * (bypasses Vercel 4.5MB serverless request body limit cleanly, up to 50MB).
 */
export async function createReturnVideoPresignedPut(params: {
  orderCode: string;
  contentType: string;
}): Promise<{
  mode: "r2_presigned" | "local_fallback";
  storageKey: string;
  uploadUrl?: string;
  expiresAt: Date;
}> {
  const ext = ALLOWED_VIDEO_MIMES[params.contentType.toLowerCase()] || "mp4";
  const storageKey = buildReturnVideoStorageKey(params.orderCode, ext);
  const expiresAt = computeReturnVideoExpiry();
  const r2 = getPrivateR2Config();

  if (r2) {
    const client = getR2Client(r2);
    const cmd = new PutObjectCommand({
      Bucket: r2.bucket,
      Key: `return-videos/${storageKey}`,
      ContentType: params.contentType,
    });
    const uploadUrl = await getSignedUrl(client, cmd, { expiresIn: 600 });
    return {
      mode: "r2_presigned",
      storageKey,
      uploadUrl,
      expiresAt,
    };
  }

  return {
    mode: "local_fallback",
    storageKey,
    expiresAt,
  };
}

export async function saveLocalReturnVideo(
  storageKey: string,
  buffer: Buffer
): Promise<void> {
  const safeKey = path.basename(storageKey);
  await fs.mkdir(LOCAL_VIDEOS_DIR, { recursive: true });
  await fs.writeFile(path.join(LOCAL_VIDEOS_DIR, safeKey), buffer);
}

/**
 * Generates a 20-minute Presigned GET URL for smooth HTML5 <video> streaming & download.
 */
export async function getReturnVideoSignedUrl(
  storageKey: string,
  downloadFileName?: string
): Promise<string | null> {
  const safeKey = path.basename(storageKey);
  const r2 = getPrivateR2Config();
  if (!r2) return null;

  const client = getR2Client(r2);
  const cmd = new GetObjectCommand({
    Bucket: r2.bucket,
    Key: `return-videos/${safeKey}`,
    ...(downloadFileName
      ? {
          ResponseContentDisposition: `inline; filename="${downloadFileName.replace(/"/g, "")}"`,
        }
      : {}),
  });
  return getSignedUrl(client, cmd, { expiresIn: 1200 });
}

export async function readLocalReturnVideo(
  storageKey: string
): Promise<Buffer | null> {
  const safeKey = path.basename(storageKey);
  try {
    return await fs.readFile(path.join(LOCAL_VIDEOS_DIR, safeKey));
  } catch {
    return null;
  }
}

export async function deleteReturnVideo(storageKey: string): Promise<void> {
  if (!storageKey) return;
  const safeKey = path.basename(storageKey);
  const r2 = getPrivateR2Config();

  if (r2) {
    try {
      const client = getR2Client(r2);
      await client.send(
        new DeleteObjectCommand({
          Bucket: r2.bucket,
          Key: `return-videos/${safeKey}`,
        })
      );
    } catch {
      // ignore missing
    }
    return;
  }

  try {
    await fs.unlink(path.join(LOCAL_VIDEOS_DIR, safeKey));
  } catch {
    // ignore missing
  }
}
