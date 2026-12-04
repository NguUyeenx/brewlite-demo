'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { ApiError, apiRequest, errorMessage } from './api';

export type Role = 'CUSTOMER' | 'STAFF' | 'ADMIN';

export const roleLabels: Record<Role, string> = {
  CUSTOMER: 'Khách hàng',
  STAFF: 'Nhân viên',
  ADMIN: 'Quản trị viên',
};

export interface Account {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

const tokenKey = 'brewlite-access-token';
const tokenListeners = new Set<() => void>();
let sessionRevision = 0;
let cachedSession: { token: string; account: Account } | null = null;

export function readToken() {
  try {
    return sessionStorage.getItem(tokenKey);
  } catch {
    return null;
  }
}

function readSessionSnapshot() {
  return `${readToken() ?? ''}|${sessionRevision}`;
}

export function saveToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(tokenKey, token);
    else sessionStorage.removeItem(tokenKey);
  } catch {
    if (token) {
      throw new ApiError('Trình duyệt không cho lưu phiên đăng nhập. Hãy cho phép lưu dữ liệu trang rồi thử lại.', 400, 'SESSION_STORAGE_UNAVAILABLE');
    }
  }
  if (!token || cachedSession?.token !== token) {
    cachedSession = null;
  }
  sessionRevision += 1;
  tokenListeners.forEach((listener) => listener());
}

export function saveSession(token: string, account: Account) {
  try {
    sessionStorage.setItem(tokenKey, token);
  } catch {
    throw new ApiError('Trình duyệt không cho lưu phiên đăng nhập. Hãy cho phép lưu dữ liệu trang rồi thử lại.', 400, 'SESSION_STORAGE_UNAVAILABLE');
  }
  cachedSession = { token, account };
  sessionRevision += 1;
  tokenListeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  tokenListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    tokenListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function useAccount() {
  const snapshot = useSyncExternalStore(subscribe, readSessionSnapshot, () => '|0');
  const separator = snapshot.lastIndexOf('|');
  const token = separator > 0 ? snapshot.slice(0, separator) : null;
  const cachedAccount = token && cachedSession?.token === token ? cachedSession.account : undefined;
  const [result, setResult] = useState<{ token: string; account?: Account; error?: string }>();
  useEffect(() => {
    if (!token || cachedAccount) return;
    const request = new AbortController();
    apiRequest<Account>('/auth/me', { signal: request.signal }, token).then(
      (account) => {
        if (!request.signal.aborted) {
          cachedSession = { token, account };
          setResult({ token, account });
        }
      },
      (error: unknown) => {
        if (request.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401 && readToken() === token) {
          saveToken(null);
        }
        setResult({ token, error: errorMessage(error) });
      },
    );
    return () => request.abort();
  }, [token, cachedAccount]);

  const resolvedAccount = cachedAccount ?? (result?.token === token ? result.account : undefined);
  return {
    token,
    account: resolvedAccount,
    error: !cachedAccount && result?.token === token ? result.error : undefined,
    loading: Boolean(token && !resolvedAccount && result?.token !== token),
  };
}
