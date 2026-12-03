/* ==========================================================================
   CogniTara Global Agentic Copilot v3 (Offline Studio - All Admin & Teacher Pages)
   --------------------------------------------------------------------------
   - Gemini-inspired calm monochrome docked companion pane (420px / 680px wide,
     full-screen sheet on mobile) with bespoke 4-state animated Prism Star emblem.
   - General multi-turn chatbot + 13 live SQLite analytics/read tools + 14 safe
     confirmed write actions with Undo + cross-page & staged question diff edits.
   - Streams live tool progress via application/x-ndjson (plain JSON fallback).
   - Survives Admin PJAX swaps without duplicating listeners; persists session
     thread in sessionStorage; strictly escapes HTML before Markdown/KaTeX.
   - Backwards-compatible window.CogniTaraAiCopilot wrapper for exam_questions.html
     and import_exam.html.
   ========================================================================== */
(function (window, document) {
  "use strict";

  if (window.__CT_COPILOT_V3_BOOTED__) return;
  window.__CT_COPILOT_V3_BOOTED__ = true;

  var LETTERS = ["A", "B", "C", "D"];
  var LETTER_TO_FIELD = { A: "option1", B: "option2", C: "option3", D: "option4" };

  var ICONS = {
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    send: '<path d="M12 19V5"/><path d="M5 12l7-7 7 7"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
    close: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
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
  };

  function icoSvg(name, cls) {
    return (
      '<svg class="ct-cop-ico' +
      (cls ? " " + cls : "") +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[name] || "") +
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

  function prismEmblemHtml(size, state) {
    return (
      '<span class="ct-cop-emblem" data-size="' +
      (size || "md") +
      '" data-state="' +
      (state || "idle") +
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

  /* ---- XSS-Safe Markdown Renderer (escapes ALL HTML first, preserves $KaTeX$) ---- */
  function formatInlineMd(escapedLine) {
    var s = escapedLine;
    // Protect inline code spans first
    var codes = [];
    s = s.replace(/`([^`\n]+)`/g, function (_, inner) {
      var idx = codes.length;
      codes.push("<code>" + inner + "</code>");
      return "\u0000CODE" + idx + "\u0000";
    });
    // Protect $...$ math so * and _ inside LaTeX are never turned into italics
    var maths = [];
    s = s.replace(/\$\$[\s\S]+?\$\$|\$[^\n$]+\$/g, function (m) {
      var idx = maths.length;
      maths.push(m);
      return "\u0000MATH" + idx + "\u0000";
    });
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^\*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    s = s.replace(/\u0000MATH(\d+)\u0000/g, function (_, i) { return maths[Number(i)]; });
    s = s.replace(/\u0000CODE(\d+)\u0000/g, function (_, i) { return codes[Number(i)]; });
    return s;
  }

  /* ---- Table cell enrichment: status pills, muted blanks, numeric alignment ---- */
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
    // Extract fenced code blocks before escaping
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
      if (!trimmed) {
        i++;
        continue;
      }
      var bMatch = trimmed.match(/^\u0000BLOCK(\d+)\u0000$/);
      if (bMatch) {
        html.push(blocks[Number(bMatch[1])]);
        i++;
        continue;
      }
      // Headings
      var hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        var lvl = hMatch[1].length;
        html.push("<h" + lvl + ">" + formatInlineMd(escHtml(hMatch[2])) + "</h" + lvl + ">");
        i++;
        continue;
      }
      // Blockquote
      if (trimmed.indexOf("> ") === 0 || trimmed === ">") {
        var qLines = [];
        while (i < lines.length && lines[i].trim().indexOf(">") === 0) {
          qLines.push(formatInlineMd(escHtml(lines[i].trim().replace(/^>\s?/, ""))));
          i++;
        }
        html.push("<blockquote>" + qLines.join("<br>") + "</blockquote>");
        continue;
      }
      // Markdown Table
      if (
        trimmed.indexOf("|") !== -1 &&
        i + 1 < lines.length &&
        /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
      ) {
        var splitRow = function (r) {
          return r
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map(function (c) { return c.trim(); });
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
      // Unordered list
      if (/^[-*+]\s+/.test(trimmed)) {
        var uItems = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
          uItems.push("<li>" + formatInlineMd(escHtml(lines[i].trim().replace(/^[-*+]\s+/, ""))) + "</li>");
          i++;
        }
        html.push("<ul>" + uItems.join("") + "</ul>");
        continue;
      }
      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        var oItems = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          oItems.push("<li>" + formatInlineMd(escHtml(lines[i].trim().replace(/^\d+\.\s+/, ""))) + "</li>");
          i++;
        }
        html.push("<ol>" + oItems.join("") + "</ol>");
        continue;
      }
      // Paragraph
      var pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,3}\s+|[-*+]\s+|\d+\.\s+|>\s?|\u0000BLOCK\d+\u0000$)/.test(lines[i].trim())
      ) {
        if (
          lines[i].indexOf("|") !== -1 &&
          i + 1 < lines.length &&
          /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
        ) {
          break;
        }
        pLines.push(formatInlineMd(escHtml(lines[i].trim())));
        i++;
      }
      html.push("<p>" + pLines.join("<br>") + "</p>");
    }
    return html.join("");
  }

  /* ---- Lazy KaTeX loader so math renders on ANY Admin/Teacher page ---- */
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
          });
        } catch (e) {}
      }
    }

    if (typeof window.renderMathInElement === "function") {
      doRender();
      return;
    }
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
        if (LETTERS.indexOf(p.answer) !== -1) {
          t.answer = p.answer;
          t.answer_detected = true;
        }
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
    var nameParts = String(user || school).trim().split(/\s+/).filter(Boolean);
    var honorificRe = /^(dr|mr|mrs|ms|miss|prof|rev|engr|chief|pastor|alhaji|alhaja|mallam|sir|lady)\.?$/i;
    var first = (nameParts.length >= 2 && honorificRe.test(nameParts[0]))
      ? (nameParts[0] + " " + nameParts[1])
      : (nameParts[0] || school);
    return { role: role, user: user, firstName: first, school: school };
  }

  function inferRouteContext() {
    var path = (window.location && window.location.pathname) || "/";
    var ctx = { route: path, page_type: "general", exam_id: null, section_id: null, student_id: null, class_name: "" };
    var mSec = path.match(/\/exam_section\/(\d+)/);
    if (mSec) { ctx.page_type = "exam_questions"; ctx.section_id = Number(mSec[1]); }
    var mExRes = path.match(/\/exam\/(\d+)\/(?:results|analytics)/) || path.match(/\/exam_results\/(\d+)/);
    if (mExRes) { ctx.page_type = "exam_results"; ctx.exam_id = Number(mExRes[1]); }
    var mEx = path.match(/\/exam(?:_details|_preview)?\/(\d+)/);
    if (mEx && !ctx.exam_id) { ctx.exam_id = Number(mEx[1]); }
    var mStu = path.match(/\/student(?:_profile)?\/(\d+)/);
    if (mStu) { ctx.page_type = "student_profile"; ctx.student_id = Number(mStu[1]); }
    if (path.indexOf("pending_students") !== -1) ctx.page_type = "approvals";
    else if (path.indexOf("results") !== -1 || path.indexOf("analytics") !== -1) ctx.page_type = ctx.page_type === "general" ? "results" : ctx.page_type;
    else if (path.indexOf("import_exam") !== -1) ctx.page_type = "import_exam";
    else if (path.indexOf("warning_logs") !== -1 || path.indexOf("audit") !== -1) ctx.page_type = "logs";
    else if (path.indexOf("exams-management") !== -1) ctx.page_type = "exam_control";
    return ctx;
  }

  function getContextStarters(role, pageType, hasQuestions) {
    if (hasQuestions || pageType === "exam_questions" || pageType === "import_exam") {
      return [
        { ico: "shield", label: "Check if every answer key is correct", prompt: "Check if every answer key is correct" },
        { ico: "chart", label: "Which question is the hardest or unclear?", prompt: "Which question is the hardest or unclear?" },
        { ico: "edit", label: "Remove all explanations", prompt: "Remove all explanations" },
      ];
    }
    if (pageType === "results" || pageType === "exam_results") {
      return [
        { ico: "chart", label: "What is the most difficult question?", prompt: "What is the most difficult question?" },
        { ico: "spark", label: "Summarize student performance and weak spots", prompt: "Summarize student performance and weak spots" },
        { ico: "users", label: "Which students need extra help?", prompt: "Which students need extra help?" },
      ];
    }
    if (role === "admin") {
      return [
        { ico: "users", label: "Show pending approvals and active exams", prompt: "Show pending approvals and active exams" },
        { ico: "chart", label: "What were the hardest questions across exams?", prompt: "What were the hardest questions across exams?" },
        { ico: "shield", label: "Check recent warning and audit logs", prompt: "Check recent warning and audit logs" },
      ];
    }
    return [
      { ico: "chart", label: "Summarize my exam results and scores", prompt: "Summarize my exam results and scores" },
      { ico: "spark", label: "Which question did students miss most?", prompt: "Which question did students miss most?" },
      { ico: "edit", label: "Draft 5 practice questions on a topic", prompt: "Draft 5 practice questions on linear equations" },
    ];
  }

  /* ---- Global Singleton State ---- */
  var state = {
    open: false,
    wide: false,
    busy: false,
    emblemState: "idle",
    popOpen: false,
    turns: [],
    seq: 0,
    abortCtrl: null,
    pageBindings: [], // stack of { id, mode: 'live'|'staged', examId, sectionId, examName, sectionName, getQuestions, setQuestions, onApplied, onAfterApply }
    stagedUndoStack: [],
  };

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
    if (!id) {
      state.pageBindings = [];
      return;
    }
    state.pageBindings = state.pageBindings.filter(function (x) { return x.id !== String(id); });
  }

  function clearAllCopilotStorage() {
    try {
      var keys = [];
      for (var i = 0; i < window.sessionStorage.length; i++) {
        var k = window.sessionStorage.key(i);
        if (k && k.indexOf("ct-copilot-v3:") === 0) keys.push(k);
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
    return "ct-copilot-v3:" + meta.role + ":" + meta.user;
  }

  function saveSession() {
    try {
      var compact = state.turns.slice(-14).map(function (t) {
        return {
          id: t.id,
          prompt: t.prompt,
          status: t.status === "thinking" ? "stopped" : t.status,
          reply_markdown: t.reply_markdown || "",
          provider_label: t.provider_label || "",
          tool_trace: t.tool_trace || [],
          followups: t.followups || [],
          error: t.error || "",
          doneMsg: t.doneMsg || "",
          actions: (t.actions || []).map(function (a) {
            return {
              action_type: a.action_type,
              title: a.title,
              details: a.details,
              cautionary: a.cautionary,
              reversible: a.reversible,
              params: a.params,
              state: a.state,
              resultMsg: a.resultMsg,
              href: a.href,
            };
          }),
        };
      });
      window.sessionStorage.setItem(storageKey(), JSON.stringify({ wide: state.wide, turns: compact }));
    } catch (e) {}
  }

  function loadSession() {
    try {
      var raw = window.sessionStorage.getItem(storageKey());
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && typeof data === "object") {
        state.wide = Boolean(data.wide);
        if (Array.isArray(data.turns)) {
          state.turns = data.turns;
          state.seq = data.turns.reduce(function (m, t) { return Math.max(m, Number(t.id || 0)); }, 0);
        }
      }
    } catch (e) {}
  }

  function showToast(msg, tone) {
    if (window.CT && typeof window.CT.toast === "function") {
      window.CT.toast(msg, tone || "ok");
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
    }
    syncTopbarTriggers();
  }

  function ensureDom() {
    if (rootEl && document.body && document.body.contains(rootEl)) return;
    if (!document.body) return;

    rootEl = document.createElement("div");
    rootEl.id = "ctGlobalCopilotRoot";
    rootEl.className = "ct-cop-root";
    rootEl.setAttribute("data-open", "false");
    rootEl.setAttribute("data-docked", "true");
    rootEl.setAttribute("data-wide", state.wide ? "true" : "false");
    rootEl.innerHTML =
      '<div class="ct-cop-scrim" data-cop-act="close"></div>' +
      '<aside class="ct-cop-drawer" role="dialog" aria-modal="false" aria-label="CogniTara Copilot">' +
      '  <header class="ct-cop-dhead">' +
      '    <div class="ct-cop-dhead__brand">' +
      '      <span id="ctCopHeadEmblem">' + prismEmblemHtml("md", "idle") + "</span>" +
      '      <h2 class="ct-cop-dhead__title">Copilot</h2>' +
      '      <span class="ct-cop-dhead__ctx" id="ctCopCtxChip"></span>' +
      "    </div>" +
      '    <div class="ct-cop-dhead__actions">' +
      '      <button type="button" class="ct-cop-iconbtn" data-cop-act="new" title="New chat" aria-label="New chat">' + icoSvg("newChat", "ct-cop-ico--sm") + "</button>" +
      '      <button type="button" class="ct-cop-iconbtn ct-cop-iconbtn--wide" id="ctCopWideBtn" data-cop-act="wide" title="Expand panel" aria-label="Expand panel">' + icoSvg("expand", "ct-cop-ico--sm") + "</button>" +
      '      <button type="button" class="ct-cop-iconbtn" data-cop-act="close" title="Close (Esc)" aria-label="Close Copilot">' + icoSvg("close", "ct-cop-ico--sm") + "</button>" +
      "    </div>" +
      "  </header>" +
      '  <div class="ct-cop-scroll" id="ctCopScroll"></div>' +
      '  <div class="ct-cop-foot" id="ctCopFoot">' +
      '    <div id="ctCopPopHost"></div>' +
      '    <div class="ct-cop-capsule">' +
      '      <button type="button" class="ct-cop-plusbtn" data-cop-act="pop" title="Quick prompts & context" aria-label="Quick prompts">' + icoSvg("plus") + "</button>" +
      '      <textarea id="ctCopInput" class="ct-cop-composer__input" rows="1" placeholder="Ask Copilot anything..." aria-label="Message Copilot"></textarea>' +
      '      <button type="button" id="ctCopSendBtn" class="ct-cop-send" data-cop-act="send" aria-label="Send message">' + icoSvg("send") + "</button>" +
      "    </div>" +
      '    <p class="ct-cop-disclaimer">Copilot can make mistakes. Actions wait for your confirmation.</p>' +
      "  </div>" +
      "</aside>";
    document.body.appendChild(rootEl);

    scrollEl = rootEl.querySelector("#ctCopScroll");
    inputEl = rootEl.querySelector("#ctCopInput");

    inputEl.addEventListener("input", function () {
      autosizeInput();
      syncComposerButtons();
    });
    inputEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (!state.busy) sendPrompt(inputEl.value);
      }
    });

    rootEl.addEventListener("click", handleRootClick);
    rootEl.addEventListener("change", handleRootChange);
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
      sendBtn.disabled = !(inputEl && inputEl.value.trim());
      sendBtn.innerHTML = icoSvg("send");
    }
  }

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
        '<div class="ct-cop-audit">' +
          '<div class="ct-cop-audit__grid">' +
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
          parts.push(
            '<div class="ct-cop-flag"><div class="ct-cop-flag__top"><span class="ct-cop-qtag">Q' +
              escHtml(v.index) +
              "</span><span>" +
              lbl +
              '</span></div><div class="ct-cop-flag__note">' +
              escHtml(v.note || "") +
              "</div></div>"
          );
        });
        parts.push("</div>");
      }
      if (ok.length) {
        parts.push(
          '<details class="ct-cop-verified"><summary>Verified correct (' +
            ok.length +
            ')</summary><div class="ct-cop-verified__list">' +
            ok
              .map(function (v) {
                return '<div class="ct-cop-verified__row"><span class="ct-cop-qtag">Q' + escHtml(v.index) + "</span><span>" + escHtml(v.note || "Verified (" + v.current_answer + ")") + "</span></div>";
              })
              .join("") +
            "</div></details>"
        );
      }
      parts.push("</div>");
    }

    var ops = qp.ops || [];
    if (!ops.length) return parts.join("");

    if (turn.patchState === "applied") {
      parts.push(
        '<div class="ct-cop-done"><div class="ct-cop-done__left"><span class="ct-cop-done__dot">' +
          icoSvg("check", "ct-cop-ico--sm") +
          "</span><span>" +
          escHtml(turn.doneMsg || "Applied changes.") +
          "</span></div>" +
          (turn.patchUndo ? '<button type="button" class="ct-cop-btn" data-cop-act="undo-patch" data-turn="' + turn.id + '">' + icoSvg("undo", "ct-cop-ico--sm") + "Undo</button>" : "") +
          "</div>"
      );
      return parts.join("");
    }
    if (turn.patchState === "undone" || turn.patchState === "discarded") {
      parts.push('<div class="ct-cop-note"><span>' + escHtml(turn.patchState === "undone" ? "Changes undone." : "Changes discarded.") + "</span></div>");
      return parts.join("");
    }

    var sel = turn.selected || ops.map(function () { return true; });
    var selCount = sel.filter(Boolean).length;
    var targetTitle = (qp.exam_name ? qp.exam_name + " · " : "") + (qp.section_name || "Questions");
    parts.push(
      '<div class="ct-cop-card" role="group" aria-label="Proposed question changes">' +
        '<div class="ct-cop-card__head"><div><div class="ct-cop-card__title">' +
        ops.length +
        (ops.length === 1 ? " proposed change" : " proposed changes") +
        '</div><div class="ct-cop-card__sub">' +
        escHtml(targetTitle) +
        '</div></div><button type="button" class="ct-cop-card__toggle" data-cop-act="toggle-all" data-turn="' +
        turn.id +
        '">' +
        (selCount === ops.length ? "Clear all" : "Select all") +
        "</button></div>" +
        '<div class="ct-cop-card__list">'
    );
    ops.forEach(function (op, idx) {
      var on = sel[idx] !== false;
      var kindLbl = op.op === "remove" ? "Remove" : op.op === "add" ? "New" : op.category === "answer_fix" ? "Answer fix" : "Edit";
      var deltaHtml = "";
      if (op.op === "update" && op.patch) {
        var rows = [];
        if (op.patch.answer) {
          rows.push('<div class="ct-cop-delta__row"><span class="ct-cop-delta__key">Answer</span><span class="ct-cop-ans ct-cop-ans--new"><span class="ct-cop-ans__let">' + escHtml(op.patch.answer) + "</span></span></div>");
        }
        if (op.patch.question) {
          rows.push('<div class="ct-cop-delta__row"><span class="ct-cop-delta__key">Stem</span><span class="ct-cop-delta__add">' + escHtml(op.patch.question) + "</span></div>");
        }
        if (op.patch.explanation === "") {
          rows.push('<div class="ct-cop-delta__row"><span class="ct-cop-delta__key">Note</span><span class="ct-cop-delta__del">Explanation removed</span></div>');
        } else if (op.patch.explanation) {
          rows.push('<div class="ct-cop-delta__row"><span class="ct-cop-delta__key">Note</span><span class="ct-cop-delta__add">' + escHtml(op.patch.explanation) + "</span></div>");
        }
        if (rows.length) deltaHtml = '<div class="ct-cop-delta">' + rows.join("") + "</div>";
      } else if (op.op === "add" && op.question) {
        deltaHtml =
          '<div class="ct-cop-delta"><div class="ct-cop-delta__add">' +
          escHtml(op.question.question) +
          '</div><div class="ct-cop-delta__row"><span class="ct-cop-delta__key">Answer</span><span class="ct-cop-ans ct-cop-ans--new"><span class="ct-cop-ans__let">' +
          escHtml(op.question.answer || "A") +
          "</span></span></div></div>";
      }
      parts.push(
        '<label class="ct-cop-change" data-on="' +
          (on ? "true" : "false") +
          '"><input type="checkbox" class="ct-cop-check" data-cop-chk="' +
          turn.id +
          ":" +
          idx +
          '"' +
          (on ? " checked" : "") +
          '><span class="ct-cop-change__body"><span class="ct-cop-change__meta">' +
          (op.op !== "add" ? '<span class="ct-cop-qtag">Q' + escHtml(op.index) + "</span>" : "") +
          '<span class="ct-cop-kind">' +
          escHtml(kindLbl) +
          '</span></span><span class="ct-cop-change__reason">' +
          escHtml(op.reason || "") +
          "</span>" +
          deltaHtml +
          "</span></label>"
      );
    });
    parts.push(
      '</div><div class="ct-cop-card__foot"><span class="ct-cop-card__sel">' +
        selCount +
        " of " +
        ops.length +
        ' selected</span><div class="ct-cop-card__btns">' +
        '<button type="button" class="ct-cop-btn ct-cop-btn--ghost" data-cop-act="discard-patch" data-turn="' +
        turn.id +
        '">Discard</button>' +
        '<button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="apply-patch" data-turn="' +
        turn.id +
        '"' +
        (selCount === 0 || turn.patchState === "applying" ? " disabled" : "") +
        ">" +
        icoSvg("check", "ct-cop-ico--sm") +
        (turn.patchState === "applying" ? "Applying..." : "Apply " + selCount + (selCount === 1 ? " change" : " changes")) +
        "</button></div></div></div>"
    );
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
            '</span><a class="ct-cop-btn" href="' +
            escHtml(href) +
            '">Open ' +
            icoSvg("arrowRight", "ct-cop-ico--sm") +
            "</a></div></div>"
        );
        return;
      }
      if (a.state === "done") {
        var doneHref = safeRelativeHref(a.href);
        out.push(
          '<div class="ct-cop-action"><div class="ct-cop-action__done"><div class="ct-cop-action__done-left"><span class="ct-cop-done__dot">' +
            icoSvg("check", "ct-cop-ico--sm") +
            "</span><span>" +
            escHtml(a.resultMsg || "Done.") +
            "</span></div>" +
            '<div style="display:flex;gap:6px">' +
            (doneHref ? '<a class="ct-cop-btn" href="' + escHtml(doneHref) + '">Open</a>' : "") +
            (a.undo_payload ? '<button type="button" class="ct-cop-btn" data-cop-act="undo-action" data-turn="' + turn.id + '" data-aidx="' + idx + '">' + icoSvg("undo", "ct-cop-ico--sm") + "Undo</button>" : "") +
            "</div></div></div>"
        );
        return;
      }
      if (a.state === "undone" || a.state === "cancelled") {
        out.push(
          '<div class="ct-cop-note"><span>' +
            escHtml(a.state === "undone" ? a.resultMsg || "Action undone." : "Cancelled: " + a.title) +
            "</span></div>"
        );
        return;
      }
      out.push(
        '<div class="ct-cop-action" data-cautionary="' +
          (a.cautionary ? "true" : "false") +
          '"><div class="ct-cop-action__head"><h4 class="ct-cop-action__title">' +
          escHtml(a.title) +
          "</h4>" +
          (a.cautionary ? '<span class="ct-cop-action__tag">Cannot undo</span>' : "") +
          "</div>" +
          (a.details && a.details.length
            ? '<ul class="ct-cop-action__details">' +
              a.details.map(function (d) { return "<li>" + escHtml(d) + "</li>"; }).join("") +
              "</ul>"
            : "") +
          (a.errorMsg ? '<div class="ct-cop-note ct-cop-note--err">' + escHtml(a.errorMsg) + "</div>" : "") +
          '<div class="ct-cop-action__foot">' +
          '<button type="button" class="ct-cop-btn ct-cop-btn--ghost" data-cop-act="cancel-action" data-turn="' +
          turn.id +
          '" data-aidx="' +
          idx +
          '">Cancel</button>' +
          '<button type="button" class="ct-cop-btn ct-cop-btn--primary" data-cop-act="confirm-action" data-turn="' +
          turn.id +
          '" data-aidx="' +
          idx +
          '"' +
          (a.state === "running" ? " disabled" : "") +
          ">" +
          icoSvg("check", "ct-cop-ico--sm") +
          (a.state === "running" ? "Running..." : "Confirm") +
          "</button></div></div>"
      );
    });
    out.push("</div>");
    return out.join("");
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
      steps
        .map(function (lbl) {
          return '<li class="ct-cop-think__step" data-done="true"><span class="ct-cop-think__tick">' + icoSvg("check") + "</span><span>" + escHtml(lbl) + "</span></li>";
        })
        .join("") +
      '<li class="ct-cop-think__step" data-done="false"><span class="ct-cop-think__spin"></span><span class="ct-cop-status">' +
      escHtml(t.statusLabel || "Thinking...") +
      '</span></li></ol><div class="ct-cop-skel" aria-hidden="true"><span></span><span></span><span></span></div></div>'
    );
  }

  function renderTurnHtml(t, isLast, now) {
    var embState = t.status === "thinking" ? "thinking" : isLast && state.emblemState === "done" ? "done" : "idle";
    var parts = [];
    parts.push('<div class="ct-cop-turn" data-turn-id="' + t.id + '"' + motionAttr(_firstSeen, t.id, ENTER_WINDOW_MS, now, "data-enter") + ">");
    parts.push('<div class="ct-cop-user">' + escHtml(t.prompt) + "</div>");
    var revealAttr = t.status === "thinking" ? "" : motionAttr(_revealSeen, t.id, REVEAL_WINDOW_MS, now, "data-reveal");
    parts.push('<div class="ct-cop-ai"' + revealAttr + ">");
    parts.push(
      '<div class="ct-cop-ai__head">' +
        prismEmblemHtml("sm", embState) +
        '<span class="ct-cop-ai__who">Copilot</span>' +
        (t.provider_label ? '<span class="ct-cop-ai__src">' + escHtml(t.provider_label) + "</span>" : "") +
        "</div>"
    );
    if (t.status === "thinking") {
      parts.push(renderThinkingHtml(t));
    } else if (t.status === "stopped") {
      parts.push('<div class="ct-cop-note"><span>Stopped.</span></div>');
    } else if (t.status === "error") {
      parts.push(
        '<div class="ct-cop-note ct-cop-note--err"><span>' +
          escHtml(t.error || "Something went wrong.") +
          '</span><button type="button" class="ct-cop-btn" data-cop-prompt="' +
          escHtml(t.prompt) +
          '">Retry</button></div>'
      );
    } else {
      if (t.tool_trace && t.tool_trace.length) {
        parts.push(
          '<details class="ct-cop-trace"><summary>Checked ' +
            t.tool_trace.length +
            (t.tool_trace.length === 1 ? " live source" : " live sources") +
            '</summary><ul class="ct-cop-trace__list">' +
            t.tool_trace.map(function (tr) { return "<li>" + escHtml(tr.label || tr.tool) + "</li>"; }).join("") +
            "</ul></details>"
        );
      }
      if (t.reply_markdown) {
        parts.push('<div class="ct-cop-md">' + renderMarkdownSafe(t.reply_markdown) + "</div>");
      }
      parts.push(renderQuestionPatchHtml(t));
      parts.push(renderActionsHtml(t));
      if (isLast && t.followups && t.followups.length) {
        parts.push(
          '<div class="ct-cop-followups">' +
            t.followups
              .slice(0, 2)
              .map(function (f) {
                return '<button type="button" class="ct-cop-followup" data-cop-prompt="' + escHtml(f) + '">' + escHtml(f) + "</button>";
              })
              .join("") +
            "</div>"
        );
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

    var popHost = rootEl.querySelector("#ctCopPopHost");
    if (popHost) {
      if (state.popOpen) {
        var startersPop = getContextStarters(meta.role, ctx.page_type, Boolean(getActiveBinding()));
        popHost.innerHTML =
          '<div class="ct-cop-pop" role="menu">' +
          '<div class="ct-cop-pop__meta">Context: ' +
          escHtml(getContextChipLabel() || (meta.role === "admin" ? "Admin · " + meta.school : "Teacher · " + meta.school)) +
          "</div>" +
          startersPop
            .map(function (st) {
              return (
                '<button type="button" class="ct-cop-pop__item" data-cop-prompt="' +
                escHtml(st.prompt) +
                '">' +
                icoSvg(st.ico, "ct-cop-ico--sm") +
                "<span>" +
                escHtml(st.label) +
                "</span></button>"
              );
            })
            .join("") +
          "</div>";
      } else {
        popHost.innerHTML = "";
      }
    }

    if (state.open !== renderPane._wasOpen) {
      renderPane._wasOpen = state.open;
      if (state.open && !state.turns.length) scrollEl.__ctKey = null;
    }

    if (!state.turns.length) {
      var starters = getContextStarters(meta.role, ctx.page_type, Boolean(getActiveBinding()));
      var heroState = state.busy ? "thinking" : "idle";
      var greetWords = "What can I help with,".split(" ");
      var emptyHtml =
        '<div class="ct-cop-empty">' +
        '<div class="ct-cop-hero-orb" data-state="' + heroState + '">' +
        '<span class="ct-cop-hero-orb__ripple"></span><span class="ct-cop-hero-orb__ripple"></span>' +
        '<span class="ct-cop-hero-orb__disc">' + prismEmblemHtml("lg", heroState) + "</span></div>" +
        '<h3 class="ct-cop-greet">' +
        greetWords
          .map(function (w, wi) {
            return '<span class="ct-cop-greet__w" style="--i:' + wi + '">' + escHtml(w) + (wi < greetWords.length - 1 ? " " : "") + "</span>";
          })
          .join("") +
        '<span class="ct-cop-greet__name"><span class="ct-cop-greet__name-txt">' +
        escHtml(meta.firstName) +
        "?</span></span></h3>" +
        '<div class="ct-cop-starters">' +
        starters
          .map(function (st, si) {
            return (
              '<button type="button" class="ct-cop-starter" style="--i:' + si + '" data-cop-prompt="' +
              escHtml(st.prompt) +
              '"><span class="ct-cop-starter__ico">' +
              icoSvg(st.ico) +
              "</span><span>" +
              escHtml(st.label) +
              '</span><span class="ct-cop-starter__go">' +
              icoSvg("arrowRight", "ct-cop-ico--sm") +
              "</span></button>"
            );
          })
          .join("") +
        "</div>" +
        "</div>";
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
        ensureKatexAndRender(fresh);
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

  async function sendPrompt(rawText) {
    var clean = String(rawText || "").trim();
    if (!clean || state.busy) return;

    state.popOpen = false;
    if (inputEl) {
      inputEl.value = "";
      autosizeInput();
    }

    var turnId = ++state.seq;
    var history = state.turns
      .filter(function (t) { return t.status === "ready"; })
      .slice(-5)
      .reduce(function (acc, t) {
        acc.push({ role: "user", content: t.prompt });
        if (t.reply_markdown) acc.push({ role: "assistant", content: t.reply_markdown });
        return acc;
      }, []);

    var turn = {
      id: turnId,
      prompt: clean,
      status: "thinking",
      statusLabel: "Thinking...",
      steps: [],
      reply_markdown: "",
      provider_label: "",
      tool_trace: [],
      question_patch: null,
      selected: [],
      patchState: "pending",
      actions: [],
      followups: [],
      error: "",
    };
    state.turns.push(turn);
    state.busy = true;
    state.emblemState = "thinking";
    renderPane(true);

    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    state.abortCtrl = ctrl;

    try {
      var res = await window.fetch("/api/copilot/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson, application/json",
        },
        signal: ctrl ? ctrl.signal : undefined,
        body: JSON.stringify({
          message: clean,
          history: history,
          page_context: getActiveContextPayload(),
        }),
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
            try {
              ev = JSON.parse(s);
            } catch (pe) {
              continue;
            }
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
          try {
            lastEv = JSON.parse(buf.trim());
          } catch (e) {}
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
      turn.provider_label = finalPayload.provider_label || "";
      turn.tool_trace = finalPayload.tool_trace || [];
      turn.followups = (finalPayload.followups || []).slice(0, 2);
      turn.actions = (finalPayload.proposed_actions || []).map(function (a) {
        return Object.assign({ state: "pending" }, a);
      });
      if (finalPayload.question_patch) {
        turn.question_patch = finalPayload.question_patch;
        turn.selected = (finalPayload.question_patch.ops || []).map(function () { return true; });
      }
      state.emblemState = "done";
      setTimeout(function () {
        if (!state.busy) {
          state.emblemState = "idle";
          syncTopbarTriggers();
        }
      }, 480);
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

  async function runConfirmedAction(turn, aIdx, isUndo) {
    var action = turn && turn.actions && turn.actions[aIdx];
    if (!action) return;
    action.state = "running";
    action.errorMsg = "";
    renderPane(false);
    try {
      var res = await window.fetch("/api/copilot/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action_type: action.action_type,
          params: isUndo ? {} : action.params || {},
          undo: Boolean(isUndo),
          undo_payload: isUndo ? action.undo_payload || {} : {},
        }),
      });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) {
        throw new Error((data && data.message) || "Action failed.");
      }
      if (isUndo) {
        action.state = "undone";
        action.resultMsg = data.message || "Action undone.";
        action.undo_payload = null;
      } else {
        action.state = "done";
        action.resultMsg = data.message || "Done.";
        action.undo_payload = data.undo_payload || null;
        if (data.href) action.href = safeRelativeHref(data.href) || "";
      }
      showToast(action.resultMsg, "ok");
      saveSession();
      renderPane(false);
      // Soft refresh active admin page via PJAX if available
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
    if (!qp) return;
    var b = getActiveBinding();

    if (qp.target_mode === "staged" && b && b.mode === "staged" && typeof b.getQuestions === "function" && typeof b.setQuestions === "function") {
      if (isUndo) {
        var prevList = state.stagedUndoStack.pop();
        if (prevList) {
          b.setQuestions(prevList);
          if (typeof b.onAfterApply === "function") b.onAfterApply();
          turn.patchState = "undone";
          turn.patchUndo = null;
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
      showToast(turn.doneMsg, "ok");
      renderPane(false);
      return;
    }

    // Live saved section (works both on exam_questions page AND cross-page!)
    var secId = qp.target_section_id || (b && b.sectionId);
    if (!secId) {
      showToast("No target exam section found.", "bad");
      return;
    }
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
          if (op.op === "update" && op.id) {
            updates.push({ id: Number(op.id), patch: op.patch || {} });
          } else if (op.op === "remove" && op.id) {
            removeIds.push(Number(op.id));
          } else if (op.op === "add" && op.question) {
            additions.push(op.question);
          }
        });
        if (!updates.length && !removeIds.length && !additions.length) {
          throw new Error("No applicable question changes were selected.");
        }
        bodyPayload = {
          updates: updates,
          remove_ids: removeIds,
          additions: additions,
        };
      }
      var res = await window.fetch("/teacher/exam_section/" + secId + "/apply_ai_ops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) {
        throw new Error((data && data.message) || "Could not save question changes.");
      }
      if (isUndo) {
        turn.patchState = "undone";
        turn.patchUndo = null;
        turn.doneMsg = "Changes undone.";
      } else {
        turn.patchState = "applied";
        turn.patchUndo = data.undo_payload || null;
        var scParts = [];
        if (data.updated) scParts.push(data.updated + " updated");
        if (data.removed) scParts.push(data.removed + " removed");
        if (data.added) scParts.push(data.added + " added");
        turn.doneMsg = data.message || (scParts.length ? "Saved: " + scParts.join(", ") + "." : "Saved changes.");
      }
      showToast(turn.doneMsg, "ok");
      renderPane(false);

      // Sync live DOM if currently viewing this exact section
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

  function handleRootClick(e) {
    var promptBtn = e.target.closest("[data-cop-prompt]");
    if (promptBtn) {
      e.preventDefault();
      sendPrompt(promptBtn.getAttribute("data-cop-prompt"));
      return;
    }
    var actEl = e.target.closest("[data-cop-act]");
    if (!actEl) {
      if (state.popOpen && !e.target.closest(".ct-cop-pop")) {
        state.popOpen = false;
        renderPane(false);
      }
      return;
    }
    var act = actEl.getAttribute("data-cop-act");
    var turnId = actEl.getAttribute("data-turn");
    var aIdx = Number(actEl.getAttribute("data-aidx") || 0);

    if (act === "close") closePane();
    else if (act === "new") {
      if (state.abortCtrl) { try { state.abortCtrl.abort(); } catch (err) {} }
      state.turns = [];
      state.busy = false;
      state.popOpen = false;
      state.emblemState = "idle";
      saveSession();
      renderPane(false);
      if (inputEl) { try { inputEl.focus(); } catch (err) {} }
    } else if (act === "wide") {
      state.wide = !state.wide;
      saveSession();
      renderPane(false);
    } else if (act === "pop") {
      state.popOpen = !state.popOpen;
      renderPane(false);
    } else if (act === "send") {
      sendPrompt(inputEl ? inputEl.value : "");
    } else if (act === "stop") {
      if (state.abortCtrl) { try { state.abortCtrl.abort(); } catch (err) {} }
    } else if (act === "confirm-action") {
      runConfirmedAction(findTurn(turnId), aIdx, false);
    } else if (act === "undo-action") {
      runConfirmedAction(findTurn(turnId), aIdx, true);
    } else if (act === "cancel-action") {
      var tCancel = findTurn(turnId);
      if (tCancel && tCancel.actions && tCancel.actions[aIdx]) {
        tCancel.actions[aIdx].state = "cancelled";
        saveSession();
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
        renderPane(false);
      }
    }
  }

  function handleRootChange(e) {
    var chk = e.target.closest("[data-cop-chk]");
    if (!chk) return;
    var parts = String(chk.getAttribute("data-cop-chk") || "").split(":");
    var t = findTurn(parts[0]);
    var idx = Number(parts[1]);
    if (t && t.selected && idx >= 0 && idx < t.selected.length) {
      t.selected[idx] = Boolean(chk.checked);
      renderPane(false);
    }
  }

  function openPane(opts) {
    ensureDom();
    state.open = true;
    state.popOpen = false;
    renderPane(false);
    if (opts && opts.prompt) {
      sendPrompt(opts.prompt);
    } else if (inputEl) {
      setTimeout(function () {
        try { inputEl.focus({ preventScroll: true }); } catch (e) {}
      }, 60);
    }
  }

  function closePane() {
    state.open = false;
    state.popOpen = false;
    syncBodyDockClasses();
  }

  function togglePane() {
    if (state.open) closePane();
    else openPane();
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
      if (pBtn) {
        bindStaged();
        openPane({ prompt: pBtn.getAttribute("data-launch-prompt") });
        return;
      }
      if (e.target.closest("[data-launch-open]")) {
        bindStaged();
        openPane();
      }
    });
    renderLauncher();
    return {
      refresh: renderLauncher,
      unbind: function () {
        popPageBinding(bId);
        if (state.open) renderPane(false);
      },
    };
  }

  /* ---- Global Event Binding (Once Only, PJAX Safe) ---- */
  function bootGlobal() {
    if (initializedDom) return;
    initializedDom = true;
    loadSession();

    // Delegate click on topbar trigger button and logout cleanup (survives PJAX or dynamic rerenders)
    document.addEventListener("click", function (e) {
      if (!e.target || !e.target.closest) return;
      if (e.target.closest("#ctCopilotTopbarBtn, [data-ct-copilot-toggle]")) {
        e.preventDefault();
        togglePane();
        return;
      }
      var logoutEl = e.target.closest('a[href*="/logout"], form[action*="/logout"] button[type="submit"]');
      if (logoutEl) {
        clearAllCopilotStorage();
      }
    });

    // Global keyboard shortcuts: Ctrl+J / Cmd+J toggle, capture-phase Esc closes Copilot without closing Bootstrap modals
    document.addEventListener(
      "keydown",
      function (e) {
        if ((e.ctrlKey || e.metaKey) && String(e.key || "").toLowerCase() === "j") {
          if (document.getElementById("ctCopilotTopbarBtn")) {
            e.preventDefault();
            togglePane();
          }
          return;
        }
        if (e.key === "Escape" && state.open) {
          e.preventDefault();
          e.stopPropagation();
          closePane();
        }
      },
      true
    );

    // Sync context cleanly on Admin PJAX route swaps without racing against inline scripts
    var lastPath = window.location.pathname;
    document.addEventListener("ct:pjax:complete", function () {
      if (window.location.pathname !== lastPath) {
        lastPath = window.location.pathname;
        state.pageBindings = state.pageBindings.filter(function (b) {
          return b.route && b.route === lastPath;
        });
      }
      syncTopbarTriggers();
      if (state.open) renderPane(false);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootGlobal);
  } else {
    bootGlobal();
  }

  /* ---- Public Global API + Backwards-Compatible Legacy Wrapper ---- */
  var CTCopilot = {
    open: openPane,
    close: closePane,
    toggle: togglePane,
    renderMarkdownSafe: renderMarkdownSafe,
    safeRelativeHref: safeRelativeHref,
    prismEmblemHtml: prismEmblemHtml,
    registerPageContext: function (binding) {
      if (binding) {
        pushPageBinding(Object.assign({ route: window.location.pathname }, binding));
      } else {
        popPageBinding();
      }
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
