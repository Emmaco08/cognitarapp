"""
CogniTara Smart Document-to-Questions Parser & Zero-Cost AI Rescue Service.

Layer 1 (100% offline, instant, $0):
- Extracts structured text, formatting hints (bold/underline/highlight answers),
  Word OMML math equations (converted to KaTeX LaTeX), and embedded diagrams
  directly from `.docx`, `.xlsx`, `.csv`, `.txt`, `.md`, and `.rtf` files using
  only Python stdlib + already-bundled `openpyxl` and `Pillow`.
- Parses real exam layouts: numbered questions (`1.`, `Q1`, `(1)`), vertical or
  inline options (`A.` to `D.`), inline answers (`Ans: B`, `*B`, bold option),
  end-of-paper Answer Keys (`1. B  2. A ...`), sections, and explanations.

Layer 2 (Free Multi-Provider AI Rescue when online):
- Used automatically for scanned PDFs, phone photos, or low-confidence messy docs,
  or on demand when the teacher clicks "AI Clean-Up / Fill Answers".
- Supports School BYOK (free Gemini / Groq / NVIDIA NIM / OpenRouter key stored
  encrypted in `school_settings`) OR proxying via `cognitara.net` using the PC's
  signed Ed25519 license lease so no founder secret is ever bundled in the `.exe`.
"""

from __future__ import annotations

import base64
import csv
import hashlib
import io
import json
import os
import re
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image

try:
    from cryptography.fernet import Fernet
except Exception:  # pragma: no cover
    Fernet = None  # type: ignore

# XML namespaces used in Microsoft Word (.docx)
NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
NS_M = "http://schemas.openxmlformats.org/officeDocument/2006/math"
NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS_REL = "http://schemas.openxmlformats.org/package/2006/relationships"

W_TAG = f"{{{NS_W}}}"
M_TAG = f"{{{NS_M}}}"
A_TAG = f"{{{NS_A}}}"
R_ATTR = f"{{{NS_R}}}"

# Default free-tier provider configs (December 2026 verified endpoints & models)
AI_PROVIDER_DEFAULTS: Dict[str, Dict[str, str]] = {
    "gemini": {
        "label": "Google Gemini (Free Tier)",
        "text_model": "gemini-2.5-flash",
        "vision_model": "gemini-2.5-flash",
    },
    "groq": {
        "label": "Groq (Free Tier)",
        "text_model": "meta-llama/llama-4-scout-17b-16e-instruct",
        "vision_model": "meta-llama/llama-4-scout-17b-16e-instruct",
    },
    "nvidia": {
        "label": "NVIDIA NIM (Free Developer API)",
        "text_model": "nvidia/nemotron-3.5-lightning-30b-a3b",
        "vision_model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
    },
    "openrouter": {
        "label": "OpenRouter (Free Models Router)",
        "text_model": "openrouter/free",
        "vision_model": "openrouter/free",
    },
}

RETIRED_NVIDIA_MODELS = frozenset({
    "meta/llama-3.3-70b-instruct",
    "nvidia/llama-3.3-nemotron-super-49b-v1",
    "qwen/qwen2.5-72b-instruct",
    "nvidia/nemotron-nano-12b-v2-vl",
    "nvidia/llama-3.1-nemotron-nano-vl-8b-v1",
    "meta/llama-3.2-90b-vision-instruct",
    "meta/muse-glimmer-30b",
    "google/gemma-3-12b-it",
    "google/gemma-3-4b-it",
    "nvidia/cosmos-reason2-8b",
    "qwen/qwen3-coder-480b-a35b-instruct",
})

NVIDIA_FALLBACK_TEXT_MODELS: Tuple[str, ...] = (
    "nvidia/nemotron-3.5-lightning-30b-a3b",
    "nvidia/nemotron-3.5-super-vl-120b-a12b",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
    "nvidia/nemotron-3.5-bolt-e4b",
)

NVIDIA_FALLBACK_VISION_MODELS: Tuple[str, ...] = (
    "nvidia/nemotron-3.5-super-vl-120b-a12b",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
    "nvidia/nemotron-3.5-bolt-e4b",
)


def normalize_nvidia_model(raw_model: str, has_vision: bool = False) -> str:
    """Remap retired/404/410 NVIDIA NIM model IDs to live verified Nemotron 3.5 models."""
    clean = (raw_model or "").strip()
    fallback = (
        AI_PROVIDER_DEFAULTS["nvidia"]["vision_model"]
        if has_vision
        else AI_PROVIDER_DEFAULTS["nvidia"]["text_model"]
    )
    if not clean:
        return fallback
    low = clean.lower()
    if low in RETIRED_NVIDIA_MODELS:
        return fallback
    # Nemotron 3.5 Lightning is text-only; auto-route image OCR to Super VL
    if has_vision and low == "nvidia/nemotron-3.5-lightning-30b-a3b":
        return AI_PROVIDER_DEFAULTS["nvidia"]["vision_model"]
    return clean

MAX_UPLOAD_IMAGES = 12
MAX_DIAGRAM_DIM = 1200


