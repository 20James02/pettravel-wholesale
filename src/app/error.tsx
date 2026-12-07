"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";

export default function GlobalRouteError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto my-12 max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h1 className="text-lg font-bold text-slate-900">
        Đã xảy ra sự cố tạm thời / Temporary Error
      </h1>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
        Hệ thống đang tải lại dữ liệu kho. Vui lòng bấm Thử lại hoặc quay về Bảng giá sỉ.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Thử lại / Retry
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
        >
          <Home className="h-3.5 w-3.5" />
          Bảng giá sỉ / Catalog
        </Link>
      </div>
    </div>
  );
}
