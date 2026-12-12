"""Database tables. Dates are stored as ISO strings (YYYY-MM-DD) and weekdays as Mon=0..Sun=6."""
from datetime import datetime
from sqlalchemy import (Column, String, Integer, Boolean, DateTime, JSON, ForeignKey,
                        UniqueConstraint, Text)
from .db import Base


class Pod(Base):
    __tablename__ = "pods"
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    lead_id = Column(String, nullable=True)       # employee id of the pod lead
    active = Column(Boolean, default=True)


class Employee(Base):
    __tablename__ = "employees"
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    email = Column(String, default="")
    designation = Column(String, default="")
    pod_id = Column(String, ForeignKey("pods.id"), nullable=True)
    preferred_off = Column(JSON, default=list)    # soft preference, e.g. [6] = Sunday
    max_consecutive = Column(Integer, default=6)
    is_floater = Column(Boolean, default=False)   # relief-pool resource
    active = Column(Boolean, default=True)


class Brand(Base):
    __tablename__ = "brands"
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    description = Column(String, default="")
    active = Column(Boolean, default=True)


class ProcessType(Base):
    __tablename__ = "process_types"
    code = Column(String, primary_key=True)       # CS, ACC, NDR, RET, ...
    name = Column(String, nullable=False)
    description = Column(String, default="")


class Process(Base):
    """A process as run for one brand (e.g. 'Glowberry - CS'), with its own operating calendar."""
    __tablename__ = "processes"
    id = Column(String, primary_key=True)
    brand_id = Column(String, ForeignKey("brands.id"), nullable=False)
    type = Column(String, nullable=False)
    description = Column(String, default="")
    calendar = Column(String, default="EXCEPT_HOLIDAYS")   # ALL_365 | EXCEPT_HOLIDAYS | EXCEPT_SUN_HOLIDAYS
    min_coverage = Column(Integer, default=1)
    weekday_min = Column(JSON, default=dict)               # {"5": 2, "6": 2} -> Sat/Sun need 2
    day_overrides = Column(JSON, default=dict)             # {"2027-01-20": {"min_coverage": 2}}
    active = Column(Boolean, default=True)


class Assignment(Base):
    __tablename__ = "assignments"
    id = Column(String, primary_key=True)
    employee_id = Column(String, ForeignKey("employees.id"), nullable=False)
    process_id = Column(String, ForeignKey("processes.id"), nullable=False)
    role = Column(String, default="PRIMARY")               # PRIMARY | BACKUP
    __table_args__ = (UniqueConstraint("employee_id", "process_id", name="uq_emp_proc"),)


class Holiday(Base):
    __tablename__ = "holidays"
    date = Column(String, primary_key=True)
    name = Column(String, nullable=False)


class Leave(Base):
    __tablename__ = "leaves"
    id = Column(String, primary_key=True)
    employee_id = Column(String, ForeignKey("employees.id"), nullable=False)
    date = Column(String, nullable=False)
    type = Column(String, default="LEAVE")                 # LEAVE | COMP_OFF
    status = Column(String, default="approved")            # pending | approved | rejected
    reason = Column(String, default="")
    __table_args__ = (UniqueConstraint("employee_id", "date", name="uq_leave_emp_date"),)


class RosterMeta(Base):
    __tablename__ = "roster_meta"
    month = Column(String, primary_key=True)
    status = Column(String, default="draft")               # draft | published
    generated_at = Column(DateTime, default=datetime.utcnow)
    published_at = Column(DateTime, nullable=True)


class RosterEntry(Base):
    __tablename__ = "roster_entries"
    id = Column(Integer, primary_key=True, autoincrement=True)
    month = Column(String, index=True, nullable=False)
    employee_id = Column(String, nullable=False)
    date = Column(String, nullable=False)
    status = Column(String, nullable=False)                # WORK | WO | PH | LEAVE | COMP_OFF
    locked = Column(Boolean, default=False)                # manual edit: regeneration keeps it
    covering = Column(JSON, default=list)                  # process ids covered (same brand)
    __table_args__ = (UniqueConstraint("month", "employee_id", "date", name="uq_roster_cell"),)


class RosterChange(Base):
    __tablename__ = "roster_changes"
    id = Column(Integer, primary_key=True, autoincrement=True)
    month = Column(String, index=True)
    at = Column(DateTime, default=datetime.utcnow)
    actor = Column(String, default="admin")
    kind = Column(String)                                  # GENERATE | EDIT | LEAVE | PUBLISH
    description = Column(Text)


class ConflictLog(Base):
    """Persisted conflicts so we can show OPEN vs RESOLVED over time."""
    __tablename__ = "conflict_log"
    id = Column(String, primary_key=True)                  # deterministic issue id
    month = Column(String, index=True)
    severity = Column(String)
    code = Column(String)
    date = Column(String, nullable=True)
    process_id = Column(String, nullable=True)
    employee_id = Column(String, nullable=True)
    brand_id = Column(String, nullable=True)
    message = Column(Text)
    suggestions = Column(JSON, default=list)
    status = Column(String, default="OPEN")                # OPEN | RESOLVED
    first_seen = Column(DateTime, default=datetime.utcnow)
    resolved_at = Column(DateTime, nullable=True)


class AdminUser(Base):
    __tablename__ = "admin_users"
    id = Column(Integer, primary_key=True, autoincrement=True)
    email = Column(String, unique=True, nullable=False)
    name = Column(String, default="Administrator")
    password_hash = Column(String, nullable=False)


class Setting(Base):
    __tablename__ = "settings"
    key = Column(String, primary_key=True)
    value = Column(Text, default="")