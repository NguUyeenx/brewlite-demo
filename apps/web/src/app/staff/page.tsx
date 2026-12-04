'use client';

import { useEffect, useRef, useState } from 'react';
import { ApiError, apiRequest, errorMessage, formatPickupCode as pickupCode, formatPrice, orderStatusLabels } from '@/lib/api';
import { saveToken } from '@/lib/session';
import {
  EmptyPanel, inputClass, LoadingPanel, Message, OperationsPage, Pagination,
  panelClass, primaryButton, secondaryButton, usePageData,
} from '@/components/operations/operations-shell';

const statuses = ['PAID', 'PREPARING', 'READY', 'COMPLETED'] as const;
type QueueStatus = (typeof statuses)[number];

const statusStyles: Record<QueueStatus, string> = {
  PAID: 'bg-[#f5ead4] text-[#6d4619]',
  PREPARING: 'bg-[#ece7f5] text-[#513475]',
  READY: 'bg-[#e3efe2] text-[#1e4635]',
  COMPLETED: 'bg-[#ebe8e0] text-[#535a53]',
};

const next: Partial<Record<QueueStatus, { status: QueueStatus; label: string }>> = {
  PAID: { status: 'PREPARING', label: 'Nhận đơn và pha chế' },
  PREPARING: { status: 'READY', label: 'Báo sẵn sàng' },
  READY: { status: 'COMPLETED', label: 'Xác nhận đã giao' },
};

const orderDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

interface ActionFeedback {
  orderId: string;
  tone: 'success' | 'error';
  message: string;
}

interface QueueOrder {
  id: string;
  customerName: string;
  status: QueueStatus;
  totalAmount: number;
  createdAt: string;
  items: Array<{
    id: string;
    productName: string;
    quantity: number;
    sizeSnapshot: { name: string };
    toppingsSnapshot: Array<{ name: string }>;
  }>;
}

function formatWaitLabel(createdAt: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60_000));
  if (minutes < 1) return 'Vừa đặt';
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  return `${hours} giờ ${minutes % 60} phút`;
}

