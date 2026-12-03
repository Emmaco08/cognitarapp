/**
 * CogniTara Offline Studio - AI Question Copilot v2 (Companion Pane)
 *
 * A Microsoft Copilot style companion pane for:
 *   1. Staged document imports (Section Smart Import modal & Bulk Import Exam page)
 *   2. Live saved exam sections (/teacher/exam_section/<id>/questions)
 *
 * The pane docks on the right so the teacher keeps seeing the questions,
 * keeps a multi-turn conversation, shows every proposed change as a
 * reviewable card and offers one-click Undo right inside the thread.
 * Backend contracts are unchanged:
 *   POST /teacher/api/ai_copilot_questions
 *   GET  /teacher/exam_section/<id>/questions_json
 *   POST /teacher/exam_section/<id>/apply_ai_ops
 */
(function (global) {
  "use strict";

  // ---------------------------------------------------------------------------
  // Icons (24px grid, stroke based, shared path data with the Cloud Portal)
  // ---------------------------------------------------------------------------
  var ICONS = {
    sparkle: '<path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9L12 3z"/><path d="M19 3l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z"/>',
    arrowUp: '<path d="M12 19V5"/><path d="M5 12l7-7 7 7"/>',
    arrowRight: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
    x: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
    compose: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 5-5"/>',
    xCircle: '<circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6"/><path d="M9 9l6 6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.2a2.5 2.5 0 0 1 4.9.6c0 1.7-2.5 2.2-2.5 3.7"/><path d="M12 17h.01"/>',
    shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
    eraser: '<path d="M4 6h16"/><path d="M4 12h10"/><path d="M4 18h7"/><path d="M15.5 16.5l4 4"/><path d="M19.5 16.5l-4 4"/>',
    sigma: '<path d="M18 5H6l6 7-6 7h12"/>',
    plusSquare: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8"/><path d="M8 12h8"/>',
    wand: '<path d="M15 4V2"/><path d="M15 10V8"/><path d="M11 6h2"/><path d="M17 6h2"/><path d="M3 21l11-11"/>',
    shuffle: '<path d="M16 3h5v5"/><path d="M4 20L21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/>',
    trash: '<path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9"/><path d="M17 6l3 3"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z"/><path d="M8 7h7"/>',
    flask: '<path d="M9 3h6"/><path d="M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/><path d="M7 15h10"/>',
    type: '<path d="M4 7V5h16v2"/><path d="M12 5v14"/><path d="M9 19h6"/>',
    list: '<path d="M9 6h11"/><path d="M9 12h11"/><path d="M9 18h11"/><path d="M4 6h.01"/><path d="M4 12h.01"/><path d="M4 18h.01"/>',
    chevDown: '<path d="M6 9l6 6 6-6"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
  };

  function ico(name, cls) {
    return (
      '<svg class="ct-cop-ico' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[name] || ICONS.sparkle) +
      "</svg>"
    );
  }

  // ---------------------------------------------------------------------------
  // Prompt library
  // ---------------------------------------------------------------------------
  var STARTERS_WITH_QUESTIONS = [
    { icon: "shield", title: "Check every answer", sub: "Find and fix wrong answer keys", prompt: "Check if every answer is correct and fix any wrong answers" },
    { icon: "eraser", title: "Remove all explanations", sub: "Instant, no internet needed", prompt: "Remove all explanations" },
    { icon: "sigma", title: "Tidy up the math", sub: "Clean KaTeX for every formula", prompt: "Format all math and science formulas using clean KaTeX LaTeX" },
    { icon: "plusSquare", title: "Write 3 more like these", sub: "Same topic and difficulty", prompt: "Add 3 similar multiple-choice questions matching this exam topic and difficulty" }
  ];

  var STARTERS_EMPTY = [
    { icon: "sigma", title: "5 Mathematics questions", sub: "With KaTeX formulas and explanations", prompt: "Add 5 multiple-choice Mathematics questions with KaTeX formulas and brief explanations" },
    { icon: "flask", title: "5 Science questions", sub: "Clear options and correct answers", prompt: "Add 5 multiple-choice Science questions with clear options and correct answers" },
    { icon: "book", title: "5 English questions", sub: "Grammar with clear options", prompt: "Add 5 multiple-choice English Grammar questions with clear options and correct answers" },
    { icon: "type", title: "Questions on any topic", sub: "Type the topic and class level", template: "Write 5 multiple-choice questions on " }
  ];

  var MENU_WITH_QUESTIONS = [
    { icon: "shield", label: "Check every answer", prompt: "Check if every answer is correct and fix any wrong answers", hint: "Free AI" },
    { icon: "eraser", label: "Remove all explanations", prompt: "Remove all explanations", hint: "Instant" },
    { icon: "sigma", label: "Tidy up the math", prompt: "Format all math and science formulas using clean KaTeX LaTeX", hint: "Free AI" },
    { icon: "wand", label: "Improve weak options", prompt: "Improve weak distractors and polish question wording", hint: "Free AI" },
    { icon: "shuffle", label: "Shuffle options", prompt: "Shuffle options", hint: "Instant" },
    { icon: "plusSquare", label: "Write 3 more like these", prompt: "Add 3 similar multiple-choice questions matching this exam topic and difficulty", hint: "Free AI" },
    { icon: "trash", label: "Remove a question...", template: "Remove question ", hint: "Type number" },
    { icon: "key", label: "Change an answer...", template: "Set question 1 answer to ", hint: "Type letter" }
  ];

  var FOLLOWUPS = [
    { label: "Check every answer", prompt: "Check if every answer is correct and fix any wrong answers" },
    { label: "Remove explanations", prompt: "Remove all explanations" },
    { label: "Tidy up the math", prompt: "Format all math and science formulas using clean KaTeX LaTeX" },
    { label: "Write 3 more", prompt: "Add 3 similar multiple-choice questions matching this exam topic and difficulty" },
    { label: "Shuffle options", prompt: "Shuffle options" }
  ];

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function getCsrfToken() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") || "" : "";
  }

  function toast(msg, kind) {
    if (global.CT && typeof global.CT.toast === "function") {
      global.CT.toast(msg, kind || "ok");
    }
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escMath(s) {
    var normalized = String(s == null ? "" : s).replace(
      /\\\\(frac|dfrac|tfrac|sqrt|ce|times|div|pm|mp|cdot|sum|int|lim|sin|cos|tan|sec|csc|cot|log|ln|pi|theta|alpha|beta|gamma|delta|lambda|mu|sigma|omega|infty|le|leq|ge|geq|ne|neq|approx|equiv|rightarrow|leftarrow|leftrightarrow|to|left|right|text|mathbf|mathrm|vec|hat|bar|overline|underline|binom|begin|end|matrix|pmatrix|bmatrix|vmatrix|cases|quad|qquad|circ|angle|triangle|perp|parallel)/g,
      "\\$1"
    );
    return esc(normalized);
  }

  function truncate(s, maxLen) {
    var str = String(s == null ? "" : s).trim();
    if (str.length <= maxLen) return str;
    return str.slice(0, maxLen - 1).trim() + "...";
  }

  function plural(n, one, many) {
    return n + " " + (n === 1 ? one : many);
  }

  function renderMath(el) {
    if (!el) return;
    if (global.CogniTaraDocImporter && typeof global.CogniTaraDocImporter.renderMath === "function") {
      global.CogniTaraDocImporter.renderMath(el);
      return;
    }
    if (typeof global.renderMathInElement === "function") {
      try {
        global.renderMathInElement(el, {
          delimiters: [
            { left: "$$", right: "$$", display: true },
            { left: "$", right: "$", display: false },
            { left: "\\(", right: "\\)", display: false },
            { left: "\\[", right: "\\]", display: true }
          ],
          throwOnError: false
        });
      } catch (e) {}
    }
  }

  function resolveAnswerLetter(rawAnswer, o1, o2, o3, o4) {
    var s = String(rawAnswer == null ? "" : rawAnswer).trim();
    if (!s) return "A";
    var pairs = [
      ["A", o1 || ""],
      ["B", o2 || ""],
      ["C", o3 || ""],
      ["D", o4 || ""]
    ];
    for (var i = 0; i < pairs.length; i++) {
      if (pairs[i][1] && s === String(pairs[i][1]).trim()) return pairs[i][0];
    }
    var low = s.toLowerCase();
    for (var j = 0; j < pairs.length; j++) {
      if (pairs[j][1] && low === String(pairs[j][1]).trim().toLowerCase()) return pairs[j][0];
    }
    var up = s.toUpperCase().replace(/^(?:OPTION|OPT)\s+/, "").trim();
    if (up === "A" || up === "B" || up === "C" || up === "D") return up;
    if (up === "1") return "A";
    if (up === "2") return "B";
    if (up === "3") return "C";
    if (up === "4") return "D";
    return "A";
  }

  function getOptionText(q, letter) {
    if (!q) return "";
    if (letter === "A") return q.option1 || "";
    if (letter === "B") return q.option2 || "";
    if (letter === "C") return q.option3 || "";
    return q.option4 || "";
  }

  function kindMeta(category, op) {
    if (op === "remove" || category === "remove") return { label: "Remove", kind: "remove" };
    if (op === "add" || category === "add") return { label: "New question", kind: "add" };
    if (category === "answer_fix") return { label: "Answer fix", kind: "answer" };
    if (category === "math") return { label: "Math", kind: "math" };
    if (category === "cleanup") return { label: "Cleanup", kind: "cleanup" };
    return { label: "Edit", kind: "edit" };
  }

  function buildNormalizedQuestions(list, defaultSection) {
    return (list || []).map(function (q, idx) {
      return {
        index: idx + 1,
        id: q.id !== undefined ? q.id : null,
        section: String(q.section || q.section_name || defaultSection || "Section A").trim() || "Section A",
        question: String(q.question || "").trim(),
        option1: String(q.option1 || "").trim(),
        option2: String(q.option2 || "").trim(),
        option3: String(q.option3 || "").trim(),
        option4: String(q.option4 || "").trim(),
        answer: resolveAnswerLetter(q.answer, q.option1, q.option2, q.option3, q.option4),
        explanation: String(q.explanation || "").trim(),
        mandatory: Boolean(q.mandatory),
        has_image: Boolean(q.has_image || q.image_data || q.image)
      };
    });
  }

  function applyOpsToStagedList(current, ops, selectedMap, defaultSection) {
    var next = (current || []).map(function (q) {
      return Object.assign({}, q);
    });
    var removedIdx = {};
    var additions = [];
    var updated = 0;

    (ops || []).forEach(function (op, pos) {
      if (!selectedMap[pos]) return;
      if (op.op === "remove") {
        var rmIdx = Number(op.index) - 1;
        if (rmIdx >= 0 && rmIdx < next.length) {
          removedIdx[rmIdx] = true;
        }
      } else if (op.op === "update") {
        var uIdx = Number(op.index) - 1;
        if (uIdx < 0 || uIdx >= next.length || removedIdx[uIdx]) return;
        var t = Object.assign({}, next[uIdx]);
        var p = op.patch || {};
        if (typeof p.section === "string" && p.section.trim()) t.section = p.section.trim();
        if (typeof p.question === "string" && p.question.trim()) t.question = p.question.trim();
        if (typeof p.option1 === "string" && p.option1.trim()) t.option1 = p.option1.trim();
        if (typeof p.option2 === "string" && p.option2.trim()) t.option2 = p.option2.trim();
        if (p.option3 !== undefined) t.option3 = String(p.option3).trim();
        if (p.option4 !== undefined) t.option4 = String(p.option4).trim();
        if (p.answer === "A" || p.answer === "B" || p.answer === "C" || p.answer === "D") {
          t.answer = p.answer;
          t.answer_detected = true;
        }
        if (p.explanation !== undefined) t.explanation = String(p.explanation).trim();
        if (p.mandatory !== undefined) t.mandatory = Boolean(p.mandatory);
        // Diagram image_data is always preserved untouched.
        next[uIdx] = t;
        updated++;
      } else if (op.op === "add" && op.question) {
        var nq = op.question;
        if (nq.question && nq.option1 && nq.option2) {
          additions.push({
            section: String(nq.section || defaultSection || "Section A").trim() || "Section A",
            question: String(nq.question || "").trim(),
            option1: String(nq.option1 || "").trim(),
            option2: String(nq.option2 || "").trim(),
            option3: String(nq.option3 || "").trim(),
            option4: String(nq.option4 || "").trim(),
            answer: resolveAnswerLetter(nq.answer, nq.option1, nq.option2, nq.option3, nq.option4),
            answer_detected: true,
            explanation: String(nq.explanation || "").trim(),
            mandatory: Boolean(nq.mandatory),
            image_data: ""
          });
        }
      }
    });

    var filtered = next.filter(function (_, idx) {
      return !removedIdx[idx];
    });
    return {
      nextQuestions: filtered.concat(additions),
      counts: {
        updated: updated,
        removed: Object.keys(removedIdx).length,
        added: additions.length
      }
    };
  }

  function countsSentence(counts) {
    var parts = [];
    if (counts && counts.updated) parts.push(counts.updated + " updated");
    if (counts && counts.removed) parts.push(counts.removed + " removed");
    if (counts && counts.added) parts.push(counts.added + " added");
    return parts.join(", ");
  }

  async function callBackendCopilot(prompt, normalizedQuestions, context, signal) {
    var res = await fetch("/teacher/api/ai_copilot_questions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": getCsrfToken()
      },
      body: JSON.stringify({
        prompt: prompt,
        questions: normalizedQuestions,
        context: context || {}
      }),
      signal: signal
    });
    var data = await res.json().catch(function () {
      return null;
    });
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && (data.message || data.error)) || "Could not run AI Copilot right now.");
    }
    return data;
  }

  // ---------------------------------------------------------------------------
  // Turn rendering (assistant reply blocks)
  // ---------------------------------------------------------------------------
  function engineLabel(response) {
    if (!response) return "";
    if (response.mode === "local") return "Instant \u00b7 free";
    return response.provider_label || response.provider || "Free AI";
  }

  function renderAudit(turn) {
    var response = turn.response;
    var verifs = (response && response.verifications) || [];
    if (!verifs.length) return "";
    var stats = response.stats || {};
    var correct = verifs.filter(function (v) { return v.status === "correct"; });
    var wrong = verifs.filter(function (v) { return v.status === "wrong"; });
    var unclear = verifs.filter(function (v) { return v.status !== "correct" && v.status !== "wrong"; });
    var nCorrect = stats.verified_correct != null ? stats.verified_correct : correct.length;
    var nWrong = stats.flagged_wrong != null ? stats.flagged_wrong : wrong.length;
    var nUnclear = stats.ambiguous != null ? stats.ambiguous : unclear.length;

    function stat(tone, n, label, icon) {
      return (
        '<div class="ct-cop-audit__stat" data-tone="' + tone + '" data-zero="' + (n ? "false" : "true") + '">' +
        '<span class="ct-cop-audit__num">' + ico(icon, "ct-cop-ico--sm") + n + "</span>" +
        '<span class="ct-cop-audit__label">' + label + "</span></div>"
      );
    }

    var flagged = wrong.concat(unclear);
    var flagsHtml = flagged.length
      ? '<div class="ct-cop-flags">' +
        flagged
          .map(function (v) {
            var isWrong = v.status === "wrong";
            return (
              '<div class="ct-cop-flag" data-status="' + (isWrong ? "wrong" : "unclear") + '">' +
              ico(isWrong ? "xCircle" : "help") +
              "<div>" +
              '<div class="ct-cop-flag__top"><span class="ct-cop-qtag">Q' + esc(v.index) + "</span>" +
              (isWrong
                ? "Marked " + esc(v.current_answer) + ", should be " + esc(v.suggested_answer)
                : "Please double check (" + esc(v.current_answer) + ")") +
              "</div>" +
              (v.note ? "<div>" + escMath(v.note) + "</div>" : "") +
              "</div></div>"
            );
          })
          .join("") +
        "</div>"
      : "";

    var key = "verified-" + turn.id;
    var verifiedHtml = correct.length
      ? '<details class="ct-cop-verified" data-key="' + key + '"' + (turn.openKeys && turn.openKeys[key] ? " open" : "") + ">" +
        "<summary>" + ico("checkCircle", "ct-cop-ico--sm") + "Verified correct (" + correct.length + ")" + ico("chevDown", "ct-cop-ico--sm ct-cop-chev") + "</summary>" +
        '<div class="ct-cop-verified__list">' +
        correct
          .map(function (v) {
            return '<div class="ct-cop-verified__row"><span class="ct-cop-qtag">Q' + esc(v.index) + "</span><span>" + escMath(v.note || ("Answer " + v.current_answer + " is correct")) + "</span></div>";
          })
          .join("") +
        "</div></details>"
      : "";

    return (
      '<div class="ct-cop-audit">' +
      stat("correct", nCorrect, "Correct", "checkCircle") +
      stat("wrong", nWrong, "Wrong", "xCircle") +
      stat("unclear", nUnclear, "Unclear", "help") +
      "</div>" +
      flagsHtml +
      verifiedHtml
    );
  }

  function renderChange(op, pos, turn, locked) {
    var byIdx = turn.byIdx || {};
    var on = !!turn.selected[pos];
    var meta = kindMeta(op.category, op.op);
    var head =
      '<div class="ct-cop-change__meta">' +
      (op.op !== "add" ? '<span class="ct-cop-qtag">Q' + esc(op.index) + "</span>" : "") +
      '<span class="ct-cop-kind" data-kind="' + meta.kind + '">' + meta.label + "</span></div>" +
      (op.reason ? '<div class="ct-cop-change__reason">' + escMath(op.reason) + "</div>" : "");
    var delta = "";

    if (op.op === "remove") {
      var rmT = byIdx[op.index];
      if (rmT) {
        delta =
          '<div class="ct-cop-delta"><div class="ct-cop-delta__row" data-kind="before"><span class="ct-cop-delta__label">Delete</span><span class="ct-cop-delta__val">' +
          escMath(truncate(rmT.question, 170)) +
          "</span></div></div>";
      }
    } else if (op.op === "add" && op.question) {
      var nq = op.question;
      var opts = [["A", nq.option1], ["B", nq.option2], ["C", nq.option3], ["D", nq.option4]];
      delta =
        '<div class="ct-cop-delta">' +
        '<div class="ct-cop-delta__row" data-kind="after"><span class="ct-cop-delta__label">New</span><span class="ct-cop-delta__val">' + escMath(nq.question) + "</span></div>" +
        '<div class="ct-cop-optgrid">' +
        opts
          .filter(function (pair) { return Boolean(pair[1]); })
          .map(function (pair) {
            return '<div class="ct-cop-optgrid__row" data-correct="' + (nq.answer === pair[0] ? "true" : "false") + '"><b>' + pair[0] + "</b><span>" + escMath(pair[1]) + "</span>" + (nq.answer === pair[0] ? ico("check", "ct-cop-ico--sm") : "") + "</div>";
          })
          .join("") +
        "</div>" +
        (nq.explanation ? '<div class="ct-cop-ai__hint">' + escMath(truncate(nq.explanation, 220)) + "</div>" : "") +
        "</div>";
    } else {
      var t = byIdx[op.index];
      var p = op.patch || {};
      var rows = [];
      if (p.answer && t && p.answer !== t.answer) {
        var nextTxt =
          (p.answer === "A" ? p.option1 : p.answer === "B" ? p.option2 : p.answer === "C" ? p.option3 : p.option4) ||
          getOptionText(t, p.answer);
        rows.push(
          '<div class="ct-cop-delta__row"><span class="ct-cop-delta__label">Answer</span><span class="ct-cop-ans">' +
            '<span class="ct-cop-ans__opt" data-kind="before"><b>' + esc(t.answer) + "</b>" + escMath(truncate(getOptionText(t, t.answer), 40)) + "</span>" +
            ico("arrowRight", "ct-cop-ico--sm") +
            '<span class="ct-cop-ans__opt" data-kind="after"><b>' + esc(p.answer) + "</b>" + escMath(truncate(nextTxt, 40)) + "</span>" +
            "</span></div>"
        );
      }
      if (p.question && (!t || p.question !== t.question)) {
        if (t) rows.push('<div class="ct-cop-delta__row" data-kind="before"><span class="ct-cop-delta__label">Before</span><span class="ct-cop-delta__val">' + escMath(truncate(t.question, 150)) + "</span></div>");
        rows.push('<div class="ct-cop-delta__row" data-kind="after"><span class="ct-cop-delta__label">After</span><span class="ct-cop-delta__val">' + escMath(p.question) + "</span></div>");
      }
      ["option1", "option2", "option3", "option4"].forEach(function (fld, fIdx) {
        if (p[fld] !== undefined && (!t || p[fld] !== t[fld])) {
          var ltr = ["A", "B", "C", "D"][fIdx];
          rows.push('<div class="ct-cop-delta__row" data-kind="after"><span class="ct-cop-delta__label">Opt ' + ltr + '</span><span class="ct-cop-delta__val">' + escMath(p[fld] || "(empty)") + "</span></div>");
        }
      });
      if (p.explanation !== undefined) {
        if (p.explanation) {
          rows.push('<div class="ct-cop-delta__row" data-kind="after"><span class="ct-cop-delta__label">Note</span><span class="ct-cop-delta__val">' + escMath(truncate(p.explanation, 160)) + "</span></div>");
        } else {
          rows.push('<div class="ct-cop-delta__row" data-kind="before"><span class="ct-cop-delta__label">Note</span><span class="ct-cop-delta__val">' + escMath(truncate((t && t.explanation) || "Explanation", 90)) + "</span></div>");
        }
      }
      if (p.mandatory !== undefined) {
        rows.push('<div class="ct-cop-delta__row" data-kind="after"><span class="ct-cop-delta__label">Must</span><span class="ct-cop-delta__val">' + (p.mandatory ? "Mandatory" : "Optional") + "</span></div>");
      }
      if (rows.length) delta = '<div class="ct-cop-delta">' + rows.join("") + "</div>";
    }

    return (
      '<label class="ct-cop-change" data-on="' + (on ? "true" : "false") + '">' +
      '<input type="checkbox" class="ct-cop-check" data-cop-op="' + turn.id + ":" + pos + '"' + (on ? " checked" : "") + (locked ? " disabled" : "") + ' aria-label="Include this change">' +
      '<div class="ct-cop-change__body">' + head + delta + "</div></label>"
    );
  }

  function renderChangeCard(turn, busy) {
    var ops = (turn.response && turn.response.ops) || [];
    if (!ops.length) return "";
    var sel = 0;
    ops.forEach(function (_, i) { if (turn.selected[i]) sel++; });
    var allOn = sel === ops.length;
    var applying = turn.status === "applying";
    var locked = busy;
    return (
      '<div class="ct-cop-card" role="group" aria-label="Proposed changes">' +
      '<div class="ct-cop-card__head"><span class="ct-cop-card__title">' + plural(ops.length, "proposed change", "proposed changes") + "</span>" +
      (ops.length > 1
        ? '<button type="button" class="ct-cop-card__toggle" data-cop-act="toggle-all" data-turn="' + turn.id + '"' + (locked ? " disabled" : "") + ">" + (allOn ? "Clear all" : "Select all") + "</button>"
        : "") +
      "</div>" +
      '<div class="ct-cop-changes">' + ops.map(function (op, pos) { return renderChange(op, pos, turn, locked); }).join("") + "</div>" +
      '<div class="ct-cop-card__foot"><span class="ct-cop-card__count">' + sel + " of " + ops.length + " selected</span>" +
      '<div class="ct-cop-card__actions">' +
      '<button type="button" class="ct-cop-btn ct-cop-btn--ghost ct-cop-btn--sm" data-cop-act="discard" data-turn="' + turn.id + '"' + (locked ? " disabled" : "") + ">Discard</button>" +
      '<button type="button" class="ct-cop-btn ct-cop-btn--primary ct-cop-btn--sm" data-cop-act="apply" data-turn="' + turn.id + '"' + (locked || !sel ? " disabled" : "") + ">" +
      ico("check", "ct-cop-ico--sm") + (applying ? "Applying..." : "Apply " + plural(sel, "change", "changes")) +
      "</button></div></div></div>"
    );
  }

  // ---------------------------------------------------------------------------
  // Companion pane engine (shared by staged + saved adapters)
  // ---------------------------------------------------------------------------
  function createCopilotPane(adapter) {
    var seq = 0;
    var state = {
      open: false,
      turns: [],
      busy: false,
      menuOpen: false,
      phaseTimer: null,
      abort: null
    };

    var root = document.createElement("div");
    root.className = "ct-cop-root";
    root.setAttribute("data-open", "false");
    root.setAttribute("data-docked", adapter.dockable ? "true" : "false");
    root.innerHTML =
      '<div class="ct-cop-scrim" data-cop-act="close"></div>' +
      '<aside class="ct-cop-drawer" role="dialog" aria-modal="false" aria-label="AI Question Copilot">' +
      '<header class="ct-cop-dhead">' +
      '<span class="ct-cop-mark">' + ico("sparkle") + "</span>" +
      '<div class="ct-cop-dhead__copy"><h2 class="ct-cop-dhead__title">Copilot</h2><div class="ct-cop-dhead__ctx" data-cop-ctx></div></div>' +
      '<button type="button" class="ct-cop-iconbtn" data-cop-act="new" title="New conversation" aria-label="New conversation">' + ico("compose") + "</button>" +
      '<button type="button" class="ct-cop-iconbtn" data-cop-act="close" title="Close (Esc)" aria-label="Close Copilot">' + ico("x") + "</button>" +
      "</header>" +
      '<div class="ct-cop-thread" data-cop-thread aria-live="polite"></div>' +
      '<div class="ct-cop-followups" data-cop-followups></div>' +
      '<div class="ct-cop-dfoot">' +
      '<div data-cop-menu-host></div>' +
      '<div class="ct-cop-composer">' +
      '<textarea class="ct-cop-composer__input" rows="1" data-cop-input aria-label="Message Copilot"></textarea>' +
      '<div class="ct-cop-composer__bar">' +
      '<button type="button" class="ct-cop-iconbtn" data-cop-act="menu" title="Prompt ideas" aria-label="Prompt ideas" aria-expanded="false">' + ico("list") + "</button>" +
      '<span class="ct-cop-ctx" data-cop-ctxpill></span>' +
      '<span class="ct-cop-composer__spacer"></span>' +
      '<button type="button" class="ct-cop-send" data-cop-act="send" aria-label="Send">' + ico("arrowUp") + "</button>" +
      "</div></div>" +
      '<div class="ct-cop-disclaimer">Copilot can make mistakes. Nothing is saved until you press Apply.</div>' +
      "</div></aside>";
    (adapter.host || document.body).appendChild(root);

    var threadEl = root.querySelector("[data-cop-thread]");
    var followEl = root.querySelector("[data-cop-followups]");
    var inputEl = root.querySelector("[data-cop-input]");
    var sendEl = root.querySelector('[data-cop-act="send"]');
    var ctxEl = root.querySelector("[data-cop-ctx]");
    var ctxPillEl = root.querySelector("[data-cop-ctxpill]");
    var menuHost = root.querySelector("[data-cop-menu-host]");
    var menuBtn = root.querySelector('[data-cop-act="menu"]');

    function info() {
      return adapter.getInfo();
    }

    function autosize() {
      inputEl.style.height = "auto";
      inputEl.style.height = Math.min(inputEl.scrollHeight, 168) + "px";
    }

    function syncComposer() {
      var i = info();
      var running = state.turns.some(function (t) { return t.status === "thinking"; });
      inputEl.placeholder = i.count > 0
        ? "Message Copilot, e.g. remove question 10"
        : "Describe the questions you want";
      sendEl.innerHTML = running ? ico("stop") : ico("arrowUp");
      sendEl.setAttribute("aria-label", running ? "Stop" : "Send");
      sendEl.setAttribute("data-cop-act", running ? "stop" : "send");
      sendEl.disabled = running ? false : (state.busy || i.loading || !inputEl.value.trim());
      ctxEl.textContent = i.loading ? "Loading questions..." : i.scope + " \u00b7 " + plural(i.count, i.noun || "question", (i.noun || "question") + "s");
      ctxPillEl.innerHTML = ico(i.mode === "staged" ? "list" : "lock", "ct-cop-ico--sm") + esc(i.loading ? "Loading" : plural(i.count, "question", "questions"));
      ctxPillEl.title = i.mode === "staged" ? "Copilot edits the imported preview" : "Copilot edits the saved questions in this section";
    }

    function renderFollowups() {
      var last = state.turns[state.turns.length - 1];
      var pending = state.turns.some(function (t) { return t.status === "ready" && t.response && (t.response.ops || []).length; });
      if (!last || state.busy || pending || info().count === 0) {
        followEl.innerHTML = "";
        followEl.style.display = "none";
        return;
      }
      var picks = FOLLOWUPS.filter(function (f) { return f.prompt !== last.prompt; }).slice(0, 3);
      followEl.style.display = "";
      followEl.innerHTML = picks
        .map(function (f, i) {
          return '<button type="button" class="ct-cop-pill" data-cop-follow="' + FOLLOWUPS.indexOf(f) + '">' + esc(f.label) + "</button>";
        })
        .join("");
    }

    function renderWelcome() {
      var i = info();
      var starters = i.count > 0 ? STARTERS_WITH_QUESTIONS : STARTERS_EMPTY;
      var title, sub;
      if (i.mode === "staged") {
        title = i.count > 0 ? "What should we fix before you import?" : "Let's write some questions";
        sub = i.count > 0
          ? "I'm looking at the " + plural(i.count, "question", "questions") + " from your document. You review every change before it touches the preview."
          : "Describe what you need and I'll draft multiple-choice questions you can review first.";
      } else {
        title = i.count > 0 ? "Hi! What should we improve in " + i.scope + "?" : "Let's write questions for " + i.scope;
        sub = i.count > 0
          ? "I can check answers, clean up wording and math, remove questions or write new ones. Nothing is saved until you review it and press Apply."
          : "Tell me the topic and class level. You review every question before it is added.";
      }
      return (
        '<div class="ct-cop-welcome">' +
        '<span class="ct-cop-mark ct-cop-mark--xl">' + ico("sparkle") + "</span>" +
        '<h3 class="ct-cop-welcome__title">' + esc(i.loading ? "Getting your questions ready..." : title) + "</h3>" +
        '<p class="ct-cop-welcome__sub">' + esc(sub) + "</p>" +
        '<div class="ct-cop-starters">' +
        starters
          .map(function (s, idx) {
            return (
              '<button type="button" class="ct-cop-starter" data-cop-starter="' + idx + '"' + (i.loading || state.busy ? " disabled" : "") + ">" +
              '<span class="ct-cop-starter__ico">' + ico(s.icon) + "</span>" +
              '<span class="ct-cop-starter__copy"><span class="ct-cop-starter__title">' + esc(s.title) + '</span><span class="ct-cop-starter__sub">' + esc(s.sub) + "</span></span>" +
              "</button>"
            );
          })
          .join("") +
        "</div>" +
        '<div class="ct-cop-welcome__safe">' + ico("lock", "ct-cop-ico--sm") + "Diagrams are always kept. Every change can be undone.</div>" +
        "</div>"
      );
    }

    function renderTurn(turn) {
      var html = '<div class="ct-cop-turn" data-turn-id="' + turn.id + '">';
      html += '<div class="ct-cop-user">' + esc(turn.prompt) + "</div>";
      html += '<div class="ct-cop-ai"><div class="ct-cop-ai__head"><span class="ct-cop-mark ct-cop-mark--sm">' + ico("sparkle") + "</span>Copilot" +
        (turn.response ? '<span class="ct-cop-engine">' + esc(engineLabel(turn.response)) + "</span>" : "") + "</div>";

      if (turn.status === "thinking") {
        html +=
          '<div class="ct-cop-thinking"><div class="ct-cop-shimmer" data-cop-phase>' + esc(turn.phase || "Reading your questions") + "</div>" +
          '<div class="ct-cop-skel"><span></span><span></span><span></span></div></div>';
      } else if (turn.status === "error" || turn.status === "stopped") {
        html +=
          '<div class="ct-cop-note">' + ico(turn.status === "stopped" ? "stop" : "help") +
          '<div class="ct-cop-note__text">' + esc(turn.status === "stopped" ? "Stopped. Ask again whenever you are ready." : turn.error) + "</div>" +
          '<button type="button" class="ct-cop-btn ct-cop-btn--sm" data-cop-act="retry" data-turn="' + turn.id + '"' + (state.busy ? " disabled" : "") + ">Try again</button></div>";
      } else if (turn.response) {
        var ops = turn.response.ops || [];
        html += '<div class="ct-cop-ai__text">' + escMath(turn.response.summary || "Here is what I found.") + "</div>";
        html += renderAudit(turn);
        if (turn.status === "ready" || turn.status === "applying") {
          html += renderChangeCard(turn, state.busy);
          if (!ops.length && !(turn.response.verifications || []).length) {
            html += '<div class="ct-cop-ai__hint">Try something like "Remove question 3", "Set Q2 answer to C" or "Check every answer".</div>';
          }
        } else if (turn.status === "applied") {
          var canUndo = turn.undoDepth != null && turn.undoDepth === adapter.undoDepth();
          html +=
            '<div class="ct-cop-done"><span class="ct-cop-done__ico">' + ico("check") + "</span>" +
            '<span class="ct-cop-done__text">' + esc(turn.doneMsg || "Changes applied.") + "</span>" +
            (canUndo
              ? '<button type="button" class="ct-cop-btn ct-cop-btn--sm" data-cop-act="undo" data-turn="' + turn.id + '"' + (state.busy ? " disabled" : "") + ">" + ico("undo", "ct-cop-ico--sm") + (turn.undoing ? "Undoing..." : "Undo") + "</button>"
              : "") +
            "</div>";
        } else if (turn.status === "undone") {
          html += '<div class="ct-cop-done" data-tone="muted"><span class="ct-cop-done__ico">' + ico("undo") + '</span><span class="ct-cop-done__text">Undone. Your questions are back to how they were.</span></div>';
        } else if (turn.status === "discarded") {
          html += '<div class="ct-cop-done" data-tone="muted"><span class="ct-cop-done__ico">' + ico("x") + '</span><span class="ct-cop-done__text">Discarded. Nothing was changed.</span></div>';
        } else if (turn.status === "stale") {
          html +=
            '<div class="ct-cop-note">' + ico("help") + '<div class="ct-cop-note__text">The questions changed since this answer, so these suggestions are out of date.</div>' +
            '<button type="button" class="ct-cop-btn ct-cop-btn--sm" data-cop-act="retry" data-turn="' + turn.id + '"' + (state.busy ? " disabled" : "") + ">Ask again</button></div>";
        }
      }
      html += "</div></div>";
      return html;
    }

    function captureOpenKeys() {
      root.querySelectorAll("details[data-key]").forEach(function (d) {
        var key = d.getAttribute("data-key");
        var tid = Number(key.split("-")[1]);
        var turn = findTurn(tid);
        if (turn) {
          turn.openKeys = turn.openKeys || {};
          turn.openKeys[key] = d.open;
        }
      });
    }

    function render(opts) {
      opts = opts || {};
      captureOpenKeys();
      var hadFocus = threadEl.contains(document.activeElement) || followEl.contains(document.activeElement);
      var prevTop = threadEl.scrollTop;
      threadEl.innerHTML = state.turns.length ? state.turns.map(renderTurn).join("") : renderWelcome();
      renderMath(threadEl);
      if (opts.scrollTo === "bottom") {
        threadEl.scrollTop = threadEl.scrollHeight;
      } else if (opts.scrollTo === "turn" && opts.turnId != null) {
        var el = threadEl.querySelector('[data-turn-id="' + opts.turnId + '"]');
        if (el) threadEl.scrollTop = Math.max(0, el.offsetTop - 12);
      } else {
        threadEl.scrollTop = prevTop;
      }
      renderFollowups();
      syncComposer();
      if (hadFocus && state.open && !threadEl.contains(document.activeElement)) {
        try { inputEl.focus({ preventScroll: true }); } catch (e) {}
      }
    }

    function findTurn(id) {
      for (var i = 0; i < state.turns.length; i++) if (state.turns[i].id === id) return state.turns[i];
      return null;
    }

    function markOthersStale(exceptId) {
      state.turns.forEach(function (t) {
        if (t.id !== exceptId && t.status === "ready" && t.response && (t.response.ops || []).length) t.status = "stale";
      });
    }

    function startPhases(turn) {
      var n = info().count;
      var phases = n > 0
        ? ["Reading your " + plural(n, "question", "questions"), "Working through each one", "Getting the changes ready for you"]
        : ["Understanding your request", "Writing questions", "Checking answers and options"];
      var k = 0;
      turn.phase = phases[0];
      stopPhases();
      state.phaseTimer = setInterval(function () {
        k = Math.min(k + 1, phases.length - 1);
        turn.phase = phases[k];
        var el = threadEl.querySelector('[data-turn-id="' + turn.id + '"] [data-cop-phase]');
        if (el) el.textContent = phases[k];
      }, 1600);
    }

    function stopPhases() {
      if (state.phaseTimer) clearInterval(state.phaseTimer);
      state.phaseTimer = null;
    }

    async function send(promptText) {
      var clean = String(promptText != null ? promptText : inputEl.value).trim();
      var i = info();
      if (!clean || state.busy || i.loading) return;
      closeMenu();
      inputEl.value = "";
      autosize();
      var turn = { id: ++seq, prompt: clean, status: "thinking", selected: {}, openKeys: {} };
      state.turns.push(turn);
      state.busy = true;
      startPhases(turn);
      render({ scrollTo: "bottom" });
      var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      state.abort = controller;
      try {
        var ctx = adapter.getContext();
        var defaultSec = ctx.default_section || ctx.section_name || "Section A";
        var norm = buildNormalizedQuestions(adapter.getQuestions(), defaultSec);
        turn.normalized = norm;
        turn.byIdx = {};
        norm.forEach(function (q) { turn.byIdx[q.index] = q; });
        var res = await callBackendCopilot(clean, norm, {
          exam_name: ctx.exam_name || "",
          section_name: ctx.section_name || defaultSec,
          default_section: defaultSec
        }, controller ? controller.signal : undefined);
        turn.response = res;
        turn.status = "ready";
        (res.ops || []).forEach(function (_, idx) { turn.selected[idx] = true; });
      } catch (err) {
        if (err && err.name === "AbortError") {
          turn.status = "stopped";
        } else {
          turn.status = "error";
          turn.error = (err && err.message) || "Could not run AI Copilot.";
        }
      } finally {
        stopPhases();
        state.abort = null;
        state.busy = false;
        render({ scrollTo: "turn", turnId: turn.id });
        try { inputEl.focus({ preventScroll: true }); } catch (e) {}
      }
    }

    async function applyTurn(turn) {
      if (!turn || state.busy || !turn.response) return;
      var any = (turn.response.ops || []).some(function (_, i) { return turn.selected[i]; });
      if (!any) return;
      state.busy = true;
      turn.status = "applying";
      render();
      try {
        var out = await adapter.apply(turn);
        turn.status = "applied";
        turn.undoDepth = adapter.undoDepth();
        turn.doneMsg = out && out.message ? out.message : "Changes applied.";
        markOthersStale(turn.id);
        toast(turn.doneMsg, "ok");
      } catch (err) {
        turn.status = "ready";
        turn.error = "";
        toast((err && err.message) || "Could not apply changes.", "err");
        state.turns.push({ id: ++seq, prompt: turn.prompt, status: "error", error: (err && err.message) || "Could not apply changes.", selected: {}, openKeys: {} });
      } finally {
        state.busy = false;
        render();
      }
    }

    async function undoTurn(turn) {
      if (!turn || state.busy) return;
      state.busy = true;
      turn.undoing = true;
      render();
      try {
        var out = await adapter.undo();
        turn.status = "undone";
        markOthersStale(-1);
        toast((out && out.message) || "Undid the last Copilot change.", "ok");
      } catch (err) {
        toast((err && err.message) || "Could not undo.", "err");
      } finally {
        turn.undoing = false;
        state.busy = false;
        render();
      }
    }

    function closeMenu() {
      state.menuOpen = false;
      menuHost.innerHTML = "";
      menuBtn.setAttribute("aria-expanded", "false");
    }

    function toggleMenu() {
      if (state.menuOpen) { closeMenu(); return; }
      var i = info();
      var items = i.count > 0 ? MENU_WITH_QUESTIONS : STARTERS_EMPTY.map(function (s) { return { icon: s.icon, label: s.title, prompt: s.prompt, template: s.template, hint: "Free AI" }; });
      state.menuOpen = true;
      menuBtn.setAttribute("aria-expanded", "true");
      menuHost.innerHTML =
        '<div class="ct-cop-prompts" role="menu"><div class="ct-cop-prompts__label">Prompt ideas</div>' +
        items
          .map(function (it, idx) {
            return '<button type="button" class="ct-cop-prompts__item" role="menuitem" data-cop-menu="' + idx + '">' + ico(it.icon) + "<span>" + esc(it.label) + "</span><small>" + esc(it.hint || "") + "</small></button>";
          })
          .join("") +
        "</div>";
      menuHost.querySelectorAll("[data-cop-menu]").forEach(function (b) {
        b.addEventListener("click", function () {
          var it = items[Number(b.getAttribute("data-cop-menu"))];
          closeMenu();
          useStarter(it);
        });
      });
      var first = menuHost.querySelector("[data-cop-menu]");
      if (first) first.focus();
    }

    function useStarter(s) {
      if (!s) return;
      if (s.template) {
        inputEl.value = s.template;
        autosize();
        syncComposer();
        inputEl.focus();
        try { inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length); } catch (e) {}
        return;
      }
      send(s.prompt);
    }

    // ---- Events -------------------------------------------------------------
    inputEl.addEventListener("input", function () {
      autosize();
      syncComposer();
    });
    inputEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        send();
      }
    });

    root.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        if (state.menuOpen) { closeMenu(); menuBtn.focus(); return; }
        api.close();
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !state.open) return;
      var active = document.activeElement;
      if (active && active !== document.body && !root.contains(active)) return;
      e.stopPropagation();
      e.preventDefault();
      if (state.menuOpen) { closeMenu(); return; }
      api.close();
    }, true);

    root.addEventListener("click", function (e) {
      var actEl = e.target.closest("[data-cop-act]");
      var starterEl = e.target.closest("[data-cop-starter]");
      var followEl2 = e.target.closest("[data-cop-follow]");
      if (state.menuOpen && !e.target.closest(".ct-cop-prompts") && !(actEl && actEl.getAttribute("data-cop-act") === "menu")) closeMenu();
      if (starterEl) {
        var list = info().count > 0 ? STARTERS_WITH_QUESTIONS : STARTERS_EMPTY;
        useStarter(list[Number(starterEl.getAttribute("data-cop-starter"))]);
        return;
      }
      if (followEl2) {
        var f = FOLLOWUPS[Number(followEl2.getAttribute("data-cop-follow"))];
        if (f) send(f.prompt);
        return;
      }
      if (!actEl) return;
      var act = actEl.getAttribute("data-cop-act");
      var turn = findTurn(Number(actEl.getAttribute("data-turn")));
      if (act === "close") api.close();
      else if (act === "send") send();
      else if (act === "stop") { if (state.abort) state.abort.abort(); }
      else if (act === "menu") toggleMenu();
      else if (act === "new") {
        if (state.busy) return;
        state.turns = [];
        render();
        inputEl.focus();
      } else if (act === "apply") applyTurn(turn);
      else if (act === "discard" && turn && !state.busy) { turn.status = "discarded"; render(); }
      else if (act === "undo") undoTurn(turn);
      else if (act === "retry" && turn) send(turn.prompt);
      else if (act === "toggle-all" && turn && !state.busy) {
        var ops = (turn.response && turn.response.ops) || [];
        var allOn = ops.every(function (_, i) { return turn.selected[i]; });
        ops.forEach(function (_, i) { turn.selected[i] = !allOn; });
        render();
      }
    });

    root.addEventListener("change", function (e) {
      var chk = e.target.closest("[data-cop-op]");
      if (!chk) return;
      var parts = chk.getAttribute("data-cop-op").split(":");
      var turn = findTurn(Number(parts[0]));
      if (!turn) return;
      turn.selected[Number(parts[1])] = chk.checked;
      render();
    });

    var api = {
      open: function (initialPrompt) {
        if (!state.open) {
          state.open = true;
          root.setAttribute("data-open", "true");
          if (adapter.dockable) document.body.classList.add("ct-cop-docked");
          if (typeof adapter.onOpen === "function") adapter.onOpen();
        }
        render();
        if (initialPrompt) {
          if (info().loading) state.pending = initialPrompt;
          else send(initialPrompt);
        } else {
          setTimeout(function () { try { inputEl.focus({ preventScroll: true }); } catch (e) {} }, 60);
        }
      },
      close: function () {
        if (!state.open) return;
        if (state.abort) state.abort.abort();
        closeMenu();
        state.open = false;
        root.setAttribute("data-open", "false");
        document.body.classList.remove("ct-cop-docked");
        if (typeof adapter.onClose === "function") adapter.onClose();
      },
      isOpen: function () { return state.open; },
      refresh: function () {
        // External edits to the list make pending suggestions stale.
        var n = info().count;
        state.turns.forEach(function (t) {
          if (t.status === "ready" && t.normalized && t.normalized.length !== n) t.status = "stale";
        });
        if (state.open && !state.busy) render();
        else syncComposer();
      },
      render: function () {
        if (state.busy) return;
        render();
        if (state.pending && !info().loading) {
          var p = state.pending;
          state.pending = null;
          send(p);
        }
      },
      destroy: function () {
        api.close();
        root.remove();
      }
    };

    render();
    return api;
  }

  // ---------------------------------------------------------------------------
  // 1. Staged Copilot (Smart Import modal + Bulk Import Exam)
  // ---------------------------------------------------------------------------
  function mountStaged(containerEl, opts) {
    if (!containerEl) return null;
    opts = opts || {};
    var undoStack = [];

    function getQs() {
      return typeof opts.getQuestions === "function" ? (opts.getQuestions() || []) : [];
    }
    function getCtx() {
      return typeof opts.getContext === "function" ? (opts.getContext() || {}) : {};
    }

    var host = containerEl.closest(".modal") || document.body;
    var pane = createCopilotPane({
      host: host,
      dockable: true,
      getInfo: function () {
        var ctx = getCtx();
        return { mode: "staged", scope: "Import preview", count: getQs().length, loading: false, noun: "question", sectionName: ctx.section_name };
      },
      getQuestions: getQs,
      getContext: getCtx,
      undoDepth: function () { return undoStack.length; },
      apply: function (turn) {
        var cur = getQs();
        var snap = cur.map(function (q) { return Object.assign({}, q); });
        var ctx = getCtx();
        var defaultSec = ctx.default_section || ctx.section_name || "Section A";
        var out = applyOpsToStagedList(cur, turn.response.ops || [], turn.selected, defaultSec);
        undoStack = undoStack.slice(-9).concat([snap]);
        if (typeof opts.setQuestions === "function") opts.setQuestions(out.nextQuestions);
        if (typeof opts.onAfterApply === "function") opts.onAfterApply(out.nextQuestions, out.counts);
        renderLauncher();
        var sentence = countsSentence(out.counts);
        return Promise.resolve({ message: sentence ? "Done: " + sentence + " in the preview." : "Changes applied to the preview.", counts: out.counts });
      },
      undo: function () {
        if (!undoStack.length) return Promise.reject(new Error("Nothing to undo."));
        var prev = undoStack.pop();
        if (typeof opts.setQuestions === "function") opts.setQuestions(prev);
        if (typeof opts.onAfterApply === "function") opts.onAfterApply(prev, { undone: true });
        renderLauncher();
        return Promise.resolve({ message: "Undid the last Copilot change." });
      },
      onClose: function () { renderLauncher(); }
    });

    function renderLauncher() {
      var n = getQs().length;
      var chips = n > 0
        ? [STARTERS_WITH_QUESTIONS[0], STARTERS_WITH_QUESTIONS[1], STARTERS_WITH_QUESTIONS[2]]
        : [STARTERS_EMPTY[0], STARTERS_EMPTY[1], STARTERS_EMPTY[2]];
      containerEl.innerHTML =
        '<div class="ct-cop-launch">' +
        '<div class="ct-cop-launch__row">' +
        '<span class="ct-cop-mark">' + ico("sparkle") + "</span>" +
        '<button type="button" class="ct-cop-launch__field" data-cop-launch="open">' +
        '<span class="ct-cop-launch__text">' + esc(n > 0 ? "Ask Copilot about these " + plural(n, "question", "questions") + "..." : "Ask Copilot to write questions for you...") + "</span>" +
        '<span class="ct-cop-launch__go">' + ico("arrowUp", "ct-cop-ico--sm") + "</span></button>" +
        "</div>" +
        '<div class="ct-cop-launch__chips">' +
        chips
          .map(function (c, i) {
            return '<button type="button" class="ct-cop-pill" data-cop-launch-chip="' + i + '">' + ico(c.icon, "ct-cop-ico--sm") + esc(c.title) + "</button>";
          })
          .join("") +
        (undoStack.length
          ? '<button type="button" class="ct-cop-pill ct-cop-launch__undo" data-cop-launch="undo">' + ico("undo", "ct-cop-ico--sm") + "Undo last change</button>"
          : "") +
        "</div></div>";
      var field = containerEl.querySelector('[data-cop-launch="open"]');
      if (field) field.addEventListener("click", function () { pane.open(); });
      containerEl.querySelectorAll("[data-cop-launch-chip]").forEach(function (b) {
        b.addEventListener("click", function () {
          var c = chips[Number(b.getAttribute("data-cop-launch-chip"))];
          if (c && c.template) pane.open();
          else if (c) pane.open(c.prompt);
        });
      });
      var undoBtn = containerEl.querySelector('[data-cop-launch="undo"]');
      if (undoBtn) {
        undoBtn.addEventListener("click", function () {
          if (!undoStack.length) return;
          var prev = undoStack.pop();
          if (typeof opts.setQuestions === "function") opts.setQuestions(prev);
          if (typeof opts.onAfterApply === "function") opts.onAfterApply(prev, { undone: true });
          toast("Undid the last Copilot change.", "ok");
          renderLauncher();
          pane.render();
        });
      }
    }

    renderLauncher();

    // Close the pane when the surrounding Bootstrap modal closes.
    if (host !== document.body) {
      host.addEventListener("hidden.bs.modal", function () { pane.close(); });
    }

    return {
      refresh: function () {
        renderLauncher();
        pane.refresh();
      },
      reset: function () {
        pane.close();
        renderLauncher();
      },
      open: function (prompt) { pane.open(prompt); },
      close: function () { pane.close(); }
    };
  }

  // ---------------------------------------------------------------------------
  // 2. Saved Exam Section Copilot (Live Exam Questions page, docked pane)
  // ---------------------------------------------------------------------------
  var savedPanes = {};

  function openSavedModal(opts) {
    opts = opts || {};
    var sectionId = opts.sectionId;
    if (!sectionId) return null;
    var existing = savedPanes[sectionId];
    if (existing) {
      existing.open(opts.initialPrompt);
      return existing;
    }

    var data = {
      loading: true,
      questions: [],
      sectionName: opts.sectionName || "Section A",
      examName: opts.examName || "",
      undoStack: []
    };

    async function fetchQuestions() {
      data.loading = true;
      pane.render();
      try {
        var res = await fetch("/teacher/exam_section/" + sectionId + "/questions_json");
        var json = await res.json();
        if (!res.ok || !json.ok) throw new Error((json && json.message) || "Could not load section questions.");
        data.questions = json.questions || [];
        if (json.section_name) data.sectionName = json.section_name;
        if (json.exam_name) data.examName = json.exam_name;
      } catch (err) {
        toast((err && err.message) || "Failed to load saved questions.", "err");
      } finally {
        data.loading = false;
        pane.render();
      }
    }

    async function postOps(body) {
      var res = await fetch("/teacher/exam_section/" + sectionId + "/apply_ai_ops", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRFToken": getCsrfToken() },
        body: JSON.stringify(body)
      });
      var json = await res.json().catch(function () { return null; });
      if (!res.ok || !json || !json.ok) throw new Error((json && json.message) || "Could not save AI Copilot changes.");
      return json;
    }

    var pane = createCopilotPane({
      host: document.body,
      dockable: true,
      getInfo: function () {
        return { mode: "saved", scope: data.sectionName, count: data.questions.length, loading: data.loading, noun: "saved question" };
      },
      getQuestions: function () { return data.questions; },
      getContext: function () {
        return { exam_name: data.examName, section_name: data.sectionName, default_section: data.sectionName };
      },
      undoDepth: function () { return data.undoStack.length; },
      apply: async function (turn) {
        var ops = turn.response.ops || [];
        var updates = [];
        var removeIds = [];
        var additions = [];
        ops.forEach(function (op, pos) {
          if (!turn.selected[pos]) return;
          var row = (turn.normalized || [])[Number(op.index) - 1];
          if (op.op === "update") {
            var qid = Number(op.id != null ? op.id : (row && row.id));
            if (qid > 0) updates.push({ id: qid, patch: op.patch || {} });
          } else if (op.op === "remove") {
            var rmid = Number(op.id != null ? op.id : (row && row.id));
            if (rmid > 0) removeIds.push(rmid);
          } else if (op.op === "add" && op.question) {
            additions.push(op.question);
          }
        });
        if (!updates.length && !removeIds.length && !additions.length) throw new Error("Select at least one change to apply.");
        var json = await postOps({ updates: updates, remove_ids: removeIds, additions: additions });
        if (json.undo_payload) data.undoStack = data.undoStack.slice(-9).concat([json.undo_payload]);
        await fetchQuestions();
        if (typeof opts.onApplied === "function") opts.onApplied(data.questions, { updatedIds: updates.map(function (u) { return u.id; }), added: additions.length });
        var counts = { updated: updates.length, removed: removeIds.length, added: additions.length };
        var sentence = countsSentence(counts);
        return { message: sentence ? "Saved: " + sentence + "." : (json.message || "Applied AI Copilot changes."), counts: counts };
      },
      undo: async function () {
        if (!data.undoStack.length) throw new Error("Nothing to undo.");
        var last = data.undoStack[data.undoStack.length - 1];
        await postOps({ undo_restore: last });
        data.undoStack.pop();
        await fetchQuestions();
        if (typeof opts.onApplied === "function") opts.onApplied(data.questions, { undone: true });
        return { message: "Reverted the last AI Copilot changes." };
      },
      onOpen: function () { fetchQuestions(); },
      onClose: function () {
        if (typeof opts.onClose === "function") opts.onClose();
      }
    });

    savedPanes[sectionId] = pane;
    pane.open(opts.initialPrompt);
    return pane;
  }

  global.CogniTaraAiCopilot = {
    mountStaged: mountStaged,
    openSavedModal: openSavedModal,
    openSavedPane: openSavedModal,
    applyOpsToStagedList: applyOpsToStagedList,
    resolveAnswerLetter: resolveAnswerLetter
  };
})(window);
