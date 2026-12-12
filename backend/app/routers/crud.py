"""Generic CRUD routers for the master data. NOTE: no `from __future__ import annotations` here,
FastAPI needs the real schema classes as annotations."""
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import distinct
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models as m
from .. import schemas as s
from ..auth import current_admin
from ..db import get_db


def to_dict(o) -> dict:
    return {c.name: getattr(o, c.name) for c in o.__table__.columns}


def roster_months(db: Session, employee_id: str) -> list[str]:
    rows = db.query(distinct(m.RosterEntry.month)).filter(m.RosterEntry.employee_id == employee_id).all()
    return sorted(r[0] for r in rows)


def make_crud(prefix, Model, Schema, pk="id", gen="x", soft=False, decorate=None, check=None, on_delete=None):
    router = APIRouter(prefix=f"/api/{prefix}", tags=[prefix], dependencies=[Depends(current_admin)])

    @router.get("")
    def list_all(db: Session = Depends(get_db)):
        rows = [to_dict(o) for o in db.query(Model).all()]
        return decorate(rows, db) if decorate else rows

    @router.post("", status_code=201)
    def create(body: Schema, db: Session = Depends(get_db)):
        data = body.model_dump()
        if check:
            check(db, data)
        data[pk] = data.get(pk) or f"{gen}{uuid.uuid4().hex[:6]}"
        if db.get(Model, data[pk]):
            raise HTTPException(409, f"{data[pk]} already exists")
        obj = Model(**data)
        db.add(obj)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "Duplicate entry (this combination already exists)")
        return to_dict(obj)

    @router.put("/{key}")
    def update(key: str, body: Schema, db: Session = Depends(get_db)):
        obj = db.get(Model, key)
        if not obj:
            raise HTTPException(404, "Not found")
        data = body.model_dump()
        if check:
            check(db, data)
        for k, v in data.items():
            if k != pk:
                setattr(obj, k, v)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "Duplicate entry (this combination already exists)")
        out = to_dict(obj)
        if Model is m.Employee:  # editing a person can invalidate rosters that were already generated
            out["roster_months_affected"] = roster_months(db, key)
        return out

    @router.delete("/{key}")
    def delete(key: str, db: Session = Depends(get_db)):
        obj = db.get(Model, key)
        if not obj:
            raise HTTPException(404, "Not found")
        out = {"ok": True, "deactivated": False}
        if Model is m.Employee:
            out["roster_months_affected"] = roster_months(db, key)
        if soft and hasattr(obj, "active"):
            obj.active = False          # keep history; never hard-delete master data used by rosters
            out["deactivated"] = True
        else:
            if on_delete:
                on_delete(db, obj)
            db.delete(obj)
        db.commit()
        return out

    return router


# ---------- validation hooks ----------
def _exists(db, Model, key, label):
    if not key or not db.get(Model, key):
        raise HTTPException(422, f"{label} '{key}' does not exist")


def check_process(db, d):
    _exists(db, m.Brand, d["brand_id"], "Brand")
    if not db.get(m.ProcessType, d["type"]):
        raise HTTPException(422, f"Process type '{d['type']}' does not exist (add it under Process types first)")


def check_assignment(db, d):
    _exists(db, m.Employee, d["employee_id"], "Employee")
    _exists(db, m.Process, d["process_id"], "Process")


def check_leave(db, d):
    _exists(db, m.Employee, d["employee_id"], "Employee")


def del_process(db, obj):
    db.query(m.Assignment).filter(m.Assignment.process_id == obj.id).delete()


# ---------- decorators that add readable names for the UI ----------
def _maps(db):
    brands = {b.id: b.name for b in db.query(m.Brand).all()}
    emps = {e.id: e.name for e in db.query(m.Employee).all()}
    procs = {p.id: p for p in db.query(m.Process).all()}
    return brands, emps, procs


def dec_employees(rows, db):
    brands, _, procs = _maps(db)
    by_emp = {}
    for a in db.query(m.Assignment).all():
        p = procs.get(a.process_id)
        if p:
            by_emp.setdefault(a.employee_id, []).append(
                {"id": a.id, "process_id": p.id, "brand_id": p.brand_id, "brand_name": brands.get(p.brand_id, ""),
                 "type": p.type, "role": a.role})
    for r in rows:
        r["assignments"] = by_emp.get(r["id"], [])
    return rows


def dec_brands(rows, db):
    _, _, procs = _maps(db)
    asg = db.query(m.Assignment).all()
    for r in rows:
        pr = [p for p in procs.values() if p.brand_id == r["id"]]
        ids = {p.id for p in pr}
        r["processes"] = [{"id": p.id, "type": p.type, "calendar": p.calendar, "min_coverage": p.min_coverage} for p in pr]
        r["employee_count"] = len({a.employee_id for a in asg if a.process_id in ids and a.role == "PRIMARY"})
    return rows


def dec_processes(rows, db):
    brands, _, _ = _maps(db)
    counts = {}
    for a in db.query(m.Assignment).all():
        counts.setdefault(a.process_id, {"PRIMARY": 0, "BACKUP": 0})[a.role] += 1
    for r in rows:
        r["brand_name"] = brands.get(r["brand_id"], "")
        r["primary_count"] = counts.get(r["id"], {}).get("PRIMARY", 0)
        r["backup_count"] = counts.get(r["id"], {}).get("BACKUP", 0)
    return rows


def dec_assignments(rows, db):
    brands, emps, procs = _maps(db)
    for r in rows:
        p = procs.get(r["process_id"])
        r["employee_name"] = emps.get(r["employee_id"], "")
        r["brand_id"] = p.brand_id if p else None
        r["process_label"] = f"{brands.get(p.brand_id, '')} – {p.type}" if p else ""
    return rows


def dec_pods(rows, db):
    emps = db.query(m.Employee).all()
    names = {e.id: e.name for e in emps}
    for r in rows:
        r["lead_name"] = names.get(r["lead_id"], "")
        r["member_count"] = sum(1 for e in emps if e.pod_id == r["id"] and e.active)
    return rows


def dec_leaves(rows, db):
    names = {e.id: e.name for e in db.query(m.Employee).all()}
    for r in rows:
        r["employee_name"] = names.get(r["employee_id"], "")
    return sorted(rows, key=lambda r: r["date"])


routers = [
    make_crud("employees", m.Employee, s.EmployeeIn, gen="e", soft=True, decorate=dec_employees),
    make_crud("brands", m.Brand, s.BrandIn, gen="b", soft=True, decorate=dec_brands),
    make_crud("process-types", m.ProcessType, s.ProcessTypeIn, pk="code"),
    make_crud("processes", m.Process, s.ProcessIn, gen="pr", decorate=dec_processes, check=check_process, on_delete=del_process),
    make_crud("pods", m.Pod, s.PodIn, gen="p", soft=True, decorate=dec_pods),
    make_crud("assignments", m.Assignment, s.AssignmentIn, gen="a", decorate=dec_assignments, check=check_assignment),
    make_crud("holidays", m.Holiday, s.HolidayIn, pk="date"),
    make_crud("leaves", m.Leave, s.LeaveIn, gen="l", decorate=dec_leaves, check=check_leave),
]