import pytest

from app.documents.chunking import chunk_pages
from app.documents.extractors import UnsupportedDocument, extract_text, html_to_text
from tests.helpers import make_docx, make_pdf


def extract(content: bytes, content_type: str = "", filename: str = ""):
    return extract_text(content, content_type=content_type, filename=filename, max_pages=50)


def test_extracts_pdf_text_per_page():
    document = extract(make_pdf("Proposals are due January 15 2027"), "application/pdf")
    assert document.format == "pdf"
    assert "Proposals are due January 15 2027" in document.pages[0]


def test_pdf_without_text_layer_is_reported_as_scanned():
    with pytest.raises(UnsupportedDocument, match="scanned"):
        extract(make_pdf(None), "application/pdf")


def test_extracts_word_documents_detected_by_content():
    content = make_docx(["Statement of Work", "The contractor shall provide network support."])
    document = extract(content, "application/octet-stream", "download")
    assert document.format == "docx"
    assert document.pages == ["Statement of Work\nThe contractor shall provide network support."]


def test_html_drops_scripts_and_keeps_list_items():
    text = html_to_text(
        "<html><head><title>x</title></head><body><script>steal()</script>"
        "<p>Eligible applicants:</p><ul><li>Small businesses</li><li>Nonprofits</li></ul></body>"
    )
    assert text == "Eligible applicants:\n- Small businesses\n- Nonprofits"


def test_unsupported_formats_are_rejected():
    with pytest.raises(UnsupportedDocument, match="not supported"):
        extract(b"\x89PNG\r\n\x1a\nbinary", "image/png", "scan.png")


def test_chunks_respect_size_overlap_and_pages():
    page_one = "\n\n".join(f"Paragraph {i} " + "word " * 60 for i in range(10))
    page_two = "Page two begins. " + "detail " * 150
    chunks = chunk_pages([page_one, page_two], paged=True, size=800, overlap=100)
    assert len(chunks) > 3
    assert all(len(chunk.text) <= 800 for chunk in chunks)
    assert chunks[0].page == 1
    # A chunk records the page it starts on.
    assert chunks[-1].page == 2
    # Consecutive chunks share text so a sentence split across them is still retrievable.
    assert chunks[1].text[:40].split()[0] in chunks[0].text


def test_long_paragraphs_are_split_at_sentences():
    paragraph = " ".join(f"Sentence number {i} explains a requirement." for i in range(80))
    chunks = chunk_pages([paragraph], paged=False, size=500, overlap=50)
    assert all(len(chunk.text) <= 500 for chunk in chunks)
    assert all(chunk.page is None for chunk in chunks)
