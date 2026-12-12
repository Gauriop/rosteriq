"""Roster endpoints. No `from __future__ import annotations` (FastAPI needs real annotations)."""
import csv
import io
import re
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse, Response
from sqlalchemy.orm import Session

from .. import models as m
from ..auth import current_admin
from ..db import get_db
from ..engine.changes import evaluate
from ..engine.core import Entry, WORK
from ..engine.generate import generate
from ..engine.validate import coverage_grid, stats, validate
from ..schemas import ChangesIn, GenerateIn
from ..services import load_ctx, load_roster, save_roster

router = APIRouter(prefix="/api/roster", tags=["roster"], dependencies=[Depends(current_admin)])


def _month(month: str) -> str:
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
        raise HTTPException(422, "Month must look like 2027-01")
    return month


def _log(db, month, kind, text):
    db.add(m.RosterChange(month=month, kind=kind, description=text))


def sync_conflicts(db: Session, month: str, issues) -> None:
    """Keep a persistent log so the Conflicts page can show OPEN vs RESOLVED."""
    existing = {c.id: c for c in db.query(m.ConflictLog).filter(m.ConflictLog.month == month).all()}
    current = {f"{month}|{i.id}": i for i in issues}
    for cid, i in current.items():
        c = existing.get(cid)
        if c is None:
            db.add(m.ConflictLog(id=cid, month=month, severity=i.severity, code=i.code, date=i.date,
                                 process_id=i.process_id, employee_id=i.employee_id, brand_id=i.brand_id,
                                 message=i.message, suggestions=i.suggestions, status="OPEN"))
        else:
            c.message, c.suggestions = i.message, i.suggestions
            if c.status == "RESOLVED":
                c.status, c.resolved_at = "OPEN", None
    for cid, c in existing.items():
        if cid not in current and c.status == "OPEN":
            c.status, c.resolved_at = "RESOLVED", datetime.utcnow()
    db.commit()


def _complete(ctx, roster):
    """Employees added after generation have no cells yet: treat them as unrostered (flagged to the UI)."""
    missing = False
    for e in ctx.emps.values():
        for d in ctx.dates:
            if (e.id, d.isoformat()) not in roster:
                roster[(e.id, d.isoformat())] = Entry(WORK)
                missing = True
    return missing


def payload(db, month, ctx, roster) -> dict:
    meta = db.get(m.RosterMeta, month)
    if not roster:
        return {"month": month, "generated": False, "status": "none", "entries": [], "issues": [],
                "coverage": {}, "stats": None, "needs_regeneration": False}
    needs_regen = _complete(ctx, roster)
    issues = validate(ctx, roster)
    sync_conflicts(db, month, issues)
    return {
        "month": month, "generated": True, "status": meta.status if meta else "draft",
        "needs_regeneration": needs_regen,
        "entries": [{"employee_id": e, "date": d, "status": en.status, "locked": en.locked, "covering": en.covering}
                    for (e, d), en in sorted(roster.items(), key=lambda kv: (kv[0][0], kv[0][1]))],
        "issues": [i.to_dict() for i in issues],
        "coverage": coverage_grid(ctx, roster),
        "stats": stats(ctx, roster, issues),
    }


def _public(res: dict) -> dict:
    return {k: v for k, v in res.items() if not k.startswith("_")}


def _check_changes(ctx, body: ChangesIn):
    for c in body.changes:
        if c.employee_id not in ctx.emps:
            raise HTTPException(422, f"Employee '{c.employee_id}' is not active")
        if not c.date.startswith(ctx.month + "-") or not any(d.isoformat() == c.date for d in ctx.dates):
            raise HTTPException(422, f"{c.date} is not a valid date in {ctx.month}")
        for pid in c.covering:
            if pid not in ctx.procs:
                raise HTTPException(422, f"Process '{pid}' does not exist")


@router.get("/{month}")
def get_roster(month: str, db: Session = Depends(get_db)):
    _month(month)
    ctx = load_ctx(db, month)
    return payload(db, month, ctx, load_roster(db, month, set(ctx.emps)))


@router.post("/{month}/validate")
def validate_roster(month: str, db: Session = Depends(get_db)):
    return get_roster(month, db)


@router.post("/{month}/generate")
def generate_roster(month: str, body: GenerateIn | None = None, db: Session = Depends(get_db)):
    _month(month)
    keep = body.keep_locked if body else True
    ctx = load_ctx(db, month)
    old = load_roster(db, month, set(ctx.emps))
    preset = {k: v for k, v in old.items() if v.locked} if keep else {}
    roster = generate(ctx, preset)
    save_roster(db, month, roster)
    meta = db.get(m.RosterMeta, month) or m.RosterMeta(month=month)
    meta.status, meta.generated_at, meta.published_at = "draft", datetime.utcnow(), None
    db.add(meta)
    _log(db, month, "GENERATE", f"Roster generated ({len(preset)} manual edits preserved)" if preset else "Roster generated")
    db.commit()
    return payload(db, month, ctx, roster)


@router.post("/{month}/evaluate")
def evaluate_change(month: str, body: ChangesIn, db: Session = Depends(get_db)):
    """What-if: shows what a change would break or fix. Saves nothing."""
    _month(month)
    ctx = load_ctx(db, month)
    roster = load_roster(db, month, set(ctx.emps))
    if not roster:
        raise HTTPException(409, "Generate the roster for this month first")
    _complete(ctx, roster)
    _check_changes(ctx, body)
    return _public(evaluate(ctx, roster, [c.model_dump() for c in body.changes]))