def _fernet_for_secret(app_secret: str) -> Optional[Any]:
    if Fernet is None:
        return None
    digest = hashlib.sha256((app_secret or "cognitara-local-ai-key").encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_local_api_key(plain: str, app_secret: str) -> str:
    clean = (plain or "").strip()
    if not clean:
        return ""
    f = _fernet_for_secret(app_secret)
    if f is None:
        return "b64:" + base64.b64encode(clean.encode("utf-8")).decode("ascii")
    return "enc:" + f.encrypt(clean.encode("utf-8")).decode("ascii")


def decrypt_local_api_key(stored: str, app_secret: str) -> str:
    raw = (stored or "").strip()
    if not raw:
        return ""
    if raw.startswith("enc:"):
        f = _fernet_for_secret(app_secret)
        if f is None:
            return ""
        try:
            return f.decrypt(raw[4:].encode("ascii")).decode("utf-8")
        except Exception:
            return ""
    if raw.startswith("b64:"):
        try:
            return base64.b64decode(raw[4:].encode("ascii")).decode("utf-8")
        except Exception:
            return ""
    return raw


def mask_api_key(key: str) -> str:
    clean = (key or "").strip()
    if not clean:
        return ""
    if len(clean) <= 10:
        return clean[:2] + "****" + clean[-2:]
    return clean[:6] + "..." + clean[-4:]


# ---------------------------------------------------------------------------
# Word OMML (<m:oMath>) to KaTeX LaTeX converter
# ---------------------------------------------------------------------------

_OMML_SYMBOL_MAP = {
    "\u00d7": r"\times ",
    "\u00f7": r"\div ",
    "\u00b1": r"\pm ",
    "\u2213": r"\mp ",
    "\u2264": r"\le ",
    "\u2265": r"\ge ",
    "\u2260": r"\ne ",
    "\u2248": r"\approx ",
    "\u221e": r"\infty ",
    "\u03c0": r"\pi ",
    "\u03b8": r"\theta ",
    "\u03b1": r"\alpha ",
    "\u03b2": r"\beta ",
    "\u03b3": r"\gamma ",
    "\u03b4": r"\delta ",
    "\u0394": r"\Delta ",
    "\u03bb": r"\lambda ",
    "\u03bc": r"\mu ",
    "\u03c3": r"\sigma ",
    "\u03a3": r"\Sigma ",
    "\u03c9": r"\omega ",
    "\u03a9": r"\Omega ",
    "\u00b0": r"^\circ ",
    "\u221a": r"\sqrt",
    "\u2192": r"\rightarrow ",
    "\u2190": r"\leftarrow ",
    "\u21cc": r"\rightleftharpoons ",
    "\u222b": r"\int ",
    "\u2211": r"\sum ",
}


def _clean_omml_text(text: str) -> str:
    out = []
    for ch in text:
        if ch in _OMML_SYMBOL_MAP:
            out.append(_OMML_SYMBOL_MAP[ch])
        else:
            out.append(ch)
    return "".join(out)


def _omml_node_to_latex(node: ET.Element) -> str:
    tag = node.tag.split("}")[-1] if "}" in node.tag else node.tag

    if tag == "t":
        return _clean_omml_text(node.text or "")

    if tag == "f":  # Fraction
        num = node.find(f"{M_TAG}num")
        den = node.find(f"{M_TAG}den")
        num_tex = _omml_children_to_latex(num).strip() if num is not None else ""
        den_tex = _omml_children_to_latex(den).strip() if den is not None else ""
        return rf"\frac{{{num_tex}}}{{{den_tex}}}"

    if tag == "sSup":  # Superscript
        e = node.find(f"{M_TAG}e")
        sup = node.find(f"{M_TAG}sup")
        base_tex = _omml_children_to_latex(e).strip() if e is not None else ""
        sup_tex = _omml_children_to_latex(sup).strip() if sup is not None else ""
        return f"{base_tex}^{{{sup_tex}}}"

    if tag == "sSub":  # Subscript
        e = node.find(f"{M_TAG}e")
        sub = node.find(f"{M_TAG}sub")
        base_tex = _omml_children_to_latex(e).strip() if e is not None else ""
        sub_tex = _omml_children_to_latex(sub).strip() if sub is not None else ""
        return f"{base_tex}_{{{sub_tex}}}"

    if tag == "sSubSup":  # Subscript + Superscript
        e = node.find(f"{M_TAG}e")
        sub = node.find(f"{M_TAG}sub")
        sup = node.find(f"{M_TAG}sup")
        base_tex = _omml_children_to_latex(e).strip() if e is not None else ""
        sub_tex = _omml_children_to_latex(sub).strip() if sub is not None else ""
        sup_tex = _omml_children_to_latex(sup).strip() if sup is not None else ""
        return f"{base_tex}_{{{sub_tex}}}^{{{sup_tex}}}"

    if tag == "rad":  # Radical / Square root
        deg = node.find(f"{M_TAG}deg")
        e = node.find(f"{M_TAG}e")
        deg_tex = _omml_children_to_latex(deg).strip() if deg is not None else ""
        body_tex = _omml_children_to_latex(e).strip() if e is not None else ""
        if deg_tex:
            return rf"\sqrt[{deg_tex}]{{{body_tex}}}"
        return rf"\sqrt{{{body_tex}}}"

    if tag == "nary":  # Integral / Sum / Product
        pr = node.find(f"{M_TAG}naryPr")
        chr_el = pr.find(f"{M_TAG}chr") if pr is not None else None
        op_char = chr_el.attrib.get(f"{M_TAG}val", "\u222b") if chr_el is not None else "\u222b"
        op_tex = _OMML_SYMBOL_MAP.get(op_char, r"\int ").strip()
        sub = node.find(f"{M_TAG}sub")
        sup = node.find(f"{M_TAG}sup")
        e = node.find(f"{M_TAG}e")
        sub_tex = _omml_children_to_latex(sub).strip() if sub is not None else ""
        sup_tex = _omml_children_to_latex(sup).strip() if sup is not None else ""
        body_tex = _omml_children_to_latex(e).strip() if e is not None else ""
        res = op_tex
        if sub_tex:
            res += f"_{{{sub_tex}}}"
        if sup_tex:
            res += f"^{{{sup_tex}}}"
        return f"{res} {body_tex}".strip()

    if tag == "d":  # Delimiters (parentheses, brackets)
        pr = node.find(f"{M_TAG}dPr")
        beg = "("
        end = ")"
        if pr is not None:
            beg_el = pr.find(f"{M_TAG}begChr")
            end_el = pr.find(f"{M_TAG}endChr")
            if beg_el is not None:
                beg = beg_el.attrib.get(f"{M_TAG}val", "(")
            if end_el is not None:
                end = end_el.attrib.get(f"{M_TAG}val", ")")
        parts = [_omml_children_to_latex(ch).strip() for ch in node.findall(f"{M_TAG}e")]
        return f"{beg}{', '.join(parts)}{end}"

    if tag == "acc":  # Accent (bar, hat, vec)
        pr = node.find(f"{M_TAG}accPr")
        chr_el = pr.find(f"{M_TAG}chr") if pr is not None else None
        acc_val = chr_el.attrib.get(f"{M_TAG}val", "") if chr_el is not None else ""
        e = node.find(f"{M_TAG}e")
        body = _omml_children_to_latex(e).strip() if e is not None else ""
        if acc_val in ("\u0304", "\u00af"):
            return rf"\bar{{{body}}}"
        if acc_val in ("\u0302", "^"):
            return rf"\hat{{{body}}}"
        if acc_val == "\u20d7":
            return rf"\vec{{{body}}}"
        return body

    if tag == "m":  # Matrix
        rows = []
        for mr in node.findall(f"{M_TAG}mr"):
            cells = [_omml_children_to_latex(e).strip() for e in mr.findall(f"{M_TAG}e")]
            rows.append(" & ".join(cells))
        return r"\begin{matrix}" + r" \\ ".join(rows) + r"\end{matrix}"

    if tag in ("rPr", "ctrlPr", "fPr", "radPr", "dPr", "naryPr", "accPr", "sSupPr", "sSubPr", "sSubSupPr"):
        return ""

    return _omml_children_to_latex(node)


def _omml_children_to_latex(node: ET.Element) -> str:
    return "".join(_omml_node_to_latex(child) for child in node)


def omml_to_katex(omath_el: ET.Element) -> str:
    tex = _omml_children_to_latex(omath_el).strip()
    tex = re.sub(r"\s{2,}", " ", tex)
    if not tex:
        return ""
    return f"${tex}$"


# ---------------------------------------------------------------------------
# Image compression helper (for extracted Word diagrams & uploads)
# ---------------------------------------------------------------------------

def _compress_image_to_data_url(raw_bytes: bytes, max_dim: int = MAX_DIAGRAM_DIM) -> Optional[str]:
    if not raw_bytes or len(raw_bytes) < 64:
        return None
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            w, h = img.size
            # Skip tiny 1px spacers or decorative bullet icons
            if w < 24 or h < 24:
                return None
            if max(w, h) > max_dim:
                img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
            has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
            out = io.BytesIO()
            if has_alpha:
                img.convert("RGBA").save(out, format="PNG", optimize=True)
                mime = "image/png"
            else:
                img.convert("RGB").save(out, format="JPEG", quality=84, optimize=True)
                mime = "image/jpeg"
            b64 = base64.b64encode(out.getvalue()).decode("ascii")
            return f"data:{mime};base64,{b64}"
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Format-specific extractors (.docx, .xlsx, .csv, .rtf, .txt)
# ---------------------------------------------------------------------------

def extract_docx_content(file_bytes: bytes) -> Dict[str, Any]:
    """
    Parse a `.docx` file directly from OOXML:
    - Preserves reading order across paragraphs and tables
    - Converts MS Word OMML equations into `$...$` KaTeX LaTeX
    - Flags bold / underlined / highlighted option lines as answer hints
    - Extracts embedded diagrams mapped to line indices
    """
    lines: List[str] = []
    marked_lines: Dict[int, bool] = {}
    line_images: Dict[int, str] = {}

    with zipfile.ZipFile(io.BytesIO(file_bytes), "r") as zf:
        rels: Dict[str, str] = {}
        if "word/_rels/document.xml.rels" in zf.namelist():
            rel_root = ET.fromstring(zf.read("word/_rels/document.xml.rels"))
            for rel in rel_root.findall(f"{{{NS_REL}}}Relationship"):
                rid = rel.attrib.get("Id", "")
                target = rel.attrib.get("Target", "")
                if rid and target:
                    rels[rid] = target

        image_cache: Dict[str, Optional[str]] = {}

        def _get_media_data_url(rid: str) -> Optional[str]:
            import posixpath

            if rid in image_cache:
                return image_cache[rid]
            target = rels.get(rid, "")
            if not target:
                image_cache[rid] = None
                return None
            clean_target = target.replace("\\", "/")
            if clean_target.startswith("/"):
                norm = posixpath.normpath(clean_target.lstrip("/"))
            else:
                norm = posixpath.normpath(posixpath.join("word", clean_target))
            if norm.startswith("..") or norm not in zf.namelist():
                image_cache[rid] = None
                return None
            data_url = _compress_image_to_data_url(zf.read(norm))
            image_cache[rid] = data_url
            return data_url

        if "word/document.xml" not in zf.namelist():
            raise ValueError("Invalid Word document: missing word/document.xml.")

        doc_root = ET.fromstring(zf.read("word/document.xml"))
        body = doc_root.find(f"{W_TAG}body")
        if body is None:
            return {"text": "", "marked_lines": {}, "line_images": {}, "images_count": 0}

        def _extract_paragraph(p_el: ET.Element) -> Tuple[str, bool, Optional[str]]:
            parts: List[str] = []
            total_chars = 0
            emphasized_chars = 0
            found_img: Optional[str] = None

            for child in p_el:
                ctag = child.tag
                if ctag == f"{M_TAG}oMathPara":
                    for om in child.findall(f"{M_TAG}oMath"):
                        tex = omml_to_katex(om)
                        if tex:
                            parts.append(" " + tex + " ")
                elif ctag == f"{M_TAG}oMath":
                    tex = omml_to_katex(child)
                    if tex:
                        parts.append(" " + tex + " ")
                elif ctag == f"{W_TAG}r":
                    rpr = child.find(f"{W_TAG}rPr")
                    is_emph = False
                    if rpr is not None:
                        b_el = rpr.find(f"{W_TAG}b")
                        if b_el is not None and b_el.attrib.get(f"{W_TAG}val", "1") not in ("0", "false"):
                            is_emph = True
                        u_el = rpr.find(f"{W_TAG}u")
                        if u_el is not None and u_el.attrib.get(f"{W_TAG}val", "single") != "none":
                            is_emph = True
                        hl_el = rpr.find(f"{W_TAG}highlight")
                        if hl_el is not None and hl_el.attrib.get(f"{W_TAG}val", "none") != "none":
                            is_emph = True
                        col_el = rpr.find(f"{W_TAG}color")
                        if col_el is not None:
                            cval = (col_el.attrib.get(f"{W_TAG}val") or "").upper()
                            if cval and cval not in ("000000", "AUTO", "FFFFFF", "111111", "222222", "333333"):
                                is_emph = True

                    # Superscript / subscript runs (e.g. x^2 or H_2O typed without equation editor)
                    vert = None
                    if rpr is not None:
                        va = rpr.find(f"{W_TAG}vertAlign")
                        if va is not None:
                            vert = va.attrib.get(f"{W_TAG}val")

                    run_text_pieces: List[str] = []
                    for rchild in child:
                        rtag = rchild.tag
                        if rtag == f"{W_TAG}t":
                            run_text_pieces.append(rchild.text or "")
                        elif rtag == f"{W_TAG}tab":
                            run_text_pieces.append("   ")
                        elif rtag == f"{W_TAG}br":
                            run_text_pieces.append("\n")
                        elif rtag in (f"{W_TAG}drawing", f"{W_TAG}pict"):
                            if found_img is None:
                                for blip in rchild.iter(f"{A_TAG}blip"):
                                    rid = blip.attrib.get(f"{R_ATTR}embed")
                                    if rid:
                                        img_url = _get_media_data_url(rid)
                                        if img_url:
                                            found_img = img_url
                                            break
                    run_str = "".join(run_text_pieces)
                    if run_str:
                        stripped = run_str.strip()
                        if vert == "superscript" and stripped and len(stripped) <= 12:
                            parts.append(f"$^{{{stripped}}}$")
                        elif vert == "subscript" and stripped and len(stripped) <= 12:
                            parts.append(f"$_{{{stripped}}}$")
                        else:
                            parts.append(run_str)
                        alen = len(stripped)
                        total_chars += alen
                        if is_emph:
                            emphasized_chars += alen
                elif ctag == f"{W_TAG}hyperlink":
                    for sub_r in child.findall(f"{W_TAG}r"):
                        for t_el in sub_r.findall(f"{W_TAG}t"):
                            parts.append(t_el.text or "")

            full = "".join(parts)
            # Clean adjacent math fragments like $x$$^{2}$ -> $x^{2}$
            full = re.sub(r"\$\s*\$", "", full)
            is_marked = total_chars >= 2 and (emphasized_chars / max(total_chars, 1)) >= 0.72
            return full, is_marked, found_img

        def _append_paragraph(p_el: ET.Element) -> None:
            txt, is_marked, img_url = _extract_paragraph(p_el)
            sub_lines = txt.split("\n")
            added_any = False
            for sl in sub_lines:
                clean = sl.strip()
                if clean:
                    idx = len(lines)
                    lines.append(clean)
                    if is_marked:
                        marked_lines[idx] = True
                    if img_url and not added_any:
                        line_images[idx] = img_url
                    added_any = True
            if img_url and not added_any:
                # Standalone diagram paragraph between question text and options
                idx = len(lines)
                lines.append("[[COGNITARA_DIAGRAM]]")
                line_images[idx] = img_url

        for el in body:
            if el.tag == f"{W_TAG}p":
                _append_paragraph(el)
            elif el.tag == f"{W_TAG}tbl":
                for tr in el.findall(f"{W_TAG}tr"):
                    cells_text: List[str] = []
                    row_img: Optional[str] = None
                    row_marked = False
                    for tc in tr.findall(f"{W_TAG}tc"):
                        cell_parts: List[str] = []
                        for p_el in tc.findall(f"{W_TAG}p"):
                            pt, pm, pi = _extract_paragraph(p_el)
                            if pt.strip():
                                cell_parts.append(pt.strip())
                            if pm:
                                row_marked = True
                            if pi and row_img is None:
                                row_img = pi
                        if cell_parts:
                            cells_text.append(" ".join(cell_parts))
                    if cells_text:
                        joined = "   ".join(cells_text)
                        idx = len(lines)
                        lines.append(joined)
                        if row_marked:
                            marked_lines[idx] = True
                        if row_img:
                            line_images[idx] = row_img

    return {
        "text": "\n".join(lines),
        "marked_lines": marked_lines,
        "line_images": line_images,
        "images_count": len(line_images),
    }


def _strip_rtf_destination_groups(text: str) -> str:
    """Remove nested RTF destination groups like fonttbl, colortbl, stylesheet, info, pict."""
    destinations = ("fonttbl", "colortbl", "stylesheet", "info", "pict", "header", "footer", "listtable")
    out: List[str] = []
    i = 0
    n = len(text)
    while i < n:
        if text[i] == "{":
            # Peek ahead after '{' and optional '\*'
            head = text[i + 1 : i + 40].lstrip()
            if head.startswith("\\*"):
                head = head[2:].lstrip()
            is_skip = any(head.lower().startswith("\\" + d) for d in destinations)
            if is_skip:
                depth = 1
                j = i + 1
                while j < n and depth > 0:
                    ch = text[j]
                    if ch == "\\" and j + 1 < n:
                        j += 2
                        continue
                    if ch == "{":
                        depth += 1
                    elif ch == "}":
                        depth -= 1
                    j += 1
                i = j
                continue
        out.append(text[i])
        i += 1
    return "".join(out)


def strip_rtf(raw_bytes: bytes) -> str:
    """Lightweight RTF-to-plain-text stripper for older teacher `.rtf` exam files."""
    text = raw_bytes.decode("latin-1", errors="replace")
    # Remove nested header groups like fonttbl, colortbl, stylesheet, info, pict
    text = _strip_rtf_destination_groups(text)
    text = re.sub(r"\\par[d]?\b ?", "\n", text)
    text = re.sub(r"\\line\b ?", "\n", text)
    text = re.sub(r"\\tab\b ?", "   ", text)
    text = re.sub(r"\\'([0-9a-fA-F]{2})", lambda m: bytes.fromhex(m.group(1)).decode("cp1252", errors="replace"), text)
    text = re.sub(r"\\u(-?\d+)\??", lambda m: chr(int(m.group(1)) & 0xFFFF), text)
    text = re.sub(r"\\[a-zA-Z]+-?\d* ?", "", text)
    text = text.replace("{", "").replace("}", "")
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def extract_xlsx_questions(file_bytes: bytes) -> Tuple[List[Dict[str, Any]], str]:
    """
    Extract questions directly from an Excel `.xlsx` workbook if it has MCQ columns,
    otherwise return flattened text so the smart exam parser can read it.
    """
    import openpyxl  # Already bundled in requirements.txt and PyInstaller spec

    wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True, read_only=True)
    questions: List[Dict[str, Any]] = []
    fallback_lines: List[str] = []

    for sheet in wb.worksheets:
        rows = []
        for row in sheet.iter_rows(values_only=True):
            vals = [str(v).strip() if v is not None else "" for v in row]
            if any(vals):
                rows.append(vals)
        if not rows:
            continue

        header_idx = None
        col_map: Dict[str, int] = {}
        for idx, r in enumerate(rows[:5]):
            norm = [c.lower().replace(" ", "_").replace("-", "_") for c in r]
            q_col = next((i for i, h in enumerate(norm) if h in ("question", "question_text", "stem", "prompt")), None)
            a_col = next((i for i, h in enumerate(norm) if h in ("option_a", "option1", "option_1", "a", "opt_a", "opt1")), None)
            b_col = next((i for i, h in enumerate(norm) if h in ("option_b", "option2", "option_2", "b", "opt_b", "opt2")), None)
            if q_col is not None and a_col is not None and b_col is not None:
                header_idx = idx
                col_map = {
                    "section": next((i for i, h in enumerate(norm) if h in ("section", "section_name", "topic", "part")), -1),
                    "question": q_col,
                    "option1": a_col,
                    "option2": b_col,
                    "option3": next((i for i, h in enumerate(norm) if h in ("option_c", "option3", "option_3", "c", "opt_c", "opt3")), -1),
                    "option4": next((i for i, h in enumerate(norm) if h in ("option_d", "option4", "option_4", "d", "opt_d", "opt4")), -1),
                    "answer": next((i for i, h in enumerate(norm) if h in ("correct_answer", "answer", "correct", "key", "ans")), -1),
                    "explanation": next((i for i, h in enumerate(norm) if h in ("explanation", "solution", "reason", "rationale")), -1),
                    "mandatory": next((i for i, h in enumerate(norm) if h in ("mandatory", "required")), -1),
                }
                break

        if header_idx is not None:
            for r in rows[header_idx + 1:]:
                def _get(key: str) -> str:
                    ci = col_map.get(key, -1)
                    return r[ci].strip() if 0 <= ci < len(r) else ""

                q_txt = _get("question")
                o1 = _get("option1")
                o2 = _get("option2")
                o3 = _get("option3")
                o4 = _get("option4")
                if not q_txt or (not o1 and not o2):
                    continue
                ans_raw = _get("answer")
                ans_letter = resolve_answer_letter(ans_raw, o1, o2, o3, o4)
                mand_raw = _get("mandatory").lower()
                questions.append({
                    "section": _get("section") or sheet.title or "Section A",
                    "question": q_txt,
                    "option1": o1,
                    "option2": o2,
                    "option3": o3,
                    "option4": o4,
                    "answer": ans_letter or "A",
                    "answer_detected": bool(ans_letter),
                    "explanation": _get("explanation"),
                    "mandatory": mand_raw in ("yes", "true", "1", "y"),
                    "image_data": None,
                })
        else:
            for r in rows:
                fallback_lines.append("   ".join(c for c in r if c))

    wb.close()
    return questions, "\n".join(fallback_lines)


