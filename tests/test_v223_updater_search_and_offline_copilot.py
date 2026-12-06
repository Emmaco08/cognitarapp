"""
CogniTara Studio v2.23.0 Comprehensive Regression & E2E Test Suite:
  Pillar 1: Small delta patch Electron ASAR original-fs safety
  Pillar 2: Multi-connection parallel HTTP Range fast-downloader
  Pillar 3: Desktop Update UI cleanup & zero banned dashes
  Pillar 4: Copilot Web Search freshness, direct publisher unwrapping, exclusions & JS stripping
  Pillar 5: Offline Server Copilot Cloud AI connection, vault lease extraction, failover & BYOK fallback
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from unittest import mock

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent


# ---------------------------------------------------------------------------
# Pillar 1 & 2: Updater ASAR original-fs Safety & Parallel Fast Downloader
# ---------------------------------------------------------------------------

def test_updater_ts_uses_rawfs_everywhere_except_get_installed_version():
    src = (REPO_ROOT / "desktop" / "src" / "main" / "updater.ts").read_text(encoding="utf-8")
    # Every `fs.` usage must be strictly inside getInstalledAppVersion() reading package.json inside app.asar
    lines = src.splitlines()
    fs_lines = [(i + 1, ln.strip()) for i, ln in enumerate(lines) if re.search(r"\bfs\.", ln)]
    assert len(fs_lines) <= 4, f"Unexpected Electron-patched fs.* calls in updater.ts: {fs_lines}"
    for lineno, text in fs_lines:
        assert "package.json" in text or "pkgPath" in text, f"Non-package.json fs.* call at line {lineno}: {text}"


def test_delta_extract_and_hash_bypass_poisoned_electron_asar_fs():
    """Simulate Electron's ASAR fs interceptor throwing 'Invalid package ...app.asar' and verify updater succeeds via original-fs."""
    updater_js = REPO_ROOT / "desktop" / "dist" / "main" / "updater.js"
    assert updater_js.exists(), "Build desktop first (npm --prefix desktop run build)"

    script = r"""
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const Module = require("module");
const zlib = require("zlib");

// Poison fs to mimic Electron's ASAR interceptor on any *.asar path
const origLoad = Module._load;
const poisonedFs = new Proxy(fs, {
  get(target, prop) {
    const val = target[prop];
    if (typeof val !== "function") return val;
    return function (...args) {
      if (args.some((a) => typeof a === "string" && a.toLowerCase().includes(".asar"))) {
        throw new Error("Invalid package " + args[0]);
      }
      return val.apply(target, args);
    };
  },
});
Module._load = function (req, parent, isMain) {
  if (req === "original-fs") return fs;
  if (req === "fs" || req === "node:fs") return poisonedFs;
  if (req === "electron") {
    return {
      app: { isPackaged: false, getVersion: () => "2.22.0", getPath: () => os.tmpdir(), getAppPath: () => process.cwd() },
      shell: { openExternal: () => {} },
    };
  }
  return origLoad.apply(this, arguments);
};

// Confirm poisoned fs throws exactly Electron's error on .asar paths
let threw = false;
try {
  require("fs").readFileSync("/tmp/stage/resources/app.asar");
} catch (e) {
  threw = String(e.message).includes("Invalid package");
}
if (!threw) {
  console.error("Poisoned fs failed to throw");
  process.exit(1);
}

// Build a real ZIP archive containing resources/app.asar (DEFLATE) + patch-manifest.json
function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf8");
    const raw = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data);
    const comp = zlib.deflateRawSync(raw);
    const crc = crc32(raw);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    localParts.push(lh, nameBuf, comp);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    centralParts.push(cd, nameBuf);

    offset += lh.length + nameBuf.length + comp.length;
  }
  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralBuf, eocd]);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cgn-asar-test-"));
try {
  const asarPayload = crypto.randomBytes(64 * 1024);
  const expectedSha = crypto.createHash("sha256").update(asarPayload).digest("hex");
  const zipPath = path.join(tmp, "CogniTara-Studio-Patch-2.23.0-x64.zip");
  const stageDir = path.join(tmp, "stage-2.23.0");
  fs.writeFileSync(
    zipPath,
    buildZip([
      { name: "resources/app.asar", data: asarPayload },
      { name: "patch-manifest.json", data: JSON.stringify({ target_version: "2.23.0" }) },
    ])
  );

  const { extractZipNative, computeFileSha256 } = require("./desktop/dist/main/updater.js");
  (async () => {
    await extractZipNative(zipPath, stageDir);
    const actualSha = await computeFileSha256(path.join(stageDir, "resources", "app.asar"));
    if (actualSha !== expectedSha) {
      console.error("SHA mismatch:", actualSha, expectedSha);
      process.exit(1);
    }
    console.log("ASAR_ORIGINAL_FS_OK", actualSha);
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} finally {
  setTimeout(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} }, 100);
}
"""
    proc = subprocess.run(["node", "-e", script], cwd=str(REPO_ROOT), capture_output=True, text=True, timeout=20)
    assert proc.returncode == 0, f"Node ASAR test failed:\nSTDOUT: {proc.stdout}\nSTDERR: {proc.stderr}"
    assert "ASAR_ORIGINAL_FS_OK" in proc.stdout


