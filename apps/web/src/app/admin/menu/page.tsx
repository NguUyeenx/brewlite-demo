'use client';

import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ApiError,
  apiRequest,
  errorMessage,
  formatPrice,
  UPLOADED_PRODUCT_IMAGE_PATH_RE,
  uploadProductImage,
} from '@/lib/api';
import { saveToken } from '@/lib/session';
import {
  EmptyPanel, inputClass, LoadingPanel, Message, OperationsDialog,
  OperationsPage, Pagination, panelClass, primaryButton, secondaryButton, usePageData,
} from '@/components/operations/operations-shell';
import { getCategory, ProductPhoto, type Product } from '@/components/storefront/storefront-view';

type StockFilter = '' | 'in_stock' | 'low_stock' | 'out_of_stock';

interface CatalogCounts {
  total: number;
  inStock: number;
  lowStock: number;
  outOfStock: number;
}

const filterLabels: Array<{ value: StockFilter; label: string; countKey: keyof CatalogCounts; badgeClass: string }> = [
  { value: '', label: 'Tất cả món', countKey: 'total', badgeClass: 'bg-[#efece3] text-[#535a53]' },
  { value: 'in_stock', label: 'Còn hàng', countKey: 'inStock', badgeClass: 'bg-[#e3efe2] text-[#1e4635]' },
  { value: 'low_stock', label: 'Sắp hết (≤ 5)', countKey: 'lowStock', badgeClass: 'bg-[#f5ead4] text-[#6d4619]' },
  { value: 'out_of_stock', label: 'Hết hàng', countKey: 'outOfStock', badgeClass: 'bg-[#faeae4] text-[#872c28]' },
];

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const COMPRESS_THRESHOLD_BYTES = 350 * 1024;
const MAX_IMAGE_DIMENSION = 960;
const ALLOWED_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function prepareProductImageFile(file: File): Promise<File> {
  if (file.type && !ALLOWED_UPLOAD_TYPES.has(file.type)) {
    throw new Error('Chỉ hỗ trợ ảnh định dạng JPEG, PNG hoặc WebP.');
  }
  if (file.size <= COMPRESS_THRESHOLD_BYTES || typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    try {
      const longestSide = Math.max(bitmap.width, bitmap.height);
      const scale = longestSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / longestSide : 1;
      const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
      const targetHeight = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

      const outputType = file.type === 'image/png' ? 'image/webp' : (file.type || 'image/jpeg');
      const compressed = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((blob) => resolve(blob), outputType, 0.84),
      );
      if (!compressed || compressed.size === 0 || compressed.size >= file.size) {
        return file;
      }
      const ext = outputType === 'image/webp' ? 'webp' : 'jpg';
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'product-image';
      return new File([compressed], `${baseName}.${ext}`, { type: outputType });
    } finally {
      bitmap.close();
    }
  } catch {
    return file;
  }
}