def extract_csv_questions(raw_text: str) -> List[Dict[str, Any]]:
    """Parse standard CogniTara CSV (or simple 6-column CSV) into normalized question dicts."""
    clean = raw_text.strip()
    if clean.startswith("```"):
        lines = clean.splitlines()
        if lines and lines[0].strip().startswith("```"):
            lines.pop(0)
        if lines and lines[-1].strip().startswith("```"):
            lines.pop()
        clean = "\n".join(lines).strip()

    reader = csv.reader(io.StringIO(clean))
    rows = [[cell.strip() for cell in r] for r in reader if any(cell.strip() for cell in r)]
    if len(rows) < 2:
        return []

    norm = [c.lower().replace(" ", "_").replace("-", "_") for c in rows[0]]
    q_col = next((i for i, h in enumerate(norm) if h in ("question", "question_text", "stem")), None)
    a_col = next((i for i, h in enumerate(norm) if h in ("option_a", "option1", "option_1", "a")), None)
    b_col = next((i for i, h in enumerate(norm) if h in ("option_b", "option2", "option_2", "b")), None)
    if q_col is None or a_col is None or b_col is None:
        return []

    sec_col = next((i for i, h in enumerate(norm) if h in ("section", "section_name", "topic")), -1)
    c_col = next((i for i, h in enumerate(norm) if h in ("option_c", "option3", "option_3", "c")), -1)
    d_col = next((i for i, h in enumerate(norm) if h in ("option_d", "option4", "option_4", "d")), -1)
    ans_col = next((i for i, h in enumerate(norm) if h in ("correct_answer", "answer", "correct", "ans", "key")), -1)
    exp_col = next((i for i, h in enumerate(norm) if h in ("explanation", "solution", "reason")), -1)
    mand_col = next((i for i, h in enumerate(norm) if h in ("mandatory", "required")), -1)

    out: List[Dict[str, Any]] = []
    for r in rows[1:]:
        def _cell(ci: int) -> str:
            return r[ci].strip() if 0 <= ci < len(r) else ""

        q_txt = _cell(q_col)
        o1 = _cell(a_col)
        o2 = _cell(b_col)
        o3 = _cell(c_col)
        o4 = _cell(d_col)
        if not q_txt or (not o1 and not o2):
            continue
        ans_raw = _cell(ans_col)
        ans_letter = resolve_answer_letter(ans_raw, o1, o2, o3, o4)
        out.append({
            "section": _cell(sec_col) or "Section A",
            "question": q_txt,
            "option1": o1,
            "option2": o2,
            "option3": o3,
            "option4": o4,
            "answer": ans_letter or "A",
            "answer_detected": bool(ans_letter),
            "explanation": _cell(exp_col),
            "mandatory": _cell(mand_col).lower() in ("yes", "true", "1", "y"),
            "image_data": None,
        })
    return out


