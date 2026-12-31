import type { IncomingMessage, ServerResponse } from 'http';
import {
  applyRateLimitHeaders,
  buildAllowedOriginsSet,
  buildTrustedProxiesSet,
  extractClientIp,
  handleApiCors,
  InMemoryRateLimiter,
  type RateLimitBucket,
} from './apiSecurity.ts';
import { getGeminiClient } from './geminiService.ts';
import { SecureUrlFetchError, secureFetchUrl } from './urlSecurity.ts';

export interface ApiRouteOptions {
  allowedOrigins?: Set<string>;
  trustedProxies?: Set<string>;
  rateLimiter?: InMemoryRateLimiter;
}

const defaultRateLimiter = new InMemoryRateLimiter();

export function getDefaultRateLimiter(): InMemoryRateLimiter {
  return defaultRateLimiter;
}

function getRateLimitBucketForRoute(pathname: string): RateLimitBucket | null {
  if (pathname === '/api/fetch-url') return 'fetch';
  if (pathname === '/api/analyze-document' || pathname === '/api/query-knowledge') return 'ai';
  return null;
}

export const ROUTE_BODY_LIMITS = {
  fetchUrl: 16 * 1024, // 16 KB
  analyzeDocument: 512 * 1024, // 512 KB
  queryKnowledge: 1024 * 1024, // 1 MB
} as const;

export class RequestBodyError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;

  constructor(errorCode: string, message: string, statusCode: number) {
    super(message);
    this.name = 'RequestBodyError';
    this.errorCode = errorCode;
    this.statusCode = statusCode;
  }
}

// Helper to parse JSON body from incoming HTTP request with strict per-route byte limit
export async function parseJsonBody<T = any>(
  req: IncomingMessage,
  options?: { maxBytes?: number }
): Promise<T> {
  const maxBytes = options?.maxBytes ?? 512 * 1024;

  const rawContentLength = req.headers['content-length'];
  if (rawContentLength !== undefined) {
    const declaredBytes = Number(Array.isArray(rawContentLength) ? rawContentLength[0] : rawContentLength);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      throw new RequestBodyError(
        'PAYLOAD_TOO_LARGE',
        'Dữ liệu yêu cầu vượt quá giới hạn dung lượng cho phép.',
        413
      );
    }
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const cleanup = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      req.pause();
      reject(err);
    };

    const onData = (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        fail(
          new RequestBodyError(
            'PAYLOAD_TOO_LARGE',
            'Dữ liệu yêu cầu vượt quá giới hạn dung lượng cho phép.',
            413
          )
        );
        return;
      }
      chunks.push(buf);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (totalBytes === 0) {
        resolve({} as T);
        return;
      }
      try {
        const bodyText = Buffer.concat(chunks, totalBytes).toString('utf8');
        resolve(bodyText ? JSON.parse(bodyText) : ({} as T));
      } catch {
        reject(new RequestBodyError('INVALID_REQUEST_BODY', 'Dữ liệu JSON không hợp lệ.', 400));
      }
    };

    const onError = (err: Error) => fail(err);
    const onAborted = () =>
      fail(new RequestBodyError('REQUEST_ABORTED', 'Kết nối gửi dữ liệu đã bị hủy.', 499));

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
}

function sendBodyParseErrorResponse(res: ServerResponse, err: unknown): void {
  if (res.writableEnded) return;
  const isTooLarge = err instanceof RequestBodyError && err.statusCode === 413;
  const statusCode = isTooLarge ? 413 : 400;
  const errorCode =
    err instanceof RequestBodyError ? err.errorCode : 'INVALID_REQUEST_BODY';
  const message = isTooLarge
    ? 'Dữ liệu yêu cầu vượt quá giới hạn dung lượng cho phép.'
    : 'Dữ liệu yêu cầu không hợp lệ.';

  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (isTooLarge) {
    res.setHeader('Connection', 'close');
  }
  res.end(
    JSON.stringify({
      success: false,
      errorCode,
      isTransient: false,
      error: message,
    })
  );
}

// Helper to strip HTML tags and extract readable text from webpage
function cleanHtml(html: string): { title: string; text: string } {
  let title = '';
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (titleMatch) {
    title = titleMatch[1].trim();
  }

  // Remove script, style, svg, nav, footer tags
  let cleaned = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, ' ')
    .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, ' ')
    .replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

  return { title, text: cleaned.slice(0, 35000) };
}

