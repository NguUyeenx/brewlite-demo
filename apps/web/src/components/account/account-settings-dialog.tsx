'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiError, apiRequest, errorMessage } from '@/lib/api';
import { roleLabels, saveSession, saveToken, type Account } from '@/lib/session';

interface AuthUpdateResponse {
  user: Account;
  accessToken: string;
}

type SettingsTab = 'profile' | 'password';

const inputStyle =
  'min-h-11 w-full min-w-0 rounded-xl border border-[#18221b]/18 bg-[#fffdf8] px-3 py-2.5 text-sm text-[#18221b] outline-none placeholder:text-[#5c655c] focus:border-[#1e4635] focus:ring-2 focus:ring-[#1e4635]/20 disabled:bg-[#eeebe2] aria-[invalid=true]:border-[#ad5a51]';
const primaryBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1e4635] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#153326] disabled:cursor-not-allowed disabled:opacity-50';
const secondaryBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#18221b]/15 bg-[#fffdf8] px-4 py-2.5 text-sm font-semibold text-[#18221b] transition-colors hover:border-[#18221b]/30 hover:bg-[#e9efe6] disabled:cursor-not-allowed disabled:opacity-50';

function StatusBanner({ tone, message }: { tone: 'error' | 'success'; message: string }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={
        'rounded-xl border px-4 py-3 text-sm font-medium ' +
        (tone === 'error'
          ? 'border-[#edcbbd] bg-[#faeae4] text-[#7d2f24]'
          : 'border-[#c6dcc7] bg-[#edf5ec] text-[#1e4635]')
      }
    >
      {message}
    </div>
  );
}

