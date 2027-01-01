/**
 * CogniTara Studio: High-Speed Parallel Multi-Connection HTTP Range Downloader
 *
 * Accelerates GitHub Releases / CDN downloads (Delta Patches, Full Updates, and Setup)
 * by 4x-8x on high-latency networks using dynamic work-stealing HTTP Range segments,
 * keep-alive connection pooling, TCP_NODELAY, automatic stalled-segment recovery,
 * and Electron-safe `original-fs` file I/O (never intercepted by ASAR).
 */

import * as crypto from "crypto";
import * as fs from "fs";
import * as http from "http";
import * as https from "https";
import * as path from "path";

export const rawFs: typeof fs = (() => {
  try {
    // Electron patches `fs` to treat any path containing `.asar` as a virtual archive.
    // `original-fs` bypasses ASAR interception completely so staging/hashing/writing
    // `resources/app.asar` never throws "Invalid package ...app.asar".
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require("original-fs") as typeof fs;
  } catch {
    return fs;
  }
})();

export interface FastDownloadProgress {
  transferred: number;
  total: number;
  percent: number;
  bytesPerSecond: number;
  etaSeconds: number | null;
  connections: number;
}

export interface FastDownloadOptions {
  url: string;
  destPath: string;
  userAgent?: string;
  minBytes?: number;
  /** Override parallel socket count (defaults to 6 for <=16 MB, 8 for >16 MB). */
  concurrency?: number;
  /** Override segment size in bytes (defaults to 512 KB for <=16 MB, 1 MB for >16 MB). */
  segmentSizeBytes?: number;
  /** Minimum file size before enabling parallel Range workers (default 256 KB). */
  minParallelBytes?: number;
  maxRetriesPerSegment?: number;
  stallTimeoutMs?: number;
  signal?: AbortSignal;
  onProgress?: (progress: FastDownloadProgress) => void;
}

export interface FastDownloadResult {
  path: string;
  sha256: string;
  size: number;
  parallelUsed: boolean;
  connectionsUsed: number;
}

type ProbeOutcome =
  | {
      mode: "parallel";
      finalUrl: string;
      totalBytes: number;
    }
  | {
      mode: "single";
      finalUrl: string;
      totalBytes: number;
    }
  | {
      mode: "direct";
      finalUrl: string;
      size: number;
      sha256: string;
    };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isCanceled(signal?: AbortSignal): boolean {
  return Boolean(signal && signal.aborted);
}

export function computeRawFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = rawFs.createReadStream(filePath, { highWaterMark: 512 * 1024 });
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex").toLowerCase()));
    stream.on("error", reject);
  });
}

function writeBufferAtOffset(fd: number, buf: Buffer, position: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let offset = 0;
    const step = () => {
      rawFs.write(fd, buf, offset, buf.length - offset, position + offset, (err, written) => {
        if (err) return reject(err);
        offset += written;
        if (offset < buf.length) {
          step();
        } else {
          resolve();
        }
      });
    };
    step();
  });
}

class SlidingSpeedMeter {
  private samples: Array<{ t: number; bytes: number }> = [];
  private readonly windowMs: number;

  constructor(windowMs = 2500) {
    this.windowMs = windowMs;
  }

  public record(bytes: number, now = Date.now()): void {
    if (bytes <= 0) return;
    this.samples.push({ t: now, bytes });
    this.prune(now);
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    while (this.samples.length > 0 && this.samples[0].t < cutoff) {
      this.samples.shift();
    }
  }

  public getBytesPerSecond(now = Date.now()): number {
    this.prune(now);
    if (this.samples.length === 0) return 0;
    let sum = 0;
    for (const s of this.samples) sum += s.bytes;
    const spanMs = Math.max(250, now - this.samples[0].t);
    return Math.round((sum / spanMs) * 1000);
  }
}

