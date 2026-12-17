from typing import Any, Dict, List, Optional
from pydantic import BaseModel, EmailStr, Field


class TransactionCreate(BaseModel):
    idempotency_key: str = Field(..., min_length=4, max_length=120)
    customer_id: Optional[int] = None
    customer_external_id: Optional[str] = None
    amount: float = Field(..., gt=0, le=100000000)
    currency: str = Field(default="USD", min_length=3, max_length=10)
    txn_type: str = Field(default="WIRE_TRANSFER", max_length=40)
    channel: str = Field(default="API", max_length=40)
    location_city: str = Field(default="Mumbai", max_length=80)
    location_country: str = Field(default="India", max_length=80)
    counterparty_name: Optional[str] = Field(default=None, max_length=150)
    counterparty_account: Optional[str] = Field(default=None, max_length=64)
    counterparty_country: Optional[str] = Field(default="United States", max_length=80)
    device_fingerprint: Optional[str] = Field(default=None, max_length=100)
    status: str = Field(default="Completed", pattern="^(Completed|Pending|Failed)$")


class RuleCreate(BaseModel):
    code: str = Field(..., min_length=3, max_length=64)
    name: str = Field(..., min_length=3, max_length=150)
    description: str = Field(..., min_length=5)
    rule_type: str = Field(..., min_length=3, max_length=60)
    threshold_config: Dict[str, Any] = Field(default_factory=dict)
    severity: str = Field(default="High", pattern="^(Low|Medium|High|Critical)$")


class RuleUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=3, max_length=150)
    description: Optional[str] = Field(None, min_length=5)
    threshold_config: Optional[Dict[str, Any]] = None
    severity: Optional[str] = Field(None, pattern="^(Low|Medium|High|Critical)$")
    status: Optional[str] = Field(None, pattern="^(Active|Disabled|Pending Approval)$")
    change_summary: str = Field(default="Updated rule configuration", max_length=255)
    require_approval: bool = False


class RuleApprovalDecision(BaseModel):
    decision: str = Field(..., pattern="^(Approved|Rejected)$")
    comments: str = Field(default="", max_length=500)


class RuleTestRequest(BaseModel):
    rule_type: str
    threshold_config: Dict[str, Any] = Field(default_factory=dict)
    limit: int = Field(default=200, ge=10, le=1000)


class AlertActionRequest(BaseModel):
    assigned_to: Optional[int] = None
    status: Optional[str] = Field(
        None,
        pattern="^(Open|In Review|Escalated|False Positive|Suspicious|Closed)$",
    )
    notes: Optional[str] = Field(None, max_length=2000)


class CaseCreate(BaseModel):
    title: str = Field(..., min_length=4, max_length=255)
    description: str = Field(default="", max_length=3000)
    primary_customer_id: int
    severity: str = Field(default="High", pattern="^(Low|Medium|High|Critical)$")
    assigned_to: Optional[int] = None
    alert_ids: List[int] = Field(default_factory=list)


class CaseUpdate(BaseModel):
    assigned_to: Optional[int] = None
    status: Optional[str] = Field(
        None,
        pattern="^(Open|Under Review|Escalated|Closed)$",
    )
    disposition: Optional[str] = Field(
        None,
        pattern="^(False Positive|Suspicious Activity|Escalated|Under Review|Closed)$",
    )
    rationale: Optional[str] = Field(None, max_length=2000)


class CaseNoteCreate(BaseModel):
    note: str = Field(..., min_length=2, max_length=3000)


class EvidenceCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    evidence_type: str = Field(default="Document", max_length=50)
    description: str = Field(default="", max_length=2000)
    file_name: Optional[str] = Field(default=None, max_length=255)


class SimulatorRunRequest(BaseModel):
    count: int = Field(default=100, ge=10, le=2500)
    seed: Optional[int] = None


class SLAPolicyUpdate(BaseModel):
    target_hours: int = Field(..., ge=1, le=720)
    escalation_hours: int = Field(..., ge=1, le=720)
    is_active: bool = True


class SupportInquiryCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    organization: Optional[str] = Field(None, max_length=150)
    subject: str = Field(..., min_length=3, max_length=200)
    message: str = Field(..., min_length=10, max_length=3000)
