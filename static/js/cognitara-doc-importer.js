/**
 * CogniTara Offline Smart Document Importer Helper
 * - Extracts text from digital PDFs via vendored /static/vendor/pdfjs/pdf.min.js (100% offline)
 *   with automatic 2-column exam layout detection (WAEC/JAMB style)
 * - Detects scanned PDFs (< 45 chars/page) and renders crisp page JPEGs onto <canvas> for Vision AI Rescue
 * - Compresses uploaded phone photos safely before sending to /teacher/api/parse_document
 * - Uploads Word (.docx), Excel (.xlsx), CSV, TXT, RTF directly to Flask Layer 1 offline parser
 */
(function (global) {
  "use strict";

  var pdfJsPromise = null;

  function ensurePdfJs() {
    if (global.pdfjsLib) return Promise.resolve(global.pdfjsLib);
    if (pdfJsPromise) return pdfJsPromise;
    pdfJsPromise = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "/static/vendor/pdfjs/pdf.min.js";
      s.async = true;
      s.onload = function () {
        if (global.pdfjsLib) {
          global.pdfjsLib.GlobalWorkerOptions.workerSrc = "/static/vendor/pdfjs/pdf.worker.min.js";
          resolve(global.pdfjsLib);
        } else {
          reject(new Error("Local PDF reader failed to initialize."));
        }
      };
      s.onerror = function () {
        reject(new Error("Could not load local PDF reader (/static/vendor/pdfjs/pdf.min.js)."));
      };
      document.head.appendChild(s);
    });
    return pdfJsPromise;
  }

  function compressImageFile(file, maxDim, quality) {
    maxDim = maxDim || 1400;
    quality = quality || 0.84;
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          URL.revokeObjectURL(url);
          var w = img.naturalWidth || 1;
          var h = img.naturalHeight || 1;
          if (Math.max(w, h) > maxDim) {
            var sc = maxDim / Math.max(w, h);
            w = Math.max(1, Math.round(w * sc));
            h = Math.max(1, Math.round(h * sc));
          }
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", quality));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Could not read image file."));
      };
      img.src = url;
    });
  }

  async function extractPdfClient(file, onProgress) {
    var pdfjsLib = await ensurePdfJs();
    var buf = await file.arrayBuffer();
    var pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    var numPages = Math.min(pdf.numPages, 35);
    var pageTexts = [];
    var totalChars = 0;

    for (var p = 1; p <= numPages; p++) {
      if (typeof onProgress === "function") {
        onProgress("Reading PDF page " + p + " of " + numPages + "...");
      }
      var page = await pdf.getPage(p);
      var vp = page.getViewport({ scale: 1 });
      var content = await page.getTextContent();
      var items = (content.items || [])
        .map(function (it) {
          return {
            str: String(it.str || ""),
            x: Number((it.transform && it.transform[4]) || 0),
            y: Number((it.transform && it.transform[5]) || 0),
            w: Number(it.width || 0),
          };
        })
        .filter(function (it) {
          return it.str.trim().length > 0;
        });

      // Detect 2-column exam sheets
      var midX = vp.width * 0.48;
      var leftCount = items.filter(function (i) { return i.x + i.w < midX + 12; }).length;
      var rightCount = items.filter(function (i) { return i.x > midX - 8; }).length;
      var crossCount = items.filter(function (i) { return i.x < midX - 15 && i.x + i.w > midX + 20; }).length;
      var isTwoCol = leftCount >= 14 && rightCount >= 14 && crossCount <= Math.min(leftCount, rightCount) * 0.18;

      var groups = isTwoCol
        ? [
            items.filter(function (i) { return i.x < midX; }),
            items.filter(function (i) { return i.x >= midX; }),
          ]
        : [items];

      var colTexts = [];
      for (var g = 0; g < groups.length; g++) {
        var grp = groups[g];
        grp.sort(function (a, b) {
          return Math.abs(b.y - a.y) > 4 ? b.y - a.y : a.x - b.x;
        });
        var lines = [];
        var curY = null;
        var curLine = [];
        function flushLine() {
          if (!curLine.length) return;
          curLine.sort(function (a, b) { return a.x - b.x; });
          var s = "";
          for (var k = 0; k < curLine.length; k++) {
            if (k > 0) {
              var gap = curLine[k].x - curLine[k - 1].x;
              s += gap > 40 ? "   " : " ";
            }
            s += curLine[k].str;
          }
          var cleaned = s.replace(/\s{4,}/g, "   ").trim();
          if (cleaned) lines.push(cleaned);
          curLine = [];
        }
        for (var j = 0; j < grp.length; j++) {
          var it = grp[j];
          if (curY === null || Math.abs(it.y - curY) > 4.5) {
            flushLine();
            curY = it.y;
          }
          curLine.push({ x: it.x, str: it.str });
        }
        flushLine();
        colTexts.push(lines.join("\n"));
      }
      var joined = colTexts.join("\n").trim();
      totalChars += joined.replace(/\s+/g, "").length;
      if (joined) pageTexts.push(joined);
    }

    var isScanned = totalChars / Math.max(numPages, 1) < 45;
    var pageImages = [];
    if (isScanned) {
      var scanLimit = Math.min(pdf.numPages, 6);
      for (var sp = 1; sp <= scanLimit; sp++) {
        if (typeof onProgress === "function") {
          onProgress("Scanned PDF detected. Rendering page " + sp + " of " + scanLimit + " for Vision AI...");
        }
        var spPage = await pdf.getPage(sp);
        var baseVp = spPage.getViewport({ scale: 1 });
        var targetScale = Math.min(2.0, 1400 / Math.max(baseVp.width, baseVp.height, 1));
        var svp = spPage.getViewport({ scale: Math.max(1.2, targetScale) });
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(svp.width);
        canvas.height = Math.round(svp.height);
        var ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await spPage.render({ canvasContext: ctx, viewport: svp }).promise;
        pageImages.push(canvas.toDataURL("image/jpeg", 0.82));
      }
    }

    return {
      text: pageTexts.join("\n\n"),
      isScanned: isScanned,
      images: pageImages,
      pageCount: pdf.numPages,
    };
  }

  function getCsrfToken() {
    var m = document.querySelector('meta[name="csrf-token"]');
    return m ? m.getAttribute("content") || "" : "";
  }

  async function parseFileViaOfflineBackend(file, opts) {
    opts = opts || {};
    var onProgress = opts.onProgress;
    var defaultSection = opts.defaultSection || "Section A";
    var useAi = Boolean(opts.useAi);
    var instructionHint = opts.instructionHint || "";
    var name = (file && file.name) || "document";
    var lower = name.toLowerCase();
    var csrf = getCsrfToken();

    if (lower.endsWith(".pdf")) {
      var pdfRes = await extractPdfClient(file, onProgress);
      if (typeof onProgress === "function") {
        onProgress(pdfRes.isScanned ? "Running AI Rescue on scanned PDF pages..." : "Extracting exam questions...");
      }
      var res = await fetch("/teacher/api/parse_document", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
        body: JSON.stringify({
          filename: name,
          text: pdfRes.text,
          images: pdfRes.images,
          default_section: defaultSection,
          use_ai: useAi || pdfRes.isScanned,
          instruction_hint: instructionHint,
        }),
      });
      var data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || data.error || "Could not parse PDF.");
      data._images = pdfRes.images;
      return data;
    }

    if (/\.(png|jpe?g|webp|bmp)$/i.test(lower) || (file.type && file.type.indexOf("image/") === 0)) {
      if (typeof onProgress === "function") onProgress("Preparing photo for Vision AI extraction...");
      var imgUrl = await compressImageFile(file, 1400, 0.84);
      var imgRes = await fetch("/teacher/api/parse_document", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
        body: JSON.stringify({
          filename: name,
          text: "",
          images: [imgUrl],
          default_section: defaultSection,
          use_ai: true,
          instruction_hint: instructionHint,
        }),
      });
      var imgData = await imgRes.json();
      if (!imgRes.ok || !imgData.ok) throw new Error(imgData.message || imgData.error || "Could not scan photo.");
      imgData._images = [imgUrl];
      return imgData;
    }

    // Word (.docx), Excel (.xlsx), CSV, TXT, RTF -> multipart to Python offline Layer 1
    if (typeof onProgress === "function") onProgress("Parsing " + name + " locally...");
    var fd = new FormData();
    fd.append("file", file);
    fd.append("default_section", defaultSection);
    if (useAi) fd.append("use_ai", "1");
    if (instructionHint) fd.append("instruction_hint", instructionHint);
    var fRes = await fetch("/teacher/api/parse_document", {
      method: "POST",
      headers: { "X-CSRFToken": csrf },
      body: fd,
    });
    var fData = await fRes.json();
    if (!fRes.ok || !fData.ok) throw new Error(fData.message || fData.error || "Could not parse document.");
    return fData;
  }

  async function parseTextOrAiViaOfflineBackend(payload) {
    var csrf = getCsrfToken();
    var res = await fetch("/teacher/api/parse_document", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
      body: JSON.stringify(payload || {}),
    });
    var data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.message || data.error || "Could not parse text.");
    return data;
  }

  function renderMathInNode(el) {
    if (!el || typeof global.renderMathInElement !== "function") return;
    try {
      global.renderMathInElement(el, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
          { left: "\\[", right: "\\]", display: true },
        ],
        throwOnError: false,
      });
    } catch (_) {}
  }

  global.CogniTaraDocImporter = {
    parseFile: parseFileViaOfflineBackend,
    parseTextOrAi: parseTextOrAiViaOfflineBackend,
    renderMath: renderMathInNode,
  };
})(window);
