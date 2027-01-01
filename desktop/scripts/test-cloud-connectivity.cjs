// Run after `npm run build:ts` or `npm run build`.
// Verifies multi-host failover, 3-layer resilient transport (Electron net.fetch -> global.fetch -> IPv4 https.request),
// captive-portal/5xx failover, sticky host promotion, and honest unauthenticated error messages.
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-cloud-conn-'));

// Mutable Electron mock so individual tests can switch net.fetch / isPackaged / isReady cleanly.
const electronState = {
  isPackaged: true,
  isReady: true,
  netFetch: null,
};

const electronPath = require.resolve('electron');
require.cache[electronPath] = {
  id: electronPath,
  filename: electronPath,
  loaded: true,
  exports: {
    app: {
      get isPackaged() {
        return electronState.isPackaged;
      },
      isReady: () => electronState.isReady,
      getVersion: () => '2.28.2',
      getPath: () => tmpDir,
    },
    net: {
      fetch: (...args) => {
        if (typeof electronState.netFetch === 'function') {
          return electronState.netFetch(...args);
        }
        throw new Error('net.fetch not configured for this test');
      },
    },
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (raw) => Buffer.from(`enc:${raw}`, 'utf8'),
      decryptString: (buf) => String(buf.toString('utf8')).replace(/^enc:/, ''),
    },
  },
};

const {
  CloudAuthManager,
  PRODUCTION_CLOUD_HOSTS,
  normalizeCloudUrl,
  resolveCloudApiUrl,
} = require('../dist/main/cloud-auth.js');

const origGlobalFetch = global.fetch;
const origHttpsRequest = https.request;

function makeMockHttpsRequest(handler) {
  return function mockedHttpsRequest(options, cb) {
    const req = new EventEmitter();
    const chunks = [];
    req.write = (buf) => chunks.push(Buffer.from(buf));
    req.destroy = (err) => {
      if (err) process.nextTick(() => req.emit('error', err));
    };
    req.end = () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      process.nextTick(() => {
        try {
          const outcome = handler(options, bodyStr);
          if (outcome instanceof Error) {
            req.emit('error', outcome);
            return;
          }
          const res = new EventEmitter();
          res.statusCode = outcome.status ?? 200;
          res.headers = outcome.headers || { 'content-type': 'application/json' };
          res.resume = () => {};
          cb(res);
          const payload = typeof outcome.body === 'string' ? outcome.body : JSON.stringify(outcome.body);
          if (payload) res.emit('data', Buffer.from(payload, 'utf8'));
          res.emit('end');
        } catch (err) {
          req.emit('error', err);
        }
      });
    };
    return req;
  };
}

