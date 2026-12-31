/**
 * Safe API response parsing utility for Personal Knowledge OS.
 * Prevents JSON parsing crashes on non-JSON gateway responses (e.g. 504 upstream timeout, HTML error pages, empty body).
 */

export interface SafeParsedResponse<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  errorMessage: string | null;
  isTransient: boolean;
}

const NON_RETRYABLE_HTTP_STATUSES = new Set([400, 401, 403, 404, 413, 415]);

export function isNonRetryableHttpStatus(status: number): boolean {
  if (NON_RETRYABLE_HTTP_STATUSES.has(status)) return true;
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return true;
  }
  return false;
}

export function isRetryableHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function getDefaultErrorMessageForStatus(status: number, contextLabel: string): string {
  switch (status) {
    case 400:
      return `Dữ liệu ${contextLabel} không hợp lệ (400). Vui lòng kiểm tra lại nội dung đầu vào.`;
    case 401:
    case 403:
      return 'Lỗi xác thực quyền truy cập dịch vụ AI (401/403). Vui lòng kiểm tra cấu hình máy chủ.';
    case 404:
      return 'Không tìm thấy điểm cuối dịch vụ xử lý yêu cầu (404).';
    case 413:
      return 'Nội dung gửi lên vượt quá giới hạn dung lượng cho phép (413). Vui lòng rút gọn hoặc lưu thủ công.';
    case 415:
      return 'Định dạng dữ liệu không được hỗ trợ (415).';
    case 429:
      return 'Đã đạt giới hạn tần suất yêu cầu AI (429 Rate Limit). Vui lòng đợi khoảng 15–30 giây rồi thử lại.';
    case 503:
      return 'Mô hình AI đang có lượng yêu cầu cao đột biến (503). Nội dung của bạn vẫn được giữ lại; vui lòng bấm "Thử lại" sau vài giây.';
    default:
      return `Lỗi xử lý ${contextLabel} (Mã lỗi ${status}). Nội dung của bạn vẫn được giữ lại.`;
  }
}

export async function safeParseApiResponse<T = any>(
  res: Response,
  contextLabel = 'tài liệu'
): Promise<SafeParsedResponse<T>> {
  const status = res.status;
  const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
  const nonRetryable = isNonRetryableHttpStatus(status);

  // Read response body exactly once
  let rawText = '';
  try {
    rawText = await res.text();
  } catch (err: any) {
    return {
      ok: false,
      status,
      data: null,
      errorMessage: `Không thể đọc phản hồi từ máy chủ (${err?.message || 'Lỗi mạng'}). Nội dung của bạn vẫn được giữ lại; vui lòng thử lại sau.`,
      isTransient: !nonRetryable,
    };
  }

  const trimmed = rawText.trim();

  // 1. Check for empty response
  if (!trimmed) {
    return {
      ok: false,
      status,
      data: null,
      errorMessage: nonRetryable
        ? getDefaultErrorMessageForStatus(status, contextLabel)
        : 'Máy chủ phản hồi rỗng. Nội dung của bạn vẫn được giữ lại; vui lòng thử lại sau.',
      isTransient: !nonRetryable,
    };
  }

  // 2. Check for upstream reverse proxy error (e.g. Envoy / Cloud Run: "upstream request timeout", "upstream connect error")
  const lowerText = trimmed.toLowerCase();
  if (
    lowerText.startsWith('upstream') ||
    lowerText.includes('upstream request timeout') ||
    lowerText.includes('upstream connect error') ||
    status === 504 ||
    status === 502
  ) {
    return {
      ok: false,
      status,
      data: null,
      errorMessage:
        'Máy chủ trung gian đang gặp sự cố (upstream error). Nội dung của bạn vẫn được giữ lại; vui lòng thử lại sau.',
      isTransient: true,
    };
  }

  // 3. Check for HTML response (e.g. Cloud Run error page, Nginx 50x page, Cloudflare challenge)
  if (
    lowerText.startsWith('<!doctype') ||
    lowerText.startsWith('<html') ||
    lowerText.includes('<html>') ||
    contentType.includes('text/html')
  ) {
    return {
      ok: false,
      status,
      data: null,
      errorMessage: nonRetryable
        ? getDefaultErrorMessageForStatus(status, contextLabel)
        : status === 503
        ? 'Mô hình AI đang có lượng yêu cầu cao đột biến (503). Nội dung của bạn vẫn được giữ lại; vui lòng bấm "Thử lại" sau vài giây.'
        : 'Máy chủ trung gian đang bảo trì hoặc quá tải. Nội dung của bạn vẫn được giữ lại; vui lòng thử lại sau.',
      isTransient: !nonRetryable,
    };
  }

  // 4. Try parsing JSON safely
  let parsedJson: any = null;
  try {
    parsedJson = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      status,
      data: null,
      errorMessage: nonRetryable
        ? getDefaultErrorMessageForStatus(status, contextLabel)
        : 'Máy chủ trung gian đang gặp sự cố. Nội dung của bạn vẫn được giữ lại; vui lòng thử lại sau.',
      isTransient: !nonRetryable,
    };
  }

  // 5. Handle parsed JSON payload
  if (!res.ok || parsedJson?.success === false) {
    let errorMsg = parsedJson?.error || parsedJson?.message;

    // Check if errorMsg contains a nested raw JSON error string (e.g. from Google API)
    if (typeof errorMsg === 'string' && errorMsg.includes('"status":"UNAVAILABLE"')) {
      errorMsg =
        'Mô hình AI đang có lượng yêu cầu cao đột biến (503 UNAVAILABLE). Hệ thống đã tự động thử lại nhưng máy chủ chưa phản hồi. Vui lòng bấm "Thử lại" sau vài giây.';
    } else if (typeof errorMsg === 'string' && errorMsg.includes('"code":429')) {
      errorMsg =
        'Đã đạt giới hạn tần suất yêu cầu AI (429 Rate Limit). Vui lòng đợi khoảng 15-30 giây rồi bấm thử lại.';
    } else if (typeof errorMsg !== 'string' || !errorMsg.trim()) {
      errorMsg = getDefaultErrorMessageForStatus(status, contextLabel);
    }

    // Explicit non-retryable HTTP statuses NEVER permit retry even if a stale flag exists
    const isTransient = nonRetryable
      ? false
      : typeof parsedJson?.isTransient === 'boolean'
      ? parsedJson.isTransient
      : isRetryableHttpStatus(status);

    return {
      ok: false,
      status,
      data: parsedJson?.data || null,
      errorMessage: errorMsg,
      isTransient,
    };
  }

  return {
    ok: true,
    status,
    data: parsedJson?.data !== undefined ? parsedJson.data : parsedJson,
    errorMessage: null,
    isTransient: false,
  };
}
