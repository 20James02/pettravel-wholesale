"use client";

import { useState } from "react";
import { X, FileText, CheckCircle2, AlertCircle, Send } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";
import { getExtendedStrings } from "@/lib/i18n/extended-strings";

export interface InvoiceProfileData {
  businessType: "HOUSEHOLD" | "COMPANY" | "INDIVIDUAL";
  businessName: string;
  taxCode: string;
  taxAddress: string;
  invoiceEmail: string;
}

interface InvoiceRequestModalProps {
  open: boolean;
  orderId: string;
  orderCode: string;
  initialProfile: InvoiceProfileData;
  isProfileComplete: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function InvoiceRequestModal({
  open,
  orderId,
  orderCode,
  initialProfile,
  isProfileComplete,
  onClose,
  onSuccess,
}: InvoiceRequestModalProps) {
  const { locale } = useI18n();
  const inv = getExtendedStrings(locale).invoice;
  const [businessType, setBusinessType] = useState<
    "HOUSEHOLD" | "COMPANY" | "INDIVIDUAL"
  >(initialProfile.businessType || "HOUSEHOLD");
  const [businessName, setBusinessName] = useState(
    initialProfile.businessName || ""
  );
  const [taxCode, setTaxCode] = useState(initialProfile.taxCode || "");
  const [taxAddress, setTaxAddress] = useState(initialProfile.taxAddress || "");
  const [invoiceEmail, setInvoiceEmail] = useState(
    initialProfile.invoiceEmail || ""
  );
  const [editing, setEditing] = useState(!isProfileComplete);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!businessName.trim() || !taxCode.trim() || !taxAddress.trim() || !invoiceEmail.trim()) {
      setError(inv.errMissingFields);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/invoice-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessType,
          businessName: businessName.trim(),
          taxCode: taxCode.trim(),
          taxAddress: taxAddress.trim(),
          invoiceEmail: invoiceEmail.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.needsInvoiceInfo) {
          setEditing(true);
        }
        setError(data.error || inv.errMissingFields);
        return;
      }

      onSuccess(locale === "vi" && data.message ? data.message : inv.successMsg);
      onClose();
    } catch {
      setError(locale === "vi" ? "Lỗi kết nối máy chủ" : "Server connection error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-modal-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between bg-teal-700 px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h2 id="invoice-modal-title" className="text-base font-bold">
                {inv.title}
              </h2>
              <p className="text-xs text-teal-100">
                {inv.orderPrefix} <span className="font-mono font-bold">{orderCode}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={inv.cancelBtn}
            className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {!isProfileComplete && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>{inv.incompleteNotice}</span>
            </div>
          )}

          {isProfileComplete && !editing ? (
            <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  {inv.readyTitle}
                </span>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="font-semibold text-teal-700 hover:underline"
                >
                  {inv.editBtn}
                </button>
              </div>
              <div className="space-y-1 text-slate-700">
                <div>
                  <span className="text-slate-500">{inv.entityLabel}: </span>
                  <strong>{businessName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">{inv.taxCodeLabel}: </span>
                  <strong className="font-mono">{taxCode}</strong>
                </div>
                <div>
                  <span className="text-slate-500">{inv.addressLabel}: </span>
                  <span>{taxAddress}</span>
                </div>
                <div>
                  <span className="text-slate-500">{inv.emailLabel}: </span>
                  <strong>{invoiceEmail}</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    {inv.typeLabel} *
                  </label>
                  <select
                    value={businessType}
                    onChange={(e) =>
                      setBusinessType(
                        e.target.value as "HOUSEHOLD" | "COMPANY" | "INDIVIDUAL"
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    <option value="HOUSEHOLD">{inv.typeHousehold}</option>
                    <option value="COMPANY">{inv.typeCompany}</option>
                    <option value="INDIVIDUAL">{inv.typeIndividual}</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    {inv.taxCodeLabel} *
                  </label>
                  <input
                    type="text"
                    required
                    value={taxCode}
                    onChange={(e) => setTaxCode(e.target.value)}
                    placeholder={locale === "vi" ? "VD: 0312345678" : "e.g. 0312345678"}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {inv.entityLabel} *
                </label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder={locale === "vi" ? "VD: Hộ Kinh Doanh PetHouse Quận 3" : "e.g. Happy Paws Pet Co., Ltd."}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {inv.addressLabel} *
                </label>
                <input
                  type="text"
                  required
                  value={taxAddress}
                  onChange={(e) => setTaxAddress(e.target.value)}
                  placeholder={locale === "vi" ? "Địa chỉ ghi trên Giấy phép kinh doanh" : "Registered business billing address"}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {inv.emailLabel} *
                </label>
                <input
                  type="email"
                  required
                  value={invoiceEmail}
                  onChange={(e) => setInvoiceEmail(e.target.value)}
                  placeholder={locale === "vi" ? "ketoan@cuahang.vn" : "billing@yourshop.com"}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              {inv.cancelBtn}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? inv.submittingBtn : inv.submitBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
