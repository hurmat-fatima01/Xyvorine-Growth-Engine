"""Plain-text extraction for the document formats government listings commonly attach."""

import io
import logging
import re
import zipfile
from dataclasses import dataclass
from html.parser import HTMLParser

from defusedxml import ElementTree
from pypdf import PdfReader
from pypdf.errors import PdfReadError

logger = logging.getLogger(__name__)

MAX_DOCX_XML_BYTES = 50 * 1024 * 1024
_WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


class UnsupportedDocument(Exception):
    """The file cannot be turned into text; the message is safe to show to users."""


@dataclass
class ExtractedDocument:
    format: str
    # One entry per page for PDFs; a single entry for formats without pages.
    pages: list[str]

    @property
    def characters(self) -> int:
        return sum(len(page) for page in self.pages)


def normalize_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "")
    text = re.sub(r"[ \t\f\v]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def detect_format(content: bytes, content_type: str, filename: str) -> str | None:
    name = filename.lower()
    if content.startswith(b"%PDF") or content_type == "application/pdf" or name.endswith(".pdf"):
        return "pdf"
    if content.startswith(b"PK") and (name.endswith(".docx") or "wordprocessingml" in content_type):
        return "docx"
    if content.startswith(b"PK"):
        # Other ZIP containers (xlsx, pptx, zip archives) are not supported yet.
        return "docx" if _is_docx(content) else None
    if "html" in content_type or name.endswith((".html", ".htm")):
        return "html"
    if content_type.startswith("text/") or name.endswith((".txt", ".md", ".csv")):
        return "text"
    return None


def _is_docx(content: bytes) -> bool:
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            return "word/document.xml" in archive.namelist()
    except zipfile.BadZipFile:
        return False


def _extract_pdf(content: bytes, max_pages: int) -> list[str]:
    try:
        reader = PdfReader(io.BytesIO(content))
        if reader.is_encrypted and not reader.decrypt(""):
            raise UnsupportedDocument("The PDF is password protected")
        pages = []
        for page in reader.pages[:max_pages]:
            try:
                pages.append(normalize_text(page.extract_text() or ""))
            except Exception:  # noqa: BLE001 - one damaged page should not lose the document
                logger.warning("Skipping a PDF page that could not be read", exc_info=True)
                pages.append("")
        return pages
    except PdfReadError as exc:
        raise UnsupportedDocument("The PDF could not be read") from exc


def _extract_docx(content: bytes) -> list[str]:
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            info = archive.getinfo("word/document.xml")
            if info.file_size > MAX_DOCX_XML_BYTES:
                raise UnsupportedDocument("The Word document is too large to process")
            root = ElementTree.fromstring(archive.read(info))
    except (zipfile.BadZipFile, KeyError) as exc:
        raise UnsupportedDocument("The Word document could not be read") from exc
    except ElementTree.ParseError as exc:
        raise UnsupportedDocument("The Word document could not be read") from exc

    paragraphs = []
    for paragraph in root.iter(f"{_WORD_NS}p"):
        parts = []
        for node in paragraph.iter():
            if node.tag == f"{_WORD_NS}t" and node.text:
                parts.append(node.text)
            elif node.tag == f"{_WORD_NS}tab":
                parts.append("\t")
            elif node.tag in (f"{_WORD_NS}br", f"{_WORD_NS}cr"):
                parts.append("\n")
        paragraphs.append("".join(parts))
    return [normalize_text("\n".join(paragraphs))]


class _TextCollector(HTMLParser):
    _SKIP = {"script", "style", "noscript", "template", "svg", "head"}
    _BLOCK = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "section", "table"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skipping = 0

    def handle_starttag(self, tag: str, attrs) -> None:
        if tag in self._SKIP:
            self._skipping += 1
        elif tag in self._BLOCK:
            self.parts.append("\n- " if tag == "li" else "\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in self._SKIP and self._skipping:
            self._skipping -= 1
        elif tag in self._BLOCK:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if not self._skipping:
            self.parts.append(data)


def html_to_text(html: str) -> str:
    collector = _TextCollector()
    collector.feed(html)
    collector.close()
    # List items stay together instead of becoming separate paragraphs.
    return re.sub(r"\n+- ", "\n- ", normalize_text("".join(collector.parts)))


def _decode(content: bytes) -> str:
    for encoding in ("utf-8", "cp1252"):
        try:
            return content.decode(encoding)
        except UnicodeDecodeError:
            continue
    return content.decode("latin-1")


def extract_text(
    content: bytes, *, content_type: str, filename: str, max_pages: int
) -> ExtractedDocument:
    kind = detect_format(content, content_type, filename)
    if kind == "pdf":
        pages = _extract_pdf(content, max_pages)
    elif kind == "docx":
        pages = _extract_docx(content)
    elif kind == "html":
        pages = [html_to_text(_decode(content))]
    elif kind == "text":
        pages = [normalize_text(_decode(content))]
    else:
        raise UnsupportedDocument("This file format is not supported yet")

    document = ExtractedDocument(format=kind, pages=pages)
    if document.characters < 20:
        if kind == "pdf":
            raise UnsupportedDocument("The PDF has no text layer (it may be a scanned image)")
        raise UnsupportedDocument("The document contains no readable text")
    return document
