"use client";

export default function RootGlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="vi">
      <body className="flex min-h-screen items-center justify-center bg-slate-50 p-6 font-sans text-slate-900">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            LyePet WholeSale — Kết nối gián đoạn tạm thời
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Vui lòng bấm tải lại trang sau vài giây / Please reload the page in a few seconds.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
          >
            Tải lại / Reload
          </button>
        </div>
      </body>
    </html>
  );
}