function pipeHttpResponseToPart(
  req: http.ClientRequest,
  res: http.IncomingMessage,
  partPath: string,
  minBytes: number,
  stallTimeoutMs: number,
  signal?: AbortSignal,
  onProgress?: (progress: FastDownloadProgress) => void
): Promise<{ size: number; sha256: string }> {
  return new Promise((resolve, reject) => {
    const total = parseInt(String(res.headers["content-length"] || "0"), 10) || 0;
    const hash = crypto.createHash("sha256");
    const out = rawFs.createWriteStream(partPath, { highWaterMark: 256 * 1024 });
    const meter = new SlidingSpeedMeter(2500);
    let settled = false;
    let transferred = 0;
    let lastEmit = 0;
    let stallTimer: NodeJS.Timeout | null = null;

    try {
      req.setTimeout(0);
    } catch {
      // ignore
    }

    const clearStall = () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      clearStall();
      signal?.removeEventListener("abort", onAbort);
      try {
        out.destroy();
      } catch {
        // ignore
      }
      reject(err);
    };

    const resetStall = () => {
      clearStall();
      stallTimer = setTimeout(() => {
        req.destroy(new Error("Download stalled while waiting for data."));
      }, stallTimeoutMs);
    };

    const onAbort = () => {
      req.destroy(new Error("DOWNLOAD_CANCELED"));
      fail(new Error("DOWNLOAD_CANCELED"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    req.on("error", (err) => {
      if (settled) return;
      if (isCanceled(signal)) return fail(new Error("DOWNLOAD_CANCELED"));
      fail(err);
    });

    resetStall();

    res.on("data", (chunk: Buffer) => {
      if (settled || isCanceled(signal)) {
        req.destroy(new Error("DOWNLOAD_CANCELED"));
        return;
      }
      resetStall();
      transferred += chunk.length;
      hash.update(chunk);
      const now = Date.now();
      meter.record(chunk.length, now);
      if (onProgress && (now - lastEmit >= 110 || (total > 0 && transferred >= total))) {
        const bps = meter.getBytesPerSecond(now);
        const pct =
          total > 0
            ? Math.max(0, Math.min(99.5, Math.round((transferred / total) * 1000) / 10))
            : 0;
        const etaSeconds =
          total > 0 && bps > 0 ? Math.max(0, Math.ceil((total - transferred) / bps)) : null;
        onProgress({
          transferred,
          total,
          percent: pct,
          bytesPerSecond: bps,
          etaSeconds,
          connections: 1,
        });
        lastEmit = now;
      }
    });

    res.on("error", (err) => fail(err));
    out.on("error", (err) => fail(err));
    out.on("finish", () => {
      if (settled) return;
      clearStall();
      signal?.removeEventListener("abort", onAbort);
      if (isCanceled(signal)) return fail(new Error("DOWNLOAD_CANCELED"));
      out.close(() => {
        if (settled) return;
        try {
          const st = rawFs.statSync(partPath);
          if (st.size < minBytes || (total > 0 && st.size !== total)) {
            return fail(new Error("Downloaded update package is incomplete."));
          }
          settled = true;
          resolve({ size: st.size, sha256: hash.digest("hex").toLowerCase() });
        } catch (err) {
          fail(err instanceof Error ? err : new Error(String(err)));
        }
      });
    });

    res.pipe(out);
  });
}

/**
 * Resolves HTTP redirects once and probes byte-range support using `GET` + `Range: bytes=0-0`.
 * - If the server responds `206 Partial Content` and size >= minParallelBytes, returns `"parallel"`
 *   so multi-connection Range workers pull segments concurrently.
 * - If the server ignores `Range` and responds `200 OK`, streams that exact response directly into
 *   `partPath` in one single HTTP round-trip without wasting a second request.
 */
function probeOrStreamDirect(
  initialUrl: string,
  partPath: string,
  userAgent: string,
  minBytes: number,
  minParallelBytes: number,
  stallTimeoutMs: number,
  signal?: AbortSignal,
  onProgress?: (progress: FastDownloadProgress) => void,
  maxHops = 8
): Promise<ProbeOutcome> {
  return new Promise((resolve, reject) => {
    const visit = (currentUrl: string, hops: number) => {
      if (isCanceled(signal)) return reject(new Error("DOWNLOAD_CANCELED"));
      if (hops <= 0) {
        return reject(new Error("Too many redirects while preparing update download."));
      }
      let parsed: URL;
      try {
        parsed = new URL(currentUrl);
      } catch (err) {
        return reject(err);
      }

      const isHttp = parsed.protocol === "http:";
      const transport = isHttp ? http : https;
      let settled = false;
      let handedOff = false;

      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        fn();
      };

      const req = transport.get(
        parsed,
        {
          headers: {
            "User-Agent": userAgent,
            Accept: "application/octet-stream, */*",
            Range: "bytes=0-0",
          },
        },
        (res) => {
          const status = res.statusCode || 0;
          if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
            res.resume();
            const nextUrl = new URL(res.headers.location, currentUrl).toString();
            signal?.removeEventListener("abort", onAbort);
            return visit(nextUrl, hops - 1);
          }
          if (status === 404) {
            res.resume();
            return finish(() => reject(new Error("ASSET_NOT_FOUND")));
          }
          if (status === 206) {
            const cr = String(res.headers["content-range"] || "");
            const match = cr.match(/bytes\s+\d+-\d+\/(\d+)/i);
            const totalBytes = match ? parseInt(match[1], 10) : 0;
            res.resume();
            const validTotal = Number.isFinite(totalBytes) ? totalBytes : 0;
            if (validTotal >= minParallelBytes) {
              return finish(() =>
                resolve({
                  mode: "parallel",
                  finalUrl: currentUrl,
                  totalBytes: validTotal,
                })
              );
            }
            return finish(() =>
              resolve({
                mode: "single",
                finalUrl: currentUrl,
                totalBytes: validTotal,
              })
            );
          }
          if (status >= 200 && status < 300) {
            // Server ignored Range header and sent the full payload: stream it directly in 1 request!
            handedOff = true;
            signal?.removeEventListener("abort", onAbort);
            pipeHttpResponseToPart(req, res, partPath, minBytes, stallTimeoutMs, signal, onProgress)
              .then((direct) =>
                finish(() =>
                  resolve({
                    mode: "direct",
                    finalUrl: currentUrl,
                    size: direct.size,
                    sha256: direct.sha256,
                  })
                )
              )
              .catch((err) => finish(() => reject(err)));
            return;
          }
          res.resume();
          return finish(() => reject(new Error(`Update download failed with HTTP ${status}.`)));
        }
      );

      const onAbort = () => {
        req.destroy(new Error("DOWNLOAD_CANCELED"));
        finish(() => reject(new Error("DOWNLOAD_CANCELED")));
      };
      signal?.addEventListener("abort", onAbort, { once: true });

      req.on("socket", (sock) => {
        try {
          sock.setNoDelay(true);
        } catch {
          // ignore
        }
      });

      req.setTimeout(stallTimeoutMs, () => {
        if (!handedOff) {
          req.destroy(new Error("Connection timed out while checking update download."));
        }
      });

      req.on("error", (err) => {
        if (settled || handedOff) return;
        if (isCanceled(signal)) {
          return finish(() => reject(new Error("DOWNLOAD_CANCELED")));
        }
        finish(() => reject(err));
      });
    };

    visit(initialUrl, maxHops);
  });
}

