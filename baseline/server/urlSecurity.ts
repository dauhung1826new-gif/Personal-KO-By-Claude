import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import type { Duplex } from 'node:stream';

export interface IpClassification {
  isValid: boolean;
  family: 4 | 6 | 0;
  isPublic: boolean;
  reason?: string;
}

export interface ResolvedIpRecord {
  address: string;
  family: 4 | 6;
}

export type DnsResolverFn = (hostname: string) => Promise<ResolvedIpRecord[]>;

export interface SecureFetchDeps {
  dnsResolver?: DnsResolverFn;
  createConnection?: (
    options: { address: string; family: 4 | 6; port: number; servername?: string },
    onConnect?: () => void
  ) => Duplex;
  timeoutMs?: number;
  maxRedirects?: number;
  maxBodyBytes?: number;
  maxCompressedBytes?: number;
  allowedPorts?: number[];
}

export interface SecureFetchResult {
  finalUrl: string;
  contentType: string;
  mimeType: string;
  statusCode: number;
  bodyText: string;
  byteLength: number;
  redirectCount: number;
}

export class SecureUrlFetchError extends Error {
  public readonly httpStatus: number;
  public readonly errorCode: string;
  public readonly isTransient: boolean;

  constructor(
    errorCode: string,
    message: string,
    httpStatus = 400,
    isTransient = false
  ) {
    super(message);
    this.name = 'SecureUrlFetchError';
    this.errorCode = errorCode;
    this.httpStatus = httpStatus;
    this.isTransient = isTransient;
  }
}

export const DEFAULT_FETCH_TIMEOUT_MS = 12_000;
export const DEFAULT_MAX_REDIRECTS = 3;
export const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB after decompression
export const DEFAULT_MAX_COMPRESSED_BYTES = 4 * 1024 * 1024; // 4 MB raw compressed stream cap
export const DEFAULT_ALLOWED_FETCH_PORTS = [80, 443] as const;

export function resolveAllowedFetchPorts(overridePorts?: number[]): Set<number> {
  if (Array.isArray(overridePorts)) {
    const valid = overridePorts.filter((p) => Number.isInteger(p) && p >= 1 && p <= 65535);
    return new Set(valid);
  }
  const rawEnv = process.env.ALLOWED_FETCH_PORTS;
  if (rawEnv && rawEnv.trim()) {
    const parsed = rawEnv
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((p) => Number.isInteger(p) && p >= 1 && p <= 65535);
    if (parsed.length > 0) {
      return new Set(parsed);
    }
  }
  return new Set(DEFAULT_ALLOWED_FETCH_PORTS);
}

export function getEffectivePort(parsedUrl: URL): number {
  if (parsedUrl.port) {
    return Number(parsedUrl.port);
  }
  return parsedUrl.protocol === 'https:' ? 443 : 80;
}

const ALLOWED_MIME_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'text/plain',
  'text/markdown',
]);

const INTERNAL_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

const INTERNAL_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
  '.arpa',
  '.home.arpa',
];

function stripBrackets(host: string): string {
  if (host.startsWith('[') && host.endsWith(']')) {
    return host.slice(1, -1);
  }
  return host;
}

function parseIpv4ToUint32(ip: string): number | null {
  if (!net.isIPv4(ip)) return null;
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    const oct = Number(part);
    if (!Number.isInteger(oct) || oct < 0 || oct > 255) return null;
    num = (num * 256 + oct) >>> 0;
  }
  return num;
}

function inCidr4(ipNum: number, baseStr: string, prefixLen: number): boolean {
  const baseNum = parseIpv4ToUint32(baseStr);
  if (baseNum === null) return false;
  if (prefixLen === 0) return true;
  const mask = (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipNum & mask) === (baseNum & mask);
}

const BLOCKED_IPV4_CIDRS: Array<[string, number, string]> = [
  ['0.0.0.0', 8, 'unspecified_ipv4'],
  ['10.0.0.0', 8, 'private_ipv4_rfc1918'],
  ['100.64.0.0', 10, 'shared_cgnat_ipv4'],
  ['127.0.0.0', 8, 'loopback_ipv4'],
  ['169.254.0.0', 16, 'link_local_ipv4'],
  ['172.16.0.0', 12, 'private_ipv4_rfc1918'],
  ['192.0.0.0', 24, 'ietf_protocol_assignments_ipv4'],
  ['192.0.2.0', 24, 'documentation_test_net_1_ipv4'],
  ['192.88.99.0', 24, 'deprecated_6to4_relay_ipv4'],
  ['192.168.0.0', 16, 'private_ipv4_rfc1918'],
  ['198.18.0.0', 15, 'benchmarking_ipv4'],
  ['198.51.100.0', 24, 'documentation_test_net_2_ipv4'],
  ['203.0.113.0', 24, 'documentation_test_net_3_ipv4'],
  ['224.0.0.0', 4, 'multicast_ipv4'],
  ['240.0.0.0', 4, 'reserved_or_broadcast_ipv4'],
];

