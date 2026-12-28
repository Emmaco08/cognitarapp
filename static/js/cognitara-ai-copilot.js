/* ==========================================================================
   CogniTara Global Agentic Copilot v5 (Offline Studio - All Admin & Teacher Pages)
   --------------------------------------------------------------------------
   - Editorial calm monochrome companion pane with living ambient aurora,
     server-persisted Chat History drawer, personalized actor profile,
     multimodal photo/file upload (PDF, DOCX, XLSX, CSV, TXT) for question
     extraction & Vision Q&A, progressive soft-edge streaming reveal, curved-arrow
     follow-ups, and per-reply action toolbar (feedback, regenerate, copy,
     export .md/.csv, read-aloud TTS).
   - Survives Admin PJAX swaps without duplicating listeners; strictly escapes
     HTML before Markdown/KaTeX; zero third-party AI vendor badges.
   - Backwards-compatible window.CogniTaraAiCopilot & window.CTCopilot APIs.
   ========================================================================== */
(function (window, document) {
  "use strict";

  if (window.__CT_COPILOT_V3_BOOTED__) return;
  window.__CT_COPILOT_V3_BOOTED__ = true;

  var LETTERS = ["A", "B", "C", "D"];

  var ICONS = {
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    send: '<path d="M12 19V5"/><path d="M5 12l7-7 7 7"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
    close: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
    menu: '<line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="16" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/>',
    newChat: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
    expand: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
    compact: '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
    chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    alert: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
    arrowRight: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
    spark: '<path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9L12 3z"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10.5" r="1.5"/><path d="M21 15l-5-5L5 19"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
    thumbUp: '<path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>',
    thumbUpFill: '<path fill="currentColor" stroke="currentColor" stroke-width="1.2" d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>',
    thumbDown: '<path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/>',
    thumbDownFill: '<path fill="currentColor" stroke="currentColor" stroke-width="1.2" d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/>',
    returnArrow: '<polyline points="15 10 20 15 15 20"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>',
    clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>',
    bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    regen: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
    pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    memory: '<path d="M12 2a7 7 0 0 0-7 7c0 2.7 1.5 5 3.7 6.2L9 19h6l.3-3.8C17.5 14 19 11.7 19 9a7 7 0 0 0-7-7z"/><line x1="9" y1="22" x2="15" y2="22"/>',
    print: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    globe: '<circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a14.5 14.5 0 0 1 0 18 14.5 14.5 0 0 1 0-18z"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  };

  var DISLIKE_REASONS = [
    { id: "wrong_answer", label: "Wrong or inaccurate" },
    { id: "ignored_instructions", label: "Didn't follow instructions" },
    { id: "forgot_context", label: "Forgot earlier chat" },
    { id: "tool_action_issue", label: "Wrong exam or action" },
    { id: "incomplete", label: "Incomplete or cut off" },
    { id: "formatting_math", label: "Formatting / math issue" },
  ];

  var LOCAL_TIME_GREETINGS = {
    early_bird: ["Early bird mode,", "Fresh morning start,", "Up before the bell,", "Good morning,"],
    morning: ["Good morning,", "Morning focus,", "Ready for today,", "What can I help with,"],
    afternoon: ["Good afternoon,", "Afternoon check-in,", "How can I help,", "Midday momentum,"],
    evening: ["Good evening,", "Evening prep,", "Wrapping up today,", "Planning ahead,"],
    late_night: ["Burning the midnight oil,", "Late-night prep,", "Quiet hours focus,", "Still at it,"],
  };

  function getLocalGreetingLead(rotIdx) {
    var h = new Date().getHours();
    var bucket = h >= 4 && h <= 7 ? "early_bird" : h >= 8 && h <= 11 ? "morning" : h >= 12 && h <= 16 ? "afternoon" : h >= 17 && h <= 20 ? "evening" : "late_night";
    var list = LOCAL_TIME_GREETINGS[bucket] || LOCAL_TIME_GREETINGS.morning;
    return list[Math.abs(Number(rotIdx || 0)) % list.length];
  }

  function greetingEndPunct(lead) {
    var s = String(lead || "").trim();
    if (/^(what|how|ready|need|where|which|shall|want)\b/i.test(s)) return "?";
    return "";
  }

  function normalizeTurnFollowups(rawFollowups, rawMode) {
    var list = Array.isArray(rawFollowups) ? rawFollowups : [];
    var out = [];
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var lbl = "";
      var prm = "";
      if (item && typeof item === "object") {
        lbl = String(item.label || item.text || item.prompt || "").trim();
        prm = String(item.prompt || item.label || "").trim();
      } else {
        lbl = String(item || "").trim();
        prm = lbl;
      }
      if (!lbl) continue;
      var key = lbl.toLowerCase();
      if (seen[key]) continue;
      seen[key] = true;
      out.push({ label: lbl, prompt: prm || lbl });
      if (out.length >= 2) break;
    }
    var m = String(rawMode || "").trim().toLowerCase();
    if (m !== "cards" && m !== "yes_no" && m !== "none") {
      m = out.length ? "cards" : "none";
    }
    if (!out.length) m = "none";
    if (m === "yes_no" && out.length > 1) out = out.slice(0, 1);
    return { mode: m, items: out };
  }

  function icoSvg(name, cls) {
    var key = Object.prototype.hasOwnProperty.call(ICONS, name) ? name : "spark";
    return (
      '<svg class="ct-cop-ico' +
      (cls ? " " + cls : "") +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[key] || "") +
      "</svg>"
    );
  }

  var SPARK_SVG =
    '<svg viewBox="0 0 32 32" fill="none">' +
    '<circle class="ct-cop-emblem__orbit" cx="16" cy="16" r="14.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="14 31.55"/>' +
    '<path class="ct-cop-emblem__star" fill="currentColor" d="M16 6C17.6 11.8 20.2 14.4 26 16C20.2 17.6 17.6 20.2 16 26C14.4 20.2 11.8 17.6 6 16C11.8 14.4 14.4 11.8 16 6Z"/>' +
    '<g class="ct-cop-emblem__sats">' +
    '<path class="ct-cop-emblem__spark" fill="currentColor" d="M26.5 1.7C27.11 3.9 28.1 4.89 30.3 5.5C28.1 6.11 27.11 7.1 26.5 9.3C25.89 7.1 24.9 6.11 22.7 5.5C24.9 4.89 25.89 3.9 26.5 1.7Z"/>' +
    '<circle class="ct-cop-emblem__dot" cx="26.5" cy="26" r="1.6" fill="currentColor"/>' +
    "</g></svg>";

  function prismEmblemHtml(size, stateName) {
    return (
      '<span class="ct-cop-emblem" data-size="' +
      (size || "md") +
      '" data-state="' +
      (stateName || "idle") +
      '" aria-hidden="true">' +
      SPARK_SVG +
      "</span>"
    );
  }

  function setEmblemState(host, nextState) {
    if (!host) return;
    var emb = host.classList && host.classList.contains("ct-cop-emblem") ? host : host.querySelector(".ct-cop-emblem");
    if (emb && emb.getAttribute("data-state") !== nextState) emb.setAttribute("data-state", nextState);
  }

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeRelativeHref(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s || !/^\/(?![\/\\])[^\x00-\x1f\x7f]*$/.test(s)) return null;
    return s;
  }

  function safeExternalHttpUrl(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s || !/^https?:\/\/[^\s<>"'`\x00-\x1f\x7f]+$/i.test(s)) return null;
    try {
      var u = new URL(s);
      if (u.protocol !== "https:" && u.protocol !== "http:") return null;
      return u.href;
    } catch (e) {
      return null;
    }
  }

  function isClosingQDuplicate(replyMd, closingQ) {
    var cq = String(closingQ || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!cq) return false;
    var md = String(replyMd || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!md) return false;
    return md.slice(-Math.max(cq.length + 40, 220)).indexOf(cq) !== -1;
  }

  function csrfHeaders(extra) {
    var h = Object.assign({}, extra || {});
    try {
      var meta = document.querySelector('meta[name="csrf-token"]');
      var tok = meta && meta.getAttribute("content");
      if (tok) h["X-CSRFToken"] = tok;
    } catch (e) {}
    return h;
  }

  function prefersReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (e) {
      return false;
    }
  }

  function hasSpeechSupport() {
    try {
      return typeof window.speechSynthesis !== "undefined" && typeof window.SpeechSynthesisUtterance !== "undefined";
    } catch (e) {
      return false;
    }
  }

  /* ---- XSS-Safe Markdown Renderer (escapes ALL HTML first, preserves $KaTeX$) ---- */
  function formatInlineMd(escapedLine) {
    var s = escapedLine;
    var codes = [];
    s = s.replace(/`([^`\n]+)`/g, function (_, inner) {
      var idx = codes.length;
      codes.push("<code>" + inner + "</code>");
      return "\u0000CODE" + idx + "\u0000";
    });
    var maths = [];
    s = s.replace(/\$\$[\s\S]+?\$\$|\$[^\n$]+\$/g, function (m) {
      var idx = maths.length;
      maths.push(m);
      return "\u0000MATH" + idx + "\u0000";
    });
    // Auto-repair malformed relative/external links like "[Exam Control] (/admin/exams-management)"
    s = s.replace(/\[([^\]\n]{1,120})\]\s+\((\/[A-Za-z0-9_\-\/?=&.%#]+|https?:\/\/[^\s)\n]+)\)/g, "[$1]($2)");
    s = s.replace(/\[([^\]\n]{1,120})\]\s+(\/[A-Za-z0-9_\-\/?=&.%#]+)/g, "[$1]($2)");
    var links = [];
    s = s.replace(/\[([^\]\n]{1,120})\]\(([^)\s\n]+)\)/g, function (_, rawLabel, rawHref) {
      var unescapedHref = String(rawHref || "").replace(/&amp;/g, "&");
      var safe = safeRelativeHref(unescapedHref);
      var ext = safe ? null : safeExternalHttpUrl(unescapedHref);
      var idx = links.length;
      if (safe) {
        var safeAttr = escHtml(safe);
        links.push('<a class="ct-cop-md__link" href="' + safeAttr + '" data-cop-nav="' + safeAttr + '">' + rawLabel + "</a>");
      } else if (ext) {
        var extAttr = escHtml(ext);
        links.push('<a class="ct-cop-md__link ct-cop-md__link--ext" href="' + extAttr + '" target="_blank" rel="noopener noreferrer">' + rawLabel + "</a>");
      } else {
        links.push(rawLabel);
      }
      return "\u0000LINK" + idx + "\u0000";
    });
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^\*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    s = s.replace(/\u0000LINK(\d+)\u0000/g, function (_, i) { return links[Number(i)]; });
    s = s.replace(/\u0000MATH(\d+)\u0000/g, function (_, i) { return maths[Number(i)]; });
    s = s.replace(/\u0000CODE(\d+)\u0000/g, function (_, i) { return codes[Number(i)]; });
    return s;
  }

  var CELL_ON_RE = /^(\u2705|\u2714\uFE0F?|\u2611\uFE0F?|\u2713)$/;
  var CELL_OFF_RE = /^(\u274C|\u274E|\u2716\uFE0F?|\u2717|\u2718)$/;
  var CELL_WORD_RE = /^(yes|no|true|false|active|inactive|published|draft|open|closed)$/i;
  var CELL_WORD_ON_RE = /^(yes|true|active|published|open)$/i;
  var CELL_BLANK_RE = /^(\u2014|\u2013|-|n\/a|none|null)$/i;
  var CELL_NUM_RE = /^[-+]?\d[\d,]*(\.\d+)?\s*(%|min|mins|s|pts)?$/i;

  function classifyCell(raw) {
    var t = String(raw == null ? "" : raw).trim();
    if (CELL_ON_RE.test(t)) return { kind: "pill", tone: "on", label: "Yes" };
    if (CELL_OFF_RE.test(t)) return { kind: "pill", tone: "off", label: "No" };
    if (CELL_WORD_RE.test(t)) return { kind: "pill", tone: CELL_WORD_ON_RE.test(t) ? "on" : "off", label: t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() };
    if (!t || CELL_BLANK_RE.test(t)) return { kind: "blank" };
    if (CELL_NUM_RE.test(t)) return { kind: "num", text: t };
    return { kind: "text", text: t };
  }

  function tableCellHtml(raw) {
    var c = classifyCell(raw);
    if (c.kind === "pill") {
      return (
        '<td><span class="ct-cop-pill" data-tone="' + c.tone + '">' +
        icoSvg(c.tone === "on" ? "check" : "close", "ct-cop-ico--sm") +
        escHtml(c.label) + "</span></td>"
      );
    }
    if (c.kind === "blank") return '<td><span class="ct-cop-muted">-</span></td>';
    if (c.kind === "num") return '<td class="is-num">' + escHtml(c.text) + "</td>";
    return '<td><div class="ct-cop-cell">' + formatInlineMd(escHtml(c.text)) + "</div></td>";
  }

  function renderMarkdownSafe(raw) {
    var src = String(raw == null ? "" : raw).replace(/\r\n/g, "\n");
    var blocks = [];
    src = src.replace(/```[^\n]*\n([\s\S]*?)```/g, function (_, code) {
      var idx = blocks.length;
      blocks.push("<pre><code>" + escHtml(code.replace(/\n$/, "")) + "</code></pre>");
      return "\n\u0000BLOCK" + idx + "\u0000\n";
    });

    var lines = src.split("\n");
    var html = [];
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();
      if (!trimmed) { i++; continue; }
      var bMatch = trimmed.match(/^\u0000BLOCK(\d+)\u0000$/);
      if (bMatch) { html.push(blocks[Number(bMatch[1])]); i++; continue; }
      if (/^(\-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        html.push('<hr class="ct-cop-md__hr">');
        i++;
        continue;
      }
      var hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (hMatch) {
        var lvl = hMatch[1].length;
        html.push("<h" + lvl + ">" + formatInlineMd(escHtml(hMatch[2])) + "</h" + lvl + ">");
        i++;
        continue;
      }
      if (trimmed.indexOf("> ") === 0 || trimmed === ">") {
        var qLines = [];
        while (i < lines.length && lines[i].trim().indexOf(">") === 0) {
          qLines.push(formatInlineMd(escHtml(lines[i].trim().replace(/^>\s?/, ""))));
          i++;
        }
        html.push("<blockquote>" + qLines.join("<br>") + "</blockquote>");
        continue;
      }
      if (
        trimmed.indexOf("|") !== -1 &&
        i + 1 < lines.length &&
        /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
      ) {
        var splitRow = function (r) {
          return r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim(); });
        };
        var headers = splitRow(lines[i]);
        i += 2;
        var rowsHtml = [];
        while (i < lines.length && lines[i].trim() && lines[i].indexOf("|") !== -1) {
          var cells = splitRow(lines[i]);
          rowsHtml.push(
            "<tr>" +
              headers.map(function (_, ci) { return tableCellHtml(cells[ci] == null ? "" : cells[ci]); }).join("") +
              "</tr>"
          );
          i++;
        }
        html.push(
          '<div class="ct-cop-md__tablewrap"><table><thead><tr>' +
            headers.map(function (h) { return "<th>" + formatInlineMd(escHtml(h)) + "</th>"; }).join("") +
            "</tr></thead><tbody>" +
            rowsHtml.join("") +
            "</tbody></table></div>"
        );
        continue;
      }
      if (/^[-*+]\s+/.test(trimmed)) {
        var uItems = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
          uItems.push("<li>" + formatInlineMd(escHtml(lines[i].trim().replace(/^[-*+]\s+/, ""))) + "</li>");
          i++;
        }
        html.push("<ul>" + uItems.join("") + "</ul>");
        continue;
      }
      if (/^\d+\.\s+/.test(trimmed)) {
        var oItems = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          oItems.push("<li>" + formatInlineMd(escHtml(lines[i].trim().replace(/^\d+\.\s+/, ""))) + "</li>");
          i++;
        }
        html.push("<ol>" + oItems.join("") + "</ol>");
        continue;
      }
      var pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,6}\s+|(\-{3,}|\*{3,}|_{3,})$|[-*+]\s+|\d+\.\s+|>\s?|\u0000BLOCK\d+\u0000$)/.test(lines[i].trim())
      ) {
        if (lines[i].indexOf("|") !== -1 && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) break;
        pLines.push(formatInlineMd(escHtml(lines[i].trim())));
        i++;
      }
      html.push("<p>" + pLines.join("<br>") + "</p>");
    }
    return html.join("");
  }

  /* ---- Extract Markdown tables to CSV & plain text for speech ---- */
  function extractMarkdownTablesCsv(md) {
    var lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
    var csvRows = [];
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].indexOf("|") !== -1 && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
        var parseRow = function (r) {
          return r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) {
            var v = c.trim().replace(/\*\*/g, "");
            return '"' + v.replace(/"/g, '""') + '"';
          }).join(",");
        };
        csvRows.push(parseRow(lines[i]));
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].indexOf("|") !== -1) {
          csvRows.push(parseRow(lines[i]));
          i++;
        }
        break;
      }
    }
    return csvRows.join("\n");
  }

  function stripMarkdownForSpeech(md) {
    return String(md || "")
      .replace(/```[\s\S]*?```/g, " code block ")
      .replace(/\$\$?([^$]+)\$\$?/g, " $1 ")
      .replace(/[#>*_`~|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function downloadBlob(filename, content, mime) {
    try {
      var blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (e) {}
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).catch(function () {
        fallbackCopy(text);
      });
    }
    fallbackCopy(text);
    return Promise.resolve();
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    } catch (e) {}
  }

  /* ---- Lazy KaTeX & Vendored PDF.js Loaders ---- */
  var _katexLoading = null;
  function ensureKatexAndRender(el) {
    if (!el) return;
    var txt = el.textContent || "";
    if (txt.indexOf("$") === -1 && txt.indexOf("\\(") === -1 && txt.indexOf("\\[") === -1) return;

    function doRender() {
      if (typeof window.renderMathInElement === "function") {
        try {
          window.renderMathInElement(el, {
            delimiters: [
              { left: "$$", right: "$$", display: true },
              { left: "$", right: "$", display: false },
              { left: "\\(", right: "\\)", display: false },
              { left: "\\[", right: "\\]", display: true },
            ],
            throwOnError: false,
            trust: false,
          });
        } catch (e) {}
      }
    }

    if (typeof window.renderMathInElement === "function") { doRender(); return; }
    if (!document.head) return;
    if (!_katexLoading) {
      _katexLoading = new Promise(function (resolve) {
        if (!document.querySelector('link[href*="katex.min.css"]')) {
          var link = document.createElement("link");
          link.rel = "stylesheet";
          link.href = "/static/vendor/katex/katex.min.css";
          document.head.appendChild(link);
        }
        var s1 = document.createElement("script");
        s1.src = "/static/vendor/katex/katex.min.js";
        s1.onload = function () {
          var s2 = document.createElement("script");
          s2.src = "/static/vendor/katex/contrib/auto-render.min.js";
          s2.onload = function () { resolve(); };
          s2.onerror = function () { resolve(); };
          document.head.appendChild(s2);
        };
        s1.onerror = function () { resolve(); };
        document.head.appendChild(s1);
      });
    }
    _katexLoading.then(doRender);
  }

  var _pdfJsPromise = null;
  function ensurePdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (_pdfJsPromise) return _pdfJsPromise;
    _pdfJsPromise = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "/static/vendor/pdfjs/pdf.min.js";
      s.async = true;
      s.onload = function () {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/static/vendor/pdfjs/pdf.worker.min.js";
          resolve(window.pdfjsLib);
        } else {
          reject(new Error("Local PDF reader failed to initialize."));
        }
      };
      s.onerror = function () { reject(new Error("Could not load local PDF reader.")); };
      document.head.appendChild(s);
    });
    return _pdfJsPromise;
  }

  async function extractPdfClient(file) {
    var pdfjsLib = await ensurePdfJs();
    var buf = await file.arrayBuffer();
    var pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    var numPages = Math.min(pdf.numPages, 25);
    var pageTexts = [];
    var totalChars = 0;

    for (var p = 1; p <= numPages; p++) {
      var page = await pdf.getPage(p);
      var content = await page.getTextContent();
      var joined = (content.items || []).map(function (it) { return String(it.str || ""); }).join(" ").replace(/\s+/g, " ").trim();
      totalChars += joined.replace(/\s+/g, "").length;
      if (joined) pageTexts.push(joined);
    }

    var pageImages = [];
    if (totalChars / Math.max(numPages, 1) < 45) {
      var scanLimit = Math.min(pdf.numPages, 3);
      for (var sp = 1; sp <= scanLimit; sp++) {
        var spPage = await pdf.getPage(sp);
        var baseVp = spPage.getViewport({ scale: 1 });
        var targetScale = Math.min(1.8, 1280 / Math.max(baseVp.width, baseVp.height, 1));
        var svp = spPage.getViewport({ scale: Math.max(1.1, targetScale) });
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(svp.width);
        canvas.height = Math.round(svp.height);
        var ctx2d = canvas.getContext("2d");
        ctx2d.fillStyle = "#ffffff";
        ctx2d.fillRect(0, 0, canvas.width, canvas.height);
        await spPage.render({ canvasContext: ctx2d, viewport: svp }).promise;
        pageImages.push(canvas.toDataURL("image/jpeg", 0.8));
      }
    }

    return {
      kind: "pdf",
      filename: file.name || "document.pdf",
      size_bytes: file.size || 0,
      extracted_text: pageTexts.join("\n\n").slice(0, 24000),
      page_images: pageImages,
    };
  }

  /* ---- v2.17 Plain Text Copy & Client STEM SVG -> 720x440 PNG Rasterizer ---- */
  function markdownToPlainText(md) {
    var s = String(md || "").replace(/\r\n/g, "\n");
    s = s.replace(/```[\w-]*\n([\s\S]*?)```/g, "$1");
    s = s.replace(/^\s*[-*_]{3,}\s*$/gm, "");
    s = s.replace(/^\s*#{1,6}\s+/gm, "");
    s = s.replace(/^\s*>\s?/gm, "");
    s = s.replace(/^\s*[-*+]\s+/gm, "");
    s = s.replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1");
    s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
    s = s.replace(/\*\*([^*]+)\*\*/g, "$1");
    s = s.replace(/__([^_]+)__/g, "$1");
    s = s.replace(/`([^`]+)`/g, "$1");
    s = s.replace(/\*([^*\n]+)\*/g, "$1");
    s = s.replace(/_([^_\n]+)_/g, "$1");
    s = s.replace(/[ \t]{2,}/g, " ");
    s = s.replace(/\n{3,}/g, "\n\n");
    return s.trim();
  }

  var SAFE_SVG_TAGS = {
    svg: 1, g: 1, rect: 1, circle: 1, ellipse: 1, line: 1,
    polyline: 1, polygon: 1, path: 1, text: 1, tspan: 1, title: 1
  };
  var SAFE_SVG_ATTRS = {
    xmlns: 1, viewbox: 1, width: 1, height: 1, x: 1, y: 1, x1: 1, y1: 1, x2: 1, y2: 1,
    cx: 1, cy: 1, r: 1, rx: 1, ry: 1, d: 1, points: 1, fill: 1, stroke: 1,
    "stroke-width": 1, "stroke-dasharray": 1, "stroke-linecap": 1, "stroke-linejoin": 1,
    opacity: 1, "fill-opacity": 1, "stroke-opacity": 1, "font-family": 1, "font-size": 1,
    "font-weight": 1, "text-anchor": 1, "dominant-baseline": 1, dx: 1, dy: 1,
    transform: 1, role: 1, "aria-label": 1, "class": 1
  };

  function sanitizeDiagramSvg(svgStr) {
    var s = String(svgStr || "").trim();
    if (!s || !/^<svg\b/i.test(s) || typeof window === "undefined" || typeof window.DOMParser === "undefined") {
      return "";
    }
    try {
      var parser = new window.DOMParser();
      var doc = parser.parseFromString(s, "image/svg+xml");
      if (!doc || doc.getElementsByTagName("parsererror").length > 0) return "";
      var root = doc.documentElement;
      if (!root || String(root.localName || root.tagName || "").toLowerCase() !== "svg") return "";

      function cleanNode(node) {
        var children = Array.prototype.slice.call(node.childNodes || []);
        for (var i = 0; i < children.length; i++) {
          var ch = children[i];
          if (ch.nodeType === 1) {
            var tag = String(ch.localName || ch.tagName || "").toLowerCase();
            if (!SAFE_SVG_TAGS[tag]) {
              node.removeChild(ch);
              continue;
            }
            var attrs = Array.prototype.slice.call(ch.attributes || []);
            for (var a = 0; a < attrs.length; a++) {
              var aname = String(attrs[a].name || "").toLowerCase();
              var aval = String(attrs[a].value || "");
              if (!SAFE_SVG_ATTRS[aname] || /(?:javascript|vbscript|data):/i.test(aval) || /expression\s*\(/i.test(aval)) {
                ch.removeAttribute(attrs[a].name);
              }
            }
            cleanNode(ch);
          } else if (ch.nodeType !== 3) {
            node.removeChild(ch);
          }
        }
      }

      var rootAttrs = Array.prototype.slice.call(root.attributes || []);
      for (var ra = 0; ra < rootAttrs.length; ra++) {
        var rname = String(rootAttrs[ra].name || "").toLowerCase();
        var rval = String(rootAttrs[ra].value || "");
        if (!SAFE_SVG_ATTRS[rname] || /(?:javascript|vbscript|data):/i.test(rval) || /expression\s*\(/i.test(rval)) {
          root.removeAttribute(rootAttrs[ra].name);
        }
      }
      if (!root.getAttribute("xmlns")) root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      cleanNode(root);
      return new window.XMLSerializer().serializeToString(root);
    } catch (e) {
      return "";
    }
  }

  function rasterizeSvgToPngDataUri(svgStr) {
    var safeSvg = sanitizeDiagramSvg(svgStr);
    if (!safeSvg || typeof document === "undefined" || typeof window.Image === "undefined") {
      return Promise.resolve("");
    }
    return new Promise(function (resolve) {
      try {
        var img = new window.Image();
        img.onload = function () {
          try {
            var canvas = document.createElement("canvas");
            canvas.width = 720;
            canvas.height = 440;
            var ctx2d = canvas.getContext("2d");
            if (!ctx2d) { resolve(""); return; }
            ctx2d.fillStyle = "#ffffff";
            ctx2d.fillRect(0, 0, 720, 440);
            ctx2d.drawImage(img, 0, 0, 720, 440);
            resolve(canvas.toDataURL("image/png"));
          } catch (e) {
            resolve("");
          }
        };
        img.onerror = function () { resolve(""); };
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(safeSvg);
      } catch (e) {
        resolve("");
      }
    });
  }

  /* ---- Shared Question Helpers (Backwards Compatible) ---- */
  function resolveAnswerLetter(rawAns, o1, o2, o3, o4) {
    var s = String(rawAns || "").trim();
    if (!s) return "A";
    var opts = [o1, o2, o3, o4];
    for (var i = 0; i < 4; i++) {
      if (opts[i] && s === String(opts[i]).trim()) return LETTERS[i];
    }
    var low = s.toLowerCase();
    for (var j = 0; j < 4; j++) {
      if (opts[j] && low === String(opts[j]).trim().toLowerCase()) return LETTERS[j];
    }
    var up = s.toUpperCase().replace(/^OPTION\s+/, "");
    if (up === "A" || up === "1") return "A";
    if (up === "B" || up === "2") return "B";
    if (up === "C" || up === "3") return "C";
    if (up === "D" || up === "4") return "D";
    return "A";
  }

  function applyOpsToStagedList(current, ops, selectedSet, defaultSection) {
    var next = (current || []).map(function (q) { return Object.assign({}, q); });
    var removed = {};
    var additions = [];
    var updated = 0;
    (ops || []).forEach(function (op, pos) {
      if (selectedSet && !selectedSet[pos]) return;
      if (op.op === "remove") {
        var idxR = Number(op.index) - 1;
        if (idxR >= 0 && idxR < next.length) removed[idxR] = true;
      } else if (op.op === "update") {
        var idxU = Number(op.index) - 1;
        if (idxU < 0 || idxU >= next.length || removed[idxU]) return;
        var t = Object.assign({}, next[idxU]);
        var p = op.patch || {};
        if (typeof p.section === "string" && p.section.trim()) t.section = p.section.trim();
        if (typeof p.question === "string" && p.question.trim()) t.question = p.question.trim();
        if (typeof p.option1 === "string" && p.option1.trim()) t.option1 = p.option1.trim();
        if (typeof p.option2 === "string" && p.option2.trim()) t.option2 = p.option2.trim();
        if (p.option3 !== undefined) t.option3 = String(p.option3).trim();
        if (p.option4 !== undefined) t.option4 = String(p.option4).trim();
        if (LETTERS.indexOf(p.answer) !== -1) { t.answer = p.answer; t.answer_detected = true; }
        if (p.explanation !== undefined) t.explanation = String(p.explanation).trim();
        if (p.mandatory !== undefined) t.mandatory = Boolean(p.mandatory);
        next[idxU] = t;
        updated++;
      } else if (op.op === "add" && op.question) {
        var nq = op.question;
        if (nq.question && nq.option1 && nq.option2) {
          additions.push({
            section: String(nq.section || defaultSection || "Section A").trim() || "Section A",
            question: String(nq.question).trim(),
            option1: String(nq.option1).trim(),
            option2: String(nq.option2).trim(),
            option3: String(nq.option3 || "").trim(),
            option4: String(nq.option4 || "").trim(),
            answer: LETTERS.indexOf(nq.answer) !== -1 ? nq.answer : "A",
            answer_detected: true,
            explanation: String(nq.explanation || "").trim(),
            mandatory: Boolean(nq.mandatory),
            image_data: null,
          });
        }
      }
    });
    var filtered = next.filter(function (_, idx) { return !removed[idx]; });
    return {
      nextQuestions: filtered.concat(additions),
      counts: { updated: updated, removed: Object.keys(removed).length, added: additions.length },
    };
  }

  /* ---- Shell & Route Context Detection ---- */
  function getShellMeta() {
    var btn = document.getElementById("ctCopilotTopbarBtn");
    var role = (btn && btn.getAttribute("data-ct-copilot-role")) || (document.body && document.body.classList.contains("ad-studio") ? "admin" : "teacher");
    var user = (btn && btn.getAttribute("data-ct-copilot-user")) || (role === "admin" ? "Administrator" : "Teacher");
    var school = (btn && btn.getAttribute("data-ct-copilot-school")) || "CogniTara";
    var rawName = (state.profile && (state.profile.display_name || state.profile.first_name)) || user || school;
    var nameParts = String(rawName).trim().split(/\s+/).filter(Boolean);
    var honorificRe = /^(dr|mr|mrs|ms|miss|prof|rev|engr|chief|pastor|alhaji|alhaja|mallam|sir|lady)\.?$/i;
    var first = (nameParts.length >= 2 && honorificRe.test(nameParts[0]))
      ? (nameParts[0] + " " + nameParts[1])
      : (nameParts[0] || school);
    if (state.profile && state.profile.school_name) {
      school = state.profile.school_name;
    }
    return { role: role, user: user, firstName: first, school: school };
  }

  function buildProfileSubtitle() {
    var p = state.profile;
    if (!p) return "";
    var bits = [];
    var sess = p.academic_session || p.current_session || "";
    var pend = p.pending_approvals_count != null ? Number(p.pending_approvals_count) : Number(p.pending_approvals || 0);
    if (p.role === "admin") {
      if (p.school_name) bits.push(p.school_name);
      if (p.current_term || sess) bits.push([p.current_term, sess].filter(Boolean).join(" "));
      if (p.exam_count != null) bits.push(p.exam_count + (p.exam_count === 1 ? " exam" : " exams"));
      if (pend > 0) bits.push(pend + " pending");
    } else {
      var cls = (p.assigned_classes || []).slice(0, 3);
      if (cls.length) bits.push(cls.join(", "));
      var subjs = (p.subjects || []).slice(0, 2);
      if (subjs.length) bits.push(subjs.join(", "));
      if (p.form_class && cls.indexOf(p.form_class) === -1) bits.push("Form: " + p.form_class);
      if (!bits.length && p.school_name) bits.push(p.school_name);
    }
    return bits.filter(Boolean).join(" · ");
  }

  function inferRouteContext() {
    var path = (window.location && window.location.pathname) || "/";
    var search = (window.location && window.location.search) || "";
    var ctx = {
      platform: "offline",
      route: path,
      page_type: "general",
      exam_id: null,
      section_id: null,
      student_id: null,
      ce_exam_id: null,
      ce_section_id: null,
      class_name: "",
    };
    try {
      var clsQ = search.match(/[?&](?:class|class_name)=([^&]+)/i);
      if (clsQ) ctx.class_name = decodeURIComponent(clsQ[1].replace(/\+/g, " "));
    } catch (e) {}

    var mCeSec = path.match(/\/common[-_]entrance\/section\/(\d+)/i) || path.match(/\/ce_section\/(\d+)/i);
    if (mCeSec) { ctx.page_type = "common_entrance"; ctx.ce_section_id = Number(mCeSec[1]); }
    var mCeEx = path.match(/\/common[-_]entrance\/exam\/(\d+)/i) || path.match(/\/ce_exam\/(\d+)/i);
    if (mCeEx) { ctx.page_type = "common_entrance"; ctx.ce_exam_id = Number(mCeEx[1]); }

    var mSec = path.match(/\/exam_section\/(\d+)/);
    if (mSec) { ctx.page_type = "exam_questions"; ctx.section_id = Number(mSec[1]); }

    var mExAn = path.match(/\/exam\/(\d+)\/analytics/);
    if (mExAn) { ctx.page_type = "exam_analytics"; ctx.exam_id = Number(mExAn[1]); }
    var mExRes = path.match(/\/exam\/(\d+)\/results/) || path.match(/\/exam_results\/(\d+)/);
    if (mExRes) { ctx.page_type = "exam_results"; ctx.exam_id = Number(mExRes[1]); }
    var mExSet = path.match(/\/exam\/(\d+)\/(?:settings|edit)/) || path.match(/\/edit_exam\/(\d+)/);
    if (mExSet) { ctx.page_type = "exam_settings"; ctx.exam_id = Number(mExSet[1]); }
    var mEx = path.match(/\/exam(?:_details|_preview|_test_run)?\/(\d+)/);
    if (mEx && !ctx.exam_id) {
      ctx.exam_id = Number(mEx[1]);
      if (ctx.page_type === "general") ctx.page_type = path.indexOf("preview") !== -1 ? "exam_preview" : "exam_settings";
    }
    var mStu = path.match(/\/(?:student|student_profile|edit_student)\/(\d+)/);
    if (mStu) { ctx.page_type = "student_profile"; ctx.student_id = Number(mStu[1]); }

    var low = path.toLowerCase();
    if (ctx.page_type === "general") {
      if (low.indexOf("common-entrance") !== -1 || low.indexOf("common_entrance") !== -1 || low.indexOf("/ce/") !== -1) ctx.page_type = "common_entrance";
      else if (low.indexOf("pending_students") !== -1 || low.indexOf("pending-students") !== -1) ctx.page_type = "approvals";
      else if (low.indexOf("technical_support") !== -1 || low.indexOf("technical-support") !== -1 || low.indexOf("live-support") !== -1) ctx.page_type = "live_support";
      else if (low.indexOf("import_exam") !== -1 || low.indexOf("import-exam") !== -1) ctx.page_type = "import_exam";
      else if (low.indexOf("add_exam") !== -1 || low.indexOf("create_exam") !== -1 || low.indexOf("create-exam") !== -1) ctx.page_type = "create_exam";
      else if (low.indexOf("exams-management") !== -1 || low.indexOf("exams_management") !== -1 || low.indexOf("manage_exams") !== -1) ctx.page_type = "exam_control";
      else if (low.indexOf("class_analytics") !== -1 || low.indexOf("class-analytics") !== -1) ctx.page_type = "class_analytics";
      else if (low.indexOf("school_analytics") !== -1 || low.indexOf("school-analytics") !== -1) ctx.page_type = "school_analytics";
      else if (low.indexOf("school_settings") !== -1 || low.indexOf("school-settings") !== -1) ctx.page_type = "school_settings";
      else if (low.indexOf("warning_logs") !== -1 || low.indexOf("audit") !== -1) ctx.page_type = "logs";
      else if (low.indexOf("teachers") !== -1 || low.indexOf("edit_teacher") !== -1) ctx.page_type = "teachers";
      else if (low.indexOf("students") !== -1 || low.indexOf("progression") !== -1 || low.indexOf("promot") !== -1) ctx.page_type = "students";
      else if (low.indexOf("analytics") !== -1) ctx.page_type = "exam_analytics";
      else if (low.indexOf("results") !== -1) ctx.page_type = "results";
      else if (low === "/admin" || low === "/admin/" || low === "/teacher" || low === "/teacher/" || low.indexOf("dashboard") !== -1) ctx.page_type = "dashboard";
    }
    return ctx;
  }

  var SLASH_COMMANDS = [
    { cmd: "/web", title: "Search the web", desc: "Search live internet sources, curricula, and policy references", mode: "fill", template: "Search the web for ", roles: ["admin", "teacher"], ico: "globe" },
    { cmd: "/brief", title: "Daily briefing", desc: "Active exams, live attempts, alerts, and priorities", mode: "send", prompt: "Give me a daily briefing", roles: ["admin", "teacher"], ico: "spark" },
    { cmd: "/audit-school", title: "360 school operations audit", desc: "Whole-school readiness score, coverage gaps, and pending queues", mode: "send", prompt: "Run a full 360 school operations audit", roles: ["admin"], ico: "shield" },
    { cmd: "/principal", title: "Principal board report", desc: "Export printable Principal & Board Executive Operations Report", mode: "send", prompt: "Export the printable Principal Executive Board Report", roles: ["admin"], ico: "spark" },
    { cmd: "/ce", title: "Create Common Entrance", desc: "Create a new Common Entrance admissions exam", mode: "fill", template: "Create a Common Entrance exam for ", roles: ["admin"], ico: "layers" },
    { cmd: "/ce-questions", title: "Generate Entrance questions", desc: "Draft Common Entrance multiple-choice questions", mode: "fill", template: "Generate 10 Common Entrance multiple-choice questions on ", roles: ["admin"], ico: "edit" },
    { cmd: "/cutoff", title: "Admissions cutoff simulator", desc: "Simulate Common Entrance pass rates and merit cutoffs", mode: "fill", template: "Simulate Common Entrance admissions cutoff at 60% for ", roles: ["admin"], ico: "chart" },
    { cmd: "/new-term", title: "New term rollover plan", desc: "Stage a safe end-of-term rollover plan with Undo support", mode: "fill", template: "Prepare a new term rollover plan for ", roles: ["admin"], ico: "arrowRight" },
    { cmd: "/coverage", title: "Curriculum & teacher matrix", desc: "Audit class form teachers, subjects covered, and exam gaps", mode: "send", prompt: "Show the school curriculum and teacher coverage matrix", roles: ["admin"], ico: "layers" },
    { cmd: "/broadsheet", title: "Class master broadsheet", desc: "Export printable A4 Class Master Broadsheet for any class", mode: "fill", template: "Export the printable Class Master Broadsheet for ", roles: ["admin"], ico: "chart" },
    { cmd: "/approvals", title: "Pending student approvals", desc: "Review students waiting for registration approval", mode: "send", prompt: "Show all pending student approvals", roles: ["admin"], ico: "users" },
    { cmd: "/teachers", title: "Teacher workload & staffing", desc: "Inspect teacher assignments, form classes, and exam counts", mode: "send", prompt: "Show teacher workload and class assignments", roles: ["admin"], ico: "users" },
    { cmd: "/students", title: "Bulk student onboarding", desc: "Register or manage students across classes", mode: "fill", template: "Bulk register students into ", roles: ["admin"], ico: "users" },
    { cmd: "/classes", title: "Academic class presets", desc: "Manage school classes or apply JSS/SS/Primary presets", mode: "fill", template: "Apply academic class preset ", roles: ["admin"], ico: "layers" },
    { cmd: "/admins", title: "Co-administrator accounts", desc: "View or manage school administrator accounts", mode: "send", prompt: "List all school administrator accounts", roles: ["admin"], ico: "shield" },
    { cmd: "/settings", title: "School & portal settings", desc: "Inspect or update school calendar, anti-cheating, and portal config", mode: "send", prompt: "Show current school and online portal settings", roles: ["admin"], ico: "shield" },
    { cmd: "/usage-insights", title: "App usage insights", desc: "Analyze most-used features, unused tools, and adoption score across the school", mode: "send", prompt: "Show the school feature usage insights report for the last 30 days", roles: ["admin"], ico: "chart" },
    { cmd: "/subjects", title: "Subject catalog", desc: "View, register, merge, or seed official school courses and subjects", mode: "send", prompt: "List all registered school subjects and department analytics", roles: ["admin"], ico: "layers" },
    { cmd: "/ce-staff", title: "CE teacher permissions", desc: "View or delegate Common Entrance access tiers to teachers", mode: "send", prompt: "List teachers delegated to Common Entrance exams and their access tiers", roles: ["admin"], ico: "users" },
    { cmd: "/handover", title: "Exam handover & co-teachers", desc: "Transfer exam ownership or add co-teachers and editors to an exam", mode: "fill", template: "Transfer exams or manage co-teachers for ", roles: ["admin"], ico: "arrowRight" },
    { cmd: "/logs", title: "Security & audit logs", desc: "Review live proctoring warnings and administrative audit trail", mode: "send", prompt: "Show recent security warnings and audit logs", roles: ["admin"], ico: "alert" },
    { cmd: "/blueprint", title: "Exam blueprint builder", desc: "Generate a Bloom's-balanced multi-section MCQ exam", mode: "fill", template: "Build an exam blueprint with Bloom's balance for ", roles: ["teacher"], ico: "layers" },
    { cmd: "/forms", title: "Generate Form B", desc: "Create an isomorphic parallel version of an exam", mode: "fill", template: "Generate an isomorphic Form B version of ", roles: ["teacher"], ico: "layers" },
    { cmd: "/remediate", title: "Class remediation plan", desc: "Build tiered student groups and a printable reteach sheet", mode: "fill", template: "Build a tiered remediation plan and reteach sheet for ", roles: ["teacher"], ico: "chart" },
    { cmd: "/brief-parent", title: "Parent progress summary", desc: "Draft a clear, constructive update for a student's parents", mode: "fill", template: "Draft a parent progress summary for ", roles: ["teacher"], ico: "users" },
    { cmd: "/remarks", title: "Report card remarks", desc: "Draft concise report card remarks for a student or class", mode: "fill", template: "Draft report card remarks for ", roles: ["teacher"], ico: "edit" },
    { cmd: "/generate", title: "Generate MCQ questions", desc: "Draft exam-ready multiple-choice questions on any topic", mode: "fill", template: "Generate 5 multiple-choice questions on ", roles: ["teacher"], ico: "edit" },
    { cmd: "/doctor", title: "Item & distractor doctor", desc: "Analyze item accuracy, discrimination, and dead distractors", mode: "fill", template: "Run the item and distractor doctor on ", roles: ["admin", "teacher"], ico: "shield" },
    { cmd: "/forensics", title: "Exam integrity forensics", desc: "Detect rapid guessing, collusion pairs, and answer anomalies", mode: "fill", template: "Run exam integrity forensics on ", roles: ["admin", "teacher"], ico: "shield" },
    { cmd: "/readiness", title: "Exam readiness check", desc: "Audit question quality, answer keys, duplicates, and pacing", mode: "fill", template: "Run a readiness check on ", roles: ["admin", "teacher"], ico: "shield" },
    { cmd: "/at-risk", title: "At-risk students", desc: "Find struggling students below the pass threshold", mode: "send", prompt: "Which students are currently at risk and need extra help?", roles: ["admin", "teacher"], ico: "users" },
    { cmd: "/invigilate", title: "Live invigilation", desc: "Check live exam sessions, resume requests, and warnings", mode: "send", prompt: "How many students are taking exams right now and are there any resume requests or warnings?", roles: ["admin", "teacher"], ico: "alert" },
    { cmd: "/compare", title: "Compare classes", desc: "Side-by-side class performance and average scores", mode: "send", prompt: "Compare performance across classes", roles: ["admin", "teacher"], ico: "chart" },
    { cmd: "/promote", title: "Promote class students", desc: "Stage a student or Form Class promotion with Undo support", mode: "fill", template: "Promote students in ", roles: ["admin", "teacher"], ico: "arrowRight" },
  ];

  function getSlashCommandsForRole(role, queryText) {
    var r = role === "admin" ? "admin" : "teacher";
    var q = String(queryText || "").trim().toLowerCase();
    return SLASH_COMMANDS.filter(function (item) {
      if (item.roles.indexOf(r) === -1) return false;
      if (!q || q === "/") return true;
      var needle = q.charAt(0) === "/" ? q : "/" + q;
      return item.cmd.indexOf(needle) === 0 || item.title.toLowerCase().indexOf(q.replace(/^\//, "")) !== -1;
    });
  }

  function getSmartWorkflowsForRole(role) {
    var r = role === "admin" ? "admin" : "teacher";
    if (r === "admin") {
      return [
        { ico: "globe", label: "Search the web", mode: "fill", value: "Search the web for " },
        { ico: "chart", label: "App Usage Insights (30d)", mode: "send", value: "Show the school feature usage insights report for the last 30 days" },
        { ico: "shield", label: "360 School Operations Audit", mode: "send", value: "Run a full 360 school operations audit" },
        { ico: "layers", label: "Subject Catalog & Courses", mode: "send", value: "List all registered school subjects and department analytics" },
        { ico: "users", label: "CE Teacher Permissions", mode: "send", value: "List teachers delegated to Common Entrance exams and their access tiers" },
        { ico: "spark", label: "Principal Board Report (PDF)", mode: "send", value: "Export the printable Principal Executive Board Report" },
        { ico: "layers", label: "Create Common Entrance exam", mode: "fill", value: "Create a Common Entrance exam for " },
        { ico: "chart", label: "Admissions Cutoff Simulator", mode: "fill", value: "Simulate Common Entrance admissions cutoff at 60% for " },
        { ico: "users", label: "Pending student approvals", mode: "send", value: "Show all pending student approvals" },
        { ico: "shield", label: "Exam integrity forensics", mode: "fill", value: "Run exam integrity forensics on " },
      ];
    }
    return [
      { ico: "globe", label: "Search the web", mode: "fill", value: "Search the web for " },
      { ico: "spark", label: "Daily briefing", mode: "send", value: "Give me a daily briefing" },
      { ico: "layers", label: "Exam blueprint builder", mode: "fill", value: "Build an exam blueprint with Bloom's balance for " },
      { ico: "shield", label: "Exam integrity forensics", mode: "fill", value: "Run exam integrity forensics on " },
      { ico: "chart", label: "Class remediation & reteach sheet", mode: "fill", value: "Build a tiered remediation plan and reteach sheet for " },
      { ico: "edit", label: "Draft report card remarks", mode: "fill", value: "Draft report card remarks for " },
      { ico: "users", label: "Find at-risk students", mode: "send", value: "Which students are currently at risk and need extra help?" },
    ];
  }

  function expandSlashPrompt(rawText) {
    var t = String(rawText || "").trim();
    if (t.charAt(0) !== "/") return t;
    var parts = t.split(/\s+/);
    var head = parts[0].toLowerCase();
    var rest = parts.slice(1).join(" ").trim();
    for (var i = 0; i < SLASH_COMMANDS.length; i++) {
      var item = SLASH_COMMANDS[i];
      if (item.cmd === head) {
        if (item.mode === "send") return rest ? item.prompt + " (" + rest + ")" : item.prompt;
        return rest ? item.template + rest : item.template.trim();
      }
    }
    return t;
  }

  function getContextStarters(role, pageType, hasQuestions) {
    var p = state.profile;
    if (role === "admin") {
      var pendCnt = p ? (p.pending_approvals_count != null ? Number(p.pending_approvals_count) : Number(p.pending_approvals || 0)) : 0;
      var pendTxt = pendCnt > 0
        ? "Review " + pendCnt + " pending student approval" + (pendCnt === 1 ? "" : "s")
        : "Show pending student approvals";
      if (pageType === "common_entrance") {
        return [
          { ico: "layers", label: "Create a new Common Entrance exam", prompt: "Create a Common Entrance exam for JSS 1 Admissions" },
          { ico: "edit", label: "Generate 10 Entrance MCQ questions", prompt: "Generate 10 Common Entrance multiple-choice questions on Quantitative Reasoning" },
          { ico: "chart", label: "Simulate admissions cutoff at 60%", prompt: "Simulate Common Entrance admissions cutoff at 60%" },
          { ico: "spark", label: "Export Common Entrance Merit List", prompt: "Export the printable Common Entrance Merit List" },
        ];
      }
      if (pageType === "results" || pageType === "exam_results" || pageType === "exam_analytics" || pageType === "school_analytics" || pageType === "class_analytics") {
        return [
          { ico: "shield", label: "Run exam integrity forensics", prompt: "Run exam integrity forensics on recent exams" },
          { ico: "chart", label: "Compare performance across all classes", prompt: "Compare performance across all classes" },
          { ico: "spark", label: "Export Class Master Broadsheet", prompt: "Export the printable Class Master Broadsheet" },
          { ico: "users", label: "Find at-risk students across the school", prompt: "Which students are currently at risk across the school?" },
        ];
      }
      if (pageType === "exam_control" || pageType === "exam_settings" || pageType === "exam_preview") {
        return [
          { ico: "shield", label: "Audit readiness across school exams", prompt: "Run a full 360 school operations audit" },
          { ico: "alert", label: "Check live invigilation & warnings", prompt: "How many students are taking exams right now and are there any resume requests or warnings?" },
          { ico: "layers", label: "Show curriculum & teacher coverage matrix", prompt: "Show the school curriculum and teacher coverage matrix" },
          { ico: "layers", label: "Open Common Entrance admissions studio", prompt: "List all Common Entrance exams and candidate counts" },
        ];
      }
      return [
        { ico: "shield", label: "Run a 360 school operations audit", prompt: "Run a full 360 school operations audit" },
        { ico: "users", label: pendTxt, prompt: pendTxt },
        { ico: "layers", label: "Manage Common Entrance admissions", prompt: "List all Common Entrance exams and candidate counts" },
        { ico: "spark", label: "Export Principal Executive Board Report", prompt: "Export the printable Principal Executive Board Report" },
      ];
    }
    if (hasQuestions || pageType === "exam_questions" || pageType === "import_exam") {
      return [
        { ico: "shield", label: "Check if every answer key is correct", prompt: "Check if every answer key is correct" },
        { ico: "chart", label: "Which question is the hardest or unclear?", prompt: "Which question is the hardest or unclear?" },
        { ico: "edit", label: "Generate 5 more questions matching this exam", prompt: "Generate 5 more multiple-choice questions matching this exam" },
        { ico: "spark", label: "Remove all explanations", prompt: "Remove all explanations" },
      ];
    }
    if (pageType === "results" || pageType === "exam_results" || pageType === "exam_analytics") {
      return [
        { ico: "shield", label: "Run item & distractor doctor on this exam", prompt: "Run the item and distractor doctor on this exam" },
        { ico: "edit", label: "Draft report card remarks for this class", prompt: "Draft report card remarks for this class" },
        { ico: "users", label: "Find at-risk students who need extra help", prompt: "Which students are currently at risk and need extra help?" },
        { ico: "chart", label: "Compare performance across classes", prompt: "Compare performance across classes" },
      ];
    }
    var firstClass = p && p.assigned_classes && p.assigned_classes[0] ? p.assigned_classes[0] : "";
    var firstSubj = p && p.subjects && p.subjects[0] ? p.subjects[0] : "";
    var genLbl = firstClass && firstSubj
      ? "Generate 5 " + firstClass + " " + firstSubj + " MCQ questions"
      : "Generate 5 practice MCQ questions on linear equations";
    return [
      { ico: "spark", label: "Give me my daily briefing", prompt: "Give me a daily briefing" },
      { ico: "shield", label: "Check readiness of my exams", prompt: "Run a readiness check on my exams" },
      { ico: "users", label: firstClass ? "Find at-risk students in " + firstClass : "Find at-risk students in my classes", prompt: firstClass ? "Which students are currently at risk in " + firstClass + "?" : "Which students are currently at risk and need extra help?" },
      { ico: "edit", label: genLbl, prompt: genLbl },
    ];
  }

  /* ---- Global Singleton State ---- */
  var state = {
    open: false,
    wide: false,
    busy: false,
    emblemState: "idle",
    popOpen: false,
    slashOpen: false,
    slashItems: [],
    slashIndex: 0,
    histOpen: false,
    histLoading: false,
    histQuery: "",
    memOpen: false,
    memTab: "personal",
    memLoading: false,
    memEnabled: true,
    memories: [],
    memError: "",
    memDraftCat: "general",
    memDraftText: "",
    playbooks: [],
    playbooksLoading: false,
    playbooksError: "",
    playbookDraftCat: "question_style",
    playbookDraftText: "",
    savedPrompts: [],
    savedPromptsLoaded: false,
    savedPromptsLoading: false,
    threads: [],
    threadId: null,
    profile: null,
    profileLoaded: false,
    welcome: null,
    welcomeRot: 0,
    welcomeLoading: false,
    welcomePageKey: "",
    pendingAttachments: [],
    uploading: false,
    dragging: false,
    turns: [],
    seq: 0,
    abortCtrl: null,
    copiedTurnId: null,
    exportTurnId: null,
    speakingTurnId: null,
    pageBindings: [],
    stagedUndoStack: [],
  };

  var MAX_ATTACHMENTS = 5;

  function prependAccessibleExam(examId, examName, className, sectionId, sectionName) {
    if (!examId) return;
    if (!state.profile) state.profile = { accessible_exams: [] };
    if (!Array.isArray(state.profile.accessible_exams)) state.profile.accessible_exams = [];
    var idStr = String(examId);
    state.profile.accessible_exams = state.profile.accessible_exams.filter(function (ex) {
      return String(ex && ex.id) !== idStr;
    });
    state.profile.accessible_exams.unshift({
      id: examId,
      name: String(examName || ("Exam #" + idStr)),
      class_name: String(className || ""),
      sections: [
        {
          id: sectionId || "",
          name: String(sectionName || "Section A"),
        },
      ],
    });
  }

  function prependAccessibleCeExam(examId, examName, targetClass, sectionId, sectionName) {
    if (!examId) return;
    if (!state.profile) state.profile = { accessible_ce_exams: [] };
    if (!Array.isArray(state.profile.accessible_ce_exams)) state.profile.accessible_ce_exams = [];
    var idStr = String(examId);
    state.profile.accessible_ce_exams = state.profile.accessible_ce_exams.filter(function (ex) {
      return String(ex && ex.id) !== idStr;
    });
    state.profile.accessible_ce_exams.unshift({
      id: examId,
      name: String(examName || ("Common Entrance #" + idStr)),
      target_class: String(targetClass || "JSS 1"),
      class_name: String(targetClass || "JSS 1"),
      sections: [
        {
          id: sectionId || "",
          name: String(sectionName || "Section A"),
        },
      ],
    });
    state.profile.ce_exam_count = state.profile.accessible_ce_exams.length;
  }

  var _streamTimers = {};
  var _histSearchTimer = null;

  function getActiveBinding() {
    return state.pageBindings.length ? state.pageBindings[state.pageBindings.length - 1] : null;
  }

  function pushPageBinding(binding) {
    if (!binding) return;
    var bid = String(binding.id || binding.mode || "default");
    var next = Object.assign({ id: bid }, binding);
    state.pageBindings = state.pageBindings.filter(function (x) { return x.id !== bid; });
    state.pageBindings.push(next);
  }

  function popPageBinding(id) {
    if (!id) { state.pageBindings = []; return; }
    state.pageBindings = state.pageBindings.filter(function (x) { return x.id !== String(id); });
  }

  function clearAllCopilotStorage() {
    try {
      var keys = [];
      for (var i = 0; i < window.sessionStorage.length; i++) {
        var k = window.sessionStorage.key(i);
        if (k && (k.indexOf("ct-copilot-v3:") === 0 || k.indexOf("ct-copilot-v5:") === 0)) keys.push(k);
      }
      keys.forEach(function (k) { window.sessionStorage.removeItem(k); });
    } catch (e) {}
  }

  var rootEl = null;
  var scrollEl = null;
  var inputEl = null;
  var initializedDom = false;

  function storageKey() {
    var meta = getShellMeta();
    return "ct-copilot-v5:" + meta.role + ":" + meta.user;
  }

  function saveSession() {
    try {
      window.sessionStorage.setItem(
        storageKey(),
        JSON.stringify({ open: Boolean(state.open), wide: state.wide, threadId: state.threadId || null })
      );
    } catch (e) {}
  }

  function loadSession() {
    try {
      var raw = window.sessionStorage.getItem(storageKey());
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && typeof data === "object") {
        state.wide = Boolean(data.wide);
        if (data.threadId) state.threadId = String(data.threadId);
      }
    } catch (e) {}
  }

  function navigateFromCopilot(rawHref) {
    var safe = safeRelativeHref(rawHref);
    if (!safe) return false;
    var isMobile = typeof window.innerWidth === "number" && window.innerWidth <= 900;
    if (isMobile) {
      closePane();
      saveSession();
    }
    if (window.CTPjax && typeof window.CTPjax.navigate === "function") {
      try {
        window.CTPjax.navigate(safe);
        return true;
      } catch (e) {}
    }
    if (window.location && typeof window.location.assign === "function") {
      window.location.assign(safe);
    } else if (window.location) {
      window.location.href = safe;
    }
    return true;
  }

  function showToast(msg, tone) {
    if (window.CT && typeof window.CT.toast === "function") {
      window.CT.toast(msg, tone || "ok");
    }
  }

  function stopSpeaking() {
    if (hasSpeechSupport()) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    state.speakingTurnId = null;
  }

  function toggleSpeakTurn(turn) {
    if (!hasSpeechSupport() || !turn) return;
    if (state.speakingTurnId === turn.id) {
      stopSpeaking();
      renderPane(false);
      return;
    }
    stopSpeaking();
    var text = stripMarkdownForSpeech(turn.reply_markdown || "");
    if (!text) return;
    try {
      var u = new window.SpeechSynthesisUtterance(text);
      u.rate = 1.02;
      u.onend = function () {
        if (state.speakingTurnId === turn.id) {
          state.speakingTurnId = null;
          renderPane(false);
        }
      };
      u.onerror = function () {
        if (state.speakingTurnId === turn.id) {
          state.speakingTurnId = null;
          renderPane(false);
        }
      };
      state.speakingTurnId = turn.id;
      window.speechSynthesis.speak(u);
      renderPane(false);
    } catch (e) {
      state.speakingTurnId = null;
    }
  }

  function getActiveContextPayload() {
    var inferred = inferRouteContext();
    var b = getActiveBinding();
    if (b) {
      if (b.examId) inferred.exam_id = b.examId;
      if (b.sectionId) inferred.section_id = b.sectionId;
      if (b.examName) inferred.exam_name = b.examName;
      if (b.sectionName) inferred.section_name = b.sectionName;
      if (b.mode === "staged" && typeof b.getQuestions === "function") {
        inferred.page_type = "import_exam";
        inferred.staged_questions = b.getQuestions() || [];
      } else if (b.mode === "live") {
        inferred.page_type = "exam_questions";
      }
    }
    return inferred;
  }

  function getContextChipLabel() {
    var b = getActiveBinding();
    if (b) {
      if (b.mode === "staged") {
        var qs = typeof b.getQuestions === "function" ? b.getQuestions() || [] : [];
        return "Import · " + qs.length + " Qs";
      }
      if (b.sectionName) {
        return (b.examName ? b.examName + " · " : "") + b.sectionName;
      }
    }
    return "";
  }

  function syncTopbarTriggers() {
    var btns = document.querySelectorAll("#ctCopilotTopbarBtn, [data-ct-copilot-toggle]");
    btns.forEach(function (btn) {
      btn.setAttribute("aria-pressed", state.open ? "true" : "false");
      var emb = btn.querySelector(".ct-cop-emblem");
      if (emb) emb.setAttribute("data-state", state.busy ? "thinking" : state.emblemState);
    });
  }

  function syncBodyDockClasses() {
    if (!document.body) return;
    document.body.classList.toggle("ct-cop-docked", state.open);
    document.body.classList.toggle("ct-cop-wide", state.open && state.wide);
    if (rootEl) {
      rootEl.setAttribute("data-open", state.open ? "true" : "false");
      rootEl.setAttribute("data-wide", state.wide ? "true" : "false");
      rootEl.setAttribute("data-busy", state.busy ? "true" : "false");
      rootEl.setAttribute("data-has-turns", state.turns.length ? "true" : "false");
    }
    syncTopbarTriggers();
  }

  /* ---- Profile & Chat History Server Sync ---- */
  async function loadProfileAndThreads(query, includeProfile) {
    state.histLoading = true;
    renderHistoryPanel();
    try {
      var qs = [];
      if (query) qs.push("q=" + encodeURIComponent(query));
      if (includeProfile) qs.push("include_profile=1");
      var url = "/api/copilot/threads" + (qs.length ? "?" + qs.join("&") : "");
      var res = await window.fetch(url, { credentials: "same-origin" });
      var data = await res.json().catch(function () { return null; });
      if (res.ok && data && data.ok) {
        state.threads = Array.isArray(data.threads) ? data.threads : [];
        if (data.profile) {
          state.profile = data.profile;
          state.profileLoaded = true;
          (state.turns || []).forEach(function (t) {
            if (t && t.question_patch && t.patchState === "pending" && t.targetChoice && !t.targetChoice.userEdited && t.targetChoice.examId === "__new__") {
              t.targetChoice = null;
              ensureTargetSelection(t);
            }
          });
        }
      }
    } catch (e) {} finally {
      state.histLoading = false;
      renderHistoryPanel();
      if (state.open) renderPane(false);
    }
  }

  async function loadWelcomePersonalization(forceRefresh) {
    var ctx = getActiveContextPayload();
    var pKey = String(ctx.page_type || "dashboard") + ":" + String(ctx.exam_id || "");
    if (!forceRefresh && state.welcome && state.welcomePageKey === pKey) return;
    if (state.welcomeLoading && !forceRefresh) return;
    state.welcomeLoading = true;
    try {
      var localHour = new Date().getHours();
      var qs = [
        "local_hour=" + encodeURIComponent(String(localHour)),
        "page_type=" + encodeURIComponent(String(ctx.page_type || "dashboard")),
      ];
      if (ctx.exam_id) qs.push("exam_id=" + encodeURIComponent(String(ctx.exam_id)));
      if (forceRefresh) qs.push("refresh=1");
      var res = await window.fetch("/api/copilot/welcome?" + qs.join("&"), { credentials: "same-origin" });
      var data = await res.json().catch(function () { return null; });
      if (res.ok && data && data.ok) {
        state.welcome = {
          greeting_lead: String(data.greeting_lead || "").trim(),
          greeting_name: String(data.greeting_name || "").trim(),
          starters: Array.isArray(data.starters) ? data.starters.slice(0, 4) : [],
          source: data.source || "local",
        };
        state.welcomePageKey = pKey;
        if (state.open && !state.turns.length) renderPane(false);
      }
    } catch (e) {} finally {
      state.welcomeLoading = false;
    }
  }

  async function openHistoryThread(tid) {
    if (!tid) return;
    stopSpeaking();
    try {
      var res = await window.fetch("/api/copilot/threads/" + encodeURIComponent(tid), { credentials: "same-origin" });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) {
        if (res.status === 404) {
          state.threadId = null;
          saveSession();
        }
        return;
      }
      state.threadId = data.thread.id;
      state.histOpen = false;
      state.turns = (data.messages || []).map(function (m) {
        var tidNum = ++state.seq;
        var patchObj = m.patch || null;
        var pState = patchObj && patchObj.persisted_state ? patchObj.persisted_state : "readonly";
        var normF = normalizeTurnFollowups(m.followups, m.followup_mode);
        var reasons = Array.isArray(m.feedback_reasons) ? m.feedback_reasons.slice() : [];
        var fbComment = String(m.feedback_comment || "");
        return {
          id: tidNum,
          messageId: m.id,
          prompt: m.prompt || "",
          attachmentsMeta: Array.isArray(m.attachments) ? m.attachments : [],
          status: "ready",
          reply_markdown: m.reply_markdown || "",
          closing_question: m.closing_question || "",
          tool_trace: Array.isArray(m.tool_trace) ? m.tool_trace : [],
          question_patch: patchObj,
          selected: patchObj && Array.isArray(patchObj.ops) ? patchObj.ops.map(function () { return true; }) : [],
          patchState: pState,
          doneMsg: (patchObj && patchObj.persisted_message) || "",
          actions: (Array.isArray(m.actions) ? m.actions : []).map(function (a) {
            return Object.assign({ state: a.persisted_state || "readonly", resultMsg: a.persisted_message || "", resultMeta: a.result_meta || null }, a);
          }),
          input_card: m.input_card || null,
          inputValues: {},
          inputCardState: (m.input_card && m.input_card.persisted_state) || "readonly",
          inputCardMsg: (m.input_card && m.input_card.persisted_message) || "",
          inputCardError: "",
          inputCardHref: "",
          inputCardUndo: null,
          plan_card: m.plan_card || null,
          planState: (m.plan_card && m.plan_card.persisted_state) || "readonly",
          planMsg: (m.plan_card && m.plan_card.persisted_message) || "",
          planError: "",
          planHref: "",
          planUndo: null,
          visual_blocks: Array.isArray(m.visual_blocks) ? m.visual_blocks : [],
          printable_card: m.printable_card || null,
          memory_events: Array.isArray(m.memory_events) ? m.memory_events : [],
          post_followups: Array.isArray(m.post_followups) ? m.post_followups : [],
          followup_mode: normF.mode,
          followups: normF.items,
          feedback: m.feedback || "",
          feedbackReasons: reasons,
          feedbackComment: fbComment,
          fbFormOpen: false,
          fbSubmitted: m.feedback === "down",
          fbSending: false,
          historical: true,
        };
      });
      saveSession();
      renderHistoryPanel();
      renderPane(true);
    } catch (e) {}
  }

  /* ---- 3-Tier Permanent Memory Manager (/api/copilot/memories) ---- */
  async function loadMemories() {
    state.memLoading = true;
    state.memError = "";
    renderMemoryDrawer();
    try {
      var res = await window.fetch("/api/copilot/memories", { credentials: "same-origin" });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) {
        state.memError = (data && data.message) || "Could not load saved memories.";
      } else {
        state.memEnabled = data.memory_enabled !== false;
        state.memories = Array.isArray(data.memories) ? data.memories : [];
      }
    } catch (e) {
      state.memError = "Could not load saved memories.";
    } finally {
      state.memLoading = false;
      renderMemoryDrawer();
    }
  }

  async function toggleMemoryEnabled(enabled) {
    state.memEnabled = Boolean(enabled);
    renderMemoryDrawer();
    try {
      var res = await window.fetch("/api/copilot/memories", {
        method: "PATCH",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ memory_enabled: state.memEnabled }),
      });
      var data = await res.json().catch(function () { return null; });
      if (res.ok && data && data.ok) {
        state.memEnabled = Boolean(data.memory_enabled);
        showToast(state.memEnabled ? "Copilot memory turned on." : "Copilot memory paused.", "ok");
      }
    } catch (e) {}
    renderMemoryDrawer();
  }

  async function addManualMemory() {
    var txt = String(state.memDraftText || "").trim();
    if (!txt) {
      state.memError = "Enter a preference to remember.";
      renderMemoryDrawer();
      return;
    }
    state.memError = "";
    try {
      var res = await window.fetch("/api/copilot/memories", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ category: state.memDraftCat || "general", content: txt }),
      });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) {
        state.memError = (data && data.message) || "Could not save memory.";
      } else {
        state.memDraftText = "";
        showToast("Saved preference to memory.", "ok");
        await loadMemories();
        return;
      }
    } catch (e) {
      state.memError = "Could not save memory.";
    }
    renderMemoryDrawer();
  }

  async function deleteMemoryById(mid, onDone) {
    if (!mid) return;
    try {
      var res = await window.fetch("/api/copilot/memories?id=" + encodeURIComponent(mid), {
        method: "DELETE",
        headers: csrfHeaders(),
      });
      if (res.ok) {
        state.memories = (state.memories || []).filter(function (m) { return String(m.id) !== String(mid); });
        if (typeof onDone === "function") onDone();
        renderMemoryDrawer();
        showToast("Removed saved preference.", "ok");
      }
    } catch (e) {}
  }

  async function clearAllMemories() {
    try {
      var res = await window.fetch("/api/copilot/memories?all=1", {
        method: "DELETE",
        headers: csrfHeaders(),
      });
      if (res.ok) {
        state.memories = [];
        renderMemoryDrawer();
        showToast("Cleared all saved preferences.", "ok");
      }
    } catch (e) {}
  }

  async function loadPlaybooks() {
    state.playbooksLoading = true;
    state.playbooksError = "";
    renderMemoryDrawer();
    try {
      var res = await window.fetch("/api/copilot/playbooks", { credentials: "same-origin" });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) {
        state.playbooksError = (data && data.message) || "Could not load school playbook.";
      } else {
        state.playbooks = Array.isArray(data.playbooks) ? data.playbooks : [];
      }
    } catch (e) {
      state.playbooksError = "Could not load school playbook.";
    } finally {
      state.playbooksLoading = false;
      renderMemoryDrawer();
    }
  }

  async function addPlaybookRule() {
    var txt = String(state.playbookDraftText || "").trim();
    if (!txt) {
      state.playbooksError = "Enter a school-wide rule to save.";
      renderMemoryDrawer();
      return;
    }
    state.playbooksError = "";
    try {
      var res = await window.fetch("/api/copilot/playbooks", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ category: state.playbookDraftCat || "question_style", content: txt }),
      });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) {
        state.playbooksError = (data && data.message) || "Could not save playbook rule.";
      } else {
        state.playbookDraftText = "";
        showToast("Saved school playbook rule.", "ok");
        await loadPlaybooks();
        return;
      }
    } catch (e) {
      state.playbooksError = "Could not save playbook rule.";
    }
    renderMemoryDrawer();
  }

  async function deletePlaybookRule(pid) {
    if (!pid) return;
    try {
      var res = await window.fetch("/api/copilot/playbooks?id=" + encodeURIComponent(pid), {
        method: "DELETE",
        headers: csrfHeaders(),
      });
      if (res.ok) {
        state.playbooks = (state.playbooks || []).filter(function (p) { return String(p.id) !== String(pid); });
        renderMemoryDrawer();
        showToast("Removed playbook rule.", "ok");
      }
    } catch (e) {}
  }

  function renderSavedPromptsListHtml() {
    var savedList = Array.isArray(state.savedPrompts) ? state.savedPrompts : [];
    return savedList.length
      ? savedList.map(function (sp) {
          return (
            '<div class="ct-cop-sp-row">' +
            '  <button type="button" class="ct-cop-sp-item" data-cop-act="use-saved-prompt" data-sp-prompt="' + escHtml(sp.prompt || "") + '" title="' + escHtml(sp.prompt || "") + '">' + escHtml(sp.title || sp.prompt || "Saved prompt") + "</button>" +
            '  <button type="button" class="ct-cop-sp-del" data-cop-act="del-saved-prompt" data-spid="' + escHtml(sp.id) + '" aria-label="Delete saved prompt">&times;</button>' +
            "</div>"
          );
        }).join("")
      : '<div class="ct-cop-sp-empty">Save prompts you reuse often.</div>';
  }

  async function loadSavedPrompts() {
    if (state.savedPromptsLoading) return;
    state.savedPromptsLoading = true;
    try {
      var res = await window.fetch("/api/copilot/saved-prompts", { credentials: "same-origin" });
      var data = await res.json().catch(function () { return null; });
      if (res.ok && data && data.ok) {
        state.savedPrompts = Array.isArray(data.saved_prompts) ? data.saved_prompts : [];
        state.savedPromptsLoaded = true;
      }
    } catch (e) {} finally {
      state.savedPromptsLoading = false;
      if (state.popOpen && rootEl) {
        var spListEl = rootEl.querySelector("#ctCopPopHost .ct-cop-sp-list");
        if (spListEl) {
          spListEl.innerHTML = renderSavedPromptsListHtml();
        } else {
          renderPane(false);
        }
      }
    }
  }

  async function savePromptTemplate(rawPrompt) {
    var promptTxt = String(rawPrompt || "").trim();
    if (!promptTxt) {
      promptTxt = String(window.prompt("Enter prompt template to save:", "") || "").trim();
    }
    if (!promptTxt) return;
    var defaultTitle = promptTxt.slice(0, 44) + (promptTxt.length > 44 ? "..." : "");
    var titleTxt = String(window.prompt("Short name for this saved prompt:", defaultTitle) || defaultTitle).trim();
    try {
      var res = await window.fetch("/api/copilot/saved-prompts", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ title: titleTxt, prompt: promptTxt }),
      });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) {
        showToast((data && data.message) || "Could not save prompt template.", "bad");
        return;
      }
      showToast("Saved prompt template.", "ok");
      await loadSavedPrompts();
    } catch (e) {
      showToast("Could not save prompt template.", "bad");
    }
  }

  async function deleteSavedPrompt(spId) {
    if (!spId) return;
    try {
      var res = await window.fetch("/api/copilot/saved-prompts?id=" + encodeURIComponent(spId), {
        method: "DELETE",
        headers: csrfHeaders(),
      });
      if (res.ok) {
        state.savedPrompts = (state.savedPrompts || []).filter(function (s) { return String(s.id) !== String(spId); });
        renderPane(false);
        showToast("Removed saved prompt.", "ok");
      }
    } catch (e) {}
  }

  function renderMemoryDrawer() {
    if (!rootEl) return;
    var el = rootEl.querySelector("#ctCopMemDrawer");
    if (!el) return;
    if (!state.memOpen) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    var meta = getShellMeta();
    var isAdmin = meta.role === "admin";
    var tab = state.memTab === "playbook" ? "playbook" : "personal";
    var cats = [
      { value: "general", label: "General" },
      { value: "question_style", label: "Question style" },
      { value: "exam_defaults", label: "Exam defaults" },
      { value: "tone", label: "Tone" },
      { value: "curriculum", label: "Curriculum" },
    ];
    var tabsHtml =
      '<div class="ct-cop-mem-tabs" role="tablist" aria-label="Memory sections">' +
      '  <button type="button" role="tab" class="ct-cop-mem-tab" data-cop-act="mem-tab" data-tab="personal" data-active="' + (tab === "personal" ? "true" : "false") + '" aria-selected="' + (tab === "personal" ? "true" : "false") + '">My Memory</button>' +
      '  <button type="button" role="tab" class="ct-cop-mem-tab" data-cop-act="mem-tab" data-tab="playbook" data-active="' + (tab === "playbook" ? "true" : "false") + '" aria-selected="' + (tab === "playbook" ? "true" : "false") + '">School Playbook</button>' +
      "</div>";

    var bodyInner = "";
    if (tab === "playbook") {
      var pbListHtml = "";
      if (state.playbooksLoading && !state.playbooks.length) {
        pbListHtml = '<div class="ct-cop-hist__empty">Loading school playbook...</div>';
      } else if (!state.playbooks.length) {
        pbListHtml = '<div class="ct-cop-hist__empty">' +
          (isAdmin
            ? "No school playbook rules yet. Add school-wide defaults above (e.g. WAEC difficulty, no explanations by default)."
            : "No school-wide playbook rules have been configured yet.") +
          "</div>";
      } else {
        pbListHtml =
          '<div class="ct-cop-mem-list">' +
          state.playbooks.map(function (pb) {
            return (
              '<div class="ct-cop-mem-item">' +
              '  <div class="ct-cop-mem-item__main">' +
              '    <span class="ct-cop-mem-cat">' + escHtml(String(pb.category || "question_style").replace(/_/g, " ")) + "</span>" +
              '    <span class="ct-cop-mem-item__txt">' + escHtml(pb.content || "") + "</span>" +
              "  </div>" +
              (isAdmin ? '  <button type="button" class="ct-cop-mem-item__del" data-cop-act="del-playbook" data-pid="' + escHtml(pb.id) + '" aria-label="Remove playbook rule">Remove</button>' : "") +
              "</div>"
            );
          }).join("") +
          "</div>";
      }
      var pbEditorHtml = isAdmin
        ? '<div class="ct-cop-mem-form">' +
          '  <div class="ct-cop-mem-form__row">' +
          '    <select class="ct-cop-formcard__input" data-cop-pb-cat="1" style="max-width:142px" aria-label="Playbook category">' +
          cats.map(function (c) {
            return '<option value="' + c.value + '"' + (state.playbookDraftCat === c.value ? " selected" : "") + ">" + c.label + "</option>";
          }).join("") +
          "    </select>" +
          '    <input type="text" id="ctCopPbInput" class="ct-cop-formcard__input" data-cop-pb-input="1" maxlength="240" placeholder="e.g. Follow WAEC style and 45 min default" value="' + escHtml(state.playbookDraftText || "") + '" aria-label="New school playbook rule" />' +
          '    <button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="add-playbook">Save</button>' +
          "  </div>" +
          (state.playbooksError ? '<div class="ct-cop-formcard__err" style="margin:0">' + escHtml(state.playbooksError) + "</div>" : "") +
          "</div>"
        : '<div class="ct-cop-mem-ro-note">School Playbook rules are managed by your school administrator and guide all teachers. Any rule in <strong>My Memory</strong> automatically takes priority for your account.</div>';
      bodyInner = pbEditorHtml + pbListHtml;
    } else {
      var listHtml = "";
      if (state.memLoading && !state.memories.length) {
        listHtml = '<div class="ct-cop-hist__empty">Loading saved preferences...</div>';
      } else if (!state.memories.length) {
        listHtml = '<div class="ct-cop-hist__empty">No saved preferences yet. Tell Copilot "Remember I prefer..." or add one above.</div>';
      } else {
        listHtml =
          '<div class="ct-cop-mem-list">' +
          state.memories.map(function (m) {
            return (
              '<div class="ct-cop-mem-item">' +
              '  <div class="ct-cop-mem-item__main">' +
              '    <span class="ct-cop-mem-cat">' + escHtml(String(m.category || "general").replace(/_/g, " ")) + "</span>" +
              '    <span class="ct-cop-mem-item__txt">' + escHtml(m.content || "") + "</span>" +
              "  </div>" +
              '  <button type="button" class="ct-cop-mem-item__del" data-cop-act="del-mem" data-mid="' + escHtml(m.id) + '" aria-label="Delete memory">Remove</button>' +
              "</div>"
            );
          }).join("") +
          "</div>";
      }
      bodyInner =
        '<label class="ct-cop-mem-toggle">' +
        '  <span class="ct-cop-mem-toggle__meta"><strong>Remember preferences across chats</strong><span class="ct-cop-mem-toggle__sub">Applies to future conversations for your account only.</span></span>' +
        '  <input type="checkbox" data-cop-mem-toggle="1"' + (state.memEnabled ? " checked" : "") + " />" +
        "</label>" +
        '<div class="ct-cop-mem-form">' +
        '  <div class="ct-cop-mem-form__row">' +
        '    <select class="ct-cop-formcard__input" data-cop-mem-cat="1" style="max-width:142px" aria-label="Memory category">' +
        cats.map(function (c) {
          return '<option value="' + c.value + '"' + (state.memDraftCat === c.value ? " selected" : "") + ">" + c.label + "</option>";
        }).join("") +
        "    </select>" +
        '    <input type="text" id="ctCopMemInput" class="ct-cop-formcard__input" data-cop-mem-input="1" maxlength="200" placeholder="e.g. Never add explanations unless I ask" value="' + escHtml(state.memDraftText || "") + '" aria-label="New memory preference" />' +
        '    <button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="add-mem">Save</button>' +
        "  </div>" +
        (state.memError ? '<div class="ct-cop-formcard__err" style="margin:0">' + escHtml(state.memError) + "</div>" : "") +
        "</div>" +
        listHtml;
    }

    el.innerHTML =
      '<div class="ct-cop-mem-drawer__head">' +
      '  <h3 class="ct-cop-mem-drawer__title">Copilot Memory</h3>' +
      '  <div style="display:flex;gap:6px;align-items:center">' +
      (tab === "personal" && state.memories.length > 1 ? '<button type="button" class="ct-cop-mem-item__del" data-cop-act="clear-all-mem">Clear all</button>' : "") +
      '    <button type="button" class="ct-cop-iconbtn" data-cop-act="close-mem" aria-label="Close memory manager">' + icoSvg("close", "ct-cop-ico--sm") + "</button>" +
      "  </div>" +
      "</div>" +
      '<div class="ct-cop-mem-drawer__body">' +
      tabsHtml +
      bodyInner +
      "</div>";
  }

  async function togglePinThread(tid, currentlyPinned) {
    try {
      var res = await window.fetch("/api/copilot/threads/" + encodeURIComponent(tid), {
        method: "PATCH",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ pinned: !currentlyPinned }),
      });
      if (res.ok) await loadProfileAndThreads(state.histQuery, false);
    } catch (e) {}
  }

  async function renameHistoryThread(tid, oldTitle) {
    var next = window.prompt("Rename conversation:", oldTitle || "");
    if (!next || !next.trim() || next.trim() === oldTitle) return;
    try {
      var res = await window.fetch("/api/copilot/threads/" + encodeURIComponent(tid), {
        method: "PATCH",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ title: next.trim().slice(0, 80) }),
      });
      if (res.ok) await loadProfileAndThreads(state.histQuery, false);
    } catch (e) {}
  }

  async function deleteHistoryThread(tid) {
    try {
      var res = await window.fetch("/api/copilot/threads/" + encodeURIComponent(tid), {
        method: "DELETE",
        headers: csrfHeaders(),
      });
      if (res.ok) {
        if (state.threadId === tid) {
          state.threadId = null;
          state.turns = [];
          saveSession();
        }
        await loadProfileAndThreads(state.histQuery, false);
        renderPane(false);
      }
    } catch (e) {}
  }

  function groupThreadsByDate(threads) {
    var pinned = [];
    var today = [];
    var week = [];
    var older = [];
    var nowMs = Date.now();
    var startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    var todayMs = startOfToday.getTime();
    var weekMs = nowMs - 7 * 86400 * 1000;

    (threads || []).forEach(function (th) {
      if (th.pinned) { pinned.push(th); return; }
      var ts = Date.parse(th.updated_at || th.created_at || "");
      if (!isNaN(ts) && ts >= todayMs) today.push(th);
      else if (!isNaN(ts) && ts >= weekMs) week.push(th);
      else older.push(th);
    });
    var groups = [];
    if (pinned.length) groups.push({ label: "Pinned", items: pinned });
    if (today.length) groups.push({ label: "Today", items: today });
    if (week.length) groups.push({ label: "Previous 7 days", items: week });
    if (older.length) groups.push({ label: "Older", items: older });
    return groups;
  }

  function renderHistoryPanel() {
    if (!rootEl) return;
    var panel = rootEl.querySelector("#ctCopHistDrawer");
    var scrim = rootEl.querySelector("#ctCopHistScrim");
    var listEl = rootEl.querySelector("#ctCopHistList");
    if (panel) panel.setAttribute("data-open", state.histOpen ? "true" : "false");
    if (scrim) scrim.setAttribute("data-open", state.histOpen ? "true" : "false");
    if (!listEl) return;

    if (state.histLoading && !state.threads.length) {
      listEl.innerHTML = '<div class="ct-cop-hist__empty">Loading conversations...</div>';
      return;
    }
    var groups = groupThreadsByDate(state.threads);
    if (!groups.length) {
      listEl.innerHTML = '<div class="ct-cop-hist__empty">' + (state.histQuery ? "No matching chats." : "Your chats will appear here.") + "</div>";
      return;
    }
    var html = [];
    groups.forEach(function (g) {
      html.push('<div class="ct-cop-hist__group">' + escHtml(g.label) + "</div>");
      g.items.forEach(function (th) {
        var active = state.threadId === th.id;
        html.push(
          '<div class="ct-cop-hist__item" data-active="' + (active ? "true" : "false") + '">' +
          '  <button type="button" class="ct-cop-hist__item-btn" data-cop-act="open-thread" data-tid="' + escHtml(th.id) + '" title="' + escHtml(th.title) + '">' +
          escHtml(th.title || "New conversation") +
          "  </button>" +
          '  <div class="ct-cop-hist__item-acts">' +
          '    <button type="button" class="ct-cop-hist__act" data-active="' + (th.pinned ? "true" : "false") + '" data-cop-act="pin-thread" data-tid="' + escHtml(th.id) + '" data-pinned="' + (th.pinned ? "1" : "0") + '" title="' + (th.pinned ? "Unpin" : "Pin") + '" aria-label="Pin chat">' + icoSvg("pin", "ct-cop-ico--sm") + "</button>" +
          '    <button type="button" class="ct-cop-hist__act" data-cop-act="rename-thread" data-tid="' + escHtml(th.id) + '" data-title="' + escHtml(th.title) + '" title="Rename" aria-label="Rename chat">' + icoSvg("edit", "ct-cop-ico--sm") + "</button>" +
          '    <button type="button" class="ct-cop-hist__act" data-cop-act="del-thread" data-tid="' + escHtml(th.id) + '" title="Delete" aria-label="Delete chat">' + icoSvg("trash", "ct-cop-ico--sm") + "</button>" +
          "  </div>" +
          "</div>"
        );
      });
    });
    listEl.innerHTML = html.join("");
  }

  /* ---- Multimodal File / Photo Upload Handling ---- */
  async function uploadFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    if (state.pendingAttachments.length >= MAX_ATTACHMENTS) {
      showToast("You can attach up to " + MAX_ATTACHMENTS + " files per message.", "bad");
      return;
    }
    state.popOpen = false;
    state.uploading = true;
    renderAttachmentStrip();
    syncComposerButtons();

    var slots = MAX_ATTACHMENTS - state.pendingAttachments.length;
    for (var i = 0; i < Math.min(files.length, slots); i++) {
      var f = files[i];
      try {
        var nameLow = String(f.name || "").toLowerCase();
        var res;
        if (nameLow.endsWith(".pdf")) {
          var pdfPayload = await extractPdfClient(f);
          res = await window.fetch("/api/copilot/upload", {
            method: "POST",
            headers: csrfHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify(pdfPayload),
          });
        } else {
          var fd = new FormData();
          fd.append("file", f, f.name || "upload.png");
          res = await window.fetch("/api/copilot/upload", {
            method: "POST",
            headers: csrfHeaders(),
            body: fd,
          });
        }
        var data = await res.json().catch(function () { return null; });
        if (!res.ok || !data || !data.ok || !data.attachment) {
          showToast((data && data.message) || "Upload rejected.", "bad");
          continue;
        }
        state.pendingAttachments.push(data.attachment);
      } catch (err) {
        showToast((err && err.message) || "Could not process file.", "bad");
      }
    }

    state.uploading = false;
    renderAttachmentStrip();
    syncComposerButtons();
    if (inputEl) {
      try { inputEl.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function renderAttachmentStrip() {
    var strip = rootEl && rootEl.querySelector("#ctCopAttStrip");
    if (!strip) return;
    if (!state.pendingAttachments.length && !state.uploading) {
      strip.innerHTML = "";
      return;
    }
    var html = state.pendingAttachments.map(function (att, idx) {
      var thumb = att.images && att.images[0]
        ? '<img class="ct-cop-att-thumb" src="' + escHtml(att.images[0]) + '" alt="">'
        : '<span class="ct-cop-att-ico">' + icoSvg(att.kind === "image" ? "photo" : "file", "ct-cop-ico--sm") + "</span>";
      var sub = att.local_questions && att.local_questions.length
        ? att.local_questions.length + " Qs ready"
        : att.kind === "image" ? "Image" : att.kind.toUpperCase();
      return (
        '<div class="ct-cop-att-chip">' +
        thumb +
        '<div class="ct-cop-att-chip__body">' +
        '<span class="ct-cop-att-chip__name">' + escHtml(att.filename) + "</span>" +
        '<span class="ct-cop-att-chip__meta">' + escHtml(sub) + "</span>" +
        "</div>" +
        '<button type="button" class="ct-cop-att-chip__x" data-cop-act="rm-att" data-aidx="' + idx + '" aria-label="Remove attachment">' +
        icoSvg("close", "ct-cop-ico--sm") +
        "</button></div>"
      );
    });
    if (state.uploading) {
      html.push('<div class="ct-cop-att-chip"><span class="ct-cop-think__spin"></span><span class="ct-cop-att-chip__name">Reading file...</span></div>');
    }
    strip.innerHTML = '<div class="ct-cop-att-strip">' + html.join("") + "</div>";
  }

  /* ---- Drawer DOM Initialization ---- */
  function ensureDom() {
    if (rootEl && document.body && document.body.contains(rootEl)) return;
    if (!document.body) return;

    rootEl = document.createElement("div");
    rootEl.id = "ctGlobalCopilotRoot";
    rootEl.className = "ct-cop-root";
    rootEl.setAttribute("data-open", "false");
    rootEl.setAttribute("data-docked", "true");
    rootEl.setAttribute("data-wide", state.wide ? "true" : "false");
    rootEl.setAttribute("data-has-turns", state.turns.length ? "true" : "false");
    rootEl.innerHTML =
      '<div class="ct-cop-scrim" data-cop-act="close"></div>' +
      '<aside class="ct-cop-drawer" id="ctCopDrawer" role="dialog" aria-modal="false" aria-label="CogniTara Copilot">' +
      '  <div class="ct-cop-ambient" aria-hidden="true">' +
      '    <span class="ct-cop-ambient__blob ct-cop-ambient__blob--1"></span>' +
      '    <span class="ct-cop-ambient__blob ct-cop-ambient__blob--2"></span>' +
      '    <span class="ct-cop-ambient__blob ct-cop-ambient__blob--3"></span>' +
      '    <span class="ct-cop-ambient__grain"></span>' +
      "  </div>" +
      '  <div class="ct-cop-hist-scrim" id="ctCopHistScrim" data-open="false" data-cop-act="close-hist"></div>' +
      '  <section class="ct-cop-hist" id="ctCopHistDrawer" data-open="false" aria-label="Chat history">' +
      '    <div class="ct-cop-hist__head">' +
      '      <span class="ct-cop-hist__title">Chat history</span>' +
      '      <button type="button" class="ct-cop-iconbtn" data-cop-act="close-hist" aria-label="Close history">' + icoSvg("close", "ct-cop-ico--sm") + "</button>" +
      "    </div>" +
      '    <div class="ct-cop-hist__top">' +
      '      <input type="search" id="ctCopHistSearch" class="ct-cop-hist__search" placeholder="Search chats..." aria-label="Search chats" />' +
      '      <button type="button" class="ct-cop-hist__new" data-cop-act="new">' + icoSvg("newChat", "ct-cop-ico--sm") + "<span>New chat</span></button>" +
      "    </div>" +
      '    <div class="ct-cop-hist__list" id="ctCopHistList"></div>' +
      "  </section>" +
      '  <section class="ct-cop-mem-drawer" id="ctCopMemDrawer" hidden aria-label="Copilot Memory"></section>' +
      '  <header class="ct-cop-dhead">' +
      '    <button type="button" class="ct-cop-iconbtn" data-cop-act="toggle-hist" title="Chat history" aria-label="Chat history">' + icoSvg("menu", "ct-cop-ico--sm") + "</button>" +
      '    <div class="ct-cop-dhead__brand">' +
      '      <span id="ctCopHeadEmblem">' + prismEmblemHtml("md", "idle") + "</span>" +
      '      <h2 class="ct-cop-dhead__title">Copilot</h2>' +
      '      <span class="ct-cop-dhead__ctx" id="ctCopCtxChip"></span>' +
      "    </div>" +
      '    <div class="ct-cop-dhead__actions">' +
      '      <button type="button" class="ct-cop-iconbtn" data-cop-act="toggle-mem" title="Copilot Memory" aria-label="Copilot Memory">' + icoSvg("memory", "ct-cop-ico--sm") + "</button>" +
      '      <button type="button" class="ct-cop-iconbtn" data-cop-act="new" title="New chat" aria-label="New chat">' + icoSvg("newChat", "ct-cop-ico--sm") + "</button>" +
      '      <button type="button" class="ct-cop-iconbtn ct-cop-iconbtn--wide" id="ctCopWideBtn" data-cop-act="wide" title="Expand panel" aria-label="Expand panel">' + icoSvg("expand", "ct-cop-ico--sm") + "</button>" +
      '      <button type="button" class="ct-cop-iconbtn" data-cop-act="close" title="Close (Esc)" aria-label="Close Copilot">' + icoSvg("close", "ct-cop-ico--sm") + "</button>" +
      "    </div>" +
      "  </header>" +
      '  <div class="ct-cop-scroll" id="ctCopScroll"></div>' +
      '  <div class="ct-cop-foot" id="ctCopFoot">' +
      '    <input type="file" id="ctCopPhotoInput" accept="image/png,image/jpeg,image/webp" multiple hidden />' +
      '    <input type="file" id="ctCopFileInput" accept=".pdf,.docx,.xlsx,.csv,.txt" multiple hidden />' +
      '    <div id="ctCopSlashHost"></div>' +
      '    <div id="ctCopPopHost"></div>' +
      '    <div id="ctCopAttStrip"></div>' +
      '    <div class="ct-cop-capsule">' +
      '      <button type="button" class="ct-cop-plusbtn" data-cop-act="pop" title="Attach photo, file, or smart workflow" aria-label="Attach or smart workflows">' + icoSvg("plus") + "</button>" +
      '      <textarea id="ctCopInput" class="ct-cop-composer__input" rows="1" placeholder="Ask Copilot" aria-label="Message Copilot"></textarea>' +
      '      <button type="button" id="ctCopSendBtn" class="ct-cop-send" data-cop-act="send" aria-label="Send message">' + icoSvg("send") + "</button>" +
      "    </div>" +
      '    <p class="ct-cop-disclaimer">Copilot can make mistakes. Actions wait for your confirmation.</p>' +
      "  </div>" +
      '  <div class="ct-cop-dropzone" id="ctCopDropzone" hidden>' +
      icoSvg("file") +
      '    <span>Drop photo or exam file to attach</span>' +
      '    <span class="ct-cop-dropzone__sub">PNG, JPG, WEBP, PDF, DOCX, XLSX, CSV, TXT</span>' +
      "  </div>" +
      "</aside>";
    document.body.appendChild(rootEl);

    scrollEl = rootEl.querySelector("#ctCopScroll");
    inputEl = rootEl.querySelector("#ctCopInput");

    if (inputEl) {
      inputEl.addEventListener("input", function () {
        autosizeInput();
        syncSlashMenu();
        syncComposerButtons();
      });
      inputEl.addEventListener("keydown", function (e) {
        if (state.slashOpen && state.slashItems.length) {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            state.slashIndex = (state.slashIndex + 1) % state.slashItems.length;
            renderSlashMenu();
            return;
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            state.slashIndex = (state.slashIndex - 1 + state.slashItems.length) % state.slashItems.length;
            renderSlashMenu();
            return;
          }
          if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
            e.preventDefault();
            applySlashChoice(state.slashItems[state.slashIndex] || state.slashItems[0]);
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            closeSlashMenu();
            return;
          }
        }
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          if (!state.busy && !state.uploading) sendPrompt(inputEl.value);
        }
      });
      inputEl.addEventListener("paste", function (e) {
        var items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        var imgs = [];
        for (var i = 0; i < items.length; i++) {
          if (items[i].kind === "file" && items[i].type && items[i].type.indexOf("image/") === 0) {
            var f = items[i].getAsFile();
            if (f) imgs.push(f);
          }
        }
        if (imgs.length) {
          e.preventDefault();
          uploadFiles(imgs);
        }
      });
    }

    var photoInput = rootEl.querySelector("#ctCopPhotoInput");
    var fileInput = rootEl.querySelector("#ctCopFileInput");
    if (photoInput) {
      photoInput.addEventListener("change", function () {
        if (photoInput.files && photoInput.files.length) uploadFiles(photoInput.files);
        photoInput.value = "";
      });
    }
    if (fileInput) {
      fileInput.addEventListener("change", function () {
        if (fileInput.files && fileInput.files.length) uploadFiles(fileInput.files);
        fileInput.value = "";
      });
    }

    var histSearch = rootEl.querySelector("#ctCopHistSearch");
    if (histSearch) {
      histSearch.addEventListener("input", function () {
        state.histQuery = histSearch.value || "";
        if (_histSearchTimer) clearTimeout(_histSearchTimer);
        _histSearchTimer = setTimeout(function () {
          loadProfileAndThreads(state.histQuery, false);
        }, 220);
      });
    }

    // Drag & drop files onto drawer
    var drawer = rootEl.querySelector("#ctCopDrawer");
    var dropzone = rootEl.querySelector("#ctCopDropzone");
    var dragDepth = 0;
    if (drawer && dropzone) {
      drawer.addEventListener("dragenter", function (e) {
        if (e.dataTransfer && e.dataTransfer.types && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") !== -1) {
          e.preventDefault();
          dragDepth++;
          dropzone.hidden = false;
        }
      });
      drawer.addEventListener("dragover", function (e) {
        if (dragDepth > 0) e.preventDefault();
      });
      drawer.addEventListener("dragleave", function () {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) dropzone.hidden = true;
      });
      drawer.addEventListener("drop", function (e) {
        e.preventDefault();
        dragDepth = 0;
        dropzone.hidden = true;
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
          uploadFiles(e.dataTransfer.files);
        }
      });
    }

    rootEl.addEventListener("click", handleRootClick);
    rootEl.addEventListener("change", handleRootChange);
    rootEl.addEventListener("input", handleRootInput);
  }

  function autosizeInput() {
    if (!inputEl) return;
    inputEl.style.height = "auto";
    inputEl.style.height = Math.min(inputEl.scrollHeight, 150) + "px";
  }

  function syncComposerButtons() {
    var sendBtn = rootEl && rootEl.querySelector("#ctCopSendBtn");
    if (!sendBtn) return;
    if (state.busy) {
      sendBtn.className = "ct-cop-send ct-cop-send--stop";
      sendBtn.setAttribute("data-cop-act", "stop");
      sendBtn.setAttribute("aria-label", "Stop generating");
      sendBtn.disabled = false;
      sendBtn.innerHTML = icoSvg("stop");
    } else {
      sendBtn.className = "ct-cop-send";
      sendBtn.setAttribute("data-cop-act", "send");
      sendBtn.setAttribute("aria-label", "Send message");
      var hasText = Boolean(inputEl && inputEl.value.trim());
      var hasAtts = state.pendingAttachments.length > 0;
      sendBtn.disabled = state.uploading || (!hasText && !hasAtts);
      sendBtn.innerHTML = icoSvg("send");
    }
  }

  function closeSlashMenu() {
    if (!state.slashOpen && !state.slashItems.length) return;
    state.slashOpen = false;
    state.slashItems = [];
    state.slashIndex = 0;
    renderSlashMenu();
  }

  function renderSlashMenu() {
    var host = rootEl && rootEl.querySelector("#ctCopSlashHost");
    if (!host) return;
    if (!state.slashOpen || !state.slashItems.length) {
      host.innerHTML = "";
      return;
    }
    var itemsHtml = state.slashItems.map(function (item, idx) {
      var active = idx === state.slashIndex;
      return (
        '<button type="button" class="ct-cop-slash__item" role="option" aria-selected="' +
        (active ? "true" : "false") +
        '" data-active="' +
        (active ? "true" : "false") +
        '" data-cop-slash-idx="' +
        idx +
        '">' +
        '<span class="ct-cop-slash__cmd">' + escHtml(item.cmd) + "</span>" +
        '<span class="ct-cop-slash__body">' +
        '<span class="ct-cop-slash__title">' + escHtml(item.title) + "</span>" +
        '<span class="ct-cop-slash__desc">' + escHtml(item.desc) + "</span>" +
        "</span></button>"
      );
    }).join("");
    host.innerHTML =
      '<div class="ct-cop-slash" role="region" aria-label="Slash commands">' +
      '<div class="ct-cop-slash__head"><span>Slash commands</span><span class="ct-cop-slash__hint">Enter to pick · Esc</span></div>' +
      '<div class="ct-cop-slash__list" role="listbox">' +
      itemsHtml +
      "</div></div>";
  }

  function syncSlashMenu() {
    if (!inputEl) return;
    var val = String(inputEl.value || "");
    if (/^\/[^\s]*$/.test(val)) {
      var meta = getShellMeta();
      var matches = getSlashCommandsForRole(meta.role, val);
      if (matches.length) {
        state.slashOpen = true;
        state.slashItems = matches;
        if (state.slashIndex >= matches.length) state.slashIndex = 0;
        if (state.popOpen) {
          state.popOpen = false;
          var popHost = rootEl && rootEl.querySelector("#ctCopPopHost");
          if (popHost) popHost.innerHTML = "";
          var plusBtn = rootEl && rootEl.querySelector(".ct-cop-plusbtn");
          if (plusBtn) plusBtn.setAttribute("aria-expanded", "false");
        }
        renderSlashMenu();
        return;
      }
    }
    closeSlashMenu();
  }

  function fillComposerTemplate(tpl) {
    closeSlashMenu();
    state.popOpen = false;
    renderPane(false);
    if (!inputEl) return;
    inputEl.value = String(tpl || "");
    autosizeInput();
    syncComposerButtons();
    try {
      inputEl.focus({ preventScroll: true });
      var endPos = inputEl.value.length;
      inputEl.setSelectionRange(endPos, endPos);
    } catch (e) {}
  }

  function applySlashChoice(item) {
    if (!item) return;
    closeSlashMenu();
    if (item.mode === "send") {
      if (inputEl) { inputEl.value = ""; autosizeInput(); }
      sendPrompt(item.prompt);
    } else {
      fillComposerTemplate(item.template);
    }
  }

  /* ---- Extracted & Generated Questions Target Picker Helpers ---- */
  function isUploadAddPatch(qp) {
    if (!qp || !Array.isArray(qp.ops) || !qp.ops.length) return false;
    if (qp.target_mode === "staged") return false;
    return (
      qp.source_mode === "upload" ||
      qp.source_mode === "generated" ||
      qp.ops.every(function (op) { return op.op === "add"; })
    );
  }

  function isCeExamPatch(qp) {
    if (qp && qp.target_exam_kind === "ce_exam") return true;
    var r = (state.profile && state.profile.role) || getShellMeta().role;
    return r === "admin";
  }

  function getTargetExamOptionsForPatch(qp) {
    var isCe = isCeExamPatch(qp);
    var sourceList = isCe
      ? ((state.profile && state.profile.accessible_ce_exams) || [])
      : ((state.profile && state.profile.accessible_exams) || []);
    var exams = sourceList.slice();
    if (qp && qp.target_exam_id) {
      var hasTgt = exams.some(function (e) { return String(e.id) === String(qp.target_exam_id); });
      if (!hasTgt) {
        exams.unshift({
          id: qp.target_exam_id,
          name: qp.exam_name || ((isCe ? "Common Entrance #" : "Exam #") + qp.target_exam_id),
          class_name: qp.class_name || "",
          target_class: qp.class_name || "",
          sections: qp.target_section_id
            ? [{ id: qp.target_section_id, name: qp.section_name || "Section A" }]
            : [{ id: "", name: qp.section_name || "Section A" }],
        });
      }
    }
    return exams;
  }

  function ensureTargetSelection(turn) {
    var qp = turn.question_patch;
    if (!qp || !isUploadAddPatch(qp)) return;
    if (turn.targetChoice) return;
    var isCe = isCeExamPatch(qp);
    var exams = getTargetExamOptionsForPatch(qp);
    var defaultClass = isCe
      ? ((state.profile && state.profile.available_classes && state.profile.available_classes[0]) || "JSS 1")
      : ((state.profile && state.profile.assigned_classes && state.profile.assigned_classes[0]) || "SS 1");
    var defaultSubj = (state.profile && state.profile.subjects && state.profile.subjects[0]) || "General";
    var defaultDur = isCe ? "60" : "45";

    if (qp.default_target === "__new__") {
      turn.targetChoice = {
        examId: "__new__",
        sectionId: "",
        newName: String(qp.requested_new_name || "").trim(),
        newClass: defaultClass,
        newDuration: defaultDur,
        newSubject: defaultSubj,
        newPassMark: "50",
        userEdited: false,
      };
      return;
    }

    var defaultExamId = qp.target_exam_id ? String(qp.target_exam_id) : (exams[0] ? String(exams[0].id) : "__new__");
    var foundEx = exams.find(function (e) { return String(e.id) === defaultExamId; });
    var defaultSecId = qp.target_section_id
      ? String(qp.target_section_id)
      : (foundEx && foundEx.sections && foundEx.sections[0] ? String(foundEx.sections[0].id) : "");
    turn.targetChoice = {
      examId: foundEx ? String(foundEx.id) : (qp.target_exam_id ? String(qp.target_exam_id) : "__new__"),
      sectionId: defaultSecId,
      newName: String(qp.requested_new_name || "").trim(),
      newClass: defaultClass,
      newDuration: defaultDur,
      newSubject: defaultSubj,
      newPassMark: "50",
      userEdited: false,
    };
  }

  function renderTargetPickerHtml(turn) {
    var qp = turn.question_patch;
    if (!isUploadAddPatch(qp)) return "";
    ensureTargetSelection(turn);
    var isCe = isCeExamPatch(qp);
    var tc = turn.targetChoice;
    var exams = getTargetExamOptionsForPatch(qp);
    var selectedExam = exams.find(function (e) { return String(e.id) === tc.examId; });
    var sections = (selectedExam && selectedExam.sections) || [];
    var selectedSec = sections.find(function (s) { return String(s.id) === tc.sectionId; }) || sections[0];
    var classOpts = ((state.profile && (state.profile.assigned_classes && state.profile.assigned_classes.length ? state.profile.assigned_classes : state.profile.available_classes)) || []);

    var newPrefix = isCe ? "New Common Entrance: " : "New exam: ";
    var newFallback = isCe ? "Create new Common Entrance exam" : "Create new exam";
    var selFallback = isCe ? "Selected Common Entrance" : "Selected exam";
    var destSummary = tc.examId === "__new__"
      ? (String(tc.newName || "").trim() ? newPrefix + String(tc.newName).trim() : newFallback)
      : (selectedExam ? selectedExam.name : (qp.exam_name || selFallback)) + " · " + (selectedSec ? selectedSec.name : (qp.section_name || "Section A"));
    var showFullPicker = Boolean(turn.targetPickerOpen || tc.examId === "__new__" || !selectedExam);

    var out = [
      '<div class="ct-cop-qrev__dest">' +
      '  <span class="ct-cop-qrev__dest-txt">Adding to: <strong>' + escHtml(destSummary) + "</strong></span>" +
      '  <button type="button" class="ct-cop-qrev__dest-btn" data-cop-act="toggle-target-picker" data-turn="' + turn.id + '">' +
      (showFullPicker ? "Done" : "Change") +
      "  </button>" +
      "</div>"
    ];

    if (!showFullPicker) return out.join("");

    var createOptLbl = isCe ? "+ Create new Common Entrance exam..." : "+ Create new exam...";
    var examOptionsHtml = exams.map(function (ex) {
      var clsLbl = ex.target_class || ex.class_name || ex.class || "";
      return '<option value="' + escHtml(ex.id) + '"' + (String(ex.id) === tc.examId ? " selected" : "") + ">" + escHtml(ex.name + (clsLbl ? " (" + clsLbl + ")" : "")) + "</option>";
    }).join("") + '<option value="__new__"' + (tc.examId === "__new__" ? " selected" : "") + ">" + createOptLbl + "</option>";

    out.push('<div class="ct-cop-target">');
    out.push('<div class="ct-cop-target__row">');
    out.push(
      '<label class="ct-cop-target__label">' + (isCe ? "Target Common Entrance exam" : "Target exam") +
      '<select class="ct-cop-target__select" data-cop-target="exam" data-turn="' + turn.id + '">' +
      examOptionsHtml +
      "</select></label>"
    );
    if (tc.examId !== "__new__") {
      var secOptionsHtml = sections.map(function (sec) {
        return '<option value="' + escHtml(sec.id) + '"' + (String(sec.id) === tc.sectionId ? " selected" : "") + ">" + escHtml(sec.name) + "</option>";
      }).join("");
      out.push(
        '<label class="ct-cop-target__label">Section' +
        '<select class="ct-cop-target__select" data-cop-target="section" data-turn="' + turn.id + '">' +
        (secOptionsHtml || '<option value="">Section A</option>') +
        "</select></label>"
      );
    }
    out.push("</div>");

    if (tc.examId === "__new__") {
      out.push('<div class="ct-cop-target__new">');
      out.push(
        '<label class="ct-cop-target__label ct-cop-target__new-full">' + (isCe ? "New Common Entrance name" : "New exam name") +
        '<input type="text" class="ct-cop-target__input" data-cop-new="name" data-turn="' + turn.id + '" value="' + escHtml(tc.newName) + '" placeholder="' + (isCe ? "e.g. 2027 JSS 1 Entrance Examination" : "e.g. SS 2 Physics Midterm") + '" /></label>'
      );
      if (classOpts.length) {
        out.push(
          '<label class="ct-cop-target__label">' + (isCe ? "Target admission class" : "Class") +
          '<select class="ct-cop-target__select" data-cop-new="class" data-turn="' + turn.id + '">' +
          classOpts.map(function (c) {
            return '<option value="' + escHtml(c) + '"' + (c === tc.newClass ? " selected" : "") + ">" + escHtml(c) + "</option>";
          }).join("") +
          "</select></label>"
        );
      } else {
        out.push(
          '<label class="ct-cop-target__label">' + (isCe ? "Target admission class" : "Class") +
          '<input type="text" class="ct-cop-target__input" data-cop-new="class" data-turn="' + turn.id + '" value="' + escHtml(tc.newClass) + '" placeholder="' + (isCe ? "JSS 1" : "SS 2") + '" /></label>'
        );
      }
      out.push(
        '<label class="ct-cop-target__label">Duration (mins)' +
        '<input type="number" min="5" max="240" class="ct-cop-target__input" data-cop-new="duration" data-turn="' + turn.id + '" value="' + escHtml(tc.newDuration) + '" /></label>'
      );
      if (isCe) {
        out.push(
          '<label class="ct-cop-target__label">Cutoff (%)' +
          '<input type="number" min="1" max="100" class="ct-cop-target__input" data-cop-new="passmark" data-turn="' + turn.id + '" value="' + escHtml(tc.newPassMark || "50") + '" /></label>'
        );
      }
      out.push("</div>");
    }
    out.push("</div>");
    return out.join("");
  }

  /* ---- Render Question Patch & Actions ---- */
  function renderQuestionPatchHtml(turn) {
    var qp = turn.question_patch;
    if (!qp) return "";
    var parts = [];
    var verifs = qp.verifications || [];
    if (verifs.length) {
      var stats = qp.stats || {};
      var wrong = verifs.filter(function (v) { return v.status === "wrong"; });
      var amb = verifs.filter(function (v) { return v.status === "ambiguous"; });
      var ok = verifs.filter(function (v) { return v.status === "correct"; });
      parts.push(
        '<div class="ct-cop-audit"><div class="ct-cop-audit__grid">' +
        '<div class="ct-cop-audit__stat"><span class="ct-cop-audit__val">' + (stats.verified_correct != null ? stats.verified_correct : ok.length) + '</span><span class="ct-cop-audit__lbl">Correct</span></div>' +
        '<div class="ct-cop-audit__stat" data-emph="' + (wrong.length ? "true" : "false") + '"><span class="ct-cop-audit__val">' + (stats.flagged_wrong != null ? stats.flagged_wrong : wrong.length) + '</span><span class="ct-cop-audit__lbl">Wrong</span></div>' +
        '<div class="ct-cop-audit__stat"><span class="ct-cop-audit__val">' + (stats.ambiguous != null ? stats.ambiguous : amb.length) + '</span><span class="ct-cop-audit__lbl">Unclear</span></div>' +
        "</div>"
      );
      var flagged = wrong.concat(amb);
      if (flagged.length) {
        parts.push('<div class="ct-cop-flags">');
        flagged.forEach(function (v) {
          var lbl = v.status === "wrong" ? "Marked " + escHtml(v.current_answer) + ", should be " + escHtml(v.suggested_answer) : "Needs review";
          parts.push('<div class="ct-cop-flag"><div class="ct-cop-flag__top"><span class="ct-cop-qtag">Q' + escHtml(v.index) + "</span><span>" + lbl + '</span></div><div class="ct-cop-flag__note">' + escHtml(v.note || "") + "</div></div>");
        });
        parts.push("</div>");
      }
      if (ok.length) {
        parts.push(
          '<details class="ct-cop-verified"><summary>Verified correct (' + ok.length + ')</summary><div class="ct-cop-verified__list">' +
          ok.map(function (v) {
            return '<div class="ct-cop-verified__row"><span class="ct-cop-qtag">Q' + escHtml(v.index) + "</span><span>" + escHtml(v.note || "Verified (" + v.current_answer + ")") + "</span></div>";
          }).join("") +
          "</div></details>"
        );
      }
      parts.push("</div>");
    }

    var ops = qp.ops || [];
    if (!ops.length) return parts.join("");

    // Historical cards loaded from History are strictly read-only summaries (never re-executable)
    if (turn.historical) {
      var statusLbl = turn.patchState === "applied" ? "Applied" : turn.patchState === "undone" ? "Undone" : turn.patchState === "cancelled" ? "Cancelled" : "Historical proposal";
      parts.push(
        '<div class="ct-cop-card ct-cop-card--readonly"><div class="ct-cop-card__head"><div><div class="ct-cop-card__title">' +
        escHtml(qp.summary || (ops.length + " question change(s)")) +
        '</div><div class="ct-cop-card__sub">' +
        escHtml(turn.doneMsg || ((qp.exam_name ? qp.exam_name + " · " : "") + (qp.section_name || "Questions"))) +
        '</div></div><span class="ct-cop-readonly-pill">' + escHtml(statusLbl) + "</span></div></div>"
      );
      return parts.join("");
    }

    if (turn.patchState === "applied") {
      var doneHref = safeRelativeHref(turn.patchHref);
      parts.push(
        '<div class="ct-cop-done"><div class="ct-cop-done__left"><span class="ct-cop-done__dot">' +
        icoSvg("check", "ct-cop-ico--sm") +
        "</span><span>" + escHtml(turn.doneMsg || "Applied changes.") + '</span></div><div style="display:flex;gap:6px">' +
        (doneHref ? '<a class="ct-cop-btn" href="' + escHtml(doneHref) + '" data-cop-nav="' + escHtml(doneHref) + '">Open</a>' : "") +
        (turn.patchUndo ? '<button type="button" class="ct-cop-btn" data-cop-act="undo-patch" data-turn="' + turn.id + '">' + icoSvg("undo", "ct-cop-ico--sm") + "Undo</button>" : "") +
        "</div></div>"
      );
      return parts.join("");
    }
    if (turn.patchState === "undone" || turn.patchState === "discarded") {
      parts.push('<div class="ct-cop-note"><span>' + escHtml(turn.patchState === "undone" ? "Changes undone." : "Changes discarded.") + "</span></div>");
      return parts.join("");
    }

    var sel = turn.selected || ops.map(function () { return true; });
    var selCount = sel.filter(Boolean).length;
    var isAddCard = isUploadAddPatch(qp);
    var isGeneratedCard = qp.source_mode === "generated";
    var isBankCard = qp.source_mode === "bank";
    var cardHeading = isBankCard
      ? ops.length + (ops.length === 1 ? " bank question" : " bank questions")
      : isGeneratedCard
      ? ops.length + (ops.length === 1 ? " generated question" : " generated questions")
      : isAddCard
      ? ops.length + (ops.length === 1 ? " extracted question" : " extracted questions")
      : ops.length + (ops.length === 1 ? " proposed change" : " proposed changes");
    var targetTitle = isBankCard
      ? "Review selected bank questions"
      : isGeneratedCard
      ? "Review generated questions · tap any option to switch key"
      : isAddCard
      ? "Review extracted questions before adding"
      : (qp.exam_name ? qp.exam_name + " · " : "") + (qp.section_name || "Questions");
    var badgeHtml = isBankCard
      ? '<span class="ct-cop-card__badge">Bank</span>'
      : isGeneratedCard
      ? '<span class="ct-cop-card__badge">Generated</span>'
      : qp.source_mode === "upload"
      ? '<span class="ct-cop-card__badge">Extracted</span>'
      : "";

    var passageHtml = "";
    var pgTitle = qp.passage_group ? (qp.passage_group.group_name || qp.passage_group.title || "") : "";
    var pgBody = qp.passage_group ? (qp.passage_group.group_content || qp.passage_group.passage || qp.passage_group.content || "") : "";
    if (qp.passage_group && (pgTitle || pgBody)) {
      passageHtml =
        '<div class="ct-cop-qrev__passage">' +
        '  <span class="ct-cop-qrev__passage-lbl">Linked comprehension passage</span>' +
        (pgTitle ? '  <div class="ct-cop-qrev__passage-title">' + escHtml(pgTitle) + "</div>" : "") +
        '  <div class="ct-cop-qrev__passage-body">' + escHtml(pgBody) + "</div>" +
        "</div>";
    }

    var actionBar = (
      '<div class="ct-cop-qrev__foot"><span class="ct-cop-card__sel">' + selCount + " of " + ops.length + ' selected</span>' +
      '<div class="ct-cop-card__btns">' +
      '<button type="button" class="ct-cop-btn ct-cop-btn--ghost" data-cop-act="discard-patch" data-turn="' + turn.id + '">Discard</button>' +
      '<button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="apply-patch" data-turn="' + turn.id + '"' +
      (selCount === 0 || turn.editingIdx >= 0 || turn.patchState === "applying" ? " disabled" : "") + ">" +
      icoSvg("check", "ct-cop-ico--sm") +
      (turn.patchState === "applying" ? "Saving..." : (isAddCard ? "Approve &amp; add " + selCount + (selCount === 1 ? " question" : " questions") : "Apply " + selCount + (selCount === 1 ? " change" : " changes"))) +
      "</button></div></div>"
    );
    parts.push(
      '<div class="ct-cop-card" role="group" aria-label="Proposed question changes">' +
      '<div class="ct-cop-card__head"><div><div class="ct-cop-card__title" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
      "<span>" + escHtml(cardHeading) + "</span>" + badgeHtml +
      '</div><div class="ct-cop-card__sub">' + escHtml(targetTitle) + '</div></div>' +
      '<button type="button" class="ct-cop-card__toggle" data-cop-act="toggle-all" data-turn="' + turn.id + '">' +
      (selCount === ops.length ? "Clear all" : "Select all") +
      "</button></div>" +
      renderTargetPickerHtml(turn) +
      (isAddCard ? actionBar : "") +
      passageHtml +
      '<div class="ct-cop-card__list">'
    );
    ops.forEach(function (op, idx) {
      var on = sel[idx] !== false;
      var kindLbl = op.op === "remove" ? "Remove" : op.op === "add" ? (isBankCard ? "Bank" : "New") : op.category === "answer_fix" ? "Answer fix" : "Edit";
      var bloomLvl = (op.question && op.question.bloom_level) || op.bloom_level || "";
      var bloomHtml = bloomLvl ? '<span class="ct-cop-bloom-pill">' + escHtml(bloomLvl) + "</span>" : "";

      if (op.op === "add" && op.question) {
        var q = op.question;
        var curAns = resolveAnswerLetter(q.answer, q.option1, q.option2, q.option3, q.option4);
        var isEditing = turn.editingIdx === idx;
        var edDraft = isEditing && turn.editingDraft ? turn.editingDraft : null;
        var bodyInner = "";
        if (isEditing && edDraft) {
          bodyInner =
            '<div class="ct-cop-qedit">' +
            '  <label class="ct-cop-qedit__lbl">Question stem<textarea class="ct-cop-qedit__ta" data-cop-qedit="question" data-turn="' + turn.id + '">' + escHtml(edDraft.question || "") + "</textarea></label>" +
            '  <div class="ct-cop-qedit__grid">' +
            '    <label class="ct-cop-qedit__lbl">Option A<input type="text" class="ct-cop-qedit__inp" data-cop-qedit="option1" data-turn="' + turn.id + '" value="' + escHtml(edDraft.option1 || "") + '" /></label>' +
            '    <label class="ct-cop-qedit__lbl">Option B<input type="text" class="ct-cop-qedit__inp" data-cop-qedit="option2" data-turn="' + turn.id + '" value="' + escHtml(edDraft.option2 || "") + '" /></label>' +
            '    <label class="ct-cop-qedit__lbl">Option C<input type="text" class="ct-cop-qedit__inp" data-cop-qedit="option3" data-turn="' + turn.id + '" value="' + escHtml(edDraft.option3 || "") + '" /></label>' +
            '    <label class="ct-cop-qedit__lbl">Option D<input type="text" class="ct-cop-qedit__inp" data-cop-qedit="option4" data-turn="' + turn.id + '" value="' + escHtml(edDraft.option4 || "") + '" /></label>' +
            "  </div>" +
            '  <div class="ct-cop-qedit__ansrow">' +
            '    <span class="ct-cop-qedit__lbl" style="margin:0">Correct answer</span>' +
            '    <div class="ct-cop-qedit__ansbtns">' +
            LETTERS.map(function (L) {
              return '<button type="button" class="ct-cop-qedit__ansbtn" data-cop-act="q-edit-ans" data-turn="' + turn.id + '" data-letter="' + L + '" data-active="' + (edDraft.answer === L ? "true" : "false") + '">' + L + "</button>";
            }).join("") +
            "    </div>" +
            "  </div>" +
            '  <label class="ct-cop-qedit__lbl">Explanation (optional)<input type="text" class="ct-cop-qedit__inp" data-cop-qedit="explanation" data-turn="' + turn.id + '" value="' + escHtml(edDraft.explanation || "") + '" placeholder="Leave blank for no explanation" /></label>' +
            '  <div class="ct-cop-qedit__acts">' +
            '    <button type="button" class="ct-cop-btn ct-cop-btn--ghost" data-cop-act="q-edit-cancel" data-turn="' + turn.id + '">Cancel</button>' +
            '    <button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="q-edit-save" data-turn="' + turn.id + '" data-qidx="' + idx + '">Save</button>' +
            "  </div>" +
            "</div>";
        } else {
          var optPairs = [
            ["A", q.option1],
            ["B", q.option2],
            ["C", q.option3],
            ["D", q.option4],
          ].filter(function (p) { return String(p[1] || "").trim() !== ""; });
          var thumbHtml = "";
          if (q.diagram_svg) {
            var safeThumbSvg = sanitizeDiagramSvg(q.diagram_svg);
            if (safeThumbSvg) thumbHtml = '<div class="ct-cop-qrev__thumb">' + safeThumbSvg + "</div>";
          } else if (q.image_data && String(q.image_data).indexOf("data:image/png;base64,") === 0) {
            thumbHtml = '<div class="ct-cop-qrev__thumb"><img src="' + escHtml(q.image_data) + '" alt="Question diagram" /></div>';
          }
          bodyInner =
            '<div class="ct-cop-qitem__stem">' + escHtml(q.question || "") + "</div>" +
            thumbHtml +
            (optPairs.length
              ? '<div class="ct-cop-qopts">' +
                optPairs.map(function (pair) {
                  var L = pair[0];
                  var isRight = curAns === L;
                  return (
                    '<button type="button" class="ct-cop-qopt" data-correct="' + (isRight ? "true" : "false") + '" data-cop-act="q-set-ans" data-turn="' + turn.id + '" data-qidx="' + idx + '" data-letter="' + L + '" title="Set ' + L + ' as correct answer" aria-pressed="' + (isRight ? "true" : "false") + '">' +
                    '<span class="ct-cop-qopt__let">' + L + "</span>" +
                    '<span class="ct-cop-qopt__txt">' + escHtml(pair[1]) + "</span>" +
                    "</button>"
                  );
                }).join("") +
                "</div>"
              : '<div class="ct-cop-delta__row"><span class="ct-cop-delta__key">Answer</span><span class="ct-cop-ans ct-cop-ans--new"><span class="ct-cop-ans__let">' + escHtml(curAns) + "</span></span></div>") +
            (q.explanation ? '<div class="ct-cop-qitem__exp"><strong>Note:</strong> ' + escHtml(q.explanation) + "</div>" : "");
        }

        parts.push(
          '<div class="ct-cop-change" data-on="' + (on ? "true" : "false") + '">' +
          '<input type="checkbox" class="ct-cop-check" data-cop-chk="' + turn.id + ":" + idx + '"' + (on ? " checked" : "") + ' aria-label="Include question ' + (idx + 1) + '">' +
          '<div class="ct-cop-change__body">' +
          '<div class="ct-cop-qitem__head">' +
          '<div class="ct-cop-qitem__meta"><span class="ct-cop-qtag">#' + (idx + 1) + '</span><span class="ct-cop-kind">' + escHtml(kindLbl) + "</span>" + bloomHtml + "</div>" +
          (!isEditing ? '<button type="button" class="ct-cop-qitem__editbtn" data-cop-act="q-edit-open" data-turn="' + turn.id + '" data-qidx="' + idx + '">Edit</button>' : "") +
          "</div>" +
          bodyInner +
          "</div></div>"
        );
        return;
      }

      var deltaHtml = "";
      if (op.op === "update" && op.patch) {
        var rows = [];
        if (op.patch.answer) rows.push('<div class="ct-cop-delta__row"><span class="ct-cop-delta__key">Answer</span><span class="ct-cop-ans ct-cop-ans--new"><span class="ct-cop-ans__let">' + escHtml(op.patch.answer) + "</span></span></div>");
        if (op.patch.question) rows.push('<div class="ct-cop-delta__row"><span class="ct-cop-delta__key">Stem</span><span class="ct-cop-delta__add">' + escHtml(op.patch.question) + "</span></div>");
        if (op.patch.explanation === "") rows.push('<div class="ct-cop-delta__row"><span class="ct-cop-delta__key">Note</span><span class="ct-cop-delta__del">Explanation removed</span></div>');
        else if (op.patch.explanation) rows.push('<div class="ct-cop-delta__row"><span class="ct-cop-delta__key">Note</span><span class="ct-cop-delta__add">' + escHtml(op.patch.explanation) + "</span></div>");
        if (rows.length) deltaHtml = '<div class="ct-cop-delta">' + rows.join("") + "</div>";
      }
      parts.push(
        '<label class="ct-cop-change" data-on="' + (on ? "true" : "false") + '">' +
        '<input type="checkbox" class="ct-cop-check" data-cop-chk="' + turn.id + ":" + idx + '"' + (on ? " checked" : "") + '>' +
        '<span class="ct-cop-change__body"><span class="ct-cop-change__meta">' +
        '<span class="ct-cop-qtag">Q' + escHtml(op.index) + "</span>" +
        '<span class="ct-cop-kind">' + escHtml(kindLbl) + "</span>" + bloomHtml + "</span>" +
        (op.reason ? '<span class="ct-cop-change__reason">' + escHtml(op.reason) + "</span>" : "") +
        deltaHtml + "</span></label>"
      );
    });
    parts.push("</div>" + (isAddCard ? "" : actionBar) + "</div>");
    return parts.join("");
  }

  function renderActionsHtml(turn) {
    var actions = turn.actions || [];
    if (!actions.length) return "";
    var out = ['<div class="ct-cop-actions">'];
    actions.forEach(function (a, idx) {
      if (a.action_type === "navigate") {
        var href = safeRelativeHref((a.params && a.params.href) || a.href);
        if (!href) return;
        out.push(
          '<div class="ct-cop-action"><div class="ct-cop-action__done"><span class="ct-cop-action__title">' +
          escHtml(a.title || "Open page") +
          '</span><a class="ct-cop-btn" href="' + escHtml(href) + '" data-cop-nav="' + escHtml(href) + '">Open ' + icoSvg("arrowRight", "ct-cop-ico--sm") + "</a></div></div>"
        );
        return;
      }
      if (turn.historical) {
        var stLbl = a.state === "applied" || a.state === "done" ? "Applied" : a.state === "undone" ? "Undone" : a.state === "cancelled" ? "Cancelled" : "Historical action";
        out.push(
          '<div class="ct-cop-action ct-cop-action--readonly"><div class="ct-cop-action__done"><span class="ct-cop-action__title">' +
          escHtml(a.resultMsg || a.title) +
          '</span><span class="ct-cop-readonly-pill">' + escHtml(stLbl) + "</span></div></div>"
        );
        return;
      }
      if (a.state === "done") {
        var doneHref = safeRelativeHref(a.href);
        out.push(
          '<div class="ct-cop-action"><div class="ct-cop-action__done"><div class="ct-cop-action__done-left"><span class="ct-cop-done__dot">' +
          icoSvg("check", "ct-cop-ico--sm") + "</span><span>" + escHtml(a.resultMsg || "Done.") + '</span></div><div style="display:flex;gap:6px">' +
          (doneHref ? '<a class="ct-cop-btn" href="' + escHtml(doneHref) + '" data-cop-nav="' + escHtml(doneHref) + '">Open</a>' : "") +
          (a.undo_payload ? '<button type="button" class="ct-cop-btn" data-cop-act="undo-action" data-turn="' + turn.id + '" data-aidx="' + idx + '">' + icoSvg("undo", "ct-cop-ico--sm") + "Undo</button>" : "") +
          "</div></div></div>"
        );
        return;
      }
      if (a.state === "undone" || a.state === "cancelled") {
        out.push('<div class="ct-cop-note"><span>' + escHtml(a.state === "undone" ? a.resultMsg || "Action undone." : "Cancelled: " + a.title) + "</span></div>");
        return;
      }
      out.push(
        '<div class="ct-cop-action" data-cautionary="' + (a.cautionary ? "true" : "false") + '">' +
        '<div class="ct-cop-action__head"><h4 class="ct-cop-action__title">' + escHtml(a.title) + "</h4>" +
        (a.cautionary ? '<span class="ct-cop-action__tag">Cannot undo</span>' : "") + "</div>" +
        (a.details && a.details.length ? '<ul class="ct-cop-action__details">' + a.details.map(function (d) { return "<li>" + escHtml(d) + "</li>"; }).join("") + "</ul>" : "") +
        (a.errorMsg ? '<div class="ct-cop-note ct-cop-note--err">' + escHtml(a.errorMsg) + "</div>" : "") +
        '<div class="ct-cop-action__foot">' +
        '<button type="button" class="ct-cop-btn ct-cop-btn--ghost" data-cop-act="cancel-action" data-turn="' + turn.id + '" data-aidx="' + idx + '">Cancel</button>' +
        '<button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="confirm-action" data-turn="' + turn.id + '" data-aidx="' + idx + '"' + (a.state === "running" ? " disabled" : "") + ">" +
        icoSvg("check", "ct-cop-ico--sm") + (a.state === "running" ? "Running..." : "Confirm") +
        "</button></div></div>"
      );
    });
    out.push("</div>");
    return out.join("");
  }

  /* ---- Pending Interactive Card Guard (Prevents Confirm + Follow-Up Collision) ---- */
  function hasPendingInteractiveCard(t) {
    if (!t || t.historical) return false;
    if (t.input_card && t.inputCardState !== "done" && t.inputCardState !== "cancelled" && t.inputCardState !== "undone" && t.inputCardState !== "readonly") {
      return true;
    }
    if (t.plan_card && Array.isArray(t.plan_card.steps) && t.plan_card.steps.length && (t.planState === "pending" || t.planState === "running")) {
      return true;
    }
    if (t.question_patch && Array.isArray(t.question_patch.ops) && t.question_patch.ops.length && (t.patchState === "pending" || t.patchState === "applying")) {
      return true;
    }
    var acts = t.actions || [];
    for (var i = 0; i < acts.length; i++) {
      var a = acts[i];
      if (a && a.action_type !== "navigate" && (a.state === "pending" || a.state === "running")) {
        return true;
      }
    }
    return false;
  }

  /* ---- Inline Quick-Form Card (input_card) ---- */
  function initInputCardValues(turn, card) {
    var vals = {};
    if (card && Array.isArray(card.fields)) {
      card.fields.forEach(function (f) {
        if (f && f.name) vals[f.name] = f.value != null ? String(f.value) : "";
      });
    }
    turn.inputValues = vals;
  }

  function renderInputCardHtml(t) {
    var card = t.input_card;
    if (!card || !Array.isArray(card.fields) || !card.fields.length) return "";
    if (t.historical || t.inputCardState === "readonly") {
      var stLbl = t.inputCardState === "applied" || t.inputCardState === "done" ? "Completed" : t.inputCardState === "undone" ? "Undone" : t.inputCardState === "cancelled" ? "Cancelled" : "Form";
      return (
        '<div class="ct-cop-formcard"><div class="ct-cop-formcard__done"><span>' +
        escHtml(t.inputCardMsg || card.title || "Action form") +
        '</span><span class="ct-cop-readonly-pill">' + escHtml(stLbl) + "</span></div></div>"
      );
    }
    if (t.inputCardState === "done") {
      var doneHref = safeRelativeHref(t.inputCardHref);
      return (
        '<div class="ct-cop-formcard"><div class="ct-cop-formcard__done">' +
        '<div class="ct-cop-done__left"><span class="ct-cop-done__dot">' + icoSvg("check", "ct-cop-ico--sm") + "</span><span>" + escHtml(t.inputCardMsg || "Done.") + "</span></div>" +
        '<div style="display:flex;gap:6px">' +
        (doneHref ? '<a class="ct-cop-btn" href="' + escHtml(doneHref) + '" data-cop-nav="' + escHtml(doneHref) + '">Open</a>' : "") +
        (t.inputCardUndo ? '<button type="button" class="ct-cop-btn" data-cop-act="undo-input-card" data-turn="' + t.id + '">' + icoSvg("undo", "ct-cop-ico--sm") + "Undo</button>" : "") +
        "</div></div></div>"
      );
    }
    if (t.inputCardState === "undone" || t.inputCardState === "cancelled") {
      return '<div class="ct-cop-note"><span>' + escHtml(t.inputCardState === "undone" ? (t.inputCardMsg || "Action undone.") : ("Cancelled: " + (card.title || "form"))) + "</span></div>";
    }

    var vals = t.inputValues || {};
    var fieldsHtml = card.fields.map(function (f, fi) {
      var fname = String(f.name || "");
      var fval = Object.prototype.hasOwnProperty.call(vals, fname) ? vals[fname] : (f.value != null ? String(f.value) : "");
      var isFull = card.fields.length === 1 || (fi === 0 && card.fields.length % 2 === 1);
      var fieldCls = "ct-cop-formcard__field" + (isFull ? " ct-cop-formcard__field--full" : "");
      var reqMark = f.required ? " *" : "";
      var controlHtml = "";
      if (f.type === "select" && Array.isArray(f.options) && f.options.length) {
        controlHtml =
          '<select class="ct-cop-formcard__input" data-cop-ic-field="' + escHtml(fname) + '" data-turn="' + t.id + '">' +
          '<option value="">Select ' + escHtml(f.label || fname) + "</option>" +
          f.options.map(function (opt) {
            var ov = typeof opt === "object" ? String(opt.value || opt.label || "") : String(opt);
            var ol = typeof opt === "object" ? String(opt.label || opt.value || "") : String(opt);
            return '<option value="' + escHtml(ov) + '"' + (ov === fval ? " selected" : "") + ">" + escHtml(ol) + "</option>";
          }).join("") +
          "</select>";
      } else {
        var inpType = f.type === "number" ? "number" : "text";
        var extra = (f.min != null ? ' min="' + escHtml(f.min) + '"' : "") + (f.max != null ? ' max="' + escHtml(f.max) + '"' : "");
        controlHtml =
          '<input type="' + inpType + '" class="ct-cop-formcard__input" data-cop-ic-field="' + escHtml(fname) + '" data-turn="' + t.id + '"' +
          extra + ' placeholder="' + escHtml(f.placeholder || "") + '" value="' + escHtml(fval) + '" />';
      }
      return (
        '<label class="' + fieldCls + '">' +
        '<span class="ct-cop-formcard__label">' + escHtml((f.label || fname) + reqMark) + "</span>" +
        controlHtml +
        "</label>"
      );
    }).join("");

    return (
      '<div class="ct-cop-formcard" role="group" aria-label="' + escHtml(card.title || "Action details") + '">' +
      '  <div class="ct-cop-formcard__head">' +
      '    <h4 class="ct-cop-formcard__title">' + escHtml(card.title || "Complete details") + "</h4>" +
      (card.subtitle ? '<p class="ct-cop-formcard__sub">' + escHtml(card.subtitle) + "</p>" : "") +
      "  </div>" +
      '  <div class="ct-cop-formcard__grid">' + fieldsHtml + "</div>" +
      (t.inputCardError ? '<div class="ct-cop-formcard__err">' + escHtml(t.inputCardError) + "</div>" : "") +
      '  <div class="ct-cop-formcard__foot">' +
      '    <button type="button" class="ct-cop-btn ct-cop-btn--ghost" data-cop-act="cancel-input-card" data-turn="' + t.id + '">Cancel</button>' +
      '    <button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="submit-input-card" data-turn="' + t.id + '"' + (t.inputCardState === "running" ? " disabled" : "") + ">" +
      icoSvg("check", "ct-cop-ico--sm") + escHtml(t.inputCardState === "running" ? "Running..." : (card.submit_label || "Confirm")) +
      "    </button>" +
      "  </div>" +
      "</div>"
    );
  }

  /* ---- Multi-Step Autonomous Plan Card (plan_card) ---- */
  function renderPlanCardHtml(t) {
    var plan = t.plan_card;
    if (!plan || !Array.isArray(plan.steps) || !plan.steps.length) return "";
    if (t.historical || t.planState === "readonly") {
      var stLbl = t.planState === "applied" || t.planState === "done" ? "Completed" : t.planState === "undone" ? "Undone" : t.planState === "cancelled" ? "Cancelled" : "Plan";
      return (
        '<div class="ct-cop-plancard"><div class="ct-cop-plancard__head">' +
        '  <div><h4 class="ct-cop-plancard__title">' + escHtml(plan.title || "Multi-step plan") + "</h4>" +
        '  <p class="ct-cop-plancard__sub">' + escHtml(t.planMsg || (plan.steps.length + " step(s)")) + "</p></div>" +
        '  <span class="ct-cop-readonly-pill">' + escHtml(stLbl) + "</span>" +
        "</div></div>"
      );
    }
    if (t.planState === "done") {
      var pHref = safeRelativeHref(t.planHref);
      return (
        '<div class="ct-cop-plancard"><div class="ct-cop-formcard__done">' +
        '  <div class="ct-cop-done__left"><span class="ct-cop-done__dot">' + icoSvg("check", "ct-cop-ico--sm") + "</span><span>" + escHtml(t.planMsg || "All plan steps completed.") + "</span></div>" +
        '  <div style="display:flex;gap:6px">' +
        (pHref ? '<a class="ct-cop-btn" href="' + escHtml(pHref) + '" data-cop-nav="' + escHtml(pHref) + '">Open</a>' : "") +
        (t.planUndo ? '<button type="button" class="ct-cop-btn" data-cop-act="undo-plan" data-turn="' + t.id + '">' + icoSvg("undo", "ct-cop-ico--sm") + "Undo All</button>" : "") +
        "  </div></div></div>"
      );
    }
    if (t.planState === "undone" || t.planState === "cancelled") {
      return '<div class="ct-cop-note"><span>' + escHtml(t.planState === "undone" ? (t.planMsg || "Plan undone.") : ("Cancelled: " + (plan.title || "plan"))) + "</span></div>";
    }
    var stepsHtml = plan.steps.map(function (st, si) {
      var stTitle = st.title || st.label || st.action_type || ("Step " + (si + 1));
      var stNote = st.summary || (Array.isArray(st.details) && st.details.length ? st.details[0] : "");
      return (
        '<li class="ct-cop-plancard__step" data-status="' + (t.planState === "running" ? "running" : "pending") + '">' +
        '  <span class="ct-cop-plancard__num">' + (si + 1) + "</span>" +
        '  <div class="ct-cop-plancard__step-meta">' +
        '    <span>' + escHtml(stTitle) + "</span>" +
        (stNote ? '<span class="ct-cop-plancard__step-note">' + escHtml(stNote) + "</span>" : "") +
        "  </div>" +
        "</li>"
      );
    }).join("");
    return (
      '<div class="ct-cop-plancard" role="group" aria-label="' + escHtml(plan.title || "Execution plan") + '">' +
      '  <div class="ct-cop-plancard__head">' +
      '    <div><h4 class="ct-cop-plancard__title">' + escHtml(plan.title || "Multi-step plan") + "</h4>" +
      (plan.subtitle ? '<p class="ct-cop-plancard__sub">' + escHtml(plan.subtitle) + "</p>" : '<p class="ct-cop-plancard__sub">' + plan.steps.length + " linked steps with full Undo</p>") +
      "    </div>" +
      '    <span class="ct-cop-card__badge">Plan</span>' +
      "  </div>" +
      '  <ol class="ct-cop-plancard__steps">' + stepsHtml + "</ol>" +
      (t.planError ? '<div class="ct-cop-formcard__err">' + escHtml(t.planError) + "</div>" : "") +
      '  <div class="ct-cop-plancard__foot">' +
      '    <button type="button" class="ct-cop-btn ct-cop-btn--ghost" data-cop-act="cancel-plan" data-turn="' + t.id + '">Cancel</button>' +
      '    <button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="run-plan" data-turn="' + t.id + '"' + (t.planState === "running" ? " disabled" : "") + ">" +
      icoSvg("check", "ct-cop-ico--sm") + escHtml(t.planState === "running" ? "Running steps..." : "Approve & Run") +
      "    </button>" +
      "  </div>" +
      "</div>"
    );
  }

  /* ---- Monochrome Generative UI Visual Blocks ---- */
  function renderVisualBlocksHtml(t) {
    var blocks = Array.isArray(t.visual_blocks) ? t.visual_blocks : [];
    if (!blocks.length) return "";
    var out = ['<div class="ct-cop-vis-wrap">'];
    blocks.slice(0, 3).forEach(function (b, bIdx) {
      if (!b || !b.type) return;
      if (b.type === "kpi_strip" && Array.isArray(b.items) && b.items.length) {
        out.push(
          '<div class="ct-cop-vis-kpi">' +
          (b.title ? '<div class="ct-cop-vis-head">' + escHtml(b.title) + "</div>" : "") +
          '<div class="ct-cop-vis-kpi__grid">' +
          b.items.slice(0, 4).map(function (it) {
            return (
              '<div class="ct-cop-vis-kpi__card">' +
              '<span class="ct-cop-vis-kpi__val">' + escHtml(it.value != null ? it.value : "-") + "</span>" +
              '<span class="ct-cop-vis-kpi__lbl">' + escHtml(it.label || "") + "</span>" +
              "</div>"
            );
          }).join("") +
          "</div></div>"
        );
      } else if (b.type === "bar_chart" && Array.isArray(b.rows) && b.rows.length) {
        var unit = String(b.unit || "");
        out.push(
          '<div class="ct-cop-vis-bar">' +
          (b.title ? '<div class="ct-cop-vis-head">' + escHtml(b.title) + "</div>" : "") +
          '<div class="ct-cop-vis-bar__list">' +
          b.rows.slice(0, 6).map(function (r) {
            var val = Number(r.value || 0);
            var max = Math.max(1, Number(r.max || 100));
            var pct = Math.max(0, Math.min(100, Math.round((val / max) * 100)));
            return (
              '<div class="ct-cop-vis-bar__row">' +
              '<div class="ct-cop-vis-bar__top"><span class="ct-cop-vis-bar__lbl">' + escHtml(r.label || "") + '</span><span class="ct-cop-vis-bar__val">' + escHtml(String(val) + unit) + "</span></div>" +
              '<div class="ct-cop-vis-bar__track"><div class="ct-cop-vis-bar__fill" style="width:' + pct + '%"></div></div>' +
              "</div>"
            );
          }).join("") +
          "</div></div>"
        );
      } else if (b.type === "readiness_ring") {
        var score = Math.max(0, Math.min(100, Math.round(Number(b.score || 0))));
        var r = 27;
        var circ = 2 * Math.PI * r;
        var dashOffset = circ * (1 - score / 100);
        var checks = Array.isArray(b.checks) ? b.checks.slice(0, 5) : [];
        out.push(
          '<div class="ct-cop-vis-ring">' +
          (b.title ? '<div class="ct-cop-vis-head">' + escHtml(b.title) + "</div>" : "") +
          '<div class="ct-cop-vis-ring__body">' +
          '<svg class="ct-cop-vis-ring__svg" viewBox="0 0 68 68" aria-label="Readiness score ' + score + ' out of 100">' +
          '<circle class="ct-cop-vis-ring__track" cx="34" cy="34" r="' + r + '"></circle>' +
          '<circle class="ct-cop-vis-ring__prog" cx="34" cy="34" r="' + r + '" stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + dashOffset.toFixed(2) + '"></circle>' +
          '<text class="ct-cop-vis-ring__num" x="34" y="39" text-anchor="middle">' + score + "</text>" +
          "</svg>" +
          '<ul class="ct-cop-vis-ring__checks">' +
          checks.map(function (c) {
            return '<li><span class="ct-cop-vis-ring__badge">' + (c.ok ? "OK" : "!") + "</span><span>" + escHtml(c.label || "") + "</span></li>";
          }).join("") +
          "</ul></div></div>"
        );
      } else if (b.type === "diagram_preview" && b.svg) {
        var safeSvg = sanitizeDiagramSvg(b.svg);
        if (safeSvg) {
          out.push(
            '<div class="ct-cop-diagram" role="figure" aria-label="' + escHtml(b.caption || b.title || "STEM diagram") + '">' +
            '  <div class="ct-cop-diagram__stage">' + safeSvg + "</div>" +
            '  <div class="ct-cop-diagram__foot">' +
            '    <span class="ct-cop-diagram__cap">' + escHtml(b.caption || b.title || "Monochrome STEM diagram") + "</span>" +
            '    <button type="button" class="ct-cop-btn" data-cop-act="dl-diagram" data-turn="' + t.id + '" data-bidx="' + bIdx + '">' + icoSvg("download", "ct-cop-ico--sm") + "Download PNG</button>" +
            "  </div>" +
            "</div>"
          );
        }
      } else if (b.type === "web_sources" && Array.isArray(b.items) && b.items.length) {
        var validSrc = [];
        for (var si = 0; si < b.items.length && validSrc.length < 5; si++) {
          var sItem = b.items[si];
          var safeU = sItem && safeExternalHttpUrl(sItem.url);
          if (!safeU) continue;
          validSrc.push({
            title: String(sItem.title || sItem.domain || safeU).trim(),
            url: safeU,
            domain: String(sItem.domain || "").trim() || safeU.replace(/^https?:\/\//i, "").split("/")[0],
            snippet: String(sItem.snippet || "").trim(),
          });
        }
        if (validSrc.length) {
          out.push(
            '<div class="ct-cop-vis-web" role="region" aria-label="' + escHtml(b.title || "Web Sources") + '">' +
            '  <div class="ct-cop-vis-web__head">' +
            '    <span class="ct-cop-vis-web__title">' + icoSvg("globe", "ct-cop-ico--sm") + "<span>" + escHtml(b.title || "Web Sources") + "</span></span>" +
            '    <span class="ct-cop-vis-web__meta">' + escHtml(validSrc.length + (validSrc.length === 1 ? " source" : " sources")) + "</span>" +
            "  </div>" +
            '  <div class="ct-cop-vis-web__list">' +
            validSrc.map(function (src) {
              return (
                '<a class="ct-cop-vis-web__item" href="' + escHtml(src.url) + '" target="_blank" rel="noopener noreferrer">' +
                '  <div class="ct-cop-vis-web__row">' +
                '    <span class="ct-cop-vis-web__domain">' + escHtml(src.domain) + "</span>" +
                '    <span class="ct-cop-vis-web__ext">' + icoSvg("external", "ct-cop-ico--sm") + "</span>" +
                "  </div>" +
                '  <div class="ct-cop-vis-web__name">' + escHtml(src.title) + "</div>" +
                (src.snippet ? '  <div class="ct-cop-vis-web__snip">' + escHtml(src.snippet) + "</div>" : "") +
                "</a>"
              );
            }).join("") +
            "  </div>" +
            "</div>"
          );
        }
      }
    });
    out.push("</div>");
    return out.length > 2 ? out.join("") : "";
  }

  /* ---- Printable Exam Paper, Marking Scheme & Reteach Sheet (HTML-escaped + KaTeX trust: false) ---- */
  function normalizeReteachTiers(rawTiers) {
    if (Array.isArray(rawTiers)) return rawTiers;
    if (rawTiers && typeof rawTiers === "object") {
      return [
        { label: "Needs Reteach (<50%)", students: Array.isArray(rawTiers.needs_reteach) ? rawTiers.needs_reteach : [] },
        { label: "Borderline (50-69%)", students: Array.isArray(rawTiers.borderline) ? rawTiers.borderline : [] },
        { label: "Extension (70%+)", students: Array.isArray(rawTiers.extension) ? rawTiers.extension : [] },
      ];
    }
    return [];
  }

  function normalizeReteachItems(card) {
    if (!card) return [];
    if (Array.isArray(card.top_missed_items) && card.top_missed_items.length) return card.top_missed_items;
    if (Array.isArray(card.remediation_items) && card.remediation_items.length) return card.remediation_items;
    if (Array.isArray(card.focus_items) && card.focus_items.length) return card.focus_items;
    return [];
  }

  function buildPrintableExamHtml(card, includeAnswers) {
    var c = card || {};
    if (c.kind === "executive_report") {
      var repTitle = String(c.title || "Executive School Report");
      var schoolHdr = String(c.school_name || "CogniTara Institution");
      var subLine = String(c.subtitle || [c.current_term, c.academic_session].filter(Boolean).join(" ") || "Official Administrative Report");
      var kpisHtml = (Array.isArray(c.kpis) ? c.kpis : []).map(function (k) {
        return (
          '<div class="kpi"><div class="kpi-v">' + escHtml(k && k.value != null ? k.value : "") +
          '</div><div class="kpi-l">' + escHtml(k && k.label ? k.label : "") + "</div></div>"
        );
      }).join("");
      var cols = Array.isArray(c.columns) ? c.columns : [];
      var theadHtml = cols.length
        ? "<thead><tr>" + cols.map(function (col) { return "<th>" + escHtml(col) + "</th>"; }).join("") + "</tr></thead>"
        : "";
      var rawRows = Array.isArray(c.rows) ? c.rows : [];
      var tbodyHtml = rawRows.length
        ? "<tbody>" + rawRows.map(function (r) {
            var cells = Array.isArray(r) ? r : (r && Array.isArray(r.cells) ? r.cells : []);
            return "<tr>" + cells.map(function (cell) { return "<td>" + escHtml(cell != null ? cell : "") + "</td>"; }).join("") + "</tr>";
          }).join("") + "</tbody>"
        : '<tbody><tr><td colspan="' + Math.max(cols.length, 1) + '" class="muted">No records available for this report.</td></tr></tbody>';
      var notesArr = Array.isArray(c.notes) ? c.notes.filter(Boolean) : [];
      var notesHtml = notesArr.length
        ? '<section class="sec"><h2 class="sec-h">Audit & Readiness Notes</h2><ul class="notes-list">' +
          notesArr.map(function (n) { return "<li>" + escHtml(n) + "</li>"; }).join("") +
          "</ul></section>"
        : "";
      var footerTxt = String(c.footer_note || (c.generated_at ? "Generated: " + c.generated_at : ""));
      return (
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
        "<title>" + escHtml(repTitle) + "</title>" +
        "<style>" +
        "@page { margin: 15mm; }" +
        "body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #111; background: #fff; margin: 0; padding: 24px; line-height: 1.45; }" +
        ".paper { max-width: 880px; margin: 0 auto; }" +
        ".noprint { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 16px; }" +
        ".noprint button { border: 1px solid #111; background: #111; color: #fff; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; }" +
        "@media print { .noprint { display: none !important; } body { padding: 0; } }" +
        ".hdr { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 16px; }" +
        ".eyebrow { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #444; margin-bottom: 4px; }" +
        ".hdr h1 { margin: 0 0 4px; font-size: 20px; }" +
        ".hdr .meta { font-size: 13px; color: #444; }" +
        ".kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 18px; }" +
        ".kpi { border: 1px solid #bbb; border-radius: 8px; padding: 10px 12px; page-break-inside: avoid; }" +
        ".kpi-v { font-size: 19px; font-weight: 700; color: #111; }" +
        ".kpi-l { font-size: 11.5px; color: #555; text-transform: uppercase; letter-spacing: 0.04em; margin-top: 2px; }" +
        "table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 12.8px; }" +
        "th, td { border: 1px solid #ccc; padding: 7px 9px; text-align: left; vertical-align: top; }" +
        "th { background: #f4f4f5; font-weight: 700; font-size: 11.8px; text-transform: uppercase; letter-spacing: 0.03em; }" +
        ".sec { margin-bottom: 16px; page-break-inside: avoid; }" +
        ".sec-h { font-size: 14px; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin: 0 0 8px; }" +
        ".notes-list { margin: 0; padding-left: 18px; font-size: 12.8px; }" +
        ".sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 32px; page-break-inside: avoid; font-size: 12.5px; }" +
        ".sig-line { border-top: 1px solid #111; padding-top: 6px; color: #333; }" +
        ".foot { margin-top: 16px; font-size: 11.5px; color: #666; }" +
        ".muted { color: #666; }" +
        "</style></head><body><div class=\"paper\">" +
        '<div class="noprint"><button type="button" onclick="window.print()">Print / Save PDF</button></div>' +
        '<header class="hdr"><div class="eyebrow">' + escHtml(schoolHdr) + (c.school_motto ? " · " + escHtml(c.school_motto) : "") + "</div>" +
        "<h1>" + escHtml(repTitle) + '</h1><div class="meta">' + escHtml(subLine) + "</div></header>" +
        (kpisHtml ? '<div class="kpis">' + kpisHtml + "</div>" : "") +
        "<table>" + theadHtml + tbodyHtml + "</table>" +
        notesHtml +
        '<div class="sigs"><div class="sig-line">Principal / Head of School</div><div class="sig-line">Official School Stamp</div><div class="sig-line">Date</div></div>' +
        (footerTxt ? '<div class="foot">' + escHtml(footerTxt) + "</div>" : "") +
        "</div></body></html>"
      );
    }
    if (c.kind === "reteach_sheet") {
      var rtTitle = String(c.title || ((c.exam_name || "Class") + " Reteach Sheet"));
      var rtMeta = [];
      if (c.exam_name) rtMeta.push("Exam: " + c.exam_name);
      if (c.class_name) rtMeta.push("Class: " + c.class_name);
      if (c.subtitle && !rtMeta.length) rtMeta.push(c.subtitle);
      var normTiers = normalizeReteachTiers(c.tiers);
      var tiersHtml = normTiers.map(function (tier) {
        var stus = Array.isArray(tier.students) ? tier.students : [];
        return (
          '<div class="tier"><h3>' + escHtml(tier.label || "Group") + " (" + stus.length + ")</h3>" +
          (stus.length
            ? '<ul class="stu-list">' + stus.map(function (s) {
                if (typeof s === "object" && s) {
                  var sName = s.student_name || s.name || s.label || "";
                  var sScore = s.score_pct != null ? " (" + s.score_pct + "%)" : "";
                  return "<li>" + escHtml(sName + sScore) + "</li>";
                }
                return "<li>" + escHtml(String(s || "")) + "</li>";
              }).join("") + "</ul>"
            : '<p class="muted">No students in this tier.</p>') +
          "</div>"
        );
      }).join("");
      var normItems = normalizeReteachItems(c);
      var focusHtml = normItems.map(function (it, idx) {
        var qNum = it.index != null ? it.index : (idx + 1);
        var rateTxt = it.miss_rate_pct != null
          ? " (Missed by " + escHtml(it.miss_rate_pct) + "%)"
          : (it.accuracy_pct != null ? " (" + escHtml(it.accuracy_pct) + "% accuracy)" : "");
        var ansLet = it.correct_option || it.answer_letter || "";
        var ansTxt = it.correct_text || it.answer_text || "";
        var trapTxt = it.dominant_wrong_option
          ? " | Common distractor: " + escHtml(it.dominant_wrong_option) + (it.dominant_wrong_text ? " (" + escHtml(it.dominant_wrong_text) + ")" : "")
          : "";
        return (
          '<div class="q">' +
          '<div class="q-stem"><strong>Q' + escHtml(qNum) + ".</strong> " + escHtml(it.question || "") + '<span class="muted">' + rateTxt + "</span></div>" +
          (ansLet || ansTxt || trapTxt
            ? '<div class="ans"><strong>Correct Answer: ' + escHtml(ansLet) + "</strong>" + (ansTxt ? " " + escHtml(ansTxt) : "") + (trapTxt ? '<span class="muted">' + trapTxt + "</span>" : "") + "</div>"
            : "") +
          "</div>"
        );
      }).join("");
      var planHtml = (Array.isArray(c.worked_plan) ? c.worked_plan : []).map(function (step) {
        return "<li>" + escHtml(step) + "</li>";
      }).join("");
      return (
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
        "<title>" + escHtml(rtTitle) + "</title>" +
        '<link rel="stylesheet" href="/static/vendor/katex/katex.min.css">' +
        "<style>" +
        "@page { margin: 16mm; }" +
        "body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #111; background: #fff; margin: 0; padding: 24px; line-height: 1.5; }" +
        ".paper { max-width: 820px; margin: 0 auto; }" +
        ".noprint { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 16px; }" +
        ".noprint button { border: 1px solid #111; background: #111; color: #fff; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; }" +
        "@media print { .noprint { display: none !important; } body { padding: 0; } }" +
        ".hdr { border-bottom: 2px solid #111; padding-bottom: 10px; margin-bottom: 16px; }" +
        ".hdr h1 { margin: 0 0 4px; font-size: 20px; }" +
        ".hdr .meta { font-size: 13px; color: #444; }" +
        ".sec { margin-bottom: 18px; }" +
        ".sec-h { font-size: 15px; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin: 0 0 10px; }" +
        ".tiers { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; margin-bottom: 16px; }" +
        ".tier { border: 1px solid #bbb; border-radius: 8px; padding: 10px 12px; page-break-inside: avoid; }" +
        ".tier h3 { margin: 0 0 6px; font-size: 13.5px; }" +
        ".stu-list { margin: 0; padding-left: 16px; font-size: 12.8px; }" +
        ".q { margin-bottom: 12px; page-break-inside: avoid; }" +
        ".q-stem { margin-bottom: 4px; font-size: 13.8px; }" +
        ".ans { margin-top: 4px; padding: 5px 9px; background: #f4f4f5; border-left: 3px solid #111; font-size: 12.8px; }" +
        ".muted { color: #555; font-size: 12.5px; }" +
        ".plan-list { margin: 0; padding-left: 18px; font-size: 13.5px; }" +
        "</style></head><body><div class=\"paper\">" +
        '<div class="noprint"><button type="button" onclick="window.print()">Print / Save PDF</button></div>' +
        '<header class="hdr"><h1>' + escHtml(rtTitle) + '</h1><div class="meta">' + escHtml(rtMeta.join(" · ")) + "</div></header>" +
        (tiersHtml ? '<section class="sec"><h2 class="sec-h">Tiered Student Groups</h2><div class="tiers">' + tiersHtml + "</div></section>" : "") +
        (focusHtml ? '<section class="sec"><h2 class="sec-h">Priority Misconceptions to Reteach</h2>' + focusHtml + "</section>" : "") +
        (planHtml ? '<section class="sec"><h2 class="sec-h">Worked Reteach Lesson Steps</h2><ol class="plan-list">' + planHtml + "</ol></section>" : "") +
        "</div>" +
        '<script src="/static/vendor/katex/katex.min.js"></script>' +
        '<script src="/static/vendor/katex/contrib/auto-render.min.js"></script>' +
        "<script>(function(){try{if(window.renderMathInElement){window.renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false,trust: false});}}catch(e){}})();</script>" +
        "</body></html>"
      );
    }

    var title = String(c.exam_name || "Examination Paper");
    var modeTitle = includeAnswers ? (title + " - Marking Scheme") : title;
    var metaBits = [];
    if (c.class_name) metaBits.push("Class: " + c.class_name);
    if (c.subject) metaBits.push("Subject: " + c.subject);
    if (c.duration) metaBits.push("Duration: " + c.duration + " min");
    if (c.total_questions != null) metaBits.push(String(c.total_questions) + " Questions");

    var sectionsHtml = (Array.isArray(c.sections) ? c.sections : []).map(function (sec) {
      var qsHtml = (Array.isArray(sec.questions) ? sec.questions : []).map(function (q, qi) {
        var num = q.index != null ? q.index : (qi + 1);
        var opts = [
          ["A", q.option1],
          ["B", q.option2],
          ["C", q.option3],
          ["D", q.option4],
        ].filter(function (pair) { return String(pair[1] || "").trim() !== ""; });
        var ansBlock = "";
        if (includeAnswers) {
          ansBlock =
            '<div class="ans"><strong>Answer: ' + escHtml(q.answer_letter || "A") + "</strong>" +
            (q.explanation ? ' <span class="exp">(' + escHtml(q.explanation) + ")</span>" : "") +
            "</div>";
        }
        return (
          '<div class="q">' +
          '<div class="q-stem"><strong>' + escHtml(num) + ".</strong> " + escHtml(q.question || "") + "</div>" +
          '<ol class="opts">' +
          opts.map(function (pair) {
            return '<li><span class="opt-l">' + escHtml(pair[0]) + ".</span> " + escHtml(pair[1] || "") + "</li>";
          }).join("") +
          "</ol>" +
          ansBlock +
          "</div>"
        );
      }).join("");
      return (
        '<section class="sec">' +
        '<h2 class="sec-h">' + escHtml(sec.section_name || "Section A") + "</h2>" +
        qsHtml +
        "</section>"
      );
    }).join("");

    var studentMeta = includeAnswers
      ? '<div class="key-banner">OFFICIAL MARKING SCHEME - FOR STAFF USE ONLY</div>'
      : '<div class="stu-box"><span>Student Name: ______________________________</span><span>Date: _______________</span></div>';

    return (
      "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
      "<title>" + escHtml(modeTitle) + "</title>" +
      '<link rel="stylesheet" href="/static/vendor/katex/katex.min.css">' +
      "<style>" +
      "@page { margin: 18mm; }" +
      "body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #111; background: #fff; margin: 0; padding: 24px; line-height: 1.5; }" +
      ".paper { max-width: 820px; margin: 0 auto; }" +
      ".noprint { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 16px; }" +
      ".noprint button { border: 1px solid #111; background: #111; color: #fff; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; }" +
      "@media print { .noprint { display: none !important; } body { padding: 0; } }" +
      ".hdr { border-bottom: 2px solid #111; padding-bottom: 10px; margin-bottom: 14px; }" +
      ".hdr h1 { margin: 0 0 4px; font-size: 20px; }" +
      ".hdr .meta { font-size: 13px; color: #444; }" +
      ".stu-box { display: flex; justify-content: space-between; gap: 16px; border: 1px solid #bbb; border-radius: 8px; padding: 10px 12px; margin-bottom: 16px; font-size: 13px; }" +
      ".key-banner { border: 1px solid #111; background: #f4f4f5; padding: 8px 12px; border-radius: 8px; font-size: 12px; font-weight: 700; letter-spacing: 0.04em; margin-bottom: 16px; }" +
      ".sec { margin-bottom: 18px; }" +
      ".sec-h { font-size: 15px; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin: 0 0 10px; }" +
      ".q { margin-bottom: 14px; page-break-inside: avoid; }" +
      ".q-stem { margin-bottom: 6px; font-size: 14px; }" +
      ".opts { list-style: none; padding: 0 0 0 18px; margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 16px; font-size: 13.5px; }" +
      ".opt-l { font-weight: 600; }" +
      ".ans { margin-top: 6px; padding: 6px 10px; background: #f4f4f5; border-left: 3px solid #111; font-size: 13px; }" +
      ".exp { color: #444; }" +
      "</style></head><body><div class=\"paper\">" +
      '<div class="noprint"><button type="button" onclick="window.print()">Print / Save PDF</button></div>' +
      '<header class="hdr"><h1>' + escHtml(modeTitle) + '</h1><div class="meta">' + escHtml(metaBits.join(" · ")) + "</div></header>" +
      studentMeta +
      sectionsHtml +
      "</div>" +
      '<script src="/static/vendor/katex/katex.min.js"></script>' +
      '<script src="/static/vendor/katex/contrib/auto-render.min.js"></script>' +
      "<script>(function(){try{if(window.renderMathInElement){window.renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false,trust: false});}}catch(e){}})();</script>" +
      "</body></html>"
    );
  }

  function openPrintableExamWindow(card, includeAnswers) {
    if (!card) return;
    var html = buildPrintableExamHtml(card, Boolean(includeAnswers));
    var win = window.open("", "_blank");
    if (!win) {
      showToast("Pop-up blocked. Allow pop-ups to print this sheet.", "bad");
      return;
    }
    try { win.opener = null; } catch (e) {}
    try {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } catch (e) {}
  }

  function renderPrintableCardHtml(t) {
    var card = t.printable_card;
    if (!card) return "";
    if (card.kind === "executive_report") {
      var exRepTitle = card.title || "Executive School Report";
      var exRepBits = [];
      if (card.school_name) exRepBits.push(card.school_name);
      if (card.subtitle) exRepBits.push(card.subtitle);
      if (Array.isArray(card.rows) && card.rows.length) exRepBits.push(card.rows.length + " rows");
      return (
        '<div class="ct-cop-printcard" role="group" aria-label="Printable executive report">' +
        '  <div class="ct-cop-printcard__meta">' +
        '    <h4 class="ct-cop-printcard__title">' + escHtml(exRepTitle) + "</h4>" +
        '    <span class="ct-cop-printcard__sub">' + escHtml(exRepBits.join(" · ")) + "</span>" +
        "  </div>" +
        '  <div class="ct-cop-printcard__acts">' +
        '    <button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="print-paper" data-turn="' + t.id + '">' + icoSvg("print", "ct-cop-ico--sm") + "Print / Save PDF (Executive Report)</button>" +
        "  </div>" +
        "</div>"
      );
    }
    if (card.kind === "reteach_sheet") {
      var rtTitle = card.title || ((card.exam_name || "Class") + " Reteach Sheet");
      var rtBits = [];
      if (card.class_name) rtBits.push(card.class_name);
      if (card.exam_name) rtBits.push(card.exam_name);
      var rtItems = normalizeReteachItems(card);
      if (rtItems.length) rtBits.push(rtItems.length + " priority items");
      return (
        '<div class="ct-cop-printcard" role="group" aria-label="Printable reteach sheet">' +
        '  <div class="ct-cop-printcard__meta">' +
        '    <h4 class="ct-cop-printcard__title">' + escHtml(rtTitle) + "</h4>" +
        '    <span class="ct-cop-printcard__sub">' + escHtml(rtBits.join(" · ")) + "</span>" +
        "  </div>" +
        '  <div class="ct-cop-printcard__acts">' +
        '    <button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="print-paper" data-turn="' + t.id + '">' + icoSvg("print", "ct-cop-ico--sm") + "Print / Save PDF (Reteach Sheet)</button>" +
        "  </div>" +
        "</div>"
      );
    }
    if (!card.exam_name) return "";
    var subBits = [];
    if (card.class_name) subBits.push(card.class_name);
    if (card.subject) subBits.push(card.subject);
    subBits.push(String(card.total_questions || 0) + " questions");
    if (card.duration) subBits.push(String(card.duration) + " min");
    return (
      '<div class="ct-cop-printcard" role="group" aria-label="Printable exam paper">' +
      '  <div class="ct-cop-printcard__meta">' +
      '    <h4 class="ct-cop-printcard__title">' + escHtml(card.exam_name) + "</h4>" +
      '    <span class="ct-cop-printcard__sub">' + escHtml(subBits.join(" · ")) + "</span>" +
      "  </div>" +
      '  <div class="ct-cop-printcard__acts">' +
      '    <button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="print-paper" data-turn="' + t.id + '">' + icoSvg("print", "ct-cop-ico--sm") + "Print / Save PDF (Question Paper)</button>" +
      '    <button type="button" class="ct-cop-btn" data-cop-act="print-key" data-turn="' + t.id + '">' + icoSvg("print", "ct-cop-ico--sm") + "Print Marking Scheme</button>" +
      "  </div>" +
      "</div>"
    );
  }

  function renderMemoryEventsHtml(t) {
    var evs = Array.isArray(t.memory_events) ? t.memory_events : [];
    if (!evs.length) return "";
    return evs.map(function (ev, idx) {
      if (!ev || !ev.content) return "";
      if (ev.undone) {
        return '<div class="ct-cop-mem-pill"><span class="ct-cop-mem-pill__txt">Memory undone.</span></div>';
      }
      var prefix = ev.type === "deleted" ? "Removed from memory: " : "Saved to memory: ";
      return (
        '<div class="ct-cop-mem-pill">' +
        icoSvg("memory", "ct-cop-ico--sm") +
        '<span class="ct-cop-mem-pill__txt">' + escHtml(prefix + ev.content) + "</span>" +
        (ev.type === "saved" && ev.memory_id
          ? '<button type="button" class="ct-cop-mem-pill__btn" data-cop-act="undo-mem" data-turn="' + t.id + '" data-aidx="' + idx + '" data-mid="' + escHtml(ev.memory_id) + '">Undo</button>'
          : "") +
        '<button type="button" class="ct-cop-mem-pill__btn" data-cop-act="open-mem">Manage</button>' +
        "</div>"
      );
    }).join("");
  }

  /* ---- 2-Mode Follow-Ups (Rendered ABOVE Toolbar, Max 2, Hidden While Card Pending) ---- */
  function renderFollowupsAboveToolbarHtml(t, isLast) {
    if (!isLast || hasPendingInteractiveCard(t)) return "";
    var postList = Array.isArray(t.post_followups) && t.post_followups.length ? t.post_followups : null;
    var norm = postList ? normalizeTurnFollowups(postList, "cards") : normalizeTurnFollowups(t.followups, t.followup_mode);
    var items = norm.items;
    var mode = norm.mode;
    var html = [];
    var showClosingQ = Boolean(t.closing_question && !postList && !isClosingQDuplicate(t.reply_markdown, t.closing_question));
    if (mode === "yes_no" && items.length) {
      if (showClosingQ) {
        html.push('<p class="ct-cop-closing-q">' + formatInlineMd(escHtml(t.closing_question)) + "</p>");
      }
      var f0 = items[0];
      html.push(
        '<div class="ct-cop-fup-yesno">' +
        '<button type="button" class="ct-cop-fup-pill" data-cop-prompt="' + escHtml(f0.prompt) + '">' +
        '<span class="ct-cop-fup-pill__arr">' + icoSvg("returnArrow", "ct-cop-ico--sm") + "</span>" +
        "<span>" + escHtml(f0.label || "Yes") + "</span>" +
        "</button></div>"
      );
      return html.join("");
    }
    if (showClosingQ) {
      html.push('<p class="ct-cop-closing-q">' + formatInlineMd(escHtml(t.closing_question)) + "</p>");
    }
    if (mode === "cards" && items.length) {
      var gridCls = items.length === 1 ? "ct-cop-fup-cards ct-cop-fup-cards--single" : "ct-cop-fup-cards";
      html.push(
        '<div class="ct-cop-fup-block">' +
        '<div class="ct-cop-fup-head">To explore this further:</div>' +
        '<div class="' + gridCls + '">' +
        items.map(function (f) {
          return (
            '<button type="button" class="ct-cop-fup-card" data-cop-prompt="' + escHtml(f.prompt) + '">' +
            '<span class="ct-cop-fup-card__txt">' + escHtml(f.label) + "</span>" +
            '<span class="ct-cop-fup-card__arr">' + icoSvg("returnArrow", "ct-cop-ico--sm") + "</span>" +
            "</button>"
          );
        }).join("") +
        "</div></div>"
      );
    }
    return html.join("");
  }

  /* ---- Reply Action Toolbar (Obvious Active Thumbs Pill) ---- */
  function renderToolbarHtml(t) {
    if (t.status !== "ready" || !t.reply_markdown) return "";
    var hasTable = Boolean(extractMarkdownTablesCsv(t.reply_markdown));
    var exportOpen = state.exportTurnId === t.id;
    var copied = state.copiedTurnId === t.id;
    var speaking = state.speakingTurnId === t.id;
    var isUp = t.feedback === "up";
    var isDown = t.feedback === "down";
    return (
      '<div class="ct-cop-toolbar" role="toolbar" aria-label="Reply actions">' +
      '  <button type="button" class="ct-cop-tbtn ct-cop-tbtn--fb" data-cop-act="fb-up" data-turn="' + t.id + '" data-active="' + (isUp ? "true" : "false") + '" aria-pressed="' + (isUp ? "true" : "false") + '" title="' + (isUp ? "Marked helpful" : "Good response") + '" aria-label="Good response">' +
      icoSvg(isUp ? "thumbUpFill" : "thumbUp", "ct-cop-ico--sm") + '<span class="ct-cop-tbtn__lbl">Helpful</span></button>' +
      '  <button type="button" class="ct-cop-tbtn ct-cop-tbtn--fb" data-cop-act="fb-down" data-turn="' + t.id + '" data-active="' + (isDown ? "true" : "false") + '" aria-pressed="' + (isDown ? "true" : "false") + '" title="' + (isDown ? "Marked disliked" : "Bad response") + '" aria-label="Bad response">' +
      icoSvg(isDown ? "thumbDownFill" : "thumbDown", "ct-cop-ico--sm") + '<span class="ct-cop-tbtn__lbl">Disliked</span></button>' +
      '  <button type="button" class="ct-cop-tbtn" data-cop-act="regen" data-turn="' + t.id + '"' + (state.busy ? " disabled" : "") + ' title="Regenerate response" aria-label="Regenerate response">' + icoSvg("regen", "ct-cop-ico--sm") + "</button>" +
      '  <button type="button" class="ct-cop-tbtn" data-cop-act="copy" data-turn="' + t.id + '" data-active="' + (copied ? "true" : "false") + '" title="' + (copied ? "Copied" : "Copy response") + '" aria-label="Copy response">' + icoSvg(copied ? "check" : "copy", "ct-cop-ico--sm") + "</button>" +
      '  <button type="button" class="ct-cop-tbtn" data-cop-act="export-menu" data-turn="' + t.id + '" data-active="' + (exportOpen ? "true" : "false") + '" title="Export reply" aria-label="Export reply">' + icoSvg("download", "ct-cop-ico--sm") + "</button>" +
      (hasSpeechSupport()
        ? '  <button type="button" class="ct-cop-tbtn ct-cop-tbtn--speak" data-cop-act="speak" data-turn="' + t.id + '" data-speaking="' + (speaking ? "true" : "false") + '" title="' + (speaking ? "Stop reading" : "Read aloud") + '" aria-label="Read aloud">' + icoSvg("volume", "ct-cop-ico--sm") + "</button>"
        : "") +
      (exportOpen
        ? '<div class="ct-cop-export-pop" role="menu">' +
          '  <button type="button" class="ct-cop-pop__item" data-cop-act="copy-plain" data-turn="' + t.id + '">' + icoSvg("copy", "ct-cop-ico--sm") + "<span>Copy plain text</span></button>" +
          '  <button type="button" class="ct-cop-pop__item" data-cop-act="export-md" data-turn="' + t.id + '">' + icoSvg("file", "ct-cop-ico--sm") + "<span>Download Markdown (.md)</span></button>" +
          (hasTable ? '  <button type="button" class="ct-cop-pop__item" data-cop-act="export-csv" data-turn="' + t.id + '">' + icoSvg("chart", "ct-cop-ico--sm") + "<span>Download Table (.csv)</span></button>" : "") +
          "</div>"
        : "") +
      "</div>"
    );
  }

  function renderDislikeFeedbackBoxHtml(t) {
    if (t.status !== "ready" || t.feedback !== "down") return "";
    var selectedReasons = Array.isArray(t.feedbackReasons) ? t.feedbackReasons : [];
    var comment = String(t.feedbackComment || "");
    if (!t.fbFormOpen) {
      return (
        '<div class="ct-cop-fbstatus">' +
        '<span>Feedback sent to CogniTara.</span>' +
        '<button type="button" class="ct-cop-fbstatus__edit" data-cop-act="fb-edit" data-turn="' + t.id + '">Edit reason</button>' +
        "</div>"
      );
    }
    var chipsHtml = DISLIKE_REASONS.map(function (r) {
      var on = selectedReasons.indexOf(r.id) !== -1;
      return (
        '<button type="button" class="ct-cop-fbchip" data-cop-act="fb-reason" data-turn="' + t.id + '" data-reason="' + escHtml(r.id) + '" data-selected="' + (on ? "true" : "false") + '" aria-pressed="' + (on ? "true" : "false") + '">' +
        escHtml(r.label) +
        "</button>"
      );
    }).join("");
    return (
      '<div class="ct-cop-fbcard" role="region" aria-label="Optional dislike feedback">' +
      '  <div class="ct-cop-fbcard__head">' +
      '    <span class="ct-cop-fbcard__title">What went wrong? (optional)</span>' +
      '    <button type="button" class="ct-cop-fbcard__close" data-cop-act="fb-skip" data-turn="' + t.id + '" aria-label="Close feedback prompt">' + icoSvg("close", "ct-cop-ico--sm") + "</button>" +
      "  </div>" +
      '  <div class="ct-cop-fbchips">' + chipsHtml + "</div>" +
      '  <textarea class="ct-cop-fbcard__input" data-cop-fb-comment="1" data-turn="' + t.id + '" maxlength="600" placeholder="Add details so CogniTara can improve this (optional)...">' + escHtml(comment) + "</textarea>" +
      '  <div class="ct-cop-fbcard__foot">' +
      '    <span class="ct-cop-fbcard__hint">Sent to CogniTara team</span>' +
      '    <div class="ct-cop-fbcard__acts">' +
      '      <button type="button" class="ct-cop-fbcard__btn" data-cop-act="fb-skip" data-turn="' + t.id + '">Skip</button>' +
      '      <button type="button" class="ct-cop-fbcard__btn ct-cop-fbcard__btn--primary" data-cop-act="fb-submit" data-turn="' + t.id + '"' + (t.fbSending ? " disabled" : "") + ">" + (t.fbSending ? "Sending..." : "Send feedback") + "</button>" +
      "    </div>" +
      "  </div>" +
      "</div>"
    );
  }

  /* ---- Progressive Soft-Edge Streaming Reveal ---- */
  function startStreamReveal(turn) {
    if (!turn || !turn.reply_markdown || turn.historical || prefersReducedMotion()) {
      if (turn) { turn.streaming = false; turn.visibleMd = turn.reply_markdown || ""; }
      return;
    }
    var full = turn.reply_markdown;
    if (full.length < 90) {
      turn.streaming = false;
      turn.visibleMd = full;
      return;
    }
    if (_streamTimers[turn.id]) clearInterval(_streamTimers[turn.id]);
    var tokens = full.split(/(\s+)/);
    var pos = 0;
    var step = Math.max(8, Math.ceil(tokens.length / 26));
    turn.streaming = true;
    turn.visibleMd = "";
    _streamTimers[turn.id] = setInterval(function () {
      pos = Math.min(tokens.length, pos + step);
      turn.visibleMd = tokens.slice(0, pos).join("");
      if (pos >= tokens.length) {
        clearInterval(_streamTimers[turn.id]);
        delete _streamTimers[turn.id];
        turn.streaming = false;
        turn.visibleMd = full;
      }
      renderPane(true);
    }, 22);
  }

  function finishStreamImmediately(turn) {
    if (!turn || !turn.streaming) return;
    if (_streamTimers[turn.id]) {
      clearInterval(_streamTimers[turn.id]);
      delete _streamTimers[turn.id];
    }
    turn.streaming = false;
    turn.visibleMd = turn.reply_markdown || "";
    renderPane(false);
  }

  var ENTER_WINDOW_MS = 900;
  var REVEAL_WINDOW_MS = 1700;
  var _firstSeen = {};
  var _revealSeen = {};

  function motionAttr(store, id, windowMs, now, attrName) {
    if (store[id] == null) store[id] = now;
    var elapsed = now - store[id];
    if (elapsed > windowMs) return "";
    return " " + attrName + '="true" style="--ct-el:-' + elapsed + 'ms"';
  }

  function renderThinkingHtml(t) {
    var steps = (t.steps || []).slice(-4);
    return (
      '<div class="ct-cop-think" role="status" aria-live="polite"><ol class="ct-cop-think__steps">' +
      steps.map(function (lbl) {
        return '<li class="ct-cop-think__step" data-done="true"><span class="ct-cop-think__tick">' + icoSvg("check") + "</span><span>" + escHtml(lbl) + "</span></li>";
      }).join("") +
      '<li class="ct-cop-think__step" data-done="false"><span class="ct-cop-think__spin"></span><span class="ct-cop-status">' +
      escHtml(t.statusLabel || "Thinking...") +
      '</span></li></ol><div class="ct-cop-skel" aria-hidden="true"><span></span><span></span><span></span></div></div>'
    );
  }

  function renderTurnHtml(t, isLast, now) {
    var parts = [];
    parts.push('<div class="ct-cop-turn" data-turn-id="' + t.id + '"' + (t.historical ? "" : motionAttr(_firstSeen, t.id, ENTER_WINDOW_MS, now, "data-enter")) + ">");
    if (t.attachmentsMeta && t.attachmentsMeta.length) {
      parts.push(
        '<div class="ct-cop-turn-atts">' +
        t.attachmentsMeta.map(function (a) {
          return '<span class="ct-cop-turn-att">' + icoSvg(a.kind === "image" ? "photo" : "file", "ct-cop-ico--sm") + escHtml(a.filename || "Attachment") + "</span>";
        }).join("") +
        "</div>"
      );
    }
    parts.push('<div class="ct-cop-user">' + escHtml(t.prompt) + "</div>");
    var revealAttr = (t.status === "thinking" || t.historical || t.streaming) ? "" : motionAttr(_revealSeen, t.id, REVEAL_WINDOW_MS, now, "data-reveal");
    parts.push('<div class="ct-cop-ai"' + revealAttr + ">");
    if (t.status === "thinking") {
      parts.push(renderThinkingHtml(t));
    } else if (t.status === "stopped") {
      parts.push('<div class="ct-cop-note"><span>Stopped.</span></div>');
    } else if (t.status === "error") {
      parts.push(
        '<div class="ct-cop-note ct-cop-note--err"><span>' + escHtml(t.error || "Something went wrong.") +
        '</span><button type="button" class="ct-cop-btn" data-cop-prompt="' + escHtml(t.prompt) + '">Retry</button></div>'
      );
    } else {
      var mdToShow = t.streaming ? (t.visibleMd || "") : (t.reply_markdown || "");
      if (mdToShow) {
        parts.push(
          '<div class="ct-cop-md" data-streaming="' + (t.streaming ? "true" : "false") + '" data-cop-act="finish-stream" data-turn="' + t.id + '">' +
          renderMarkdownSafe(mdToShow) +
          "</div>"
        );
      }
      if (!t.streaming) {
        parts.push(renderVisualBlocksHtml(t));
        parts.push(renderPrintableCardHtml(t));
        parts.push(renderInputCardHtml(t));
        parts.push(renderPlanCardHtml(t));
        parts.push(renderQuestionPatchHtml(t));
        parts.push(renderActionsHtml(t));
        parts.push(renderMemoryEventsHtml(t));
        parts.push(renderFollowupsAboveToolbarHtml(t, isLast));
        parts.push(renderToolbarHtml(t));
        parts.push(renderDislikeFeedbackBoxHtml(t));
      }
    }
    parts.push("</div></div>");
    return parts.join("");
  }

  function renderPane(scrollToBottom) {
    ensureDom();
    if (!rootEl || !scrollEl) return;

    var meta = getShellMeta();
    var ctx = getActiveContextPayload();
    var chipEl = rootEl.querySelector("#ctCopCtxChip");
    if (chipEl) chipEl.textContent = getContextChipLabel();

    var headEmb = rootEl.querySelector("#ctCopHeadEmblem");
    setEmblemState(headEmb, state.busy ? "thinking" : state.emblemState);
    var plusBtn = rootEl.querySelector(".ct-cop-plusbtn");
    if (plusBtn) plusBtn.setAttribute("aria-expanded", state.popOpen ? "true" : "false");

    var wideBtn = rootEl.querySelector("#ctCopWideBtn");
    if (wideBtn) {
      wideBtn.innerHTML = icoSvg(state.wide ? "compact" : "expand", "ct-cop-ico--sm");
      wideBtn.title = state.wide ? "Compact panel" : "Expand panel";
    }

    var activeStarters = (state.welcome && Array.isArray(state.welcome.starters) && state.welcome.starters.length)
      ? state.welcome.starters.map(function (s) {
          return { ico: s.icon || s.ico || "spark", label: s.label, prompt: s.prompt || s.label };
        })
      : getContextStarters(meta.role, ctx.page_type, Boolean(getActiveBinding()));

    var popHost = rootEl.querySelector("#ctCopPopHost");
    if (popHost) {
      if (state.popOpen) {
        var workflowsPop = getSmartWorkflowsForRole(meta.role);
        var savedList = Array.isArray(state.savedPrompts) ? state.savedPrompts : [];
        var savedPromptsHtml =
          '<div class="ct-cop-pop__div"></div>' +
          '<div class="ct-cop-pop__group">Saved prompts</div>' +
          '<div class="ct-cop-sp-list">' +
          (savedList.length
            ? savedList.map(function (sp) {
                return (
                  '<div class="ct-cop-sp-row">' +
                  '  <button type="button" class="ct-cop-sp-item" data-cop-act="use-saved-prompt" data-sp-prompt="' + escHtml(sp.prompt || "") + '" title="' + escHtml(sp.prompt || "") + '">' + escHtml(sp.title || sp.prompt || "Saved prompt") + "</button>" +
                  '  <button type="button" class="ct-cop-sp-del" data-cop-act="del-saved-prompt" data-spid="' + escHtml(sp.id) + '" aria-label="Delete saved prompt">&times;</button>' +
                  "</div>"
                );
              }).join("")
            : '<div class="ct-cop-sp-empty">Save prompts you reuse often.</div>') +
          "</div>" +
          '<button type="button" class="ct-cop-pop__item" data-cop-act="save-prompt">' + icoSvg("plus", "ct-cop-ico--sm") + "<span>Save current prompt...</span></button>";
        popHost.innerHTML =
          '<div class="ct-cop-pop" role="menu">' +
          '<div class="ct-cop-pop__group">Attach (up to 5)</div>' +
          '<button type="button" class="ct-cop-pop__item" data-cop-act="pick-photo">' + icoSvg("photo", "ct-cop-ico--sm") + "<span>Upload photo or take picture</span></button>" +
          '<button type="button" class="ct-cop-pop__item" data-cop-act="pick-file">' + icoSvg("file", "ct-cop-ico--sm") + "<span>Upload file (PDF, DOCX, XLSX, CSV, TXT)</span></button>" +
          savedPromptsHtml +
          '<div class="ct-cop-pop__div"></div>' +
          '<div class="ct-cop-pop__group">Smart workflows</div>' +
          workflowsPop.map(function (wf) {
            var attr = wf.mode === "fill" ? 'data-cop-fill="' + escHtml(wf.value) + '"' : 'data-cop-prompt="' + escHtml(wf.value) + '"';
            return '<button type="button" class="ct-cop-pop__item" ' + attr + ">" + icoSvg(wf.ico, "ct-cop-ico--sm") + "<span>" + escHtml(wf.label) + "</span></button>";
          }).join("") +
          '<div class="ct-cop-pop__div"></div>' +
          '<div class="ct-cop-pop__group">Quick prompts</div>' +
          activeStarters.map(function (st) {
            return '<button type="button" class="ct-cop-pop__item" data-cop-prompt="' + escHtml(st.prompt) + '">' + icoSvg(st.ico, "ct-cop-ico--sm") + "<span>" + escHtml(st.label) + "</span></button>";
          }).join("") +
          "</div>";
      } else {
        popHost.innerHTML = "";
      }
    }

    renderSlashMenu();
    renderAttachmentStrip();

    if (state.open !== renderPane._wasOpen) {
      renderPane._wasOpen = state.open;
      if (state.open && !state.turns.length) scrollEl.__ctKey = null;
    }

    if (!state.turns.length) {
      var heroState = state.busy ? "thinking" : "idle";
      var rawLead = (state.welcome && state.welcome.greeting_lead) || getLocalGreetingLead(state.welcomeRot);
      var greetWords = String(rawLead).trim().split(/\s+/).filter(Boolean);
      var greetName = (state.welcome && state.welcome.greeting_name) || meta.firstName;
      var endPunct = greetingEndPunct(rawLead);
      var emptyHtml =
        '<div class="ct-cop-empty">' +
        '<div class="ct-cop-hero-orb" data-state="' + heroState + '">' +
        '<span class="ct-cop-hero-orb__ripple"></span><span class="ct-cop-hero-orb__ripple"></span>' +
        '<span class="ct-cop-hero-orb__disc">' + prismEmblemHtml("lg", heroState) + "</span></div>" +
        '<h3 class="ct-cop-greet">' +
        greetWords.map(function (w, wi) {
          return '<span class="ct-cop-greet__w" style="--i:' + wi + '">' + escHtml(w) + (wi < greetWords.length - 1 ? " " : "") + "</span>";
        }).join("") +
        '<span class="ct-cop-greet__name"><span class="ct-cop-greet__name-txt">' + escHtml(greetName) + escHtml(endPunct) + "</span></span></h3>" +
        '<div class="ct-cop-starters">' +
        activeStarters.map(function (st, si) {
          return (
            '<button type="button" class="ct-cop-starter" style="--i:' + si + '" data-cop-prompt="' + escHtml(st.prompt) + '">' +
            '<span class="ct-cop-starter__ico">' + icoSvg(st.ico) + "</span><span>" + escHtml(st.label) +
            '</span><span class="ct-cop-starter__go">' + icoSvg("arrowRight", "ct-cop-ico--sm") + "</span></button>"
          );
        }).join("") +
        "</div></div>";
      if (scrollEl.__ctKey !== emptyHtml) {
        scrollEl.__ctKey = emptyHtml;
        scrollEl.innerHTML = emptyHtml;
      }
    } else {
      var thread = scrollEl.firstElementChild;
      if (scrollEl.__ctKey !== "thread" || !thread || !thread.classList.contains("ct-cop-thread")) {
        scrollEl.__ctKey = "thread";
        scrollEl.innerHTML = '<div class="ct-cop-thread"></div>';
        thread = scrollEl.firstElementChild;
      }
      var now = Date.now();
      var keepIds = {};
      state.turns.forEach(function (t, tIdx) {
        keepIds[String(t.id)] = true;
        var full = renderTurnHtml(t, tIdx === state.turns.length - 1, now);
        var key = full.replace(/--ct-el:-?\d+ms;?/g, "");
        var existing = null;
        for (var ci = 0; ci < thread.children.length; ci++) {
          if (thread.children[ci].getAttribute("data-turn-id") === String(t.id)) {
            existing = thread.children[ci];
            break;
          }
        }
        if (existing && existing.__ctKey === key) return;
        var tmp = document.createElement("div");
        tmp.innerHTML = full;
        var fresh = tmp.firstElementChild;
        fresh.__ctKey = key;
        if (existing) thread.replaceChild(fresh, existing);
        else thread.appendChild(fresh);
        if (!t.streaming) ensureKatexAndRender(fresh);
      });
      Array.prototype.slice.call(thread.children).forEach(function (child) {
        if (!keepIds[child.getAttribute("data-turn-id")]) thread.removeChild(child);
      });
    }

    syncComposerButtons();
    syncBodyDockClasses();

    if (scrollToBottom && scrollEl) {
      scrollEl.scrollTop = scrollEl.scrollHeight;
    }
  }

  /* ---- Send Prompt / Regenerate ---- */
  async function sendPrompt(rawText, regenTurn) {
    var clean = expandSlashPrompt(String(rawText || "").trim());
    var atts = regenTurn ? [] : state.pendingAttachments.slice();
    if (!clean && atts.length) clean = "Extract questions from the attached file.";
    if ((!clean && !atts.length) || state.busy) return;

    stopSpeaking();
    closeSlashMenu();
    state.popOpen = false;
    state.exportTurnId = null;
    if (!regenTurn) {
      state.pendingAttachments = [];
      if (inputEl) { inputEl.value = ""; autosizeInput(); }
    }

    var history = state.turns
      .filter(function (t) { return t.status === "ready" && (!regenTurn || t.id !== regenTurn.id); })
      .slice(-10)
      .reduce(function (acc, t) {
        acc.push({ role: "user", content: t.prompt });
        if (t.reply_markdown) {
          acc.push({ role: "assistant", content: String(t.reply_markdown).slice(0, 1200) });
        }
        return acc;
      }, []);

    var turn;
    if (regenTurn) {
      turn = regenTurn;
      turn.status = "thinking";
      turn.statusLabel = "Regenerating...";
      turn.steps = [];
      turn.reply_markdown = "";
      turn.visibleMd = "";
      turn.streaming = false;
      turn.closing_question = "";
      turn.tool_trace = [];
      turn.question_patch = null;
      turn.actions = [];
      turn.input_card = null;
      turn.inputValues = {};
      turn.inputCardState = "pending";
      turn.inputCardError = "";
      turn.inputCardMsg = "";
      turn.inputCardHref = "";
      turn.inputCardUndo = null;
      turn.plan_card = null;
      turn.planState = "pending";
      turn.planError = "";
      turn.planMsg = "";
      turn.planHref = "";
      turn.planUndo = null;
      turn.editingIdx = -1;
      turn.editingDraft = null;
      turn.targetPickerOpen = false;
      turn.visual_blocks = [];
      turn.printable_card = null;
      turn.memory_events = [];
      turn.post_followups = [];
      turn.followup_mode = "none";
      turn.followups = [];
      turn.feedback = "";
      turn.feedbackReasons = [];
      turn.feedbackComment = "";
      turn.fbFormOpen = false;
      turn.fbSubmitted = false;
      turn.fbSending = false;
      turn.error = "";
      turn.historical = false;
    } else {
      turn = {
        id: ++state.seq,
        messageId: null,
        prompt: clean,
        attachmentsMeta: atts.map(function (a) { return { kind: a.kind, filename: a.filename }; }),
        status: "thinking",
        statusLabel: atts.length ? "Reading your upload..." : "Thinking...",
        steps: [],
        reply_markdown: "",
        visibleMd: "",
        streaming: false,
        closing_question: "",
        tool_trace: [],
        question_patch: null,
        selected: [],
        patchState: "pending",
        actions: [],
        input_card: null,
        inputValues: {},
        inputCardState: "pending",
        inputCardError: "",
        inputCardMsg: "",
        inputCardHref: "",
        inputCardUndo: null,
        plan_card: null,
        planState: "pending",
        planError: "",
        planMsg: "",
        planHref: "",
        planUndo: null,
        editingIdx: -1,
        editingDraft: null,
        targetPickerOpen: false,
        visual_blocks: [],
        printable_card: null,
        memory_events: [],
        post_followups: [],
        followup_mode: "none",
        followups: [],
        feedback: "",
        feedbackReasons: [],
        feedbackComment: "",
        fbFormOpen: false,
        fbSubmitted: false,
        fbSending: false,
        error: "",
        historical: false,
      };
      state.turns.push(turn);
    }

    state.busy = true;
    state.emblemState = "thinking";
    renderPane(true);

    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    state.abortCtrl = ctrl;

    try {
      var reqBody = {
        message: clean,
        history: history,
        page_context: getActiveContextPayload(),
        thread_id: state.threadId || undefined,
        regenerate_message_id: regenTurn && regenTurn.messageId ? regenTurn.messageId : undefined,
      };
      if (atts.length) reqBody.attachments = atts;

      var res = await window.fetch("/api/copilot/chat", {
        method: "POST",
        headers: csrfHeaders({
          "Content-Type": "application/json",
          Accept: "application/x-ndjson, application/json",
        }),
        signal: ctrl ? ctrl.signal : undefined,
        body: JSON.stringify(reqBody),
      });

      var ct = (res.headers && res.headers.get("content-type")) || "";
      var finalPayload = null;

      if (ct.indexOf("application/x-ndjson") !== -1 && res.body && res.body.getReader) {
        var reader = res.body.getReader();
        var decoder = new TextDecoder();
        var buf = "";
        var streamErr = null;
        while (true) {
          var chunk = await reader.read();
          if (chunk.done) break;
          buf += decoder.decode(chunk.value, { stream: true });
          var lines = buf.split("\n");
          buf = lines.pop() || "";
          for (var li = 0; li < lines.length; li++) {
            var s = lines[li].trim();
            if (!s) continue;
            var ev = null;
            try { ev = JSON.parse(s); } catch (pe) { continue; }
            if (ev.event === "status" && ev.label) {
              if (turn.statusLabel && turn.statusLabel !== ev.label && turn.statusLabel !== "Thinking...") {
                turn.steps = (turn.steps || []).concat([turn.statusLabel]).slice(-4);
              }
              turn.statusLabel = ev.label;
              renderPane(true);
            } else if (ev.event === "done") {
              finalPayload = ev.payload;
            } else if (ev.event === "error") {
              streamErr = new Error(ev.message || "Copilot stream error.");
              break;
            }
          }
          if (streamErr) throw streamErr;
        }
        if (buf.trim()) {
          var lastEv = null;
          try { lastEv = JSON.parse(buf.trim()); } catch (e) {}
          if (lastEv && lastEv.event === "done") finalPayload = lastEv.payload;
          else if (lastEv && lastEv.event === "error") throw new Error(lastEv.message || "Copilot stream error.");
        }
      } else {
        finalPayload = await res.json().catch(function () { return null; });
      }

      if (!finalPayload || !finalPayload.ok) {
        throw new Error((finalPayload && finalPayload.message) || "Copilot could not finish this request.");
      }

      turn.status = "ready";
      turn.reply_markdown = finalPayload.reply_markdown || "";
      turn.closing_question = finalPayload.closing_question || "";
      turn.tool_trace = finalPayload.tool_trace || [];
      var normF = normalizeTurnFollowups(finalPayload.followups, finalPayload.followup_mode);
      turn.followup_mode = normF.mode;
      turn.followups = normF.items;
      turn.actions = (finalPayload.proposed_actions || []).map(function (a) {
        return Object.assign({ state: "pending" }, a);
      });
      turn.visual_blocks = Array.isArray(finalPayload.visual_blocks) ? finalPayload.visual_blocks : [];
      turn.printable_card = finalPayload.printable_card || null;
      turn.memory_events = Array.isArray(finalPayload.memory_events) ? finalPayload.memory_events : [];
      turn.post_followups = Array.isArray(finalPayload.post_followups) ? finalPayload.post_followups : [];
      if (finalPayload.input_card && Array.isArray(finalPayload.input_card.fields)) {
        turn.input_card = finalPayload.input_card;
        turn.inputCardState = "pending";
        turn.inputCardError = "";
        initInputCardValues(turn, finalPayload.input_card);
      } else {
        turn.input_card = null;
      }
      if (finalPayload.plan_card && Array.isArray(finalPayload.plan_card.steps) && finalPayload.plan_card.steps.length) {
        turn.plan_card = finalPayload.plan_card;
        turn.planState = "pending";
        turn.planError = "";
      } else {
        turn.plan_card = null;
      }
      if (finalPayload.thread_id) state.threadId = finalPayload.thread_id;
      if (finalPayload.message_id) turn.messageId = finalPayload.message_id;
      if (finalPayload.thread_id && finalPayload.thread_title) {
        var foundTh = false;
        (state.threads || []).forEach(function (th) {
          if (th && th.id === finalPayload.thread_id) {
            th.title = finalPayload.thread_title;
            foundTh = true;
          }
        });
        if (foundTh) renderHistoryPanel();
      }
      if (finalPayload.question_patch) {
        turn.question_patch = finalPayload.question_patch;
        turn.selected = (finalPayload.question_patch.ops || []).map(function () { return true; });
        turn.patchState = "pending";
        turn.editingIdx = -1;
        turn.editingDraft = null;
        turn.targetPickerOpen = false;
        turn.targetChoice = null;
        ensureTargetSelection(turn);
      }
      startStreamReveal(turn);
      state.emblemState = "done";
      setTimeout(function () {
        if (!state.busy) {
          state.emblemState = "idle";
          syncTopbarTriggers();
        }
      }, 480);
      loadProfileAndThreads(state.histQuery, false);
    } catch (err) {
      if (err && err.name === "AbortError") {
        turn.status = "stopped";
      } else {
        turn.status = "error";
        turn.error = (err && err.message) || "Could not reach Copilot.";
      }
      state.emblemState = "idle";
    } finally {
      state.busy = false;
      state.abortCtrl = null;
      saveSession();
      renderPane(true);
      if (inputEl) {
        try { inputEl.focus({ preventScroll: true }); } catch (e) {}
      }
    }
  }

  function findTurn(turnId) {
    for (var i = 0; i < state.turns.length; i++) {
      if (Number(state.turns[i].id) === Number(turnId)) return state.turns[i];
    }
    return null;
  }

  function persistCardState(messageId, cardKind, cardState, actionIndex, msg) {
    if (!messageId) return;
    window.fetch("/api/copilot/feedback", {
      method: "POST",
      headers: csrfHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        message_id: messageId,
        card_state: { card_kind: cardKind, state: cardState, action_index: actionIndex || 0, message: msg || "" },
      }),
    }).catch(function () {});
  }

  async function postFeedbackToServer(turn) {
    if (!turn || !turn.messageId) return;
    var ctx = getActiveContextPayload();
    try {
      await window.fetch("/api/copilot/feedback", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          message_id: turn.messageId,
          feedback: turn.feedback || "",
          reasons: turn.feedback === "down" ? (turn.feedbackReasons || []) : [],
          comment: turn.feedback === "down" ? String(turn.feedbackComment || "") : "",
          page_type: ctx.page_type || "dashboard",
        }),
      });
    } catch (e) {}
  }

  async function submitFeedback(turn, val) {
    if (!turn) return;
    var next = turn.feedback === val ? "" : val;
    turn.feedback = next;
    if (next === "down") {
      turn.fbFormOpen = true;
      turn.fbSubmitted = false;
      turn.fbSending = false;
    } else {
      turn.fbFormOpen = false;
      turn.fbSubmitted = false;
      turn.fbSending = false;
      turn.feedbackReasons = [];
      turn.feedbackComment = "";
    }
    renderPane(next === "down");
    await postFeedbackToServer(turn);
    if (next === "up") showToast("Marked helpful. Thanks!", "ok");
  }

  async function submitDislikeDetails(turn) {
    if (!turn || turn.feedback !== "down") return;
    turn.fbSending = true;
    renderPane(false);
    await postFeedbackToServer(turn);
    turn.fbSending = false;
    turn.fbFormOpen = false;
    turn.fbSubmitted = true;
    renderPane(false);
    showToast("Thanks! Feedback sent to CogniTara.", "ok");
  }

  async function submitInputCard(turn, isUndo) {
    var card = turn && turn.input_card;
    if (!card || turn.historical) return;
    var vals = turn.inputValues || {};
    var params = Object.assign({}, card.hidden_params || {}, card.preset_params || {});
    if (!isUndo) {
      var missing = [];
      (card.fields || []).forEach(function (f) {
        if (!f || !f.name) return;
        var raw = Object.prototype.hasOwnProperty.call(vals, f.name) ? vals[f.name] : (f.value != null ? String(f.value) : "");
        var cleanV = String(raw == null ? "" : raw).trim();
        if (f.required && !cleanV) {
          missing.push(f.label || f.name);
        } else if (cleanV !== "") {
          params[f.name] = f.type === "number" ? Number(cleanV) : cleanV;
        }
      });
      if (missing.length) {
        turn.inputCardError = "Please fill in: " + missing.join(", ") + ".";
        renderPane(false);
        return;
      }
    }
    turn.inputCardState = "running";
    turn.inputCardError = "";
    renderPane(false);
    try {
      var res = await window.fetch("/api/copilot/execute", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action_type: card.action_type,
          params: isUndo ? {} : params,
          undo: Boolean(isUndo),
          undo_payload: isUndo ? turn.inputCardUndo || {} : {},
          message_id: turn.messageId || undefined,
          thread_id: state.threadId || undefined,
          card_kind: "input_card",
          action_index: 0,
        }),
      });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) throw new Error((data && data.message) || "Action failed.");
      if (isUndo) {
        turn.inputCardState = "undone";
        turn.inputCardMsg = data.message || "Action undone.";
        turn.inputCardUndo = null;
        turn.post_followups = [];
      } else {
        turn.inputCardState = "done";
        turn.inputCardMsg = data.message || "Done.";
        turn.inputCardUndo = data.undo_payload || null;
        turn.inputCardHref = safeRelativeHref(data.href) || "";
        if (Array.isArray(data.post_followups) && data.post_followups.length) {
          turn.post_followups = data.post_followups;
        }
        if (data.created_ce_exam_id) {
          prependAccessibleCeExam(
            data.created_ce_exam_id,
            data.ce_exam_name || data.exam_name || params.name,
            params.target_class || params.class_name || "JSS 1",
            data.created_ce_section_id || data.section_id,
            data.section_name || "Section A"
          );
        } else if (data.created_exam_id) {
          prependAccessibleExam(
            data.created_exam_id,
            data.created_exam_name || params.name,
            params.class_name || "",
            data.created_section_id,
            data.created_section_name || "Section A"
          );
        }
      }
      showToast(turn.inputCardMsg, "ok");
      renderPane(true);
      state.welcome = null;
      loadProfileAndThreads(state.histQuery, true);
      if (data.refresh_hint && window.CTPjax && typeof window.CTPjax.refresh === "function") {
        try { window.CTPjax.refresh(); } catch (e) {}
      }
    } catch (err) {
      turn.inputCardState = isUndo ? "done" : "pending";
      turn.inputCardError = (err && err.message) || "Action failed.";
      renderPane(false);
    }
  }

  async function runPlanCard(turn, isUndo) {
    var plan = turn && turn.plan_card;
    if (!plan || turn.historical) return;
    turn.planState = "running";
    turn.planError = "";
    renderPane(false);
    try {
      var res = await window.fetch("/api/copilot/execute", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action_type: "execute_plan",
          params: isUndo ? {} : { title: plan.title || "Multi-step plan", steps: plan.steps || [] },
          undo: Boolean(isUndo),
          undo_payload: isUndo ? turn.planUndo || {} : {},
          message_id: turn.messageId || undefined,
          thread_id: state.threadId || undefined,
          card_kind: "plan_card",
          action_index: 0,
        }),
      });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) throw new Error((data && data.message) || "Plan execution failed.");
      if (isUndo) {
        turn.planState = "undone";
        turn.planMsg = data.message || "Plan undone.";
        turn.planUndo = null;
        turn.post_followups = [];
      } else {
        turn.planState = "done";
        turn.planMsg = data.message || "Plan completed.";
        turn.planUndo = data.undo_payload || null;
        turn.planHref = safeRelativeHref(data.href) || "";
        if (Array.isArray(data.post_followups) && data.post_followups.length) {
          turn.post_followups = data.post_followups;
        }
        if (data.created_ce_exam_id) {
          prependAccessibleCeExam(
            data.created_ce_exam_id,
            data.ce_exam_name || data.exam_name || "",
            "JSS 1",
            data.created_ce_section_id || data.section_id,
            data.section_name || "Section A"
          );
        } else if (data.created_exam_id) {
          prependAccessibleExam(
            data.created_exam_id,
            data.created_exam_name || "",
            "",
            data.created_section_id,
            data.created_section_name || "Section A"
          );
        }
      }
      showToast(turn.planMsg, "ok");
      renderPane(true);
      state.welcome = null;
      loadProfileAndThreads(state.histQuery, true);
      if (data.refresh_hint && window.CTPjax && typeof window.CTPjax.refresh === "function") {
        try { window.CTPjax.refresh(); } catch (e) {}
      }
    } catch (err) {
      turn.planState = isUndo ? "done" : "pending";
      turn.planError = (err && err.message) || "Plan execution failed.";
      renderPane(false);
    }
  }

  async function runConfirmedAction(turn, aIdx, isUndo) {
    var action = turn && turn.actions && turn.actions[aIdx];
    if (!action || turn.historical) return;
    action.state = "running";
    action.errorMsg = "";
    renderPane(false);
    try {
      var sendParams = isUndo ? {} : Object.assign({}, action.params || {});
      if (
        !isUndo &&
        (action.action_type === "attach_question_diagram" || action.action_type === "attach_ce_question_diagram") &&
        !sendParams.image_data &&
        sendParams.diagram_svg
      ) {
        var pngUri = await rasterizeSvgToPngDataUri(sendParams.diagram_svg);
        if (pngUri) sendParams.image_data = pngUri;
      }
      var res = await window.fetch("/api/copilot/execute", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action_type: action.action_type,
          params: sendParams,
          undo: Boolean(isUndo),
          undo_payload: isUndo ? action.undo_payload || {} : {},
          message_id: turn.messageId || undefined,
          thread_id: state.threadId || undefined,
          card_kind: "action",
          action_index: aIdx,
        }),
      });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) throw new Error((data && data.message) || "Action failed.");
      if (isUndo) {
        action.state = "undone";
        action.resultMsg = data.message || "Action undone.";
        action.undo_payload = null;
      } else {
        action.state = "done";
        action.resultMsg = data.message || "Done.";
        action.undo_payload = data.undo_payload || null;
        if (data.href) action.href = safeRelativeHref(data.href) || "";
        if (Array.isArray(data.post_followups) && data.post_followups.length) {
          turn.post_followups = data.post_followups;
        }
        if (data.created_ce_exam_id) {
          prependAccessibleCeExam(
            data.created_ce_exam_id,
            data.ce_exam_name || data.exam_name || (sendParams && sendParams.name) || "",
            (sendParams && (sendParams.target_class || sendParams.class_name)) || "JSS 1",
            data.created_ce_section_id || data.section_id,
            data.section_name || "Section A"
          );
        } else if (data.created_exam_id || data.created_exam_name) {
          action.resultMeta = {
            created_exam_id: data.created_exam_id,
            created_exam_name: data.created_exam_name,
            created_section_id: data.created_section_id,
            created_section_name: data.created_section_name,
          };
          if (data.created_exam_id) {
            prependAccessibleExam(
              data.created_exam_id,
              data.created_exam_name || (sendParams && sendParams.name) || "",
              (sendParams && sendParams.class_name) || "",
              data.created_section_id,
              data.created_section_name || "Section A"
            );
          }
        }
      }
      showToast(action.resultMsg, "ok");
      renderPane(false);
      if (
        [
          "create_exam",
          "duplicate_exam",
          "delete_exam",
          "add_exam_section",
          "rename_exam_section",
          "delete_exam_section",
          "toggle_exam_active",
          "create_ce_exam",
          "update_ce_exam_settings",
          "toggle_ce_exam_active",
          "delete_ce_exam",
          "add_ce_section",
          "update_ce_section",
          "delete_ce_section",
        ].indexOf(action.action_type) !== -1
      ) {
        state.welcome = null;
        loadProfileAndThreads(state.histQuery, true);
      }
      if (data.refresh_hint && window.CTPjax && typeof window.CTPjax.refresh === "function") {
        try { window.CTPjax.refresh(); } catch (e) {}
      }
    } catch (err) {
      action.state = isUndo ? "done" : "pending";
      action.errorMsg = (err && err.message) || "Action failed.";
      renderPane(false);
    }
  }

  async function applyQuestionPatch(turn, isUndo) {
    var qp = turn && turn.question_patch;
    if (!qp || turn.historical || turn.patchState === "applying" || (!isUndo && turn.editingIdx >= 0)) return;
    var b = getActiveBinding();
    var isCe = isCeExamPatch(qp);

    // Path 1: Staged importer preview
    if (qp.target_mode === "staged" && b && b.mode === "staged" && typeof b.getQuestions === "function" && typeof b.setQuestions === "function") {
      if (isUndo) {
        var prevList = state.stagedUndoStack.pop();
        if (prevList) {
          b.setQuestions(prevList);
          if (typeof b.onAfterApply === "function") b.onAfterApply();
          turn.patchState = "undone";
          turn.patchUndo = null;
          persistCardState(turn.messageId, "patch", "undone", 0, "Changes undone.");
          showToast("Undid staged question changes.", "ok");
          renderPane(false);
        }
        return;
      }
      var cur = b.getQuestions() || [];
      state.stagedUndoStack.push(cur.map(function (q) { return Object.assign({}, q); }));
      var selMap = {};
      (turn.selected || []).forEach(function (v, idx) { if (v) selMap[idx] = true; });
      var applied = applyOpsToStagedList(cur, qp.ops || [], selMap, qp.section_name || "Section A");
      b.setQuestions(applied.nextQuestions);
      if (typeof b.onAfterApply === "function") b.onAfterApply();
      turn.patchState = "applied";
      turn.patchUndo = { staged: true };
      var c = applied.counts;
      var parts = [];
      if (c.updated) parts.push(c.updated + " updated");
      if (c.removed) parts.push(c.removed + " removed");
      if (c.added) parts.push(c.added + " added");
      turn.doneMsg = "Updated preview: " + (parts.join(", ") || "done") + ".";
      persistCardState(turn.messageId, "patch", "applied", 0, turn.doneMsg);
      showToast(turn.doneMsg, "ok");
      renderPane(false);
      return;
    }

    // Path 2: Extracted / generated questions -> atomic insert_questions_to_exam OR insert_ce_questions
    if (isUploadAddPatch(qp)) {
      ensureTargetSelection(turn);
      var tc = turn.targetChoice;
      var insertActionType = isCe ? "insert_ce_questions" : "insert_questions_to_exam";
      turn.patchState = "applying";
      renderPane(false);
      try {
        var execBody;
        if (isUndo && turn.patchUndo) {
          execBody = {
            action_type: turn.patchActionType || insertActionType,
            params: {},
            undo: true,
            undo_payload: turn.patchUndo,
            message_id: turn.messageId || undefined,
            thread_id: state.threadId || undefined,
            card_kind: "patch",
          };
        } else {
          var selectedQs = [];
          for (var qpi = 0; qpi < (qp.ops || []).length; qpi++) {
            var opItem = qp.ops[qpi];
            if (turn.selected && turn.selected[qpi] === false) continue;
            if (opItem.op === "add" && opItem.question) {
              var qCopy = Object.assign({}, opItem.question);
              if (!qCopy.image_data && qCopy.diagram_svg) {
                var qPng = await rasterizeSvgToPngDataUri(qCopy.diagram_svg);
                if (qPng) qCopy.image_data = qPng;
              }
              selectedQs.push(qCopy);
            }
          }
          if (!selectedQs.length) throw new Error("Select at least one question to add.");
          var params = { questions: selectedQs };
          if (qp.passage_group) params.passage_group = qp.passage_group;
          if (tc.examId === "__new__") {
            if (!String(tc.newName || "").trim()) {
              throw new Error(isCe ? "Enter a name for the new Common Entrance exam." : "Enter a name for the new exam.");
            }
            if (isCe) {
              params.create_ce_exam = {
                name: String(tc.newName || "").trim(),
                target_class: String(tc.newClass || "JSS 1").trim(),
                duration: Number(tc.newDuration || 60),
                passing_score: Number(tc.newPassMark || 50),
              };
            } else {
              params.create_exam = {
                name: String(tc.newName || "").trim(),
                class_name: String(tc.newClass || "SS 1").trim(),
                duration: Number(tc.newDuration || 45),
                subject_tag: String(tc.newSubject || "General").trim(),
              };
            }
          } else if (isCe) {
            params.ce_exam_id = Number(tc.examId);
            if (tc.sectionId) params.section_id = Number(tc.sectionId);
          } else {
            params.exam_id = Number(tc.examId);
            if (tc.sectionId) params.section_id = Number(tc.sectionId);
          }
          execBody = {
            action_type: insertActionType,
            params: params,
            undo: false,
            undo_payload: {},
            message_id: turn.messageId || undefined,
            thread_id: state.threadId || undefined,
            card_kind: "patch",
          };
        }
        var exRes = await window.fetch("/api/copilot/execute", {
          method: "POST",
          headers: csrfHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(execBody),
        });
        var exData = await exRes.json().catch(function () { return null; });
        if (!exRes.ok || !exData || !exData.ok) throw new Error((exData && exData.message) || "Could not add questions.");
        if (isUndo) {
          turn.patchState = "undone";
          turn.patchUndo = null;
          turn.patchHref = "";
          turn.doneMsg = exData.message || "Removed inserted questions.";
        } else {
          turn.patchState = "applied";
          turn.patchActionType = insertActionType;
          turn.patchUndo = exData.undo_payload || null;
          turn.patchHref = safeRelativeHref(exData.href) || "";
          turn.doneMsg = exData.message || "Added questions.";
          if (Array.isArray(exData.post_followups) && exData.post_followups.length) {
            turn.post_followups = exData.post_followups;
          }
          if (exData.created_ce_exam_id) {
            prependAccessibleCeExam(
              exData.created_ce_exam_id,
              exData.ce_exam_name || exData.exam_name || (tc && tc.newName) || "",
              (tc && tc.newClass) || "JSS 1",
              exData.section_id || (exData.created_section_ids && exData.created_section_ids[0]) || "",
              exData.section_name || "Section A"
            );
          } else if (exData.created_exam_id) {
            prependAccessibleExam(
              exData.created_exam_id,
              exData.created_exam_name || (tc && tc.newName) || "",
              (tc && tc.newClass) || "",
              exData.section_id || exData.created_section_id,
              exData.created_section_name || "Section A"
            );
          }
          loadProfileAndThreads(state.histQuery, true);
        }
        showToast(turn.doneMsg, "ok");
        renderPane(false);
        var targetSecId = Number((exData && exData.section_id) || (tc && tc.sectionId) || 0);
        var matchedLiveBinding = null;
        if (!isCe && targetSecId > 0) {
          for (var p2i = state.pageBindings.length - 1; p2i >= 0; p2i--) {
            if (Number(state.pageBindings[p2i].sectionId) === targetSecId && typeof state.pageBindings[p2i].onApplied === "function") {
              matchedLiveBinding = state.pageBindings[p2i];
              break;
            }
          }
        }
        if (matchedLiveBinding) {
          var freshP2 = await window.fetch("/teacher/exam_section/" + targetSecId + "/questions_json").then(function (r) { return r.json(); }).catch(function () { return null; });
          matchedLiveBinding.onApplied((freshP2 && freshP2.questions) || [], exData);
        } else if (window.CTPjax && typeof window.CTPjax.refresh === "function") {
          window.CTPjax.refresh();
        }
        return;
      } catch (err) {
        turn.patchState = isUndo ? "applied" : "pending";
        showToast((err && err.message) || "Failed to add questions.", "bad");
        renderPane(false);
        return;
      }
    }

    // Path 3A: Common Entrance live question edits via bulk_edit_ce_questions (apply_patch)
    if (isCe) {
      var ceExamId = Number(qp.target_exam_id || (b && b.examId) || 0);
      var ceSecId = qp.target_section_id || (b && b.sectionId) || null;
      if (!ceExamId && !isUndo) {
        showToast("No target Common Entrance exam found.", "bad");
        return;
      }
      turn.patchState = "applying";
      renderPane(false);
      try {
        var ceExecBody;
        if (isUndo && turn.patchUndo) {
          ceExecBody = {
            action_type: "bulk_edit_ce_questions",
            params: {},
            undo: true,
            undo_payload: turn.patchUndo,
            message_id: turn.messageId || undefined,
            thread_id: state.threadId || undefined,
            card_kind: "patch",
          };
        } else {
          var ceUpdates = [];
          var ceRemoveIds = [];
          var ceAdditions = [];
          (qp.ops || []).forEach(function (op, idx) {
            if (turn.selected && turn.selected[idx] === false) return;
            if (op.op === "update" && op.id) ceUpdates.push({ id: Number(op.id), patch: op.patch || {} });
            else if (op.op === "remove" && op.id) ceRemoveIds.push(Number(op.id));
            else if (op.op === "add" && op.question) ceAdditions.push(op.question);
          });
          if (!ceUpdates.length && !ceRemoveIds.length && !ceAdditions.length) {
            throw new Error("No applicable question changes were selected.");
          }
          ceExecBody = {
            action_type: "bulk_edit_ce_questions",
            params: {
              ce_exam_id: ceExamId,
              section_id: ceSecId ? Number(ceSecId) : undefined,
              operation: "apply_patch",
              updates: ceUpdates,
              remove_ids: ceRemoveIds,
              additions: ceAdditions,
            },
            undo: false,
            undo_payload: {},
            message_id: turn.messageId || undefined,
            thread_id: state.threadId || undefined,
            card_kind: "patch",
          };
        }
        var ceRes = await window.fetch("/api/copilot/execute", {
          method: "POST",
          headers: csrfHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(ceExecBody),
        });
        var ceData = await ceRes.json().catch(function () { return null; });
        if (!ceRes.ok || !ceData || !ceData.ok) throw new Error((ceData && ceData.message) || "Could not save Common Entrance changes.");
        if (isUndo) {
          turn.patchState = "undone";
          turn.patchUndo = null;
          turn.doneMsg = ceData.message || "Changes undone.";
        } else {
          turn.patchState = "applied";
          turn.patchUndo = ceData.undo_payload || null;
          turn.patchHref = safeRelativeHref(ceData.href) || "";
          turn.doneMsg = ceData.message || "Saved Common Entrance question changes.";
        }
        showToast(turn.doneMsg, "ok");
        renderPane(false);
        if (window.CTPjax && typeof window.CTPjax.refresh === "function") {
          try { window.CTPjax.refresh(); } catch (e) {}
        }
        return;
      } catch (err) {
        turn.patchState = isUndo ? "applied" : "pending";
        showToast((err && err.message) || "Failed to apply Common Entrance changes.", "bad");
        renderPane(false);
        return;
      }
    }

    // Path 3B: Live saved regular section edits (Teacher exam_questions page or cross-page)
    var secId = qp.target_section_id || (b && b.sectionId);
    if (!secId) { showToast("No target exam section found.", "bad"); return; }
    turn.patchState = "applying";
    renderPane(false);
    try {
      var bodyPayload;
      if (isUndo && turn.patchUndo) {
        bodyPayload = { undo_restore: turn.patchUndo };
      } else {
        var updates = [];
        var removeIds = [];
        var additions = [];
        (qp.ops || []).forEach(function (op, idx) {
          if (turn.selected && turn.selected[idx] === false) return;
          if (op.op === "update" && op.id) updates.push({ id: Number(op.id), patch: op.patch || {} });
          else if (op.op === "remove" && op.id) removeIds.push(Number(op.id));
          else if (op.op === "add" && op.question) additions.push(op.question);
        });
        if (!updates.length && !removeIds.length && !additions.length) throw new Error("No applicable question changes were selected.");
        bodyPayload = { updates: updates, remove_ids: removeIds, additions: additions };
      }
      var res = await window.fetch("/teacher/exam_section/" + secId + "/apply_ai_ops", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(bodyPayload),
      });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) throw new Error((data && data.message) || "Could not save question changes.");
      if (isUndo) {
        turn.patchState = "undone";
        turn.patchUndo = null;
        turn.doneMsg = "Changes undone.";
        persistCardState(turn.messageId, "patch", "undone", 0, turn.doneMsg);
      } else {
        turn.patchState = "applied";
        turn.patchUndo = data.undo_payload || null;
        var scParts = [];
        if (data.updated) scParts.push(data.updated + " updated");
        if (data.removed) scParts.push(data.removed + " removed");
        if (data.added) scParts.push(data.added + " added");
        turn.doneMsg = data.message || (scParts.length ? "Saved: " + scParts.join(", ") + "." : "Saved changes.");
        persistCardState(turn.messageId, "patch", "applied", 0, turn.doneMsg);
      }
      showToast(turn.doneMsg, "ok");
      renderPane(false);

      var liveBinding = null;
      for (var bi = state.pageBindings.length - 1; bi >= 0; bi--) {
        if (Number(state.pageBindings[bi].sectionId) === Number(secId) && typeof state.pageBindings[bi].onApplied === "function") {
          liveBinding = state.pageBindings[bi];
          break;
        }
      }
      if (liveBinding) {
        var fresh = await window.fetch("/teacher/exam_section/" + secId + "/questions_json").then(function (r) { return r.json(); }).catch(function () { return null; });
        liveBinding.onApplied((fresh && fresh.questions) || [], data);
      }
    } catch (err) {
      turn.patchState = isUndo ? "applied" : "pending";
      showToast((err && err.message) || "Failed to apply changes.", "bad");
      renderPane(false);
    }
  }

  /* ---- Click / Change / Input Event Delegation ---- */
  function handleRootClick(e) {
    var navEl = e.target.closest("[data-cop-nav]");
    if (navEl) {
      var navHref = navEl.getAttribute("data-cop-nav") || navEl.getAttribute("href");
      if (navHref && safeRelativeHref(navHref)) {
        e.preventDefault();
        navigateFromCopilot(navHref);
        return;
      }
    }
    var slashBtn = e.target.closest("[data-cop-slash-idx]");
    if (slashBtn) {
      e.preventDefault();
      var sIdx = Number(slashBtn.getAttribute("data-cop-slash-idx") || 0);
      applySlashChoice(state.slashItems[sIdx]);
      return;
    }
    var fillBtn = e.target.closest("[data-cop-fill]");
    if (fillBtn) {
      e.preventDefault();
      fillComposerTemplate(fillBtn.getAttribute("data-cop-fill"));
      return;
    }
    var promptBtn = e.target.closest("[data-cop-prompt]");
    if (promptBtn) {
      e.preventDefault();
      sendPrompt(promptBtn.getAttribute("data-cop-prompt"));
      return;
    }
    var actEl = e.target.closest("[data-cop-act]");
    if (!actEl) {
      var dirty = false;
      if (state.slashOpen && !e.target.closest(".ct-cop-slash") && e.target !== inputEl) { closeSlashMenu(); }
      if (state.popOpen && !e.target.closest(".ct-cop-pop")) { state.popOpen = false; dirty = true; }
      if (state.exportTurnId != null && !e.target.closest(".ct-cop-export-pop")) { state.exportTurnId = null; dirty = true; }
      if (dirty) renderPane(false);
      return;
    }
    var act = actEl.getAttribute("data-cop-act");
    var turnId = actEl.getAttribute("data-turn");
    var aIdx = Number(actEl.getAttribute("data-aidx") || 0);

    if (act === "close") closePane();
    else if (act === "toggle-mem" || act === "open-mem") {
      state.memOpen = act === "open-mem" ? true : !state.memOpen;
      state.histOpen = false;
      state.popOpen = false;
      closeSlashMenu();
      renderHistoryPanel();
      if (state.memOpen) {
        loadMemories();
        loadPlaybooks();
      } else renderMemoryDrawer();
    } else if (act === "mem-tab") {
      var nextTab = actEl.getAttribute("data-tab") === "playbook" ? "playbook" : "personal";
      state.memTab = nextTab;
      if (nextTab === "playbook") loadPlaybooks();
      else renderMemoryDrawer();
    } else if (act === "close-mem") {
      state.memOpen = false;
      renderMemoryDrawer();
    } else if (act === "add-mem") {
      addManualMemory();
    } else if (act === "del-mem") {
      deleteMemoryById(actEl.getAttribute("data-mid"));
    } else if (act === "clear-all-mem") {
      clearAllMemories();
    } else if (act === "add-playbook") {
      addPlaybookRule();
    } else if (act === "del-playbook") {
      deletePlaybookRule(actEl.getAttribute("data-pid"));
    } else if (act === "undo-mem") {
      var tMem = findTurn(turnId);
      var midUndo = actEl.getAttribute("data-mid");
      deleteMemoryById(midUndo, function () {
        if (tMem && Array.isArray(tMem.memory_events) && tMem.memory_events[aIdx]) {
          tMem.memory_events[aIdx].undone = true;
          renderPane(false);
        }
      });
    } else if (act === "toggle-hist") {
      state.histOpen = !state.histOpen;
      state.memOpen = false;
      state.popOpen = false;
      closeSlashMenu();
      renderMemoryDrawer();
      if (state.histOpen) loadProfileAndThreads(state.histQuery, !state.profileLoaded);
      else renderHistoryPanel();
    } else if (act === "close-hist") {
      state.histOpen = false;
      renderHistoryPanel();
    } else if (act === "open-thread") {
      openHistoryThread(actEl.getAttribute("data-tid"));
    } else if (act === "pin-thread") {
      togglePinThread(actEl.getAttribute("data-tid"), actEl.getAttribute("data-pinned") === "1");
    } else if (act === "rename-thread") {
      renameHistoryThread(actEl.getAttribute("data-tid"), actEl.getAttribute("data-title") || "");
    } else if (act === "del-thread") {
      deleteHistoryThread(actEl.getAttribute("data-tid"));
    } else if (act === "new") {
      if (state.abortCtrl) { try { state.abortCtrl.abort(); } catch (err) {} }
      stopSpeaking();
      closeSlashMenu();
      state.threadId = null;
      state.turns = [];
      state.pendingAttachments = [];
      state.busy = false;
      state.popOpen = false;
      state.histOpen = false;
      state.memOpen = false;
      state.exportTurnId = null;
      state.emblemState = "idle";
      state.welcomeRot = (state.welcomeRot || 0) + 1;
      if (state.welcome) state.welcome.greeting_lead = getLocalGreetingLead(state.welcomeRot);
      saveSession();
      renderHistoryPanel();
      renderMemoryDrawer();
      renderPane(false);
      loadWelcomePersonalization(true);
      if (inputEl) { try { inputEl.focus(); } catch (err) {} }
    } else if (act === "wide") {
      state.wide = !state.wide;
      saveSession();
      renderPane(false);
    } else if (act === "pop") {
      closeSlashMenu();
      state.popOpen = !state.popOpen;
      if (state.popOpen && !state.savedPromptsLoaded) loadSavedPrompts();
      renderPane(false);
    } else if (act === "save-prompt") {
      state.popOpen = false;
      renderPane(false);
      savePromptTemplate(inputEl ? inputEl.value : "");
    } else if (act === "use-saved-prompt") {
      var spPrompt = actEl.getAttribute("data-sp-prompt") || "";
      state.popOpen = false;
      renderPane(false);
      fillComposerTemplate(spPrompt);
    } else if (act === "del-saved-prompt") {
      e.stopPropagation();
      e.preventDefault();
      deleteSavedPrompt(actEl.getAttribute("data-spid"));
    } else if (act === "pick-photo") {
      state.popOpen = false;
      renderPane(false);
      var pi = rootEl && rootEl.querySelector("#ctCopPhotoInput");
      if (pi) pi.click();
    } else if (act === "pick-file") {
      state.popOpen = false;
      renderPane(false);
      var fi = rootEl && rootEl.querySelector("#ctCopFileInput");
      if (fi) fi.click();
    } else if (act === "rm-att") {
      state.pendingAttachments.splice(aIdx, 1);
      renderAttachmentStrip();
      syncComposerButtons();
    } else if (act === "send") {
      sendPrompt(inputEl ? inputEl.value : "");
    } else if (act === "stop") {
      if (state.abortCtrl) { try { state.abortCtrl.abort(); } catch (err) {} }
    } else if (act === "finish-stream") {
      finishStreamImmediately(findTurn(turnId));
    } else if (act === "fb-up") {
      submitFeedback(findTurn(turnId), "up");
    } else if (act === "fb-down") {
      submitFeedback(findTurn(turnId), "down");
    } else if (act === "fb-reason") {
      var tRsn = findTurn(turnId);
      var rCode = actEl.getAttribute("data-reason") || "";
      if (tRsn && rCode) {
        if (!Array.isArray(tRsn.feedbackReasons)) tRsn.feedbackReasons = [];
        var rPos = tRsn.feedbackReasons.indexOf(rCode);
        if (rPos === -1) tRsn.feedbackReasons.push(rCode);
        else tRsn.feedbackReasons.splice(rPos, 1);
        renderPane(false);
      }
    } else if (act === "fb-skip") {
      var tSkip = findTurn(turnId);
      if (tSkip) {
        tSkip.fbFormOpen = false;
        tSkip.fbSubmitted = true;
        renderPane(false);
      }
    } else if (act === "fb-edit") {
      var tEdit = findTurn(turnId);
      if (tEdit && tEdit.feedback === "down") {
        tEdit.fbFormOpen = true;
        renderPane(true);
      }
    } else if (act === "fb-submit") {
      submitDislikeDetails(findTurn(turnId));
    } else if (act === "regen") {
      var tRegen = findTurn(turnId);
      if (tRegen && !state.busy) sendPrompt(tRegen.prompt, tRegen);
    } else if (act === "copy") {
      var tCopy = findTurn(turnId);
      if (tCopy && tCopy.reply_markdown) {
        copyTextToClipboard(tCopy.reply_markdown);
        state.copiedTurnId = tCopy.id;
        renderPane(false);
        setTimeout(function () {
          if (state.copiedTurnId === tCopy.id) {
            state.copiedTurnId = null;
            renderPane(false);
          }
        }, 1600);
      }
    } else if (act === "copy-plain") {
      var tCp = findTurn(turnId);
      state.exportTurnId = null;
      if (tCp && tCp.reply_markdown) {
        copyTextToClipboard(markdownToPlainText(tCp.reply_markdown));
        showToast("Copied plain text.", "ok");
      }
      renderPane(false);
    } else if (act === "export-menu") {
      var numTid = Number(turnId);
      state.exportTurnId = state.exportTurnId === numTid ? null : numTid;
      renderPane(false);
    } else if (act === "export-md") {
      var tMd = findTurn(turnId);
      state.exportTurnId = null;
      if (tMd && tMd.reply_markdown) downloadBlob("copilot-reply.md", tMd.reply_markdown, "text/markdown;charset=utf-8");
      renderPane(false);
    } else if (act === "export-csv") {
      var tCsv = findTurn(turnId);
      state.exportTurnId = null;
      if (tCsv && tCsv.reply_markdown) {
        var csv = extractMarkdownTablesCsv(tCsv.reply_markdown);
        if (csv) downloadBlob("copilot-table.csv", csv, "text/csv;charset=utf-8");
      }
      renderPane(false);
    } else if (act === "dl-diagram") {
      var tDiag = findTurn(turnId);
      var bIdx = Number(actEl.getAttribute("data-bidx") || 0);
      var blk = tDiag && Array.isArray(tDiag.visual_blocks) ? tDiag.visual_blocks[bIdx] : null;
      if (blk && blk.svg) {
        rasterizeSvgToPngDataUri(blk.svg).then(function (pngUri) {
          if (!pngUri) { showToast("Could not export PNG diagram.", "bad"); return; }
          var a = document.createElement("a");
          a.href = pngUri;
          a.download = "cognitara-diagram.png";
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        });
      }
    } else if (act === "speak") {
      toggleSpeakTurn(findTurn(turnId));
    } else if (act === "print-paper") {
      var tPr1 = findTurn(turnId);
      if (tPr1 && tPr1.printable_card) openPrintableExamWindow(tPr1.printable_card, false);
    } else if (act === "print-key") {
      var tPr2 = findTurn(turnId);
      if (tPr2 && tPr2.printable_card) openPrintableExamWindow(tPr2.printable_card, true);
    } else if (act === "submit-input-card") {
      submitInputCard(findTurn(turnId), false);
    } else if (act === "undo-input-card") {
      submitInputCard(findTurn(turnId), true);
    } else if (act === "cancel-input-card") {
      var tIcCan = findTurn(turnId);
      if (tIcCan && tIcCan.input_card) {
        tIcCan.inputCardState = "cancelled";
        persistCardState(tIcCan.messageId, "input_card", "cancelled", 0, "Cancelled: " + (tIcCan.input_card.title || "form"));
        renderPane(false);
      }
    } else if (act === "run-plan") {
      runPlanCard(findTurn(turnId), false);
    } else if (act === "undo-plan") {
      runPlanCard(findTurn(turnId), true);
    } else if (act === "cancel-plan") {
      var tPlCan = findTurn(turnId);
      if (tPlCan && tPlCan.plan_card) {
        tPlCan.planState = "cancelled";
        persistCardState(tPlCan.messageId, "plan_card", "cancelled", 0, "Cancelled: " + (tPlCan.plan_card.title || "plan"));
        renderPane(false);
      }
    } else if (act === "toggle-target-picker") {
      e.stopPropagation();
      e.preventDefault();
      var tTp = findTurn(turnId);
      if (tTp) {
        tTp.targetPickerOpen = !tTp.targetPickerOpen;
        renderPane(false);
      }
    } else if (act === "q-set-ans") {
      e.stopPropagation();
      e.preventDefault();
      var tQa = findTurn(turnId);
      var qIdxA = Number(actEl.getAttribute("data-qidx") || -1);
      var newLet = String(actEl.getAttribute("data-letter") || "").toUpperCase();
      if (tQa && tQa.question_patch && Array.isArray(tQa.question_patch.ops) && tQa.question_patch.ops[qIdxA] && tQa.question_patch.ops[qIdxA].question && LETTERS.indexOf(newLet) !== -1) {
        tQa.question_patch.ops[qIdxA].question.answer = newLet;
        renderPane(false);
      }
    } else if (act === "q-edit-open") {
      e.stopPropagation();
      e.preventDefault();
      var tQe = findTurn(turnId);
      var qIdxE = Number(actEl.getAttribute("data-qidx") || -1);
      if (tQe && tQe.question_patch && Array.isArray(tQe.question_patch.ops) && tQe.question_patch.ops[qIdxE] && tQe.question_patch.ops[qIdxE].question) {
        var qObj = tQe.question_patch.ops[qIdxE].question;
        tQe.editingIdx = qIdxE;
        tQe.editingDraft = {
          question: String(qObj.question || ""),
          option1: String(qObj.option1 || ""),
          option2: String(qObj.option2 || ""),
          option3: String(qObj.option3 || ""),
          option4: String(qObj.option4 || ""),
          answer: resolveAnswerLetter(qObj.answer, qObj.option1, qObj.option2, qObj.option3, qObj.option4),
          explanation: String(qObj.explanation || ""),
        };
        renderPane(false);
      }
    } else if (act === "q-edit-ans") {
      e.stopPropagation();
      e.preventDefault();
      var tQea = findTurn(turnId);
      var edLet = String(actEl.getAttribute("data-letter") || "").toUpperCase();
      if (tQea && tQea.editingDraft && LETTERS.indexOf(edLet) !== -1) {
        tQea.editingDraft.answer = edLet;
        renderPane(false);
      }
    } else if (act === "q-edit-cancel") {
      e.stopPropagation();
      e.preventDefault();
      var tQec = findTurn(turnId);
      if (tQec) {
        tQec.editingIdx = -1;
        tQec.editingDraft = null;
        renderPane(false);
      }
    } else if (act === "q-edit-save") {
      e.stopPropagation();
      e.preventDefault();
      var tQes = findTurn(turnId);
      var qIdxS = Number(actEl.getAttribute("data-qidx") || -1);
      if (tQes && tQes.editingDraft && tQes.question_patch && Array.isArray(tQes.question_patch.ops) && tQes.question_patch.ops[qIdxS] && tQes.question_patch.ops[qIdxS].question) {
        var dstQ = tQes.question_patch.ops[qIdxS].question;
        var dr = tQes.editingDraft;
        if (String(dr.question || "").trim()) dstQ.question = String(dr.question).trim();
        dstQ.option1 = String(dr.option1 || "").trim();
        dstQ.option2 = String(dr.option2 || "").trim();
        dstQ.option3 = String(dr.option3 || "").trim();
        dstQ.option4 = String(dr.option4 || "").trim();
        dstQ.answer = LETTERS.indexOf(dr.answer) !== -1 ? dr.answer : dstQ.answer;
        dstQ.explanation = String(dr.explanation || "").trim();
        tQes.editingIdx = -1;
        tQes.editingDraft = null;
        renderPane(false);
      }
    } else if (act === "confirm-action") {
      runConfirmedAction(findTurn(turnId), aIdx, false);
    } else if (act === "undo-action") {
      runConfirmedAction(findTurn(turnId), aIdx, true);
    } else if (act === "cancel-action") {
      var tCancel = findTurn(turnId);
      if (tCancel && tCancel.actions && tCancel.actions[aIdx]) {
        tCancel.actions[aIdx].state = "cancelled";
        persistCardState(tCancel.messageId, "action", "cancelled", aIdx, "Cancelled: " + tCancel.actions[aIdx].title);
        renderPane(false);
      }
    } else if (act === "toggle-all") {
      var tAll = findTurn(turnId);
      if (tAll && tAll.selected) {
        var allOn = tAll.selected.every(Boolean);
        tAll.selected = tAll.selected.map(function () { return !allOn; });
        renderPane(false);
      }
    } else if (act === "apply-patch") {
      applyQuestionPatch(findTurn(turnId), false);
    } else if (act === "undo-patch") {
      applyQuestionPatch(findTurn(turnId), true);
    } else if (act === "discard-patch") {
      var tDisc = findTurn(turnId);
      if (tDisc) {
        tDisc.patchState = "discarded";
        persistCardState(tDisc.messageId, "patch", "cancelled", 0, "Changes discarded.");
        renderPane(false);
      }
    }
  }

  function handleRootChange(e) {
    var memTog = e.target.closest("[data-cop-mem-toggle]");
    if (memTog) {
      toggleMemoryEnabled(Boolean(memTog.checked));
      return;
    }
    var memCat = e.target.closest("[data-cop-mem-cat]");
    if (memCat) {
      state.memDraftCat = String(memCat.value || "general");
      return;
    }
    var pbCat = e.target.closest("[data-cop-pb-cat]");
    if (pbCat) {
      state.playbookDraftCat = String(pbCat.value || "question_style");
      return;
    }
    var icSel = e.target.closest("select[data-cop-ic-field]");
    if (icSel) {
      var tIc = findTurn(icSel.getAttribute("data-turn"));
      var fKey = icSel.getAttribute("data-cop-ic-field");
      if (tIc && fKey) {
        if (!tIc.inputValues) tIc.inputValues = {};
        tIc.inputValues[fKey] = icSel.value;
      }
      return;
    }
    var chk = e.target.closest("[data-cop-chk]");
    if (chk) {
      var parts = String(chk.getAttribute("data-cop-chk") || "").split(":");
      var t = findTurn(parts[0]);
      var idx = Number(parts[1]);
      if (t && t.selected && idx >= 0 && idx < t.selected.length) {
        t.selected[idx] = Boolean(chk.checked);
        renderPane(false);
      }
      return;
    }
    var tgt = e.target.closest("[data-cop-target]");
    if (tgt) {
      var tTgt = findTurn(tgt.getAttribute("data-turn"));
      if (!tTgt) return;
      ensureTargetSelection(tTgt);
      var field = tgt.getAttribute("data-cop-target");
      if (field === "exam") {
        tTgt.targetChoice.userEdited = true;
        tTgt.targetChoice.examId = tgt.value;
        var exams = getTargetExamOptionsForPatch(tTgt.question_patch);
        var ex = exams.find(function (x) { return String(x.id) === tgt.value; });
        tTgt.targetChoice.sectionId = ex && ex.sections && ex.sections[0] ? String(ex.sections[0].id) : "";
        renderPane(false);
      } else if (field === "section") {
        tTgt.targetChoice.userEdited = true;
        tTgt.targetChoice.sectionId = tgt.value;
        renderPane(false);
      }
      return;
    }
    var newSel = e.target.closest("select[data-cop-new]");
    if (newSel) {
      var tNew = findTurn(newSel.getAttribute("data-turn"));
      if (tNew && tNew.targetChoice && newSel.getAttribute("data-cop-new") === "class") {
        tNew.targetChoice.userEdited = true;
        tNew.targetChoice.newClass = newSel.value;
      }
    }
  }

  function handleRootInput(e) {
    var memInp = e.target.closest("input[data-cop-mem-input]");
    if (memInp) {
      state.memDraftText = String(memInp.value || "").slice(0, 200);
      return;
    }
    var pbInp = e.target.closest("input[data-cop-pb-input]");
    if (pbInp) {
      state.playbookDraftText = String(pbInp.value || "").slice(0, 240);
      return;
    }
    var qEdInp = e.target.closest("[data-cop-qedit]");
    if (qEdInp) {
      var tQed = findTurn(qEdInp.getAttribute("data-turn"));
      var qEdKey = qEdInp.getAttribute("data-cop-qedit");
      if (tQed && tQed.editingDraft && qEdKey) {
        tQed.editingDraft[qEdKey] = String(qEdInp.value || "");
      }
      return;
    }
    var icInp = e.target.closest("input[data-cop-ic-field]");
    if (icInp) {
      var tIc = findTurn(icInp.getAttribute("data-turn"));
      var fKey = icInp.getAttribute("data-cop-ic-field");
      if (tIc && fKey) {
        if (!tIc.inputValues) tIc.inputValues = {};
        tIc.inputValues[fKey] = icInp.value;
      }
      return;
    }
    var fbComment = e.target.closest("textarea[data-cop-fb-comment]");
    if (fbComment) {
      var tFb = findTurn(fbComment.getAttribute("data-turn"));
      if (tFb) tFb.feedbackComment = String(fbComment.value || "").slice(0, 600);
      return;
    }
    var inp = e.target.closest("input[data-cop-new]");
    if (!inp) return;
    var t = findTurn(inp.getAttribute("data-turn"));
    if (!t || !t.targetChoice) return;
    var k = inp.getAttribute("data-cop-new");
    t.targetChoice.userEdited = true;
    if (k === "name") t.targetChoice.newName = inp.value;
    else if (k === "class") t.targetChoice.newClass = inp.value;
    else if (k === "duration") t.targetChoice.newDuration = inp.value;
    else if (k === "passmark") t.targetChoice.newPassMark = inp.value;
  }

  function openPane(opts) {
    ensureDom();
    state.open = true;
    state.popOpen = false;
    saveSession();
    renderPane(false);
    if (!state.profileLoaded) {
      loadProfileAndThreads("", true).then(function () {
        if (state.threadId && !state.turns.length && !(opts && opts.prompt)) {
          openHistoryThread(state.threadId);
        }
      });
    }
    loadWelcomePersonalization(false);
    if (opts && opts.prompt) {
      sendPrompt(opts.prompt);
    } else if (inputEl) {
      setTimeout(function () {
        try { inputEl.focus({ preventScroll: true }); } catch (e) {}
      }, 60);
    }
  }

  function closePane() {
    stopSpeaking();
    closeSlashMenu();
    state.open = false;
    state.popOpen = false;
    state.histOpen = false;
    state.memOpen = false;
    state.exportTurnId = null;
    saveSession();
    renderHistoryPanel();
    renderMemoryDrawer();
    syncBodyDockClasses();
  }

  // Keep the current exam page mounted while the shared mobile workspace is open.
  var workspace = null;
  function toggleWorkspace() {
    if (workspace) { workspace.close(); return; }
    var ctx = inferRouteContext();
    var dialog = document.createElement("dialog");
    workspace = dialog;
    dialog.setAttribute("aria-label", "Copilot");
    dialog.className = "ct-workspace";
    dialog.innerHTML = '<div class="ct-workspace-bar"><button type="button">← Back to Studio</button><button type="button">Classic tools</button></div><iframe title="Copilot"></iframe>';
    var frame = dialog.querySelector("iframe");
    var buttons = dialog.querySelectorAll("button");
    var classic = false;
    buttons[0].onclick = function () { dialog.close(); };
    buttons[1].onclick = function () { classic = true; dialog.close(); };
    dialog.onclose = function () {
      workspace = null;
      dialog.remove();
      if (classic) openPane();
    };
    frame.src = "/campus/assistant" + (ctx.exam_id ? "?examId=" + encodeURIComponent(ctx.exam_id) : "");
    document.body.appendChild(dialog);
    dialog.showModal();
    frame.onload = function () {
      if (frame.contentDocument) frame.contentDocument.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !event.defaultPrevented) dialog.close();
      });
    };
  }

  function togglePane() {
    if (state.open) closePane();
    else toggleWorkspace();
  }

  function mountStagedLauncher(mountEl, opts) {
    if (!mountEl) return null;
    var bId = (opts && opts.bindingId) || "staged-import";
    function renderLauncher() {
      var qs = (opts && typeof opts.getQuestions === "function" ? opts.getQuestions() : []) || [];
      var count = qs.length;
      mountEl.innerHTML =
        '<div class="ct-cop-launch">' +
        '  <button type="button" class="ct-cop-launch__bar" data-launch-open="1">' +
        prismEmblemHtml("sm", "idle") +
        '    <span class="ct-cop-launch__hint">' +
        (count ? "Ask Copilot about these " + count + (count === 1 ? " question..." : " questions...") : "Ask Copilot to draft or check questions...") +
        "</span>" +
        "  </button>" +
        '  <div class="ct-cop-launch__pills">' +
        '    <button type="button" class="ct-cop-launch__pill" data-launch-prompt="Check if every answer key is correct">Check answers</button>' +
        '    <button type="button" class="ct-cop-launch__pill" data-launch-prompt="Remove all explanations">Remove explanations</button>' +
        '    <button type="button" class="ct-cop-launch__pill" data-launch-prompt="Clean up math formatting with KaTeX">Tidy math</button>' +
        "  </div>" +
        "</div>";
    }
    function bindStaged() {
      var c = opts && typeof opts.getContext === "function" ? opts.getContext() || {} : {};
      pushPageBinding({
        id: bId,
        mode: "staged",
        examName: c.exam_name || "Import preview",
        sectionName: c.section_name || c.default_section || "Section A",
        getQuestions: opts.getQuestions,
        setQuestions: opts.setQuestions,
        onAfterApply: function () {
          if (typeof opts.onAfterApply === "function") opts.onAfterApply();
          renderLauncher();
        },
      });
    }
    mountEl.addEventListener("click", function (e) {
      var pBtn = e.target.closest("[data-launch-prompt]");
      if (pBtn) { bindStaged(); openPane({ prompt: pBtn.getAttribute("data-launch-prompt") }); return; }
      if (e.target.closest("[data-launch-open]")) { bindStaged(); openPane(); }
    });
    renderLauncher();
    return {
      refresh: renderLauncher,
      unbind: function () { popPageBinding(bId); if (state.open) renderPane(false); },
    };
  }

  /* ---- Global Event Binding (Once Only, PJAX Safe) ---- */
  function bootGlobal() {
    if (initializedDom) return;
    initializedDom = true;
    loadSession();

    document.addEventListener("click", function (e) {
      if (!e.target || !e.target.closest) return;
      if (e.target.closest("#ctCopilotTopbarBtn, [data-ct-copilot-toggle]")) {
        e.preventDefault();
        togglePane();
        return;
      }
      var logoutEl = e.target.closest('a[href*="/logout"], form[action*="/logout"] button[type="submit"]');
      if (logoutEl) clearAllCopilotStorage();
    });

    document.addEventListener(
      "keydown",
      function (e) {
        if ((e.ctrlKey || e.metaKey) && (String(e.key || "").toLowerCase() === "j" || String(e.key || "").toLowerCase() === "k")) {
          if (document.getElementById("ctCopilotTopbarBtn")) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (String(e.key || "").toLowerCase() === "k") {
              if (!state.open) openPane();
              else if (inputEl) { try { inputEl.focus({ preventScroll: true }); } catch (err) {} }
            } else {
              togglePane();
            }
          }
          return;
        }
        if (e.key === "Escape" && state.open) {
          e.preventDefault();
          e.stopPropagation();
          if (state.slashOpen) { closeSlashMenu(); }
          else if (state.popOpen) { state.popOpen = false; renderPane(false); }
          else if (state.memOpen) { state.memOpen = false; renderMemoryDrawer(); }
          else if (state.histOpen) { state.histOpen = false; renderHistoryPanel(); }
          else closePane();
        }
      },
      true
    );

    var lastPath = window.location.pathname;
    document.addEventListener("ct:pjax:complete", function () {
      if (window.location.pathname !== lastPath) {
        lastPath = window.location.pathname;
        state.pageBindings = state.pageBindings.filter(function (b) { return b.route && b.route === lastPath; });
        state.welcomePageKey = "";
      }
      syncTopbarTriggers();
      if (state.open) {
        renderPane(false);
        if (!state.turns.length) loadWelcomePersonalization(false);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootGlobal);
  } else {
    bootGlobal();
  }

  var CTCopilot = {
    open: openPane,
    close: closePane,
    toggle: togglePane,
    isOpen: function () { return Boolean(state.open); },
    navigateFromCopilot: navigateFromCopilot,
    renderMarkdownSafe: renderMarkdownSafe,
    markdownToPlainText: markdownToPlainText,
    rasterizeSvgToPngDataUri: rasterizeSvgToPngDataUri,
    safeRelativeHref: safeRelativeHref,
    buildPrintableExamHtml: buildPrintableExamHtml,
    openPrintableExamWindow: openPrintableExamWindow,
    inferRouteContext: inferRouteContext,
    SLASH_COMMANDS: SLASH_COMMANDS,
    prismEmblemHtml: prismEmblemHtml,
    registerPageContext: function (binding) {
      if (binding) pushPageBinding(Object.assign({ route: window.location.pathname }, binding));
      else popPageBinding();
      if (state.open) renderPane(false);
    },
    clearPageContext: function (id) {
      popPageBinding(id);
      if (state.open) renderPane(false);
    },
  };

  window.CTCopilot = CTCopilot;
  window.CogniTaraAiCopilot = {
    resolveAnswerLetter: resolveAnswerLetter,
    applyOpsToStagedList: applyOpsToStagedList,
    mountStaged: mountStagedLauncher,
    openSavedModal: function (opts) {
      pushPageBinding({
        id: (opts && opts.id) || "live-section",
        route: window.location.pathname,
        mode: "live",
        examId: opts && opts.examId,
        sectionId: opts && opts.sectionId,
        sectionName: (opts && opts.sectionName) || "Section A",
        examName: (opts && opts.examName) || "",
        onApplied: opts && opts.onApplied,
      });
      openPane(opts && opts.prompt ? { prompt: opts.prompt } : undefined);
    },
  };
})(window, document);
