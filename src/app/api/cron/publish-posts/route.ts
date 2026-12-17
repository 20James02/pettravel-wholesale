import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { promoteDueScheduledPosts } from "@/lib/blog";

export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function isAuthorizedCronOrAdmin(req: NextRequest): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization") || "";
  if (cronSecret && safeEqual(authHeader, `Bearer ${cronSecret}`)) {
    return true;
  }
  const user = await getSessionUser();
  if (
    user &&
    user.status === "ACTIVE" &&
    !user.mustChangePassword &&
    hasPermission(user.role, "marketing:manage")
  ) {
    return true;
  }
  return false;
}

export async function GET(req: NextRequest) {
  if (!(await isAuthorizedCronOrAdmin(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await promoteDueScheduledPosts(new Date());
  if (result.promotedCount > 0) {
    revalidatePath("/kien-thuc");
    for (const slug of result.promotedSlugs) {
      revalidatePath(`/kien-thuc/${slug}`);
    }
    revalidatePath("/sitemap.xml");
  }

  return NextResponse.json({
    ok: true,
    ...result,
    checkedAt: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  return GET(req);
}