@router.post("/{month}/apply")
def apply_change(month: str, body: ChangesIn, db: Session = Depends(get_db)):
    _month(month)
    ctx = load_ctx(db, month)
    roster = load_roster(db, month, set(ctx.emps))
    if not roster:
        raise HTTPException(409, "Generate the roster for this month first")
    _complete(ctx, roster)
    _check_changes(ctx, body)
    res = evaluate(ctx, roster, [c.model_dump() for c in body.changes])
    if res["new_errors"] and not body.force:
        return JSONResponse(status_code=409, content={
            "detail": f"This change creates {res['new_errors']} new critical conflict(s). Nothing was saved. "
                      "Review the proposals, or apply with override.",
            "evaluation": _public(res)})
    new_roster = res["_after_roster"]
    save_roster(db, month, new_roster)
    for c in body.changes:
        if c.status in ("LEAVE", "COMP_OFF"):
            leave = db.query(m.Leave).filter(m.Leave.employee_id == c.employee_id, m.Leave.date == c.date).first()
            if leave:
                leave.type, leave.status = c.status, "approved"
            else:
                db.add(m.Leave(id=f"l{uuid.uuid4().hex[:6]}", employee_id=c.employee_id, date=c.date, type=c.status,
                               status="approved", reason=body.note or "Added from roster planner"))
        name = ctx.emps[c.employee_id].name
        cover = f" (covering {', '.join(ctx.label(p) for p in c.covering)})" if c.covering else ""
        _log(db, month, "LEAVE" if c.status in ("LEAVE", "COMP_OFF") else "EDIT",
             f"{name} on {c.date} set to {c.status}{cover}" + (" [manager override]" if body.force and res["new_errors"] else ""))
    meta = db.get(m.RosterMeta, month)
    if meta and meta.status == "published":
        meta.status = "draft"          # a published roster that changes goes back to draft for re-approval
        _log(db, month, "EDIT", "Published roster modified: status returned to draft")
    db.commit()
    ctx2 = load_ctx(db, month)
    return {"evaluation": _public(res), "roster": payload(db, month, ctx2, load_roster(db, month, set(ctx2.emps)))}


@router.post("/{month}/publish")
def publish(month: str, db: Session = Depends(get_db)):
    _month(month)
    ctx = load_ctx(db, month)
    roster = load_roster(db, month, set(ctx.emps))
    if not roster:
        raise HTTPException(409, "Generate the roster for this month first")
    _complete(ctx, roster)
    errs = [i for i in validate(ctx, roster) if i.severity == "ERROR"]
    if errs:
        return JSONResponse(status_code=409, content={
            "detail": f"Cannot publish: {len(errs)} critical conflict(s) are unresolved.",
            "issues": [i.to_dict() for i in errs[:25]]})
    meta = db.get(m.RosterMeta, month) or m.RosterMeta(month=month)
    meta.status, meta.published_at = "published", datetime.utcnow()
    db.add(meta)
    _log(db, month, "PUBLISH", "Roster published")
    db.commit()
    return payload(db, month, ctx, roster)


@router.get("/{month}/history")
def history(month: str, db: Session = Depends(get_db)):
    _month(month)
    rows = db.query(m.RosterChange).filter(m.RosterChange.month == month).order_by(m.RosterChange.id.desc()).limit(100).all()
    return [{"id": r.id, "at": r.at.isoformat(), "actor": r.actor, "kind": r.kind, "description": r.description} for r in rows]


@router.get("/{month}/conflicts")
def conflicts(month: str, db: Session = Depends(get_db)):
    _month(month)
    ctx = load_ctx(db, month)
    brands = {b.id: b.name for b in db.query(m.Brand).all()}
    procs = {p.id: p for p in db.query(m.Process).all()}
    emps = {e.id: e for e in db.query(m.Employee).all()}
    out = []
    for c in db.query(m.ConflictLog).filter(m.ConflictLog.month == month).order_by(m.ConflictLog.first_seen.desc()).all():
        p = procs.get(c.process_id)
        brand_id = c.brand_id or (p.brand_id if p else None)
        e = emps.get(c.employee_id)
        label = "RESOLVED" if c.status == "RESOLVED" else ("CRITICAL" if c.severity == "ERROR" else "WARNING")
        out.append({"id": c.id, "code": c.code, "severity": c.severity, "label": label, "status": c.status,
                    "date": c.date, "message": c.message, "suggestions": c.suggestions or [],
                    "brand_id": brand_id, "brand_name": brands.get(brand_id, ""),
                    "process_id": c.process_id, "process_label": ctx.label(c.process_id) if c.process_id in ctx.procs else "",
                    "employee_id": c.employee_id, "employee_name": e.name if e else "", "pod_id": e.pod_id if e else None,
                    "first_seen": c.first_seen.isoformat(), "resolved_at": c.resolved_at.isoformat() if c.resolved_at else None})
    return out


@router.get("/{month}/export")
def export_csv(month: str, db: Session = Depends(get_db)):
    _month(month)
    ctx = load_ctx(db, month)
    roster = load_roster(db, month, set(ctx.emps))
    if not roster:
        raise HTTPException(409, "Generate the roster for this month first")
    _complete(ctx, roster)
    pods = {p.id: p.name for p in db.query(m.Pod).all()}
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Employee ID", "Employee", "Pod"] + [d.isoformat() for d in ctx.dates])
    for e in sorted(ctx.emps.values(), key=lambda x: x.id):
        row = [e.id, e.name, pods.get(e.pod_id, "")]
        for d in ctx.dates:
            en = roster[(e.id, d.isoformat())]
            cell = en.status
            if en.covering:
                cell += " (covers " + ", ".join(ctx.label(p) for p in en.covering) + ")"
            row.append(cell)
        w.writerow(row)
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="roster-{month}.csv"'})