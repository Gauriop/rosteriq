"""Seeds a throw-away SQLite DB and runs the engine on it. Usage: python check_seed.py"""
import os
os.environ["DATABASE_URL"] = "sqlite:///./check.db"
if os.path.exists("check.db"):
    os.remove("check.db")
from collections import Counter
from app.db import Base, engine, SessionLocal
from app.seed import seed_database, next_month_start
from app.services import load_ctx
from app.engine.generate import generate
from app.engine.validate import validate, stats

Base.metadata.create_all(engine)
db = SessionLocal()
seed_database(db)
month = next_month_start().strftime("%Y-%m")
ctx = load_ctx(db, month)
print(f"month={month} employees={len(ctx.emps)} processes={len(ctx.procs)} brands={len({p.brand_id for p in ctx.procs.values()})}")
roster = generate(ctx)
issues = validate(ctx, roster)
s = stats(ctx, roster, issues)
print("coverage %:", s["coverage_pct"], "| errors:", s["errors"], "| warnings:", s["warnings"], "| cells:", s["counts"])
print("issue codes:", dict(Counter((i.severity, i.code) for i in issues)))
for i in [x for x in issues if x.severity == "ERROR"][:8]:
    print(" -", i.message)
db.close()