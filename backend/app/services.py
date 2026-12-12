"""Bridge between the database and the pure scheduling engine."""
from .engine.core import Ctx, Emp, Proc, Assign, Entry
from . import models as m


def load_ctx(db, month: str) -> Ctx:
    emps = [Emp(e.id, e.name, e.pod_id, list(e.preferred_off or []), e.max_consecutive or 6, bool(e.is_floater))
            for e in db.query(m.Employee).filter(m.Employee.active == True).all()]  # noqa: E712
    brands = {b.id: b.name for b in db.query(m.Brand).all()}
    active_brands = {b.id for b in db.query(m.Brand).filter(m.Brand.active == True).all()}  # noqa: E712
    procs = []
    for p in db.query(m.Process).filter(m.Process.active == True).all():  # noqa: E712
        if p.brand_id not in active_brands:
            continue
        procs.append(Proc(p.id, p.brand_id, p.type, p.calendar, p.min_coverage or 1,
                          {int(k): int(v) for k, v in (p.weekday_min or {}).items()},
                          dict(p.day_overrides or {})))
    asg = [Assign(a.employee_id, a.process_id, a.role) for a in db.query(m.Assignment).all()]
    holidays = {h.date: h.name for h in db.query(m.Holiday).all()}
    leaves = {(l.employee_id, l.date): l.type
              for l in db.query(m.Leave).filter(m.Leave.status == "approved", m.Leave.date.like(f"{month}-%")).all()}
    return Ctx(month, emps, procs, asg, holidays, leaves, brands)


def load_roster(db, month: str, only_emps=None) -> dict:
    roster = {}
    for r in db.query(m.RosterEntry).filter(m.RosterEntry.month == month).all():
        if only_emps is not None and r.employee_id not in only_emps:
            continue
        roster[(r.employee_id, r.date)] = Entry(r.status, bool(r.locked), list(r.covering or []))
    return roster


def save_roster(db, month: str, roster: dict) -> None:
    db.query(m.RosterEntry).filter(m.RosterEntry.month == month).delete()
    db.bulk_save_objects([
        m.RosterEntry(month=month, employee_id=eid, date=ds, status=en.status,
                      locked=en.locked, covering=list(en.covering))
        for (eid, ds), en in roster.items()
    ])
    db.commit()