# ---------------------------------------------------------------------------
# Smart Deterministic Exam-Paper Parser (handles WAEC/JAMB/school exams)
# ---------------------------------------------------------------------------

RE_SECTION_HEADER = re.compile(
    r"^(?:SECTION|PART|PAPER|UNIT)\s+([A-Z0-9]+)(?:\s*[:.\-]\s*(.+))?$",
    re.IGNORECASE,
)
RE_ANSWER_KEY_HEADER = re.compile(
    r"^(?:ANSWER\s*KEY|ANSWERS|MARKING\s*SCHEME|CORRECT\s*ANSWERS|SOLUTIONS?)\s*:?$",
    re.IGNORECASE,
)
RE_QUESTION_START = re.compile(
    r"^(?:Q(?:uestion)?\s*\.?\s*(\d{1,3})|(\d{1,3})\s*[\.\):\-]|\((\d{1,3})\))\s+(.+)$",
    re.IGNORECASE,
)
RE_OPTION_SINGLE = re.compile(
    r"^(\*|\u2713|\u2714)?\s*(?:\(([A-Da-d])\)|([A-Da-d])[\.\):\-])\s+(.+)$"
)
RE_ANSWER_LINE = re.compile(
    r"^(?:Correct\s+Answer|Correct\s+Option|Answer|Ans|Key)\s*[:=\-]?\s*\(?([A-Da-d1-4]|.+?)\)?\s*$",
    re.IGNORECASE,
)
RE_EXPLANATION_LINE = re.compile(
    r"^(?:Explanation|Solution|Reason|Rationale|Hint)\s*[:=\-]\s*(.+)$",
    re.IGNORECASE,
)
RE_INLINE_OPTIONS = re.compile(
    r"(?:^|\s{2,}|\t)(?:(\*|\u2713|\u2714)\s*)?(?:\(([A-Da-d])\)|([A-Da-d])[\.\)])\s+"
)
RE_KEY_PAIR = re.compile(r"(?:Q\s*)?(\d{1,3})\s*[\.\):\-=]\s*\(?([A-Da-d])\)?(?=\s|,|;|$)")


def resolve_answer_letter(raw: str, o1: str, o2: str, o3: str, o4: str) -> str:
    if not raw:
        return ""
    s = raw.strip()
    clean = re.sub(r"^(?:OPTION|OPT|ANSWER|ANS)\s*", "", s, flags=re.IGNORECASE).strip(" ()[].:-")
    up = clean.upper()
    if up in ("A", "1"):
        return "A"
    if up in ("B", "2"):
        return "B"
    if up in ("C", "3"):
        return "C"
    if up in ("D", "4"):
        return "D"
    # Match exact option text BEFORE leading-letter regex so answers like "A cell wall" or "C programming" resolve accurately
    low = s.lower()
    low_clean = clean.lower()
    for letter, opt in (("A", o1), ("B", o2), ("C", o3), ("D", o4)):
        if opt:
            opt_low = opt.strip().lower()
            if low == opt_low or low_clean == opt_low:
                return letter
    # Check leading letter like "B. Mitochondria" or "(C) 16"
    m = re.match(r"^\(?([A-D])\)?[\.\):\-\s]+", up)
    if m:
        return m.group(1)
    return ""


