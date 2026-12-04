const apiUrl = (
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://brew-lite2-backend.onrender.com'
    : 'http://localhost:3001')
).replace(/\/$/, '');

interface ValidationDetail {
  property: string;
  constraints: string[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly details: ReadonlyArray<ValidationDetail> = [],
  ) {
    super(message);
  }
}

const messages: Record<string, string> = {
  INVALID_CREDENTIALS: 'Email hoặc mật khẩu chưa đúng.',
  INVALID_CURRENT_PASSWORD: 'Mật khẩu hiện tại chưa đúng.',
  PASSWORD_UNCHANGED: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
  EMPTY_PROFILE_UPDATE: 'Hãy thay đổi họ tên hoặc email trước khi lưu.',
  EMAIL_ALREADY_REGISTERED: 'Email này đã có tài khoản.',
  INVALID_ACCESS_TOKEN: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
  VALIDATION_ERROR: 'Vui lòng kiểm tra lại thông tin đã nhập.',
  PRODUCT_NOT_FOUND: 'Món này không còn trong thực đơn.',
  PRODUCT_NAME_CONFLICT: 'Tên món này đã tồn tại trong thực đơn.',
  IMAGE_FILE_REQUIRED: 'Hãy chọn tệp ảnh hợp lệ để tải lên.',
  IMAGE_FILE_TOO_LARGE: 'Ảnh vượt quá giới hạn 2 MB. Hãy chọn ảnh nhỏ hơn.',
  UNSUPPORTED_IMAGE_TYPE: 'Chỉ hỗ trợ ảnh định dạng JPEG, PNG hoặc WebP.',
  IMAGE_NOT_FOUND: 'Ảnh tải lên không tồn tại hoặc đã bị xóa.',
  HTTP_413: 'Tệp ảnh quá lớn (tối đa 2 MB).',
  SELF_ADMIN_LOCKOUT: 'Bạn cần giữ quyền quản trị và trạng thái hoạt động cho tài khoản đang dùng.',
  ACCOUNT_NOT_FOUND: 'Không tìm thấy tài khoản.',
  ORDER_NOT_FOUND: 'Không tìm thấy đơn hàng này.',
  ORDER_NOT_CANCELLABLE: 'Chỉ có thể hủy đơn chưa thanh toán.',
  OUT_OF_STOCK: 'Một món trong giỏ vừa thay đổi tồn kho. Hãy kiểm tra lại số lượng.',
  RESERVATION_EXPIRED: 'Đã hết thời gian giữ món.',
  ORDER_NOT_PAYABLE: 'Đơn đã đổi trạng thái.',
  ORDER_NOT_RETRYABLE: 'Đơn chưa thể thanh toán lại.',
  PAYMENT_IN_PROGRESS: 'Giao dịch này đang chờ kết quả.',
  INVALID_ORDER_TRANSITION: 'Trạng thái đơn đã thay đổi. Hãy cập nhật hàng đợi.',
  INVALID_ORDER_ITEMS: 'Hãy kiểm tra lại các món trong giỏ.',
  INVALID_PAYMENT_METHOD: 'Hãy chọn ví điện tử hoặc thẻ.',
  IDEMPOTENCY_KEY_REUSED: 'Thông tin giao dịch chưa khớp. Hãy kiểm tra lại đơn.',
};

function validationDetails(value: unknown): ValidationDetail[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item.property !== 'string' || !Array.isArray(item.constraints)) return [];
    return [{
      property: item.property,
      constraints: item.constraints.filter((entry: unknown): entry is string => typeof entry === 'string'),
    }];
  });
}

function fallbackMessage(status: number, value: unknown): string {
  // Some business errors are already written for Vietnamese users by the API.
  if (typeof value === 'string' && /[À-ỹ]/u.test(value)) return value;
  switch (status) {
    case 401: return 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.';
    case 403: return 'Tài khoản này chưa có quyền thực hiện thao tác.';
    case 404: return 'Không tìm thấy thông tin yêu cầu.';
    case 409: return 'Thông tin đã thay đổi. Hãy kiểm tra lại.';
    case 429: return 'Bạn vừa thử nhiều lần. Vui lòng đợi rồi thử lại.';
    default: return status >= 500 ? 'Hệ thống chưa phản hồi. Vui lòng thử lại.' : 'Chưa thể hoàn tất thao tác. Hãy kiểm tra lại thông tin.';
  }
}

export const UPLOADED_PRODUCT_IMAGE_PATH_RE =
  /^\/products\/images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/products/images/')) {
    return `${apiUrl}${url}`;
  }
  return url;
}

export interface UploadedProductImageResponse {
  id: string;
  imageUrl: string;
  mimeType: string;
  sizeBytes: number;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${apiUrl}${path}`, { ...init, headers });
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    const detail = body && typeof body === 'object' ? body : {};
    const code = typeof detail.code === 'string' ? detail.code : undefined;
    const message = (code && Object.hasOwn(messages, code) ? messages[code] : undefined) ??
      fallbackMessage(response.status, detail.message);
    throw new ApiError(message, response.status, code, validationDetails(detail.details));
  }
  return body as T;
}

export function uploadProductImage(file: File, token: string): Promise<UploadedProductImageResponse> {
  const form = new FormData();
  form.append('file', file);
  return apiRequest<UploadedProductImageResponse>('/admin/products/images', {
    method: 'POST',
    body: form,
  }, token);
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Không thể kết nối. Vui lòng thử lại.';
}

export function formatPrice(amount: number): string {
  return `${amount.toLocaleString('vi-VN')} đ`;
}

export function formatPickupCode(orderId: string): string {
  return orderId.slice(0, 8).toUpperCase();
}

export const orderStatusLabels: Record<string, string> = {
  PENDING: 'Chờ thanh toán',
  PAID: 'Đã thanh toán',
  PREPARING: 'Đang pha chế',
  READY: 'Sẵn sàng nhận',
  COMPLETED: 'Đã giao',
  PAYMENT_FAILED: 'Thanh toán thất bại',
  CANCELLED: 'Đã hủy',
};