function resolveRedirectedUrl(
  initialUrl: string,
  userAgent: string,
  signal?: AbortSignal,
  maxHops = 8,
  timeoutMs = 20_000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const visit = (currentUrl: string, hops: number) => {
      if (isCanceled(signal)) return reject(new Error("DOWNLOAD_CANCELED"));
      if (hops <= 0) {
        return reject(new Error("Too many redirects while refreshing download URL."));
      }
      let parsed: URL;
      try {
        parsed = new URL(currentUrl);
      } catch (err) {
        return reject(err);
      }

      const isHttp = parsed.protocol === "http:";
      const transport = isHttp ? http : https;
      let settled = false;

      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        fn();
      };

      const req = transport.get(
        parsed,
        {
          headers: {
            "User-Agent": userAgent,
            Accept: "application/octet-stream, */*",
            Range: "bytes=0-0",
          },
        },
        (res) => {
          const status = res.statusCode || 0;
          if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
            res.resume();
            signal?.removeEventListener("abort", onAbort);
            return visit(new URL(res.headers.location, currentUrl).toString(), hops - 1);
          }
          if (status === 206 || (status >= 200 && status < 300)) {
            req.destroy();
            return finish(() => resolve(currentUrl));
          }
          res.resume();
          return finish(() => reject(new Error(`Signed URL refresh failed with HTTP ${status}.`)));
        }
      );

      const onAbort = () => {
        req.destroy(new Error("DOWNLOAD_CANCELED"));
        finish(() => reject(new Error("DOWNLOAD_CANCELED")));
      };
      signal?.addEventListener("abort", onAbort, { once: true });

      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error("Connection timed out while refreshing download URL."));
      });

      req.on("error", (err) => {
        if (settled) return;
        if (isCanceled(signal)) return finish(() => reject(new Error("DOWNLOAD_CANCELED")));
        finish(() => reject(err));
      });
    };

    visit(initialUrl, maxHops);
  });
}

