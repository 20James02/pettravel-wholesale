"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { OrderReconciliationBill } from "@/components/OrderReconciliationBill";
import { useI18n } from "@/components/I18nProvider";
import { getExtendedStrings } from "@/lib/i18n/extended-strings";
import type { BillOrderData } from "@/lib/export-bill-png";

export default function OrderBillPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { locale, ui } = useI18n();
  const ext = getExtendedStrings(locale);
  const [order, setOrder] = useState<BillOrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setLoading(true);
    fetch(`/api/orders/${id}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.order) {
          throw new Error(data.error || "Order not found");
        }
        setOrder(data.order);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Error");
      })
      .finally(() => setLoading(false));
  }, [id, locale]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        {ui.searchingStatus}
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <p className="text-sm font-bold text-rose-700">
          {error || "404"}
        </p>
        <Link
          href={`/orders/${id}`}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {ext.bill.backToOrder}
        </Link>
      </div>
    );
  }

  return <OrderReconciliationBill order={order} backHref={`/orders/${order.id}`} />;
}