def _split_inline_options(line: str) -> Optional[List[Tuple[str, str, bool]]]:
    """
    Detect inline multi-option lines such as:
      "A. 12   B. 14   C. 16   D. 18"
      "(a) Iron  (b) Copper  (c) Zinc  (d) Gold"
    Returns list of (letter, option_text, starred) if >= 2 distinct ordered letters found.
    """
    matches = list(RE_INLINE_OPTIONS.finditer(line))
    if len(matches) < 2:
        return None
    letters = [(m.group(2) or m.group(3) or "").upper() for m in matches]
    # Must look like a sequential option prefix (A..B or C..D)
    valid_seqs = (
        ["A", "B"],
        ["A", "B", "C"],
        ["A", "B", "C", "D"],
        ["C", "D"],
        ["B", "C", "D"],
    )
    if letters not in valid_seqs:
        return None
    items: List[Tuple[str, str, bool]] = []
    for i, m in enumerate(matches):
        letter = (m.group(2) or m.group(3) or "").upper()
        starred = bool(m.group(1))
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(line)
        val = line[start:end].strip()
        if val.endswith("*") or val.endswith("\u2713") or val.endswith("\u2714"):
            starred = True
            val = val.rstrip("*\u2713\u2714 ").strip()
        items.append((letter, val, starred))
    return items


def _strip_answer_marker(val: str) -> Tuple[str, bool]:
    s = val.strip()
    marked = False
    if s.startswith("*") or s.startswith("\u2713") or s.startswith("\u2714"):
        marked = True
        s = s.lstrip("*\u2713\u2714 ").strip()
    if s.endswith("*") or s.endswith("\u2713") or s.endswith("\u2714"):
        marked = True
        s = s.rstrip("*\u2713\u2714 ").strip()
    if re.search(r"\((?:correct|ans(?:wer)?)\)\s*$", s, flags=re.IGNORECASE):
        marked = True
        s = re.sub(r"\s*\((?:correct|ans(?:wer)?)\)\s*$", "", s, flags=re.IGNORECASE).strip()
    return s, marked


def parse_exam_text(
    raw_text: str,
    marked_lines: Optional[Dict[int, bool]] = None,
    line_images: Optional[Dict[int, str]] = None,
    default_section: str = "Section A",
) -> Dict[str, Any]:
    """
    Deterministically parse raw exam document text into structured CogniTara MCQ questions.
    Returns `{ questions, sections, confidence, needs_ai_rescue, missing_answers_count, stats }`.
    """
    marked_lines = marked_lines or {}
    line_images = line_images or {}

    raw_lines = raw_text.replace("\r\n", "\n").replace("\r", "\n").split("\n")

    # First pass: locate any Answer Key block(s) without discarding trailing sections/questions
    answer_key_map: Dict[int, str] = {}
    skip_key_indices: set[int] = set()
    idx = 0
    total_raw = len(raw_lines)
    while idx < total_raw:
        if RE_ANSWER_KEY_HEADER.match(raw_lines[idx].strip()):
            skip_key_indices.add(idx)
            j = idx + 1
            while j < total_raw:
                stripped = raw_lines[j].strip()
                if not stripped:
                    skip_key_indices.add(j)
                    j += 1
                    continue
                if RE_SECTION_HEADER.match(stripped):
                    break
                key_matches = list(RE_KEY_PAIR.finditer(stripped))
                if key_matches:
                    for m in key_matches:
                        answer_key_map[int(m.group(1))] = m.group(2).upper()
                    skip_key_indices.add(j)
                    j += 1
                    continue
                # Stop if a real question stem begins (non-key numbered line)
                if RE_QUESTION_START.match(stripped) and not RE_KEY_PAIR.search(stripped):
                    break
                # Stop if option lines appear (we exited the key block)
                if re.match(r"^\(?[A-Da-d][\.\)]\s+\S", stripped):
                    break
                skip_key_indices.add(j)
                j += 1
            idx = j
            continue
        idx += 1

    parse_lines = [ln for i, ln in enumerate(raw_lines) if i not in skip_key_indices]

    questions: List[Dict[str, Any]] = []
    current_section = default_section
    current: Optional[Dict[str, Any]] = None
    last_option_letter: Optional[str] = None
    in_explanation = False
    pending_image: Optional[str] = None
    non_empty_line_count = 0

    def _finalize_current() -> None:
        nonlocal current, last_option_letter, in_explanation
        if current is None:
            return
        q_txt = re.sub(r"\s{2,}", " ", current["question"]).strip()
        o1 = current["options"].get("A", "").strip()
        o2 = current["options"].get("B", "").strip()
        o3 = current["options"].get("C", "").strip()
        o4 = current["options"].get("D", "").strip()
        if q_txt and (o1 or o2):
            ans = current["answer"]
            if not ans and current["num"] is not None and current["num"] in answer_key_map:
                ans = answer_key_map[current["num"]]
            questions.append({
                "num": current["num"],
                "section": current["section"],
                "question": q_txt,
                "option1": o1,
                "option2": o2,
                "option3": o3,
                "option4": o4,
                "answer": ans or "A",
                "answer_detected": bool(ans),
                "explanation": current["explanation"].strip(),
                "mandatory": False,
                "image_data": current["image_data"],
            })
        current = None
        last_option_letter = None
        in_explanation = False

    for idx, raw_ln in enumerate(parse_lines):
        ln = raw_ln.strip()
        img_here = line_images.get(idx)

        if ln == "[[COGNITARA_DIAGRAM]]":
            if current is not None and not current["image_data"] and img_here:
                current["image_data"] = img_here
            elif img_here:
                pending_image = img_here
            continue

        if not ln:
            continue
        non_empty_line_count += 1

        # Check section header (e.g., "SECTION B: ALGEBRA")
        sec_m = RE_SECTION_HEADER.match(ln)
        if sec_m and len(ln) <= 90:
            _finalize_current()
            sec_id = sec_m.group(1).strip().upper()
            sec_title = (sec_m.group(2) or "").strip()
            current_section = f"Section {sec_id}: {sec_title}" if sec_title else f"Section {sec_id}"
            continue

        # Check inline answer line ("Ans: B" or "Correct Answer: C")
        ans_m = RE_ANSWER_LINE.match(ln)
        if ans_m and current is not None and current["options"]:
            resolved = resolve_answer_letter(
                ans_m.group(1),
                current["options"].get("A", ""),
                current["options"].get("B", ""),
                current["options"].get("C", ""),
                current["options"].get("D", ""),
            )
            if resolved:
                current["answer"] = resolved
                in_explanation = False
                continue

        # Check explanation line
        exp_m = RE_EXPLANATION_LINE.match(ln)
        if exp_m and current is not None:
            current["explanation"] = (current["explanation"] + " " + exp_m.group(1).strip()).strip()
            in_explanation = True
            last_option_letter = None
            continue

        # Check inline multiple options on one line ("A. 12   B. 14   C. 16   D. 18")
        inline_opts = _split_inline_options(ln)
        if inline_opts and current is not None:
            for letter, val, starred in inline_opts:
                clean_val, m2 = _strip_answer_marker(val)
                current["options"][letter] = clean_val
                if (starred or m2) and not current["answer"]:
                    current["answer"] = letter
                last_option_letter = letter
            in_explanation = False
            continue

        # Check single option line ("A. Photosynthesis" or "(b) Respiration")
        opt_m = RE_OPTION_SINGLE.match(ln)
        if opt_m and current is not None:
            letter = (opt_m.group(2) or opt_m.group(3) or "").upper()
            # Guard: don't misread "A. " inside a blank start before question text
            if letter in ("A", "B", "C", "D"):
                val, m2 = _strip_answer_marker(opt_m.group(4))
                starred = bool(opt_m.group(1)) or m2 or bool(marked_lines.get(idx))
                current["options"][letter] = val
                if starred and not current["answer"]:
                    current["answer"] = letter
                if img_here and not current["image_data"]:
                    current["image_data"] = img_here
                last_option_letter = letter
                in_explanation = False
                continue

        # Check new numbered question start ("1. What is ...?" or "Q2) ...")
        q_m = RE_QUESTION_START.match(ln)
        if q_m:
            q_num = int(q_m.group(1) or q_m.group(2) or q_m.group(3))
            q_body = q_m.group(4).strip()

            # Check if options are glued onto the same line as the question stem!
            stem_inline = re.search(r"\s+(?:\([Aa]\)|[Aa][\.\)])\s+", q_body)
            _finalize_current()
            current = {
                "num": q_num,
                "section": current_section,
                "question": q_body,
                "options": {},
                "answer": "",
                "explanation": "",
                "image_data": img_here or pending_image,
            }
            pending_image = None
            last_option_letter = None
            in_explanation = False

            if stem_inline:
                prefix = q_body[:stem_inline.start()].strip()
                rest = q_body[stem_inline.start():].strip()
                parsed_rest = _split_inline_options(rest)
                if parsed_rest and prefix:
                    current["question"] = prefix
                    for letter, val, starred in parsed_rest:
                        clean_val, m2 = _strip_answer_marker(val)
                        current["options"][letter] = clean_val
                        if (starred or m2) and not current["answer"]:
                            current["answer"] = letter
                        last_option_letter = letter
            continue

        # Continuation line: attach to explanation, last option, or question stem
        if current is not None:
            if img_here and not current["image_data"]:
                current["image_data"] = img_here
            if in_explanation:
                current["explanation"] = (current["explanation"] + " " + ln).strip()
            elif last_option_letter and last_option_letter in current["options"]:
                # Stop appending to option D if a trailing answer tag appears
                trail_ans = re.search(r"\[([A-Da-d])\]\s*$", ln)
                if trail_ans and not current["answer"]:
                    current["answer"] = trail_ans.group(1).upper()
                    ln_clean = ln[:trail_ans.start()].strip()
                    if ln_clean:
                        current["options"][last_option_letter] += " " + ln_clean
                else:
                    current["options"][last_option_letter] += " " + ln
            else:
                current["question"] = (current["question"] + "\n" + ln).strip()
        elif img_here:
            pending_image = img_here

    _finalize_current()

    # Check inline answer tag inside question/option D like "[Ans: B]"
    for q in questions:
        if not q["answer_detected"]:
            for field in ("option4", "option3", "option2", "option1", "question"):
                m = re.search(r"\[\s*(?:Ans(?:wer)?\s*[:=]?\s*)?([A-Da-d])\s*\]\s*$", q[field], flags=re.IGNORECASE)
                if m:
                    q["answer"] = m.group(1).upper()
                    q["answer_detected"] = True
                    q[field] = q[field][:m.start()].strip()
                    break

    # Compute quality & confidence score
    total_q = len(questions)
    with_4_opts = sum(1 for q in questions if q["option1"] and q["option2"] and q["option3"] and q["option4"])
    with_ans = sum(1 for q in questions if q["answer_detected"])
    missing_ans = total_q - with_ans

    if total_q == 0:
        confidence = 0
    else:
        opt_ratio = with_4_opts / total_q
        ans_ratio = with_ans / total_q
        # Rough expected question density vs lines
        coverage = min(1.0, (total_q * 4.5) / max(non_empty_line_count, 1))
        confidence = int(round(45 + 30 * opt_ratio + 15 * ans_ratio + 10 * coverage))
        confidence = max(20, min(99, confidence))

    needs_ai_rescue = total_q == 0 or confidence < 68 or (non_empty_line_count > 12 and total_q < 2)
    sections_seen: List[str] = []
    for q in questions:
        if q["section"] not in sections_seen:
            sections_seen.append(q["section"])

    return {
        "questions": questions,
        "sections": sections_seen or [default_section],
        "confidence": confidence,
        "needs_ai_rescue": needs_ai_rescue,
        "missing_answers_count": missing_ans,
        "stats": {
            "total_questions": total_q,
            "with_four_options": with_4_opts,
            "with_detected_answers": with_ans,
            "diagrams_attached": sum(1 for q in questions if q.get("image_data")),
        },
    }