function parseIpv6ToBigInt(rawIp: string): bigint | null {
  if (!net.isIPv6(rawIp)) return null;
  let ip = rawIp.toLowerCase();
  if (ip.includes('%')) return null;

  // Handle embedded dotted-quad IPv4 suffix (e.g. ::ffff:127.0.0.1)
  const lastColon = ip.lastIndexOf(':');
  if (lastColon !== -1 && ip.slice(lastColon + 1).includes('.')) {
    const v4Part = ip.slice(lastColon + 1);
    const v4Num = parseIpv4ToUint32(v4Part);
    if (v4Num === null) return null;
    const hi = ((v4Num >>> 16) & 0xffff).toString(16);
    const lo = (v4Num & 0xffff).toString(16);
    ip = `${ip.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) return null;

  let hextets: string[] = [];
  if (doubleColonParts.length === 2) {
    const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
    const right = doubleColonParts[1] ? doubleColonParts[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    hextets = [...left, ...Array(missing).fill('0'), ...right];
  } else {
    hextets = ip.split(':');
  }

  if (hextets.length !== 8) return null;

  let result = 0n;
  for (const h of hextets) {
    if (!/^[0-9a-f]{1,4}$/i.test(h)) return null;
    const val = BigInt(parseInt(h, 16));
    result = (result << 16n) | val;
  }
  return result;
}

function ipv6Prefix(hexBase: string): bigint {
  const parsed = parseIpv6ToBigInt(hexBase);
  if (parsed === null) {
    throw new Error(`Invalid static IPv6 base: ${hexBase}`);
  }
  return parsed;
}

function inCidr6(addr: bigint, base: bigint, prefixLen: number): boolean {
  if (prefixLen === 0) return true;
  const shift = BigInt(128 - prefixLen);
  return (addr >> shift) === (base >> shift);
}

const IPV6_GLOBAL_UNICAST_BASE = ipv6Prefix('2000::');
const IPV6_V4_COMPAT_BASE = ipv6Prefix('::');
const IPV6_V4_MAPPED_BASE = ipv6Prefix('::ffff:0:0');
const IPV6_V4_TRANSLATED_BASE = ipv6Prefix('::ffff:0:0:0');
const IPV6_NAT64_WELL_KNOWN_BASE = ipv6Prefix('64:ff9b::');
const IPV6_NAT64_LOCAL_BASE = ipv6Prefix('64:ff9b:1::');
const IPV6_DISCARD_BASE = ipv6Prefix('100::');
const IPV6_TEREDO_BASE = ipv6Prefix('2001::');
const IPV6_BENCHMARK_BASE = ipv6Prefix('2001:2::');
const IPV6_ORCHID_V1_BASE = ipv6Prefix('2001:10::');
const IPV6_ORCHID_V2_BASE = ipv6Prefix('2001:20::');
const IPV6_DOC_RFC3849_BASE = ipv6Prefix('2001:db8::');
const IPV6_6TO4_BASE = ipv6Prefix('2002::');
const IPV6_DOC_RFC9637_BASE = ipv6Prefix('3fff::');
const IPV6_ULA_BASE = ipv6Prefix('fc00::');
const IPV6_LINK_LOCAL_BASE = ipv6Prefix('fe80::');
const IPV6_SITE_LOCAL_BASE = ipv6Prefix('fec0::');
const IPV6_MULTICAST_BASE = ipv6Prefix('ff00::');

/**
 * Classifies an IP literal (IPv4 or IPv6, with or without brackets).
 * Fails closed for any non-global, reserved, mapped, or malformed IP.
 */
export function classifyIp(rawIp: string): IpClassification {
  if (!rawIp || typeof rawIp !== 'string') {
    return { isValid: false, family: 0, isPublic: false, reason: 'empty_ip' };
  }

  const trimmed = stripBrackets(rawIp.trim().toLowerCase());
  if (!trimmed || trimmed.includes('%')) {
    return { isValid: false, family: 0, isPublic: false, reason: 'zone_or_empty_ip' };
  }

  const v4Num = parseIpv4ToUint32(trimmed);
  if (v4Num !== null) {
    for (const [base, prefix, reason] of BLOCKED_IPV4_CIDRS) {
      if (inCidr4(v4Num, base, prefix)) {
        return { isValid: true, family: 4, isPublic: false, reason };
      }
    }
    return { isValid: true, family: 4, isPublic: true };
  }

  const v6Num = parseIpv6ToBigInt(trimmed);
  if (v6Num !== null) {
    if (v6Num === 0n) {
      return { isValid: true, family: 6, isPublic: false, reason: 'unspecified_ipv6' };
    }
    if (v6Num === 1n) {
      return { isValid: true, family: 6, isPublic: false, reason: 'loopback_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_V4_MAPPED_BASE, 96)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'ipv4_mapped_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_V4_TRANSLATED_BASE, 96)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'ipv4_translated_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_V4_COMPAT_BASE, 96)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'ipv4_compatible_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_NAT64_WELL_KNOWN_BASE, 96) || inCidr6(v6Num, IPV6_NAT64_LOCAL_BASE, 48)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'nat64_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_DISCARD_BASE, 64)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'discard_only_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_ULA_BASE, 7)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'unique_local_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_LINK_LOCAL_BASE, 10)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'link_local_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_SITE_LOCAL_BASE, 10)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'site_local_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_MULTICAST_BASE, 8)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'multicast_ipv6' };
    }
    // Only Global Unicast 2000::/3 may be public, minus special-use sub-prefixes
    if (!inCidr6(v6Num, IPV6_GLOBAL_UNICAST_BASE, 3)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'non_global_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_TEREDO_BASE, 32)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'teredo_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_BENCHMARK_BASE, 48)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'benchmarking_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_ORCHID_V1_BASE, 28) || inCidr6(v6Num, IPV6_ORCHID_V2_BASE, 28)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'orchid_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_DOC_RFC3849_BASE, 32) || inCidr6(v6Num, IPV6_DOC_RFC9637_BASE, 20)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'documentation_ipv6' };
    }
    if (inCidr6(v6Num, IPV6_6TO4_BASE, 16)) {
      return { isValid: true, family: 6, isPublic: false, reason: 'deprecated_6to4_ipv6' };
    }
    return { isValid: true, family: 6, isPublic: true };
  }

  return { isValid: false, family: 0, isPublic: false, reason: 'invalid_ip' };
}

export function isInternalHostname(hostname: string): boolean {
  const clean = stripBrackets(hostname.trim().toLowerCase()).replace(/\.+$/, '');
  if (!clean) return true;
  if (INTERNAL_HOSTNAMES.has(clean)) return true;
  for (const suffix of INTERNAL_HOSTNAME_SUFFIXES) {
    if (clean.endsWith(suffix)) return true;
  }
  // Single-label hostnames without dot (and not IP literal) are internal hostnames
  if (net.isIP(clean) === 0 && !clean.includes('.')) {
    return true;
  }
  return false;
}

export function parseAndValidateUrlStructure(rawUrl: string): URL {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    throw new SecureUrlFetchError('URL_EMPTY', 'Vui lòng cung cấp đường dẫn URL hợp lệ', 400);
  }
  if (trimmed.length > 2048) {
    throw new SecureUrlFetchError('URL_TOO_LONG', 'Đường dẫn URL vượt quá độ dài cho phép', 400);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SecureUrlFetchError('URL_INVALID_FORMAT', 'Đường dẫn URL không đúng định dạng web', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SecureUrlFetchError(
      'URL_UNSUPPORTED_PROTOCOL',
      'Chỉ hỗ trợ giao thức web tiêu chuẩn (http hoặc https)',
      400
    );
  }

  if (parsed.username || parsed.password) {
    throw new SecureUrlFetchError(
      'URL_CREDENTIALS_NOT_ALLOWED',
      'URL không được phép chứa thông tin xác thực (username/password).',
      400
    );
  }

  if (!parsed.hostname) {
    throw new SecureUrlFetchError('URL_INVALID_FORMAT', 'Đường dẫn URL không hợp lệ', 400);
  }

  if (parsed.port === '0') {
    throw new SecureUrlFetchError('URL_INVALID_PORT', 'Cổng kết nối trong URL không hợp lệ.', 400);
  }

  return parsed;
}

export async function defaultDnsResolver(hostname: string): Promise<ResolvedIpRecord[]> {
  const cleanHost = stripBrackets(hostname.trim().toLowerCase()).replace(/\.+$/, '');
  const recordsMap = new Map<string, ResolvedIpRecord>();

  const [v4Res, v6Res, lookupRes] = await Promise.allSettled([
    dns.resolve4(cleanHost),
    dns.resolve6(cleanHost),
    dns.lookup(cleanHost, { all: true }),
  ]);

  if (v4Res.status === 'fulfilled') {
    for (const addr of v4Res.value) {
      recordsMap.set(addr, { address: addr, family: 4 });
    }
  }
  if (v6Res.status === 'fulfilled') {
    for (const addr of v6Res.value) {
      recordsMap.set(addr, { address: addr, family: 6 });
    }
  }
  if (lookupRes.status === 'fulfilled') {
    for (const item of lookupRes.value) {
      const family = item.family === 6 ? 6 : 4;
      recordsMap.set(item.address, { address: item.address, family });
    }
  }

  return Array.from(recordsMap.values());
}

export interface ValidatedHopTarget {
  url: URL;
  connectHost: string;
  servername?: string;
  isIpLiteral: boolean;
  pinnedAddresses: ResolvedIpRecord[];
}

export async function resolveAndValidateTarget(
  parsedUrl: URL,
  dnsResolver: DnsResolverFn = defaultDnsResolver,
  allowedPorts: Set<number> = resolveAllowedFetchPorts()
): Promise<ValidatedHopTarget> {
  const rawHost = parsedUrl.hostname.toLowerCase();
  const bareHost = stripBrackets(rawHost).replace(/\.+$/, '');
  const wasBracketed = rawHost.startsWith('[') && rawHost.endsWith(']');

  if (!bareHost) {
    throw new SecureUrlFetchError('URL_INVALID_FORMAT', 'Tên miền URL không hợp lệ.', 400);
  }

  // If URL host is an IP literal (IPv4, IPv6, bracketed IP, or scoped IP with %)
  if (wasBracketed || bareHost.includes('%') || net.isIP(bareHost) !== 0) {
    const cls = classifyIp(bareHost);
    if (!cls.isValid || !cls.isPublic || cls.family === 0) {
      throw new SecureUrlFetchError(
        'SSRF_BLOCKED',
        'Đường dẫn nội bộ hoặc địa chỉ IP đặc biệt không được phép truy cập vì lý do bảo mật.',
        400
      );
    }
    const effectivePort = getEffectivePort(parsedUrl);
    if (!Number.isInteger(effectivePort) || effectivePort < 1 || !allowedPorts.has(effectivePort)) {
      throw new SecureUrlFetchError(
        'URL_PORT_NOT_ALLOWED',
        `Cổng kết nối (${effectivePort}) không được phép truy cập vì lý do bảo mật (chỉ hỗ trợ cổng web tiêu chuẩn 80 và 443).`,
        400
      );
    }
    return {
      url: parsedUrl,
      connectHost: bareHost,
      servername: undefined, // Never send IP literals as TLS SNI
      isIpLiteral: true,
      pinnedAddresses: [{ address: bareHost, family: cls.family }],
    };
  }

  if (isInternalHostname(bareHost)) {
    throw new SecureUrlFetchError(
      'SSRF_BLOCKED',
      'Đường dẫn nội bộ không được phép truy cập vì lý do bảo mật.',
      400
    );
  }

  const effectivePort = getEffectivePort(parsedUrl);
  if (!Number.isInteger(effectivePort) || effectivePort < 1 || !allowedPorts.has(effectivePort)) {
    throw new SecureUrlFetchError(
      'URL_PORT_NOT_ALLOWED',
      `Cổng kết nối (${effectivePort}) không được phép truy cập vì lý do bảo mật (chỉ hỗ trợ cổng web tiêu chuẩn 80 và 443).`,
      400
    );
  }

  let resolved: ResolvedIpRecord[];
  try {
    resolved = await dnsResolver(bareHost);
  } catch {
    throw new SecureUrlFetchError(
      'URL_DNS_FAILED',
      'Không thể phân giải tên miền trang web (DNS). Vui lòng kiểm tra lại đường dẫn hoặc sao chép nội dung vào mục "Dán văn bản".',
      400
    );
  }

  if (!Array.isArray(resolved) || resolved.length === 0) {
    throw new SecureUrlFetchError(
      'URL_DNS_FAILED',
      'Tên miền không có bản ghi địa chỉ công khai hợp lệ. Vui lòng kiểm tra lại đường dẫn.',
      400
    );
  }

  // Deduplicate and verify EVERY single resolved IP
  const uniqueMap = new Map<string, ResolvedIpRecord>();
  for (const rec of resolved) {
    const cls = classifyIp(rec.address);
    if (!cls.isValid || !cls.isPublic || cls.family === 0) {
      throw new SecureUrlFetchError(
        'SSRF_BLOCKED',
        'Tên miền trỏ đến địa chỉ mạng nội bộ hoặc dải IP bị hạn chế và không được phép truy cập vì lý do bảo mật.',
        400
      );
    }
    uniqueMap.set(rec.address, { address: rec.address, family: cls.family });
  }

  const pinnedAddresses = Array.from(uniqueMap.values());
  // Prefer IPv4 first when both IPv4 & IPv6 are public for reliable dual-stack ordering
  pinnedAddresses.sort((a, b) => a.family - b.family);

  return {
    url: parsedUrl,
    connectHost: bareHost,
    servername: bareHost,
    isIpLiteral: false,
    pinnedAddresses,
  };
}

function normalizeUrlForLoopDetection(u: URL): string {
  const copy = new URL(u.toString());
  copy.hash = '';
  return copy.toString();
}

function parseContentTypeMime(headerValue: string | string[] | undefined): {
  raw: string;
  mimeType: string;
} {
  const raw = Array.isArray(headerValue) ? headerValue[0] || '' : headerValue || '';
  const mimeType = raw.split(';')[0].trim().toLowerCase();
  return { raw, mimeType };
}

function mapNetworkErrorToFriendlyMessage(err: any): {
  errorCode: string;
  httpStatus: number;
  message: string;
} {
  if (err instanceof SecureUrlFetchError) {
    return {
      errorCode: err.errorCode,
      httpStatus: err.httpStatus,
      message: err.message,
    };
  }
  const code = String(err?.code || '');
  const msg = String(err?.message || '');

  if (code === 'ERR_TLS_CERT_ALTNAME_INVALID' || code.includes('CERT') || code.includes('TLS')) {
    return {
      errorCode: 'URL_TLS_ERROR',
      httpStatus: 200,
      message:
        'Chứng chỉ bảo mật TLS/HTTPS của trang web không hợp lệ hoặc không khớp tên miền. Vui lòng kiểm tra lại đường dẫn hoặc sao chép nội dung vào mục "Dán văn bản".',
    };
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return {
      errorCode: 'URL_DNS_FAILED',
      httpStatus: 400,
      message:
        'Không thể phân giải tên miền trang web (DNS). Vui lòng kiểm tra lại đường dẫn hoặc sao chép nội dung vào mục "Dán văn bản".',
    };
  }
  if (msg.includes('SSRF_BLOCKED')) {
    return {
      errorCode: 'SSRF_BLOCKED',
      httpStatus: 400,
      message: 'Đường dẫn hoặc địa chỉ đích nội bộ không được phép truy cập vì lý do bảo mật.',
    };
  }
  return {
    errorCode: 'URL_NETWORK_ERROR',
    httpStatus: 200,
    message:
      'Không thể kết nối đến máy chủ web đích. Trang có thể đang ngoại tuyến hoặc chặn kết nối từ máy chủ. Bạn vui lòng sao chép nội dung bài viết và chuyển sang mục "Dán văn bản".',
  };
}

interface SingleHopResponse {
  statusCode: number;
  statusMessage: string;
  headers: http.IncomingHttpHeaders;
  bodyBuffer?: Buffer;
}

async function performSinglePinnedRequest(
  target: ValidatedHopTarget,
  remainingTimeMs: number,
  abortSignal: AbortSignal | undefined,
  maxBodyBytes: number,
  maxCompressedBytes: number,
  deps: SecureFetchDeps
): Promise<SingleHopResponse> {
  if (abortSignal?.aborted) {
    throw new SecureUrlFetchError('URL_CLIENT_ABORTED', 'Yêu cầu tải trang web đã bị hủy.', 499);
  }
  if (remainingTimeMs <= 0) {
    throw new SecureUrlFetchError(
      'URL_TIMEOUT_OR_ABORT',
      'Quá thời gian tải trang web (>12 giây). Trang phản hồi chậm hoặc đang chặn kết nối tự động từ máy chủ. Bạn vui lòng sao chép nội dung bài viết và chuyển sang mục "Dán văn bản".',
      408
    );
  }

  return new Promise<SingleHopResponse>((resolve, reject) => {
    const isHttps = target.url.protocol === 'https:';
    const port = target.url.port ? Number(target.url.port) : isHttps ? 443 : 80;
    const reqPath = (target.url.pathname || '/') + (target.url.search || '');
    const pinned = target.pinnedAddresses;
    let settled = false;
    let activeReq: http.ClientRequest | null = null;
    let activeRes: http.IncomingMessage | null = null;
    let activeDecompress: Duplex | null = null;
    let timeoutTimer: NodeJS.Timeout | null = null;

    let activeAgent: http.Agent | https.Agent | null = null;

    const cleanup = () => {
      if (timeoutTimer) {
        clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      if (abortSignal) {
        abortSignal.removeEventListener('abort', onExternalAbort);
      }
      if (activeAgent) {
        try {
          activeAgent.destroy();
        } catch {
          // ignore
        }
        activeAgent = null;
      }
    };

    const destroyStreams = () => {
      try {
        activeDecompress?.destroy();
      } catch {
        // ignore
      }
      try {
        activeRes?.destroy();
      } catch {
        // ignore
      }
      try {
        activeReq?.destroy();
      } catch {
        // ignore
      }
    };

    const failWith = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      destroyStreams();
      reject(err);
    };

    const finishWith = (resData: SingleHopResponse) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(resData);
    };

    const onExternalAbort = () => {
      const reason = (abortSignal as any)?.reason;
      if (reason instanceof SecureUrlFetchError) {
        failWith(reason);
      } else {
        failWith(
          new SecureUrlFetchError('URL_CLIENT_ABORTED', 'Yêu cầu tải trang web đã bị hủy.', 499)
        );
      }
    };

    if (abortSignal) {
      abortSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    timeoutTimer = setTimeout(() => {
      failWith(
        new SecureUrlFetchError(
          'URL_TIMEOUT_OR_ABORT',
          'Quá thời gian tải trang web (>12 giây). Trang phản hồi chậm hoặc đang chặn kết nối tự động từ máy chủ. Bạn vui lòng sao chép nội dung bài viết và chuyển sang mục "Dán văn bản".',
          408
        )
      );
    }, remainingTimeMs);

    // Pinned lookup strictly returns the pre-validated IP(s) without issuing any second DNS query
    const pinnedLookup = (
      _hostname: string,
      opts: any,
      cb: (err: NodeJS.ErrnoException | null, address: any, family?: number) => void
    ) => {
      if (opts && opts.all) {
        cb(
          null,
          pinned.map((p) => ({ address: p.address, family: p.family }))
        );
      } else {
        cb(null, pinned[0].address, pinned[0].family);
      }
    };

    const transport = isHttps ? https : http;

    if (deps.createConnection) {
      activeAgent = isHttps
        ? new https.Agent({ keepAlive: false })
        : new http.Agent({ keepAlive: false });
      (activeAgent as any).createConnection = (_opts: any, onSocketCb?: any) => {
        return deps.createConnection!(
          {
            address: pinned[0].address,
            family: pinned[0].family,
            port,
            servername: target.servername,
          },
          onSocketCb
        );
      };
    }

    const requestOptions: https.RequestOptions = {
      protocol: target.url.protocol,
      hostname: target.connectHost,
      port,
      path: reqPath,
      method: 'GET',
      agent: activeAgent ?? false,
      rejectUnauthorized: true,
      servername: target.servername,
      lookup: pinnedLookup as any,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        'Accept-Language': 'vi,en-US;q=0.9,en;q=0.8',
        'Accept-Encoding': 'gzip, deflate, br',
      },
    };
    activeReq = transport.request(requestOptions, (res) => {
      activeRes = res;
      const statusCode = res.statusCode || 0;
      const statusMessage = res.statusMessage || '';
      const headers = res.headers;

      // For redirects, immediately destroy body stream and return headers for manual hop validation
      if (statusCode >= 300 && statusCode < 400 && headers.location) {
        res.destroy();
        finishWith({ statusCode, statusMessage, headers });
        return;
      }

      // Check upstream HTTP error statuses early without downloading large error bodies
      if (statusCode < 200 || statusCode >= 300) {
        res.destroy();
        finishWith({ statusCode, statusMessage, headers });
        return;
      }

      // Enforce allowed Content-Type (HTML / XHTML / plain text / markdown only)
      const { mimeType } = parseContentTypeMime(headers['content-type']);
      if (!mimeType || !ALLOWED_MIME_TYPES.has(mimeType)) {
        failWith(
          new SecureUrlFetchError(
            'URL_UNSUPPORTED_CONTENT_TYPE',
            `Định dạng nội dung không được hỗ trợ (${mimeType || 'không xác định'}). Hệ thống chỉ hỗ trợ trang web HTML hoặc văn bản thuần (text/plain).`,
            415
          )
        );
        return;
      }

      // Fast pre-check on Content-Length header (never trusted alone; stream cap still runs below)
      const contentLengthHeader = headers['content-length'];
      const contentEncodingRaw = Array.isArray(headers['content-encoding'])
        ? headers['content-encoding'][0]
        : headers['content-encoding'];
      const encoding = (contentEncodingRaw || '').trim().toLowerCase();

      if (contentLengthHeader) {
        const declaredLen = Number(Array.isArray(contentLengthHeader) ? contentLengthHeader[0] : contentLengthHeader);
        const capForHeader = encoding && encoding !== 'identity' ? maxCompressedBytes : maxBodyBytes;
        if (Number.isFinite(declaredLen) && declaredLen > capForHeader) {
          failWith(
            new SecureUrlFetchError(
              'URL_BODY_TOO_LARGE',
              'Nội dung trang web vượt quá giới hạn dung lượng cho phép (tối đa 2 MB). Vui lòng sao chép đoạn nội dung cần thiết và chuyển sang mục "Dán văn bản".',
              413
            )
          );
          return;
        }
      }

      // Select decompressor matching Content-Encoding
      let readerStream: NodeJS.ReadableStream = res;
      if (encoding && encoding !== 'identity') {
        if (encoding === 'gzip' || encoding === 'x-gzip') {
          activeDecompress = zlib.createGunzip();
        } else if (encoding === 'deflate') {
          activeDecompress = zlib.createInflate();
        } else if (encoding === 'br') {
          activeDecompress = zlib.createBrotliDecompress();
        } else {
          failWith(
            new SecureUrlFetchError(
              'URL_UNSUPPORTED_ENCODING',
              'Định dạng nén phản hồi của trang web không được hỗ trợ.',
              415
            )
          );
          return;
        }

        let compressedBytes = 0;
        res.on('data', (rawChunk: Buffer) => {
          compressedBytes += rawChunk.length;
          if (compressedBytes > maxCompressedBytes) {
            failWith(
              new SecureUrlFetchError(
                'URL_BODY_TOO_LARGE',
                'Nội dung trang web vượt quá giới hạn dung lượng cho phép (tối đa 2 MB). Vui lòng sao chép đoạn nội dung cần thiết và chuyển sang mục "Dán văn bản".',
                413
              )
            );
          }
        });
        res.on('error', (err) => failWith(err));
        activeDecompress.on('error', () => {
          failWith(
            new SecureUrlFetchError(
              'URL_DECOMPRESS_ERROR',
              'Không thể giải nén nội dung phản hồi từ trang web.',
              200
            )
          );
        });
        res.pipe(activeDecompress);
        readerStream = activeDecompress;
      } else {
        res.on('error', (err) => failWith(err));
      }

      const chunks: Buffer[] = [];
      let totalDecodedBytes = 0;

      readerStream.on('data', (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalDecodedBytes += buf.length;
        if (totalDecodedBytes > maxBodyBytes) {
          failWith(
            new SecureUrlFetchError(
              'URL_BODY_TOO_LARGE',
              'Nội dung trang web vượt quá giới hạn dung lượng cho phép (tối đa 2 MB). Vui lòng sao chép đoạn nội dung cần thiết và chuyển sang mục "Dán văn bản".',
              413
            )
          );
          return;
        }
        chunks.push(buf);
      });

      readerStream.on('end', () => {
        if (settled) return;
        const bodyBuffer = Buffer.concat(chunks, totalDecodedBytes);
        finishWith({
          statusCode,
          statusMessage,
          headers,
          bodyBuffer,
        });
      });

      readerStream.on('error', (err) => failWith(err));
    });

    // Defense-in-depth: verify real OS socket remoteAddress before reading data
    if (!deps.createConnection) {
      activeReq.on('socket', (socket) => {
        const verifyRemote = () => {
          const remoteAddr = socket.remoteAddress;
          if (remoteAddr) {
            const cls = classifyIp(remoteAddr);
            if (!cls.isValid || !cls.isPublic) {
              failWith(
                new SecureUrlFetchError(
                  'SSRF_BLOCKED',
                  'Đường dẫn nội bộ hoặc địa chỉ IP đặc biệt không được phép truy cập vì lý do bảo mật.',
                  400
                )
              );
            }
          }
        };
        if (socket.remoteAddress) {
          verifyRemote();
        } else {
          socket.once('connect', verifyRemote);
        }
      });
    }

    activeReq.on('error', (err) => {
      const mapped = mapNetworkErrorToFriendlyMessage(err);
      failWith(new SecureUrlFetchError(mapped.errorCode, mapped.message, mapped.httpStatus));
    });

    activeReq.end();
  });
}

export async function secureFetchUrl(
  rawUrl: string,
  options: {
    signal?: AbortSignal;
    deps?: SecureFetchDeps;
  } = {}
): Promise<SecureFetchResult> {
  const deps = options.deps || {};
  const dnsResolver = deps.dnsResolver || defaultDnsResolver;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const maxRedirects = deps.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const maxBodyBytes = deps.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const maxCompressedBytes = deps.maxCompressedBytes ?? DEFAULT_MAX_COMPRESSED_BYTES;
  const allowedPorts = resolveAllowedFetchPorts(deps.allowedPorts);

  const deadlineAt = Date.now() + timeoutMs;

  let currentUrl = parseAndValidateUrlStructure(rawUrl);
  const visitedUrls = new Set<string>([normalizeUrlForLoopDetection(currentUrl)]);
  let redirectCount = 0;

  while (true) {
    if (options.signal?.aborted) {
      throw new SecureUrlFetchError('URL_CLIENT_ABORTED', 'Yêu cầu tải trang web đã bị hủy.', 499);
    }

    const validatedTarget = await resolveAndValidateTarget(currentUrl, dnsResolver, allowedPorts);
    const remainingMs = deadlineAt - Date.now();
    const res = await performSinglePinnedRequest(
      validatedTarget,
      remainingMs,
      options.signal,
      maxBodyBytes,
      maxCompressedBytes,
      deps
    );

    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      if (redirectCount >= maxRedirects) {
        throw new SecureUrlFetchError(
          'URL_TOO_MANY_REDIRECTS',
          `Trang web chuyển hướng quá nhiều lần (tối đa ${maxRedirects} lần).`,
          400
        );
      }

      const rawLocation = Array.isArray(res.headers.location)
        ? res.headers.location[0]
        : res.headers.location;
      if (!rawLocation || !rawLocation.trim()) {
        throw new SecureUrlFetchError(
          'URL_REDIRECT_INVALID',
          'Trang web trả về chuyển hướng không hợp lệ.',
          400
        );
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(rawLocation.trim(), currentUrl);
      } catch {
        throw new SecureUrlFetchError(
          'URL_REDIRECT_INVALID',
          'Đường dẫn chuyển hướng từ trang web không hợp lệ.',
          400
        );
      }

      // Validate protocol & credentials of redirect target
      parseAndValidateUrlStructure(nextUrl.toString());

      const normalizedNext = normalizeUrlForLoopDetection(nextUrl);
      if (visitedUrls.has(normalizedNext)) {
        throw new SecureUrlFetchError(
          'URL_REDIRECT_LOOP',
          'Phát hiện vòng lặp chuyển hướng URL. Không thể tải trang web này.',
          400
        );
      }
      visitedUrls.add(normalizedNext);
      currentUrl = nextUrl;
      redirectCount += 1;
      continue;
    }

    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new SecureUrlFetchError(
        'URL_HTTP_ERROR',
        `Không thể tải trang web (Mã phản hồi HTTP ${res.statusCode}${res.statusMessage ? `: ${res.statusMessage}` : ''}). Trang có thể yêu cầu đăng nhập, chặn bot hoặc nằm sau tường lửa. Bạn vui lòng sao chép nội dung bài viết và chuyển sang mục "Dán văn bản".`,
        200
      );
    }

    const { raw, mimeType } = parseContentTypeMime(res.headers['content-type']);
    const bodyBuffer = res.bodyBuffer || Buffer.alloc(0);

    return {
      finalUrl: currentUrl.toString(),
      contentType: raw,
      mimeType,
      statusCode: res.statusCode,
      bodyText: bodyBuffer.toString('utf8'),
      byteLength: bodyBuffer.length,
      redirectCount,
    };
  }
}
