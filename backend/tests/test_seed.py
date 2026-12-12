from app.db import Base, engine, SessionLocal
from app.seed import seed_database, next_month_start
from app.services import load_ctx
from app.engine.generate import generate
from app.engine.validate import validate
from app import models as m


def test_seed_matches_brief_and_generates_a_valid_roster():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    db = SessionLocal()
    seed_database(db)
    month = next_month_start().strftime("%Y-%m")
    ctx = load_ctx(db, month)
    assert len(ctx.emps) >= 30
    # ~80% of brands are served by exactly one employee (relief staff excluded)
    brand_staff = {}
    for pid, p in ctx.procs.items():
        for e in ctx.primaries[pid]:
            brand_staff.setdefault(p.brand_id, set()).add(e)
    solo = sum(1 for s in brand_staff.values() if len(s) == 1)
    assert solo / len(brand_staff) == 0.8
    assert db.query(m.Pod).count() == 5
    roster = generate(ctx)
    assert not [i for i in validate(ctx, roster) if i.severity == "ERROR"]
    db.close()