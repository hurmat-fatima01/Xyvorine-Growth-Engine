import io
import zipfile

from app.llm.gemini import EmbeddingResult, Usage
from app.rag.store import StoredChunk


def make_docx(paragraphs: list[str]) -> bytes:
    body = "".join(f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p>" for text in paragraphs)
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{body}</w:body></w:document>"
    )
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("word/document.xml", xml)
    return buffer.getvalue()


def make_pdf(text: str | None) -> bytes:
    """A minimal one-page PDF; with text=None the page has no text layer."""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode() if text else b""
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(f"{number} 0 obj\n".encode() + body + b"\nendobj\n")
    xref = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        out.write(f"{offset:010d} 00000 n \n".encode())
    out.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF".encode()
    )
    return out.getvalue()


class FakeStore:
    def __init__(self) -> None:
        self.indexes: dict[str, dict] = {}
        self.chunks: dict[str, list[dict]] = {}
        self.searches = 0

    async def get_index(self, opportunity_id: str) -> dict | None:
        return self.indexes.get(opportunity_id)

    async def replace(self, opportunity_id: str, chunks: list[dict], record: dict) -> None:
        self.chunks[opportunity_id] = chunks
        self.indexes[opportunity_id] = {**record, "_id": opportunity_id}

    async def all_chunks(self, opportunity_id: str) -> list[StoredChunk]:
        return [
            StoredChunk(
                document_index=c["documentIndex"],
                document_name=c["documentName"],
                url=c.get("url"),
                page=c.get("page"),
                chunk_index=c["chunkIndex"],
                text=c["text"],
            )
            for c in self.chunks.get(opportunity_id, [])
        ]

    async def search(self, opportunity_id: str, vector, *, limit: int):
        self.searches += 1
        return (await self.all_chunks(opportunity_id))[:limit]


class FakeLlm:
    embedding_model = "fake-embedding"
    chat_model = "fake-chat"
    dimensions = 4

    def __init__(self) -> None:
        self.outputs: dict[type, object] = {}
        self.prompts: list[str] = []
        self.histories: list[list] = []
        self.embedded: list[str] = []

    async def embed(self, texts: list[str], *, task_type: str) -> EmbeddingResult:
        self.embedded.extend(texts)
        usage = Usage(model=self.embedding_model, calls=1)
        return EmbeddingResult(vectors=[[0.1, 0.2, 0.3, 0.4] for _ in texts], usage=usage)

    async def generate_structured(self, *, system, history, prompt, schema, **_):
        self.prompts.append(prompt)
        self.histories.append(history)
        return self.outputs[schema], Usage(
            model=self.chat_model, input_tokens=100, output_tokens=20, calls=1
        )