def parse_uploaded_file_locally(
    filename: str,
    file_bytes: bytes,
    default_section: str = "Section A",
) -> Dict[str, Any]:
    """
    Dispatch any uploaded file to the right offline local extractor.
    Note: PDFs are normally extracted client-side via vendored `pdf.js` (which
    also renders scanned PDF pages to images), so text or images arrive directly.
    """
    ext = os.path.splitext((filename or "").lower())[1]

    if ext == ".csv":
        raw_txt = file_bytes.decode("utf-8-sig", errors="replace")
        qs = extract_csv_questions(raw_txt)
        if qs:
            return {
                "questions": qs,
                "sections": list(dict.fromkeys(q["section"] for q in qs)),
                "confidence": 98,
                "needs_ai_rescue": False,
                "missing_answers_count": sum(1 for q in qs if not q["answer_detected"]),
                "raw_text": raw_txt[:24000],
                "source_mode": "local_csv",
            }
        res = parse_exam_text(raw_txt, default_section=default_section)
        res["raw_text"] = raw_txt[:24000]
        res["source_mode"] = "local_text"
        return res

    if ext == ".xlsx":
        qs, fallback_text = extract_xlsx_questions(file_bytes)
        if qs:
            return {
                "questions": qs,
                "sections": list(dict.fromkeys(q["section"] for q in qs)),
                "confidence": 98,
                "needs_ai_rescue": False,
                "missing_answers_count": sum(1 for q in qs if not q["answer_detected"]),
                "raw_text": fallback_text[:24000],
                "source_mode": "local_xlsx",
            }
        res = parse_exam_text(fallback_text, default_section=default_section)
        res["raw_text"] = fallback_text[:24000]
        res["source_mode"] = "local_xlsx_text"
        return res

    if ext == ".docx":
        doc = extract_docx_content(file_bytes)
        res = parse_exam_text(
            doc["text"],
            marked_lines=doc["marked_lines"],
            line_images=doc["line_images"],
            default_section=default_section,
        )
        res["raw_text"] = doc["text"][:24000]
        res["source_mode"] = "local_docx"
        res["diagrams_extracted"] = doc["images_count"]
        return res

    if ext == ".rtf":
        txt = strip_rtf(file_bytes)
        res = parse_exam_text(txt, default_section=default_section)
        res["raw_text"] = txt[:24000]
        res["source_mode"] = "local_rtf"
        return res

    if ext in (".txt", ".md"):
        txt = file_bytes.decode("utf-8-sig", errors="replace")
        res = parse_exam_text(txt, default_section=default_section)
        res["raw_text"] = txt[:24000]
        res["source_mode"] = "local_text"
        return res

    if ext in (".png", ".jpg", ".jpeg", ".webp", ".bmp"):
        img_url = _compress_image_to_data_url(file_bytes, max_dim=1400)
        return {
            "questions": [],
            "sections": [default_section],
            "confidence": 0,
            "needs_ai_rescue": True,
            "missing_answers_count": 0,
            "raw_text": "",
            "images": [img_url] if img_url else [],
            "source_mode": "image_needs_ai",
        }

    raise ValueError(f"Unsupported file type '{ext or 'unknown'}'. Upload PDF, Word (.docx), Excel (.xlsx), CSV, TXT, RTF, or an image.")


# ---------------------------------------------------------------------------
# Layer 2: Multi-Provider Free AI Rescue (BYOK direct OR cognitara.net proxy)
# ---------------------------------------------------------------------------

AI_SYSTEM_PROMPT = (
    "You are an expert exam question extractor for CogniTara CBT.\n"
    "Extract ALL multiple-choice questions from the provided exam text or scanned page images.\n"
    "Return ONLY a valid JSON array (no markdown fences, no commentary) where each item has:\n"
    '{"section":"Section A","question":"...","option1":"...","option2":"...","option3":"...","option4":"...",'
    '"answer":"A","explanation":"","mandatory":false}\n'
    "Rules:\n"
    "1. Preserve exact wording and numbering intent, but strip leading question numbers (like '1.') and option letters (like 'A.').\n"
    "2. Format math formulas with KaTeX LaTeX inside $...$ (double-escape backslashes in JSON, e.g. $\\\\frac{3}{4}$, $x^2 + 5x + 6 = 0$) and chemistry formulas with $\\\\ce{H2O}$.\n"
    '3. Set answer strictly to \'A\', \'B\', \'C\', or \'D\'. If an answer key is present, use it; if missing, solve accurately to set the answer letter ONLY. Leave "explanation" as "" unless the source document itself prints an explicit explanation or the teacher asked for explanations.\n'
    "4. If an item only has 2 or 3 options (like True/False), leave unused option3/option4 as empty strings.\n"
    "5. Group questions under detected section headings (or 'Section A' if none)."
)


