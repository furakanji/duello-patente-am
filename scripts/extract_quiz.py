#!/usr/bin/env python3
"""
Estrazione deterministica dei quiz ministeriali ufficiali Patente AM dal PDF
del Ministero delle Infrastrutture e dei Trasporti.

Fonte unica:
https://www.ilportaledellautomobilista.it/documents/56611/57321/Domande+Revisione+AM+italiano+04+04+2025/4f244772-9daf-4ffd-91e4-a60707127f98

Regole:
- Zero modifiche / zero parafrasi al testo delle domande.
- Estrazione immagini direttamente dagli XObject del PDF associati alla cella della riga.
- Se un'immagine non è estraibile/valida in modo pulito, la domanda viene esclusa.
- Validazione automatica finale sul JSON generato.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import sys
import urllib.request
from pathlib import Path
from typing import Any

import pdfplumber
from PIL import Image
from pypdf import PdfReader

OFFICIAL_PDF_URL = (
    "https://www.ilportaledellautomobilista.it/documents/56611/57321/"
    "Domande+Revisione+AM+italiano+04+04+2025/4f244772-9daf-4ffd-91e4-a60707127f98"
)

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_PDF_PATH = ROOT_DIR / "data_raw" / "domande_am.pdf"
OUTPUT_JSON_PATH = ROOT_DIR / "src" / "data" / "domande_am.json"
OUTPUT_IMAGES_DIR = ROOT_DIR / "public" / "images" / "quiz"

QUESITO_HEADER_RE = re.compile(r"Quesito\s+n°\s*(\d+)\s*-\s*(.+)")
CORRUPT_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]|(\(cid:\d+\))")


def download_pdf(dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(OFFICIAL_PDF_URL, headers={"User-Agent": "Mozilla/5.0"})
    print(f"Download PDF ministeriale in {dest}...")
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    dest.write_bytes(data)
    print(f"Scaricati {len(data):,} byte.")


def normalize_cell_text(raw: str) -> str:
    """Ricompone esclusivamente gli a capo di impaginazione della cella PDF senza modificare parole."""
    lines = [line.strip() for line in raw.splitlines() if line.strip()]
    return " ".join(lines).strip()


def extract_page_quesito_headers(page: pdfplumber.page.Page) -> list[tuple[float, str, str]]:
    """Trova tutti i titoli 'Quesito n° XXXX - Argomento' con la loro coordinata verticale top."""
    headers: list[tuple[float, str, str]] = []
    words = page.extract_words(use_text_flow=False, keep_blank_chars=False)
    # Raggruppa parole per riga (tolleranza 3pt su top)
    lines: list[tuple[float, list[dict[str, Any]]]] = []
    for w in sorted(words, key=lambda item: (round(item["top"], 1), item["x0"])):
        if lines and abs(w["top"] - lines[-1][0]) <= 3.0:
            lines[-1][1].append(w)
        else:
            lines.append((w["top"], [w]))

    for top, line_words in lines:
        line_words.sort(key=lambda item: item["x0"])
        line_text = " ".join(w["text"] for w in line_words)
        m = QUESITO_HEADER_RE.search(line_text)
        if m:
            headers.append((top, m.group(1).strip(), m.group(2).strip()))
    return headers


def validate_image_bytes(img_bytes: bytes) -> tuple[bool, str]:
    """Verifica con Pillow che i byte rappresentino un'immagine integra e leggibile."""
    try:
        with Image.open(io.BytesIO(img_bytes)) as im:
            im.verify()
        with Image.open(io.BytesIO(img_bytes)) as im2:
            fmt = (im2.format or "").lower()
            w, h = im2.size
            if w < 16 or h < 16:
                return False, ""
            ext = "jpg" if fmt in ("jpeg", "jpg") else fmt
            if ext not in ("jpg", "png", "webp"):
                return False, ""
            return True, ext
    except Exception:
        return False, ""


