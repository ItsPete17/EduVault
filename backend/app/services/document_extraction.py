"""Bounded text-only parsing. Never extracts archive members to the filesystem."""
from io import BytesIO
import logging
import multiprocessing
import re
import time
from threading import BoundedSemaphore
from zipfile import ZipFile
import psutil

_workers = BoundedSemaphore(2)


def document_sections(raw, extension, limits):
    from defusedxml.ElementTree import fromstring
    if extension == "pdf":
        from pypdf import PdfReader, overwrite_configuration
        logging.getLogger("pypdf").disabled = True
        # Independent child process, so these parser limits are not global API state.
        overwrite_configuration(zlib_maximum_output_length=2 * 1024 * 1024,
            lzw_maximum_output_length=2 * 1024 * 1024,
            maximum_declared_stream_length=2 * 1024 * 1024,
            array_based_stream_maximum_output_length=2 * 1024 * 1024,
            run_length_maximum_output_length=2 * 1024 * 1024,
            disable_legacy_handling=True)
        reader = PdfReader(BytesIO(raw), strict=True)
        if reader.is_encrypted or len(reader.pages) > limits["pages"]:
            raise ValueError("Unsupported or oversized PDF")
        for index, page in enumerate(reader.pages, 1):
            content = page.get_contents()
            if content and len(content.get_data()) > 2 * 1024 * 1024:
                raise ValueError("Oversized PDF page")
            yield f"Page {index}", page.extract_text() or ""
        return
    with ZipFile(BytesIO(raw)) as archive:
        infos = archive.infolist()
        if len(infos) > 2000 or sum(i.file_size for i in infos) > 25 * 1024 * 1024:
            raise ValueError("Oversized document container")
        def xml(name):
            if archive.getinfo(name).file_size > 2 * 1024 * 1024:
                raise ValueError("Oversized document part")
            return fromstring(archive.read(name), forbid_dtd=True)
        if extension == "docx":
            ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
            for index, paragraph in enumerate(xml("word/document.xml").iter(ns + "p"), 1):
                yield f"Paragraph {index}", "".join(t.text or "" for t in paragraph.iter(ns + "t"))
        elif extension == "pptx":
            ns = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
            relns = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
            relations = {r.attrib["Id"]: r.attrib.get("Target", "") for r in xml("ppt/_rels/presentation.xml.rels")
                         if r.attrib.get("TargetMode") != "External"}
            slides = list(xml("ppt/presentation.xml").iter(ns + "sldId"))
            if len(slides) > limits["pages"]:
                raise ValueError("Too many slides")
            for index, slide in enumerate(slides, 1):
                target = relations.get(slide.attrib.get(relns + "id"), "")
                if not re.fullmatch(r"slides/slide\d+\.xml", target):
                    raise ValueError("Unsupported slide relationship")
                root = xml("ppt/" + target)
                yield f"Slide {index}", " ".join(t.text or "" for t in root.iter("{http://schemas.openxmlformats.org/drawingml/2006/main}t"))
        else:
            raise ValueError("Unsupported format")


def extract_chunks(raw, extension, limits):
    chunks, total = [], 0
    for locator, text in document_sections(raw, extension, limits):
        clean = " ".join(text.replace("\x00", "").split())
        if not clean:
            continue
        # Complete documents only: oversize indexes fail instead of implying completeness.
        total += len(clean)
        if total > limits["chars"]:
            raise ValueError("Text budget exceeded")
        for offset in range(0, len(clean), limits["chunk_chars"] - 120):
            chunks.append((locator, clean[offset:offset + limits["chunk_chars"]]))
            if len(chunks) > limits["chunks"]:
                raise ValueError("Chunk budget exceeded")
            if offset + limits["chunk_chars"] >= len(clean):
                break
    return chunks


def _worker(sender, raw, extension, limits):
    logging.disable(logging.CRITICAL)
    try:
        sender.send((True, extract_chunks(raw, extension, limits)))
    except Exception:
        sender.send((False, []))
    finally:
        sender.close()


def bounded_extract(raw, extension, limits):
    # No durable background queue: synchronous isolated worker; retry is explicit.
    if not _workers.acquire(blocking=False):
        raise ValueError("Extraction capacity unavailable")
    process = receiver = sender = None
    try:
        context = multiprocessing.get_context("spawn")
        receiver, sender = context.Pipe(duplex=False)
        process = context.Process(target=_worker, args=(sender, raw, extension, limits), daemon=True)
        process.start()
        sender.close()
        deadline = time.monotonic() + limits["timeout"]
        monitor = psutil.Process(process.pid)
        while time.monotonic() < deadline:
            if receiver.poll(.05):
                success, chunks = receiver.recv()
                if success:
                    return chunks
                raise ValueError("Text unavailable")
            if not process.is_alive() or monitor.memory_info().rss > limits["memory_mb"] * 1024 * 1024:
                break
        raise ValueError("Extraction budget exceeded")
    finally:
        if process is not None and process.pid:
            if process.is_alive():
                process.terminate()
            process.join(timeout=2)
            process.close()
        if receiver is not None:
            receiver.close()
        if sender is not None:
            sender.close()
        _workers.release()