def test_fast_downloader_parallel_speedup_retry_fallback_and_cancel():
    """Verify parallel multi-connection Range download speedup, mid-stream drop retry, non-Range fallback, and cancel cleanup."""
    fd_js = REPO_ROOT / "desktop" / "dist" / "main" / "fast-downloader.js"
    assert fd_js.exists(), "Build desktop first (npm --prefix desktop run build)"

    script = r"""
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { fastDownloadFile } = require("./desktop/dist/main/fast-downloader.js");

const payload = crypto.randomBytes(1024 * 1024); // 1 MB
const expectedSha = crypto.createHash("sha256").update(payload).digest("hex");
let dropCount = 0;

function streamThrottled(res, slice, dropMidway) {
  const chunkSize = 16 * 1024;
  let off = 0;
  function sendNext() {
    if (res.destroyed) return;
    if (dropMidway && off >= chunkSize * 2) {
      res.destroy();
      return;
    }
    if (off >= slice.length) {
      res.end();
      return;
    }
    res.write(slice.subarray(off, Math.min(off + chunkSize, slice.length)));
    off += chunkSize;
    setTimeout(sendNext, 18); // ~900 KB/s per socket -> 6x parallel is dramatically faster
  }
  sendNext();
}

const server = http.createServer((req, res) => {
  if (req.url === "/range") {
    const range = req.headers.range;
    if (range) {
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      const start = parseInt(m[1], 10);
      const end = m[2] ? parseInt(m[2], 10) : payload.length - 1;
      const slice = payload.subarray(start, end + 1);
      res.writeHead(206, {
        "Content-Type": "application/octet-stream",
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${start}-${end}/${payload.length}`,
        "Content-Length": slice.length,
      });
      const shouldDrop = slice.length > 64 * 1024 && dropCount === 0;
      if (shouldDrop) dropCount++;
      streamThrottled(res, slice, shouldDrop);
      return;
    }
    res.writeHead(200, { "Content-Length": payload.length, "Accept-Ranges": "bytes" });
    streamThrottled(res, payload, false);
    return;
  }
  if (req.url === "/norange") {
    res.writeHead(200, { "Content-Length": payload.length });
    res.end(payload);
    return;
  }
  res.writeHead(404);
  res.end();
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cgn-fd-test-"));
server.listen(0, "127.0.0.1", async () => {
  const { port } = server.address();
  try {
    // 1. Parallel Range download with injected mid-stream TCP drop recovery
    const dstDrop = path.join(tmp, "parallel-drop.bin");
    const rDrop = await fastDownloadFile({
      url: `http://127.0.0.1:${port}/range`,
      destPath: dstDrop,
      concurrency: 6,
      segmentSizeBytes: 180 * 1024,
    });
    if (!rDrop.parallelUsed || rDrop.sha256 !== expectedSha || dropCount < 1) {
      throw new Error("Parallel drop-recovery test failed: " + JSON.stringify({ rDrop, dropCount }));
    }

    // 2. Clean 6-connection Parallel Range download vs 1-connection baseline
    const dst1 = path.join(tmp, "parallel.bin");
    const t0 = Date.now();
    const r1 = await fastDownloadFile({
      url: `http://127.0.0.1:${port}/range`,
      destPath: dst1,
      concurrency: 6,
      segmentSizeBytes: 180 * 1024,
    });
    const tParallel = Date.now() - t0;
    if (!r1.parallelUsed || r1.sha256 !== expectedSha) {
      throw new Error("Clean parallel test failed: " + JSON.stringify(r1));
    }

    const dst2 = path.join(tmp, "single.bin");
    const t1 = Date.now();
    const r2 = await fastDownloadFile({
      url: `http://127.0.0.1:${port}/range`,
      destPath: dst2,
      concurrency: 1,
    });
    const tSingle = Date.now() - t1;
    if (r2.sha256 !== expectedSha) throw new Error("Single SHA mismatch");
    const speedup = tSingle / Math.max(1, tParallel);

    // 3. Non-Range fallback (single-request direct 200 OK stream)
    const dst3 = path.join(tmp, "norange.bin");
    const r3 = await fastDownloadFile({
      url: `http://127.0.0.1:${port}/norange`,
      destPath: dst3,
    });
    if (r3.parallelUsed || r3.sha256 !== expectedSha) throw new Error("Non-range fallback failed");

    // 4. AbortController cancel cleanup
    const dst4 = path.join(tmp, "cancel.bin");
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 80);
    let aborted = false;
    try {
      await fastDownloadFile({ url: `http://127.0.0.1:${port}/range`, destPath: dst4, signal: ac.signal });
    } catch (e) {
      aborted = /cancel|abort/i.test(String(e && e.message));
    }
    if (!aborted || fs.existsSync(dst4 + ".part")) throw new Error("Abort cleanup failed");

    console.log(JSON.stringify({ ok: true, tParallel, tSingle, speedup: Number(speedup.toFixed(2)), dropSurvived: dropCount }));
    if (speedup < 2.5) throw new Error("Expected >= 2.5x clean parallel speedup, got " + speedup);
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    server.close();
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
});
"""
    proc = subprocess.run(["node", "-e", script], cwd=str(REPO_ROOT), capture_output=True, text=True, timeout=30)
    assert proc.returncode == 0, f"Fast downloader test failed:\nSTDOUT: {proc.stdout}\nSTDERR: {proc.stderr}"
    info = json.loads(proc.stdout.strip().splitlines()[-1])
    assert info["ok"] is True
    assert info["speedup"] >= 2.0


