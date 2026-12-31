import assert from 'node:assert/strict';
import http from 'node:http';
import {
  buildAllowedOriginsSet,
  buildTrustedProxiesSet,
  InMemoryRateLimiter,
} from '../apiSecurity.ts';
import { handleApiRoute } from '../apiHandler.ts';

async function startTestApiServer(options?: {
  allowedOrigins?: Set<string>;
  trustedProxies?: Set<string>;
  rateLimiter?: InMemoryRateLimiter;
}): Promise<{ port: number; close: () => Promise<void> }> {
  const srv = http.createServer(async (req, res) => {
    try {
      const handled = await handleApiRoute(req, res, options);
      if (!handled && !res.writableEnded) {
        res.statusCode = 404;
        res.end('Not found');
      }
    } catch (err: any) {
      if (!res.writableEnded) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: false, error: 'Internal Server Error' }));
      }
    }
  });

  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  const addr = srv.address() as { port: number };
  return {
    port: addr.port,
    close: () => new Promise<void>((resolve, reject) => srv.close((e) => (e ? reject(e) : resolve()))),
  };
}

function sendHttpRequest(options: {
  port: number;
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: options.port,
        path: options.path,
        method: options.method,
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    if (options.body !== undefined) {
      req.write(options.body);
    }
    req.end();
  });
}

