export default function Loading() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#f6f4ee] px-4 text-[#18221b]">
      <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#d9d5c9] border-t-[#1e4635]" />
      <p className="text-sm font-medium text-[#5c655c]">Đang tải BrewLite…</p>
    </div>
  );
}
