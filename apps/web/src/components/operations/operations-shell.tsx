'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ApiError, apiRequest, errorMessage } from '@/lib/api';
import { roleLabels, saveToken, useAccount, type Role } from '@/lib/session';
import { AccountSettingsDialog } from '@/components/account/account-settings-dialog';

interface PageResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export const primaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1e4635] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#153326] disabled:cursor-not-allowed disabled:opacity-50';
export const secondaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#18221b]/15 bg-[#fffdf8] px-4 py-2.5 text-sm font-semibold text-[#18221b] transition-colors hover:border-[#18221b]/30 hover:bg-[#e9efe6] disabled:cursor-not-allowed disabled:opacity-50';
export const inputClass =
  'min-h-11 w-full min-w-0 rounded-xl border border-[#18221b]/18 bg-[#fffdf8] px-3 py-2.5 text-sm text-[#18221b] outline-none placeholder:text-[#5c655c] focus:border-[#1e4635] focus:ring-2 focus:ring-[#1e4635]/20 disabled:bg-[#eeebe2]';
export const panelClass =
  'rounded-2xl border border-[#18221b]/11 bg-[#fffdf8] shadow-[0_2px_10px_rgba(24,34,27,0.04)]';

export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BL';
  if (words.length === 1) return words[0].slice(0, 2).toLocaleUpperCase('vi-VN');
  return (words[0][0] + words[words.length - 1][0]).toLocaleUpperCase('vi-VN');
}