# ---------------------------------------------------------------------------
# Pillar 3: Update UI Cleanups
# ---------------------------------------------------------------------------

def test_update_dock_ui_removed_colliding_progress_ring():
    html = (REPO_ROOT / "desktop" / "src" / "renderer" / "index.html").read_text(encoding="utf-8")
    css = (REPO_ROOT / "desktop" / "src" / "renderer" / "desktop-shell.css").read_text(encoding="utf-8")
    assert "upd-dock__ring" not in html, "Colliding SVG circular progress ring should be removed from index.html"
    assert "upd-dock__icon" in html and "upd-dock__badge" in html
    assert ".upd-dock__icon" in css and ".upd-dock__badge" in css


# ---------------------------------------------------------------------------
# Pillar 4: Copilot Web Search Freshness, Exclusions & Closure JS Stripping
# ---------------------------------------------------------------------------

def test_copilot_web_exclusions_unwrap_and_recency_scoring():
    from cognitara.services.copilot_web import (
        _extract_query_exclusions,
        _score_search_hit,
        _unwrap_redirect_url,
        extract_readable_text_from_html,
        run_read_webpage,
    )

    clean_q, excl = _extract_query_exclusions("i said machenster united no ronaldo")
    assert "ronaldo" in excl
    assert "ronaldo" not in clean_q.lower()

    # Bing News apiclick unwrap
    bing_news = "https://www.bing.com/news/apiclick.aspx?ref=FexRss&aid=&tid=abc&url=https%3a%2f%2fwww.bbc.com%2fsport%2ffootball%2farticles%2fman-utd-2026&c=123"
    assert _unwrap_redirect_url(bing_news) == "https://www.bbc.com/sport/football/articles/man-utd-2026"

    # Fresh topical article outscores old 2022 article and excluded Ronaldo article
    fresh_hit = {
        "title": "Manchester United tactical update in Premier League",
        "snippet": "Latest squad news for December 2026.",
        "url": "https://www.bbc.com/sport/football/man-united-2026",
        "age_days": 1,
        "engine": "news_direct",
    }
    old_hit = {
        "title": "Manchester United 2022 season review",
        "snippet": "Archive summary from 2022.",
        "url": "https://example.com/man-united-2022",
        "age_days": 1400,
        "engine": "web",
    }
    ronaldo_hit = {
        "title": "Ronaldo speaks about Manchester United exit",
        "snippet": "Cristiano Ronaldo interview.",
        "url": "https://example.com/ronaldo-utd",
        "age_days": 1,
        "engine": "news_direct",
    }
    off_topic_hit = {
        "title": "Latest Election 2026 News and Updates",
        "snippet": "Senate election results for 2026.",
        "url": "https://foxnews.com/election-2026",
        "age_days": 0,
        "engine": "news_direct",
    }
    waec_hit = {
        "title": "WAEC 2026 Mathematics syllabus and exam breakdown",
        "snippet": "Official WAEC 2026 topics for Senior Secondary.",
        "url": "https://example.edu.ng/waec-2026-maths",
        "age_days": 120,
        "engine": "web",
    }

    s_fresh = _score_search_hit(fresh_hit, ["manchester", "united"], excluded_terms=["ronaldo"], prefer_fresh=True)
    s_old = _score_search_hit(old_hit, ["manchester", "united"], excluded_terms=["ronaldo"], prefer_fresh=True)
    s_ron = _score_search_hit(ronaldo_hit, ["manchester", "united"], excluded_terms=["ronaldo"], prefer_fresh=True)
    assert s_fresh > s_old + 8.0
    assert s_fresh > s_ron + 10.0

    # Off-topic Election 2026 news MUST lose decisively to WAEC 2026 Mathematics syllabus
    s_off = _score_search_hit(off_topic_hit, ["waec", "2026", "mathematics", "syllabus"], prefer_fresh=True)
    s_waec = _score_search_hit(waec_hit, ["waec", "2026", "mathematics", "syllabus"], prefer_fresh=True)
    assert s_waec > s_off + 15.0

    # Opaque Google News redirect URL is rejected immediately without scraping JS
    gnews_res = run_read_webpage("https://news.google.com/rss/articles/CBMiS2h0dHBzOi8vZXhhbXBsZS5jb20vYXJ0aWNsZQ")
    assert gnews_res["ok"] is False
    assert "google news" in str(gnews_res.get("error") or "").lower()

    # Closure JS & CMS telemetry headers are completely stripped
    dirty_html = """<!doctype html><html><head><title>Article</title>
    <script>"use strict";this.default_DotsSplashUi_desktop_ms=this.default_DotsSplashUi_desktop_ms||{};
    /* Copyright The Closure Library Authors. SPDX-License-Identifier: Apache-2.0 */</script></head>
    <body>
    "use strict";this.default_DotsSplashUi_desktop_ms=this.default_DotsSplashUi_desktop_ms||{};
    site: media | arena: soccer | pageType: stories | route: article_single
    <p>Manchester United academy players led a dramatic comeback victory at Old Trafford.</p>
    </body></html>"""
    title, text = extract_readable_text_from_html(dirty_html)
    assert title == "Article"
    assert "DotsSplashUi" not in text
    assert "Closure Library" not in text
    assert "use strict" not in text
    assert "pageType:" not in text
    assert "Manchester United academy players led a dramatic comeback victory" in text


