'use client';

import { useRouter } from 'next/navigation';
import {
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ApiError, apiRequest, errorMessage, formatPrice } from '@/lib/api';
import { readToken, saveSession, saveToken, useAccount } from '@/lib/session';
import type { Account } from '@/lib/session';
import { AccountSettingsDialog } from '@/components/account/account-settings-dialog';
import { CheckoutPanel, readCheckout, saveCheckout, useCheckout } from '@/components/storefront/checkout-panel';
import type { CheckoutDraft, CheckoutFeedback, Order, PaymentMethod, PaymentResult } from '@/components/storefront/checkout-panel';
import { ProductDialog, ProductPhoto, ShopHeader, ShopMenu } from '@/components/storefront/storefront-view';
import type { PricingOptions, Product } from '@/components/storefront/storefront-view';
import { CustomerOrders, Receipt } from '@/components/storefront/customer-orders';
import type { OrderPage } from '@/components/storefront/customer-orders';
import '@/components/storefront/storefront.css';

interface CartLine {
  productId: string;
  productName: string;
  basePrice: number;
  sizeCode: string;
  toppingIds: string[];
  quantity: number;
}

interface AuthResponse {
  accessToken: string;
  user: Account;
}

type View = 'menu' | 'cart' | 'checkout' | 'auth' | 'history' | 'confirmation';
const GUEST_CART_KEY = 'brewlite-cart-v1';
const ACTIVE_ORDER_STATUSES = new Set(['PENDING', 'PAID', 'PREPARING', 'READY']);
const cartListeners = new Set<() => void>();
const temporaryCarts = new Map<string, string>();

function accountCartKey(accountId: string) {
  return `brewlite-cart-${accountId}`;
}

function getCartSnapshot(key: string): string {
  const temporary = temporaryCarts.get(key);
  if (temporary !== undefined) return temporary;
  try {
    return localStorage.getItem(key) ?? '[]';
  } catch {
    return '[]';
  }
}

function getServerCartSnapshot(): string {
  return '[]';
}