function NavIcon({ kind }: { kind: 'users' | 'menu' | 'counter' | 'store' }) {
  const props = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    className: 'shrink-0',
  };
  if (kind === 'users') {
    return (
      <svg {...props}>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }
  if (kind === 'menu') {
    return (
      <svg {...props}>
        <path d="M5 9h11v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V9Z" />
        <path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16" />
        <path d="M4 21h13" />
      </svg>
    );
  }
  if (kind === 'counter') {
    return (
      <svg {...props}>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M7 8h10M7 12h6M7 16h4" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <path d="M3 9l9-6 9 6v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M9 22V12h6v10" />
    </svg>
  );
}

export function OperationsPage({ title, intro, roles, compactOnMobile = false, children }: {
  title: string;
  intro: string;
  roles: Role[];
  compactOnMobile?: boolean;
  children: (token: string, accountId: string) => ReactNode;
}) {
  const pathname = usePathname();
  const { account, token, error, loading } = useAccount();
  const [profileOpen, setProfileOpen] = useState(false);
  const allowed = account && roles.includes(account.role);
  const navigation = [
    { href: '/admin', label: 'Tài khoản', icon: 'users' as const, visible: account?.role === 'ADMIN' },
    { href: '/admin/menu', label: 'Thực đơn & kho', icon: 'menu' as const, visible: account?.role === 'ADMIN' },
    { href: '/staff', label: 'Đơn tại quầy', icon: 'counter' as const, visible: account && account.role !== 'CUSTOMER' },
    { href: '/', label: 'Menu khách hàng', icon: 'store' as const, visible: true },
  ];

  return (
    <div className="min-h-screen bg-[#f6f4ee] text-[#18221b] md:grid md:grid-cols-[14.5rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="bg-[#16241d] text-[#f6f4ee] md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <div className={'flex items-center justify-between gap-3 border-b border-white/12 px-4 md:min-h-17 md:px-5 md:py-5 ' +
          (compactOnMobile ? 'min-h-14 py-1.5' : 'min-h-16 py-3')}>
          <Link href="/" className={'flex items-center gap-3 ' + (compactOnMobile ? 'min-h-11' : '')}>
            <Image src="/icon-192.svg" width={36} height={36} alt="" className="rounded-xl" />
            <span className="text-lg font-bold tracking-tight">BrewLite<span className="text-[#c99d68]">.</span></span>
          </Link>
          {token && (
            <div className="flex items-center gap-1.5 md:hidden">
              {account && (
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  className={'rounded-lg border border-white/20 px-2.5 py-2 text-xs font-semibold hover:bg-white/10 ' +
                    (compactOnMobile ? 'min-h-11' : '')}
                >
                  Hồ sơ
                </button>
              )}
              <button type="button" onClick={() => saveToken(null)} className={'rounded-lg border border-white/20 px-2.5 py-2 text-xs font-semibold hover:bg-white/10 ' +
                (compactOnMobile ? 'min-h-11' : '')}>
                Đăng xuất
              </button>
            </div>
          )}
        </div>
        <nav aria-label="Điều hướng vận hành" className={'flex flex-wrap gap-1.5 px-3 md:flex-col md:gap-1.5 md:px-3 md:py-5 ' +
          (compactOnMobile ? 'py-1.5' : 'py-2.5')}>
          {navigation.filter(({ visible }) => visible).map(({ href, label, icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
              className={'flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors md:min-h-10 md:px-3.5 ' +
                (compactOnMobile ? 'min-h-11 ' : 'min-h-10 ') +
                (pathname === href ? 'bg-[#f5e6c8] text-[#153326]' : 'text-[#dfe7df] hover:bg-white/10')}
            >
              <span className="flex items-center gap-2.5">
                <NavIcon kind={icon} />
                <span>{label}</span>
              </span>
              {href === '/' && <span aria-hidden="true" className="hidden text-xs opacity-70 md:inline">↗</span>}
            </Link>
          ))}
        </nav>
        {account && (
          <div className="mx-3 mt-auto hidden border-t border-white/12 px-2 pb-5 pt-4 md:block">
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-[#2c4f3d] text-xs font-semibold text-[#f5e6c8]">{getInitials(account.fullName)}</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{account.fullName}</p>
                <p className="truncate text-xs text-[#c7d3c8]">{roleLabels[account.role]}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="mt-4 min-h-10 w-full rounded-xl border border-white/20 bg-white/6 px-3 text-left text-sm font-semibold transition-colors hover:bg-white/12"
            >
              Hồ sơ & mật khẩu
            </button>
            <button type="button" onClick={() => saveToken(null)} className="mt-2 min-h-10 w-full rounded-xl border border-white/20 px-3 text-left text-sm font-semibold transition-colors hover:bg-white/10">Đăng xuất</button>
          </div>
        )}
      </aside>

      <main className={'mx-auto w-full max-w-[96rem] min-w-0 px-4 pb-12 sm:px-7 sm:pt-6 md:px-8 md:pt-8 xl:px-12 ' +
        (compactOnMobile ? 'pt-3' : 'pt-6')}>
        <header className={'border-b border-[#18221b]/10 md:mb-7 ' + (compactOnMobile ? 'mb-3 pb-2.5 sm:mb-6 sm:pb-5' : 'mb-6 pb-5')}>
          {account && <p className={compactOnMobile ? 'mb-1 text-xs font-semibold text-[#5c655c] md:hidden' : 'mb-2 text-xs font-semibold text-[#5c655c] md:hidden'}>{account.fullName} · {roleLabels[account.role]}</p>}
          <h1 className={'font-[family-name:var(--font-display)] font-semibold leading-tight tracking-[-0.02em] md:text-[2.15rem] ' + (compactOnMobile ? 'text-2xl sm:text-3xl' : 'text-[1.75rem]')}>{title}</h1>
          <p className={'mt-1.5 text-sm leading-relaxed text-[#5c655c] md:text-base ' + (compactOnMobile ? 'hidden sm:block' : '')}>{intro}</p>
        </header>
        {loading ? <LoadingPanel label="Đang kiểm tra phiên đăng nhập…" />
          : error ? <Message tone="error">{error}</Message>
            : !allowed || !token ? (
              <div className={panelClass + ' max-w-xl p-6'}>
                <h2 className="mb-2 text-lg font-bold">{token ? 'Chưa có quyền truy cập' : 'Cần đăng nhập'}</h2>
                <p className="mb-4 text-sm text-[#5c655c]">Đăng nhập bằng tài khoản được cấp quyền để mở trang này.</p>
                <Link href="/" className={primaryButton}>Về trang đăng nhập</Link>
              </div>
            ) : children(token, account.id)}
      </main>
      {profileOpen && account && token && (
        <AccountSettingsDialog account={account} token={token} onClose={() => setProfileOpen(false)} />
      )}
    </div>
  );
}

export function useResource<T>(path: string, token: string, revision: number, refreshMs?: number) {
  const key = path + ':' + revision;
  const [result, setResult] = useState<{ key: string; path: string; data?: T; error?: string }>();
  useEffect(() => {
    const request = new AbortController();
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const data = await apiRequest<T>(path, { signal: request.signal }, token);
        if (!request.signal.aborted) setResult({ key, path, data });
      } catch (error) {
        if (request.signal.aborted) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) saveToken(null);
        else setResult((previous) => ({ key, path, error: errorMessage(error), data: previous?.path === path ? previous.data : undefined }));
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = refreshMs !== undefined ? window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, refreshMs) : undefined;
    return () => {
      request.abort();
      window.clearInterval(timer);
    };
  }, [path, token, key, refreshMs]);

  return {
    data: result?.path === path ? result.data : undefined,
    previous: result?.data,
    error: result?.key === key ? result.error : undefined,
    loading: result?.key !== key,
  };
}

export function usePageData<T, Extra = unknown>(path: string, token: string, revision: number, refreshMs?: number) {
  return useResource<PageResult<T> & Extra>(path, token, revision, refreshMs);
}

export function Message({ tone, children }: { tone: 'error' | 'success'; children: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={'rounded-xl border px-4 py-3 text-sm font-medium ' +
      (tone === 'error' ? 'border-[#edcbbd] bg-[#faeae4] text-[#7d2f24]' : 'border-[#c6dcc7] bg-[#edf5ec] text-[#1e4635]')}>
      {children}
    </div>
  );
}

export function LoadingPanel({ label }: { label: string }) {
  return <div role="status" className={panelClass + ' p-6 text-sm font-medium text-[#5c655c]'}>{label}</div>;
}

export function EmptyPanel({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return (
    <div className="px-5 py-10 text-center sm:py-14">
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-[#5c655c]">{detail}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function OperationsDialog({ title, onClose, busy, children }: {
  title: string;
  onClose: () => void;
  busy: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-[#18221b]/12 bg-[#fffdf8] p-0 text-[#18221b] shadow-2xl backdrop:bg-[#16241d]/60 backdrop:backdrop-blur-[2px]"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className="flex items-center justify-between gap-3 border-b border-[#18221b]/10 px-5 py-4 sm:px-6">
        <h2 id={id} className="text-lg font-bold">{title}</h2>
        <button type="button" aria-label="Đóng" disabled={busy} onClick={onClose} className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#18221b]/15 text-xl transition-colors hover:bg-[#f6f4ee] disabled:opacity-50">×</button>
      </header>
      {children}
    </dialog>
  );
}

export function Pagination({ page, pageSize, total, onPage }: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (page === 1 && total <= pageSize) return null;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));

  return (
    <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-[#5c655c] sm:px-5">
      <span className="tabular-nums">Trang {page} / {lastPage}</span>
      <div className="flex gap-2">
        <button type="button" className={secondaryButton} disabled={page <= 1} onClick={() => onPage(page - 1)}>Trang trước</button>
        <button type="button" className={secondaryButton} disabled={page >= lastPage} onClick={() => onPage(page + 1)}>Trang sau</button>
      </div>
    </nav>
  );
}
