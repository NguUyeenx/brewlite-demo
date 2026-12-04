'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { formatPrice, resolveMediaUrl } from '@/lib/api';
import type { Account } from '@/lib/session';

export interface Product {
  id: string;
  name: string;
  basePrice: number;
  stock: number;
  imageUrl: string | null;
}

export interface PricingOptions {
  currency: 'VND';
  sizes: Array<{ code: string; name: string; priceAdjustment: number }>;
  toppings: Array<{ id: string; name: string; priceAdjustment: number }>;
}

function searchable(value: string) {
  return value.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd');
}

const categories = ['Tất cả', 'Cà phê', 'Trà & Matcha', 'Cacao & món khác'] as const;
type Category = (typeof categories)[number];
type SortMode = 'default' | 'price-asc' | 'price-desc';

const CONFIGURED_IMAGE_HOSTS = new Set([
  'cms.vietnamcoracle.com',
  'images.unsplash.com',
  'photo.znews.vn',
  'artfultea.com',
]);

function shouldBypassOptimizer(url: string): boolean {
  if (url.startsWith('/api/') || url.startsWith('/products/images/')) return true;
  if (url.startsWith('/')) return false;
  try {
    return !CONFIGURED_IMAGE_HOSTS.has(new URL(url).hostname);
  } catch {
    return true;
  }
}

export function getCategory(name: string): Exclude<Category, 'Tất cả'> {
  const label = searchable(name);
  if (/\b(tra|matcha)\b/.test(label)) return 'Trà & Matcha';
  if (/\b(ca phe|espresso|latte|americano|cappuccino|coffee|cold brew)\b/.test(label)) return 'Cà phê';
  return 'Cacao & món khác';
}

