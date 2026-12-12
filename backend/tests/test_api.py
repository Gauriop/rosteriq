import pytest
from fastapi.testclient import TestClient

from app.auth import hash_password, verify_password
from app.bootstrap import ensure_admin
from app.config import ADMIN_EMAIL, ADMIN_PASSWORD
from app.db import Base, SessionLocal, engine
from app.main import app
from app.seed import next_month_start, seed_database

MONTH = next_month_start().strftime("%Y-%m")


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    db = SessionLocal()
    seed_database(db)
    ensure_admin(db)
    db.close()
    c = TestClient(app)
    token = c.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}).json()["access_token"]
    c.headers.update({"Authorization": f"Bearer {token}"})
    return c


def roster(c):
    return c.get(f"/api/roster/{MONTH}").json()


def work_day(c, emp):
    """A day where `emp` is working normally (no leave, no holiday, not covering)."""
    r = roster(c)
    for e in r["entries"]:
        if e["employee_id"] == emp and e["status"] == "WORK" and not e["covering"] and e["date"][8:] not in ("01", "15"):
            return e["date"]


def drop_leave(c, emp, day):
    for l in c.get("/api/leaves").json():
        if l["employee_id"] == emp and l["date"] == day:
            assert c.delete(f"/api/leaves/{l['id']}").status_code == 200


def test_password_hashing_is_salted_and_verifiable():
    h1, h2 = hash_password("secret123"), hash_password("secret123")
    assert h1 != h2 and verify_password("secret123", h1) and not verify_password("nope", h1)


def test_login_and_protected_routes(client):
    anon = TestClient(app)
    assert anon.get("/api/employees").status_code == 401
    assert anon.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": "wrong"}).status_code == 401
    assert client.get("/api/auth/me").json()["email"] == ADMIN_EMAIL


def test_crud_employee_lifecycle_uses_soft_delete(client):
    created = client.post("/api/employees", json={"name": "Test Person", "pod_id": "p1"}).json()
    eid = created["id"]
    assert client.put(f"/api/employees/{eid}", json={"name": "Test Renamed", "pod_id": "p2"}).json()["name"] == "Test Renamed"
    assert client.delete(f"/api/employees/{eid}").json()["deactivated"] is True
    row = [e for e in client.get("/api/employees").json() if e["id"] == eid][0]
    assert row["active"] is False                       # history is kept, not deleted


def test_assignment_validation_and_duplicates(client):
    assert client.post("/api/assignments", json={"employee_id": "nobody", "process_id": "pr01"}).status_code == 422
    ok = client.post("/api/assignments", json={"employee_id": "e10", "process_id": "pr01", "role": "BACKUP"})
    assert ok.status_code == 201
    assert client.post("/api/assignments", json={"employee_id": "e10", "process_id": "pr01"}).status_code == 409
    assert client.delete(f"/api/assignments/{ok.json()['id']}").status_code == 200


def test_generate_roster_has_full_coverage_and_no_critical_conflicts(client):
    r = client.post(f"/api/roster/{MONTH}/generate").json()
    assert r["generated"] and r["stats"]["errors"] == 0 and r["stats"]["coverage_pct"] == 100.0
    assert len({e["employee_id"] for e in r["entries"]}) == 40


def test_dashboard_numbers_come_from_the_database(client):
    d = client.get(f"/api/dashboard?month={MONTH}").json()
    assert d["cards"]["total_employees"] >= 40 and d["cards"]["active_brands"] == 25
    assert d["cards"]["coverage_pct"] == 100.0 and d["roster"]["generated"]


def test_solo_brand_with_no_backup_creates_critical_gap_and_blocks_publish(client):
    day = work_day(client, "e03")                       # NutriNest: one employee, no relief staff attached
    ev = client.post(f"/api/roster/{MONTH}/evaluate", json={"changes": [{"employee_id": "e03", "date": day, "status": "LEAVE"}]}).json()
    assert ev["new_errors"] >= 1 and ev["proposals"] == []
    # without override the change is refused and nothing is saved
    refused = client.post(f"/api/roster/{MONTH}/apply", json={"changes": [{"employee_id": "e03", "date": day, "status": "LEAVE"}]})
    assert refused.status_code == 409
    assert [e for e in roster(client)["entries"] if e["employee_id"] == "e03" and e["date"] == day][0]["status"] == "WORK"
    # manager override: leave is approved, the gap is recorded and flagged
    ok = client.post(f"/api/roster/{MONTH}/apply", json={"changes": [{"employee_id": "e03", "date": day, "status": "LEAVE"}], "force": True})
    assert ok.status_code == 200 and ok.json()["roster"]["stats"]["errors"] >= 1
    assert any(i["code"] == "NO_COVERAGE" and i["date"] == day for i in ok.json()["roster"]["issues"])
    pub = client.post(f"/api/roster/{MONTH}/publish")
    assert pub.status_code == 409 and "critical" in pub.json()["detail"]
    crit = [c for c in client.get(f"/api/roster/{MONTH}/conflicts").json() if c["code"] == "NO_COVERAGE" and c["date"] == day]
    assert crit and crit[0]["label"] == "CRITICAL" and crit[0]["brand_name"] == "NutriNest"
    drop_leave(client, "e03", day)                      # scenario clean-up: cancel the leave again


