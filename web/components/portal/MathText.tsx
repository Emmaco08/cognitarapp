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

const ALLOWED_RICH_TAGS = new Set([
  "b", "strong", "i", "em", "u", "s", "sub", "sup", "br", "hr",
  "p", "div", "span", "ul", "ol", "li", "code", "pre", "blockquote",
  "table", "thead", "tbody", "tr", "th", "td", "img",
]);
const VOID_RICH_TAGS = new Set(["br", "hr", "img"]);
const SAFE_IMG_SRC_RE =
  /^(?:https:\/\/[^\s"'<>]+|\/(?!\/)[^\s"'<>]+|data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+)$/i;

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlTag(raw: string): string {
  return raw.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Strict allowlist HTML sanitizer for synced rich-text/question snippets.
 * Eliminates XSS vectors (svg, img onerror, style, script, javascript: URLs, etc.)
 * while preserving benign formatting tags and safe raster image embeds.
 */
function sanitizeRichText(raw: string): string {
  const withoutDangerousBlocks = String(raw || "")
    .replace(/<(script|style|svg|math|iframe|object|embed|form|template|noscript)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  return withoutDangerousBlocks.replace(/<\/?([a-zA-Z][a-zA-Z0-9:-]*)(\s[^>]*)?\/?>/g, (full, rawTag, rawAttrs = "") => {
    const tag = String(rawTag || "").toLowerCase();
    if (!ALLOWED_RICH_TAGS.has(tag)) {
      return escapeHtmlTag(full);
    }
    const isClosing = full.startsWith("</");
    if (isClosing) {
      return VOID_RICH_TAGS.has(tag) ? "" : `</${tag}>`;
    }

    const keptAttrs: string[] = [];
    const attrRe = /([a-zA-Z][a-zA-Z0-9:-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(String(rawAttrs || ""))) !== null) {
      const attrName = m[1].toLowerCase();
      const attrVal = (m[2] ?? m[3] ?? m[4] ?? "").trim();
      if (attrName === "class") {
        const cleanClass = attrVal.replace(/[^a-zA-Z0-9 _-]/g, "").trim();
        if (cleanClass) keptAttrs.push(`class="${escapeHtmlAttr(cleanClass)}"`);
      } else if (tag === "img" && attrName === "src") {
        const normalizedSrc = attrVal.replace(/[\u0000-\u001f\u007f]/g, "").trim();
        if (SAFE_IMG_SRC_RE.test(normalizedSrc)) {
          keptAttrs.push(`src="${escapeHtmlAttr(normalizedSrc)}"`);
        }
      } else if (tag === "img" && attrName === "alt") {
        keptAttrs.push(`alt="${escapeHtmlAttr(attrVal.slice(0, 200))}"`);
      } else if ((tag === "td" || tag === "th") && (attrName === "colspan" || attrName === "rowspan")) {
        const n = Math.max(1, Math.min(20, Number.parseInt(attrVal, 10) || 1));
        keptAttrs.push(`${attrName}="${n}"`);
      }
    }

    if (tag === "img" && !keptAttrs.some((a) => a.startsWith("src="))) {
      return "";
    }
    const attrStr = keptAttrs.length ? ` ${keptAttrs.join(" ")}` : "";
    return VOID_RICH_TAGS.has(tag) ? `<${tag}${attrStr} />` : `<${tag}${attrStr}>`;
  });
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