def test_web_search_schema_and_prompt_include_freshness_and_live_date():
    from cognitara.services.copilot_schemas import READ_TOOL_SCHEMAS
    from cognitara.services.ai_agent_copilot import build_agent_system_prompt

    props = READ_TOOL_SCHEMAS["web_search"]["parameters"]["properties"]
    assert "freshness" in props
    assert set(props["freshness"]["enum"]) == {"day", "week", "month", "year", "any"}

    sys_prompt = build_agent_system_prompt(
        role="admin",
        page_context={"page_type": "dashboard"},
        nonce="testnonce123",
    )
    assert re.search(r"TODAY IS \d{4}-\d{2}-\d{2} UTC", sys_prompt)
    assert "news.google.com/rss/articles/" in sys_prompt


# ---------------------------------------------------------------------------
# Pillar 5: Offline Server Copilot Cloud AI Connection & Failover
# ---------------------------------------------------------------------------

def test_offline_ai_context_extracts_vault_lease_and_cloud_bearer():
    from app import create_app
    from cognitara.database import get_db_connection
    import cognitara.security.license_guard as lg_mod
    from cognitara.security.vault_store import RegistryAnchor, TripleAnchorVaultStore
    from cognitara.routes.teacher import _get_offline_ai_context

    tmpdir = tempfile.mkdtemp(prefix="cgn_v223_offline_ctx_")
    orig_guard = lg_mod._GLOBAL_GUARD
    orig_env = {k: os.environ.get(k) for k in ("COGNITARA_DATA_DIR", "COGNITARA_DB_NAME", "COGNITARA_CLOUD_BEARER", "COGNITARA_CLOUD_URL")}
    try:
        os.environ["COGNITARA_DATA_DIR"] = tmpdir
        os.environ["COGNITARA_DB_NAME"] = os.path.join(tmpdir, "exam.db")
        os.environ["COGNITARA_CLOUD_BEARER"] = "test-cloud-session-bearer-token"
        os.environ["COGNITARA_CLOUD_URL"] = "https://www.cognitara.net"

        vault = TripleAnchorVaultStore(
            db_conn_factory=get_db_connection,
            vault_path=os.path.join(tmpdir, "license_vault.dat"),
            registry_anchor=RegistryAnchor(fallback_file=os.path.join(tmpdir, "anchor_b.json"), force_file_backend=True),
        )
        guard = lg_mod.LicenseGuard(vault_store=vault, db_conn_factory=get_db_connection)
        guard._trial_marker_paths = lambda: [os.path.join(tmpdir, "trial_marker.json")]
        lg_mod._GLOBAL_GUARD = guard

        app = create_app()
        res = guard.activate_trial(school_name="Unit Test School")
        assert res.get("ok") is True

        with app.app_context():
            conn = get_db_connection()
            ctx = _get_offline_ai_context(conn)
            conn.close()

        assert ctx["lease_b64"], "_get_offline_ai_context must extract signed_lease from TripleAnchorVaultStore"
        decoded = json.loads(base64.urlsafe_b64decode(ctx["lease_b64"] + "===").decode("utf-8"))
        assert decoded["payload"]["plan_tier"] == "trial"
        assert decoded.get("trial_mac")
        assert ctx["cloud_bearer"] == "test-cloud-session-bearer-token"
        # Broken www.cognitara.net is automatically normalized to https://cognitara.net
        assert ctx["cloud_base"] == "https://cognitara.net"
    finally:
        lg_mod._GLOBAL_GUARD = orig_guard
        for k, v in orig_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        shutil.rmtree(tmpdir, ignore_errors=True)


