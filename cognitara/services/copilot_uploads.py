"""
Hardened Multimodal Upload Fortress for CogniTara Copilot (Offline Studio).

Security invariants:
- Strict extension allowlist (PNG/JPEG/WEBP images; PDF/DOCX/XLSX/CSV/TXT docs). No SVG or active scripts.
- Magic-byte sniffing before any parsing; rejects mismatched/disguised files.
- Office ZIP (.docx/.xlsx) zip-bomb defense (<= 250 entries, <= 30 MB uncompressed, no path traversal)
  and XXE defense (rejects any XML/rels entry containing <!DOCTYPE or <!ENTITY).
- Images decoded with Pillow under pixel ceiling and re-encoded to fresh in-memory JPEG/PNG,
  stripping EXIF metadata and any trailing polyglot payloads.
- JSON attachment payloads sent to /api/copilot/chat are re-verified for magic bytes, count, and size.
"""

from __future__ import annotations

import base64
import io
import os
import re
import zipfile
import zlib
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image

from cognitara.services.document_parser import parse_uploaded_file_locally

CopilotUploadError = ValueError

ALLOWED_IMAGE_EXTS = frozenset({".png", ".jpg", ".jpeg", ".webp"})
ALLOWED_DOC_EXTS = frozenset({".pdf", ".docx", ".xlsx", ".csv", ".txt"})
ALLOWED_EXTS = ALLOWED_IMAGE_EXTS | ALLOWED_DOC_EXTS

MAX_IMAGE_BYTES = 6 * 1024 * 1024
MAX_DOC_BYTES = 10 * 1024 * 1024
MAX_ZIP_ENTRIES = 250
MAX_ZIP_UNCOMPRESSED_BYTES = 30 * 1024 * 1024
MAX_ZIP_ENTRY_READ = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 25_000_000
MAX_IMAGE_DIM = 1400
MAX_ATTACHMENTS = 5
MAX_VISION_IMAGES = 5
MAX_EXTRACTED_TEXT_CHARS = 24000

_DATA_URL_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$", re.IGNORECASE)
_XXE_RE = re.compile(rb"<!\s*(?:DOCTYPE|ENTITY)\b", re.IGNORECASE)

_IMPORT_VERB_RE = re.compile(
    r"\b(add|import|extract|load|insert|create|generate|convert|turn|put|save|push|parse|make)\b",
    re.IGNORECASE,
)
_IMPORT_TARGET_RE = re.compile(
    r"\b(question|questions|exam|quiz|test|bank|section|mcq|multiple[\s-]?choice|assessment|paper)\b",
    re.IGNORECASE,
)
_QA_ONLY_RE = re.compile(
    r"\b(solve|explain|summarize|summarise|answer\s+(?:this|question\s*\d+|#\d+)|what\s+does|describe|read\s+this|check\s+this|help\s+me\s+understand)\b",
    re.IGNORECASE,
)


def sanitize_filename(filename: str) -> str:
    base = os.path.basename(str(filename or "upload").replace("\\", "/"))
    clean = re.sub(r"[^a-zA-Z0-9._ -]", "_", base).strip(" .")
    return (clean[:120] or "upload")


def sniff_image_magic(raw: bytes) -> Optional[str]:
    if not raw or len(raw) < 12:
        return None
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if raw.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "webp"
    return None


def reencode_clean_image_data_url(raw: bytes, max_dim: int = MAX_IMAGE_DIM) -> str:
    """Verify magic bytes, decode via Pillow, strip EXIF/polyglot tails, and return JPEG data URL."""
    if not raw:
        raise ValueError("Empty image upload.")
    if len(raw) > MAX_IMAGE_BYTES:
        raise ValueError("Image exceeds the 6 MB limit.")
    kind = sniff_image_magic(raw)
    if not kind:
        raise ValueError("Unsupported or invalid image format. Upload a valid PNG, JPG, or WEBP image.")

    orig_max = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
    try:
        with Image.open(io.BytesIO(raw)) as probe:
            probe.verify()
        with Image.open(io.BytesIO(raw)) as img:
            w, h = img.size
            if w <= 0 or h <= 0 or (w * h) > MAX_IMAGE_PIXELS:
                raise ValueError("Image dimensions are too large.")
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                rgba = img.convert("RGBA")
                bg = Image.new("RGB", rgba.size, (255, 255, 255))
                bg.paste(rgba, mask=rgba.split()[-1])
                rgb = bg
            else:
                rgb = img.convert("RGB")
            if max(rgb.size) > max_dim:
                rgb.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            rgb.save(out, format="JPEG", quality=84, optimize=True)
            b64 = base64.b64encode(out.getvalue()).decode("ascii")
            return f"data:image/jpeg;base64,{b64}"
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"Could not safely decode image: {exc}") from exc
    finally:
        Image.MAX_IMAGE_PIXELS = orig_max


