'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ApiError, apiRequest, errorMessage, formatPrice } from '@/lib/api';
import { roleLabels, saveToken, type Account, type Role } from '@/lib/session';
import {
  EmptyPanel, getInitials, inputClass, LoadingPanel, Message, OperationsDialog,
  OperationsPage, Pagination, panelClass, primaryButton, secondaryButton, usePageData, useResource,
} from '@/components/operations/operations-shell';

interface ManagedAccount extends Account {
  isActive: boolean;
}

interface AdminOverview {
  revenuePaid: number;
  activeQueueCount: number;
  ordersByStatus: Record<string, number>;
  accounts: {
    total: number;
    active: number;
    byRole: Record<Role, number>;
  };
  inventory: {
    total: number;
    lowStockCount: number;
    outOfStockCount: number;
    lowStockItems: Array<{ id: string; name: string; stock: number; basePrice: number }>;
  };
}

const roleStyles: Record<Role, string> = {
  ADMIN: 'bg-[#f5ead4] text-[#6b481e]',
  STAFF: 'bg-[#e3efe2] text-[#1e4635]',
  CUSTOMER: 'bg-[#efece3] text-[#535a53]',
};

const accountFields = ['fullName', 'email', 'password', 'role', 'isActive'] as const;
type AccountField = (typeof accountFields)[number];
type AccountFieldErrors = Partial<Record<AccountField, string>>;

const fieldMessages: Record<AccountField, string> = {
  fullName: 'Nhập họ và tên, tối đa 120 ký tự.',
  email: 'Nhập địa chỉ email hợp lệ.',
  password: 'Nhập từ 8 ký tự và tối đa 72 byte.',
  role: 'Chọn một vai trò trong danh sách.',
  isActive: 'Kiểm tra tùy chọn cho phép đăng nhập.',
};

const accountInputClass = inputClass + ' aria-[invalid=true]:border-[#ad5a51]';

function fieldErrorId(field: AccountField) {
  return 'managed-account-' + field + '-error';
}

function FieldError({ field, message }: { field: AccountField; message?: string }) {
  return message ? <p id={fieldErrorId(field)} className="text-sm text-[#813a32]">{message}</p> : null;
}

