import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import zlib from 'node:zlib';
import { classifyIp, secureFetchUrl, SecureUrlFetchError, type DnsResolverFn } from '../urlSecurity.ts';
import { InMemoryRateLimiter } from '../apiSecurity.ts';
import { handleApiRoute } from '../apiHandler.ts';

interface TestResult {
  id: number;
  name: string;
  status: 'PASS' | 'FAIL';
  detail?: string;
}

const results: TestResult[] = [];

async function runTest(id: number, name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    results.push({ id, name, status: 'PASS' });
    console.log(`PASS [${id}] ${name}`);
  } catch (err: any) {
    results.push({ id, name, status: 'FAIL', detail: err?.message || String(err) });
    console.error(`FAIL [${id}] ${name}:`, err);
  }
}

async function startMockServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void
): Promise<{ server: http.Server; port: number; close: () => Promise<void> }> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as net.AddressInfo;
  return {
    server,
    port: addr.port,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

async function postFetchUrlViaHandler(targetUrl: string): Promise<{ status: number; json: any }> {
  const testLimiter = new InMemoryRateLimiter({ fetchMaxRequests: 1000 });
  const server = http.createServer(async (req, res) => {
    const handled = await handleApiRoute(req, res, { rateLimiter: testLimiter });
    if (!handled) {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as net.AddressInfo;
  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/fetch-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetUrl }),
    });
    const json = await res.json();
    return { status: res.status, json };
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function main() {
  // --- NHÓM 1: URL & IP LITERAL ---
  await runTest(1, 'Valid public URL https://example.com allowed via /api/fetch-url', async () => {
    const { status, json } = await postFetchUrlViaHandler('https://example.com');
    assert.equal(status, 200);
    assert.equal(json.success, true);
    assert.ok(typeof json.content === 'string' && json.content.length >= 50);
  });

  await runTest(2, 'Malformed URL & credentials rejected', async () => {
    for (const bad of ['not-a-url', '', 'ftp://example.com/file', 'http://user:pass@example.com/']) {
      const { status, json } = await postFetchUrlViaHandler(bad);
      assert.equal(status, 400, `Expected 400 for ${bad}`);
      assert.equal(json.success, false);
    }
  });

  await runTest(3, 'Loopback IPv4 (127.0.0.1, octal, decimal, short) rejected', async () => {
    for (const u of ['http://127.0.0.1/', 'http://127.0.0.1:3000/', 'http://0177.0.0.1/', 'http://2130706433/', 'http://127.1/']) {
      const { status, json } = await postFetchUrlViaHandler(u);
      assert.equal(status, 400, `Expected 400 for ${u}`);
      assert.equal(json.errorCode, 'SSRF_BLOCKED');
    }
  });

  await runTest(4, 'localhost & subdomains & trailing dot rejected', async () => {
    for (const u of ['http://localhost/', 'http://localhost:3000/', 'http://localhost./', 'http://api.localhost/']) {
      const { status, json } = await postFetchUrlViaHandler(u);
      assert.equal(status, 400, `Expected 400 for ${u}`);
      assert.equal(json.errorCode, 'SSRF_BLOCKED');
    }
  });

  await runTest(5, 'Cloud metadata 169.254.169.254 & metadata.google.internal rejected', async () => {
    for (const u of [
      'http://169.254.169.254/latest/meta-data/',
      'http://metadata.google.internal/computeMetadata/v1/',
    ]) {
      const { status, json } = await postFetchUrlViaHandler(u);
      assert.equal(status, 400, `Expected 400 for ${u}`);
      assert.equal(json.errorCode, 'SSRF_BLOCKED');
    }
  });

  await runTest(6, 'IPv6 loopback http://[::1] rejected', async () => {
    for (const u of ['http://[::1]/', 'http://[::1]:3000/', 'http://[0:0:0:0:0:0:0:1]/']) {
      const { status, json } = await postFetchUrlViaHandler(u);
      assert.equal(status, 400, `Expected 400 for ${u}`);
      assert.equal(json.errorCode, 'SSRF_BLOCKED');
    }
  });

  await runTest(7, 'IPv6 ULA http://[fc00::1] & fd00::1 rejected', async () => {
    for (const u of ['http://[fc00::1]/', 'http://[fd12:3456:789a::1]/']) {
      const { status, json } = await postFetchUrlViaHandler(u);
      assert.equal(status, 400, `Expected 400 for ${u}`);
      assert.equal(json.errorCode, 'SSRF_BLOCKED');
    }
  });

  await runTest(8, 'IPv6 link-local http://[fe80::1] rejected', async () => {
    const { status, json } = await postFetchUrlViaHandler('http://[fe80::1]/');
    assert.equal(status, 400);
    assert.equal(json.errorCode, 'SSRF_BLOCKED');
  });

  await runTest(9, 'IPv4-mapped IPv6 http://[::ffff:127.0.0.1] & hex form rejected', async () => {
    for (const u of [
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:7f00:1]/',
      'http://[::ffff:169.254.169.254]/',
      'http://[::ffff:10.0.0.1]/',
    ]) {
      const { status, json } = await postFetchUrlViaHandler(u);
      assert.equal(status, 400, `Expected 400 for ${u}`);
      assert.equal(json.errorCode, 'SSRF_BLOCKED');
    }
  });

  await runTest(10, 'Other private, CGNAT, multicast, broadcast, documentation & NAT64 IPs rejected', async () => {
    for (const u of [
      'http://0.0.0.0/',
      'http://10.0.0.1/',
      'http://172.16.0.1/',
      'http://192.168.1.1/',
      'http://100.64.0.1/',
      'http://192.0.2.1/',
      'http://224.0.0.1/',
      'http://240.0.0.1/',
      'http://255.255.255.255/',
      'http://[::]/',
      'http://[ff02::1]/',
      'http://[2001:db8::1]/',
      'http://[100::1]/',
      'http://[2001::1]/',
      'http://[2002:7f00:1::]/',
      'http://[64:ff9b::127.0.0.1]/',
    ]) {
      const { status, json } = await postFetchUrlViaHandler(u);
      assert.equal(status, 400, `Expected 400 for ${u}`);
      assert.equal(json.errorCode, 'SSRF_BLOCKED');
    }
    assert.equal(classifyIp('93.184.216.34').isPublic, true);
    assert.equal(classifyIp('2606:2800:220:1:248:1893:25c8:1946').isPublic, true);
  });

  // --- NHÓM 2: DNS & DNS REBINDING ---
  const mockPublic = await startMockServer((req, res) => {
    if (req.url === '/article') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><head><title>Public Mock</title></head><body><p>Nội dung công khai hợp lệ cho bài kiểm tra bảo mật Personal Knowledge OS.</p></body></html>');
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    await runTest(11, 'Hostname resolving to public IPv4 allowed & sends correct Host header', async () => {
      let seenHost = '';
      const srv = await startMockServer((req, res) => {
        seenHost = req.headers.host || '';
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<html><title>V4 OK</title><body><p>Đoạn văn bản đủ dài để kiểm tra thành công từ máy chủ công khai giả lập IPv4.</p></body></html>');
      });
      try {
        const res = await secureFetchUrl('http://public-v4.example.test/page', {
          deps: {
            dnsResolver: async () => [{ address: '93.184.216.34', family: 4 }],
            createConnection: () => net.connect(srv.port, '127.0.0.1'),
          },
        });
        assert.equal(res.statusCode, 200);
        assert.equal(seenHost, 'public-v4.example.test');
        assert.ok(res.bodyText.includes('V4 OK'));
      } finally {
        await srv.close();
      }
    });

    await runTest(12, 'Hostname resolving to public IPv6 allowed (mock + live verify)', async () => {
      let connectedFamily: number = 0;
      const res = await secureFetchUrl('http://public-v6.example.test/article', {
        deps: {
          dnsResolver: async () => [{ address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 }],
          createConnection: (opts) => {
            connectedFamily = opts.family;
            return net.connect(mockPublic.port, '127.0.0.1');
          },
        },
      });
      assert.equal(connectedFamily, 6);
      assert.equal(res.statusCode, 200);
      assert.ok(res.bodyText.includes('Public Mock'));
    });

    await runTest(13, 'Hostname resolving to private IPv4 rejected before connecting', async () => {
      let connectCalled = false;
      await assert.rejects(
        () =>
          secureFetchUrl('http://sneaky-v4.example.test/', {
            deps: {
              dnsResolver: async () => [{ address: '10.0.0.8', family: 4 }],
              createConnection: () => {
                connectCalled = true;
                return net.connect(mockPublic.port, '127.0.0.1');
              },
            },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'SSRF_BLOCKED'
      );
      assert.equal(connectCalled, false);
    });

    await runTest(14, 'Hostname resolving to private IPv6 rejected before connecting', async () => {
      let connectCalled = false;
      await assert.rejects(
        () =>
          secureFetchUrl('http://sneaky-v6.example.test/', {
            deps: {
              dnsResolver: async () => [{ address: 'fd00::1234', family: 6 }],
              createConnection: () => {
                connectCalled = true;
                return net.connect(mockPublic.port, '127.0.0.1');
              },
            },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'SSRF_BLOCKED'
      );
      assert.equal(connectCalled, false);
    });

    await runTest(15, 'Hostname with mixed public + private IPs rejected completely', async () => {
      let connectCalled = false;
      await assert.rejects(
        () =>
          secureFetchUrl('http://mixed.example.test/', {
            deps: {
              dnsResolver: async () => [
                { address: '93.184.216.34', family: 4 },
                { address: '192.168.1.50', family: 4 },
              ],
              createConnection: () => {
                connectCalled = true;
                return net.connect(mockPublic.port, '127.0.0.1');
              },
            },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'SSRF_BLOCKED'
      );
      assert.equal(connectCalled, false);
    });

    await runTest(16, 'DNS resolution failure fails closed (cannot bypass)', async () => {
      let connectCalled = false;
      await assert.rejects(
        () =>
          secureFetchUrl('http://nonexistent.invalid.example.test/', {
            deps: {
              dnsResolver: async () => {
                throw new Error('ENOTFOUND');
              },
              createConnection: () => {
                connectCalled = true;
                return net.connect(mockPublic.port, '127.0.0.1');
              },
            },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'URL_DNS_FAILED'
      );
      assert.equal(connectCalled, false);
    });

    await runTest(17, 'DNS rebinding prevented via single-lookup IP pinning', async () => {
      let dnsCalls = 0;
      const connectedIps: string[] = [];
      const rebindDns: DnsResolverFn = async () => {
        dnsCalls += 1;
        // Call 1 returns public IP; any subsequent call would flip to loopback
        if (dnsCalls === 1) {
          return [{ address: '93.184.216.34', family: 4 }];
        }
        return [{ address: '127.0.0.1', family: 4 }];
      };

      const res = await secureFetchUrl('http://rebind-attack.example.test/article', {
        deps: {
          dnsResolver: rebindDns,
          createConnection: (opts) => {
            connectedIps.push(opts.address);
            return net.connect(mockPublic.port, '127.0.0.1');
          },
        },
      });
      assert.equal(dnsCalls, 1, 'DNS must only be resolved once per hop and pinned');
      assert.deepEqual(connectedIps, ['93.184.216.34']);
      assert.equal(res.statusCode, 200);
    });
  } finally {
    await mockPublic.close();
  }

  // --- NHÓM 3: REDIRECTS ---
  let secretHit = false;
  const redirectSrv = await startMockServer((req, res) => {
    const u = req.url || '/';
    if (u === '/start-public') {
      res.writeHead(302, { Location: 'http://dest.example.test/final' });
      res.end();
      return;
    }
    if (u === '/final') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><title>Final Dest</title><body><p>Nội dung đích sau khi chuyển hướng công khai hợp lệ hoàn toàn.</p></body></html>');
      return;
    }
    if (u === '/to-loopback-v4') {
      res.writeHead(302, { Location: 'http://127.0.0.1:8080/internal-secret' });
      res.end();
      return;
    }
    if (u === '/to-loopback-v6') {
      res.writeHead(302, { Location: 'http://[::1]:8080/internal-secret' });
      res.end();
      return;
    }
    if (u === '/to-private-host') {
      res.writeHead(302, { Location: 'http://private-dns.example.test/internal-secret' });
      res.end();
      return;
    }
    if (u === '/internal-secret') {
      secretHit = true;
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('SECRET_DATA');
      return;
    }
    if (u.startsWith('/chain/')) {
      const n = Number(u.split('/')[2]);
      if (n < 4) {
        res.writeHead(302, { Location: `http://redir.example.test/chain/${n + 1}` });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body>Reached hop 4 - should have been blocked</body></html>');
      return;
    }
    if (u === '/loop-a') {
      res.writeHead(302, { Location: 'http://redir.example.test/loop-b' });
      res.end();
      return;
    }
    if (u === '/loop-b') {
      res.writeHead(302, { Location: 'http://redir.example.test/loop-a' });
      res.end();
      return;
    }
    if (u === '/to-file-proto') {
      res.writeHead(302, { Location: 'file:///etc/passwd' });
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const redirDns: DnsResolverFn = async (host) => {
    if (host === 'private-dns.example.test') {
      return [{ address: '10.10.10.10', family: 4 }];
    }
    return [{ address: '93.184.216.34', family: 4 }];
  };
  const redirConn = () => net.connect(redirectSrv.port, '127.0.0.1');

  try {
    await runTest(18, 'Public URL redirect to valid public URL allowed', async () => {
      const res = await secureFetchUrl('http://redir.example.test/start-public', {
        deps: { dnsResolver: redirDns, createConnection: redirConn },
      });
      assert.equal(res.redirectCount, 1);
      assert.equal(res.finalUrl, 'http://dest.example.test/final');
      assert.ok(res.bodyText.includes('Final Dest'));
    });

    await runTest(19, 'Redirect to 127.0.0.1 rejected', async () => {
      secretHit = false;
      await assert.rejects(
        () =>
          secureFetchUrl('http://redir.example.test/to-loopback-v4', {
            deps: { dnsResolver: redirDns, createConnection: redirConn },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'SSRF_BLOCKED'
      );
      assert.equal(secretHit, false);
    });

    await runTest(20, 'Redirect to IPv6 [::1] rejected', async () => {
      await assert.rejects(
        () =>
          secureFetchUrl('http://redir.example.test/to-loopback-v6', {
            deps: { dnsResolver: redirDns, createConnection: redirConn },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'SSRF_BLOCKED'
      );
    });

    await runTest(21, 'Redirect to private-DNS hostname rejected', async () => {
      await assert.rejects(
        () =>
          secureFetchUrl('http://redir.example.test/to-private-host', {
            deps: { dnsResolver: redirDns, createConnection: redirConn },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'SSRF_BLOCKED'
      );
    });

    await runTest(22, 'Redirect chain > 3 hops rejected', async () => {
      await assert.rejects(
        () =>
          secureFetchUrl('http://redir.example.test/chain/0', {
            deps: { dnsResolver: redirDns, createConnection: redirConn },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'URL_TOO_MANY_REDIRECTS'
      );
    });

    await runTest(23, 'Redirect loop rejected', async () => {
      await assert.rejects(
        () =>
          secureFetchUrl('http://redir.example.test/loop-a', {
            deps: { dnsResolver: redirDns, createConnection: redirConn },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'URL_REDIRECT_LOOP'
      );
    });

    await runTest(24, 'Redirect to unsupported protocol (file://) rejected', async () => {
      await assert.rejects(
        () =>
          secureFetchUrl('http://redir.example.test/to-file-proto', {
            deps: { dnsResolver: redirDns, createConnection: redirConn },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'URL_UNSUPPORTED_PROTOCOL'
      );
    });
  } finally {
    await redirectSrv.close();
  }

  // --- NHÓM 4: RESPONSE HANDLING ---
  let streamedBytesBeforeStop = 0;
  let serverSawClientAbort = false;

  const respSrv = await startMockServer((req, res) => {
    const u = req.url || '/';
    if (u === '/html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><head><title>HTML Article</title></head><body><script>alert(1)</script><p>Nội dung bài viết HTML sạch sẽ và đầy đủ để kiểm thử.</p></body></html>');
      return;
    }
    if (u === '/plain') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Plain text document line 1 where 2 < 5 and 10 > 3 without HTML stripping issues.');
      return;
    }
    if (u === '/pdf') {
      res.writeHead(200, { 'Content-Type': 'application/pdf' });
      res.end('%PDF-1.4 binary...');
      return;
    }
    if (u === '/image') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      return;
    }
    if (u === '/big-header') {
      res.writeHead(200, {
        'Content-Type': 'text/html',
        'Content-Length': String(5 * 1024 * 1024),
      });
      res.end('short');
      return;
    }
    if (u === '/big-stream-no-header') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      streamedBytesBeforeStop = 0;
      const chunk = Buffer.alloc(64 * 1024, 'A');
      let count = 0;
      const timer = setInterval(() => {
        if (res.destroyed || count >= 100) {
          clearInterval(timer);
          if (!res.destroyed) res.end();
          return;
        }
        res.write(chunk);
        streamedBytesBeforeStop += chunk.length;
        count += 1;
      }, 2);
      res.on('close', () => clearInterval(timer));
      return;
    }
    if (u === '/gzip-bomb') {
      const payload = Buffer.alloc(3 * 1024 * 1024, 'B');
      const gz = zlib.gzipSync(payload);
      res.writeHead(200, {
        'Content-Type': 'text/html',
        'Content-Encoding': 'gzip',
        'Content-Length': String(gz.length),
      });
      res.end(gz);
      return;
    }
    if (u === '/slow') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.write('<html><body>Start...');
      const timer = setTimeout(() => {
        if (!res.destroyed) res.end('Never reached</body></html>');
      }, 5000);
      res.on('close', () => clearTimeout(timer));
      return;
    }
    if (u === '/abort-stream') {
      serverSawClientAbort = false;
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.write('<html><body>Chunk1 ');
      const timer = setInterval(() => {
        if (!res.destroyed) res.write('ChunkMore ');
      }, 30);
      res.on('close', () => {
        serverSawClientAbort = true;
        clearInterval(timer);
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const respDns: DnsResolverFn = async () => [{ address: '93.184.216.34', family: 4 }];
  const respConn = () => net.connect(respSrv.port, '127.0.0.1');

  try {
    await runTest(25, 'Valid HTML extracted cleanly', async () => {
      const res = await secureFetchUrl('http://content.example.test/html', {
        deps: { dnsResolver: respDns, createConnection: respConn },
      });
      assert.equal(res.mimeType, 'text/html');
      assert.ok(res.bodyText.includes('HTML Article'));
    });

    await runTest(26, 'Valid text/plain supported cleanly', async () => {
      const res = await secureFetchUrl('http://content.example.test/plain', {
        deps: { dnsResolver: respDns, createConnection: respConn },
      });
      assert.equal(res.mimeType, 'text/plain');
      assert.ok(res.bodyText.includes('2 < 5 and 10 > 3'));
    });

    await runTest(27, 'PDF & image Content-Types rejected', async () => {
      for (const path of ['/pdf', '/image']) {
        await assert.rejects(
          () =>
            secureFetchUrl(`http://content.example.test${path}`, {
              deps: { dnsResolver: respDns, createConnection: respConn },
            }),
          (err: any) =>
            err instanceof SecureUrlFetchError &&
            err.errorCode === 'URL_UNSUPPORTED_CONTENT_TYPE' &&
            err.httpStatus === 415
        );
      }
    });

    await runTest(28, 'Content-Length exceeding 2MB rejected immediately', async () => {
      await assert.rejects(
        () =>
          secureFetchUrl('http://content.example.test/big-header', {
            deps: { dnsResolver: respDns, createConnection: respConn },
          }),
        (err: any) =>
          err instanceof SecureUrlFetchError &&
          err.errorCode === 'URL_BODY_TOO_LARGE' &&
          err.httpStatus === 413
      );
    });

    await runTest(29, 'Chunked body >2MB without Content-Length & gzip >2MB decompressed stopped immediately', async () => {
      await assert.rejects(
        () =>
          secureFetchUrl('http://content.example.test/big-stream-no-header', {
            deps: { dnsResolver: respDns, createConnection: respConn },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'URL_BODY_TOO_LARGE'
      );
      assert.ok(
        streamedBytesBeforeStop < 4 * 1024 * 1024,
        `Stream should stop early, got ${streamedBytesBeforeStop}`
      );

      await assert.rejects(
        () =>
          secureFetchUrl('http://content.example.test/gzip-bomb', {
            deps: { dnsResolver: respDns, createConnection: respConn },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'URL_BODY_TOO_LARGE'
      );
    });

    await runTest(30, 'Request timeout handled safely with 408 URL_TIMEOUT_OR_ABORT', async () => {
      await assert.rejects(
        () =>
          secureFetchUrl('http://content.example.test/slow', {
            deps: { dnsResolver: respDns, createConnection: respConn, timeoutMs: 180 },
          }),
        (err: any) =>
          err instanceof SecureUrlFetchError &&
          err.errorCode === 'URL_TIMEOUT_OR_ABORT' &&
          err.httpStatus === 408
      );
    });

    await runTest(31, 'User AbortController abort destroys upstream socket immediately', async () => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 120);
      await assert.rejects(
        () =>
          secureFetchUrl('http://content.example.test/abort-stream', {
            signal: controller.signal,
            deps: { dnsResolver: respDns, createConnection: respConn },
          }),
        (err: any) => err instanceof SecureUrlFetchError && err.errorCode === 'URL_CLIENT_ABORTED'
      );
      await new Promise((r) => setTimeout(r, 80));
      assert.equal(serverSawClientAbort, true, 'Upstream socket must close when aborted');
    });

    await runTest(32, 'HTTP client disconnect triggers res close abort without error', async () => {
      const testLimiter = new InMemoryRateLimiter({ fetchMaxRequests: 1000 });
      const apiSrv = http.createServer(async (req, res) => {
        await handleApiRoute(req, res, { rateLimiter: testLimiter });
      });
      await new Promise<void>((resolve) => apiSrv.listen(0, '127.0.0.1', () => resolve()));
      const apiAddr = apiSrv.address() as net.AddressInfo;

      try {
        const clientAc = new AbortController();
        // Start real request to https://example.com and abort immediately at 5ms so res.on('close') fires
        setTimeout(() => clientAc.abort(), 5);
        let caughtAbort = false;
        try {
          await fetch(`http://127.0.0.1:${apiAddr.port}/api/fetch-url`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ targetUrl: 'https://example.com' }),
            signal: clientAc.signal,
          });
        } catch (e: any) {
          if (e?.name === 'AbortError') caughtAbort = true;
        }
        assert.equal(caughtAbort, true);
        await new Promise((r) => setTimeout(r, 100));
      } finally {
        apiSrv.closeAllConnections?.();
        await new Promise<void>((resolve) => apiSrv.close(() => resolve()));
      }
    });
  } finally {
    await respSrv.close();
  }

  // --- NHÓM 5: DESTINATION PORT RESTRICTION (SEC-04) ---
  let blockedPortHit = false;
  const portSrv = await startMockServer((req, res) => {
    const u = req.url || '/';
    if (u === '/redir-to-8080') {
      res.writeHead(302, { Location: 'http://dest.example.test:8080/internal-panel' });
      res.end();
      return;
    }
    if (u === '/internal-panel') {
      blockedPortHit = true;
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body>Should never connect on 8080</body></html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html><body>Allowed port response content with enough readable characters for extraction.</body></html>');
  });

  const portDns: DnsResolverFn = async () => [{ address: '93.184.216.34', family: 4 }];
  const portConn = () => net.connect(portSrv.port, '127.0.0.1');

  try {
    await runTest(33, 'Disallowed initial ports (22, 3306, 6379, 8080, 3000, 0) rejected before connecting', async () => {
      for (const badPort of [22, 25, 3306, 5432, 6379, 8080, 9200, 3000]) {
        await assert.rejects(
          () =>
            secureFetchUrl(`http://public.example.test:${badPort}/test`, {
              deps: { dnsResolver: portDns, createConnection: portConn },
            }),
          (err: any) =>
            err instanceof SecureUrlFetchError &&
            err.errorCode === 'URL_PORT_NOT_ALLOWED' &&
            err.httpStatus === 400
        );
      }

      await assert.rejects(
        () =>
          secureFetchUrl('http://public.example.test:0/test', {
            deps: { dnsResolver: portDns, createConnection: portConn },
          }),
        (err: any) =>
          err instanceof SecureUrlFetchError &&
          err.errorCode === 'URL_INVALID_PORT' &&
          err.httpStatus === 400
      );
    });

    await runTest(34, 'Redirect to disallowed port (e.g. :8080) blocked before socket connect', async () => {
      blockedPortHit = false;
      await assert.rejects(
        () =>
          secureFetchUrl('http://redir.example.test/redir-to-8080', {
            deps: { dnsResolver: portDns, createConnection: portConn },
          }),
        (err: any) =>
          err instanceof SecureUrlFetchError &&
          err.errorCode === 'URL_PORT_NOT_ALLOWED' &&
          err.httpStatus === 400
      );
      assert.equal(blockedPortHit, false);

      // Explicit allowedPorts override still works when configured intentionally
      const okCustom = await secureFetchUrl('http://redir.example.test/redir-to-8080', {
        deps: { dnsResolver: portDns, createConnection: portConn, allowedPorts: [80, 443, 8080] },
      });
      assert.equal(okCustom.statusCode, 200);
      assert.equal(blockedPortHit, true);
    });
  } finally {
    await portSrv.close();
  }

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