function QueueCard({ order, busyOrder, unavailable, confirming, feedback, onAdvance, onCancel, onConfirm }: {
  order: QueueOrder;
  busyOrder?: string;
  unavailable: boolean;
  confirming: boolean;
  feedback?: ActionFeedback;
  onAdvance: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const action = next[order.status];
  const busy = busyOrder === order.id;
  const disabled = Boolean(busyOrder) || unavailable;
  const showConfirmation = order.status === 'READY' && confirming;
  const confirmationId = 'deliver-' + order.id;
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const advanceButton = useRef<HTMLButtonElement>(null);
  const cupCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

  useEffect(() => {
    if (showConfirmation) confirmationHeading.current?.focus();
  }, [showConfirmation]);

  return (
    <article className={panelClass + ' flex min-w-0 flex-col p-4 sm:p-5'}>
      <header className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight">
            Đơn <span className="font-[family-name:var(--font-mono)] text-[#1e4635]">#{pickupCode(order.id)}</span>
          </h2>
          <p className="mt-0.5 break-words text-sm font-medium text-[#5c655c]">{order.customerName}</p>
        </div>
        <span className={'w-fit rounded-full px-2.5 py-1 text-xs font-semibold ' + statusStyles[order.status]}>{orderStatusLabels[order.status]}</span>
      </header>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#5c655c] tabular-nums">
        <span>Đặt lúc <time dateTime={order.createdAt}>{orderDate.format(new Date(order.createdAt))}</time></span>
        <span>·</span>
        <span>{cupCount} ly</span>
        {order.status !== 'COMPLETED' && (
          <>
            <span>·</span>
            <span className="text-[#1e4635]">{formatWaitLabel(order.createdAt)}</span>
          </>
        )}
      </p>
      <ul className="my-3 grow rounded-xl border border-[#18221b]/8 bg-[#f6f4ee] px-3 sm:px-4">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-start gap-3 border-b border-[#18221b]/8 py-3 last:border-none">
            <span aria-label={'Số lượng ' + item.quantity} className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#fffdf8] text-xs font-bold tabular-nums text-[#1e4635]">{item.quantity}×</span>
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold">{item.productName}</p>
              <p className="mt-0.5 break-words text-xs leading-relaxed text-[#5c655c]">
                {[item.sizeSnapshot.name, ...item.toppingsSnapshot.map(({ name }) => name)].join(' · ')}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div>
          <p className="text-xs font-medium text-[#5c655c]">Đã thanh toán</p>
          <p className="text-lg font-bold tabular-nums text-[#18221b]">{formatPrice(order.totalAmount)}</p>
        </div>
        {action && !showConfirmation && (
          <button type="button" ref={advanceButton} className={primaryButton} disabled={disabled} onClick={onAdvance}>
            {busy ? 'Đang cập nhật…' : action.label}
          </button>
        )}
      </footer>
      {showConfirmation && (
        <div role="group" aria-labelledby={confirmationId} className="mt-3 space-y-3 rounded-xl border border-[#d9c5a6] bg-[#fbf5e9] p-3.5">
          <div>
            <h3 id={confirmationId} ref={confirmationHeading} tabIndex={-1} className="text-sm font-bold">Xác nhận giao đơn</h3>
            <p className="mt-1 text-sm text-[#5c655c]">Đã giao đơn #{pickupCode(order.id)} cho {order.customerName}?</p>
          </div>
          {feedback && <Message tone={feedback.tone}>{feedback.message}</Message>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={secondaryButton} disabled={busy} onClick={() => {
              onCancel();
              requestAnimationFrame(() => advanceButton.current?.focus());
            }}>Quay lại</button>
            <button type="button" className={primaryButton} disabled={disabled} onClick={onConfirm}>{busy ? 'Đang cập nhật…' : 'Xác nhận giao đơn'}</button>
          </div>
        </div>
      )}
      {!showConfirmation && feedback && (
        <div className="mt-3"><Message tone={feedback.tone}>{feedback.message}</Message></div>
      )}
    </article>
  );
}

function OrderQueue({ token }: { token: string }) {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<QueueStatus | ''>('');
  const [revision, setRevision] = useState(0);
  const [busyOrder, setBusyOrder] = useState<string>();
  const [confirmationId, setConfirmationId] = useState<string>();
  const [feedback, setFeedback] = useState<ActionFeedback>();
  const [showSearch, setShowSearch] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [search, setSearch] = useState('');

  const params = new URLSearchParams({ page: String(page), pageSize: '12' });
  if (filter) params.set('status', filter);
  if (search) params.set('search', search);
  const result = usePageData<QueueOrder, { counts?: Record<QueueStatus, number> }>('/staff/orders?' + params.toString(), token, revision, 10_000);
  const counts = result.data?.counts ?? result.previous?.counts;
  const stale = Boolean(result.error && result.data);

  function changeFilter(status: QueueStatus | '') {
    setFilter(status);
    setPage(1);
    setConfirmationId(undefined);
  }

  function clearSearch() {
    setQueryText('');
    setSearch('');
    setPage(1);
  }

  async function transition(order: QueueOrder) {
    const action = next[order.status];
    if (busyOrder || !action || result.loading || stale) return;
    setBusyOrder(order.id);
    setFeedback(undefined);
    try {
      await apiRequest('/staff/orders/' + order.id + '/status', {
        method: 'PATCH',
        body: JSON.stringify({ status: action.status }),
      }, token);
      setFeedback({
        orderId: order.id,
        tone: 'success',
        message: 'Đã cập nhật đơn ' + pickupCode(order.id) + ' · ' + orderStatusLabels[action.status],
      });
      setConfirmationId(undefined);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) saveToken(null);
      else setFeedback({ orderId: order.id, tone: 'error', message: errorMessage(error) });
    } finally {
      setRevision((value) => value + 1);
      setBusyOrder(undefined);
    }
  }

  return (
    <>
      <div role="group" className="mb-3 grid grid-cols-2 gap-2.5 sm:mb-5 sm:gap-3 lg:grid-cols-4" aria-label="Lọc đơn theo trạng thái">
        {statuses.map((status) => (
          <button type="button" key={status} aria-pressed={status === filter} onClick={() => changeFilter(status)} className={
            'flex min-h-11 min-w-0 items-center justify-between gap-1.5 rounded-xl border bg-[#fffdf8] px-3 py-2 text-left shadow-[0_2px_8px_rgba(24,34,27,0.03)] transition-colors hover:border-[#18221b]/25 sm:block sm:rounded-2xl sm:p-4 ' +
            (status === filter ? 'border-[#1e4635] ring-1 ring-[#1e4635]' : 'border-[#18221b]/11')
          }>
            <span className={'inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold sm:px-2.5 ' + statusStyles[status]}>
              <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />{orderStatusLabels[status]}
            </span>
            <span className="shrink-0 text-lg font-bold tabular-nums sm:mt-2 sm:block sm:text-3xl">{counts?.[status] ?? '—'}</span>
          </button>
        ))}
      </div>

      <div className={panelClass + ' mb-3 p-3 sm:mb-4 sm:p-4'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold tracking-tight sm:text-lg">{filter ? orderStatusLabels[filter] : 'Đơn đang xử lý'}</h2>
            {result.data && <span className="rounded-full bg-[#f0ede4] px-2.5 py-1 text-xs font-semibold tabular-nums text-[#5c655c]">{result.data.total} đơn</span>}
          </div>
          <div className="flex flex-wrap gap-1.5 sm:gap-2">
            {filter && <button type="button" className={secondaryButton + ' px-3! sm:px-4!'} onClick={() => changeFilter('')}>Đơn đang xử lý</button>}
            <button type="button" aria-expanded={showSearch} aria-controls="queue-search"
              className={secondaryButton + ' px-3! sm:hidden'} onClick={() => setShowSearch((value) => !value)}>
              {showSearch ? 'Đóng tìm' : search ? 'Sửa tìm kiếm' : 'Tìm đơn'}
            </button>
            <button type="button" className={secondaryButton + ' px-3! sm:px-4!'} onClick={() => setRevision((value) => value + 1)}>Làm mới</button>
          </div>
        </div>
        {search && !showSearch && <p className="mt-2 break-words text-xs font-semibold text-[#5c655c] sm:hidden">Đang tìm: {search}</p>}
        <form id="queue-search" className={'mt-3 flex-wrap items-end gap-2 sm:flex ' + (showSearch ? 'flex' : 'hidden')} onSubmit={(event) => {
          event.preventDefault();
          setSearch(queryText.trim().replace(/^#\s*/, ''));
          setPage(1);
        }}>
          <label className="min-w-0 grow basis-44 space-y-1.5 text-sm font-semibold">Tìm đơn
            <input className={inputClass} type="search" placeholder="Mã đơn hoặc tên khách hàng" maxLength={254} value={queryText} onChange={(event) => setQueryText(event.target.value)} />
          </label>
          <button className={primaryButton}>Tìm kiếm</button>
          {(search || queryText) && <button type="button" className={secondaryButton} onClick={clearSearch}>Xóa tìm kiếm</button>}
        </form>
      </div>

      {result.error && (
        <div className="mb-3 sm:mb-4">
          <Message tone="error">
            <p>{stale ? 'Không thể làm mới hàng đợi. Đang hiển thị dữ liệu từ lần tải trước.' : 'Không tải được hàng đợi. ' + result.error}</p>
            <button type="button" className="mt-1 inline-flex min-h-11 items-center font-semibold underline" onClick={() => setRevision((value) => value + 1)}>Thử lại</button>
          </Message>
        </div>
      )}
      {result.loading && !result.data && <LoadingPanel label="Đang tải đơn hàng…" />}
      {result.data && (
        <section aria-label="Danh sách đơn hàng" aria-busy={result.loading}>
          {result.data.items.length === 0 ? (
            <div className={panelClass}>
              <EmptyPanel title={search ? 'Không tìm thấy đơn' : filter ? 'Chưa có đơn ở trạng thái này' : 'Quầy chưa có đơn cần xử lý'}
                detail={search ? 'Thử mã đơn, tên khách hoặc chọn trạng thái khác.' : filter ? 'Chọn trạng thái khác để xem thêm đơn.' : 'Đơn đã thanh toán sẽ tự xuất hiện tại đây.'}
                action={search ? <button className={secondaryButton} onClick={clearSearch}>Xóa tìm kiếm</button> : undefined}
              />
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
              {result.data.items.map((order) => (
                <QueueCard
                  key={order.id}
                  order={order}
                  busyOrder={busyOrder}
                  unavailable={result.loading || stale}
                  confirming={confirmationId === order.id}
                  feedback={feedback?.orderId === order.id ? feedback : undefined}
                  onAdvance={() => {
                    if (order.status === 'READY') {
                      setFeedback(undefined);
                      setConfirmationId(order.id);
                    } else {
                      void transition(order);
                    }
                  }}
                  onCancel={() => {
                    setFeedback(undefined);
                    setConfirmationId(undefined);
                  }}
                  onConfirm={() => void transition(order)}
                />
              ))}
            </div>
          )}
          {(result.data.total > result.data.pageSize || result.data.page > 1) && (
            <div className={panelClass + ' mt-3'}><Pagination {...result.data} onPage={setPage} /></div>
          )}
        </section>
      )}
    </>
  );
}

export default function StaffPage() {
  return (
    <OperationsPage title="Đơn hàng tại quầy" intro="Nhận đơn đã thanh toán và theo dõi từng bước từ pha chế đến giao cho khách." roles={['STAFF', 'ADMIN']} compactOnMobile>
      {(token) => <OrderQueue key={token} token={token} />}
    </OperationsPage>
  );
}