def inspect_office_zip_safety(raw: bytes) -> None:
    """Enforce magic bytes, real streamed zip-bomb ceilings, path-traversal safety, and XXE rejection."""
    if len(raw) < 4 or raw[:4] not in (b"PK\x03\x04", b"PK\x05\x06"):
        raise CopilotUploadError("Invalid Office document signature. Upload a genuine .docx or .xlsx file.")
    try:
        with zipfile.ZipFile(io.BytesIO(raw), "r") as zf:
            infos = zf.infolist()
            if len(infos) > MAX_ZIP_ENTRIES:
                raise CopilotUploadError("Document archive contains too many entries.")
            total_uncompressed = 0
            for info in infos:
                name = info.filename or ""
                if name.startswith("/") or name.startswith("\\") or ".." in name.replace("\\", "/").split("/"):
                    raise CopilotUploadError("Unsafe archive path rejected.")
                if info.file_size < 0:
                    raise CopilotUploadError("Invalid archive entry size.")
                if info.file_size > MAX_ZIP_UNCOMPRESSED_BYTES:
                    raise CopilotUploadError("Document expands beyond the 30 MB safety limit.")

                low_name = name.lower()
                is_xml = low_name.endswith((".xml", ".rels"))
                xml_buf = bytearray() if is_xml else None
                entry_bytes = 0
                with zf.open(info, "r") as fp:
                    while True:
                        chunk = fp.read(65536)
                        if not chunk:
                            break
                        entry_bytes += len(chunk)
                        total_uncompressed += len(chunk)
                        if total_uncompressed > MAX_ZIP_UNCOMPRESSED_BYTES:
                            raise CopilotUploadError("Document expands beyond the 30 MB safety limit.")
                        if is_xml and xml_buf is not None:
                            if entry_bytes > MAX_ZIP_ENTRY_READ:
                                raise CopilotUploadError("XML entry inside document is too large.")
                            xml_buf.extend(chunk)
                if is_xml and xml_buf is not None and _XXE_RE.search(bytes(xml_buf)):
                    raise CopilotUploadError("Unsafe XML directive rejected.")
    except CopilotUploadError:
        raise
    except (zipfile.BadZipFile, zlib.error, RuntimeError, EOFError) as exc:
        raise CopilotUploadError("Corrupted or invalid Office archive.") from exc


def validate_data_url_image(data_url: str, *, reencode: bool = False) -> str:
    s = str(data_url or "").strip()
    m = _DATA_URL_RE.match(s)
    if not m:
        raise ValueError("Invalid image data URL.")
    b64_payload = m.group(2).strip()
    try:
        raw = base64.b64decode(b64_payload, validate=True)
    except Exception as exc:
        raise ValueError("Malformed base64 image data.") from exc
    if len(raw) > MAX_IMAGE_BYTES:
        raise ValueError("Image exceeds the 6 MB limit.")
    if not sniff_image_magic(raw):
        raise ValueError("Image content does not match a valid PNG, JPEG, or WEBP header.")
    if reencode:
        return reencode_clean_image_data_url(raw)
    return s