// Error Classification for Gemini API
export interface ClassifiedApiError {
  httpStatus: number;
  userMessage: string;
  isTransient: boolean;
  errorCode: string;
}

export function classifyGeminiError(err: any): ClassifiedApiError {
  const errMsg = String(err?.message || err || '');
  const status = Number(err?.status || err?.statusCode || 0);

  // 1. High demand / Service unavailable (503)
  if (
    status === 503 ||
    errMsg.includes('503') ||
    errMsg.includes('UNAVAILABLE') ||
    errMsg.includes('high demand') ||
    errMsg.includes('temporarily unavailable')
  ) {
    return {
      httpStatus: 503,
      errorCode: 'SERVICE_HIGH_DEMAND',
      isTransient: true,
      userMessage: 'Mô hình AI đang có lượng yêu cầu cao đột biến (503 UNAVAILABLE). Hệ thống đã tự động thử lại nhiều lần nhưng máy chủ chưa phản hồi. Vui lòng bấm "Thử lại ngay" sau vài giây.',
    };
  }

  // 2. Rate limit / Resource exhausted (429)
  if (
    status === 429 ||
    errMsg.includes('429') ||
    errMsg.includes('RESOURCE_EXHAUSTED') ||
    errMsg.includes('quota') ||
    errMsg.includes('rate limit')
  ) {
    return {
      httpStatus: 429,
      errorCode: 'RATE_LIMIT_EXCEEDED',
      isTransient: true,
      userMessage: 'Đã đạt giới hạn tần suất yêu cầu AI (429 Rate Limit). Vui lòng đợi khoảng 15-30 giây rồi bấm thử lại.',
    };
  }

  // 3. Auth / Permission errors (401 / 403)
  if (
    status === 401 ||
    status === 403 ||
    errMsg.includes('401') ||
    errMsg.includes('403') ||
    errMsg.includes('PERMISSION_DENIED') ||
    errMsg.includes('API key') ||
    errMsg.includes('unauthenticated')
  ) {
    return {
      httpStatus: 403,
      errorCode: 'AUTH_ERROR',
      isTransient: false,
      userMessage: 'Lỗi xác thực khóa AI (401/403). Vui lòng kiểm tra cấu hình khóa GEMINI_API_KEY.',
    };
  }

  // 4. Invalid input / Bad request (400)
  if (
    status === 400 ||
    errMsg.includes('400') ||
    errMsg.includes('INVALID_ARGUMENT') ||
    errMsg.includes('bad request')
  ) {
    return {
      httpStatus: 400,
      errorCode: 'INVALID_INPUT',
      isTransient: false,
      userMessage: 'Dữ liệu đầu vào không hợp lệ hoặc cấu trúc nội dung vượt quá giới hạn xử lý.',
    };
  }

  // 5. Network / Timeout drops
  if (
    errMsg.includes('ECONNRESET') ||
    errMsg.includes('ETIMEDOUT') ||
    errMsg.includes('ENOTFOUND') ||
    errMsg.includes('fetch failed') ||
    errMsg.includes('socket hang up') ||
    errMsg.includes('network')
  ) {
    return {
      httpStatus: 504,
      errorCode: 'NETWORK_TIMEOUT',
      isTransient: true,
      userMessage: 'Kết nối mạng đến máy chủ AI bị gián đoạn hoặc quá thời gian chờ. Vui lòng kiểm tra đường truyền và thử lại.',
    };
  }

  // 6. Generic internal server error (500 / other 5xx)
  return {
    httpStatus: 500,
    errorCode: 'SERVER_ERROR',
    isTransient: true,
    userMessage: 'Hệ thống AI gặp sự cố nội bộ tạm thời khi phân tích tài liệu. Vui lòng thử lại sau giây lát.',
  };
}