def test_post_cloud_ai_json_failover_headers_and_byok_to_cloud_fallback():
    from cognitara.services.document_parser import post_cloud_ai_json, resolve_cloud_ai_candidate_bases
    from cognitara.services.ai_agent_copilot import _call_agent_llm_step

    bases = resolve_cloud_ai_candidate_bases("https://www.cognitara.net")
    assert bases[0] == "https://cognitara.net"
    assert "https://cognitara-cloud.vercel.app" in bases

    calls = []

    def fake_post(url, payload, headers, timeout=45):
        calls.append((url, dict(headers)))
        if url.startswith("https://cognitara.net/"):
            raise RuntimeError("Network unreachable: simulated primary outage")
        return {"ok": True, "step": {"type": "final", "reply_markdown": "Connected via Cloud mirror."}}

    ai_ctx = {
        "byok_provider": "gemini",
        "byok_key": "fake-broken-byok-key",
        "lease_b64": "dummy-lease-b64",
        "cloud_bearer": "dummy-bearer-token",
        "cloud_base": "https://cognitara.net",
    }

    with mock.patch("cognitara.services.document_parser._http_post_json", side_effect=fake_post):
        # Direct post_cloud_ai_json fails over from cognitara.net to cognitara-cloud.vercel.app with both headers
        r = post_cloud_ai_json(ai_ctx, "/api/v1/ai/copilot-chat", {"message": "hi"}, timeout=15)
        assert r["ok"] is True
        assert len(calls) == 2
        assert calls[0][0] == "https://cognitara.net/api/v1/ai/copilot-chat"
        assert calls[1][0] == "https://cognitara-cloud.vercel.app/api/v1/ai/copilot-chat"
        assert calls[1][1]["Content-Type"] == "application/json"
        assert calls[1][1]["x-cognitara-license-lease"] == "dummy-lease-b64"
        assert calls[1][1]["Authorization"] == "Bearer dummy-bearer-token"

        # _call_agent_llm_step automatically falls back from broken BYOK key to Cloud managed AI pool!
        with mock.patch(
            "cognitara.services.ai_agent_copilot._call_direct_byok_step",
            side_effect=RuntimeError("BYOK quota exceeded"),
        ):
            out = _call_agent_llm_step(
                ai_ctx=ai_ctx,
                role="admin",
                page_context={"page_type": "dashboard"},
                history=[],
                message="Hello",
                tool_observations=[],
                turn_id="t1",
            )
            assert out["provider"] == "ai"
            assert out["step"]["reply_markdown"] == "Connected via Cloud mirror."


