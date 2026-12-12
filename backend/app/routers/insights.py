"""Dashboard, reports and settings. All numbers are computed from the database."""
from collections import Counter
from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import models as m
from ..auth import current_admin
from ..db import get_db
from ..engine.core import WO
from ..engine.validate import coverage_grid, validate
from ..services import load_ctx, load_roster

router = APIRouter(prefix="/api", tags=["insights"], dependencies=[Depends(current_admin)])

DEFAULT_SETTINGS = {"company_name": "Datastraw Technologies", "default_max_consecutive": "6",
                    "default_calendar": "EXCEPT_HOLIDAYS", "default_min_coverage": "1"}


def _brand_pct(ctx, grid):
    out = {}
    for pid, row in grid.items():
        b = ctx.brand_of(pid)
        req, cov = out.get(b, (0, 0))
        for have, need in row.values():
            req, cov = req + need, cov + min(have, need)
        out[b] = (req, cov)
    return out


@router.get("/dashboard")
def dashboard(month: str, db: Session = Depends(get_db)):
    today = date.today().isoformat()
    ctx = load_ctx(db, month)
    roster = load_roster(db, month, set(ctx.emps))
    issues = validate(ctx, roster) if roster else []
    grid = coverage_grid(ctx, roster) if roster else {}
    req = sum(n for r in grid.values() for _, n in r.values())
    cov = sum(min(h, n) for r in grid.values() for h, n in r.values())
    counts = Counter(en.status for en in roster.values())
    working_today = db.query(m.RosterEntry).filter(m.RosterEntry.date == today, m.RosterEntry.status == "WORK").count()
    on_leave = db.query(m.Leave).filter(m.Leave.date == today, m.Leave.status == "approved").count()
    open_crit = db.query(m.ConflictLog).filter(m.ConflictLog.month == month, m.ConflictLog.status == "OPEN",
                                               m.ConflictLog.severity == "ERROR").count()
    names = {e.id: e.name for e in db.query(m.Employee).all()}
    pods = db.query(m.Pod).filter(m.Pod.active == True).all()  # noqa: E712
    emps = db.query(m.Employee).filter(m.Employee.active == True).all()  # noqa: E712
    meta = db.get(m.RosterMeta, month)
    bp = _brand_pct(ctx, grid)
    leaves = (db.query(m.Leave).filter(m.Leave.date >= today, m.Leave.status == "approved")
              .order_by(m.Leave.date).limit(10).all())
    recent = (db.query(m.ConflictLog).filter(m.ConflictLog.month == month, m.ConflictLog.status == "OPEN",
                                             m.ConflictLog.severity == "ERROR")
              .order_by(m.ConflictLog.first_seen.desc()).limit(6).all())
    return {
        "cards": {
            "total_employees": len(emps),
            "active_brands": db.query(m.Brand).filter(m.Brand.active == True).count(),  # noqa: E712
            "pods": len(pods),
            "active_processes": len(ctx.procs),
            "working_today": working_today, "on_leave_today": on_leave,
            "unresolved_conflicts": open_crit,
            "coverage_pct": round(100 * cov / req, 1) if req else None,
        },
        "roster": {"generated": bool(roster), "status": meta.status if meta else "none",
                   "working": counts.get("WORK", 0), "weekly_offs": counts.get("WO", 0),
                   "leaves": counts.get("LEAVE", 0) + counts.get("COMP_OFF", 0), "holidays": counts.get("PH", 0),
                   "gaps": sum(1 for i in issues if i.code in ("NO_COVERAGE", "UNDER_STAFFED"))},
        "pod_distribution": [{"name": p.name, "value": sum(1 for e in emps if e.pod_id == p.id)} for p in pods],
        "brand_coverage": sorted(
            [{"name": ctx.brands.get(b, b), "coverage": round(100 * c / r, 1)} for b, (r, c) in bp.items() if r],
            key=lambda x: (x["coverage"], x["name"]))[:12],
        "upcoming_leaves": [{"employee": names.get(l.employee_id, l.employee_id), "date": l.date, "type": l.type} for l in leaves],
        "recent_conflicts": [{"id": c.id, "message": c.message, "date": c.date} for c in recent],
    }


