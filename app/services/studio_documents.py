"""Read editable text from documents without executing document content."""

from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool

router = APIRouter()
LIMIT = 20 * 1024 * 1024
WORD = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def extract(suffix, content):
    if suffix == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(BytesIO(content))
        if reader.is_encrypted:
            raise ValueError("Buka proteksi PDF sebelum mengimpornya.")
        if len(reader.pages) > 300:
            raise ValueError("Impor paling banyak 300 halaman PDF sekaligus.")
        return "\n\n".join(page.extract_text() or "" for page in reader.pages).strip()
    if suffix == ".docx":
        with ZipFile(BytesIO(content)) as archive:
            info = archive.getinfo("word/document.xml")
            if info.file_size > LIMIT:
                raise ValueError("Teks DOCX melebihi batas impor.")
            data = archive.read(info)
        if b"<!DOCTYPE" in data.upper():
            raise ValueError("Struktur XML dokumen tidak didukung.")
        root = ElementTree.fromstring(data)
        return "\n\n".join(
            "".join(item.text or "" if item.tag == WORD + "t" else "\n" if item.tag == WORD + "br" else "\t"
                    for item in paragraph.iter() if item.tag in {WORD+"t", WORD+"br", WORD+"tab"})
            for paragraph in root.iter(WORD+"p")
        ).strip()
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        if content.startswith((b"\xff\xfe", b"\xfe\xff")):
            return content.decode("utf-16")
        return content.decode("cp1252")


@router.post("/api/documents/extract")
async def document_text(request: Request, name: str):
    suffix = Path(name).suffix.lower()
    if suffix not in {".pdf", ".docx", ".txt", ".md", ".fountain"}:
        raise HTTPException(400, "Pilih dokumen PDF, DOCX, TXT, Markdown, atau Fountain.")
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > LIMIT:
            raise HTTPException(413, "Ukuran dokumen maksimal 20 MB.")
        content.extend(chunk)
    try:
        text = await run_in_threadpool(extract, suffix, content)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(400, "Dokumen gagal dibaca. Periksa apakah file dapat dibuka.") from exc
    if not text.strip():
        raise HTTPException(422, "Teks belum ditemukan. Untuk PDF pindai, jalankan OCR terlebih dahulu.")
    if len(text) > 250000:
        raise HTTPException(413, "Teks terlalu panjang. Bagi dokumen menjadi beberapa bagian.")
    return {"name": Path(name).name, "text": text}