def test_internal_cloud_context_endpoint_requires_desktop_token():
    from app import create_app

    tmpdir = tempfile.mkdtemp(prefix="cgn_v223_int_ctx_")
    orig_env = {k: os.environ.get(k) for k in ("COGNITARA_DATA_DIR", "COGNITARA_DB_NAME", "COGNITARA_DESKTOP_TOKEN", "COGNITARA_CLOUD_BEARER")}
    try:
        os.environ["COGNITARA_DATA_DIR"] = tmpdir
        os.environ["COGNITARA_DB_NAME"] = os.path.join(tmpdir, "exam.db")
        os.environ["COGNITARA_DESKTOP_TOKEN"] = "unit-test-desktop-secret-token"
        os.environ.pop("COGNITARA_CLOUD_BEARER", None)

        app = create_app()
        client = app.test_client()

        # Unauthenticated request must be rejected
        r_unauth = client.post("/api/internal/cloud-context", json={"cloud_bearer": "abc"})
        assert r_unauth.status_code in (401, 403)
        assert not os.environ.get("COGNITARA_CLOUD_BEARER")

        # Authenticated loopback Desktop call updates in-memory bearer
        r_ok = client.post(
            "/api/internal/cloud-context",
            json={"cloud_bearer": "live-cloud-bearer-xyz"},
            headers={"X-CogniTara-Desktop-Token": "unit-test-desktop-secret-token"},
        )
        assert r_ok.status_code == 200
        assert r_ok.get_json()["has_cloud_bearer"] is True
        assert os.environ.get("COGNITARA_CLOUD_BEARER") == "live-cloud-bearer-xyz"

        # Clearing on sign-out removes bearer
        r_clear = client.post(
            "/api/internal/cloud-context",
            json={"cloud_bearer": ""},
            headers={"X-CogniTara-Desktop-Token": "unit-test-desktop-secret-token"},
        )
        assert r_clear.status_code == 200
        assert r_clear.get_json()["has_cloud_bearer"] is False
        assert not os.environ.get("COGNITARA_CLOUD_BEARER")
    finally:
        for k, v in orig_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        shutil.rmtree(tmpdir, ignore_errors=True)
