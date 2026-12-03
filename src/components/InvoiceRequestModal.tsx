"use client";

import { useState } from "react";
import { X, FileText, CheckCircle2, AlertCircle, Send } from "lucide-react";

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
      setError("Vui lòng nhập đầy đủ Tên Hộ kinh doanh/Công ty, Mã số thuế, Địa chỉ và Email nhận hóa đơn.");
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
        setError(data.error || "Không thể gửi yêu cầu xuất hóa đơn");
        return;
      }

      onSuccess(
        data.message ||
          "Đã gửi yêu cầu xuất Hóa đơn điện tử! Admin sẽ xử lý và tải bản PDF lên đơn hàng."
      );
      onClose();
    } catch {
      setError("Lỗi kết nối máy chủ");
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
                Yêu cầu xuất Hóa đơn điện tử
              </h2>
              <p className="text-xs text-teal-100">
                Đơn hàng <span className="font-mono font-bold">{orderCode}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {!isProfileComplete && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Hồ sơ của bạn chưa đủ thông tin xuất Hóa đơn điện tử. Vui lòng
                bổ sung bên dưới — hệ thống sẽ <strong>tự lưu lại</strong> cho
                các đơn hàng sau.
              </span>
            </div>
          )}

          {isProfileComplete && !editing ? (
            <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Thông tin xuất hóa đơn đã sẵn sàng
                </span>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="font-semibold text-teal-700 hover:underline"
                >
                  Chỉnh sửa
                </button>
              </div>
              <div className="space-y-1 text-slate-700">
                <div>
                  <span className="text-slate-500">Đơn vị: </span>
                  <strong>{businessName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Mã số thuế: </span>
                  <strong className="font-mono">{taxCode}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Địa chỉ: </span>
                  <span>{taxAddress}</span>
                </div>
                <div>
                  <span className="text-slate-500">Email nhận HĐ: </span>
                  <strong>{invoiceEmail}</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Loại hình *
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
                    <option value="HOUSEHOLD">Hộ kinh doanh</option>
                    <option value="COMPANY">Công ty / Doanh nghiệp</option>
                    <option value="INDIVIDUAL">Cá nhân kinh doanh</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Mã số thuế *
                  </label>
                  <input
                    type="text"
                    required
                    value={taxCode}
                    onChange={(e) => setTaxCode(e.target.value)}
                    placeholder="VD: 0312345678"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tên Hộ kinh doanh / Tên Công ty *
                </label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="VD: Hộ Kinh Doanh PetHouse Quận 3"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Địa chỉ xuất hóa đơn *
                </label>
                <input
                  type="text"
                  required
                  value={taxAddress}
                  onChange={(e) => setTaxAddress(e.target.value)}
                  placeholder="Địa chỉ ghi trên Giấy phép kinh doanh"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Email nhận Hóa đơn điện tử *
                </label>
                <input
                  type="email"
                  required
                  value={invoiceEmail}
                  onChange={(e) => setInvoiceEmail(e.target.value)}
                  placeholder="ketoan@cuahang.vn"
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
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? "Đang gửi yêu cầu..." : "Xác nhận yêu cầu xuất HĐĐT"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