function AccountForm({ account, token, currentUserId, onClose, onSave }: {
  account: ManagedAccount | null;
  token: string;
  currentUserId: string;
  onClose: () => void;
  onSave: (message: string, created: boolean) => void;
}) {
  const [fullName, setFullName] = useState(account?.fullName ?? '');
  const [email, setEmail] = useState(account?.email ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<Role>(account?.role ?? 'CUSTOMER');
  const [isActive, setActive] = useState(account?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<AccountFieldErrors>({});
  const self = account?.id === currentUserId;

  function fieldProps(field: AccountField, helpId?: string) {
    const invalid = Boolean(fieldErrors[field]);
    return {
      name: field,
      'aria-invalid': invalid || undefined,
      'aria-describedby': [invalid && fieldErrorId(field), helpId].filter(Boolean).join(' ') || undefined,
    };
  }

  function clearFieldError(field: AccountField) {
    if (fieldErrors[field]) setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  function showFieldErrors(next: AccountFieldErrors, form: HTMLFormElement) {
    setFieldErrors(next);
    const first = accountFields.find((field) => next[field]);
    if (first) requestAnimationFrame(() => {
      const control = form.elements.namedItem(first);
      if (control instanceof HTMLElement) control.focus();
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    setError('');
    const next: AccountFieldErrors = {};
    if (!fullName.trim() || fullName.trim().length > 120) next.fullName = fieldMessages.fullName;
    const emailInput = form.elements.namedItem('email');
    if (!account && (!email.trim() || email.trim().length > 254 ||
      (emailInput instanceof HTMLInputElement && emailInput.validity.typeMismatch))) {
      next.email = fieldMessages.email;
    }
    if ((!account || password) && (Array.from(password).length < 8 || new TextEncoder().encode(password).length > 72)) {
      next.password = fieldMessages.password;
    }
    if (Object.keys(next).length) {
      showFieldErrors(next, form);
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      await apiRequest(account ? '/admin/users/' + account.id : '/admin/users', {
        method: account ? 'PUT' : 'POST',
        body: JSON.stringify(account
          ? { fullName: fullName.trim(), role, isActive, ...(password ? { password } : {}) }
          : { fullName: fullName.trim(), email: email.trim(), role, password }),
      }, token);
      if (self && password) saveToken(null);
      onSave((account ? 'Đã lưu tài khoản ' : 'Đã tạo tài khoản ') + fullName.trim(), !account);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        saveToken(null);
        return;
      }
      if (error instanceof ApiError) {
        if (error.status === 403) {
          setError('Tài khoản này không có quyền lưu thay đổi.');
          return;
        }
        if (!account && error.status === 409) {
          showFieldErrors({ email: 'Email này đã có tài khoản. Dùng địa chỉ email khác.' }, form);
          return;
        }
        for (const field of accountFields) {
          if (error.details.some(({ property }) => property === field)) next[field] = fieldMessages[field];
        }
        if (Object.keys(next).length) {
          showFieldErrors(next, form);
          return;
        }
      }
      setError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <OperationsDialog title={account ? 'Cập nhật tài khoản' : 'Tạo tài khoản'} busy={saving} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <fieldset disabled={saving} className="space-y-4 px-4 py-4 sm:px-6">
          <div className="space-y-1">
            <label className="block text-sm font-semibold" htmlFor="managed-name">Họ và tên</label>
            <input {...fieldProps('fullName')} id="managed-name" className={accountInputClass} value={fullName}
              onChange={(event) => { setFullName(event.target.value); clearFieldError('fullName'); }} required maxLength={120} autoComplete="name" />
            <FieldError field="fullName" message={fieldErrors.fullName} />
          </div>
          <div className="space-y-1">
            <label className="block text-sm font-semibold" htmlFor="managed-email">Email</label>
            <input {...fieldProps('email')} id="managed-email" className={accountInputClass + (account ? ' bg-[#eeebe2]' : '')} value={email}
              onChange={(event) => { setEmail(event.target.value); clearFieldError('email'); }} type="email" readOnly={Boolean(account)} required maxLength={254} autoComplete="off" />
            <FieldError field="email" message={fieldErrors.email} />
          </div>
          <div>
            <label className="block text-sm font-semibold" htmlFor="managed-password">{account ? 'Mật khẩu mới (tùy chọn)' : 'Mật khẩu'}</label>
            <div className="relative mt-1">
              <input
                {...fieldProps('password', 'managed-password-help')}
                id="managed-password"
                className={accountInputClass + ' pr-16'}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => { setPassword(event.target.value); clearFieldError('password'); }}
                required={!account}
                minLength={8}
                autoComplete="new-password"
              />
              <button className="absolute inset-y-1 right-1 rounded-lg px-2.5 text-sm font-semibold text-[#1e4635] hover:bg-[#edf5ec]" type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Ẩn' : 'Hiện'}</button>
            </div>
            <p id="managed-password-help" className="mt-1 text-xs text-[#5c655c]">
              {account ? 'Để trống nếu giữ mật khẩu hiện tại.' : 'Dùng ít nhất 8 ký tự.'}
            </p>
            <FieldError field="password" message={fieldErrors.password} />
          </div>
          <div className="space-y-1">
            <label className="block text-sm font-semibold" htmlFor="managed-role">Vai trò</label>
            <select {...fieldProps('role')} id="managed-role" className={accountInputClass} value={role} disabled={self}
              onChange={(event) => { setRole(event.target.value as Role); clearFieldError('role'); }}>
              {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <FieldError field="role" message={fieldErrors.role} />
          </div>
          {account && (
            <div className="rounded-xl border border-[#18221b]/11 bg-[#f6f4ee] p-3">
              <label className="flex items-center gap-2.5 text-sm font-semibold">
                <input {...fieldProps('isActive')} type="checkbox" className="size-4 accent-[#1e4635]" checked={isActive} disabled={self}
                  onChange={(event) => { setActive(event.target.checked); clearFieldError('isActive'); }} />
                Cho phép đăng nhập
              </label>
              {!isActive && account.isActive && <p className="mt-2 text-xs text-[#793b35]">Tài khoản sẽ đăng xuất sau khi bị khóa.</p>}
              {self && <p className="mt-2 text-xs text-[#5c655c]">Tài khoản đang dùng cần giữ quyền quản trị và trạng thái hoạt động.</p>}
              <FieldError field="isActive" message={fieldErrors.isActive} />
            </div>
          )}
        </fieldset>
        <div className="sticky bottom-0 border-t border-[#18221b]/10 bg-[#fffdf8] px-4 py-3 sm:px-6">
          {error && <div className="mb-2"><Message tone="error">{error}</Message></div>}
          <div className="flex flex-wrap justify-end gap-2">
            <button className={secondaryButton} type="button" disabled={saving} onClick={onClose}>Hủy</button>
            <button className={primaryButton} disabled={saving}>{saving ? 'Đang lưu…' : account ? 'Lưu thay đổi' : 'Tạo tài khoản'}</button>
          </div>
        </div>
      </form>
    </OperationsDialog>
  );
}

function Accounts({ token, currentUserId }: { token: string; currentUserId: string }) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<ManagedAccount | null>();
  const [notice, setNotice] = useState('');
  const [queryText, setQueryText] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [active, setActive] = useState('');
  const filtered = Boolean(search || role || active);

  const overview = useResource<AdminOverview>('/admin/overview', token, revision);
  const params = new URLSearchParams({ page: String(page), pageSize: '12' });
  if (search) params.set('search', search);
  if (role) params.set('role', role);
  if (active) params.set('active', active);
  const { data, loading, error } = usePageData<ManagedAccount>('/admin/users?' + params.toString(), token, revision);

  function resetFilters() {
    setNotice('');
    setQueryText('');
    setSearch('');
    setRole('');
    setActive('');
    setPage(1);
  }

  function openForm(account: ManagedAccount | null) {
    setNotice('');
    setEditing(account);
  }

  const ov = overview.data;
  const lowInventoryTotal = ov ? ov.inventory.lowStockCount + ov.inventory.outOfStockCount : 0;

  return (
    <>
      {ov && (
        <section aria-label="Tổng quan vận hành" className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className={panelClass + ' p-4'}>
            <p className="text-xs font-semibold text-[#5c655c]">Doanh thu đã thanh toán</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-[#1e4635]">{formatPrice(ov.revenuePaid)}</p>
            <p className="mt-1 text-xs text-[#5c655c] tabular-nums">{ov.ordersByStatus.COMPLETED ?? 0} đơn đã giao hoàn tất</p>
          </div>
          <Link href="/staff" className={panelClass + ' block p-4 transition-colors hover:border-[#1e4635]/40'}>
            <p className="text-xs font-semibold text-[#5c655c]">Đơn đang phục vụ tại quầy</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums">{ov.activeQueueCount}</p>
            <p className="mt-1 text-xs text-[#5c655c] tabular-nums">
              {ov.ordersByStatus.PAID ?? 0} chờ pha · {ov.ordersByStatus.PREPARING ?? 0} đang pha · {ov.ordersByStatus.READY ?? 0} chờ nhận
            </p>
          </Link>
          <Link href="/admin/menu" className={panelClass + ' block p-4 transition-colors hover:border-[#1e4635]/40'}>
            <p className="text-xs font-semibold text-[#5c655c]">Cảnh báo tồn kho (≤ 5)</p>
            <p className={'mt-1.5 text-2xl font-bold tabular-nums ' + (lowInventoryTotal > 0 ? 'text-[#872c28]' : 'text-[#1e4635]')}>
              {lowInventoryTotal} / {ov.inventory.total} món
            </p>
            <p className="mt-1 text-xs text-[#5c655c] tabular-nums">
              {ov.inventory.outOfStockCount} hết hàng · {ov.inventory.lowStockCount} sắp hết →
            </p>
          </Link>
          <div className={panelClass + ' p-4'}>
            <p className="text-xs font-semibold text-[#5c655c]">Tài khoản hoạt động</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums">{ov.accounts.active} / {ov.accounts.total}</p>
            <p className="mt-1 text-xs text-[#5c655c] tabular-nums">
              {ov.accounts.byRole.ADMIN} quản trị · {ov.accounts.byRole.STAFF} nhân viên · {ov.accounts.byRole.CUSTOMER} khách
            </p>
          </div>
        </section>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-xl font-bold tracking-tight">Danh sách tài khoản</h2>
          {data && <span className="rounded-full border border-[#18221b]/11 bg-[#fffdf8] px-2.5 py-1 text-xs font-semibold tabular-nums text-[#5c655c]">{data.total}</span>}
        </div>
        <button className={primaryButton} onClick={() => openForm(null)}><span aria-hidden="true" className="text-base leading-none">+</span>Tạo tài khoản</button>
      </div>
      <form className={panelClass + ' mb-4 grid gap-3 p-3.5 sm:grid-cols-2 sm:p-4 xl:grid-cols-[minmax(12rem,1fr)_11rem_11rem_auto] xl:items-end'} onSubmit={(event) => {
        event.preventDefault();
        setNotice('');
        setSearch(queryText.trim());
        setPage(1);
      }}>
        <label className="space-y-1.5 text-sm font-semibold sm:col-span-2 xl:col-span-1">Tìm tài khoản
          <input className={inputClass} type="search" placeholder="Tên hoặc địa chỉ email" maxLength={254} value={queryText} onChange={(event) => setQueryText(event.target.value)} />
        </label>
        <label className="space-y-1.5 text-sm font-semibold">Vai trò
          <select className={inputClass} value={role} onChange={(event) => { setNotice(''); setRole(event.target.value); setPage(1); }}>
            <option value="">Tất cả vai trò</option>
            {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-semibold">Trạng thái
          <select className={inputClass} value={active} onChange={(event) => { setNotice(''); setActive(event.target.value); setPage(1); }}>
            <option value="">Tất cả trạng thái</option>
            <option value="true">Đang hoạt động</option>
            <option value="false">Đã khóa</option>
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 xl:col-span-1">
          <button className={primaryButton}>Tìm kiếm</button>
          {(filtered || queryText) && <button type="button" className={secondaryButton} onClick={resetFilters}>Xóa lọc</button>}
        </div>
      </form>

      {(notice || error) && (
        <div className={notice ? 'sticky top-2 z-10 mb-4' : 'mb-4'}>
          <Message tone={error && !notice ? 'error' : 'success'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                {notice && <p>{notice}</p>}
                {error && <p>{notice ? 'Chưa tải lại được danh sách' : error}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {error && <button type="button" className={secondaryButton} onClick={() => setRevision((value) => value + 1)}>Tải lại</button>}
                {notice && !error && <button type="button" className={secondaryButton} onClick={() => setNotice('')}>Đóng</button>}
              </div>
            </div>
          </Message>
        </div>
      )}
      {loading && !data && <LoadingPanel label="Đang tải tài khoản…" />}
      {data && (
        <section aria-label="Kết quả tài khoản" className={panelClass + ' overflow-hidden'} aria-busy={loading}>
          {data.items.length ? (
            <>
              <div aria-hidden="true" className="hidden grid-cols-[minmax(10rem,2fr)_minmax(7.5rem,1fr)_minmax(8.5rem,1fr)_auto] gap-4 border-b border-[#18221b]/10 bg-[#f6f4ee] px-5 py-3 text-xs font-semibold text-[#5c655c] lg:grid">
                <span>Tài khoản</span><span>Vai trò</span><span>Trạng thái</span><span className="w-13 text-right">Thao tác</span>
              </div>
              <ul className="divide-y divide-[#18221b]/8">
                {data.items.map((account) => (
                  <li key={account.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3.5 sm:px-5 lg:grid-cols-[minmax(10rem,2fr)_minmax(7.5rem,1fr)_minmax(8.5rem,1fr)_auto] lg:gap-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <span aria-hidden="true" className={'grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold ' + roleStyles[account.role]}>{getInitials(account.fullName)}</span>
                      <div className="min-w-0">
                        <p className="break-words font-semibold">{account.fullName}{account.id === currentUserId && <span className="ml-1.5 text-xs font-medium text-[#5c655c]">(Bạn)</span>}</p>
                        <p className="break-all text-sm text-[#5c655c]">{account.email}</p>
                      </div>
                    </div>
                    <span className={'col-start-1 row-start-2 ml-12 w-fit rounded-full px-2.5 py-1 text-xs font-semibold lg:col-auto lg:row-auto lg:ml-0 ' + roleStyles[account.role]}>{roleLabels[account.role]}</span>
                    <span className={'col-start-1 row-start-3 ml-12 flex items-center gap-1.5 text-xs font-semibold lg:col-auto lg:row-auto lg:ml-0 lg:text-sm ' + (account.isActive ? 'text-[#1e4635]' : 'text-[#872c28]')}>
                      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{account.isActive ? 'Đang hoạt động' : 'Đã khóa'}
                    </span>
                    <button className={secondaryButton + ' col-start-2 row-start-1 lg:col-auto lg:row-auto'} onClick={() => openForm(account)} aria-label={'Sửa ' + account.fullName}>Sửa</button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyPanel title={filtered ? 'Không tìm thấy tài khoản' : 'Chưa có tài khoản'} detail={filtered ? 'Thử tên, email hoặc bộ lọc khác.' : 'Tạo tài khoản để cấp quyền đăng nhập.'}
              action={filtered ? <button className={secondaryButton} onClick={resetFilters}>Xóa bộ lọc</button> : undefined} />
          )}
          {(data.total > data.pageSize || data.page > 1) && <div className="border-t border-[#18221b]/10"><Pagination {...data}
            onPage={(nextPage) => { setNotice(''); setPage(nextPage); }} /></div>}
        </section>
      )}

      {editing !== undefined && (
        <AccountForm key={editing?.id ?? 'new'} account={editing} token={token} currentUserId={currentUserId}
          onClose={() => setEditing(undefined)}
          onSave={(message, created) => {
            if (created) resetFilters();
            setEditing(undefined);
            setRevision((value) => value + 1);
            setNotice(message);
          }}
        />
      )}
    </>
  );
}

export default function AdminPage() {
  return (
    <OperationsPage title="Quản trị & tài khoản" intro="Theo dõi tổng quan vận hành, tạo tài khoản, cấp quyền và quản lý trạng thái đăng nhập." roles={['ADMIN']}>
      {(token, id) => <Accounts key={token} token={token} currentUserId={id} />}
    </OperationsPage>
  );
}