// Call Gemini generateContent with bounded retries, exponential backoff, and strict time budget
export async function generateContentWithRetry(
  ai: ReturnType<typeof getGeminiClient>,
  params: Parameters<ReturnType<typeof getGeminiClient>['models']['generateContent']>[0],
  maxRetries = 2,
  abortSignal?: AbortSignal
) {
  let lastError: any = null;
  const startTime = Date.now();
  // Safe budget of 45 seconds to guarantee response is sent before ingress gateway / Envoy 60s timeout
  const MAX_TOTAL_BUDGET_MS = 45000;

  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    if (abortSignal?.aborted) {
      const abortErr = new Error('Client aborted request');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    try {
      const requestParams = abortSignal
        ? {
            ...params,
            config: {
              ...(params.config || {}),
              abortSignal,
            },
          }
        : params;
      const response = await ai.models.generateContent(requestParams);
      return response;
    } catch (err: any) {
      lastError = err;
      if (abortSignal?.aborted || err?.name === 'AbortError') {
        throw err;
      }

      const classified = classifyGeminiError(err);

      // If not a transient error or max retries reached, do not retry further
      if (!classified.isTransient || attempt > maxRetries) {
        throw err;
      }

      // Check remaining time budget before waiting and retrying
      const elapsedMs = Date.now() - startTime;
      const delayMs = Math.min(1000 * Math.pow(2, attempt - 1) + Math.random() * 300, 3500);

      if (elapsedMs + delayMs >= MAX_TOTAL_BUDGET_MS) {
        console.warn(
          `[Gemini Retry] Đã sử dụng ${Math.round(elapsedMs)}ms. Dừng retry để tránh upstream gateway timeout.`
        );
        throw err;
      }

      console.warn(
        `[Gemini Retry] Gặp lỗi tạm thời (${classified.errorCode}), lần thử ${attempt}/${maxRetries}. Đang chờ ${Math.round(
          delayMs
        )}ms trước khi thử lại...`
      );
      await new Promise<void>((resolve, reject) => {
        if (abortSignal?.aborted) {
          const abortErr = new Error('Client aborted request');
          abortErr.name = 'AbortError';
          reject(abortErr);
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          const abortErr = new Error('Client aborted request');
          abortErr.name = 'AbortError';
          reject(abortErr);
        };
        const timer = setTimeout(() => {
          abortSignal?.removeEventListener('abort', onAbort);
          resolve();
        }, delayMs);
        abortSignal?.addEventListener('abort', onAbort, { once: true });
      });
    }
  }
  throw lastError;
}

