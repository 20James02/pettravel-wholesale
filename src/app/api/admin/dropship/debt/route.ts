import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { getClientMeta } from "@/lib/security";
import { canAccessDropshipPartner } from "@/lib/dropship";

export const dynamic = "force-dynamic";

const debtActionSchema = z.object({
  partnerId: z.string().min(1),
  type: z.enum(["PAYMENT_RECEIVED", "MANUAL_ADJUSTMENT"]),
  amount: z.number().int().refine((v) => v !== 0, "Số tiền phải khác 0"),
  paymentMethod: z.string().trim().max(40).optional().default("ZALO_BANK_TRANSFER"),
  referenceCode: z.string().trim().max(80).optional().default(""),
  note: z.string().trim().min(2, "Vui lòng nhập ghi chú đối soát").max(300),
});

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("orders:confirm_payment");
    if (auth.response) return auth.response;

    const body = await request.json().catch(() => null);
    const parsed = debtActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu công nợ không hợp lệ" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (Math.abs(d.amount) > 2_000_000_000) {
      return NextResponse.json(
        { error: "Số tiền vượt giới hạn cho phép" },
        { status: 400 }
      );
    }

    const partner = await prisma.dropshipPartner.findUnique({
      where: { id: d.partnerId },
    });
    if (!partner) {
      return NextResponse.json({ error: "Không tìm thấy đối tác" }, { status: 404 });
    }
    if (!canAccessDropshipPartner(auth.user, partner)) {
      return NextResponse.json(
        { error: "Bạn không có quyền đối soát công nợ đối tác thuộc nhánh Admin khác" },
        { status: 403 }
      );
    }

    // For PAYMENT_RECEIVED, amount entered by Admin is positive (e.g. 5000000),
    // which REDUCES debtBalance (-5000000) and INCREASES totalPaidAmount (+5000000).
    const deltaDebt =
      d.type === "PAYMENT_RECEIVED" ? -Math.abs(d.amount) : d.amount;
    const paidIncrement =
      d.type === "PAYMENT_RECEIVED" ? Math.abs(d.amount) : 0;

    const result = await prisma.$transaction(async (tx) => {
      const updatedPartner = await tx.dropshipPartner.update({
        where: { id: partner.id },
        data: {
          debtBalance: { increment: deltaDebt },
          ...(paidIncrement > 0
            ? { totalPaidAmount: { increment: paidIncrement } }
            : {}),
        },
        select: {
          id: true,
          debtBalance: true,
          totalPaidAmount: true,
        },
      });

      const entry = await tx.dropshipDebtLedger.create({
        data: {
          partnerId: partner.id,
          type: d.type,
          amount: deltaDebt,
          balanceAfter: updatedPartner.debtBalance,
          paymentMethod: d.paymentMethod,
          referenceCode: d.referenceCode,
          note: d.note,
          actorUserId: auth.user.id,
        },
      });

      return { updatedPartner, entry };
    });

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action:
        d.type === "PAYMENT_RECEIVED"
          ? "ADMIN_DROPSHIP_PAYMENT_RECEIVED"
          : "ADMIN_DROPSHIP_DEBT_ADJUSTED",
      ipAddress,
      userAgent,
      metadata: {
        partnerId: partner.id,
        partnerCode: partner.code,
        deltaDebt,
        balanceAfter: result.updatedPartner.debtBalance,
        referenceCode: d.referenceCode,
        note: d.note,
      },
    });

    return NextResponse.json({
      ok: true,
      debtBalance: result.updatedPartner.debtBalance,
      totalPaidAmount: result.updatedPartner.totalPaidAmount,
      entry: result.entry,
    });
  } catch (err) {
    console.error("POST /api/admin/dropship/debt error:", err);
    return NextResponse.json(
      { error: "Không thể ghi nhận thanh toán công nợ" },
      { status: 500 }
    );
  }
}
