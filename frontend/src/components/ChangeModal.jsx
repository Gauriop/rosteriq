import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Lightbulb } from "lucide-react";
import { api } from "../api";
import { STATUS_LABEL, daysOf } from "../utils";
import { Badge, ErrorBox, Loading, Modal, useApp } from "./ui";

/** Shows what a change would break or fix BEFORE it is saved, and offers concrete fixes. */
export default function ChangeModal({
  month,
  m,
  roster,
  initial,
  pickable,
  onClose,
  onApplied,
}) {
  const app = useApp();
  const days = useMemo(() => daysOf(month), [month]);
  const [employeeId, setEmployeeId] = useState(initial.employee_id || "");
  const [date, setDate] = useState(initial.date || "");
  const [status, setStatus] = useState(initial.status || "LEAVE");
  const current = roster.entries.find(
    (e) => e.employee_id === employeeId && e.date === date,
  );
  const [cover, setCover] = useState(current?.covering || []);
  const [extra, setExtra] = useState(null); // a proposed cover by someone else
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [force, setForce] = useState(false);

  const emp = m.employees.find((e) => e.id === employeeId);
  const brandName = (id) => m.brands.find((b) => b.id === id)?.name || id;
  const procLabel = (pid) => {
    const p = m.processes.find((x) => x.id === pid);
    return p ? `${brandName(p.brand_id)} – ${p.type}` : pid;
  };
  const coverable = emp
    ? emp.assignments.filter((a) => a.role === "BACKUP")
    : [];

  const changes = useMemo(() => {
    if (!employeeId || !date) return [];
    const main = {
      employee_id: employeeId,
      date,
      status,
      covering: status === "WORK" ? cover : [],
    };
    return extra ? [main, extra] : [main];
  }, [employeeId, date, status, cover, extra]);

  useEffect(() => {
    setExtra(null);
    setForce(false);
  }, [employeeId, date, status, cover]);
  useEffect(() => {
    if (!changes.length) {
      setRes(null);
      return undefined;
    }
    let live = true;
    setBusy(true);
    setError("");
    const t = setTimeout(() => {
      api(`/roster/${month}/evaluate`, { method: "POST", body: { changes } })
        .then((r) => live && setRes(r))
        .catch((e) => live && (setRes(null), setError(e.message)))
        .finally(() => live && setBusy(false));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [changes, month]);

  async function apply() {
    setBusy(true);
    setError("");
    try {
      const out = await api(`/roster/${month}/apply`, {
        method: "POST",
        body: {
          changes,
          force,
          note: pickable ? "Added via what-if analysis" : "Manual roster edit",
        },
      });
      app.toast("Change applied and roster re-validated", "ok");
      onApplied(out.roster);
    } catch (e) {
      setError(e.message);
      if (e.data?.evaluation) setRes(e.data.evaluation);
    } finally {
      setBusy(false);
    }
  }

  const newErrors = res?.new_issues.filter((i) => i.severity === "ERROR") || [];
  const newWarn = res?.new_issues.filter((i) => i.severity !== "ERROR") || [];
  const proposals = [
    ...new Map(
      (res?.proposals || []).map((p) => [JSON.stringify(p.change), p]),
    ).values(),
  ];
  const needsForce = res && res.new_errors > 0;
  const unchanged =
    current &&
    current.status === status &&
    (status !== "WORK" ||
      JSON.stringify(current.covering) === JSON.stringify(cover)) &&
    !extra;

  return (
    <Modal
      wide
      title={
        pickable
          ? "What-if: leave or availability change"
          : `${emp?.name || ""} – ${date}`
      }
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={busy || !res || unchanged || (needsForce && !force)}
            onClick={apply}
          >
            {busy
              ? "Working…"
              : extra
                ? "Apply change + proposed cover"
                : needsForce
                  ? "Apply with override"
                  : "Apply change"}
          </button>
        </>
      }
    >
      <div className="formgrid mb">
        {pickable ? (
          <>
            <div className="field">
              <label htmlFor="wi-emp">Employee</label>
              <select
                id="wi-emp"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
              >
                <option value="">— select —</option>
                {m.employees
                  .filter((e) => e.active)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.id})
                    </option>
                  ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="wi-date">Date</label>
              <input
                id="wi-date"
                type="date"
                min={days[0].iso}
                max={days[days.length - 1].iso}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </>
        ) : (
          <div className="full row wrap">
            <Badge tone="blue">{emp?.name}</Badge>
            <span className="muted">{date}</span>
            <span>
              Currently:{" "}
              <b>{STATUS_LABEL[current?.status] || "Not rostered"}</b>
            </span>
            {current?.locked && <Badge tone="amber">manual edit</Badge>}
            {current?.covering?.length > 0 && (
              <span className="muted small">
                covering {current.covering.map(procLabel).join(", ")}
              </span>
            )}
          </div>
        )}
        <div className="field">
          <label htmlFor="wi-status">Set status to</label>
          <select
            id="wi-status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {Object.entries(STATUS_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        {emp && (
          <div className="field">
            <label>Works on</label>
            <div className="chips">
              {emp.assignments
                .filter((a) => a.role === "PRIMARY")
                .map((a) => (
                  <Badge key={a.id} tone="blue">
                    {a.brand_name} · {a.type}
                  </Badge>
                ))}
              {!emp.assignments.some((a) => a.role === "PRIMARY") && (
                <span className="muted small">
                  No primary processes (relief / backup only)
                </span>
              )}
            </div>
          </div>
        )}
        {status === "WORK" && coverable.length > 0 && (
          <div className="field full">
            <label>Also covering (backup duty, same brand only)</label>
            <div className="chips">
              {coverable.map((a) => {
                const on = cover.includes(a.process_id);
                return (
                  <span
                    key={a.id}
                    className={`chip ${on ? "on" : ""}`}
                    role="checkbox"
                    aria-checked={on}
                    onClick={() =>
                      setCover(
                        on
                          ? cover.filter((x) => x !== a.process_id)
                          : [...cover, a.process_id],
                      )
                    }
                  >
                    {a.brand_name} · {a.type}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <ErrorBox error={error} />
      {!employeeId || !date ? (
        <div className="alert info">
          Choose an employee and a date to see the impact.
        </div>
      ) : !res ? (
        busy ? (
          <Loading text="Checking impact…" />
        ) : null
      ) : (
        <div className="col">
          <div className="row wrap">
            <b>Critical conflicts:</b>
            <Badge tone={res.errors_before ? "red" : "green"}>
              {res.errors_before} now
            </Badge>
            →
            <Badge tone={res.errors_after ? "red" : "green"}>
              {res.errors_after} after this change
            </Badge>
          </div>
          {newErrors.map((i) => (
            <div key={i.id} className="issue">
              <div className="row">
                <AlertTriangle size={15} color="#b91c1c" />
                <b>{i.message}</b>
              </div>
            </div>
          ))}
          {proposals.length > 0 && (
            <div className="alert info">
              <div className="row">
                <Lightbulb size={15} />
                <b>Possible fixes</b>
              </div>
              <div className="col mt" style={{ gap: 6 }}>
                {proposals.map((p) => (
                  <div key={JSON.stringify(p.change)} className="row between">
                    <span>{p.label}</span>
                    <button
                      className={`btn sm ${extra && JSON.stringify(extra) === JSON.stringify(p.change) ? "primary" : ""}`}
                      onClick={() => setExtra(p.change)}
                    >
                      {extra &&
                      JSON.stringify(extra) === JSON.stringify(p.change)
                        ? "Selected"
                        : "Use this cover"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {needsForce && !proposals.length && (
            <div className="alert warn">
              No assigned backup is free. You can still save it as a manager
              override, and the gap will stay flagged as a critical conflict
              until fixed.
            </div>
          )}
          {needsForce && (
            <label className="row">
              <input
                type="checkbox"
                checked={force}
                onChange={(e) => setForce(e.target.checked)}
              />
              <span>
                I accept the remaining coverage gap (manager override)
              </span>
            </label>
          )}
          {res.resolved_issues.length > 0 && (
            <div className="alert ok">
              <div className="row">
                <CheckCircle2 size={15} />
                <b>
                  Resolves {res.resolved_issues.length} existing conflict(s)
                </b>
              </div>
              <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
                {res.resolved_issues.slice(0, 4).map((i) => (
                  <li key={i.id}>{i.message}</li>
                ))}
              </ul>
            </div>
          )}
          {newWarn.length > 0 && (
            <div className="alert warn">
              <b>Warnings:</b>{" "}
              <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
                {newWarn.slice(0, 4).map((i) => (
                  <li key={i.id}>{i.message}</li>
                ))}
              </ul>
            </div>
          )}
          {!res.new_issues.length && !res.resolved_issues.length && (
            <div className="alert ok">
              <CheckCircle2 size={14} /> No new conflicts. Coverage is
              maintained, so this change is safe to apply.
            </div>
          )}
          {unchanged && (
            <div className="muted small">Nothing would change.</div>
          )}
        </div>
      )}
    </Modal>
  );
}