export async function handleApiRoute(
  req: IncomingMessage,
  res: ServerResponse,
  options: ApiRouteOptions = {}
): Promise<boolean> {
  const url = (req.url || '').split('?')[0];

  // Enforce strict URL-parsed CORS policy (never wildcard '*')
  const allowedOrigins = options.allowedOrigins ?? buildAllowedOriginsSet();
  const corsResult = handleApiCors(req, res, allowedOrigins);
  if (corsResult.handled) {
    return true;
  }

  // Enforce server-side rate limiting on protected API endpoints
  const rateLimitBucket = req.method === 'POST' ? getRateLimitBucketForRoute(url) : null;
  if (rateLimitBucket) {
    const trustedProxies = options.trustedProxies ?? buildTrustedProxiesSet();
    const clientIp = extractClientIp(req, trustedProxies);
    const limiter = options.rateLimiter ?? defaultRateLimiter;
    const decision = limiter.consume(clientIp, rateLimitBucket);
    applyRateLimitHeaders(res, decision);

    if (!decision.allowed) {
      res.statusCode = 429;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          errorCode: 'RATE_LIMIT_EXCEEDED',
          isTransient: true,
          retryAfterSeconds: decision.retryAfterSeconds,
          error: `Bạn đã gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng đợi ${decision.retryAfterSeconds} giây rồi thử lại.`,
        })
      );
      return true;
    }
  }

  // 1. Fetch URL endpoint (SSRF-hardened with IP/DNS pinning, manual redirect control, and bounded stream reading)
  if (url === '/api/fetch-url' && req.method === 'POST') {
    const fetchAbortController = new AbortController();
    const handleClientClose = () => {
      if (!res.writableFinished) {
        fetchAbortController.abort(
          new SecureUrlFetchError('URL_CLIENT_ABORTED', 'Yêu cầu tải trang web đã bị hủy.', 499)
        );
      }
    };
    res.on('close', handleClientClose);

    try {
      let bodyPayload: { targetUrl?: string };
      try {
        bodyPayload = await parseJsonBody<{ targetUrl?: string }>(req, {
          maxBytes: ROUTE_BODY_LIMITS.fetchUrl,
        });
      } catch (parseErr: any) {
        sendBodyParseErrorResponse(res, parseErr);
        return true;
      }

      const targetUrl = typeof bodyPayload?.targetUrl === 'string' ? bodyPayload.targetUrl : '';
      const fetched = await secureFetchUrl(targetUrl, {
        signal: fetchAbortController.signal,
      });

      if (fetchAbortController.signal.aborted || res.writableEnded) {
        return true;
      }

      const isPlainText =
        fetched.mimeType === 'text/plain' || fetched.mimeType === 'text/markdown';
      const extracted = isPlainText
        ? { title: '', text: fetched.bodyText.replace(/\s+/g, ' ').trim().slice(0, 35000) }
        : cleanHtml(fetched.bodyText);

      if (!extracted.text || extracted.text.length < 50) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            success: false,
            errorCode: 'URL_NO_READABLE_TEXT',
            error:
              'Trang web không có đủ nội dung văn bản đọc được (hoặc là ứng dụng JavaScript Single Page App). Bạn vui lòng sao chép nội dung bài viết và chuyển sang mục "Dán văn bản".',
          })
        );
        return true;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: true,
          title: extracted.title,
          content: extracted.text,
          url: fetched.finalUrl,
        })
      );
      return true;
    } catch (err: any) {
      if (fetchAbortController.signal.aborted || res.writableEnded) {
        return true;
      }

      if (err instanceof SecureUrlFetchError) {
        res.statusCode = err.httpStatus;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            success: false,
            errorCode: err.errorCode,
            error: err.message,
          })
        );
        return true;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          errorCode: 'URL_NETWORK_ERROR',
          error:
            'Không thể kết nối đến máy chủ web. Vui lòng kiểm tra lại đường dẫn hoặc sao chép nội dung bài viết và chuyển sang mục "Dán văn bản".',
        })
      );
      return true;
    } finally {
      res.off('close', handleClientClose);
    }
  }

  // 2. Analyze Document endpoint
  if (url === '/api/analyze-document' && req.method === 'POST') {
    const serverAbortController = new AbortController();
    const handleClientClose = () => {
      if (!res.writableFinished) {
        serverAbortController.abort();
      }
    };
    res.on('close', handleClientClose);

    try {
      const AI_ANALYSIS_CHAR_LIMIT = 30000;

      let payload: {
        content: string;
        title?: string;
        url?: string;
        domainHint?: string;
        purpose?: string;
        complexityPreference?: string;
        existingItemsSummary?: Array<{ id: string; title: string; domain: string }>;
      };
      try {
        payload = await parseJsonBody(req, {
          maxBytes: ROUTE_BODY_LIMITS.analyzeDocument,
        });
      } catch (parseErr: any) {
        sendBodyParseErrorResponse(res, parseErr);
        return true;
      }

      const content = payload.content?.trim();
      if (!content || content.length < 20) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            success: false,
            errorCode: 'INVALID_INPUT',
            isTransient: false,
            error: 'Nội dung tài liệu quá ngắn hoặc rỗng (cần tối thiểu 20 ký tự).',
          })
        );
        return true;
      }

      const originalCharCount = content.length;
      const analyzedContent = content.slice(0, AI_ANALYSIS_CHAR_LIMIT);
      const analyzedCharCount = analyzedContent.length;
      const wasTruncatedForAi = originalCharCount > AI_ANALYSIS_CHAR_LIMIT;

      const ai = getGeminiClient();

      const existingContextStr = (Array.isArray(payload.existingItemsSummary) ? payload.existingItemsSummary : [])
        .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string')
        .slice(0, 15)
        .map((item) => `[ID: ${item.id}] Tiêu đề: "${String(item.title).slice(0, 200)}" (Lĩnh vực: ${String(item.domain || '')})`)
        .join('\n');

      const systemPrompt = `Bạn là một đội ngũ chuyên gia tinh hoa về Personal Knowledge OS:
- Chuyên gia thiết kế Personal Knowledge Management (PKM)
- Chuyên gia đọc hiểu, tổng hợp và phân tích tài liệu sâu sắc
- Chuyên gia khoa học nhận thức, trí nhớ dài hạn, Active Recall & Spaced Repetition
- Chuyên gia tư duy phản biện, tư duy hệ thống và liên ngành
- Chuyên gia chuyển đổi nhận thức thành hành vi thực tế ("Từ điều mình đọc đến điều mình làm")

NGUYÊN TẮC CỐT LÕI:
1. Không tóm tắt máy móc từng đoạn. Phân tích theo độ quan trọng và cấu trúc logic.
2. Không tối ưu số lượng tài liệu đã đọc hoặc đã lưu. Tối ưu khả năng hiểu, nhớ lại, liên kết và sử dụng kiến thức đúng lúc.
3. Nếu tài liệu về tâm lý, phát triển bản thân, kỹ năng hoặc tư duy, PHẢI xây dựng phần "TỪ ĐIỀU MÌNH ĐỌC ĐẾN ĐIỀU MÌNH LÀM" với chỉ 1 hành động quan trọng nhất (không tạo hàng loạt nhiệm vụ gây áp lực).
4. Tìm liên kết chéo với các tài liệu đã có trong kho cá nhân của người dùng (nếu có). Chỉ tạo liên kết có cơ sở, chỉ rõ điểm chung, vì sao hữu ích, giới hạn của phép so sánh và câu hỏi/ứng dụng mới sinh ra. Nếu chưa thể xác nhận chắc chắn, đánh dấu là giả thuyết.
5. TUYỆT ĐỐI bám sát VĂN BẢN NGUỒN được cung cấp. Không tự ý thêm thông tin, số liệu hoặc trích dẫn không có căn cứ trong văn bản. Phân biệt rõ ràng nội dung/dữ kiện từ nguồn (provenanceQuotes nguyên văn, facts) với nhận định, giả thuyết hoặc suy luận do AI tạo ra (opinions, hypotheses, inferences).

Hãy trả về DUY NHẤT một chuỗi JSON hợp lệ theo đúng cấu trúc sau (không kèm markdown format ngoài JSON):
{
  "title": "Tiêu đề chuẩn xác và súc tích của tài liệu",
  "author": "Tác giả hoặc nguồn nếu có trong văn bản (hoặc 'Chưa xác định')",
  "domain": "Một trong các lĩnh vực: 'Tâm lý & Hành vi' | 'Tư duy hệ thống & Trí tuệ' | 'Kinh tế & Ra quyết định' | 'Công nghệ & AI' | 'Sức khỏe & Khoa học' | 'Giao tiếp & Đạo đức' | 'Quản trị & Năng suất'",
  "purpose": "Một trong: 'Ứng dụng thực tế' | 'Nghiên cứu sâu' | 'Đổi mới tư duy' | 'Tham khảo nhanh'",
  "complexity": "Một trong: 'Cơ bản' | 'Trung bình' | 'Chuyên sâu'",
  "estimatedReadingTimeMinutes": 5,
  "level1": {
    "mainThesis": "Luận điểm quan trọng nhất của toàn bộ tài liệu (1-2 câu súc tích)",
    "whyItMatters": "Tại sao điều này đáng quan tâm đối với người học/người hành động?",
    "shouldReadDeepOrSkip": "Một trong: 'Đáng đọc sâu' | 'Nên lướt qua' | 'Chỉ đọc khi cần áp dụng' | 'Có thể bỏ qua'",
    "recommendationReason": "Lý do vì sao nên đọc sâu hay bỏ qua tài liệu này",
    "singleTakeaway": "Nếu chỉ nhớ DUY NHẤT một điều trong đầu, đó là điều gì?"
  },
  "level2": {
    "coreSummary": "Tóm tắt cốt lõi cô đọng trong 2-3 đoạn ngắn mạch lạc",
    "keyPoints": [
      {
        "title": "Tên luận điểm",
        "explanation": "Nội dung giải thích cụ thể",
        "reasoning": "Lập luận hoặc logic dẫn đến kết luận này"
      }
    ],
    "conceptsAndPrinciples": [
      {
        "term": "Thuật ngữ / Khái niệm / Nguyên lý",
        "definition": "Định nghĩa chính xác, dễ hiểu",
        "example": "Ví dụ minh họa thực tế"
      }
    ],
    "boundaryConditions": [
      "Điều kiện khiến quy tắc hoặc phương pháp này đúng, và khi nào nó KHÔNG CÒN ĐÚNG"
    ],
    "commonMisconceptions": [
      "Những hiểu lầm phổ biến mà người đọc dễ mắc phải khi tiếp cận vấn đề này"
    ],
    "whatCanBeSkipped": [
      "Những chi tiết phụ, số liệu phụ hoặc giai thoại có thể lướt qua ở lần đọc đầu"
    ]
  },
  "level3": {
    "argumentAnalysis": "Phân tích cấu trúc lập luận, bằng chứng thực nghiệm và các giả định ngầm của tác giả",
    "simpleExplanations": [
      {
        "concept": "Tên khái niệm khó",
        "plainLanguage": "Giải thích theo phương pháp Feynman bằng ngôn từ thông thường của học sinh cấp 2",
        "analogy": "Phép ẩn dụ trực quan, sống động"
      }
    ],
    "epistemicDistinctions": {
      "facts": ["Dữ kiện khách quan đã được chứng minh hoặc số liệu thực tế"],
      "opinions": ["Ý kiến, quan điểm chủ quan của tác giả"],
      "hypotheses": ["Giả thuyết cần thêm nghiên cứu hoặc kiểm chứng"],
      "inferences": ["Suy luận hoặc kết luận logic được rút ra"]
    },
    "noveltyVsPriorKnowledge": "Điểm mới mẻ, độc đáo so với hiểu biết thông thường hoặc lý thuyết truyền thống",
    "verificationQuestions": [
      "Câu hỏi giúp người đọc tự kiểm tra xem mình có thực sự hiểu bản chất hay chỉ mới nhớ mặt chữ"
    ]
  },
  "actionPlan": {
    "corePerspective": "Tôi đang học được điều gì về cuộc sống, công việc hoặc cách tư duy?",
    "practicalSignificance": "Điều đó giúp tôi nhận ra điều gì về hành vi của chính mình?",
    "triggerSituation": "Tình huống kích hoạt cụ thể trong đời sống (Ví dụ: 'Khi bắt đầu một cuộc họp căng thẳng', 'Khi muốn trì hoãn việc khó')",
    "concreteAction": "Hành động cụ thể có thể quan sát được (Quan sát được từ bên ngoài, rõ ràng)",
    "microVersion": "Phiên bản tối thiểu nếu bận hoặc thiếu động lực (chỉ mất 1–5 phút)",
    "verificationSign": "Làm thế nào để biết tôi đã thật sự áp dụng thành công trong ngày?",
    "reflectionPrompt": "Câu hỏi tự đánh giá sau khi thực hiện: Điều gì hiệu quả, điều gì chưa hiệu quả?"
  },
  "recallCards": [
    {
      "type": "main_idea",
      "question": "Câu hỏi kiểm tra luận điểm cốt lõi (không nhìn đáp án)",
      "guidanceHint": "Gợi ý định hướng suy nghĩ",
      "expectedAnswer": "Câu trả lời cô đọng, chuẩn xác"
    },
    {
      "type": "principle",
      "question": "Câu hỏi giải thích nguyên lý hoặc cơ chế vận hành theo ngôn từ của bạn",
      "guidanceHint": "Gợi ý nguyên lý",
      "expectedAnswer": "Bản chất nguyên lý cần nắm"
    },
    {
      "type": "scenario",
      "question": "Câu hỏi tình huống thực tế: Đặt bạn vào một hoàn cảnh và hỏi bạn sẽ áp dụng kiến thức này ra sao?",
      "guidanceHint": "Gợi ý cách liên hệ tình huống",
      "expectedAnswer": "Cách giải quyết dựa trên kiến thức"
    },
    {
      "type": "critical",
      "question": "Câu hỏi phản biện hoặc xác định điều kiện giới hạn của kiến thức này",
      "guidanceHint": "Gợi ý góc nhìn phản biện",
      "expectedAnswer": "Giới hạn hoặc phản biện quan trọng"
    }
  ],
  "provenanceQuotes": [
    {
      "text": "Câu trích dẫn nguyên văn quan trọng nhất từ văn bản nguồn chứng minh cho luận điểm",
      "location": "Vị trí tương đối (Đoạn đầu / Đoạn giữa / Kết luận)",
      "context": "Bối cảnh mà câu này được phát biểu"
    }
  ],
  "potentialLinks": [
    {
      "targetExistingId": "ID tài liệu đã có nếu khớp, hoặc rỗng ''",
      "targetExistingTitle": "Tiêu đề tài liệu liên quan",
      "relationshipType": "Một trong: 'Tương đồng' | 'Bổ sung' | 'Mâu thuẫn/Phản biện' | 'Nhân quả' | 'Nguyên lý chung - Ca cụ thể' | 'Mô hình tư duy chung' | 'Điều kiện biên'",
      "conceptA": "Khái niệm trong bài viết này",
      "conceptB": "Khái niệm tương ứng trong bài viết kia hoặc trong mô hình liên ngành",
      "commonality": "Bản chất điểm chung hoặc quan hệ logic giữa 2 khái niệm",
      "whyUseful": "Vì sao liên hệ chéo này hữu ích cho tư duy và hành động?",
      "limitation": "Giới hạn của phép liên hệ (tránh ngộ nhận đánh đồng cơ chế khác nhau)",
      "newInsightOrQuestion": "Ứng dụng thực tế mới hoặc câu hỏi mở mới sinh ra từ sự kết hợp này",
      "isHypothesis": true
    }
  ],
  "tags": ["từ khóa 1", "từ khóa 2", "từ khóa 3"]
}`;

      const userPrompt = `TÀI LIỆU CẦN PHÂN TÍCH VÀ ĐƯA VÀO PERSONAL KNOWLEDGE OS:
${payload.title ? `Tiêu đề người dùng cung cấp: ${payload.title}\n` : ''}
${payload.url ? `Nguồn URL: ${payload.url}\n` : ''}
${payload.purpose ? `Mục đích đọc mong muốn: ${payload.purpose}\n` : ''}
${payload.complexityPreference ? `Mức độ phức tạp mong muốn: ${payload.complexityPreference}\n` : ''}

CÁC TÀI LIỆU ĐÃ CÓ TRONG KHO TRI THỨC HIỆN TẠI ĐỂ TÌM LIÊN KẾT LIÊN NGÀNH:
${existingContextStr || '(Hiện chưa có tài liệu nào khác trong kho, hãy đề xuất liên kết với các mô hình tư duy kinh điển như Đòn bẩy, Cân bằng nội môi, Cửa sổ Overton, Hiệu ứng Dunning-Kruger, Đồ thị quên Ebbinghaus, v.v.)'}

NỘI DUNG VĂN BẢN NGUỒN:
${analyzedContent}
`;

      let response;
      try {
        response = await generateContentWithRetry(
          ai,
          {
            model: 'gemini-3.8-flash',
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            config: {
              systemInstruction: systemPrompt,
              responseMimeType: 'application/json',
              temperature: 0.2,
            },
          },
          2,
          serverAbortController.signal
        );
      } catch (geminiErr: any) {
        if (serverAbortController.signal.aborted || res.writableEnded) {
          return true;
        }
        const classified = classifyGeminiError(geminiErr);
        console.error(`[Analyze Document Error] ${classified.errorCode}:`, geminiErr?.message || geminiErr);
        res.statusCode = classified.httpStatus;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            success: false,
            errorCode: classified.errorCode,
            isTransient: classified.isTransient,
            error: classified.userMessage,
          })
        );
        return true;
      }

      if (serverAbortController.signal.aborted || res.writableEnded) {
        return true;
      }

      const responseText = response.text || '{}';
      let parsedData;
      try {
        parsedData = JSON.parse(responseText);
      } catch (e) {
        // Fallback cleanup if response has markdown fences
        const cleaned = responseText.replace(/```json/gi, '').replace(/```/g, '').trim();
        parsedData = JSON.parse(cleaned);
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: true,
          data: parsedData,
          meta: {
            originalCharCount,
            analyzedCharCount,
            maxAiCharLimit: AI_ANALYSIS_CHAR_LIMIT,
            wasTruncatedForAi,
          },
        })
      );
      return true;
    } catch (err: any) {
      if (serverAbortController.signal.aborted || res.writableEnded) {
        return true;
      }
      console.error('Error analyzing document payload:', err);
      const classified = classifyGeminiError(err);
      res.statusCode = classified.httpStatus !== 500 ? classified.httpStatus : 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          errorCode: classified.errorCode || 'PAYLOAD_PROCESSING_ERROR',
          isTransient: classified.isTransient,
          error:
            classified.errorCode !== 'SERVER_ERROR'
              ? classified.userMessage
              : 'Lỗi xử lý nội dung tài liệu. Nội dung của bạn vẫn được giữ lại; vui lòng thử lại sau giây lát.',
        })
      );
      return true;
    } finally {
      res.off('close', handleClientClose);
    }
  }

  // 3. Knowledge Query Assistant endpoint
  if (url === '/api/query-knowledge' && req.method === 'POST') {
    const queryAbortController = new AbortController();
    const handleClientClose = () => {
      if (!res.writableFinished) {
        queryAbortController.abort();
      }
    };
    res.on('close', handleClientClose);

    try {
      let bodyPayload: {
        query: string;
        knowledgeContext: Array<{
          title: string;
          domain: string;
          mainThesis: string;
          coreSummary: string;
          concepts: string[];
          action: string;
          quotes: string[];
        }>;
      };
      try {
        bodyPayload = await parseJsonBody(req, {
          maxBytes: ROUTE_BODY_LIMITS.queryKnowledge,
        });
      } catch (parseErr: any) {
        sendBodyParseErrorResponse(res, parseErr);
        return true;
      }

      const { query, knowledgeContext } = bodyPayload;

      if (!query?.trim()) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            success: false,
            errorCode: 'INVALID_INPUT',
            isTransient: false,
            error: 'Câu hỏi không được để trống',
          })
        );
        return true;
      }

      const ai = getGeminiClient();

      const contextText = (Array.isArray(knowledgeContext) ? knowledgeContext : [])
        .map(
          (k, i) =>
            `[TÀI LIỆU ${i + 1}: "${k.title}" - Lĩnh vực: ${k.domain}]
- Luận điểm chính: ${k.mainThesis}
- Tóm tắt cốt lõi: ${k.coreSummary}
- Khái niệm chính: ${k.concepts?.join(', ')}
- Hành động thực tế: ${k.action}
- Trích dẫn nguồn: ${k.quotes?.join(' | ') || 'Không có trích dẫn'}`
        )
        .join('\n\n');

      const systemInstruction = `Bạn là Trợ lý Truy vấn Tri thức chuyên nghiệp trong hệ thống Personal Knowledge OS của người dùng.
Nhiệm vụ của bạn là trả lời câu hỏi của người dùng DỰA CHỦ YẾU trên kho tài liệu cá nhân được cung cấp.

QUY TẮC BẮT BUỘC VỀ NHẬN THỨC VÀ DẪN CHỨNG:
1. Dẫn nguồn cụ thể (tên tài liệu, luận điểm hoặc trích dẫn).
2. Phải phân biệt rõ ràng 4 loại nội dung bằng nhãn trực quan:
   - [Nguồn gốc]: Thông tin được tài liệu trong kho khẳng định trực tiếp kèm tên tài liệu.
   - [AI suy luận]: Kết luận logic hoặc liên kết mở rộng do AI phát hiện.
   - [Ghi chú cá nhân / Hành động]: Các nguyên tắc hoặc hành động mà người dùng đã đề ra.
   - [Cần kiểm chứng / Khoảng trống]: Những điều câu hỏi đề cập nhưng kho tri thức CHƯA có đủ tài liệu để trả lời chắc chắn.
3. Tuyệt đối KHÔNG bịa đặt tài liệu mà người dùng chưa lưu. Nếu người dùng chưa có tài liệu về vấn đề đó, hãy thành thật chỉ ra khoảng trống kiến thức và đề xuất hướng tìm hiểu.
4. Trả lời súc tích, mạch lạc, tôn trọng thời gian của người dùng.`;

      const prompt = `KHO TRI THỨC HIỆN TẠI CỦA NGƯỜI DÙNG:
${contextText || '(Kho tri thức hiện đang trống. Hãy thông báo cho người dùng rằng kho tri thức chưa có tài liệu liên quan và gợi ý cách nạp dữ liệu).'}

CÂU HỎI TRUY VẤN:
"${query}"
`;

      let response;
      try {
        response = await generateContentWithRetry(
          ai,
          {
            model: 'gemini-3.8-flash',
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: {
              systemInstruction,
              temperature: 0.3,
            },
          },
          2,
          queryAbortController.signal
        );
      } catch (geminiErr: any) {
        if (queryAbortController.signal.aborted || res.writableEnded) {
          return true;
        }
        const classified = classifyGeminiError(geminiErr);
        console.error(`[Query Knowledge Error] ${classified.errorCode}:`, geminiErr?.message || geminiErr);
        res.statusCode = classified.httpStatus;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            success: false,
            errorCode: classified.errorCode,
            isTransient: classified.isTransient,
            error: classified.userMessage,
          })
        );
        return true;
      }

      if (queryAbortController.signal.aborted || res.writableEnded) {
        return true;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ success: true, answer: response.text || '' }));
      return true;
    } catch (err: any) {
      if (queryAbortController.signal.aborted || res.writableEnded) {
        return true;
      }
      console.error('Error querying knowledge payload:', err);
      const classified = classifyGeminiError(err);
      res.statusCode = classified.httpStatus !== 500 ? classified.httpStatus : 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          errorCode: classified.errorCode || 'PAYLOAD_QUERY_ERROR',
          isTransient: classified.isTransient,
          error: classified.errorCode !== 'SERVER_ERROR' ? classified.userMessage : 'Lỗi truy vấn tri thức. Vui lòng thử lại sau giây lát.',
        })
      );
      return true;
    } finally {
      res.off('close', handleClientClose);
    }
  }

  return false;
}
