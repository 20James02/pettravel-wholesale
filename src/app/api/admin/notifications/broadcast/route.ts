import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

const broadcastSchema = z.object({
  title: z.string().trim().min(2).max(150),
  message: z.string().trim().min(5).max(1000),
  type: z.enum(["SYSTEM", "VOUCHER", "ORDER"]).optional().default("SYSTEM"),
  linkUrl: z.string().trim().max(200).optional().default("/"),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || !hasPermission(user.role, "marketing:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = broadcastSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Vui lòng nhập tiêu đề và nội dung thông báo" },
      { status: 400 }
    );
  }

  const dealers = await prisma.user.findMany({
    where: { role: "CUSTOMER", isActive: true, status: "ACTIVE" },
    select: { id: true },
  });

  if (dealers.length === 0) {
    return NextResponse.json({ ok: true, sentCount: 0 });
  }

  await prisma.notification.createMany({
    data: dealers.map((d) => ({
      userId: d.id,
      title: parsed.data.title,
      message: parsed.data.message,
      type: parsed.data.type,
      linkUrl: parsed.data.linkUrl,
    })),
  });

  return NextResponse.json({
    ok: true,
    sentCount: dealers.length,
    message: `Đã gửi thông báo tới ${dealers.length} đại lý đang hoạt động.`,
  });
}
