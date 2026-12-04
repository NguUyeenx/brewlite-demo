'use client';

import { useSyncExternalStore } from 'react';
import { ApiError, formatPickupCode, formatPrice } from '@/lib/api';

export interface Order {
  id: string;
  status: string;
  totalAmount: number;
  items: Array<{
    id: string;
    productName: string;
    quantity: number;
    lineTotal: number;
    sizeSnapshot: { name: string };
    toppingsSnapshot: Array<{ name: string }>;
  }>;
  createdAt: string;
  reservations?: Array<{ status: string; expiresAt: string }>;
}

export type PaymentMethod = 'WALLET' | 'CARD';

export interface PaymentResult {
  paymentAttemptId: string;
  orderId: string;
  status: 'PROCESSING' | 'SUCCESS' | 'FAILED' | 'UNKNOWN';
  amount: number;
  orderStatus: string;
}

export interface CheckoutDraft {
  cartSnapshot: string;
  orderKey: string;
  method: PaymentMethod;
  order?: Order;
  paymentKey?: string;
  blocked?: 'expired' | 'stock' | 'orderChanged';
}

export interface CheckoutFeedback {
  tone: 'error' | 'pending';
  message: string;
}

const blockedFeedback: Record<NonNullable<CheckoutDraft['blocked']>, CheckoutFeedback> = {
  expired: { tone: 'error', message: 'Đã hết thời gian giữ món. Quay về giỏ để kiểm tra và đặt lại.' },
  stock: { tone: 'error', message: 'Tồn kho vừa thay đổi. Quay về giỏ để kiểm tra số lượng.' },
  orderChanged: { tone: 'pending', message: 'Đơn đã đổi trạng thái. Hãy kiểm tra đơn trước khi thanh toán tiếp.' },
};

const checkoutEvent = 'brewlite-checkout';

function subscribe(listener: () => void) {
  window.addEventListener(checkoutEvent, listener);
  return () => window.removeEventListener(checkoutEvent, listener);
}

function draftKey(accountId: string) {
  return `brewlite-checkout-${accountId}`;
}

export function saveCheckout(accountId: string, draft: CheckoutDraft | null) {
  try {
    if (draft) sessionStorage.setItem(draftKey(accountId), JSON.stringify(draft));
    else sessionStorage.removeItem(draftKey(accountId));
  } catch {
    throw new ApiError('Trình duyệt không cho lưu giao dịch. Hãy cho phép lưu dữ liệu trang rồi thử lại.', 400, 'SESSION_STORAGE_UNAVAILABLE');
  }
  window.dispatchEvent(new Event(checkoutEvent));
}

export function readCheckout(accountId: string): string | null {
  try {
    return sessionStorage.getItem(draftKey(accountId));
  } catch {
    return null;
  }
}

export function useCheckout(accountId?: string): CheckoutDraft | null {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => accountId ? readCheckout(accountId) : null,
    () => null,
  );
  if (!snapshot) return null;
  try {
    const value: CheckoutDraft = JSON.parse(snapshot);
    return typeof value.orderKey === 'string' && typeof value.cartSnapshot === 'string' ? value : null;
  } catch {
    return null;
  }
}

const paymentOptions: Array<{ code: PaymentMethod; label: string; description: string }> = [
  { code: 'WALLET', label: 'Ví điện tử', description: 'Mô phỏng thanh toán qua ví' },
  { code: 'CARD', label: 'Thẻ', description: 'Mô phỏng thanh toán bằng thẻ' },
];