def test_single_resource_brand_with_relief_gets_proposal_and_conflict_resolves(client):
    client.post(f"/api/roster/{MONTH}/generate", json={"keep_locked": False})
    r = roster(client)
    days = [e["date"] for e in r["entries"] if e["employee_id"] == "e01" and e["status"] == "WORK" and not e["covering"]]
    # Glowberry has one owner and two relief staff; find a day where a relief person is free to step in
    chosen = None
    for day in days:
        ev = client.post(f"/api/roster/{MONTH}/evaluate", json={"changes": [{"employee_id": "e01", "date": day, "status": "LEAVE"}]}).json()
        if ev["proposals"]:
            chosen = (day, ev)
            break
    assert chosen, "expected at least one day where relief staff can cover the owner"
    day, ev = chosen
    assert ev["new_errors"] >= 1                         # the gap is detected...
    assert "relief staff" in ev["proposals"][0]["label"]  # ...and a concrete fix is proposed
    leave = {"employee_id": "e01", "date": day, "status": "LEAVE"}
    cover = ev["proposals"][0]["change"]
    # apply leave + proposed cover together: no new critical conflict, so no override needed
    done = client.post(f"/api/roster/{MONTH}/apply", json={"changes": [leave, cover]})
    assert done.status_code == 200
    assert not [i for i in done.json()["roster"]["issues"] if i["severity"] == "ERROR" and i["date"] == day and i["brand_id"] == "b01"]
    hist = client.get(f"/api/roster/{MONTH}/history").json()
    assert any(h["kind"] == "LEAVE" for h in hist)
    # second flow: leave first (with override), then resolve the open conflict using the proposal -> RESOLVED
    day2 = next(d for d in days if d != day and client.post(f"/api/roster/{MONTH}/evaluate", json={"changes": [{"employee_id": "e01", "date": d, "status": "LEAVE"}]}).json()["proposals"])
    forced = client.post(f"/api/roster/{MONTH}/apply", json={"changes": [{"employee_id": "e01", "date": day2, "status": "LEAVE"}], "force": True}).json()
    gap = [i for i in forced["roster"]["issues"] if i["severity"] == "ERROR" and i["date"] == day2 and i["brand_id"] == "b01"]
    assert gap and gap[0]["proposals"]
    fix = client.post(f"/api/roster/{MONTH}/apply", json={"changes": [gap[0]["proposals"][0]["change"]]})
    assert fix.status_code == 200
    log = client.get(f"/api/roster/{MONTH}/conflicts").json()
    assert any(c["status"] == "RESOLVED" and c["label"] == "RESOLVED" and c["date"] == day2 for c in log)
    drop_leave(client, "e01", day)
    drop_leave(client, "e01", day2)


def test_manual_edit_is_validated_and_locked_edits_survive_regeneration(client):
    r = client.post(f"/api/roster/{MONTH}/generate", json={"keep_locked": False}).json()
    victim = [e for e in r["entries"] if e["employee_id"] == "e22" and e["status"] == "WORK"][0]["date"]
    ev = client.post(f"/api/roster/{MONTH}/evaluate", json={"changes": [{"employee_id": "e22", "date": victim, "status": "WO"}]}).json()
    assert "new_errors" in ev and "resolved_issues" in ev
    ok = client.post(f"/api/roster/{MONTH}/apply", json={"changes": [{"employee_id": "e22", "date": victim, "status": "WO"}], "force": True})
    assert ok.status_code == 200
    again = client.post(f"/api/roster/{MONTH}/generate", json={"keep_locked": True}).json()
    cell = [e for e in again["entries"] if e["employee_id"] == "e22" and e["date"] == victim][0]
    assert cell["status"] == "WO" and cell["locked"] is True


def test_clean_roster_can_be_published_and_editing_returns_it_to_draft(client):
    r = client.post(f"/api/roster/{MONTH}/generate", json={"keep_locked": False}).json()
    assert r["stats"]["errors"] == 0
    assert client.post(f"/api/roster/{MONTH}/publish").json()["status"] == "published"
    day = work_day(client, "e21")
    client.post(f"/api/roster/{MONTH}/apply", json={"changes": [{"employee_id": "e21", "date": day, "status": "WO"}], "force": True})
    assert roster(client)["status"] == "draft"


def test_csv_export_and_reports(client):
    client.post(f"/api/roster/{MONTH}/generate", json={"keep_locked": False})
    resp = client.get(f"/api/roster/{MONTH}/export")
    lines = resp.text.strip().splitlines()
    assert resp.headers["content-type"].startswith("text/csv") and len(lines) == 41   # header + 40 employees
    rep = client.get(f"/api/reports?month={MONTH}&pod_id=p1").json()
    assert rep["workload"] and all(r["pod"] == "Pod Alpha" for r in rep["workload"])
    assert len(rep["wo_distribution"]) == 7