def validate_and_process_upload(filename: str, raw_bytes: bytes, content_type: str = "") -> Dict[str, Any]:
    """Validate and extract a raw uploaded file into a safe Copilot attachment payload."""
    safe_name = sanitize_filename(filename)
    _, ext = os.path.splitext(safe_name.lower())
    if ext not in ALLOWED_EXTS:
        raise ValueError(
            "Unsupported file type. Upload a photo (PNG, JPG, WEBP) or document (PDF, DOCX, XLSX, CSV, TXT)."
        )
    if not raw_bytes:
        raise ValueError("Uploaded file is empty.")

    if ext in ALLOWED_IMAGE_EXTS:
        clean_url = reencode_clean_image_data_url(raw_bytes)
        return {
            "kind": "image",
            "filename": safe_name,
            "size_bytes": len(raw_bytes),
            "extracted_text": "",
            "images": [clean_url],
            "local_questions": [],
            "needs_ai_rescue": True,
        }

    if len(raw_bytes) > MAX_DOC_BYTES:
        raise ValueError("Document exceeds the 10 MB limit.")

    if ext in (".docx", ".xlsx"):
        inspect_office_zip_safety(raw_bytes)
        parsed = parse_uploaded_file_locally(safe_name, raw_bytes)
        clean_imgs: List[str] = []
        for img_url in (parsed.get("images") or [])[:MAX_VISION_IMAGES]:
            try:
                clean_imgs.append(validate_data_url_image(img_url, reencode=True))
            except Exception:
                continue
        return {
            "kind": "document",
            "filename": safe_name,
            "size_bytes": len(raw_bytes),
            "extracted_text": str(parsed.get("raw_text") or "")[:MAX_EXTRACTED_TEXT_CHARS],
            "images": clean_imgs,
            "local_questions": list(parsed.get("questions") or [])[:100],
            "needs_ai_rescue": bool(parsed.get("needs_ai_rescue")),
        }

    if ext in (".csv", ".txt"):
        if b"\x00" in raw_bytes:
            raise CopilotUploadError("Binary content is not allowed inside CSV or TXT uploads.")
        try:
            raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise CopilotUploadError("CSV and TXT uploads must be valid UTF-8 text.") from exc
        parsed = parse_uploaded_file_locally(safe_name, raw_bytes)
        return {
            "kind": "document",
            "filename": safe_name,
            "size_bytes": len(raw_bytes),
            "extracted_text": str(parsed.get("raw_text") or "")[:MAX_EXTRACTED_TEXT_CHARS],
            "images": [],
            "local_questions": list(parsed.get("questions") or [])[:100],
            "needs_ai_rescue": bool(parsed.get("needs_ai_rescue")),
        }

    # Raw .pdf fallback check (browser pdf.js usually posts JSON via validate_client_pdf_upload)
    if not raw_bytes.startswith(b"%PDF-"):
        raise ValueError("Invalid PDF signature.")
    return {
        "kind": "pdf",
        "filename": safe_name,
        "size_bytes": len(raw_bytes),
        "extracted_text": "",
        "images": [],
        "local_questions": [],
        "needs_ai_rescue": True,
    }