export function CheckoutPanel({ draft, items, estimatedTotal, method, busy, canSubmit, stockIssue, feedback, onMethod, onReview, onPay, onCancel, onCheckOrder, onBack }: {
  draft: CheckoutDraft | null;
  items: Array<{ name: string; detail: string; quantity: number; amount: number; key: string }>;
  estimatedTotal: number;
  method: PaymentMethod;
  busy: boolean;
  canSubmit: boolean;
  stockIssue: boolean;
  feedback: CheckoutFeedback | null;
  onMethod: (method: PaymentMethod) => void;
  onReview: () => void;
  onPay: () => void;
  onCancel: () => void;
  onCheckOrder: () => void;
  onBack: () => void;
}) {
  const order = draft?.order;
  const blocked = draft?.blocked;
  const waiting = !blocked && Boolean(draft?.paymentKey);
  const heldUntil = !blocked && order?.reservations?.find(({ status }) => status === 'HELD')?.expiresAt;
  const message = !busy && (feedback ?? (blocked ? blockedFeedback[blocked] : waiting
    ? { tone: 'pending', message: 'Chưa xác nhận được thanh toán. Bấm kiểm tra để tiếp tục giao dịch này.' }
    : stockIssue ? { tone: 'error', message: 'Tồn kho vừa thay đổi. Hãy kiểm tra số lượng trong giỏ.' } : null));
  const recovery = blocked === 'orderChanged' ? onCheckOrder : blocked ? onCancel : stockIssue ? onBack : null;
  const label = blocked === 'orderChanged' ? 'Kiểm tra trạng thái đơn' : blocked || stockIssue ? 'Về giỏ để kiểm tra'
    : waiting ? 'Kiểm tra thanh toán' : order ? `Thanh toán ${formatPrice(order.totalAmount)}`
      : draft ? 'Kiểm tra lại đơn' : 'Xác nhận đơn';
  const summary = order ? order.items.map((item) => ({
    key: item.id,
    name: item.productName,
    detail: [item.sizeSnapshot.name, ...item.toppingsSnapshot.map(({ name }) => name)].join(' · '),
    quantity: item.quantity,
    amount: item.lineTotal,
  })) : items;

  return (
    <section className="shop-inner" aria-labelledby="checkout-title">
      <button type="button" className="shop-text-button shop-back" disabled={busy} onClick={onBack}>← Về giỏ hàng</button>
      <h1 id="checkout-title" className="shop-heading">Thanh toán</h1>
      <ol className="shop-checkout-steps" aria-label="Các bước thanh toán">
        <li data-active={!order} aria-current={!order ? 'step' : undefined}><span aria-hidden="true">{order ? '✓' : '1'}</span> Xác nhận đơn</li>
        <li data-active={Boolean(order)} aria-current={order ? 'step' : undefined}><span aria-hidden="true">2</span> Thanh toán</li>
      </ol>
      <div className="shop-checkout-grid">
        <div className="shop-panel shop-summary">
          <h2>Chi tiết đơn</h2>
          <p>Nhận tại quầy{order && ` · Mã ${formatPickupCode(order.id)}`}</p>
          <ul className="shop-line-items">
            {summary.map((item) => (
              <li key={item.key}>
                <div><strong>{item.quantity} × {item.name}</strong><small>{item.detail}</small></div>
                <strong>{formatPrice(item.amount)}</strong>
              </li>
            ))}
          </ul>
          <div className="shop-total">
            <span>{order ? 'Tổng thanh toán' : 'Tạm tính'}</span>
            <strong>{formatPrice(order?.totalAmount ?? estimatedTotal)}</strong>
          </div>
          {heldUntil && !waiting && <p>Giữ món đến {new Date(heldUntil).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}.</p>}
        </div>
        <div className="shop-panel shop-pay">
          <fieldset disabled={busy || waiting || Boolean(blocked)} className="shop-option-field">
            <legend>Phương thức thanh toán</legend>
            {paymentOptions.map((option) => (
              <label key={option.code} className="shop-option shop-payment-option">
                <input type="radio" name="payment-method" value={option.code} checked={method === option.code} onChange={() => onMethod(option.code)} />
                <span><strong>{option.label}</strong><small>{option.description}</small></span>
              </label>
            ))}
          </fieldset>
          <p className="shop-pay-note">Thanh toán mô phỏng, không cần thông tin ví hoặc thẻ thật.</p>
          <div className="shop-pay-actions" aria-busy={busy}>
            {message && <p id="checkout-feedback" className={`shop-feedback shop-feedback-${message.tone}`}
              role={message.tone === 'error' ? 'alert' : 'status'}>{message.message}</p>}
            <button type="button" className="shop-button" aria-describedby={message ? 'checkout-feedback' : undefined}
              disabled={busy || (!recovery && !canSubmit)} onClick={recovery ?? (order ? onPay : onReview)}>
              {busy ? 'Đang xử lý…' : label}
            </button>
            {order && !waiting && !blocked && <button type="button" className="shop-text-button"
              disabled={busy} onClick={onCancel}>Hủy đơn và sửa giỏ</button>}
          </div>
        </div>
      </div>
    </section>
  );
}