def extract_quiz(pdf_path: Path, output_json: Path, images_dir: Path) -> tuple[list[dict[str, Any]], int]:
    images_dir.mkdir(parents=True, exist_ok=True)
    # Pulisce eventuali immagini precedenti nella cartella target
    for old_file in images_dir.glob("*"):
        if old_file.is_file():
            old_file.unlink()

    reader = PdfReader(str(pdf_path))
    questions: list[dict[str, Any]] = []
    excluded_count = 0

    # Deduplicazione deterministica delle immagini identiche (stesso SHA-256)
    hash_to_relpath: dict[str, str] = {}
    img_counter = 0

    current_argomento = ""
    current_quesito = ""

    with pdfplumber.open(str(pdf_path)) as pdf:
        if len(pdf.pages) != len(reader.pages):
            raise RuntimeError(
                f"Conteggio pagine incoerente tra pdfplumber ({len(pdf.pages)}) e pypdf ({len(reader.pages)})."
            )

        for pno, page in enumerate(pdf.pages):
            pypdf_page = reader.pages[pno]
            xobj_map: dict[str, bytes] = {}
            for pimg in pypdf_page.images:
                base = pimg.name.rsplit(".", 1)[0]
                xobj_map[base] = pimg.data

            page_headers = extract_page_quesito_headers(page)
            tables = sorted(page.find_tables(), key=lambda t: t.bbox[1])

            for table in tables:
                for row in table.rows:
                    cells = row.cells
                    if len(cells) != 4:
                        excluded_count += 1
                        continue

                    row_top = row.bbox[1]
                    # Aggiorna il quesito/argomento corrente se un header precede questa riga nella pagina
                    for h_top, h_num, h_arg in page_headers:
                        if h_top < row_top:
                            current_quesito = h_num
                            current_argomento = h_arg

                    num_raw = page.crop(cells[0]).extract_text() if cells[0] else ""
                    domanda_raw = page.crop(cells[1]).extract_text() if cells[1] else ""
                    risp_raw = page.crop(cells[2]).extract_text() if cells[2] else ""

                    num_str = normalize_cell_text(num_raw or "")
                    domanda = normalize_cell_text(domanda_raw or "")
                    risp_str = normalize_cell_text(risp_raw or "").upper()

                    # Salta intestazioni tabella ripetute
                    if num_str.lower() == "numero domanda":
                        continue

                    if not num_str.isdigit() or risp_str not in ("VERO", "FALSO") or not domanda:
                        excluded_count += 1
                        continue

                    # Associa immagine nella 4ª colonna verificando che il centro ricada nella cella
                    img_relpath: str | None = None
                    c4 = cells[3]
                    matched_imgs = []
                    if c4:
                        cx0, ctop, cx1, cbot = c4
                        for im in page.images:
                            ix = (im["x0"] + im["x1"]) / 2.0
                            iy = (im["top"] + im["bottom"]) / 2.0
                            if (cx0 - 2.0) <= ix <= (cx1 + 2.0) and (ctop - 2.0) <= iy <= (cbot + 2.0):
                                matched_imgs.append(im)

                    if len(matched_imgs) > 1:
                        # Ambiguità sull'immagine: escludi domanda
                        excluded_count += 1
                        continue
                    elif len(matched_imgs) == 1:
                        xobj_name = matched_imgs[0].get("name", "")
                        img_bytes = xobj_map.get(xobj_name)
                        if not img_bytes:
                            excluded_count += 1
                            continue
                        ok, ext = validate_image_bytes(img_bytes)
                        if not ok:
                            excluded_count += 1
                            continue
                        digest = hashlib.sha256(img_bytes).hexdigest()
                        if digest not in hash_to_relpath:
                            img_counter += 1
                            filename = f"fig_{img_counter:03d}.{ext}"
                            (images_dir / filename).write_bytes(img_bytes)
                            hash_to_relpath[digest] = f"/images/quiz/{filename}"
                        img_relpath = hash_to_relpath[digest]
                    else:
                        # Se il testo fa riferimento esplicito a una figura ma nessuna immagine è estraibile, escludi
                        low = domanda.lower()
                        if "raffigurat" in low or "figura" in low:
                            excluded_count += 1
                            continue

                    questions.append(
                        {
                            "id": len(questions) + 1,
                            "codice_ministeriale": num_str,
                            "argomento": current_argomento,
                            "quesito": current_quesito,
                            "domanda": domanda,
                            "risposta_corretta": risp_str == "VERO",
                            "immagine": img_relpath,
                        }
                    )

    output_json.parent.mkdir(parents=True, exist_ok=True)
    output_json.write_text(
        json.dumps(questions, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return questions, excluded_count


def validate_dataset(json_path: Path, public_dir: Path) -> None:
    """Esegue il check automatico rigoroso sul file JSON generato."""
    data = json.loads(json_path.read_text(encoding="utf-8"))
    assert isinstance(data, list) and len(data) > 0, "Il JSON deve essere una lista non vuota."

    seen_ids: set[int] = set()
    seen_codes: set[str] = set()
    true_count = 0
    false_count = 0
    img_count = 0
    unique_imgs: set[str] = set()

    for idx, item in enumerate(data, start=1):
        qid = item.get("id")
        assert isinstance(qid, int) and qid == idx, f"ID non progressivo alla posizione {idx}: {qid}"
        assert qid not in seen_ids, f"ID duplicato: {qid}"
        seen_ids.add(qid)

        code = item.get("codice_ministeriale")
        assert isinstance(code, str) and code.isdigit(), f"Codice ministeriale non valido: {code}"
        assert code not in seen_codes, f"Codice ministeriale duplicato: {code}"
        seen_codes.add(code)

        domanda = item.get("domanda")
        assert isinstance(domanda, str) and len(domanda.strip()) >= 10, f"Domanda vuota/troppo corta ID {qid}"
        assert not CORRUPT_CHAR_RE.search(domanda), f"Caratteri corrotti rilevati in ID {qid}: {domanda!r}"

        risp = item.get("risposta_corretta")
        assert isinstance(risp, bool), f"Risposta non booleana in ID {qid}: {risp!r}"
        if risp:
            true_count += 1
        else:
            false_count += 1

        img = item.get("immagine")
        if img is not None:
            assert isinstance(img, str) and img.startswith("/images/quiz/"), f"Path immagine non valido: {img}"
            img_file = public_dir / img.lstrip("/")
            assert img_file.is_file(), f"Immagine mancante su disco: {img_file}"
            with Image.open(img_file) as im:
                im.verify()
            img_count += 1
            unique_imgs.add(img)
        else:
            low = domanda.lower()
            assert "raffigurat" not in low and "figura" not in low, (
                f"Domanda ID {qid} cita una figura ma manca l'immagine: {domanda}"
            )

    print("=" * 60)
    print("VALIDAZIONE AUTOMATICA COMPLETATA CON SUCCESSO")
    print("=" * 60)
    print(f"Totale domande estratte:   {len(data)}")
    print(f"  - Risposta VERO (true):  {true_count}")
    print(f"  - Risposta FALSO (false):{false_count}")
    print(f"  - Con immagine:          {img_count} ({len(unique_imgs)} file unici in public/images/quiz/)")
    print(f"  - Senza immagine:        {len(data) - img_count}")
    print(f"File JSON generato:        {json_path}")
    print("=" * 60)


def main() -> int:
    parser = argparse.ArgumentParser(description="Estrazione deterministica quiz Patente AM dal PDF ministeriale.")
    parser.add_argument("--pdf", type=Path, default=DEFAULT_PDF_PATH, help="Percorso del PDF locale.")
    parser.add_argument("--download", action="store_true", help="Scarica nuovamente il PDF ufficiale.")
    args = parser.parse_args()

    if args.download or not args.pdf.is_file():
        download_pdf(args.pdf)

    questions, excluded = extract_quiz(args.pdf, OUTPUT_JSON_PATH, OUTPUT_IMAGES_DIR)
    print(f"Domande estratte: {len(questions)} | Righe/domande escluse: {excluded}")
    validate_dataset(OUTPUT_JSON_PATH, ROOT_DIR / "public")

    print("\n--- SAMPLE DI 5 DOMANDE ESTRATTE ---")
    sample_indices = [0, 3, 500, 1000, len(questions) - 1]
    sample = [questions[i] for i in sample_indices if i < len(questions)]
    print(json.dumps(sample, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