def validate_client_pdf_upload(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Validate text and rendered page images extracted client-side via vendored pdf.js."""
    safe_name = sanitize_filename(str(payload.get("filename") or "document.pdf"))
    if not safe_name.lower().endswith(".pdf"):
        safe_name = f"{safe_name}.pdf"
    raw_text = str(payload.get("extracted_text") or "").strip()[:MAX_EXTRACTED_TEXT_CHARS]
    raw_pages = payload.get("page_images") if isinstance(payload.get("page_images"), list) else []

    clean_pages: List[str] = []
    for img_url in raw_pages[:MAX_VISION_IMAGES]:
        clean_pages.append(validate_data_url_image(str(img_url), reencode=True))

    if not raw_text and not clean_pages:
        raise ValueError("No readable text or page images were extracted from this PDF.")

    local_questions: List[Dict[str, Any]] = []
    needs_ai = bool(clean_pages)
    if raw_text:
        try:
            parsed = parse_uploaded_file_locally("pdf_extract.txt", raw_text.encode("utf-8"))
            local_questions = list(parsed.get("questions") or [])[:100]
            needs_ai = bool(parsed.get("needs_ai_rescue")) or (len(local_questions) == 0)
        except Exception:
            needs_ai = True

    size_bytes = int(payload.get("size_bytes") or len(raw_text.encode("utf-8")))
    return {
        "kind": "pdf",
        "filename": safe_name,
        "size_bytes": max(0, min(MAX_DOC_BYTES, size_bytes)),
        "extracted_text": raw_text,
        "images": clean_pages,
        "local_questions": local_questions,
        "needs_ai_rescue": needs_ai,
    }


def validate_attachment_payloads(
    raw_attachments: Any,
    *,
    max_total_bytes: int = 3_500_000,
) -> Dict[str, Any]:
    """Re-verify JSON attachments supplied to /api/copilot/chat."""
    if not raw_attachments:
        return {"attachments": [], "images": [], "combined_text": "", "local_questions": [], "meta": []}
    if not isinstance(raw_attachments, list):
        raise ValueError("attachments must be a list.")
    if len(raw_attachments) > MAX_ATTACHMENTS:
        raise ValueError(f"You can attach up to {MAX_ATTACHMENTS} files per message.")

    attachments: List[Dict[str, Any]] = []
    all_images: List[str] = []
    text_parts: List[str] = []
    local_questions: List[Dict[str, Any]] = []
    meta: List[Dict[str, Any]] = []
    total_chars = 0

    for item in raw_attachments:
        if not isinstance(item, dict):
            raise ValueError("Invalid attachment item.")
        kind = str(item.get("kind") or "document").strip().lower()
        if kind not in ("image", "document", "pdf"):
            kind = "document"
        fname = sanitize_filename(str(item.get("filename") or "attachment"))
        ext_text = str(item.get("extracted_text") or "").strip()[:MAX_EXTRACTED_TEXT_CHARS]
        total_chars += len(ext_text)

        raw_imgs = item.get("images") if isinstance(item.get("images"), list) else []
        valid_imgs: List[str] = []
        for u in raw_imgs:
            if len(all_images) >= MAX_VISION_IMAGES:
                break
            clean_u = validate_data_url_image(str(u), reencode=True)
            total_chars += len(clean_u)
            valid_imgs.append(clean_u)
            all_images.append(clean_u)

        raw_qs = item.get("local_questions") if isinstance(item.get("local_questions"), list) else []
        clean_qs: List[Dict[str, Any]] = []
        for q in raw_qs[:100]:
            if not isinstance(q, dict):
                continue
            qtxt = str(q.get("question") or "").strip()
            o1 = str(q.get("option1") or "").strip()
            o2 = str(q.get("option2") or "").strip()
            if not qtxt or (not o1 and not o2):
                continue
            clean_qs.append({
                "section": str(q.get("section") or "Section A").strip()[:80] or "Section A",
                "question": qtxt[:2000],
                "option1": o1[:600],
                "option2": o2[:600],
                "option3": str(q.get("option3") or "").strip()[:600],
                "option4": str(q.get("option4") or "").strip()[:600],
                "answer": str(q.get("answer") or "A").strip().upper()[:1] or "A",
                "explanation": str(q.get("explanation") or "").strip()[:1000],
                "mandatory": bool(q.get("mandatory")),
            })
        local_questions.extend(clean_qs)

        if total_chars > max_total_bytes:
            raise ValueError("Combined attachments exceed the maximum request size limit.")

        if ext_text:
            text_parts.append(f"--- File: {fname} ---\n{ext_text}")

        size_bytes = int(item.get("size_bytes") or len(ext_text.encode("utf-8")))
        attachments.append({
            "kind": kind,
            "filename": fname,
            "size_bytes": size_bytes,
            "extracted_text": ext_text,
            "images": valid_imgs,
            "local_questions": clean_qs,
            "needs_ai_rescue": bool(item.get("needs_ai_rescue")),
        })
        meta.append({
            "kind": kind,
            "filename": fname,
            "size_bytes": size_bytes,
            "question_count": len(clean_qs),
            "image_count": len(valid_imgs),
        })

    deduped_local = deduplicate_extracted_questions(local_questions)
    return {
        "attachments": attachments,
        "images": all_images[:MAX_VISION_IMAGES],
        "combined_text": "\n\n".join(text_parts)[:MAX_EXTRACTED_TEXT_CHARS],
        "local_questions": deduped_local[:100],
        "meta": meta,
    }


def _normalize_stem_key(text: str) -> str:
    s = str(text or "").strip().lower()
    s = re.sub(r"^(?:q(?:uestion)?\s*)?\d+\s*[.):\-]\s*", "", s)
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return s


def _question_completeness_score(q: Dict[str, Any]) -> Tuple[int, int, int]:
    opts = sum(1 for k in ("option1", "option2", "option3", "option4") if str(q.get(k) or "").strip())
    has_ans = 1 if str(q.get("answer") or "").strip() else 0
    stem_len = len(str(q.get("question") or "").strip())
    return (opts, has_ans, stem_len)


def deduplicate_extracted_questions(questions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Collapse overlapping extracted questions across multiple photos, keeping the fuller stem+options copy."""
    if not isinstance(questions, list):
        return []
    ordered: List[Dict[str, Any]] = []
    index_by_key: Dict[str, int] = {}
    for item in questions:
        if not isinstance(item, dict):
            continue
        key = _normalize_stem_key(str(item.get("question") or ""))
        if not key:
            continue
        if key in index_by_key:
            pos = index_by_key[key]
            if _question_completeness_score(item) > _question_completeness_score(ordered[pos]):
                ordered[pos] = item
        else:
            index_by_key[key] = len(ordered)
            ordered.append(item)
    return ordered


def is_question_import_intent(message: str, attachments: List[Dict[str, Any]]) -> bool:
    """Decide whether attached files should extract MCQ questions for import vs Vision/doc Q&A."""
    if not attachments:
        return False
    msg = str(message or "").strip()
    if not msg:
        return True
    has_import_verb = bool(_IMPORT_VERB_RE.search(msg))
    has_import_target = bool(_IMPORT_TARGET_RE.search(msg))
    if has_import_verb and has_import_target:
        return True
    if _QA_ONLY_RE.search(msg) and not has_import_verb:
        return False
    # If the attachment already parsed structured MCQ rows (CSV/XLSX/DOCX) and user asks to use/upload them
    if any(len(a.get("local_questions") or []) > 0 for a in attachments) and has_import_verb:
        return True
    return False