@router.get("/reports")
def reports(month: str, brand_id: str | None = None, pod_id: str | None = None, process_id: str | None = None,
            db: Session = Depends(get_db)):
    ctx = load_ctx(db, month)
    roster = load_roster(db, month, set(ctx.emps))
    pods = {p.id: p.name for p in db.query(m.Pod).all()}
    procs = {pid: p for pid, p in ctx.procs.items()
             if (not brand_id or p.brand_id == brand_id) and (not process_id or pid == process_id)}
    assigned = {}
    for pid in procs:
        for e in ctx.primaries[pid] + ctx.backups[pid]:
            assigned.setdefault(e, set()).add(pid)
    emps = [e for e in ctx.emps.values() if (not pod_id or e.pod_id == pod_id)
            and (not (brand_id or process_id) or e.id in assigned)]
    ids = {e.id for e in emps}
    grid = coverage_grid(ctx, roster) if roster else {}
    workload, wo_dist, leave_rows = [], Counter(), []
    for e in emps:
        c = Counter(); covers = 0
        for d in ctx.dates:
            en = roster.get((e.id, d.isoformat()))
            if en:
                c[en.status] += 1
                covers += 1 if en.covering else 0
                if en.status == WO and (not ctx.own[e.id] or ctx.own_required(e.id, d)):
                    wo_dist[d.weekday()] += 1
        workload.append({"id": e.id, "name": e.name, "pod": pods.get(e.pod_id, ""), "work": c["WORK"], "weekly_off": c["WO"],
                         "holiday": c["PH"], "leave": c["LEAVE"], "comp_off": c["COMP_OFF"], "cover_days": covers})
        if c["LEAVE"] or c["COMP_OFF"]:
            leave_rows.append({"name": e.name, "leave": c["LEAVE"], "comp_off": c["COMP_OFF"]})
    proc_cov, brand_acc = [], {}
    for pid, p in procs.items():
        row = grid.get(pid, {})
        req = sum(n for _, n in row.values()); cov = sum(min(h, n) for h, n in row.values())
        proc_cov.append({"process": ctx.label(pid), "required": req, "covered": cov, "pct": round(100 * cov / req, 1) if req else 100.0})
        b = brand_acc.setdefault(p.brand_id, {"brand": ctx.brands.get(p.brand_id, p.brand_id), "processes": 0, "employees": set(), "req": 0, "cov": 0})
        b["processes"] += 1; b["employees"].update(ctx.primaries[pid]); b["req"] += req; b["cov"] += cov
    brand_staffing = [{"brand": b["brand"], "processes": b["processes"], "employees": len(b["employees"]),
                       "pct": round(100 * b["cov"] / b["req"], 1) if b["req"] else 100.0} for b in brand_acc.values()]
    pod_dist = Counter(pods.get(e.pod_id, "No pod") for e in emps)
    log = db.query(m.ConflictLog).filter(m.ConflictLog.month == month).all()
    names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    tot_req = sum(r["required"] for r in proc_cov); tot_cov = sum(r["covered"] for r in proc_cov)
    return {
        "coverage_pct": round(100 * tot_cov / tot_req, 1) if tot_req else None,
        "workload": sorted(workload, key=lambda r: r["name"]),
        "brand_staffing": sorted(brand_staffing, key=lambda r: r["brand"]),
        "process_coverage": sorted(proc_cov, key=lambda r: r["process"]),
        "pod_distribution": [{"name": k, "value": v} for k, v in pod_dist.items()],
        "leave_summary": leave_rows,
        "wo_distribution": [{"day": names[i], "count": wo_dist.get(i, 0)} for i in range(7)],
        "conflict_summary": {
            "by_code": [{"code": k, "count": v} for k, v in Counter(c.code for c in log if c.employee_id in ids or not c.employee_id).items()],
            "open": sum(1 for c in log if c.status == "OPEN"), "resolved": sum(1 for c in log if c.status == "RESOLVED"),
            "critical_open": sum(1 for c in log if c.status == "OPEN" and c.severity == "ERROR")},
    }


@router.get("/settings")
def get_settings(db: Session = Depends(get_db)):
    out = dict(DEFAULT_SETTINGS)
    out.update({s.key: s.value for s in db.query(m.Setting).all()})
    return out


@router.put("/settings")
def put_settings(body: dict[str, str], db: Session = Depends(get_db)):
    for k, v in body.items():
        if k in DEFAULT_SETTINGS:
            row = db.get(m.Setting, k) or m.Setting(key=k)
            row.value = v
            db.add(row)
    db.commit()
    return get_settings(db)