async function run() {
  try {
    // 1. Official host order & legacy www normalization
    assert.deepEqual(
      [...PRODUCTION_CLOUD_HOSTS],
      ['https://cognitara.net', 'https://portal.cognitara.net', 'https://cognitara-cloud.vercel.app']
    );
    assert.equal(resolveCloudApiUrl(), 'https://cognitara.net');
    assert.equal(normalizeCloudUrl('https://www.cognitara.net/'), 'https://cognitara.net');
    assert.equal(normalizeCloudUrl('http://www.cognitara.net'), 'https://cognitara.net');

    // 2. Electron net.fetch used FIRST when available & ready (supports Windows proxy + antivirus Root CAs)
    {
      const netCalls = [];
      const globalCalls = [];
      electronState.netFetch = async (url, init) => {
        netCalls.push([url, init]);
        return Response.json({
          ok: true,
          otp_required: true,
          email: 'principal@school.ng',
          purpose: 'signup_verify',
          challenge_token: 'tok-1',
        });
      };
      global.fetch = async (url) => {
        globalCalls.push(url);
        throw new Error('should not touch global.fetch when net.fetch succeeds');
      };
      https.request = makeMockHttpsRequest(() => new Error('should not touch ipv4 fallback'));

      const mgr = new CloudAuthManager();
      const res = await mgr.signUp({
        school_name: 'Unity High',
        email: 'principal@school.ng',
        password: 'StrongPassword123',
      });
      assert.equal(res.ok, true);
      assert.equal(res.otp_required, true);
      assert.equal(netCalls.length, 1);
      assert.equal(netCalls[0][0], 'https://cognitara.net/api/v1/auth/signup');
      assert.equal(netCalls[0][1].bypassCustomProtocolHandlers, true);
      assert.equal(netCalls[0][1].credentials, 'omit');
      assert.equal(globalCalls.length, 0);
    }

    // 3. ISP/Vercel block failover -> portal.cognitara.net (Cloudflare) succeeds & becomes sticky
    {
      const netCalls = [];
      electronState.netFetch = async (url) => {
        netCalls.push(url);
        if (url.startsWith('https://cognitara.net/')) {
          throw new Error('net::ERR_CONNECTION_RESET');
        }
        return Response.json({
          ok: true,
          token: 'bearer-sticky-1',
          user: { id: 'u1', email: 'admin@school.ng', full_name: 'Admin', role: 'school_owner', status: 'active', email_verified: true },
          school: { id: 's1', school_name: 'Unity High' },
          licenses: [],
        });
      };
      global.fetch = async () => {
        throw new Error('should not reach global.fetch');
      };

      const mgr = new CloudAuthManager();
      const res = await mgr.signIn({ email: 'admin@school.ng', password: 'secret' });
      assert.equal(res.ok, true);
      assert.deepEqual(netCalls, [
        'https://cognitara.net/api/v1/auth/signin',
        'https://portal.cognitara.net/api/v1/auth/signin',
      ]);
      assert.equal(mgr.getCloudUrl(), 'https://portal.cognitara.net');
      assert.equal(mgr.getSession().cloudUrl, 'https://portal.cognitara.net');

      // Subsequent request goes directly to sticky Cloudflare host on attempt #1
      netCalls.length = 0;
      const syncRes = await mgr.syncProfile();
      assert.equal(syncRes.ok, true);
      assert.equal(syncRes.offline, false);
      assert.deepEqual(netCalls, ['https://portal.cognitara.net/api/v1/auth/me']);
      await mgr.signOut();
    }

    // 4. Captive portal HTML / 502 HTML fails over cleanly to next host
    {
      const calls = [];
      electronState.netFetch = async (url) => {
        calls.push(url);
        if (url.startsWith('https://cognitara.net/')) {
          return new Response('<html><body>Please sign in to Wi-Fi</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          });
        }
        if (url.startsWith('https://portal.cognitara.net/')) {
          return new Response('<html><body>502 Bad Gateway</body></html>', {
            status: 502,
            headers: { 'content-type': 'text/html' },
          });
        }
        return Response.json({
          ok: true,
          otp_required: true,
          email: 'owner@school.ng',
          purpose: 'signin_otp',
        });
      };

      const mgr = new CloudAuthManager();
      const res = await mgr.signIn({ email: 'owner@school.ng', password: 'secret' });
      assert.equal(res.ok, true);
      assert.equal(res.otp_required, true);
      assert.equal(calls.length, 3);
      assert.equal(mgr.getCloudUrl(), 'https://cognitara-cloud.vercel.app');
    }

    // 5. Authoritative JSON 401/400 NEVER spuriously fails over
    {
      const calls = [];
      electronState.netFetch = async (url) => {
        calls.push(url);
        return Response.json(
          { ok: false, error: 'invalid_credentials', message: 'Invalid email address or password.' },
          { status: 401 }
        );
      };

      const mgr = new CloudAuthManager();
      const res = await mgr.signIn({ email: 'wrong@school.ng', password: 'bad' });
      assert.equal(res.ok, false);
      assert.equal(res.error, 'invalid_credentials');
      assert.equal(res.message, 'Invalid email address or password.');
      assert.equal(calls.length, 1);
    }

    // 6. Broken Windows proxy / NLA false-offline on net.fetch jumps IMMEDIATELY to global.fetch and succeeds
    {
      const netCalls = [];
      const globalCalls = [];
      electronState.netFetch = async (url) => {
        netCalls.push(url);
        throw new Error('net::ERR_PROXY_CONNECTION_FAILED');
      };
      global.fetch = async (url) => {
        globalCalls.push(url);
        return Response.json({ ok: true, otp_required: true, email: 'proxy@school.ng' });
      };

      const mgr = new CloudAuthManager();
      const res = await mgr.signIn({ email: 'proxy@school.ng', password: 'secret' });
      assert.equal(res.ok, true);
      // Broke out after 1st transport-wide proxy failure instead of repeating all 3 hosts on broken proxy
      assert.equal(netCalls.length, 1);
      assert.deepEqual(globalCalls, ['https://cognitara.net/api/v1/auth/signin']);
    }

    // 7. Layer 3 forced IPv4 https.request({ family: 4 }) rescues broken IPv6 / undici failures
    {
      const ipv4Calls = [];
      electronState.netFetch = async () => {
        throw new Error('net::ERR_INTERNET_DISCONNECTED');
      };
      global.fetch = async () => {
        const err = new Error('fetch failed');
        err.cause = Object.assign(new Error('connect ETIMEDOUT 2606:4700::1'), { code: 'UND_ERR_CONNECT_TIMEOUT' });
        throw err;
      };
      https.request = makeMockHttpsRequest((opts) => {
        ipv4Calls.push({ host: opts.hostname, family: opts.family, path: opts.path });
        return {
          status: 200,
          body: { ok: true, otp_required: true, email: 'ipv4@school.ng' },
        };
      });

      const mgr = new CloudAuthManager();
      const res = await mgr.signIn({ email: 'ipv4@school.ng', password: 'secret' });
      assert.equal(res.ok, true);
      assert.equal(ipv4Calls.length, 1);
      assert.equal(ipv4Calls[0].host, 'portal.cognitara.net');
      assert.equal(ipv4Calls[0].family, 4);
      assert.equal(mgr.getCloudUrl(), 'https://portal.cognitara.net');
    }

    // 8. Honest unauthenticated error messages (NEVER claims "Cached account data stays available" when signed out!)
    {
      // 8a. TLS/Clock error
      electronState.netFetch = async () => {
        throw new Error('net::ERR_CERT_DATE_INVALID');
      };
      global.fetch = async () => {
        const err = new Error('fetch failed');
        err.cause = Object.assign(new Error('certificate is not yet valid'), { code: 'CERT_NOT_YET_VALID' });
        throw err;
      };
      https.request = makeMockHttpsRequest(() =>
        Object.assign(new Error('certificate is not yet valid'), { code: 'CERT_NOT_YET_VALID' })
      );

      const mgr = new CloudAuthManager();
      const res = await mgr.signIn({ email: 'clock@school.ng', password: 'secret' });
      assert.equal(res.ok, false);
      assert.equal(res.error, 'network_offline');
      assert.doesNotMatch(res.message, /Cached account data/i);
      assert.match(res.message, /date & time|antivirus|HTTPS/i);

      // 8b. Captive portal across all hosts
      electronState.netFetch = async () =>
        new Response('<!doctype html><html><body>Campus Hotspot Login</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      global.fetch = electronState.netFetch;
      https.request = makeMockHttpsRequest(() => ({
        status: 200,
        headers: { 'content-type': 'text/html' },
        body: '<html><body>Campus Hotspot Login</body></html>',
      }));
      const portalRes = await mgr.signUp({
        school_name: 'Hotspot Academy',
        email: 'hot@school.ng',
        password: 'StrongPassword123',
      });
      assert.equal(portalRes.ok, false);
      assert.doesNotMatch(portalRes.message, /Cached account data/i);
      assert.match(portalRes.message, /Wi-Fi|intercepted/i);

      // 8c. When ALREADY signed in (cached profile present), offline message preserves cached-data reassurance
      electronState.netFetch = async () =>
        Response.json({
          ok: true,
          token: 'cached-tok',
          user: { id: 'u2', email: 'cached@school.ng', full_name: 'Cached', role: 'school_owner', status: 'active', email_verified: true },
          school: { id: 's2', school_name: 'Cached School' },
          licenses: [],
        });
      const signedIn = await mgr.signIn({ email: 'cached@school.ng', password: 'secret' });
      assert.equal(signedIn.ok, true);

      electronState.netFetch = async () => {
        throw new Error('net::ERR_INTERNET_DISCONNECTED');
      };
      global.fetch = async () => {
        throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' });
      };
      https.request = makeMockHttpsRequest(() =>
        Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' })
      );
      const listRes = await mgr.listCloudBackups();
      assert.equal(listRes.ok, false);
      assert.match(listRes.message, /Cached account data stays available/i);
      await mgr.signOut();
    }

    // 9. Custom non-official URL stays strictly single-host and never leaks to official hosts or Layer 3 IPv4
    {
      electronState.isPackaged = false;
      electronState.isReady = false;
      const calls = [];
      let ipv4Touched = false;
      global.fetch = async (url) => {
        calls.push(url);
        throw new Error('custom host down');
      };
      https.request = makeMockHttpsRequest(() => {
        ipv4Touched = true;
        return new Error('must not call ipv4 on custom url');
      });

      const mgr = new CloudAuthManager('https://custom-dev.example');
      assert.deepEqual(mgr.getCandidateCloudUrls(), ['https://custom-dev.example']);
      const res = await mgr.signIn({ email: 'dev@example.com', password: 'secret' });
      assert.equal(res.ok, false);
      assert.deepEqual(calls, ['https://custom-dev.example/api/v1/auth/signin']);
      assert.equal(ipv4Touched, false);
    }

    console.log('All desktop cloud connectivity, failover & transport tests passed.');
  } finally {
    global.fetch = origGlobalFetch;
    https.request = origHttpsRequest;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
