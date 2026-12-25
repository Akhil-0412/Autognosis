"""Turn a garage receipt or invoice into a structured service record."""

import asyncio
import io
import logging
import re
from typing import Optional

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from agent import AgentBusy, _is_rate_limit, _llm
from formatting import plain_text
from schemas import ServicePart, ServiceRecord

logger = logging.getLogger("autognosis.receipts")

# A long multi-page invoice is mostly terms and conditions. The first few
# thousand characters hold the work done and the parts.
_MAX_TEXT_CHARS = 12_000
MAX_UPLOAD_BYTES = 4 * 1024 * 1024
_RECEIPT_BUDGET_S = 30  # Vercel stops the function at 60 s


class UnreadableDocument(ValueError):
    """The upload is not a document we can read, or holds no text."""


class _Part(BaseModel):
    name: str = Field(description="Part name as written on the receipt.")
    cost: Optional[float] = Field(default=None, description="Cost of the part, number only.")
    warranty: Optional[str] = Field(
        default=None, description="Warranty period if stated, e.g. '12 months' or '2 years'."
    )


class _Extraction(BaseModel):
    """A single visit to a garage, as recorded on its receipt or invoice."""

    is_service_document: bool = Field(
        description="False if the text is not a vehicle service receipt, invoice or warranty document."
    )
    date: Optional[str] = Field(default=None, description="Date of the work as YYYY-MM-DD.")
    mileage: Optional[int] = Field(default=None, description="Odometer reading at the visit.")
    mileage_unit: Optional[str] = Field(default=None, description="'mi' or 'km' if the receipt says.")
    garage: Optional[str] = Field(default=None, description="Name of the garage or dealer.")
    work: str = Field(
        default="",
        description="One sentence summarising the work performed, under thirty words.",
    )
    parts: list[_Part] = Field(default_factory=list, description="Parts replaced, at most twenty.")
    total_cost: Optional[float] = Field(default=None, description="Invoice total, number only.")
    notes: Optional[str] = Field(
        default=None, description="Advisories or recommendations from the mechanic, under forty words."
    )


def text_from_upload(filename: str, content: bytes) -> str:
    if len(content) > MAX_UPLOAD_BYTES:
        raise UnreadableDocument("That file is larger than 4 MB.")

    name = (filename or "").lower()
    if name.endswith(".pdf") or content[:5] == b"%PDF-":
        from pypdf import PdfReader

        try:
            reader = PdfReader(io.BytesIO(content))
            text = "\n".join((page.extract_text() or "") for page in reader.pages[:6])
        except Exception as exc:
            raise UnreadableDocument("That PDF could not be read.") from exc
        if not text.strip():
            raise UnreadableDocument(
                "That PDF has no selectable text. It is probably a scan; paste the text instead."
            )
        return text

    if name.endswith((".txt", ".text", ".csv", ".md", ".eml")) or not name:
        return content.decode("utf-8", errors="ignore")

    raise UnreadableDocument("Upload a PDF or a text file, or paste the receipt text.")


async def extract_record(text: str) -> ServiceRecord:
    text = text.strip()[:_MAX_TEXT_CHARS]
    if len(text) < 20:
        raise UnreadableDocument("There is not enough text to read a receipt from.")

    llm = _llm("GROQ_FAST_MODEL", "openai/gpt-oss-20b", reasoning="low")
    try:
        result = await asyncio.wait_for(llm.with_structured_output(_Extraction).ainvoke(
            [
                SystemMessage(
                    content=(
                        "You read vehicle service receipts and invoices and record what was "
                        "done. Only record what the document states; leave a field null "
                        "rather than guess."
                    )
                ),
                HumanMessage(content=f"Document text:\n\n{text}"),
            ]
        ), timeout=_RECEIPT_BUDGET_S)
    except Exception as exc:
        if _is_rate_limit(exc):
            raise AgentBusy(str(exc)) from exc
        raise

    if not isinstance(result, _Extraction):
        raise ValueError("the model did not return a record")
    if not result.is_service_document or not result.work.strip():
        raise UnreadableDocument("That does not look like a vehicle service receipt.")

    mileage = _to_miles(result.mileage, result.mileage_unit, text)

    return ServiceRecord(
        date=_iso_date(result.date),
        mileage=mileage,
        garage=_clip(result.garage, 80),
        work=_clip(plain_text(result.work), 400) or "Service visit",
        parts=[
            ServicePart(
                name=_clip(p.name, 80) or "Part",
                cost=p.cost if p.cost is not None and p.cost >= 0 else None,
                warranty=_clip(p.warranty, 60),
            )
            for p in result.parts[:20]
            if p.name and p.name.strip()
        ],
        total_cost=result.total_cost if result.total_cost is not None and result.total_cost >= 0 else None,
        notes=_clip(plain_text(result.notes or ""), 400),
    )


_KM_RE = re.compile(r"\b(km|kms|kilomet(?:re|er)s?)\b", re.IGNORECASE)


def _to_miles(mileage: Optional[int], unit: Optional[str], text: str) -> Optional[int]:
    """Odometer in miles. The model sometimes labels a unitless reading as km,
    so only convert when the document itself mentions kilometres."""
    if mileage is None:
        return None
    if (unit or "").lower().startswith("k") and _KM_RE.search(text):
        mileage = round(mileage / 1.609344)
    return mileage if 0 <= mileage <= 2_000_000 else None


def _clip(value: Optional[str], limit: int) -> Optional[str]:
    if value is None:
        return None
    value = value.strip()
    return value[:limit] if value else None


def _iso_date(value: Optional[str]) -> Optional[str]:
    from datetime import date

    if not value:
        return None
    try:
        return date.fromisoformat(value.strip()[:10]).isoformat()
    except ValueError:
        return None