function downloadSingleStream(
  url: string,
  partPath: string,
  userAgent: string,
  minBytes: number,
  stallTimeoutMs: number,
  signal?: AbortSignal,
  onProgress?: (progress: FastDownloadProgress) => void
): Promise<{ size: number; sha256: string }> {
  return new Promise((resolve, reject) => {
    const visit = (currentUrl: string, hops: number) => {
      if (isCanceled(signal)) return reject(new Error("DOWNLOAD_CANCELED"));
      if (hops <= 0) {
        return reject(new Error("Too many redirects while downloading update package."));
      }
      let parsed: URL;
      try {
        parsed = new URL(currentUrl);
      } catch (err) {
        return reject(err);
      }

      const isHttp = parsed.protocol === "http:";
      const transport = isHttp ? http : https;
      let settled = false;
      let handedOff = false;

      const req = transport.get(
        parsed,
        {
          headers: {
            "User-Agent": userAgent,
            Accept: "application/octet-stream, */*",
          },
        },
        (res) => {
          const status = res.statusCode || 0;
          if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
            res.resume();
            signal?.removeEventListener("abort", onAbort);
            return visit(new URL(res.headers.location, currentUrl).toString(), hops - 1);
          }
          if (status === 404) {
            res.resume();
            signal?.removeEventListener("abort", onAbort);
            return reject(new Error("ASSET_NOT_FOUND"));
          }
          if (status < 200 || status >= 300) {
            res.resume();
            signal?.removeEventListener("abort", onAbort);
            return reject(new Error(`Update download failed with HTTP ${status}.`));
          }

          handedOff = true;
          signal?.removeEventListener("abort", onAbort);
          pipeHttpResponseToPart(req, res, partPath, minBytes, stallTimeoutMs, signal, onProgress)
            .then((result) => {
              if (!settled) {
                settled = true;
                resolve(result);
              }
            })
            .catch((err) => {
              if (!settled) {
                settled = true;
                reject(err);
              }
            });
        }
      );

      const onAbort = () => {
        req.destroy(new Error("DOWNLOAD_CANCELED"));
        if (!settled) {
          settled = true;
          reject(new Error("DOWNLOAD_CANCELED"));
        }
      };
      signal?.addEventListener("abort", onAbort, { once: true });

      req.on("socket", (sock) => {
        try {
          sock.setNoDelay(true);
        } catch {
          // ignore
        }
      });

      req.setTimeout(stallTimeoutMs, () => {
        if (!handedOff) {
          req.destroy(new Error("Download timed out while connecting to server."));
        }
      });

      req.on("error", (err) => {
        if (settled || handedOff) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        if (isCanceled(signal)) return reject(new Error("DOWNLOAD_CANCELED"));
        reject(err);
      });
    };

    visit(url, 8);
  });
}

class RangeNotSupportedError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "RangeNotSupportedError";
  }
}

class SignedUrlExpiredError extends Error {
  constructor(status: number) {
    super(`Signed download URL returned HTTP ${status}`);
    this.name = "SignedUrlExpiredError";
  }
}

