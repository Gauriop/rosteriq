from app.engine.core import *
from app.engine.generate import generate
from app.engine.validate import validate, stats
from app.engine.changes import evaluate

emps = [Emp("e1", "Solo", preferred_off=[6]), Emp("e2", "Relief", is_floater=True), Emp("e3", "Solo2")]
procs = [Proc("p1", "b1", "CS", "ALL_365"), Proc("p2", "b2", "CS", "EXCEPT_SUN_HOLIDAYS")]
asg = [Assign("e1", "p1"), Assign("e2", "p1", "BACKUP"), Assign("e3", "p2")]
ctx = Ctx("2027-01", emps, procs, asg, {"2027-01-26": "Republic Day"},
          {("e3", "2027-01-11"): "LEAVE"}, {"b1": "Glow", "b2": "Nest"})
r = generate(ctx)
iss = validate(ctx, r)
print(stats(ctx, r, iss)["coverage_pct"], [(i.code, i.date) for i in iss if i.severity == "ERROR"])
res = evaluate(ctx, r, [{"employee_id": "e1", "date": "2027-01-13", "status": "LEAVE"}])
print(res["new_errors"], [p["label"] for p in res["proposals"]])