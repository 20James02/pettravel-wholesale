import Link from "next/link";
import { PackageSearch, ArrowLeft } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="mx-auto my-12 max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
        <PackageSearch className="h-6 w-6" />
      </div>
      <h1 className="text-lg font-bold text-slate-900">
        Không tìm thấy trang / Page Not Found (404)
      </h1>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
        Liên kết bạn truy cập không tồn tại hoặc mẫu sản phẩm đã được cập nhật mã mới tại tổng kho LyePet WholeSale.
      </p>
      <Link
        href="/"
        className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Về Bảng giá sỉ / Back to Wholesale Catalog
      </Link>
    </div>
  );
}
