import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { canAccessDropshipPartner } from "@/lib/dropship";
import {
  buildDropshipGuideMarkdown,
  buildDropshipOnboardingMarkdown,
  buildDropshipOpenApiSpec,
  buildDropshipPostmanCollection,
} from "@/lib/dropship-docs";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminPermission("customers:manage");
  if (auth.response) return auth.response;

  const url = new URL(request.url);
  const format = (url.searchParams.get("format") || "guide").toLowerCase();
  const partnerId = (url.searchParams.get("partnerId") || "").trim();
  const originBase = `${url.protocol}//${url.host}`;

  if (format === "postman") {
    const json = JSON.stringify(buildDropshipPostmanCollection(originBase), null, 2);
    return new NextResponse(json, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="LyePet-Dropship-API-v1.postman_collection.json"',
        "Cache-Control": "no-store",
      },
    });
  }

  if (format === "openapi") {
    const json = JSON.stringify(buildDropshipOpenApiSpec(originBase), null, 2);
    return new NextResponse(json, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="LyePet-Dropship-OpenAPI-v1.json"',
        "Cache-Control": "no-store",
      },
    });
  }

  if (format === "onboarding") {
    let partnerData:
      | {
          code: string;
          name: string;
          zaloPhone: string;
          rateLimitPerMin: number;
          creditLimit: number;
          safetyStockBuffer: number;
          webhookSecret: string;
        }
      | undefined;

    if (partnerId) {
      const p = await prisma.dropshipPartner.findUnique({ where: { id: partnerId } });
      if (p && canAccessDropshipPartner(auth.user, p)) {
        partnerData = p;
      }
    }

    const md = buildDropshipOnboardingMarkdown(originBase, partnerData);
    const suffix = partnerData ? `-${partnerData.code}` : "";
    return new NextResponse(md, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="LyePet-Dropship-Onboarding${suffix}.md"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const md = buildDropshipGuideMarkdown(originBase);
  return new NextResponse(md, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="LyePet-Dropship-API-Guide-v1.md"',
      "Cache-Control": "no-store",
    },
  });
}
