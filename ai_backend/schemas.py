"""Request and response models shared by the API routes.

The frontend keeps vehicles, service records and conversations in the
browser, so every request carries the context it needs. The limits here are
what keep one request inside Groq's per-minute token budget.
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field

Market = Literal["uk", "us", "eu"]
DistanceUnit = Literal["mi", "km"]
Severity = Literal["ok", "monitor", "urgent", "stop"]


class VehicleProfile(BaseModel):
    year: int = Field(ge=1950, le=2100)
    make: str = Field(min_length=1, max_length=40)
    model: str = Field(min_length=1, max_length=60)
    # Always miles. The frontend converts from the owner's display unit.
    mileage: int = Field(ge=0, le=2_000_000)
    vin: Optional[str] = Field(default=None, max_length=17)
    notes: Optional[str] = Field(default=None, max_length=500)


class ServicePart(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    cost: Optional[float] = Field(default=None, ge=0)
    warranty: Optional[str] = Field(default=None, max_length=60)


class ServiceRecord(BaseModel):
    date: Optional[str] = Field(default=None, max_length=10, description="YYYY-MM-DD")
    mileage: Optional[int] = Field(default=None, ge=0, le=2_000_000)
    garage: Optional[str] = Field(default=None, max_length=80)
    work: str = Field(min_length=1, max_length=400)
    parts: list[ServicePart] = Field(default_factory=list, max_length=20)
    total_cost: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = Field(default=None, max_length=400)


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=6000)


class Preferences(BaseModel):
    market: Market = "uk"
    distance_unit: DistanceUnit = "mi"


class AnalyzeRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    vehicle: VehicleProfile
    history: list[ChatTurn] = Field(default_factory=list, max_length=40)
    service_records: list[ServiceRecord] = Field(default_factory=list, max_length=50)
    preferences: Preferences = Field(default_factory=Preferences)


class Cause(BaseModel):
    name: str
    likelihood: Literal["high", "medium", "low"]


class Triage(BaseModel):
    severity: Severity
    summary: str
    safe_to_drive: Literal["yes", "caution", "no"]
    likely_causes: list[Cause] = Field(default_factory=list)
    systems: list[str] = Field(default_factory=list)
    fault_codes: list[str] = Field(default_factory=list)
    cost_low: Optional[int] = None
    cost_high: Optional[int] = None
    next_steps: list[str] = Field(default_factory=list)


class Source(BaseModel):
    title: str
    url: str


class Usage(BaseModel):
    input_tokens: int = 0
    output_tokens: int = 0


class AnalyzeResponse(BaseModel):
    reply: str
    suggestions: list[str]
    triage: Optional[Triage] = None
    sources: list[Source] = Field(default_factory=list)
    usage: Usage = Field(default_factory=Usage)


class ReceiptTextRequest(BaseModel):
    text: str = Field(min_length=20, max_length=20_000)


class ReceiptResponse(BaseModel):
    record: ServiceRecord


PlanId = Literal["starter", "pro", "enterprise"]


class CheckoutRequest(BaseModel):
    plan_id: PlanId
    email: Optional[str] = Field(default=None, max_length=254)


class CheckoutResponse(BaseModel):
    url: str


class ClaimRequest(BaseModel):
    session_id: str = Field(max_length=255)


class ClaimReceipt(BaseModel):
    id: str
    plan: str
    amount: Optional[int] = None
    currency: Optional[str] = None
    invoice_url: Optional[str] = None
    created: int


class ClaimResponse(BaseModel):
    token: str
    plan: str
    receipt: ClaimReceipt


class BillingConfigResponse(BaseModel):
    mode: Optional[str] = None


class EntitlementResponse(BaseModel):
    plan: str
    expires_at: Optional[int] = None


class UsageResponse(BaseModel):
    plan: str
    used: int
    limit: int
    resets_at: int
