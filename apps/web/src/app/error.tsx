'use client';

export default function Error() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#f6f4ee] p-6 text-center text-[#18221b]">
      <div className="max-w-md rounded-2xl border border-[#e2dfd5] bg-[#fffdf8] p-7">
        <h1 className="mb-2 text-xl font-semibold">Chưa mở được trang BrewLite</h1>
        <p className="mb-5 text-sm leading-relaxed text-[#5c655c]">
          Tải lại trang để thử kết nối lại với thực đơn và đơn hàng của bạn.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#1e4635] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#153326]"
        >
          Tải lại trang
        </button>
      </div>
    </div>
  );
}