async function runPhaseASecurityTests(): Promise<void> {
  console.log('=== PHASE A SECURITY TESTS: CORS Allowlist & Rate Limiting ===');

  // Test Group 1: CORS Allowlist (7 mandatory cases)
  {
    const prodAllowlist = buildAllowedOriginsSet({
      allowedOriginsEnv: 'https://trusted.example, https://secondary.example:8443, *, null, invalid-url',
      nodeEnv: 'production',
      appUrl: 'https://ignored-in-prod-when-unset.example',
    });
    assert.equal(prodAllowlist.has('https://trusted.example'), true);
    assert.equal(prodAllowlist.has('https://secondary.example:8443'), true);
    assert.equal(prodAllowlist.has('*'), false);
    assert.equal(prodAllowlist.has('http://localhost:3000'), false);

    const srv = await startTestApiServer({
      allowedOrigins: prodAllowlist,
      rateLimiter: new InMemoryRateLimiter({ aiMaxRequests: 100, fetchMaxRequests: 100 }),
    });

    try {
      // 1. Origin in allowlist
      const res1 = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/analyze-document',
        headers: {
          Origin: 'https://trusted.example',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: 'short' }),
      });
      assert.equal(res1.headers['access-control-allow-origin'], 'https://trusted.example');
      assert.notEqual(res1.headers['access-control-allow-origin'], '*');
      assert.equal(res1.headers['vary'], 'Origin');
      console.log('PASS [CORS-1]: Allowed exact origin receives matching ACAO header (no wildcard)');

      // 2. Origin NOT in allowlist
      const res2 = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/analyze-document',
        headers: {
          Origin: 'https://evil.example',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: 'short' }),
      });
      assert.equal(res2.headers['access-control-allow-origin'], undefined);
      console.log('PASS [CORS-2]: Disallowed origin receives NO ACAO header');

      // 3. Subdomain spoof (https://trusted.example.attacker.com)
      const res3 = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/analyze-document',
        headers: {
          Origin: 'https://trusted.example.attacker.com',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: 'short' }),
      });
      assert.equal(res3.headers['access-control-allow-origin'], undefined);
      console.log('PASS [CORS-3]: Subdomain spoof rejected cleanly');

      // 4. Origin: null
      const res4 = await sendHttpRequest({
        port: srv.port,
        method: 'OPTIONS',
        path: '/api/fetch-url',
        headers: { Origin: 'null' },
      });
      assert.equal(res4.status, 403);
      assert.equal(res4.headers['access-control-allow-origin'], undefined);
      console.log('PASS [CORS-4]: Origin: null rejected on preflight with 403 and no ACAO');

      // 5. OPTIONS preflight (valid & invalid)
      const res5Ok = await sendHttpRequest({
        port: srv.port,
        method: 'OPTIONS',
        path: '/api/analyze-document',
        headers: { Origin: 'https://trusted.example' },
      });
      assert.equal(res5Ok.status, 204);
      assert.equal(res5Ok.headers['access-control-allow-origin'], 'https://trusted.example');
      assert.equal(res5Ok.headers['access-control-allow-methods'], 'GET, POST, OPTIONS');

      const res5Bad = await sendHttpRequest({
        port: srv.port,
        method: 'OPTIONS',
        path: '/api/analyze-document',
        headers: { Origin: 'https://trusted.example.attacker.com' },
      });
      assert.equal(res5Bad.status, 403);
      assert.equal(res5Bad.headers['access-control-allow-origin'], undefined);
      console.log('PASS [CORS-5]: OPTIONS preflight strictly allows allowlisted origin and blocks spoof');

      // 6. Request without Origin header
      const res6 = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/analyze-document',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'short' }),
      });
      assert.equal(res6.status, 400); // INVALID_INPUT (content too short) -> handler reached
      assert.equal(res6.headers['access-control-allow-origin'], undefined);
      console.log('PASS [CORS-6]: Server-to-server request without Origin emits no ACAO and still routes');
    } finally {
      await srv.close();
    }

    // 7. Production mode with missing ALLOWED_ORIGINS: must NOT auto-allow * or localhost
    const prodEmptyAllowlist = buildAllowedOriginsSet({
      allowedOriginsEnv: '',
      nodeEnv: 'production',
      appUrl: 'http://localhost:3000',
    });
    assert.equal(prodEmptyAllowlist.size, 0);
    const prodEmptySrv = await startTestApiServer({
      allowedOrigins: prodEmptyAllowlist,
    });
    try {
      const resLocalhostPreflight = await sendHttpRequest({
        port: prodEmptySrv.port,
        method: 'OPTIONS',
        path: '/api/query-knowledge',
        headers: { Origin: 'http://localhost:3000' },
      });
      assert.equal(resLocalhostPreflight.status, 403);
      assert.equal(resLocalhostPreflight.headers['access-control-allow-origin'], undefined);
      console.log('PASS [CORS-7]: NODE_ENV=production without ALLOWED_ORIGINS refuses * and localhost');
    } finally {
      await prodEmptySrv.close();
    }
  }

  // Test Group 2: Server-Side Rate Limiting & Anti-XFF Spoofing
  {
    const limiter = new InMemoryRateLimiter({
      windowMs: 60_000,
      aiMaxRequests: 2,
      fetchMaxRequests: 3,
      maxEntries: 5,
    });
    const srv = await startTestApiServer({
      allowedOrigins: buildAllowedOriginsSet({ nodeEnv: 'development' }),
      trustedProxies: new Set<string>(), // Untrusted direct mode
      rateLimiter: limiter,
    });

    try {
      // AI bucket allows 2, blocks 3rd even if client spoofs X-Forwarded-For
      const ai1 = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/analyze-document',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '1.1.1.1' },
        body: JSON.stringify({ content: 'short' }),
      });
      assert.equal(ai1.status, 400);

      const ai2 = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/query-knowledge',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '2.2.2.2' },
        body: JSON.stringify({ query: '' }),
      });
      assert.equal(ai2.status, 400);

      const ai3 = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/analyze-document',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '3.3.3.3' },
        body: JSON.stringify({ content: 'short' }),
      });
      assert.equal(ai3.status, 429);
      const parsed429 = JSON.parse(ai3.body);
      assert.equal(parsed429.success, false);
      assert.equal(parsed429.errorCode, 'RATE_LIMIT_EXCEEDED');
      assert.ok(Number(ai3.headers['retry-after']) >= 1);
      assert.ok(!ai3.body.includes('127.0.0.1'), '429 body must not expose IP addresses');
      assert.ok(!ai3.body.includes('/app/'), '429 body must not expose internal server paths');
      console.log('PASS [RL-1]: AI bucket rate-limits after cap and ignores spoofed X-Forwarded-For');

      // Fetch bucket is independent from AI bucket (limit 3)
      for (let i = 0; i < 3; i++) {
        const fOk = await sendHttpRequest({
          port: srv.port,
          method: 'POST',
          path: '/api/fetch-url',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetUrl: '' }),
        });
        assert.equal(fOk.status, 400);
      }
      const fBlocked = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/fetch-url',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUrl: '' }),
      });
      assert.equal(fBlocked.status, 429);
      console.log('PASS [RL-2]: Fetch bucket has independent limit and enforces HTTP 429');
    } finally {
      await srv.close();
    }

    // Trusted proxy mode uses right-most untrusted X-Forwarded-For IP
    const trustedLimiter = new InMemoryRateLimiter({
      windowMs: 60_000,
      aiMaxRequests: 1,
      fetchMaxRequests: 1,
      maxEntries: 100,
    });
    const trustedSrv = await startTestApiServer({
      allowedOrigins: buildAllowedOriginsSet({ nodeEnv: 'development' }),
      trustedProxies: buildTrustedProxiesSet('127.0.0.1'),
      rateLimiter: trustedLimiter,
    });
    try {
      const c1 = await sendHttpRequest({
        port: trustedSrv.port,
        method: 'POST',
        path: '/api/fetch-url',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '9.9.9.9, 198.51.100.25',
        },
        body: JSON.stringify({ targetUrl: '' }),
      });
      assert.equal(c1.status, 400);

      // Same real client IP 198.51.100.25 trying to spoof left-most XFF still gets blocked
      const c1Spoof = await sendHttpRequest({
        port: trustedSrv.port,
        method: 'POST',
        path: '/api/fetch-url',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '8.8.8.8, 198.51.100.25',
        },
        body: JSON.stringify({ targetUrl: '' }),
      });
      assert.equal(c1Spoof.status, 429);

      // Different real client IP 198.51.100.26 succeeds
      const c2 = await sendHttpRequest({
        port: trustedSrv.port,
        method: 'POST',
        path: '/api/fetch-url',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '198.51.100.26',
        },
        body: JSON.stringify({ targetUrl: '' }),
      });
      assert.equal(c2.status, 400);
      console.log('PASS [RL-3]: Trusted proxy reads right-most untrusted XFF and rejects left-most spoof');
    } finally {
      await trustedSrv.close();
    }

    // Bounded store eviction verification
    const boundedLimiter = new InMemoryRateLimiter({
      windowMs: 60_000,
      aiMaxRequests: 5,
      fetchMaxRequests: 5,
      maxEntries: 3,
    });
    for (let i = 0; i < 10; i++) {
      boundedLimiter.consume(`203.0.113.${i}`, 'ai');
    }
    assert.ok(boundedLimiter.getTrackedKeyCount() <= 3, 'Rate limiter map must remain bounded');
    console.log('PASS [RL-4]: In-memory rate limiter enforces bounded storage size');
  }

  // Test Group 3: Per-route Request Body Limits (B1 - HTTP 413)
  {
    const srv = await startTestApiServer({
      allowedOrigins: buildAllowedOriginsSet({ nodeEnv: 'development' }),
      rateLimiter: new InMemoryRateLimiter({ aiMaxRequests: 100, fetchMaxRequests: 100 }),
    });

    try {
      // 1. /api/fetch-url > 16 KB rejected with 413 PAYLOAD_TOO_LARGE
      const bigFetchBody = JSON.stringify({ targetUrl: 'https://example.com/' + 'a'.repeat(20 * 1024) });
      const resFetch413 = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/fetch-url',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(bigFetchBody)),
        },
        body: bigFetchBody,
      });
      assert.equal(resFetch413.status, 413);
      assert.equal(JSON.parse(resFetch413.body).errorCode, 'PAYLOAD_TOO_LARGE');

      // 2. /api/fetch-url via chunked streaming without Content-Length > 16 KB rejected with 413
      const chunked413 = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port: srv.port,
            path: '/api/fetch-url',
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Transfer-Encoding': 'chunked',
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
            res.on('end', () =>
              resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString('utf8') })
            );
          }
        );
        req.on('error', () => {
          // Ignore socket close after server sends 413 + Connection: close
        });
        req.write('{"targetUrl":"https://example.com/');
        req.write('b'.repeat(20 * 1024));
        req.end('"}');
      });
      assert.equal(chunked413.status, 413);
      assert.equal(JSON.parse(chunked413.body).errorCode, 'PAYLOAD_TOO_LARGE');

      // 3. /api/analyze-document > 512 KB rejected with 413 PAYLOAD_TOO_LARGE
      const bigAnalyzeBody = JSON.stringify({ content: 'c'.repeat(600 * 1024) });
      const resAnalyze413 = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/analyze-document',
        headers: { 'Content-Type': 'application/json' },
        body: bigAnalyzeBody,
      });
      assert.equal(resAnalyze413.status, 413);
      assert.equal(JSON.parse(resAnalyze413.body).errorCode, 'PAYLOAD_TOO_LARGE');

      // 4. /api/query-knowledge > 1 MB rejected with 413 PAYLOAD_TOO_LARGE
      const bigQueryBody = JSON.stringify({ query: 'test', knowledgeContext: [{ coreSummary: 'd'.repeat(1100 * 1024) }] });
      const resQuery413 = await sendHttpRequest({
        port: srv.port,
        method: 'POST',
        path: '/api/query-knowledge',
        headers: { 'Content-Type': 'application/json' },
        body: bigQueryBody,
      });
      assert.equal(resQuery413.status, 413);
      assert.equal(JSON.parse(resQuery413.body).errorCode, 'PAYLOAD_TOO_LARGE');

      console.log('PASS [B1]: Per-route request body limits enforce HTTP 413 cleanly on Content-Length & chunked streams');
    } finally {
      await srv.close();
    }
  }

  // Test Group 4: /api/query-knowledge Client Disconnect Cancellation (B2)
  {
    const srv = await startTestApiServer({
      allowedOrigins: buildAllowedOriginsSet({ nodeEnv: 'development' }),
      rateLimiter: new InMemoryRateLimiter({ aiMaxRequests: 100, fetchMaxRequests: 100 }),
    });

    try {
      const ac = new AbortController();
      setTimeout(() => ac.abort(), 15);
      let caughtAbort = false;
      try {
        await fetch(`http://127.0.0.1:${srv.port}/api/query-knowledge`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: 'Tóm tắt tri thức chính?',
            knowledgeContext: [],
          }),
          signal: ac.signal,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') caughtAbort = true;
      }
      assert.equal(caughtAbort, true);
      await new Promise((r) => setTimeout(r, 80));
      console.log('PASS [B2]: /api/query-knowledge handles client AbortController disconnect cleanly without server crash');
    } finally {
      await srv.close();
    }
  }

  console.log('ALL PHASE A & B API SECURITY TESTS PASSED!');
}

runPhaseASecurityTests().catch((err) => {
  console.error('API SECURITY TESTS FAILED:', err);
  process.exit(1);
});