export function AccountSettingsDialog({
  account,
  token,
  onClose,
}: {
  account: Account;
  token: string;
  onClose: () => void;
}) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<SettingsTab>('profile');

  // Profile form state
  const [fullName, setFullName] = useState(account.fullName);
  const [email, setEmail] = useState(account.email);
  const [emailConfirmPassword, setEmailConfirmPassword] = useState('');
  const [showEmailPassword, setShowEmailPassword] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileFieldErrors, setProfileFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    currentPassword?: string;
  }>({});

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});

  const busy = profileSaving || passwordSaving;
  const normalizedEmail = email.trim().toLowerCase();
  const emailChanged = normalizedEmail !== account.email.toLowerCase();
  const nameChanged = fullName.trim() !== account.fullName;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profileSaving) return;
    setProfileError('');
    setProfileSuccess('');

    const nextErrors: typeof profileFieldErrors = {};
    const trimmedName = fullName.trim();
    if (!trimmedName || trimmedName.length > 120) {
      nextErrors.fullName = 'Nhập họ và tên, tối đa 120 ký tự.';
    }
    const emailInput = event.currentTarget.elements.namedItem('email');
    if (
      !normalizedEmail ||
      normalizedEmail.length > 254 ||
      (emailInput instanceof HTMLInputElement && emailInput.validity.typeMismatch)
    ) {
      nextErrors.email = 'Nhập địa chỉ email hợp lệ.';
    }
    if (emailChanged && !emailConfirmPassword) {
      nextErrors.currentPassword = 'Nhập mật khẩu hiện tại để xác nhận đổi email.';
    }
    if (Object.keys(nextErrors).length) {
      setProfileFieldErrors(nextErrors);
      return;
    }
    if (!nameChanged && !emailChanged) {
      setProfileError('Chưa có thay đổi nào để lưu.');
      return;
    }

    setProfileFieldErrors({});
    setProfileSaving(true);
    try {
      const payload: Record<string, string> = {};
      if (nameChanged) payload.fullName = trimmedName;
      if (emailChanged) {
        payload.email = normalizedEmail;
        payload.currentPassword = emailConfirmPassword;
      }
      const updated = await apiRequest<AuthUpdateResponse>(
        '/auth/me',
        { method: 'PATCH', body: JSON.stringify(payload) },
        token,
      );
      saveSession(updated.accessToken, updated.user);
      setFullName(updated.user.fullName);
      setEmail(updated.user.email);
      setEmailConfirmPassword('');
      setProfileSuccess(
        emailChanged
          ? 'Đã cập nhật hồ sơ và đổi email. Các phiên đăng nhập cũ đã được thu hồi.'
          : 'Đã cập nhật thông tin tài khoản.',
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        saveToken(null);
        onClose();
        return;
      }
      if (error instanceof ApiError) {
        if (error.code === 'EMAIL_ALREADY_REGISTERED' || error.status === 409) {
          setProfileFieldErrors({ email: 'Email này đã có tài khoản. Dùng địa chỉ email khác.' });
          return;
        }
        if (error.code === 'INVALID_CURRENT_PASSWORD') {
          setProfileFieldErrors({ currentPassword: 'Mật khẩu hiện tại chưa đúng.' });
          return;
        }
      }
      setProfileError(errorMessage(error));
    } finally {
      setProfileSaving(false);
    }
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (passwordSaving) return;
    setPasswordError('');
    setPasswordSuccess('');

    const nextErrors: typeof passwordFieldErrors = {};
    if (!currentPassword) {
      nextErrors.currentPassword = 'Nhập mật khẩu hiện tại.';
    }
    if (
      Array.from(newPassword).length < 8 ||
      new TextEncoder().encode(newPassword).length > 72
    ) {
      nextErrors.newPassword = 'Mật khẩu mới cần từ 8 ký tự và tối đa 72 byte.';
    } else if (newPassword === currentPassword) {
      nextErrors.newPassword = 'Mật khẩu mới phải khác mật khẩu hiện tại.';
    }
    if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = 'Xác nhận mật khẩu chưa khớp.';
    }
    if (Object.keys(nextErrors).length) {
      setPasswordFieldErrors(nextErrors);
      return;
    }

    setPasswordFieldErrors({});
    setPasswordSaving(true);
    try {
      const updated = await apiRequest<AuthUpdateResponse>(
        '/auth/me/password',
        {
          method: 'PATCH',
          body: JSON.stringify({ currentPassword, newPassword }),
        },
        token,
      );
      saveSession(updated.accessToken, updated.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess('Đã đổi mật khẩu thành công. Các phiên đăng nhập cũ đã được thu hồi.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        saveToken(null);
        onClose();
        return;
      }
      if (error instanceof ApiError) {
        if (error.code === 'INVALID_CURRENT_PASSWORD') {
          setPasswordFieldErrors({ currentPassword: 'Mật khẩu hiện tại chưa đúng.' });
          return;
        }
        if (error.code === 'PASSWORD_UNCHANGED') {
          setPasswordFieldErrors({ newPassword: 'Mật khẩu mới phải khác mật khẩu hiện tại.' });
          return;
        }
      }
      setPasswordError(errorMessage(error));
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-[#18221b]/12 bg-[#fffdf8] p-0 text-[#18221b] shadow-2xl backdrop:bg-[#16241d]/60 backdrop:backdrop-blur-[2px]"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <header className="flex items-center justify-between gap-3 border-b border-[#18221b]/10 px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id={headingId} className="text-lg font-bold">
            Thông tin tài khoản
          </h2>
          <p className="mt-0.5 truncate text-xs text-[#5c655c]">
            {roleLabels[account.role]} · {account.email}
          </p>
        </div>
        <button
          type="button"
          aria-label="Đóng cài đặt tài khoản"
          disabled={busy}
          onClick={onClose}
          className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#18221b]/15 text-xl transition-colors hover:bg-[#f6f4ee] disabled:opacity-50"
        >
          ×
        </button>
      </header>

      <div
        role="tablist"
        aria-label="Mục cài đặt tài khoản"
        className="grid grid-cols-2 gap-1.5 border-b border-[#18221b]/10 bg-[#f6f4ee] p-2 px-5 sm:px-6"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'profile'}
          disabled={busy}
          onClick={() => {
            setTab('profile');
            setProfileError('');
            setProfileSuccess('');
          }}
          className={
            'min-h-10 rounded-xl px-3 text-sm font-semibold transition-colors ' +
            (tab === 'profile'
              ? 'bg-[#1e4635] text-white shadow-xs'
              : 'text-[#324136] hover:bg-white/70')
          }
        >
          Hồ sơ & email
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'password'}
          disabled={busy}
          onClick={() => {
            setTab('password');
            setPasswordError('');
            setPasswordSuccess('');
          }}
          className={
            'min-h-10 rounded-xl px-3 text-sm font-semibold transition-colors ' +
            (tab === 'password'
              ? 'bg-[#1e4635] text-white shadow-xs'
              : 'text-[#324136] hover:bg-white/70')
          }
        >
          Đổi mật khẩu
        </button>
      </div>

      {tab === 'profile' ? (
        <form onSubmit={(event) => void submitProfile(event)} noValidate>
          <fieldset disabled={profileSaving} className="space-y-4 px-5 py-4 sm:px-6">
            <div className="space-y-1">
              <label className="block text-sm font-semibold" htmlFor="self-full-name">
                Họ và tên
              </label>
              <input
                id="self-full-name"
                name="fullName"
                className={inputStyle}
                value={fullName}
                aria-invalid={Boolean(profileFieldErrors.fullName) || undefined}
                onChange={(event) => {
                  setFullName(event.target.value);
                  setProfileFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                }}
                required
                maxLength={120}
                autoComplete="name"
              />
              {profileFieldErrors.fullName && (
                <p className="text-sm text-[#813a32]">{profileFieldErrors.fullName}</p>
              )}
            </div>

            <div className="space-y-1">
              <label className="block text-sm font-semibold" htmlFor="self-email">
                Email đăng nhập
              </label>
              <input
                id="self-email"
                name="email"
                type="email"
                className={inputStyle}
                value={email}
                aria-invalid={Boolean(profileFieldErrors.email) || undefined}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setProfileFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
                required
                maxLength={254}
                autoComplete="email"
              />
              {profileFieldErrors.email && (
                <p className="text-sm text-[#813a32]">{profileFieldErrors.email}</p>
              )}
            </div>

            {emailChanged && (
              <div className="space-y-1.5 rounded-xl border border-[#18221b]/12 bg-[#f6f4ee] p-3.5">
                <label className="block text-sm font-semibold" htmlFor="self-email-password">
                  Mật khẩu hiện tại để xác nhận đổi email
                </label>
                <div className="relative">
                  <input
                    id="self-email-password"
                    name="currentPassword"
                    type={showEmailPassword ? 'text' : 'password'}
                    className={inputStyle + ' pr-16'}
                    value={emailConfirmPassword}
                    aria-invalid={Boolean(profileFieldErrors.currentPassword) || undefined}
                    onChange={(event) => {
                      setEmailConfirmPassword(event.target.value);
                      setProfileFieldErrors((prev) => ({ ...prev, currentPassword: undefined }));
                    }}
                    required
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEmailPassword(!showEmailPassword)}
                    className="absolute inset-y-1 right-1 rounded-lg px-2.5 text-sm font-semibold text-[#1e4635] hover:bg-[#edf5ec]"
                  >
                    {showEmailPassword ? 'Ẩn' : 'Hiện'}
                  </button>
                </div>
                <p className="text-xs text-[#5c655c]">
                  Đổi email sẽ làm mới phiên đăng nhập hiện tại và đăng xuất các thiết bị khác.
                </p>
                {profileFieldErrors.currentPassword && (
                  <p className="text-sm text-[#813a32]">{profileFieldErrors.currentPassword}</p>
                )}
              </div>
            )}

            {profileError && <StatusBanner tone="error" message={profileError} />}
            {profileSuccess && <StatusBanner tone="success" message={profileSuccess} />}
          </fieldset>

          <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-[#18221b]/10 bg-[#fffdf8] px-5 py-3.5 sm:px-6">
            <button type="button" className={secondaryBtn} disabled={profileSaving} onClick={onClose}>
              Đóng
            </button>
            <button type="submit" className={primaryBtn} disabled={profileSaving || (!nameChanged && !emailChanged)}>
              {profileSaving ? 'Đang lưu…' : 'Lưu thông tin'}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={(event) => void submitPassword(event)} noValidate>
          <fieldset disabled={passwordSaving} className="space-y-4 px-5 py-4 sm:px-6">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="block text-sm font-semibold" htmlFor="self-current-password">
                  Mật khẩu hiện tại
                </label>
                <button
                  type="button"
                  onClick={() => setShowPasswords(!showPasswords)}
                  className="text-xs font-semibold text-[#1e4635] underline underline-offset-4"
                >
                  {showPasswords ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                </button>
              </div>
              <input
                id="self-current-password"
                name="currentPassword"
                type={showPasswords ? 'text' : 'password'}
                className={inputStyle}
                value={currentPassword}
                aria-invalid={Boolean(passwordFieldErrors.currentPassword) || undefined}
                onChange={(event) => {
                  setCurrentPassword(event.target.value);
                  setPasswordFieldErrors((prev) => ({ ...prev, currentPassword: undefined }));
                }}
                required
                autoComplete="current-password"
              />
              {passwordFieldErrors.currentPassword && (
                <p className="text-sm text-[#813a32]">{passwordFieldErrors.currentPassword}</p>
              )}
            </div>

            <div className="space-y-1">
              <label className="block text-sm font-semibold" htmlFor="self-new-password">
                Mật khẩu mới
              </label>
              <input
                id="self-new-password"
                name="newPassword"
                type={showPasswords ? 'text' : 'password'}
                className={inputStyle}
                value={newPassword}
                aria-invalid={Boolean(passwordFieldErrors.newPassword) || undefined}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  setPasswordFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                }}
                required
                minLength={8}
                autoComplete="new-password"
              />
              <p className="text-xs text-[#5c655c]">Dùng ít nhất 8 ký tự (tối đa 72 byte UTF-8).</p>
              {passwordFieldErrors.newPassword && (
                <p className="text-sm text-[#813a32]">{passwordFieldErrors.newPassword}</p>
              )}
            </div>

            <div className="space-y-1">
              <label className="block text-sm font-semibold" htmlFor="self-confirm-password">
                Xác nhận mật khẩu mới
              </label>
              <input
                id="self-confirm-password"
                name="confirmPassword"
                type={showPasswords ? 'text' : 'password'}
                className={inputStyle}
                value={confirmPassword}
                aria-invalid={Boolean(passwordFieldErrors.confirmPassword) || undefined}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  setPasswordFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                }}
                required
                minLength={8}
                autoComplete="new-password"
              />
              {passwordFieldErrors.confirmPassword && (
                <p className="text-sm text-[#813a32]">{passwordFieldErrors.confirmPassword}</p>
              )}
            </div>

            {passwordError && <StatusBanner tone="error" message={passwordError} />}
            {passwordSuccess && <StatusBanner tone="success" message={passwordSuccess} />}
          </fieldset>

          <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-[#18221b]/10 bg-[#fffdf8] px-5 py-3.5 sm:px-6">
            <button type="button" className={secondaryBtn} disabled={passwordSaving} onClick={onClose}>
              Đóng
            </button>
            <button type="submit" className={primaryBtn} disabled={passwordSaving}>
              {passwordSaving ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
