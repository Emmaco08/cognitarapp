"use client";

import React, { useEffect, useState } from "react";

declare global {
  interface Window {
    katex?: {
      renderToString: (expr: string, opts?: Record<string, unknown>) => string;
    };
    __ctMhchemLoaded?: boolean;
    __ctKatexPromise?: Promise<boolean>;
  }
}

function loadStaticKatex(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.katex && window.__ctMhchemLoaded) return Promise.resolve(true);
  if (window.__ctKatexPromise) return window.__ctKatexPromise;

  window.__ctKatexPromise = new Promise<boolean>((resolve) => {
    if (!document.getElementById("ct-katex-css")) {
      const link = document.createElement("link");
      link.id = "ct-katex-css";
      link.rel = "stylesheet";
      link.href = "/katex/katex.min.css";
      document.head.appendChild(link);
    }

    const loadScript = (src: string, id: string) =>
      new Promise<boolean>((res) => {
        const existing = document.getElementById(id) as HTMLScriptElement | null;
        if (existing) {
          if (existing.dataset.loaded === "1") {
            res(true);
            return;
          }
          existing.addEventListener("load", () => res(true), { once: true });
          existing.addEventListener("error", () => res(false), { once: true });
          return;
        }
        const s = document.createElement("script");
        s.id = id;
        s.src = src;
        s.async = true;
        s.onload = () => {
          s.dataset.loaded = "1";
          res(true);
        };
        s.onerror = () => res(false);
        document.head.appendChild(s);
      });

    loadScript("/katex/katex.min.js", "ct-katex-js")
      .then((ok) => {
        if (!ok) return false;
        return loadScript("/katex/contrib/mhchem.min.js", "ct-katex-mhchem").then((mOk) => {
          if (mOk) window.__ctMhchemLoaded = true;
          return true;
        });
      })
      .then(() => resolve(Boolean(window.katex)))
      .catch(() => resolve(false));
  });

  return window.__ctKatexPromise;
}

function hasMathSyntax(text: string): boolean {
  return /\$\$[\s\S]+?\$\$|\$[^$]+?\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]/.test(text);
}

/**
 * Strips dangerous tags/attributes from synced HTML snippets while preserving
 * benign formatting tags (span, sup, sub, b, strong, i, em, u, br, p, table, img data/https).
 */
function sanitizeRichText(raw: string): string {
  return String(raw || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<(iframe|object|embed|form|input|button)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(iframe|object|embed|input)[^>]*\/?>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript\s*:/gi, "");
}

function decodeHtmlEntitiesForMath(expr: string): string {
  return expr
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(
      /\\\\(frac|dfrac|tfrac|sqrt|ce|times|div|pm|mp|cdot|sum|int|lim|sin|cos|tan|sec|csc|cot|log|ln|pi|theta|alpha|beta|gamma|delta|lambda|mu|sigma|omega|infty|le|leq|ge|geq|ne|neq|approx|equiv|rightarrow|leftarrow|leftrightarrow|to|left|right|text|mathbf|mathrm|vec|hat|bar|overline|underline|binom|begin|end|matrix|pmatrix|bmatrix|vmatrix|cases|quad|qquad|circ|angle|triangle|perp|parallel)/g,
      "\\$1"
    );
}

function renderWithKatex(html: string): string {
  const katex = typeof window !== "undefined" ? window.katex : undefined;
  if (!katex) return html;

  const renderExpr = (expr: string, displayMode: boolean) => {
    try {
      return katex.renderToString(decodeHtmlEntitiesForMath(expr.trim()), {
        displayMode,
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch {
      return expr;
    }
  };

  let out = html;
  out = out.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => renderExpr(m, true));
  out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => renderExpr(m, true));
  out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => renderExpr(m, false));
  out = out.replace(/\$([^$]+?)\$/g, (_, m) => {
    if (/\n\s*\n/.test(m)) return `$${m}$`;
    return renderExpr(m, false);
  });
  return out;
}

export function MathText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const safe = sanitizeRichText(text);
  const needsMath = hasMathSyntax(safe);
  const [ready, setReady] = useState<boolean>(() =>
    typeof window !== "undefined" ? Boolean(window.katex && window.__ctMhchemLoaded) : false
  );

  useEffect(() => {
    if (!needsMath || ready) return;
    let alive = true;
    void loadStaticKatex().then((ok) => {
      if (alive && ok) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [needsMath, ready]);

  const html = needsMath && ready ? renderWithKatex(safe) : safe;

  return (
    <span
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