def repair_latex_json(raw: str) -> str:
    """Repair unescaped LaTeX backslashes inside JSON string literals without double-escaping valid sequences."""
    out: List[str] = []
    in_str = False
    i = 0
    n = len(raw)
    while i < n:
        ch = raw[i]
        if not in_str:
            if ch == '"':
                in_str = True
            out.append(ch)
            i += 1
            continue
        if ch == '"':
            in_str = False
            out.append(ch)
            i += 1
            continue
        if ch == "\\":
            nxt = raw[i + 1] if i + 1 < n else ""
            if nxt in ("\\", '"', "/"):
                out.append(ch + nxt)
                i += 2
                continue
            if nxt == "u" and i + 6 <= n and all(c in "0123456789abcdefABCDEF" for c in raw[i + 2:i + 6]):
                out.append(raw[i:i + 6])
                i += 6
                continue
            if nxt in ("n", "r", "t", "b", "f"):
                after = raw[i + 2] if i + 2 < n else ""
                # Followed by an ASCII letter (e.g. \frac, \times, \beta, \rho, \neq) -> LaTeX command
                if after and after.isascii() and after.isalpha():
                    out.append("\\\\" + nxt)
                    i += 2
                    continue
                out.append(ch + nxt)
                i += 2
                continue
            out.append("\\\\")
            i += 1
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _try_parse_json_candidates(text: str) -> Any:
    candidates = [text]
    start = text.find("[")
    end = text.rfind("]")
    if start != -1 and end > start:
        sliced = text[start:end + 1]
        if sliced != text:
            candidates.append(sliced)
    for cand in candidates:
        try:
            return json.loads(cand)
        except Exception:
            try:
                return json.loads(repair_latex_json(cand))
            except Exception:
                pass
    return None


def _extract_option_values(item: Dict[str, Any]) -> Tuple[str, str, str, str]:
    o1 = str(item.get("option1") or item.get("option_a") or item.get("a") or item.get("A") or "").strip()
    o2 = str(item.get("option2") or item.get("option_b") or item.get("b") or item.get("B") or "").strip()
    o3 = str(item.get("option3") or item.get("option_c") or item.get("c") or item.get("C") or "").strip()
    o4 = str(item.get("option4") or item.get("option_d") or item.get("d") or item.get("D") or "").strip()
    opts_field = item.get("options")
    if not o1 and not o2 and isinstance(opts_field, list):
        def _clean_opt(val: Any) -> str:
            s = str(val or "").strip()
            return re.sub(r"^\(?[A-Da-d]\)?[.):\-\s]+", "", s).strip()
        o1 = _clean_opt(opts_field[0]) if len(opts_field) > 0 else ""
        o2 = _clean_opt(opts_field[1]) if len(opts_field) > 1 else ""
        o3 = _clean_opt(opts_field[2]) if len(opts_field) > 2 else ""
        o4 = _clean_opt(opts_field[3]) if len(opts_field) > 3 else ""
    elif not o1 and not o2 and isinstance(opts_field, dict):
        o1 = str(opts_field.get("A") or opts_field.get("a") or opts_field.get("1") or opts_field.get("option1") or "").strip()
        o2 = str(opts_field.get("B") or opts_field.get("b") or opts_field.get("2") or opts_field.get("option2") or "").strip()
        o3 = str(opts_field.get("C") or opts_field.get("c") or opts_field.get("3") or opts_field.get("option3") or "").strip()
        o4 = str(opts_field.get("D") or opts_field.get("d") or opts_field.get("4") or opts_field.get("option4") or "").strip()
    return o1, o2, o3, o4


def _strip_think_and_extract_json(raw_output: str) -> List[Dict[str, Any]]:
    text = (raw_output or "").strip()
    # Strip <think>...</think> blocks emitted by reasoning models (e.g. Nemotron, Qwen, DeepSeek)
    text = re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.IGNORECASE).strip()
    # Strip markdown code fences if present
    fence_m = re.search(r"```(?:json)?\s*([\s\S]*?)```", text, flags=re.IGNORECASE)
    if fence_m:
        text = fence_m.group(1).strip()

    parsed = _try_parse_json_candidates(text)

    if isinstance(parsed, dict) and isinstance(parsed.get("questions"), list):
        parsed = parsed["questions"]
    if not isinstance(parsed, list):
        return []

    normalized: List[Dict[str, Any]] = []
    for item in parsed:
        if not isinstance(item, dict):
            continue
        q = str(item.get("question") or item.get("text") or "").strip()
        o1, o2, o3, o4 = _extract_option_values(item)
        if not q or (not o1 and not o2):
            continue
        ans_raw = str(item.get("answer") or item.get("correct_answer") or "")
        ans = resolve_answer_letter(ans_raw, o1, o2, o3, o4) or "A"
        normalized.append({
            "section": str(item.get("section") or item.get("section_name") or "Section A").strip() or "Section A",
            "question": q,
            "option1": o1,
            "option2": o2,
            "option3": o3,
            "option4": o4,
            "answer": ans,
            "answer_detected": True,
            "explanation": str(item.get("explanation") or "").strip(),
            "mandatory": bool(item.get("mandatory")),
            "image_data": None,
        })
    return normalized


class _AiHttpError(RuntimeError):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


_CLOUD_AI_FALLBACK_BASES = (
    "https://cognitara.net",
    "https://cognitara-cloud.vercel.app",
    "https://portal.cognitara.net",
)


def _http_post_json(url: str, payload: Dict[str, Any], headers: Dict[str, str], timeout: int = 45) -> Dict[str, Any]:
    data = json.dumps(payload).encode("utf-8")
    merged_headers: Dict[str, str] = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "CogniTara-Studio/2.23.0",
    }
    for k, v in (headers or {}).items():
        if v is not None and str(v).strip() != "":
            merged_headers[k] = str(v)
    req = urllib.request.Request(url, data=data, headers=merged_headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as e:
        err_body = ""
        try:
            err_body = e.read().decode("utf-8", errors="replace")[:300]
        except Exception:
            pass
        raise _AiHttpError(e.code, f"HTTP {e.code}: {err_body or e.reason}") from e
    except urllib.error.URLError as e:
        raise RuntimeError(f"Network unreachable: {e.reason}") from e


def resolve_cloud_ai_candidate_bases(cloud_base: str = "") -> List[str]:
    """Return deduplicated CogniTara Cloud API bases with automatic failover (never uses broken www.cognitara.net)."""
    raw_candidates = [
        (cloud_base or "").strip().rstrip("/"),
        (os.environ.get("COGNITARA_CLOUD_URL") or "").strip().rstrip("/"),
        *_CLOUD_AI_FALLBACK_BASES,
    ]
    out: List[str] = []
    seen = set()
    for b in raw_candidates:
        if not b or not b.startswith(("http://", "https://")):
            continue
        low = b.lower()
        if low.startswith("https://www.cognitara.net") or low.startswith("http://www.cognitara.net"):
            b = "https://cognitara.net"
            low = b
        if low in seen:
            continue
        seen.add(low)
        out.append(b)
    return out or list(_CLOUD_AI_FALLBACK_BASES)


def post_cloud_ai_json(
    ai_ctx: Dict[str, Any],
    api_path: str,
    payload: Dict[str, Any],
    timeout: int = 50,
) -> Dict[str, Any]:
    """
    POST JSON to CogniTara Cloud's managed AI pool authenticated via Ed25519/trial licence lease
    and/or signed-in CogniTara Cloud Bearer token, with automatic multi-host failover.
    """
    lease_b64 = str((ai_ctx or {}).get("lease_b64") or "").strip()
    cloud_bearer = str((ai_ctx or {}).get("cloud_bearer") or "").strip()
    if not lease_b64 and not cloud_bearer:
        raise RuntimeError(
            "Offline AI requires an active CogniTara licence lease or CogniTara Cloud sign-in "
            "(or a free School AI key in Admin -> School Settings)."
        )

    headers: Dict[str, str] = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "CogniTara-Studio/2.23.0",
    }
    if lease_b64:
        headers["x-cognitara-license-lease"] = lease_b64
    if cloud_bearer:
        headers["Authorization"] = f"Bearer {cloud_bearer}"

    clean_path = api_path if api_path.startswith("/") else f"/{api_path}"
    bases = resolve_cloud_ai_candidate_bases(str((ai_ctx or {}).get("cloud_base") or ""))
    last_err: Optional[Exception] = None
    for idx, base in enumerate(bases):
        try:
            return _http_post_json(f"{base}{clean_path}", payload, headers=headers, timeout=timeout)
        except _AiHttpError as e:
            last_err = e
            # Retry alternate host only on server/gateway/routing errors (or 401 if a custom host had stale keys)
            if e.status in (400, 403, 413, 429) or idx == len(bases) - 1:
                raise
        except Exception as e:
            last_err = e
            if idx == len(bases) - 1:
                raise
    raise last_err or RuntimeError("Could not reach CogniTara Cloud AI.")


