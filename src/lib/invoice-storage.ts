import fs from "fs/promises";
import path from "path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const LOCAL_INVOICES_DIR = path.join(process.cwd(), "storage", "invoices");

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET_NAME?.trim();

  if (accountId && accessKeyId && secretAccessKey && bucket) {
    return { accountId, accessKeyId, secretAccessKey, bucket };
  }
  return null;
}

let cachedR2Client: S3Client | null = null;
function getR2Client(cfg: {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
}): S3Client {
  if (!cachedR2Client) {
    cachedR2Client = new S3Client({
      region: "auto",
      endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }
  return cachedR2Client;
}

export function isR2Enabled(): boolean {
  return getR2Config() !== null;
}

/**
 * Store a private invoice PDF in Cloudflare R2 (when configured) or local disk fallback.
 */
export async function saveInvoicePdf(
  storageKey: string,
  buffer: Buffer
): Promise<"r2" | "local"> {
  const safeKey = path.basename(storageKey);
  const r2 = getR2Config();

  if (r2) {
    const client = getR2Client(r2);
    await client.send(
      new PutObjectCommand({
        Bucket: r2.bucket,
        Key: `invoices/${safeKey}`,
        Body: buffer,
        ContentType: "application/pdf",
      })
    );
    return "r2";
  }

  await fs.mkdir(LOCAL_INVOICES_DIR, { recursive: true });
  await fs.writeFile(path.join(LOCAL_INVOICES_DIR, safeKey), buffer);
  return "local";
}

/**
 * Read a private invoice PDF from Cloudflare R2 or local disk fallback.
 */
export async function readInvoicePdf(storageKey: string): Promise<Buffer | null> {
  const safeKey = path.basename(storageKey);
  const r2 = getR2Config();

  if (r2) {
    try {
      const client = getR2Client(r2);
      const res = await client.send(
        new GetObjectCommand({
          Bucket: r2.bucket,
          Key: `invoices/${safeKey}`,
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
    return await fs.readFile(path.join(LOCAL_INVOICES_DIR, safeKey));
  } catch {
    return null;
  }
}

/**
 * Delete an old invoice PDF when replacing.
 */
export async function deleteInvoicePdf(storageKey: string): Promise<void> {
  const safeKey = path.basename(storageKey);
  const r2 = getR2Config();

  if (r2) {
    try {
      const client = getR2Client(r2);
      await client.send(
        new DeleteObjectCommand({
          Bucket: r2.bucket,
          Key: `invoices/${safeKey}`,
        })
      );
    } catch {
      // ignore cleanup failures
    }
    return;
  }

  await fs.unlink(path.join(LOCAL_INVOICES_DIR, safeKey)).catch(() => {});
}