export function ShopHeader({ view, account, signedIn, cartCount, busy, openMenu, openCart, openOrders, openAuth, openAccount, signOut, cartAdded, dismissCartAdded }: {
  view: string;
  account?: Account;
  signedIn: boolean;
  cartCount: number;
  busy: boolean;
  openMenu: () => void;
  openCart: () => void;
  openOrders: () => void;
  openAuth: () => void;
  openAccount: () => void;
  signOut: () => void;
  cartAdded: { quantity: number; name: string } | null;
  dismissCartAdded: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  function navigate(action: () => void) {
    setMenuOpen(false);
    action();
  }

  return (
    <header className="shop-header" onKeyDown={(event) => {
      if (event.key !== 'Escape' || !menuOpen) return;
      setMenuOpen(false);
      toggle.current?.focus();
    }}>
      <div className="shop-shell shop-header-inner">
        <button type="button" className="shop-brand" onClick={() => navigate(openMenu)} aria-label="Về menu BrewLite">
          <Image src="/icon-192.svg" width={36} height={36} alt="" />
          <span>BrewLite<span>.</span></span>
        </button>
        <nav aria-label="Điều hướng chính" className="shop-nav" onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
        }}>
          <button ref={toggle} type="button" className="shop-button shop-button-light shop-menu-toggle"
            aria-expanded={menuOpen} aria-controls="shop-nav-links" onClick={() => {
              dismissCartAdded();
              setMenuOpen(!menuOpen);
            }}>Menu</button>
          <div id="shop-nav-links" className="shop-nav-links" data-open={menuOpen}>
            <button type="button" className="shop-nav-link" aria-current={view === 'menu' ? 'page' : undefined} onClick={() => navigate(openMenu)}>Thực đơn</button>
            <button type="button" className="shop-nav-link" aria-current={view === 'history' ? 'page' : undefined} onClick={() => navigate(openOrders)} disabled={busy}>Đơn hàng</button>
            {account && <button type="button" className="shop-nav-link" onClick={() => navigate(openAccount)} disabled={busy}>Hồ sơ</button>}
            {account?.role === 'ADMIN' && <Link className="shop-nav-link" href="/admin" onClick={() => setMenuOpen(false)}>Quản trị</Link>}
            {(account?.role === 'STAFF' || account?.role === 'ADMIN') && <Link className="shop-nav-link" href="/staff" onClick={() => setMenuOpen(false)}>Tại quầy</Link>}
            <button type="button" className="shop-nav-link" onClick={() => navigate(signedIn ? signOut : openAuth)} disabled={busy}>{signedIn ? 'Đăng xuất' : 'Đăng nhập'}</button>
          </div>
          {account && (
            <button
              type="button"
              className="shop-account-pill"
              onClick={() => navigate(openAccount)}
              disabled={busy}
              title={`Cài đặt tài khoản (${account.email})`}
            >
              {account.fullName}
            </button>
          )}
          <button className="shop-button shop-header-cart" type="button" aria-label={`Giỏ hàng (${cartCount})`}
            aria-current={view === 'cart' || view === 'checkout' ? 'page' : undefined} onClick={() => navigate(openCart)}>
            Giỏ hàng <span aria-hidden="true">{cartCount}</span>
          </button>
        </nav>
        {cartAdded && (
          <div className="shop-cart-added">
            <p role="status">Đã thêm {cartAdded.quantity} × {cartAdded.name} vào giỏ</p>
            <div>
              <button type="button" className="shop-text-button" onClick={openCart}>Xem giỏ</button>
              <button type="button" className="shop-button shop-button-light shop-icon-button"
                aria-label="Đóng thông báo giỏ hàng" onClick={dismissCartAdded}>×</button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

export function ProductPhoto({ product, sizes, priority = false }: { product: Product; sizes: string; priority?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const photo = resolveMediaUrl(product.imageUrl);
  return photo && photo !== failedUrl ? (
    <Image
      src={photo}
      alt={product.name}
      fill
      sizes={sizes}
      unoptimized={shouldBypassOptimizer(photo)}
      className="object-cover"
      loading={priority ? 'eager' : 'lazy'}
      onError={() => setFailedUrl(photo)}
    />
  ) : (
    <div className="grid size-full place-items-center bg-[#eae4d6]" aria-hidden="true">
      <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#6c5842" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 9h11v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V9Z" />
        <path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16" />
        <path d="M4 21h13" />
        <path d="M8.5 6c-.8-1 .8-2 0-3M12 6c-.8-1 .8-2 0-3" />
      </svg>
    </div>
  );
}

export function ShopMenu({ products, loading, error, pricingReady, remainingStock, openProduct, retry, loadingProduct, productIssue, onResume }: {
  products: Product[];
  loading: boolean;
  error: string | null;
  pricingReady: boolean;
  remainingStock: (product: Product) => number;
  openProduct: (product: Product) => void;
  retry: () => void;
  loadingProduct: string | null;
  productIssue: { id: string; message: string; resume?: boolean } | null;
  onResume: () => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('Tất cả');
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const queryTerm = searchable(query);
  const filtered = products.filter((product) =>
    (category === 'Tất cả' || getCategory(product.name) === category) &&
    searchable(product.name).includes(queryTerm),
  );
  const visible = sortMode === 'default'
    ? filtered
    : [...filtered].sort((a, b) => sortMode === 'price-asc' ? a.basePrice - b.basePrice : b.basePrice - a.basePrice);

  return (
    <>
      <section className="shop-hero" aria-labelledby="hero-title">
        <div className="shop-hero-copy">
          <div className="shop-hero-meta">Đặt trước · Giữ món 15 phút · Nhận tại quầy</div>
          <h1 className="shop-heading" id="hero-title">Một ly ngon,<br /> theo cách của bạn.</h1>
          <p>Chọn món, thêm topping, thanh toán không tiền mặt và theo dõi tiến độ pha chế trực tiếp.</p>
          <a className="shop-button shop-button-cream" href="#thuc-don">Xem thực đơn <span aria-hidden="true">↓</span></a>
        </div>
        <div className="shop-hero-photo">
          <Image src="/brew-counter.webp" alt="Ly cà phê sữa đá trên quầy gỗ" fill unoptimized priority className="object-cover" />
        </div>
      </section>
      <section id="thuc-don" className="shop-catalog" aria-labelledby="menu-heading">
        <div className="shop-section-head">
          <h2 id="menu-heading" className="shop-heading">Thực đơn</h2>
          {products.length > 0 && (
            <div className="shop-catalog-controls">
              <label className="shop-search">
                <span className="sr-only">Tìm món</span>
                <input type="search" className="shop-field" value={query} placeholder="Tìm món…" onChange={(event) => setQuery(event.target.value)} />
              </label>
              <label className="shop-sort">
                <span className="sr-only">Sắp xếp theo giá</span>
                <select className="shop-field" aria-label="Sắp xếp theo giá" value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}>
                  <option value="default">Thứ tự mặc định</option>
                  <option value="price-asc">Giá thấp đến cao</option>
                  <option value="price-desc">Giá cao đến thấp</option>
                </select>
              </label>
            </div>
          )}
        </div>
        {products.length > 0 && <div className="shop-filters" aria-label="Nhóm món">
          {categories.filter((item) => item === 'Tất cả' || products.some((product) => getCategory(product.name) === item)).map((item) => (
            <button key={item} type="button" className="shop-chip" aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>
          ))}
        </div>}
        {error && <div role="alert" className="shop-feedback shop-feedback-error">
          <span>{error}</span>
          <button type="button" className="shop-button shop-button-light" onClick={retry} disabled={loading}>Thử tải lại</button>
        </div>}
        {loading && !products.length ? <p className="shop-empty" role="status">Đang tải thực đơn…</p>
          : !products.length ? !error && <p className="shop-empty">Thực đơn hiện đang trống.</p>
            : !visible.length ? (
              <div className="shop-empty">
                <p>Không có món phù hợp với bộ lọc.</p>
                <button type="button" className="shop-button shop-button-light" onClick={() => { setQuery(''); setCategory('Tất cả'); setSortMode('default'); }}>Xóa bộ lọc</button>
              </div>
            ) : (
              <div className="shop-menu-grid">
                {visible.map((product, index) => {
                  const inCart = remainingStock(product) <= 0 && product.stock > 0;
                  const issue = productIssue?.id === product.id ? productIssue : null;
                  const opening = loadingProduct === product.id;
                  return (
                    <article className="shop-product" key={product.id}>
                      <div className="shop-product-photo">
                        <ProductPhoto product={product} sizes="(min-width: 1100px) 30vw, (min-width: 640px) 47vw, 100vw" priority={index < 3} />
                        {product.stock <= 0 && <span className="shop-product-badge">Hết hàng</span>}
                      </div>
                      <div className="shop-product-body">
                        <div className="shop-product-title">
                          <h3>{product.name}</h3>
                          <span>{formatPrice(product.basePrice)}</span>
                        </div>
                        <p>{getCategory(product.name)}{product.stock > 0 && product.stock <= 5 ? ` · Còn ${product.stock}` : ''}</p>
                        {issue && <div className="shop-product-issue">
                          <p role={issue.resume ? 'status' : 'alert'}>{issue.message}</p>
                          {issue.resume && <button type="button" className="shop-text-button" onClick={onResume}>Mở đơn đang xử lý</button>}
                        </div>}
                        <button className="shop-button shop-button-light" type="button" onClick={() => openProduct(product)}
                          aria-busy={opening} disabled={!pricingReady || product.stock <= 0 || inCart || Boolean(loadingProduct)}>
                          {opening ? 'Đang tải…' : product.stock <= 0 ? 'Hết hàng' : inCart ? 'Đã đủ số lượng trong giỏ' : 'Tùy chỉnh món'}
                          {!opening && !inCart && product.stock > 0 && <span aria-hidden="true">＋</span>}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
      </section>
    </>
  );
}

export function ProductDialog({ product, pricing, maximum, onClose, onAdd }: {
  product: Product;
  pricing: PricingOptions;
  maximum: number;
  onClose: () => void;
  onAdd: (selection: { sizeCode: string; toppingIds: string[]; quantity: number }) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sizeCode, setSizeCode] = useState(pricing.sizes[0]?.code ?? 'M');
  const [toppingIds, setToppingIds] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  const total = (product.basePrice +
    (pricing.sizes.find(({ code }) => sizeCode === code)?.priceAdjustment ?? 0) +
    pricing.toppings.filter(({ id }) => toppingIds.includes(id)).reduce((sum, item) => sum + item.priceAdjustment, 0)) * quantity;

  return (
    <dialog ref={dialog} className="shop-dialog" aria-labelledby="product-dialog-heading"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="shop-dialog-content">
        <div className="shop-dialog-head">
          <div className="shop-dialog-photo"><ProductPhoto product={product} sizes="96px" /></div>
          <div><h2 id="product-dialog-heading" className="shop-heading">{product.name}</h2><p>Từ {formatPrice(product.basePrice)}</p></div>
          <button type="button" className="shop-button shop-button-light shop-icon-button" onClick={onClose} aria-label="Đóng chi tiết món">×</button>
        </div>
        <fieldset className="shop-option-field">
          <legend>Chọn size</legend>
          <div className="shop-sizes">
            {pricing.sizes.map((size) => <label key={size.code} className="shop-option">
              <input type="radio" name="size" value={size.code} checked={sizeCode === size.code} onChange={() => setSizeCode(size.code)} />
              <span><strong>{size.name}</strong><small>{size.priceAdjustment > 0 ? `+${formatPrice(size.priceAdjustment)}` : 'Giá gốc'}</small></span>
            </label>)}
          </div>
        </fieldset>
        <fieldset className="shop-option-field">
          <legend>Topping <span>(tuỳ chọn)</span></legend>
          <div className="shop-toppings">
            {pricing.toppings.map((topping) => (
              <label key={topping.id} className="shop-option">
                <input type="checkbox" checked={toppingIds.includes(topping.id)}
                  onChange={(event) => setToppingIds((current) =>
                    event.target.checked ? [...current, topping.id] : current.filter((id) => id !== topping.id))} />
                <strong>{topping.name}</strong><small>+{formatPrice(topping.priceAdjustment)}</small>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="shop-dialog-foot">
          <div className="shop-quantity" aria-label="Số lượng ly">
            <button type="button" aria-label="Giảm số ly" disabled={quantity <= 1} onClick={() => setQuantity((value) => value - 1)}>−</button>
            <span aria-live="polite">{quantity}</span>
            <button type="button" aria-label="Tăng số ly" disabled={quantity >= maximum} onClick={() => setQuantity((value) => value + 1)}>+</button>
          </div>
          <button type="button" className="shop-button" disabled={quantity > maximum}
            onClick={() => onAdd({ sizeCode, toppingIds, quantity })}>
            <span>Thêm vào giỏ</span><strong>{formatPrice(total)}</strong>
          </button>
        </div>
        {quantity > maximum && <p role="status" className="shop-dialog-warning">Số lượng đã chọn vượt quá tồn kho hiện tại.</p>}
      </div>
    </dialog>
  );
}