function downloadSingleSegment(
  url: string,
  fd: number,
  start: number,
  end: number,
  userAgent: string,
  stallTimeoutMs: number,
  signal: AbortSignal | undefined,
  onBytesDelta: (delta: number) => void
): Promise<void> {
  const expectedLen = end - start + 1;

  return new Promise((resolve, reject) => {
    if (isCanceled(signal)) return reject(new Error("DOWNLOAD_CANCELED"));

    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch (err) {
      return reject(err);
    }

    const isHttp = parsed.protocol === "http:";
    const transport = isHttp ? http : https;
    let settled = false;
    let received = 0;
    let writePos = start;
    let writeChain = Promise.resolve();
    let stallTimer: NodeJS.Timeout | null = null;

    const clearStall = () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      clearStall();
      signal?.removeEventListener("abort", onAbort);
      if (received > 0) {
        onBytesDelta(-received);
        received = 0;
      }
      reject(err);
    };

    const req = transport.get(
      parsed,
      {
        headers: {
          "User-Agent": userAgent,
          Accept: "application/octet-stream, */*",
          Range: `bytes=${start}-${end}`,
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status === 403 || status === 410) {
          res.resume();
          return fail(new SignedUrlExpiredError(status));
        }
        if (status === 200) {
          req.destroy();
          return fail(new RangeNotSupportedError("Server ignored Range header and returned HTTP 200."));
        }
        if (status !== 206) {
          res.resume();
          return fail(new Error(`Range segment download failed with HTTP ${status}.`));
        }

        const resetStall = () => {
          clearStall();
          stallTimer = setTimeout(() => {
            req.destroy(new Error(`Segment ${start}-${end} stalled after ${stallTimeoutMs}ms.`));
          }, stallTimeoutMs);
        };
        resetStall();

        res.on("data", (chunk: Buffer) => {
          if (settled || isCanceled(signal)) {
            req.destroy(new Error("DOWNLOAD_CANCELED"));
            return;
          }
          resetStall();
          const remaining = expectedLen - received;
          if (remaining <= 0) return;
          const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
          const targetPos = writePos;
          writePos += slice.length;
          received += slice.length;
          onBytesDelta(slice.length);

          // Copy slice if subarray or queue sequential offset write on fd
          const copy = Buffer.from(slice);
          writeChain = writeChain.then(() => {
            if (settled || isCanceled(signal)) return;
            return writeBufferAtOffset(fd, copy, targetPos);
          });
          writeChain.catch((wErr) => {
            req.destroy();
            failWithDrain(wErr instanceof Error ? wErr : new Error(String(wErr)));
          });
        });

        res.on("error", (err) => failWithDrain(err));

        res.on("end", () => {
          if (settled) return;
          clearStall();
          if (isCanceled(signal)) {
            return failWithDrain(new Error("DOWNLOAD_CANCELED"));
          }
          if (received !== expectedLen) {
            return failWithDrain(
              new Error(`Truncated segment ${start}-${end}: got ${received} of ${expectedLen} bytes.`)
            );
          }
          writeChain
            .then(() => {
              if (settled) return;
              settled = true;
              signal?.removeEventListener("abort", onAbort);
              resolve();
            })
            .catch((wErr) => failWithDrain(wErr instanceof Error ? wErr : new Error(String(wErr))));
        });
      }
    );

    const failWithDrain = (err: Error) => {
      if (settled) return;
      settled = true;
      clearStall();
      signal?.removeEventListener("abort", onAbort);
      try {
        req.destroy();
      } catch {
        // ignore
      }
      // Wait for any already-dispatched libuv rawFs.write(fd, ...) to complete before settling
      // so the caller never closes fd while a worker write is still in flight.
      writeChain
        .catch(() => {})
        .finally(() => {
          if (received > 0) {
            onBytesDelta(-received);
          }
          reject(err);
        });
    };

    const onAbort = () => {
      req.destroy(new Error("DOWNLOAD_CANCELED"));
      failWithDrain(new Error("DOWNLOAD_CANCELED"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    req.on("socket", (sock) => {
      try {
        sock.setNoDelay(true);
      } catch {
        // ignore
      }
    });

    req.setTimeout(stallTimeoutMs, () => {
      req.destroy(new Error(`Segment ${start}-${end} timed out.`));
    });

    req.on("error", (err) => {
      if (settled) return;
      if (isCanceled(signal)) return failWithDrain(new Error("DOWNLOAD_CANCELED"));
      failWithDrain(err);
    });
  });
}

/**
 * Downloads a remote file at maximum speed using parallel HTTP Range connections
 * when supported, with automatic transparent fallback to a tuned single stream.
 */
export async function fastDownloadFile(options: FastDownloadOptions): Promise<FastDownloadResult> {
  const {
    url,
    destPath,
    userAgent = "CogniTara-Studio-Updater/2.28.2",
    minBytes = 64 * 1024,
    minParallelBytes = 256 * 1024,
    maxRetriesPerSegment = 3,
    stallTimeoutMs = 20_000,
    signal,
    onProgress,
  } = options;

  if (isCanceled(signal)) {
    throw new Error("DOWNLOAD_CANCELED");
  }

  rawFs.mkdirSync(path.dirname(destPath), { recursive: true });
  const partPath = `${destPath}.part`;
  try {
    if (rawFs.existsSync(partPath)) rawFs.unlinkSync(partPath);
  } catch {
    // ignore stale part cleanup
  }

  const cleanupPart = () => {
    try {
      if (rawFs.existsSync(partPath)) rawFs.unlinkSync(partPath);
    } catch {
      // ignore
    }
  };

  let probe: ProbeOutcome;
  try {
    probe = await probeOrStreamDirect(
      url,
      partPath,
      userAgent,
      minBytes,
      minParallelBytes,
      stallTimeoutMs,
      signal,
      onProgress,
      8
    );
  } catch (err) {
    cleanupPart();
    throw err;
  }

  if (isCanceled(signal)) {
    cleanupPart();
    throw new Error("DOWNLOAD_CANCELED");
  }

  if (probe.mode === "direct") {
    try {
      if (rawFs.existsSync(destPath)) rawFs.unlinkSync(destPath);
      rawFs.renameSync(partPath, destPath);
      return {
        path: destPath,
        sha256: probe.sha256,
        size: probe.size,
        parallelUsed: false,
        connectionsUsed: 1,
      };
    } catch (err) {
      cleanupPart();
      throw err;
    }
  }

  if (probe.mode === "single") {
    try {
      const single = await downloadSingleStream(
        probe.finalUrl,
        partPath,
        userAgent,
        minBytes,
        stallTimeoutMs,
        signal,
        onProgress
      );
      if (rawFs.existsSync(destPath)) rawFs.unlinkSync(destPath);
      rawFs.renameSync(partPath, destPath);
      return {
        path: destPath,
        sha256: single.sha256,
        size: single.size,
        parallelUsed: false,
        connectionsUsed: 1,
      };
    } catch (err) {
      cleanupPart();
      throw err;
    }
  }

  const totalBytes = probe.totalBytes;
  const defaultConcurrency = totalBytes > 16 * 1024 * 1024 ? 8 : 6;
  const defaultSegSize = totalBytes > 16 * 1024 * 1024 ? 1024 * 1024 : 512 * 1024;
  const segmentSize = Math.max(64 * 1024, options.segmentSizeBytes || defaultSegSize);

  const segments: Array<{ start: number; end: number }> = [];
  for (let start = 0; start < totalBytes; start += segmentSize) {
    const end = Math.min(totalBytes - 1, start + segmentSize - 1);
    segments.push({ start, end });
  }

  const concurrency = Math.max(
    1,
    Math.min(options.concurrency || defaultConcurrency, segments.length)
  );

  let activeUrl = probe.finalUrl;
  let refreshPromise: Promise<string> | null = null;
  const refreshActiveUrl = async (): Promise<string> => {
    if (!refreshPromise) {
      refreshPromise = resolveRedirectedUrl(url, userAgent, signal, 8, stallTimeoutMs)
        .then((nextUrl) => {
          activeUrl = nextUrl;
          return activeUrl;
        })
        .finally(() => {
          refreshPromise = null;
        });
    }
    return refreshPromise;
  };

  let fd: number | null = null;
  let fallBackToSingle = false;

  try {
    fd = rawFs.openSync(partPath, "w");
    let nextIdx = 0;
    let transferred = 0;
    let lastEmit = 0;
    const meter = new SlidingSpeedMeter(2500);
    const localAbort = new AbortController();

    const forwardExternalAbort = () => localAbort.abort();
    signal?.addEventListener("abort", forwardExternalAbort, { once: true });

    const emitProgress = (force = false) => {
      if (!onProgress) return;
      const now = Date.now();
      if (!force && now - lastEmit < 100) return;
      const bps = meter.getBytesPerSecond(now);
      const clamped = Math.max(0, Math.min(totalBytes, transferred));
      const pct = Math.max(0, Math.min(99.5, Math.round((clamped / totalBytes) * 1000) / 10));
      const etaSeconds =
        bps > 0 ? Math.max(0, Math.ceil((totalBytes - clamped) / bps)) : null;
      onProgress({
        transferred: clamped,
        total: totalBytes,
        percent: pct,
        bytesPerSecond: bps,
        etaSeconds,
        connections: concurrency,
      });
      lastEmit = now;
    };

    const onBytesDelta = (delta: number) => {
      transferred = Math.max(0, transferred + delta);
      if (delta > 0) {
        meter.record(delta);
      }
      emitProgress(false);
    };

    const worker = async (): Promise<void> => {
      while (!localAbort.signal.aborted) {
        const idx = nextIdx++;
        if (idx >= segments.length) return;
        const seg = segments[idx];

        let attempt = 0;
        let done = false;
        while (!done) {
          if (localAbort.signal.aborted) throw new Error("DOWNLOAD_CANCELED");
          try {
            await downloadSingleSegment(
              activeUrl,
              fd as number,
              seg.start,
              seg.end,
              userAgent,
              stallTimeoutMs,
              localAbort.signal,
              onBytesDelta
            );
            done = true;
          } catch (err) {
            if (isCanceled(signal) || (err instanceof Error && err.message === "DOWNLOAD_CANCELED")) {
              throw new Error("DOWNLOAD_CANCELED");
            }
            if (err instanceof RangeNotSupportedError) {
              fallBackToSingle = true;
              localAbort.abort();
              throw err;
            }
            if (err instanceof SignedUrlExpiredError && attempt < maxRetriesPerSegment) {
              attempt++;
              try {
                await refreshActiveUrl();
              } catch (refreshErr) {
                localAbort.abort();
                throw refreshErr;
              }
              continue;
            }
            attempt++;
            if (attempt > maxRetriesPerSegment) {
              localAbort.abort();
              throw err;
            }
            await sleep(Math.min(1800, 300 * attempt));
          }
        }
      }
    };

    const workerPromises = Array.from({ length: concurrency }, () => worker());
    try {
      const results = await Promise.allSettled(workerPromises);
      const firstRejected = results.find(
        (r): r is PromiseRejectedResult => r.status === "rejected"
      );
      if (firstRejected) {
        throw firstRejected.reason;
      }
    } finally {
      localAbort.abort();
      await Promise.allSettled(workerPromises);
      signal?.removeEventListener("abort", forwardExternalAbort);
    }

    emitProgress(true);
    rawFs.closeSync(fd);
    fd = null;

    const st = rawFs.statSync(partPath);
    if (st.size < minBytes || st.size !== totalBytes) {
      throw new Error(
        `Downloaded update package size mismatch (expected ${totalBytes} bytes, got ${st.size}).`
      );
    }

    const sha256 = await computeRawFileSha256(partPath);
    if (rawFs.existsSync(destPath)) rawFs.unlinkSync(destPath);
    rawFs.renameSync(partPath, destPath);

    return {
      path: destPath,
      sha256,
      size: st.size,
      parallelUsed: true,
      connectionsUsed: concurrency,
    };
  } catch (err) {
    if (fd !== null) {
      try {
        rawFs.closeSync(fd);
      } catch {
        // ignore
      }
      fd = null;
    }
    cleanupPart();

    if (fallBackToSingle && !isCanceled(signal)) {
      try {
        const single = await downloadSingleStream(
          activeUrl,
          partPath,
          userAgent,
          minBytes,
          stallTimeoutMs,
          signal,
          onProgress
        );
        if (rawFs.existsSync(destPath)) rawFs.unlinkSync(destPath);
        rawFs.renameSync(partPath, destPath);
        return {
          path: destPath,
          sha256: single.sha256,
          size: single.size,
          parallelUsed: false,
          connectionsUsed: 1,
        };
      } catch (singleErr) {
        cleanupPart();
        throw singleErr;
      }
    }

    throw err;
  }
}