function subscribeToCart(listener: () => void): () => void {
  cartListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    cartListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function saveCart(key: string, cart: CartLine[]) {
  const snapshot = JSON.stringify(cart);
  try {
    localStorage.setItem(key, snapshot);
    temporaryCarts.delete(key);
  } catch {
    temporaryCarts.set(key, snapshot);
  }
  cartListeners.forEach((listener) => listener());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isProduct(value: unknown): value is Product {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.basePrice === 'number' &&
    typeof value.stock === 'number' &&
    (typeof value.imageUrl === 'string' || value.imageUrl === null)
  );
}

function isCartLine(value: unknown): value is CartLine {
  return (
    isRecord(value) &&
    typeof value.productId === 'string' &&
    typeof value.productName === 'string' &&
    typeof value.basePrice === 'number' &&
    typeof value.sizeCode === 'string' &&
    Array.isArray(value.toppingIds) &&
    value.toppingIds.every((id) => typeof id === 'string') &&
    typeof value.quantity === 'number' &&
    Number.isInteger(value.quantity) &&
    value.quantity > 0
  );
}

function sameVariant(a: CartLine, b: CartLine) {
  return a.productId === b.productId && a.sizeCode === b.sizeCode && a.toppingIds.join(',') === b.toppingIds.join(',');
}

function adoptGuestCart(accountId: string) {
  const guestSnapshot = getCartSnapshot(GUEST_CART_KEY);
  const accountKey = accountCartKey(accountId);
  try {
    const guest: unknown = JSON.parse(guestSnapshot);
    const saved: unknown = JSON.parse(getCartSnapshot(accountKey));
    if (!Array.isArray(guest) || !guest.length || !guest.every(isCartLine) ||
        !Array.isArray(saved) || !saved.every(isCartLine) ||
        readCheckout(accountId)) return;
    const combined = [...saved];
    for (const line of guest) {
      const existing = combined.findIndex((candidate) => sameVariant(line, candidate));
      if (existing >= 0) combined[existing] = { ...combined[existing], quantity: combined[existing].quantity + line.quantity };
      else combined.push(line);
    }
    saveCart(accountKey, combined);
    saveCart(GUEST_CART_KEY, []);
  } catch {
    // Leave either saved cart available for recovery.
  }
}

export default function Home() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [pricing, setPricing] = useState<PricingOptions | null>(null);
  const { token, account, loading: checkingAccount, error: accountError } = useAccount();
  const cartKey = account?.role === 'CUSTOMER' ? accountCartKey(account.id) : GUEST_CART_KEY;
  const cartSnapshot = useSyncExternalStore(
    subscribeToCart,
    () => getCartSnapshot(cartKey),
    getServerCartSnapshot,
  );
  const draft = useCheckout(account?.id);
  const cartState = useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(cartSnapshot);
      if (!Array.isArray(parsed) || !parsed.every(isCartLine)) {
        return { items: [] as CartLine[], error: 'Dữ liệu giỏ hàng đã lưu không hợp lệ.' };
      }
      return { items: parsed, error: null };
    } catch {
      return { items: [] as CartLine[], error: 'Không thể đọc dữ liệu giỏ hàng đã lưu.' };
    }
  }, [cartSnapshot]);
  const cart = cartState.items;
  const [view, setView] = useState<View>('menu');
  const [menuLoading, setMenuLoading] = useState(true);
  const [catalogReady, setCatalogReady] = useState(false);
  const [menuRevision, setMenuRevision] = useState(0);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [cartAdded, setCartAdded] = useState<{ quantity: number; name: string } | null>(null);
  const [cancelNotice, setCancelNotice] = useState(false);
  const [productIssue, setProductIssue] = useState<{ id: string; message: string; resume?: boolean } | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [loadingProduct, setLoadingProduct] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authDestination, setAuthDestination] = useState<'menu' | 'checkout' | 'history'>('menu');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const authErrorRef = useRef<HTMLParagraphElement>(null);
  const [history, setHistory] = useState<OrderPage | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const historyRequest = useRef<AbortController | undefined>(undefined);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('WALLET');
  const [paymentResult, setPaymentResult] = useState<(PaymentResult & { method: PaymentMethod; items?: Order['items'] }) | null>(
    null,
  );
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutFeedback, setCheckoutFeedback] = useState<CheckoutFeedback | null>(null);

  useEffect(() => {
    const request = new AbortController();
    const options = { signal: request.signal };
    Promise.allSettled([
      apiRequest<unknown>('/products', options),
      apiRequest<PricingOptions>('/pricing/options', options),
    ]).then(([catalog, prices]) => {
      if (request.signal.aborted) return;
      const hasCatalog = catalog.status === 'fulfilled' && Array.isArray(catalog.value) && catalog.value.every(isProduct);
      const hasPrices = prices.status === 'fulfilled' && Array.isArray(prices.value?.sizes) && Array.isArray(prices.value?.toppings);
      if (hasCatalog) setProducts(catalog.value as Product[]);
      setCatalogReady(hasCatalog);
      setPricing(hasPrices ? prices.value : null);
      setMenuError(!hasCatalog ? 'Chưa tải được thực đơn.' : !hasPrices ? 'Chưa tải được giá size và topping. Bạn vẫn có thể xem thực đơn.' : null);
      setMenuLoading(false);
    });
    return () => request.abort();
  }, [menuRevision]);

  const hasActiveOrders = Boolean(history?.items.some((item) => ACTIVE_ORDER_STATUSES.has(item.status)));
  useEffect(() => {
    if (view !== 'history' || !token || !hasActiveOrders) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const request = new AbortController();
      apiRequest<OrderPage>(`/orders/me?page=${historyPage}&pageSize=10`, { signal: request.signal }, token)
        .then((result) => {
          if (!request.signal.aborted && readToken() === token) setHistory(result);
        })
        .catch(() => {
          // Preserve visible list during silent background polls.
        });
    }, 6_000);
    return () => window.clearInterval(timer);
  }, [view, token, hasActiveOrders, historyPage]);

  useEffect(() => () => historyRequest.current?.abort(), []);
  useEffect(() => { window.scrollTo(0, 0); }, [view]);
  useEffect(() => {
    if (view === 'auth' && authError) authErrorRef.current?.focus();
  }, [view, authError]);

  const cartCount = cart.reduce((total, line) => total + line.quantity, 0);
  const stockInCart = new Map<string, number>();
  for (const line of cart) stockInCart.set(line.productId, (stockInCart.get(line.productId) ?? 0) + line.quantity);
  const remainingStock = (product: Product) => Math.max(0, product.stock - (stockInCart.get(product.id) ?? 0));
  const cartStockIssue = catalogReady && !draft && cart.some(({ productId }) => {
    const product = products.find(({ id }) => id === productId);
    return !product || (stockInCart.get(productId) ?? 0) > product.stock;
  });

  const checkoutItems = cart.map((line) => {
    const size = pricing?.sizes.find(({ code }) => code === line.sizeCode);
    const toppings = pricing?.toppings.filter(({ id }) => line.toppingIds.includes(id)) ?? [];
    const unitPrice = line.basePrice + (size?.priceAdjustment ?? 0) +
      toppings.reduce((total, topping) => total + topping.priceAdjustment, 0);
    return {
      key: `${line.productId}-${line.sizeCode}-${line.toppingIds.join('-')}`,
      name: line.productName, quantity: line.quantity,
      detail: [size?.name ?? line.sizeCode, ...toppings.map(({ name }) => name)].join(' · '),
      amount: line.quantity * unitPrice,
    };
  });
  const cartTotal = checkoutItems.reduce((total, item) => total + item.amount, 0);

  function updateCart(nextCart: CartLine[]) {
    if (draft || checkoutLoading || checkingAccount || (token && !account)) return;
    saveCart(cartKey, nextCart);
  }

  function retryMenu() {
    setMenuLoading(true);
    setMenuRevision((value) => value + 1);
  }

  async function openProduct(product: Product) {
    if (loadingProduct || checkingAccount) return;
    if (draft) {
      setProductIssue({ id: product.id, message: 'Bạn có một đơn đang thanh toán.', resume: true });
      return;
    }
    setProductIssue(null);
    setLoadingProduct(product.id);
    try {
      const detail = await apiRequest<unknown>(
        `/products/${encodeURIComponent(product.id)}`,
      );
      if (!isProduct(detail)) {
        throw new Error('API trả về chi tiết sản phẩm không hợp lệ.');
      }
      setProducts((current) => current.map((item) => item.id === detail.id ? detail : item));
      setSelectedProduct(detail);
    } catch {
      setProductIssue({ id: product.id, message: 'Chưa tải được chi tiết món. Hãy thử lại.' });
    } finally {
      setLoadingProduct(null);
    }
  }

  function addToCart({ sizeCode, toppingIds, quantity }: { sizeCode: string; toppingIds: string[]; quantity: number }) {
    if (!selectedProduct || draft || checkingAccount || (token && !account) || quantity > remainingStock(selectedProduct)) return;
    const newLine: CartLine = {
      productId: selectedProduct.id,
      productName: selectedProduct.name,
      basePrice: selectedProduct.basePrice,
      sizeCode,
      toppingIds: [...toppingIds].sort(),
      quantity,
    };
    const existing = cart.find((line) => sameVariant(line, newLine));
    updateCart(
      existing
        ? cart.map((line) =>
            line === existing
              ? { ...line, quantity: line.quantity + quantity }
              : line,
          )
        : [...cart, newLine],
    );
    setSelectedProduct(null);
    setCartAdded({ quantity, name: selectedProduct.name });
    setView('menu');
  }

  function changeQuantity(index: number, amount: number) {
    const product = products.find(({ id }) => id === cart[index]?.productId);
    if (amount > 0 && (!product || remainingStock(product) < amount)) return;
    const nextCart = cart
      .map((line, lineIndex) =>
        lineIndex === index
          ? { ...line, quantity: line.quantity + amount }
          : line,
      )
      .filter((line) => line.quantity > 0);
    updateCart(nextCart);
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const endpoint =
        authMode === 'register' ? '/auth/register' : '/auth/login';
      const body =
        authMode === 'register'
          ? { fullName, email, password }
          : { email, password };
      const response = await apiRequest<AuthResponse>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (!response.accessToken || !response.user?.email) {
        throw new Error('API không trả về thông tin đăng nhập hợp lệ.');
      }
      if (response.user.role === 'CUSTOMER') adoptGuestCart(response.user.id);
      saveSession(response.accessToken, response.user);
      setPassword('');
      if (response.user.role === 'ADMIN' || response.user.role === 'STAFF') {
        router.push(response.user.role === 'ADMIN' ? '/admin' : '/staff');
      } else if (authDestination === 'history') {
        void showHistory(1, response.accessToken);
      } else {
        setView(authDestination);
      }
    } catch (error) {
      setAuthError(errorMessage(error));
    } finally {
      setAuthLoading(false);
    }
  }

  function signOut() {
    historyRequest.current?.abort();
    saveToken(null);
    setHistory(null);
    setPaymentResult(null);
    setPassword('');
    setCartAdded(null);
    setCancelNotice(false);
    setCheckoutFeedback(null);
    setView('menu');
  }

  async function showHistory(page = 1, accessToken = token) {
    if (!accessToken) {
      openAuth('history');
      return;
    }
    historyRequest.current?.abort();
    const request = new AbortController();
    historyRequest.current = request;
    setHistoryPage(page);
    setHistoryLoading(true);
    setHistoryError(null);
    setCartAdded(null);
    setView('history');
    try {
      const result = await apiRequest<OrderPage>(`/orders/me?page=${page}&pageSize=10`, { signal: request.signal }, accessToken);
      if (!request.signal.aborted && readToken() === accessToken) setHistory(result);
    } catch (error) {
      if (!request.signal.aborted && readToken() === accessToken) {
        if (error instanceof ApiError && error.status === 401) handleActionError(error, 'history');
        else setHistoryError(errorMessage(error));
      }
    } finally {
      if (!request.signal.aborted) setHistoryLoading(false);
    }
  }

  function openAuth(destination: 'menu' | 'checkout' | 'history') {
    setAuthError(null);
    setCartAdded(null);
    setAuthDestination(destination);
    setAuthMode('login');
    setView('auth');
  }

  function navigate(destination: 'menu' | 'cart') {
    setCartAdded(null);
    setCancelNotice(false);
    setProductIssue(null);
    setView(destination);
  }

  function openCheckout() {
    setCartAdded(null);
    setCancelNotice(false);
    setCheckoutFeedback(null);
    if (!token) {
      openAuth('checkout');
      return;
    }
    setView('checkout');
  }

  function handleActionError(error: unknown, destination: 'checkout' | 'history') {
    if (error instanceof ApiError && error.status === 401) {
      saveToken(null);
      openAuth(destination);
      setAuthError('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.');
    } else {
      setCheckoutFeedback({ tone: 'error', message: errorMessage(error) });
    }
  }

  function choosePayment(method: PaymentMethod) {
    setPaymentMethod(method);
    setCheckoutFeedback(null);
    if (account && draft) {
      try {
        saveCheckout(account.id, { ...draft, method });
      } catch (error) {
        handleActionError(error, 'checkout');
      }
    }
  }

  async function reviewOrder() {
    if (!token || !account || (!cart.length && !draft) || cartStockIssue) return;
    const attempt: CheckoutDraft = draft ?? {
      orderKey: crypto.randomUUID(),
      cartSnapshot,
      method: paymentMethod,
    };
    setCheckoutLoading(true);
    setCheckoutFeedback(null);
    try {
      saveCheckout(account.id, attempt);
      const snapshot: CartLine[] = JSON.parse(attempt.cartSnapshot);
      const order = await apiRequest<Order>('/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': attempt.orderKey },
        body: JSON.stringify({
          items: snapshot.map(({ productId, quantity, sizeCode, toppingIds }) => ({
            productId, quantity, sizeCode, toppingIds,
          })),
        }),
      }, token);
      saveCheckout(account.id, { ...attempt, order });
    } catch (error) {
      if (error instanceof ApiError && [400, 404, 409].includes(error.status) &&
        error.code !== 'IDEMPOTENCY_KEY_REUSED' && error.code !== 'SESSION_STORAGE_UNAVAILABLE') {
        saveCheckout(account.id, null);
      }
      handleActionError(error, 'checkout');
      if (error instanceof ApiError && error.code === 'OUT_OF_STOCK') retryMenu();
    } finally {
      setCheckoutLoading(false);
    }
  }

  async function payOrder() {
    if (!token || !account || !draft?.order) return;
    const orderId = draft.order.id;
    const paidItems = draft.order.items;
    const attempt = { ...draft, paymentKey: draft.paymentKey ?? crypto.randomUUID() };
    setCheckoutLoading(true);
    setCheckoutFeedback(null);
    try {
      saveCheckout(account.id, attempt);
      const payment = await apiRequest<PaymentResult>('/payments', {
        method: 'POST',
        headers: { 'Idempotency-Key': attempt.paymentKey },
        body: JSON.stringify({ orderId, method: attempt.method }),
      }, token);

      if (payment.status === 'SUCCESS') {
        // A second tab may have changed the cart while this order was being paid.
        if (getCartSnapshot(cartKey) === attempt.cartSnapshot) saveCart(cartKey, []);
        saveCheckout(account.id, null);
        setPaymentResult({ ...payment, method: attempt.method, items: paidItems });
        retryMenu();
        setView('confirmation');
      } else if (payment.status === 'FAILED') {
        saveCheckout(account.id, { ...draft, paymentKey: undefined });
        setCheckoutFeedback({
          tone: 'error',
          message: 'Thanh toán thất bại. Bạn có thể thử lại hoặc chọn phương thức khác.',
        });
      }
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      if (code === 'RESERVATION_EXPIRED' || code === 'OUT_OF_STOCK') {
        saveCheckout(account.id, { ...attempt, blocked: code === 'RESERVATION_EXPIRED' ? 'expired' : 'stock' });
        if (code === 'OUT_OF_STOCK') retryMenu();
      } else if (code === 'ORDER_NOT_PAYABLE' || code === 'ORDER_NOT_RETRYABLE' ||
        (code === 'PAYMENT_IN_PROGRESS' && !draft.paymentKey) || code === 'IDEMPOTENCY_KEY_REUSED') {
        saveCheckout(account.id, { ...attempt, blocked: 'orderChanged' });
      } else if (error instanceof ApiError && (error.status === 401 || code === 'SESSION_STORAGE_UNAVAILABLE')) {
        handleActionError(error, 'checkout');
      }
      // A missing response or a pending result keeps the same key and the same check action.
    } finally {
      setCheckoutLoading(false);
    }
  }

  async function checkOrder() {
    if (!token || !account || !draft?.order) return;
    setCheckoutLoading(true);
    setCheckoutFeedback(null);
    try {
      const latest = await apiRequest<Order>(`/orders/${draft.order.id}`, {}, token);
      if (latest.status === 'PAYMENT_FAILED') {
        saveCheckout(account.id, { ...draft, order: latest, paymentKey: undefined, blocked: undefined });
        setCheckoutFeedback({ tone: 'error', message: 'Thanh toán thất bại. Bạn có thể thử lại hoặc chọn phương thức khác.' });
        return;
      }
      if (latest.status === 'PENDING') {
        setCheckoutFeedback({ tone: 'pending', message: 'Đơn vẫn đang chờ kết quả. Hãy kiểm tra lại sau.' });
        return;
      }
      if (['PAID', 'PREPARING', 'READY', 'COMPLETED'].includes(latest.status) && getCartSnapshot(cartKey) === draft.cartSnapshot) {
        saveCart(cartKey, []);
      }
      saveCheckout(account.id, null);
      await showHistory();
    } catch (error) {
      handleActionError(error, 'checkout');
    } finally {
      setCheckoutLoading(false);
    }
  }

  async function cancelOrder() {
    if (!token || !account || !draft?.order) return;
    setCheckoutLoading(true);
    setCheckoutFeedback(null);
    try {
      await apiRequest(`/orders/${draft.order.id}`, { method: 'DELETE' }, token);
      saveCheckout(account.id, null);
      retryMenu();
      setView('cart');
      setCancelNotice(true);
    } catch (error) {
      handleActionError(error, 'checkout');
    } finally {
      setCheckoutLoading(false);
    }
  }

  return (
    <div className="shop-root">
      <ShopHeader
        view={view} account={account} signedIn={Boolean(token)} cartCount={cartCount} busy={checkoutLoading}
        openMenu={() => navigate('menu')} openCart={() => navigate('cart')}
        openOrders={() => void showHistory()} openAuth={() => openAuth('menu')}
        openAccount={() => setAccountDialogOpen(true)} signOut={signOut}
        cartAdded={cartAdded} dismissCartAdded={() => setCartAdded(null)}
      />
      <main className="shop-shell shop-main">
        {accountError && <p role="alert" className="shop-feedback shop-feedback-error">{accountError}</p>}
        {draft && view !== 'checkout' && (
          <div className="shop-feedback shop-feedback-pending">
            <span><strong>Đơn đang xử lý.</strong> Mở lại để tiếp tục từ bước đã lưu.</span>
            <button className="shop-button shop-button-light" type="button" disabled={checkoutLoading} onClick={openCheckout}>Tiếp tục thanh toán</button>
          </div>
        )}
        {view === 'menu' && <ShopMenu products={products} loading={menuLoading} error={menuError}
          pricingReady={Boolean(pricing) && !checkingAccount && (!token || Boolean(account))} remainingStock={remainingStock}
          openProduct={(product) => void openProduct(product)} retry={retryMenu}
          loadingProduct={loadingProduct} productIssue={productIssue} onResume={openCheckout} />}
        {view === 'cart' && (
          <section className="shop-inner" aria-labelledby="cart-heading">
            <div className="shop-section-head">
              <h1 id="cart-heading" className="shop-heading">Giỏ hàng</h1>
              {cartCount > 0 && <button type="button" className="shop-button shop-button-light" onClick={() => navigate('menu')}>Thêm món</button>}
            </div>
            {cancelNotice && <p role="status" className="shop-feedback shop-feedback-note">Đã hủy đơn. Bạn có thể sửa giỏ và đặt lại.</p>}
            {cartState.error ? (
              <div className="shop-feedback shop-feedback-error" role="alert">
                <p>{cartState.error}</p>
                <button className="shop-button shop-button-light" type="button" onClick={() => updateCart([])}>Xóa giỏ hàng lỗi</button>
              </div>
            ) : !cart.length ? (
              <div className="shop-empty">
                <p>Giỏ hàng của bạn đang trống.</p>
                <button className="shop-button" type="button" onClick={() => navigate('menu')}>Chọn món</button>
              </div>
            ) : (
              <div className="shop-checkout-grid">
                <div className="shop-panel shop-cart-lines">
                  {cart.map((line, index) => {
                    const product = products.find(({ id }) => id === line.productId);
                    const unavailable = !product || remainingStock(product) <= 0;
                    const locked = Boolean(draft) || checkingAccount || checkoutLoading;
                    const item = checkoutItems[index];
                    return (
                      <article key={item.key} className="shop-cart-row">
                        {product && <div className="shop-cart-photo"><ProductPhoto product={product} sizes="80px" /></div>}
                        <div className="shop-cart-item">
                          <h2>{line.productName}</h2>
                          <p>{item.detail}</p>
                          <strong>{pricing ? formatPrice(item.amount) : '—'}</strong>
                        </div>
                        <div className="shop-cart-action">
                          <div className="shop-quantity">
                            <button type="button" aria-label={'Giảm số lượng ' + line.productName} onClick={() => changeQuantity(index, -1)} disabled={locked}>−</button>
                            <span>{line.quantity}</span>
                            <button type="button" aria-label={'Tăng số lượng ' + line.productName} onClick={() => changeQuantity(index, 1)} disabled={locked || unavailable}>+</button>
                          </div>
                          <button type="button" className="shop-text-button" onClick={() => changeQuantity(index, -line.quantity)} disabled={locked}>Xóa</button>
                        </div>
                      </article>
                    );
                  })}
                </div>
                <aside className="shop-panel shop-summary" aria-label="Tóm tắt giỏ hàng">
                  <h2>Tóm tắt</h2>
                  <p>{cartCount} ly · Nhận tại quầy</p>
                  <div className="shop-total"><span>Tạm tính</span><strong>{pricing ? formatPrice(cartTotal) : '—'}</strong></div>
                  {cartStockIssue && <p className="shop-stock-error" role="alert">Tồn kho đã thay đổi. Hãy giảm số lượng trước khi tiếp tục.</p>}
                  <button type="button" className="shop-button"
                    disabled={checkoutLoading || checkingAccount || (!pricing && !draft) || Boolean(cartStockIssue)}
                    onClick={openCheckout}>
                    {draft ? 'Mở đơn đang xử lý' : token ? 'Tiếp tục thanh toán' : 'Đăng nhập để thanh toán'}
                  </button>
                </aside>
              </div>
            )}
          </section>
        )}
        {view === 'checkout' && <CheckoutPanel
          draft={draft} items={checkoutItems} estimatedTotal={cartTotal} method={draft?.method ?? paymentMethod}
          busy={checkoutLoading || checkingAccount} canSubmit={Boolean(account && (draft || (cart.length && pricing && !cartStockIssue)))}
          stockIssue={cartStockIssue} feedback={checkoutFeedback}
          onMethod={choosePayment} onReview={() => void reviewOrder()} onPay={() => void payOrder()}
          onCancel={() => void cancelOrder()} onCheckOrder={() => void checkOrder()} onBack={() => navigate('cart')}
        />}
        {view === 'auth' && (
          <section className="shop-auth shop-panel" aria-labelledby="auth-heading">
            <div className="shop-auth-image" aria-hidden="true" />
            <div className="shop-auth-content">
              <h1 id="auth-heading" className="shop-heading">{authMode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</h1>
              {authDestination === 'checkout' && <p>Đăng nhập để tiếp tục với giỏ hàng của bạn.</p>}
              {authDestination === 'history' && <p>Đăng nhập để xem đơn hàng của bạn.</p>}
              <form onSubmit={(event) => void submitAuth(event)}>
                {authMode === 'register' && (
                  <label>Họ tên<input className="shop-field" value={fullName} onChange={(event) => setFullName(event.target.value)}
                    required maxLength={120} autoComplete="name" /></label>
                )}
                <label>Email<input className="shop-field" type="email" value={email} onChange={(event) => setEmail(event.target.value)}
                  required maxLength={254} autoComplete="email" /></label>
                <label>Mật khẩu<input className="shop-field" type="password" value={password} onChange={(event) => setPassword(event.target.value)}
                  required minLength={authMode === 'register' ? 8 : undefined} maxLength={72}
                  autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} /></label>
                {authError && <p id="auth-error" ref={authErrorRef} tabIndex={-1} role="alert"
                  className="shop-feedback shop-feedback-error">{authError}</p>}
                <button className="shop-button" aria-describedby={authError ? 'auth-error' : undefined}
                  disabled={authLoading}>{authLoading ? 'Đang xử lý…' : authMode === 'login' ? 'Đăng nhập' : 'Đăng ký'}</button>
              </form>
              <button className="shop-text-button" type="button" onClick={() => {
                setAuthError(null);
                setAuthMode(authMode === 'login' ? 'register' : 'login');
              }}>{authMode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}</button>
            </div>
          </section>
        )}
        {view === 'history' && token && <CustomerOrders history={history} loading={historyLoading} error={historyError}
          page={historyPage} resumeId={draft?.order?.id} liveTracking={hasActiveOrders} onResume={openCheckout}
          onMenu={() => navigate('menu')} onPage={(page) => void showHistory(page)} />}
        {view === 'confirmation' && paymentResult && token && (
          <Receipt payment={paymentResult} showHistory={() => void showHistory()} backToMenu={() => navigate('menu')} />
        )}
      </main>
      {selectedProduct && pricing && <ProductDialog product={selectedProduct} pricing={pricing} maximum={remainingStock(selectedProduct)}
        onClose={() => setSelectedProduct(null)} onAdd={addToCart} />}
      {accountDialogOpen && account && token && (
        <AccountSettingsDialog account={account} token={token} onClose={() => setAccountDialogOpen(false)} />
      )}
    </div>
  );
}
