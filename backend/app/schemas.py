from typing import Literal
from pydantic import BaseModel, Field

DATE = r"^\d{4}-\d{2}-\d{2}$"
Status = Literal["WORK", "WO", "PH", "LEAVE", "COMP_OFF"]


class PodIn(BaseModel):
    id: str | None = None
    name: str = Field(min_length=1)
    lead_id: str | None = None
    active: bool = True


class EmployeeIn(BaseModel):
    id: str | None = None
    name: str = Field(min_length=1)
    email: str = ""
    designation: str = ""
    pod_id: str | None = None
    preferred_off: list[int] = []
    max_consecutive: int = Field(6, ge=1, le=13)
    is_floater: bool = False
    active: bool = True


class BrandIn(BaseModel):
    id: str | None = None
    name: str = Field(min_length=1)
    description: str = ""
    active: bool = True


class ProcessTypeIn(BaseModel):
    code: str = Field(min_length=1, max_length=12)
    name: str = Field(min_length=1)
    description: str = ""


class ProcessIn(BaseModel):
    id: str | None = None
    brand_id: str
    type: str
    description: str = ""
    calendar: Literal["ALL_365", "EXCEPT_HOLIDAYS", "EXCEPT_SUN_HOLIDAYS"] = "EXCEPT_HOLIDAYS"
    min_coverage: int = Field(1, ge=0, le=50)
    weekday_min: dict[str, int] = {}
    day_overrides: dict[str, dict] = {}
    active: bool = True


class AssignmentIn(BaseModel):
    id: str | None = None
    employee_id: str
    process_id: str
    role: Literal["PRIMARY", "BACKUP"] = "PRIMARY"


class HolidayIn(BaseModel):
    date: str = Field(pattern=DATE)
    name: str = Field(min_length=1)


class LeaveIn(BaseModel):
    id: str | None = None
    employee_id: str
    date: str = Field(pattern=DATE)
    type: Literal["LEAVE", "COMP_OFF"] = "LEAVE"
    status: Literal["pending", "approved", "rejected"] = "approved"
    reason: str = ""


class LoginIn(BaseModel):
    email: str
    password: str


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)


class Change(BaseModel):
    employee_id: str
    date: str = Field(pattern=DATE)
    status: Status
    covering: list[str] = []


class ChangesIn(BaseModel):
    changes: list[Change] = Field(min_length=1)
    force: bool = False
    note: str = ""


class GenerateIn(BaseModel):
    keep_locked: bool = True