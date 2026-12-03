/**
 * CogniTara Offline Studio - AI Question Copilot
 * Hybrid Instant-Local + Free AI Patch Engine UI for:
 *   1. Staged document imports (Section Smart Import Modal & Bulk Import Exam page)
 *   2. Live saved exam sections (/teacher/exam_section/<id>/questions)
 */
(function (global) {
  "use strict";

  var CHIPS_WITH_QUESTIONS = [
    { label: "Check all answers", prompt: "Check if every answer is correct and fix any wrong answers" },
    { label: "Remove explanations", prompt: "Remove all explanations" },
    { label: "Fix math / LaTeX", prompt: "Format all math and science formulas using clean KaTeX LaTeX" },
    { label: "Improve options", prompt: "Improve weak distractors and polish question wording" },
    { label: "+3 similar questions", prompt: "Add 3 similar multiple-choice questions matching this exam topic and difficulty" },
    { label: "Shuffle options", prompt: "Shuffle options" }
  ];

  var CHIPS_EMPTY = [
    { label: "Generate 5 Math Qs", prompt: "Add 5 multiple-choice Mathematics questions with KaTeX formulas and brief explanations" },
    { label: "Generate 5 Science Qs", prompt: "Add 5 multiple-choice Science questions with clear options and correct answers" },
    { label: "Generate 5 English Qs", prompt: "Add 5 multiple-choice English Grammar questions with clear options and correct answers" }
  ];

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

  function categoryBadgeHtml(category) {
    if (category === "answer_fix") return '<span class="ct-cop-badge ct-cop-badge--solid">Answer Fix</span>';
    if (category === "remove") return '<span class="ct-cop-badge ct-cop-badge--bad">Remove</span>';
    if (category === "add") return '<span class="ct-cop-badge ct-cop-badge--ok">New Question</span>';
    if (category === "math") return '<span class="ct-cop-badge">KaTeX Math</span>';
    if (category === "cleanup") return '<span class="ct-cop-badge">Cleanup</span>';
    return '<span class="ct-cop-badge">Edit</span>';
  }

  function iconSparkleHtml() {
    return '<svg class="ct-ico ct-ico--xs" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9L12 3z"/><path d="M19 3l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z"/></svg>';
  }

  function iconUndoHtml() {
    return '<svg class="ct-ico ct-ico--xs" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>';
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

  function renderReviewHtml(response, normalizedQuestions, selectedMap, applying) {
    if (!response) return "";
    var byIdx = {};
    (normalizedQuestions || []).forEach(function (q) {
      byIdx[q.index] = q;
    });
    var ops = response.ops || [];
    var verifs = response.verifications || [];
    var stats = response.stats || {};
    var selectedCount = 0;
    ops.forEach(function (_, i) {
      if (selectedMap[i]) selectedCount++;
    });

    var metaBadges =
      '<span class="ct-cop-badge">' +
      esc(response.mode === "local" ? "Instant Local ($0)" : (response.provider_label || response.provider || "Free AI")) +
      "</span>";
    if (stats.verified_correct > 0) {
      metaBadges += '<span class="ct-cop-badge ct-cop-badge--ok">Verified: ' + stats.verified_correct + "</span>";
    }
    if (stats.flagged_wrong > 0) {
      metaBadges += '<span class="ct-cop-badge ct-cop-badge--bad">Wrong: ' + stats.flagged_wrong + "</span>";
    }
    if (stats.ambiguous > 0) {
      metaBadges += '<span class="ct-cop-badge ct-cop-badge--warn">Ambiguous: ' + stats.ambiguous + "</span>";
    }

    var headControls = "";
    if (ops.length > 1) {
      headControls +=
        '<button type="button" class="ct-cop-mini-btn" data-cop-action="select-all"' +
        (applying ? " disabled" : "") +
        ">All</button>" +
        '<button type="button" class="ct-cop-mini-btn" data-cop-action="select-none"' +
        (applying ? " disabled" : "") +
        ">None</button>";
    }
    headControls +=
      '<button type="button" class="ct-cop-mini-btn" data-cop-action="dismiss"' +
      (applying ? " disabled" : "") +
      ">Dismiss</button>";

    var opsHtml = "";
    if (ops.length > 0) {
      opsHtml =
        '<div class="ct-cop-list">' +
        ops
          .map(function (op, pos) {
            var checkedAttr = selectedMap[pos] ? " checked" : "";
            var disabledAttr = applying ? " disabled" : "";
            if (op.op === "remove") {
              var rmTarget = byIdx[op.index];
              return (
                '<label class="ct-cop-op">' +
                '<input type="checkbox" class="ct-cop-op__check" data-cop-op="' + pos + '"' + checkedAttr + disabledAttr + ">" +
                '<div class="ct-cop-op__body">' +
                '<div class="ct-cop-op__top"><span class="ct-cop-op__qnum">Q' + op.index + "</span>" +
                categoryBadgeHtml(op.category) +
                "<span>" + esc(op.reason || "Remove question") + "</span></div>" +
                (rmTarget
                  ? '<div class="ct-cop-diff"><div class="ct-cop-diff__old">' + escMath(truncate(rmTarget.question, 160)) + "</div></div>"
                  : "") +
                "</div></label>"
              );
            }

            if (op.op === "add" && op.question) {
              var nq = op.question;
              var nOpts = [
                ["A", nq.option1],
                ["B", nq.option2],
                ["C", nq.option3],
                ["D", nq.option4]
              ];
              return (
                '<label class="ct-cop-op">' +
                '<input type="checkbox" class="ct-cop-op__check" data-cop-op="' + pos + '"' + checkedAttr + disabledAttr + ">" +
                '<div class="ct-cop-op__body">' +
                '<div class="ct-cop-op__top">' +
                categoryBadgeHtml("add") +
                "<span>" + esc(op.reason || "New question") + "</span>" +
                '<span class="ct-cop-badge">Ans: ' + esc(nq.answer || "A") + "</span></div>" +
                '<div class="ct-cop-diff">' +
                '<div class="ct-cop-diff__new">' + escMath(nq.question) + "</div>" +
                '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:4px;">' +
                nOpts
                  .filter(function (pair) { return Boolean(pair[1]); })
                  .map(function (pair) {
                    var isAns = nq.answer === pair[0];
                    return (
                      '<div style="font-size:11.5px;font-weight:' +
                      (isAns ? "700" : "450") +
                      ";color:" +
                      (isAns ? "var(--tc-ink,var(--ct-ink))" : "var(--tc-ink-2,var(--ct-ink-2))") +
                      ';"><strong>' +
                      pair[0] +
                      ".</strong> " +
                      escMath(pair[1]) +
                      "</div>"
                    );
                  })
                  .join("") +
                "</div>" +
                (nq.explanation
                  ? '<div style="font-size:11.5px;color:var(--tc-ink-3,var(--ct-ink-3));"><strong>Note:</strong> ' + escMath(nq.explanation) + "</div>"
                  : "") +
                "</div></div></label>"
              );
            }

            var target = byIdx[op.index];
            var p = op.patch || {};
            var diffParts = [];
            if (p.answer && target && p.answer !== target.answer) {
              var nextOptTxt =
                (p.answer === "A"
                  ? p.option1
                  : p.answer === "B"
                    ? p.option2
                    : p.answer === "C"
                      ? p.option3
                      : p.option4) || getOptionText(target, p.answer);
              diffParts.push(
                '<div><strong>Answer: </strong><span class="ct-cop-diff__old">' +
                  esc(target.answer) +
                  " (" +
                  escMath(truncate(getOptionText(target, target.answer), 45)) +
                  ')</span> -&gt; <span class="ct-cop-diff__new">' +
                  esc(p.answer) +
                  " (" +
                  escMath(truncate(nextOptTxt, 45)) +
                  ")</span></div>"
              );
            }
            if (p.question && (!target || p.question !== target.question)) {
              diffParts.push(
                "<div>" +
                  (target ? '<div class="ct-cop-diff__old">' + escMath(truncate(target.question, 140)) + "</div>" : "") +
                  '<div class="ct-cop-diff__new">' + escMath(p.question) + "</div></div>"
              );
            }
            ["option1", "option2", "option3", "option4"].forEach(function (fld, fIdx) {
              if (p[fld] !== undefined && (!target || p[fld] !== target[fld])) {
                var ltr = ["A", "B", "C", "D"][fIdx];
                diffParts.push('<div style="font-size:11.5px;"><strong>' + ltr + ".</strong> " + escMath(p[fld] || "(empty)") + "</div>");
              }
            });
            if (p.explanation !== undefined) {
              diffParts.push(
                '<div style="font-size:11.5px;color:var(--tc-ink-2,var(--ct-ink-2));"><strong>Explanation: </strong>' +
                  (p.explanation ? escMath(truncate(p.explanation, 150)) : "<em>Cleared</em>") +
                  "</div>"
              );
            }
            if (p.mandatory !== undefined) {
              diffParts.push(
                '<div style="font-size:11.5px;color:var(--tc-ink-2,var(--ct-ink-2));"><strong>Mandatory: </strong>' +
                  (p.mandatory ? "Yes" : "No") +
                  "</div>"
              );
            }

            return (
              '<label class="ct-cop-op">' +
              '<input type="checkbox" class="ct-cop-op__check" data-cop-op="' + pos + '"' + checkedAttr + disabledAttr + ">" +
              '<div class="ct-cop-op__body">' +
              '<div class="ct-cop-op__top"><span class="ct-cop-op__qnum">Q' + op.index + "</span>" +
              categoryBadgeHtml(op.category) +
              "<span>" + esc(op.reason || "Update question") + "</span></div>" +
              (diffParts.length ? '<div class="ct-cop-diff">' + diffParts.join("") + "</div>" : "") +
              "</div></label>"
            );
          })
          .join("") +
        "</div>";
    }

    var verifHtml = "";
    if (verifs.length > 0) {
      verifHtml =
        '<div class="ct-cop-verif-list">' +
        '<div style="font-size:11px;font-family:var(--ct-mono);font-weight:700;color:var(--tc-ink-3,var(--ct-ink-3));text-transform:uppercase;letter-spacing:0.06em;">Answer Verification Report (' +
        verifs.length +
        ")</div>" +
        verifs
          .map(function (v) {
            var cls =
              v.status === "correct"
                ? "ct-cop-badge ct-cop-badge--ok"
                : v.status === "wrong"
                  ? "ct-cop-badge ct-cop-badge--bad"
                  : "ct-cop-badge ct-cop-badge--warn";
            var label =
              v.status === "correct"
                ? "Verified (" + esc(v.current_answer) + ")"
                : v.status === "wrong"
                  ? "Wrong: " + esc(v.current_answer) + " -> " + esc(v.suggested_answer)
                  : "Check (" + esc(v.current_answer) + ")";
            return (
              '<div class="ct-cop-verif-item"><span class="ct-cop-op__qnum">Q' +
              v.index +
              '</span><span class="' +
              cls +
              '">' +
              label +
              "</span><span>" +
              escMath(v.note || "") +
              "</span></div>"
            );
          })
          .join("") +
        "</div>";
    }

    var footHtml = "";
    if (ops.length > 0) {
      footHtml =
        '<div class="ct-cop-review__foot">' +
        '<span style="font-size:12px;color:var(--tc-ink-3,var(--ct-ink-3));">' +
        selectedCount +
        " of " +
        ops.length +
        " change" +
        (ops.length === 1 ? "" : "s") +
        " selected</span>" +
        '<div style="display:flex;gap:6px;">' +
        '<button type="button" class="ct-cop-mini-btn" data-cop-action="dismiss"' +
        (applying ? " disabled" : "") +
        ">Cancel</button>" +
        '<button type="button" class="ct-cop-mini-btn ct-cop-mini-btn--primary" data-cop-action="apply"' +
        (selectedCount === 0 || applying ? " disabled" : "") +
        ">" +
        (applying ? "Applying..." : "Apply Selected (" + selectedCount + ")") +
        "</button></div></div>";
    }

    return (
      '<div class="ct-cop-review" role="region" aria-label="AI Copilot review">' +
      '<div class="ct-cop-review__head">' +
      '<div style="min-width:0;flex:1 1 240px;">' +
      '<div class="ct-cop-review__summary">' + esc(response.summary || "Review proposed changes") + "</div>" +
      '<div class="ct-cop-review__meta">' + metaBadges + "</div>" +
      "</div>" +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' + headControls + "</div>" +
      "</div>" +
      opsHtml +
      verifHtml +
      footHtml +
      "</div>"
    );
  }

  async function callBackendCopilot(prompt, normalizedQuestions, context) {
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
      })
    });
    var data = await res.json().catch(function () {
      return null;
    });
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && (data.message || data.error)) || "Could not run AI Copilot right now.");
    }
    return data;
  }

  // -------------------------------------------------------------------------
  // 1. Staged Inline Copilot (Smart Import Modal + Bulk Import Exam)
  // -------------------------------------------------------------------------
  function mountStaged(containerEl, opts) {
    if (!containerEl) return null;
    opts = opts || {};

    var state = {
      prompt: "",
      running: false,
      errorMsg: "",
      response: null,
      normalizedAtRun: [],
      selectedMap: {},
      undoStack: []
    };

    function getQs() {
      return typeof opts.getQuestions === "function" ? (opts.getQuestions() || []) : [];
    }

    function getCtx() {
      return typeof opts.getContext === "function" ? (opts.getContext() || {}) : {};
    }

    function render() {
      var qs = getQs();
      var chips = qs.length > 0 ? CHIPS_WITH_QUESTIONS : CHIPS_EMPTY;
      var placeholder =
        qs.length > 0
          ? 'Ask Copilot... e.g. "Check all answers", "Remove Q10", "Remove explanations", "Add 3 similar questions"'
          : 'Ask Copilot... e.g. "Add 5 multiple-choice questions on SS2 Algebra with answers"';

      var undoBtn = state.undoStack.length
        ? '<button type="button" class="ct-cop-mini-btn" data-cop-action="undo">' +
          iconUndoHtml() +
          " Undo" +
          (state.undoStack.length > 1 ? " (" + state.undoStack.length + ")" : "") +
          "</button>"
        : "";

      var chipsHtml = chips
        .map(function (c, i) {
          return (
            '<button type="button" class="ct-cop-chip" data-cop-chip="' +
            i +
            '"' +
            (state.running ? " disabled" : "") +
            ">" +
            esc(c.label) +
            "</button>"
          );
        })
        .join("");

      var errHtml = state.errorMsg
        ? '<div class="ct-cop-banner ct-cop-banner--err" role="alert"><span>' +
          esc(state.errorMsg) +
          '</span><button type="button" class="ct-cop-mini-btn" data-cop-action="clear-err">Close</button></div>'
        : "";

      var reviewHtml = renderReviewHtml(state.response, state.normalizedAtRun, state.selectedMap, false);

      containerEl.innerHTML =
        '<div class="ct-cop-box">' +
        '<div class="ct-cop-head">' +
        '<div class="ct-cop-title">' +
        iconSparkleHtml() +
        "<span>AI Question Copilot</span>" +
        '<span class="ct-cop-sub">' +
        (qs.length > 0 ? qs.length + " staged · instant local + free AI" : "generate or edit with natural prompts") +
        "</span></div>" +
        undoBtn +
        "</div>" +
        '<div class="ct-cop-input-row">' +
        '<input type="text" class="ct-cop-input" data-cop-input value="' +
        esc(state.prompt) +
        '" placeholder="' +
        esc(placeholder) +
        '"' +
        (state.running ? " disabled" : "") +
        ">" +
        '<button type="button" class="ct-cop-run" data-cop-action="run"' +
        (state.running || !state.prompt.trim() ? " disabled" : "") +
        ">" +
        iconSparkleHtml() +
        (state.running ? "Thinking..." : "Run") +
        "</button></div>" +
        '<div class="ct-cop-chips">' + chipsHtml + "</div>" +
        errHtml +
        reviewHtml +
        "</div>";

      var inputEl = containerEl.querySelector("[data-cop-input]");
      if (inputEl) {
        inputEl.addEventListener("input", function () {
          state.prompt = inputEl.value;
          var runBtn = containerEl.querySelector('[data-cop-action="run"]');
          if (runBtn) runBtn.disabled = state.running || !state.prompt.trim();
        });
        inputEl.addEventListener("keydown", function (e) {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            runPrompt();
          }
        });
      }

      containerEl.querySelectorAll("[data-cop-chip]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var idx = parseInt(btn.getAttribute("data-cop-chip"), 10);
          var list = getQs().length > 0 ? CHIPS_WITH_QUESTIONS : CHIPS_EMPTY;
          if (list[idx]) {
            state.prompt = list[idx].prompt;
            runPrompt(list[idx].prompt);
          }
        });
      });

      containerEl.querySelectorAll("[data-cop-op]").forEach(function (chk) {
        chk.addEventListener("change", function () {
          var pos = parseInt(chk.getAttribute("data-cop-op"), 10);
          state.selectedMap[pos] = chk.checked;
          render();
        });
      });

      containerEl.querySelectorAll("[data-cop-action]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var act = btn.getAttribute("data-cop-action");
          if (act === "run") runPrompt();
          else if (act === "dismiss") {
            state.response = null;
            state.selectedMap = {};
            render();
          } else if (act === "clear-err") {
            state.errorMsg = "";
            render();
          } else if (act === "select-all" && state.response) {
            (state.response.ops || []).forEach(function (_, i) { state.selectedMap[i] = true; });
            render();
          } else if (act === "select-none" && state.response) {
            state.selectedMap = {};
            render();
          } else if (act === "apply") {
            applySelected();
          } else if (act === "undo") {
            undoLast();
          }
        });
      });

      renderMath(containerEl);
    }

    async function runPrompt(overridePrompt) {
      var clean = String(overridePrompt !== undefined ? overridePrompt : state.prompt).trim();
      if (!clean || state.running) return;
      state.prompt = clean;
      state.running = true;
      state.errorMsg = "";
      render();
      try {
        var ctx = getCtx();
        var defaultSec = ctx.default_section || ctx.section_name || "Section A";
        var norm = buildNormalizedQuestions(getQs(), defaultSec);
        state.normalizedAtRun = norm;
        var res = await callBackendCopilot(clean, norm, {
          exam_name: ctx.exam_name || "",
          section_name: ctx.section_name || defaultSec,
          default_section: defaultSec
        });
        state.response = res;
        state.selectedMap = {};
        (res.ops || []).forEach(function (_, i) { state.selectedMap[i] = true; });
      } catch (err) {
        state.errorMsg = (err && err.message) || "Could not run AI Copilot.";
        state.response = null;
      } finally {
        state.running = false;
        render();
      }
    }

    function applySelected() {
      if (!state.response) return;
      var cur = getQs();
      var snap = cur.map(function (q) { return Object.assign({}, q); });
      var ctx = getCtx();
      var defaultSec = ctx.default_section || ctx.section_name || "Section A";
      var out = applyOpsToStagedList(cur, state.response.ops || [], state.selectedMap, defaultSec);
      state.undoStack = state.undoStack.slice(-9).concat([snap]);
      if (typeof opts.setQuestions === "function") opts.setQuestions(out.nextQuestions);
      state.response = null;
      state.selectedMap = {};
      state.prompt = "";
      if (typeof opts.onAfterApply === "function") opts.onAfterApply(out.nextQuestions, out.counts);
      var parts = [];
      if (out.counts.updated) parts.push(out.counts.updated + " updated");
      if (out.counts.removed) parts.push(out.counts.removed + " removed");
      if (out.counts.added) parts.push(out.counts.added + " added");
      toast(parts.length ? "Applied Copilot changes (" + parts.join(", ") + ")." : "Copilot changes applied.", "ok");
      render();
    }

    function undoLast() {
      if (!state.undoStack.length) return;
      var prev = state.undoStack.pop();
      if (typeof opts.setQuestions === "function") opts.setQuestions(prev);
      state.response = null;
      state.selectedMap = {};
      if (typeof opts.onAfterApply === "function") opts.onAfterApply(prev, { undone: true });
      toast("Undid last Copilot change.", "ok");
      render();
    }

    render();

    return {
      refresh: function () {
        if (!state.running) render();
      },
      reset: function () {
        state.response = null;
        state.errorMsg = "";
        state.selectedMap = {};
        render();
      }
    };
  }

  // -------------------------------------------------------------------------
  // 2. Saved Exam Section Copilot Modal (Live Exam Questions Page)
  // -------------------------------------------------------------------------
  function openSavedModal(opts) {
    opts = opts || {};
    var sectionId = opts.sectionId;
    var sectionName = opts.sectionName || "Section A";
    var examName = opts.examName || "";
    if (!sectionId) return;

    var existing = document.getElementById("ctSavedCopilotOverlay");
    if (existing) existing.remove();

    var overlay = document.createElement("div");
    overlay.id = "ctSavedCopilotOverlay";
    overlay.className = "ct-cop-modal-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    document.body.appendChild(overlay);

    var state = {
      loading: true,
      questions: [],
      prompt: "",
      running: false,
      applying: false,
      undoing: false,
      errorMsg: "",
      appliedBanner: "",
      response: null,
      normalizedAtRun: [],
      selectedMap: {},
      undoStack: [],
      mutated: false
    };

    function closeModal() {
      if (state.running || state.applying || state.undoing) return;
      document.removeEventListener("keydown", onEsc);
      overlay.remove();
      if (state.mutated && typeof opts.onCloseAfterMutation === "function") {
        opts.onCloseAfterMutation(state.questions);
      }
    }

    function onEsc(e) {
      if (e.key === "Escape") closeModal();
    }
    document.addEventListener("keydown", onEsc);

    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeModal();
    });

    async function fetchQuestions() {
      state.loading = true;
      renderModal();
      try {
        var res = await fetch("/teacher/exam_section/" + sectionId + "/questions_json");
        var data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error((data && data.message) || "Could not load section questions.");
        }
        state.questions = data.questions || [];
        if (data.section_name) sectionName = data.section_name;
        if (data.exam_name) examName = data.exam_name;
      } catch (err) {
        state.errorMsg = (err && err.message) || "Failed to load saved questions.";
      } finally {
        state.loading = false;
        renderModal();
      }
    }

    async function runPrompt(overridePrompt) {
      var clean = String(overridePrompt !== undefined ? overridePrompt : state.prompt).trim();
      if (!clean || state.running || state.applying || state.loading) return;
      state.prompt = clean;
      state.running = true;
      state.errorMsg = "";
      state.appliedBanner = "";
      renderModal();
      try {
        var norm = buildNormalizedQuestions(state.questions, sectionName);
        state.normalizedAtRun = norm;
        var res = await callBackendCopilot(clean, norm, {
          exam_name: examName,
          section_name: sectionName,
          default_section: sectionName
        });
        state.response = res;
        state.selectedMap = {};
        (res.ops || []).forEach(function (_, i) { state.selectedMap[i] = true; });
      } catch (err) {
        state.errorMsg = (err && err.message) || "Could not run AI Copilot.";
        state.response = null;
      } finally {
        state.running = false;
        renderModal();
      }
    }

    async function applySelected() {
      if (!state.response || state.applying) return;
      var ops = state.response.ops || [];
      var updates = [];
      var removeIds = [];
      var additions = [];

      ops.forEach(function (op, pos) {
        if (!state.selectedMap[pos]) return;
        if (op.op === "update") {
          var qRow = state.questions[Number(op.index) - 1];
          var qid = Number(op.id != null ? op.id : (qRow && qRow.id));
          if (qid > 0) updates.push({ id: qid, patch: op.patch || {} });
        } else if (op.op === "remove") {
          var rmRow = state.questions[Number(op.index) - 1];
          var rmid = Number(op.id != null ? op.id : (rmRow && rmRow.id));
          if (rmid > 0) removeIds.push(rmid);
        } else if (op.op === "add" && op.question) {
          additions.push(op.question);
        }
      });

      if (!updates.length && !removeIds.length && !additions.length) {
        state.errorMsg = "Select at least one change to apply.";
        renderModal();
        return;
      }

      state.applying = true;
      state.errorMsg = "";
      renderModal();
      try {
        var res = await fetch("/teacher/exam_section/" + sectionId + "/apply_ai_ops", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRFToken": getCsrfToken()
          },
          body: JSON.stringify({
            updates: updates,
            remove_ids: removeIds,
            additions: additions
          })
        });
        var data = await res.json().catch(function () { return null; });
        if (!res.ok || !data || !data.ok) {
          throw new Error((data && data.message) || "Could not save AI Copilot changes.");
        }
        if (data.undo_payload) {
          state.undoStack = state.undoStack.slice(-9).concat([data.undo_payload]);
        }
        state.mutated = true;
        state.response = null;
        state.selectedMap = {};
        state.prompt = "";
        state.appliedBanner = data.message || "Applied AI Copilot changes.";
        toast(state.appliedBanner, "ok");
        await fetchQuestions();
        if (typeof opts.onApplied === "function") opts.onApplied(state.questions);
      } catch (err) {
        state.errorMsg = (err && err.message) || "Error applying changes.";
      } finally {
        state.applying = false;
        renderModal();
      }
    }

    async function undoLastApply() {
      if (!state.undoStack.length || state.undoing || state.applying) return;
      var last = state.undoStack[state.undoStack.length - 1];
      state.undoing = true;
      state.errorMsg = "";
      renderModal();
      try {
        var res = await fetch("/teacher/exam_section/" + sectionId + "/apply_ai_ops", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRFToken": getCsrfToken()
          },
          body: JSON.stringify({ undo_restore: last })
        });
        var data = await res.json().catch(function () { return null; });
        if (!res.ok || !data || !data.ok) {
          throw new Error((data && data.message) || "Could not revert changes.");
        }
        state.undoStack.pop();
        state.mutated = true;
        state.appliedBanner = "Reverted last AI Copilot changes.";
        toast(state.appliedBanner, "ok");
        await fetchQuestions();
        if (typeof opts.onApplied === "function") opts.onApplied(state.questions);
      } catch (err) {
        state.errorMsg = (err && err.message) || "Could not undo last apply.";
      } finally {
        state.undoing = false;
        renderModal();
      }
    }

    function renderModal() {
      var busy = state.running || state.applying || state.undoing || state.loading;
      var chips = state.questions.length > 0 ? CHIPS_WITH_QUESTIONS : CHIPS_EMPTY;
      var placeholder =
        state.questions.length > 0
          ? 'e.g. "Check if all answers are correct", "Remove question 10", "Remove explanations", "Rewrite Q4"'
          : 'e.g. "Generate 5 multiple-choice questions on Quadratic Equations with KaTeX math"';

      var chipsHtml = chips
        .map(function (c, i) {
          return (
            '<button type="button" class="ct-cop-chip" data-cop-chip="' + i + '"' + (busy ? " disabled" : "") + ">" +
            esc(c.label) +
            "</button>"
          );
        })
        .join("");

      var appliedHtml = state.appliedBanner
        ? '<div class="ct-cop-banner" role="status"><span style="font-weight:600;color:var(--tc-ink,var(--ct-ink));">' +
          esc(state.appliedBanner) +
          "</span>" +
          (state.undoStack.length
            ? '<button type="button" class="ct-cop-mini-btn" data-cop-action="undo"' +
              (busy ? " disabled" : "") +
              ">" +
              iconUndoHtml() +
              (state.undoing ? " Undoing..." : " Undo Last Apply") +
              "</button>"
            : "") +
          "</div>"
        : "";

      var errHtml = state.errorMsg
        ? '<div class="ct-cop-banner ct-cop-banner--err" role="alert"><span>' +
          esc(state.errorMsg) +
          '</span><button type="button" class="ct-cop-mini-btn" data-cop-action="clear-err">Dismiss</button></div>'
        : "";

      var bodyReview = state.loading
        ? '<div style="padding:18px;text-align:center;font-size:13px;color:var(--tc-ink-3,var(--ct-ink-3));">Loading saved section questions...</div>'
        : state.response
          ? renderReviewHtml(state.response, state.normalizedAtRun, state.selectedMap, state.applying)
          : '<div style="padding:12px 14px;border-radius:10px;border:1px dashed var(--tc-line-2,var(--ct-line-2));font-size:12.5px;color:var(--tc-ink-3,var(--ct-ink-3));line-height:1.55;">Try instructions like <strong>&quot;Check if all answers are correct&quot;</strong>, <strong>&quot;Remove explanations and delete Q10&quot;</strong>, <strong>&quot;Format all math in KaTeX&quot;</strong>, <strong>&quot;Set Q3 answer to B&quot;</strong>, or <strong>&quot;Add 3 similar questions&quot;</strong>. Every change is shown in a diff preview before saving, and existing diagrams are preserved automatically.</div>';

      var footUndo = state.undoStack.length
        ? '<button type="button" class="ct-cop-mini-btn" data-cop-action="undo"' +
          (busy ? " disabled" : "") +
          ">" +
          iconUndoHtml() +
          (state.undoing ? " Undoing..." : " Undo Last Apply (" + state.undoStack.length + ")") +
          "</button>"
        : "<span></span>";

      overlay.innerHTML =
        '<div class="ct-cop-modal">' +
        '<div class="ct-cop-modal__head">' +
        '<div><h3>AI Question Copilot</h3><p>' +
        esc(sectionName) +
        " · " +
        state.questions.length +
        " saved question" +
        (state.questions.length === 1 ? "" : "s") +
        " · diagrams preserved automatically</p></div>" +
        '<button type="button" class="ct-cop-mini-btn" data-cop-action="close"' +
        (busy ? " disabled" : "") +
        ' aria-label="Close">Close</button>' +
        "</div>" +
        '<div class="ct-cop-modal__body">' +
        '<div class="ct-cop-box">' +
        '<div class="ct-cop-head"><span class="ct-cop-title">' +
        iconSparkleHtml() +
        '<span>Prompt your question bank</span></span><span class="ct-cop-sub">Simple edits run offline ($0) · Audits use free AI</span></div>' +
        '<div class="ct-cop-input-row">' +
        '<input type="text" class="ct-cop-input" data-cop-input value="' +
        esc(state.prompt) +
        '" placeholder="' +
        esc(placeholder) +
        '"' +
        (busy ? " disabled" : "") +
        ">" +
        '<button type="button" class="ct-cop-run" data-cop-action="run"' +
        (busy || !state.prompt.trim() ? " disabled" : "") +
        ">" +
        iconSparkleHtml() +
        (state.running ? "Thinking..." : "Run") +
        "</button></div>" +
        '<div class="ct-cop-chips">' + chipsHtml + "</div>" +
        "</div>" +
        appliedHtml +
        errHtml +
        bodyReview +
        "</div>" +
        '<div class="ct-cop-modal__foot">' +
        footUndo +
        '<button type="button" class="ct-cop-mini-btn ct-cop-mini-btn--primary" data-cop-action="close"' +
        (busy ? " disabled" : "") +
        ">Done</button>" +
        "</div></div>";

      var inputEl = overlay.querySelector("[data-cop-input]");
      if (inputEl) {
        inputEl.addEventListener("input", function () {
          state.prompt = inputEl.value;
          var runBtn = overlay.querySelector('[data-cop-action="run"]');
          if (runBtn) runBtn.disabled = busy || !state.prompt.trim();
        });
        inputEl.addEventListener("keydown", function (e) {
          if (e.key === "Enter") {
            e.preventDefault();
            runPrompt();
          }
        });
        if (!busy && !state.response) {
          try { inputEl.focus(); } catch (e) {}
        }
      }

      overlay.querySelectorAll("[data-cop-chip]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var idx = parseInt(btn.getAttribute("data-cop-chip"), 10);
          var list = state.questions.length > 0 ? CHIPS_WITH_QUESTIONS : CHIPS_EMPTY;
          if (list[idx]) runPrompt(list[idx].prompt);
        });
      });

      overlay.querySelectorAll("[data-cop-op]").forEach(function (chk) {
        chk.addEventListener("change", function () {
          var pos = parseInt(chk.getAttribute("data-cop-op"), 10);
          state.selectedMap[pos] = chk.checked;
          renderModal();
        });
      });

      overlay.querySelectorAll("[data-cop-action]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var act = btn.getAttribute("data-cop-action");
          if (act === "close") closeModal();
          else if (act === "run") runPrompt();
          else if (act === "dismiss") {
            state.response = null;
            state.selectedMap = {};
            renderModal();
          } else if (act === "clear-err") {
            state.errorMsg = "";
            renderModal();
          } else if (act === "select-all" && state.response) {
            (state.response.ops || []).forEach(function (_, i) { state.selectedMap[i] = true; });
            renderModal();
          } else if (act === "select-none" && state.response) {
            state.selectedMap = {};
            renderModal();
          } else if (act === "apply") {
            applySelected();
          } else if (act === "undo") {
            undoLastApply();
          }
        });
      });

      renderMath(overlay);
    }

    fetchQuestions();
  }

  global.CogniTaraAiCopilot = {
    mountStaged: mountStaged,
    openSavedModal: openSavedModal,
    applyOpsToStagedList: applyOpsToStagedList,
    resolveAnswerLetter: resolveAnswerLetter
  };
})(window);