def call_byok_provider_directly(
    provider: str,
    api_key: str,
    raw_text: str = "",
    images: Optional[List[str]] = None,
    model_override: str = "",
    instruction_hint: str = "",
    include_explanations: bool = False,
) -> Dict[str, Any]:
    """Call a school's own free AI API key directly."""
    prov = (provider or "").strip().lower()
    if prov not in AI_PROVIDER_DEFAULTS:
        raise ValueError(f"Unsupported AI provider: {provider}")
    if not api_key:
        raise ValueError("Missing API key.")

    imgs = [img for img in (images or []) if isinstance(img, str) and img.startswith("data:image/")][:6]
    has_vision = bool(imgs)
    defaults = AI_PROVIDER_DEFAULTS[prov]
    raw_model = (model_override or "").strip() or (defaults["vision_model"] if has_vision else defaults["text_model"])
    model = normalize_nvidia_model(raw_model, has_vision=has_vision) if prov == "nvidia" else raw_model

    user_prompt = "Extract all multiple-choice questions as a JSON array."
    if include_explanations:
        user_prompt += " Include a concise 1-sentence explanation for each question."
    else:
        user_prompt += ' Leave "explanation" as "" unless the source document itself prints an explicit explanation.'
    if instruction_hint:
        user_prompt += f" Note: {instruction_hint}"
    if raw_text:
        user_prompt += f"\n\nDOCUMENT TEXT:\n{raw_text[:18000]}"

    if prov == "gemini":
        parts: List[Dict[str, Any]] = [{"text": user_prompt}]
        for data_url in imgs:
            header, _, b64_data = data_url.partition(",")
            mime = "image/jpeg"
            m_mime = re.match(r"data:(image/[a-zA-Z0-9.+-]+);base64", header)
            if m_mime:
                mime = m_mime.group(1)
            parts.append({"inline_data": {"mime_type": mime, "data": b64_data}})

        candidate_models = list(dict.fromkeys(m for m in [model, "gemini-2.5-flash", "gemini-2.5-flash-lite"] if m))
        last_err: Optional[Exception] = None
        for m in candidate_models:
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent"
                resp = _http_post_json(
                    url,
                    {
                        "system_instruction": {"parts": [{"text": AI_SYSTEM_PROMPT}]},
                        "contents": [{"role": "user", "parts": parts}],
                        "generationConfig": {
                            "temperature": 0.1,
                            "maxOutputTokens": 4096,
                            "responseMimeType": "application/json",
                        },
                    },
                    headers={
                        "Content-Type": "application/json",
                        "x-goog-api-key": api_key,
                    },
                    timeout=50,
                )
                cands = resp.get("candidates") or []
                content_txt = ""
                if cands:
                    c_parts = (cands[0].get("content") or {}).get("parts") or []
                    content_txt = "".join(str(p.get("text") or "") for p in c_parts)
                questions = _strip_think_and_extract_json(content_txt)
                return {"ok": True, "provider": "gemini", "model": m, "questions": questions}
            except _AiHttpError as e:
                last_err = e
                if e.status in (401, 403):
                    raise
            except Exception as e:
                last_err = e
        if last_err:
            raise last_err
        raise RuntimeError("Gemini call failed.")

    # OpenAI-compatible providers: Groq, NVIDIA NIM, OpenRouter
    endpoint_map = {
        "groq": "https://api.groq.com/openai/v1/chat/completions",
        "nvidia": "https://integrate.api.nvidia.com/v1/chat/completions",
        "openrouter": "https://openrouter.ai/api/v1/chat/completions",
    }
    fallback_map = {
        "groq": (
            [model, "meta-llama/llama-4-scout-17b-16e-instruct", "meta-llama/llama-4-maverick-17b-128e-instruct"]
            if has_vision
            else [model, "meta-llama/llama-4-scout-17b-16e-instruct", "openai/gpt-oss-120b"]
        ),
        "nvidia": (
            [model, *NVIDIA_FALLBACK_VISION_MODELS]
            if has_vision
            else [model, *NVIDIA_FALLBACK_TEXT_MODELS]
        ),
        "openrouter": [model, "openrouter/free"],
    }
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
    }
    if prov == "openrouter":
        headers["HTTP-Referer"] = "https://cognitara.net"
        headers["X-Title"] = "CogniTara CBT Document Importer"

    if has_vision:
        user_content: Any = [{"type": "text", "text": user_prompt}]
        for data_url in imgs:
            user_content.append({"type": "image_url", "image_url": {"url": data_url}})
    else:
        user_content = user_prompt

    candidate_models = list(dict.fromkeys(m for m in fallback_map[prov] if m))
    last_err = None
    last_empty: Optional[Dict[str, Any]] = None
    for m in candidate_models:
        try:
            payload: Dict[str, Any] = {
                "model": m,
                "temperature": 0.1,
                "max_tokens": 4096,
                "messages": [
                    {"role": "system", "content": AI_SYSTEM_PROMPT},
                    {"role": "user", "content": user_content},
                ],
            }
            if prov == "nvidia" and m.lower().startswith("nvidia/nemotron-"):
                payload["chat_template_kwargs"] = {"enable_thinking": False}

            resp = _http_post_json(
                endpoint_map[prov],
                payload,
                headers=headers,
                timeout=55,
            )
            choices = resp.get("choices") or []
            content_txt = ""
            if choices:
                msg = choices[0].get("message") or {}
                content_txt = str(msg.get("content") or msg.get("reasoning_content") or "")
            questions = _strip_think_and_extract_json(content_txt)
            if questions:
                return {"ok": True, "provider": prov, "model": m, "questions": questions}
            last_empty = {"ok": True, "provider": prov, "model": m, "questions": []}
        except _AiHttpError as e:
            last_err = e
            if e.status in (401, 403):
                raise
        except Exception as e:
            last_err = e

    if last_empty is not None:
        return last_empty
    if last_err:
        raise last_err
    raise RuntimeError(f"{prov.upper()} call failed.")


def call_cloud_ai_rescue_proxy(
    cloud_base_url: str,
    lease_token: str,
    raw_text: str = "",
    images: Optional[List[str]] = None,
    instruction_hint: str = "",
    include_explanations: bool = False,
    cloud_bearer: str = "",
) -> Dict[str, Any]:
    """
    Proxy AI rescue request safely through CogniTara Cloud's managed AI pool (`/api/v1/ai/parse-questions`)
    authenticated by the PC's signed Ed25519/trial license lease or CogniTara Cloud Bearer token.
    """
    payload: Dict[str, Any] = {
        "text": (raw_text or "")[:24000],
        "images": (images or [])[:6],
        "instruction_hint": instruction_hint or "",
        "include_explanations": bool(include_explanations),
    }
    resp = post_cloud_ai_json(
        {
            "cloud_base": cloud_base_url or "https://cognitara.net",
            "lease_b64": lease_token or "",
            "cloud_bearer": cloud_bearer or "",
        },
        "/api/v1/ai/parse-questions",
        payload,
        timeout=60,
    )
    if not resp.get("ok"):
        raise RuntimeError(resp.get("message") or resp.get("error") or "Cloud AI rescue failed.")
    return resp
