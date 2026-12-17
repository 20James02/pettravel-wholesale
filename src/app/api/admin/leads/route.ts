import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import {
  buildOwnedScopeWhere,
  canManageLead,
  getEffectiveOwnerAdminId,
} from "@/lib/admin-scope";
import {
  generateTempPassword,
  getClientMeta,
  hashPassword,
  normalizeContactPhone,
} from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;

    const leads = await prisma.wholesaleLead.findMany({
      where: buildOwnedScopeWhere(auth.user),
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    return NextResponse.json(
      {
        leads: leads.map((l) => ({
          ...l,
          createdAt: l.createdAt.toISOString(),
          updatedAt: l.updatedAt.toISOString(),
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/admin/leads error:", err);
    return NextResponse.json(
      { error: "Không tải được danh sách khách đăng ký sỉ" },
      { status: 500 }
    );
  }
}

const patchLeadSchema = z.object({
  id: z.string().min(1),
  action: z.enum(["MARK_CONTACTED", "ARCHIVE", "CONVERT_TO_CUSTOMER"]),
});

export async function PATCH(request: Request) {
  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;
    const admin = auth.user;

    const body = await request.json().catch(() => null);
    const parsed = patchLeadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Yêu cầu không hợp lệ" },
        { status: 400 }
      );
    }

    const { id, action } = parsed.data;
    const lead = await prisma.wholesaleLead.findUnique({ where: { id } });
    if (!lead) {
      return NextResponse.json(
        { error: "Không tìm thấy yêu cầu đăng ký này" },
        { status: 404 }
      );
    }
    if (!canManageLead(admin, lead)) {
      return NextResponse.json(
        { error: "Yêu cầu đăng ký này thuộc nhánh Admin khác, bạn không có quyền thao tác" },
        { status: 403 }
      );
    }
    const effectiveOwnerAdminId = getEffectiveOwnerAdminId(admin);

    if (action === "MARK_CONTACTED" || action === "ARCHIVE") {
      const nextStatus = action === "MARK_CONTACTED" ? "CONTACTED" : "ARCHIVED";
      const updated = await prisma.wholesaleLead.update({
        where: { id },
        data: { status: nextStatus },
      });
      return NextResponse.json({ ok: true, lead: updated });
    }

    // CONVERT_TO_CUSTOMER: create account + auto-link any prior assignedPhone orders
    const leadChannel: "ZALO" | "WHATSAPP" =
      lead.contactChannel === "WHATSAPP" ? "WHATSAPP" : "ZALO";
    const normPhone = normalizeContactPhone(lead.phone, leadChannel);
    const phoneCandidates = Array.from(
      new Set([normPhone, lead.phone.trim(), normPhone.replace(/^\+/, "")].filter(Boolean))
    );
    const existingUser = await prisma.user.findFirst({
      where: { phone: { in: phoneCandidates } },
      select: { id: true, shopName: true, phone: true, ownerAdminId: true },
    });
    if (existingUser) {
      if (
        existingUser.ownerAdminId &&
        effectiveOwnerAdminId &&
        existingUser.ownerAdminId !== effectiveOwnerAdminId
      ) {
        return NextResponse.json(
          {
            error:
              "Số điện thoại này đã là đại lý đang hoạt động thuộc nhánh Admin khác trong hệ thống.",
          },
          { status: 409 }
        );
      }
      const [linkedExisting, updatedLead] = await prisma.$transaction([
        prisma.order.updateMany({
          where: {
            userId: null,
            assignedPhone: { in: phoneCandidates },
            OR: [{ ownerAdminId: null }, { ownerAdminId: effectiveOwnerAdminId }],
          },
          data: { userId: existingUser.id },
        }),
        prisma.wholesaleLead.update({
          where: { id },
          data: { status: "CONVERTED", convertedUserId: existingUser.id },
        }),
      ]);
      return NextResponse.json({
        ok: true,
        alreadyExists: true,
        linkedOrdersCount: linkedExisting.count,
        lead: updatedLead,
        message: `SĐT ${normPhone} đã có tài khoản (${existingUser.shopName}).${linkedExisting.count > 0 ? ` Đã tự động gắn ${linkedExisting.count} đơn hàng cũ.` : ""}`,
      });
    }

    const tempPassword = generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);

    const { created, linkedOrdersCount, updatedLead } =
      await prisma.$transaction(async (tx) => {
        const claimed = await tx.wholesaleLead.updateMany({
          where: { id, status: { not: "CONVERTED" } },
          data: { status: "CONVERTED" },
        });
        if (claimed.count === 0) {
          throw new Error("LEAD_ALREADY_CONVERTED");
        }

        const user = await tx.user.create({
          data: {
            phone: normPhone,
            zaloPhone: normPhone,
            passwordHash,
            fullName: lead.contactName || lead.shopName,
            shopName: lead.shopName,
            address: lead.address || "Liên hệ Zalo/WhatsApp cập nhật địa chỉ",
            internalNote: [
              lead.interestedCats ? `Quan tâm: ${lead.interestedCats}` : "",
              lead.note,
            ]
              .filter(Boolean)
              .join(" · "),
            role: "CUSTOMER",
            ownerAdminId: lead.ownerAdminId || effectiveOwnerAdminId,
            status: "ACTIVE",
            isActive: true,
            mustChangePassword: true,
          },
          select: {
            id: true,
            phone: true,
            zaloPhone: true,
            fullName: true,
            shopName: true,
            address: true,
            status: true,
            mustChangePassword: true,
            createdAt: true,
          },
        });

        const linked = await tx.order.updateMany({
          where: {
            userId: null,
            assignedPhone: { in: phoneCandidates },
            OR: [
              { ownerAdminId: null },
              { ownerAdminId: lead.ownerAdminId || effectiveOwnerAdminId },
            ],
          },
          data: { userId: user.id },
        });

        const nextLead = await tx.wholesaleLead.update({
          where: { id },
          data: { status: "CONVERTED", convertedUserId: user.id },
        });

        return {
          created: user,
          linkedOrdersCount: linked.count,
          updatedLead: nextLead,
        };
      });

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: created.id,
      action: "ADMIN_CREATED_ACCOUNT",
      ipAddress,
      userAgent,
      metadata: {
        fromLeadId: lead.id,
        phone: lead.phone,
        shopName: created.shopName,
        linkedOrdersCount,
      },
    });

    return NextResponse.json({
      ok: true,
      customer: created,
      tempPassword,
      linkedOrdersCount,
      lead: updatedLead,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "LEAD_ALREADY_CONVERTED") {
      return NextResponse.json(
        { error: "Yêu cầu đăng ký này đã được duyệt mở tài khoản trước đó" },
        { status: 409 }
      );
    }
    console.error("PATCH /api/admin/leads error:", err);
    return NextResponse.json(
      { error: "Không thể xử lý yêu cầu đăng ký" },
      { status: 500 }
    );
  }
}