function ProductForm({ product, token, onClose, onSave }: {
  product: Product | null;
  token: string;
  onClose: () => void;
  onSave: (message: string) => void;
}) {
  const [name, setName] = useState(product?.name ?? '');
  const [basePrice, setBasePrice] = useState(product ? String(product.basePrice) : '35000');
  const [stock, setStock] = useState(product ? String(product.stock) : '30');
  const [imageUrl, setImageUrl] = useState(product?.imageUrl ?? '');
  const [uploadNotice, setUploadNotice] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const trimmedImageValue = imageUrl.trim();
  const isUploadedImage = UPLOADED_PRODUCT_IMAGE_PATH_RE.test(trimmedImageValue);
  const previewImageUrl = (() => {
    if (!trimmedImageValue) return null;
    if (isUploadedImage) return trimmedImageValue;
    try {
      const parsed = new URL(trimmedImageValue);
      return parsed.protocol === 'https:' ? trimmedImageValue : null;
    } catch {
      return null;
    }
  })();

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected || uploading || saving) return;

    setError('');
    setUploadNotice('');
    setUploading(true);
    try {
      const prepared = await prepareProductImageFile(selected);
      if (prepared.size > MAX_IMAGE_BYTES) {
        setError('Ảnh vượt quá giới hạn 2 MB. Hãy chọn ảnh nhỏ hơn.');
        return;
      }
      const uploaded = await uploadProductImage(prepared, token);
      setImageUrl(uploaded.imageUrl);
      const kb = Math.max(1, Math.round(uploaded.sizeBytes / 1024));
      setUploadNotice(`Đã tải ảnh lên (${kb} KB).`);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        saveToken(null);
        return;
      }
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || uploading) return;
    setError('');
    const trimmedName = name.trim();
    const parsedPrice = Number(basePrice);
    const parsedStock = Number(stock);
    const trimmedImage = imageUrl.trim();

    if (!trimmedName || trimmedName.length > 120) {
      setError('Nhập tên món hợp lệ (1–120 ký tự).');
      return;
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice < 0 || parsedPrice > 10_000_000) {
      setError('Giá bán phải là số nguyên VND từ 0 đến 10.000.000.');
      return;
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0 || parsedStock > 100_000) {
      setError('Số lượng tồn kho phải là số nguyên từ 0 đến 100.000.');
      return;
    }
    if (trimmedImage && !UPLOADED_PRODUCT_IMAGE_PATH_RE.test(trimmedImage)) {
      try {
        const parsedUrl = new URL(trimmedImage);
        if (parsedUrl.protocol !== 'https:') {
          setError('Link ảnh sản phẩm phải dùng giao thức https://.');
          return;
        }
      } catch {
        setError('Link ảnh sản phẩm chưa đúng định dạng URL.');
        return;
      }
    }

    setSaving(true);
    try {
      await apiRequest(product ? `/admin/products/${product.id}` : '/admin/products', {
        method: product ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: trimmedName,
          basePrice: parsedPrice,
          stock: parsedStock,
          imageUrl: trimmedImage || null,
        }),
      }, token);
      onSave((product ? 'Đã cập nhật món ' : 'Đã thêm món ') + trimmedName);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        saveToken(null);
        return;
      }
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <OperationsDialog title={product ? 'Cập nhật món' : 'Thêm món mới'} busy={saving || uploading} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <fieldset disabled={saving} className="space-y-4 px-4 py-4 sm:px-6">
          <div className="space-y-1">
            <label className="block text-sm font-semibold" htmlFor="catalog-name">Tên món</label>
            <input id="catalog-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder="Ví dụ: Bạc xỉu đá" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block text-sm font-semibold" htmlFor="catalog-price">Giá cơ bản (VND)</label>
              <input id="catalog-price" className={inputClass + ' tabular-nums'} type="number" min={0} max={10000000} step={1000} value={basePrice} onChange={(e) => setBasePrice(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <label className="block text-sm font-semibold" htmlFor="catalog-stock">Tồn kho</label>
              <input id="catalog-stock" className={inputClass + ' tabular-nums'} type="number" min={0} max={100000} step={1} value={stock} onChange={(e) => setStock(e.target.value)} required />
            </div>
          </div>
          <div className="space-y-3 rounded-xl border border-[#18221b]/12 bg-[#f8f5ec] p-3">
            <div className="flex items-start gap-3">
              <div className="relative size-20 shrink-0 overflow-hidden rounded-xl border border-[#18221b]/12 bg-[#eae4d6]">
                <ProductPhoto
                  product={{
                    id: product?.id ?? 'preview',
                    name: name.trim() || 'Xem trước món',
                    basePrice: 0,
                    stock: 1,
                    imageUrl: previewImageUrl,
                  }}
                  sizes="80px"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-sm font-semibold text-[#18221b]">Hình ảnh sản phẩm</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    id="catalog-image-file"
                    aria-label="Tải ảnh sản phẩm từ máy"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={uploading || saving}
                    onChange={(e) => void handleFileSelect(e)}
                  />
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={uploading || saving}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploading ? 'Đang tải ảnh…' : 'Chọn ảnh từ máy'}
                  </button>
                  {trimmedImageValue && (
                    <button
                      type="button"
                      className={secondaryButton}
                      disabled={uploading || saving}
                      onClick={() => {
                        setImageUrl('');
                        setUploadNotice('');
                        setError('');
                      }}
                    >
                      Xóa ảnh
                    </button>
                  )}
                </div>
                <p className="text-xs text-[#5c655c]">
                  Hỗ trợ JPG, PNG, WebP (tối đa 2 MB; ảnh lớn tự nén về 960px).
                </p>
                {(uploadNotice || isUploadedImage) && (
                  <p className="text-xs font-semibold text-[#1e4635]" role="status">
                    {uploadNotice || 'Đang dùng ảnh đã tải lên từ máy chủ.'}
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-1 border-t border-[#18221b]/10 pt-2.5">
              <label className="block text-xs font-semibold text-[#535a53]" htmlFor="catalog-image">
                Hoặc dán link ảnh HTTPS (tùy chọn)
              </label>
              <input
                id="catalog-image"
                className={inputClass}
                type="text"
                inputMode="url"
                value={isUploadedImage ? '' : imageUrl}
                onChange={(e) => {
                  setUploadNotice('');
                  setImageUrl(e.target.value);
                }}
                maxLength={2048}
                placeholder={isUploadedImage ? 'Dán link https:// mới để thay ảnh đã tải lên…' : 'https://images.unsplash.com/...'}
              />
            </div>
          </div>
        </fieldset>
        <div className="sticky bottom-0 border-t border-[#18221b]/10 bg-[#fffdf8] px-4 py-3 sm:px-6">
          {error && <div className="mb-2"><Message tone="error">{error}</Message></div>}
          <div className="flex flex-wrap justify-end gap-2">
            <button className={secondaryButton} type="button" disabled={saving || uploading} onClick={onClose}>Hủy</button>
            <button className={primaryButton} disabled={saving || uploading}>
              {uploading ? 'Đang tải ảnh…' : saving ? 'Đang lưu…' : product ? 'Lưu món' : 'Thêm món'}
            </button>
          </div>
        </div>
      </form>
    </OperationsDialog>
  );
}

function CatalogManager({ token }: { token: string }) {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<StockFilter>('');
  const [queryText, setQueryText] = useState('');
  const [search, setSearch] = useState('');
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<Product | null>();
  const [busyProductId, setBusyProductId] = useState<string>();
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const params = new URLSearchParams({ page: String(page), pageSize: '12' });
  if (filter) params.set('stockStatus', filter);
  if (search) params.set('search', search);
  const { data, previous, loading, error } = usePageData<Product, { counts?: CatalogCounts }>('/admin/products?' + params.toString(), token, revision);
  const counts = data?.counts ?? previous?.counts;

  async function quickRestock(product: Product) {
    if (busyProductId) return;
    setBusyProductId(product.id);
    setActionError('');
    setNotice('');
    try {
      await apiRequest(`/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stock: product.stock + 10 }),
      }, token);
      setNotice(`Đã nhập thêm 10 ly cho ${product.name} (tồn mới: ${product.stock + 10}).`);
      setRevision((value) => value + 1);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) saveToken(null);
      else setActionError(errorMessage(err));
    } finally {
      setBusyProductId(undefined);
    }
  }

  return (
    <>
      <div role="group" aria-label="Lọc món theo tồn kho" className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {filterLabels.map((item) => (
          <button
            key={item.value || 'all'}
            type="button"
            aria-pressed={filter === item.value}
            onClick={() => { setFilter(item.value); setPage(1); }}
            className={
              'flex min-h-11 items-center justify-between gap-2 rounded-xl border bg-[#fffdf8] px-3 py-2 text-left transition-colors hover:border-[#18221b]/25 sm:block sm:rounded-2xl sm:p-4 ' +
              (filter === item.value ? 'border-[#1e4635] ring-1 ring-[#1e4635]' : 'border-[#18221b]/11')
            }
          >
            <span className={'inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ' + item.badgeClass}>{item.label}</span>
            <span className="text-lg font-bold tabular-nums sm:mt-2 sm:block sm:text-2xl">{counts?.[item.countKey] ?? '—'}</span>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(queryText.trim()); setPage(1); }}>
          <input className={inputClass + ' w-full sm:w-64'} type="search" placeholder="Tìm tên đồ uống…" value={queryText} onChange={(e) => setQueryText(e.target.value)} maxLength={120} />
          <button className={secondaryButton}>Tìm món</button>
          {(search || queryText) && (
            <button type="button" className={secondaryButton} onClick={() => { setQueryText(''); setSearch(''); setPage(1); }}>Xóa lọc</button>
          )}
        </form>
        <button type="button" className={primaryButton} onClick={() => { setNotice(''); setActionError(''); setEditing(null); }}>
          <span aria-hidden="true">+</span>Thêm món mới
        </button>
      </div>

      {(notice || actionError || error) && (
        <div className="mb-4">
          <Message tone={actionError || error ? 'error' : 'success'}>
            {actionError || error || notice}
          </Message>
        </div>
      )}

      {loading && !data && <LoadingPanel label="Đang tải danh mục món…" />}
      {data && (
        <section aria-label="Danh mục thực đơn" className={panelClass + ' overflow-hidden'} aria-busy={loading}>
          {data.items.length === 0 ? (
            <EmptyPanel title="Không có món phù hợp" detail="Thử từ khóa khác hoặc thêm món mới vào thực đơn." />
          ) : (
            <ul className="divide-y divide-[#18221b]/8">
              {data.items.map((product) => {
                const stockTone = product.stock <= 0
                  ? 'bg-[#faeae4] text-[#872c28]'
                  : product.stock <= 5
                    ? 'bg-[#f5ead4] text-[#6d4619]'
                    : 'bg-[#e3efe2] text-[#1e4635]';
                return (
                  <li key={product.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative size-12 shrink-0 overflow-hidden rounded-xl border border-[#18221b]/10 bg-[#eae4d6]">
                        <ProductPhoto product={product} sizes="48px" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{product.name}</p>
                        <p className="text-xs text-[#5c655c] tabular-nums">
                          {getCategory(product.name)} · <strong className="font-semibold text-[#18221b]">{formatPrice(product.basePrice)}</strong>
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={'rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ' + stockTone}>
                        {product.stock <= 0 ? 'Hết hàng (0)' : `Còn ${product.stock}`}
                      </span>
                      <button
                        type="button"
                        className={secondaryButton}
                        disabled={Boolean(busyProductId)}
                        onClick={() => void quickRestock(product)}
                      >
                        {busyProductId === product.id ? 'Đang nhập…' : '+10 kho'}
                      </button>
                      <button
                        type="button"
                        className={secondaryButton}
                        disabled={Boolean(busyProductId)}
                        onClick={() => { setNotice(''); setActionError(''); setEditing(product); }}
                        aria-label={'Sửa món ' + product.name}
                      >
                        Sửa
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {(data.total > data.pageSize || data.page > 1) && (
            <div className="border-t border-[#18221b]/10"><Pagination {...data} onPage={setPage} /></div>
          )}
        </section>
      )}

      {editing !== undefined && (
        <ProductForm
          key={editing?.id ?? 'new'}
          product={editing}
          token={token}
          onClose={() => setEditing(undefined)}
          onSave={(message) => {
            setEditing(undefined);
            setNotice(message);
            setRevision((value) => value + 1);
          }}
        />
      )}
    </>
  );
}

export default function AdminMenuPage() {
  return (
    <OperationsPage
      title="Thực đơn & tồn kho"
      intro="Quản lý danh mục đồ uống, cập nhật giá bán và bổ sung tồn kho theo thời gian thực."
      roles={['ADMIN']}
    >
      {(token) => <CatalogManager key={token} token={token} />}
    </OperationsPage>
  );
}
