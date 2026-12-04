'use client';

import { formatPickupCode, formatPrice, orderStatusLabels } from '@/lib/api';
import type { Order, PaymentMethod, PaymentResult } from '@/components/storefront/checkout-panel';
import { Pagination } from '@/components/operations/operations-shell';

export interface OrderPage {
  items: Order[];
  page: number;
  pageSize: number;
  total: number;
}

const progressStatuses = ['PAID', 'PREPARING', 'READY', 'COMPLETED'];
const progressLabels = ['Thanh toán', 'Pha chế', 'Chờ nhận', 'Giao món'];
const localDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export function CustomerOrders({ history, loading, error, page, resumeId, liveTracking, onPage, onMenu, onResume }: {
  history: OrderPage | null;
  loading: boolean;
  error: string | null;
  page: number;
  resumeId?: string;
  liveTracking?: boolean;
  onPage: (page: number) => void;
  onMenu: () => void;
  onResume: () => void;
}) {
  return (
    <section className="shop-inner" aria-labelledby="history-heading">
      <div className="shop-section-head">
        <h1 id="history-heading" className="shop-heading">Lịch sử đơn hàng</h1>
        <div className="shop-history-actions">
          {liveTracking && (
            <span className="shop-live-pill">
              <span aria-hidden="true" />Tự động cập nhật
            </span>
          )}
          <button type="button" className="shop-button shop-button-light" onClick={() => onPage(page)} disabled={loading}>
            {loading ? 'Đang cập nhật…' : 'Cập nhật trạng thái'}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="shop-feedback shop-feedback-error">{error}</p>}
      {!history && loading ? <p className="shop-empty" role="status">Đang tải đơn hàng…</p>
        : !history?.items.length ? !error && <div className="shop-empty">
          <p>Chưa có đơn hàng nào.</p>
          <button className="shop-button" type="button" onClick={onMenu}>Xem thực đơn</button>
        </div> : (
          <>
            <div className="shop-history-list">
              {history.items.map((order) => {
                const currentStep = progressStatuses.indexOf(order.status);
                return <article className="shop-panel shop-order" key={order.id}>
                  <header className="shop-order-head">
                    <div>
                      <h2>Đơn <span className="shop-mono">{formatPickupCode(order.id)}</span></h2>
                      <p>{localDate.format(new Date(order.createdAt))}</p>
                    </div>
                    <span className="shop-status" data-kind={currentStep >= 0 ? 'positive' : 'pending'}>{orderStatusLabels[order.status] ?? order.status}</span>
                  </header>
                  {order.status === 'READY' && (
                    <p className="shop-ready-banner" role="status">
                      Món đã sẵn sàng tại quầy · Mã nhận món <span className="shop-mono">{formatPickupCode(order.id)}</span>
                    </p>
                  )}
                  {currentStep >= 0 && <ol className="shop-progress" aria-label="Tiến độ đơn hàng">
                    {progressStatuses.map((status, index) => (
                      <li key={status} data-done={index <= currentStep} aria-current={index === currentStep ? 'step' : undefined}>
                        <span aria-hidden="true" />
                        <small>{progressLabels[index]}</small>
                      </li>
                    ))}
                  </ol>}
                  <ul className="shop-line-items">
                    {order.items.map((item) => <li key={item.id}>
                      <div><strong>{item.quantity} × {item.productName}</strong><small>{[item.sizeSnapshot.name, ...item.toppingsSnapshot.map(({ name }) => name)].join(' · ')}</small></div>
                      <strong>{formatPrice(item.lineTotal)}</strong>
                    </li>)}
                  </ul>
                  <footer className="shop-order-total">
                    {resumeId === order.id && currentStep < 0 && order.status !== 'CANCELLED' &&
                      <button type="button" className="shop-button shop-button-light" onClick={onResume}>Mở lại thanh toán</button>}
                    <strong>{formatPrice(order.totalAmount)}</strong>
                  </footer>
                </article>;
              })}
            </div>
            <Pagination {...history} onPage={onPage} />
          </>
        )}
    </section>
  );
}

export function Receipt({ payment, showHistory, backToMenu }: {
  payment: PaymentResult & { method: PaymentMethod; items?: Order['items'] };
  showHistory: () => void;
  backToMenu: () => void;
}) {
  return (
    <section className="shop-panel shop-receipt" aria-labelledby="confirmation-heading">
      <span className="shop-receipt-check" aria-hidden="true">✓</span>
      <h1 id="confirmation-heading" className="shop-heading">Đặt hàng thành công</h1>
      <p>Theo dõi tiến độ trong mục Đơn hàng trước khi đến nhận tại quầy.</p>
      {payment.items && payment.items.length > 0 && (
        <ul className="shop-line-items shop-receipt-items" aria-label="Các món đã đặt">
          {payment.items.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.quantity} × {item.productName}</strong>
                <small>{[item.sizeSnapshot.name, ...item.toppingsSnapshot.map(({ name }) => name)].join(' · ')}</small>
              </div>
              <strong>{formatPrice(item.lineTotal)}</strong>
            </li>
          ))}
        </ul>
      )}
      <dl>
        <div><dt>Mã nhận món</dt><dd className="shop-pickup-code">{formatPickupCode(payment.orderId)}</dd></div>
        <div><dt>Trạng thái</dt><dd>{orderStatusLabels[payment.orderStatus] ?? payment.orderStatus}</dd></div>
        <div><dt>Phương thức</dt><dd>{payment.method === 'CARD' ? 'Thẻ mô phỏng' : 'Ví điện tử mô phỏng'}</dd></div>
        <div><dt>Đã thanh toán</dt><dd>{formatPrice(payment.amount)}</dd></div>
      </dl>
      <details className="shop-receipt-details">
        <summary>Mã đơn đầy đủ</summary>
        <code>{payment.orderId}</code>
      </details>
      <div className="shop-receipt-actions">
        <button type="button" className="shop-button" onClick={showHistory}>Xem đơn hàng</button>
        <button type="button" className="shop-button shop-button-light" onClick={backToMenu}>Về menu</button>
      </div>
    </section>
  );
}
