import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react";
import { api } from "../api";
import { Badge, ErrorBox, Loading, useApp } from "../components/ui";
import { opts, useMasters } from "../hooks";
import { monthLabel, shortId } from "../utils";

const TONE = { CRITICAL: "red", WARNING: "amber", RESOLVED: "green" };

export default function Conflicts() {
  const app = useApp();
  const { m } = useMasters();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null);
  const [f, setF] = useState({
    status: "OPEN",
    label: "",
    brand: "",
    process: "",
    pod: "",
    date: "",
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setRows(await api(`/roster/${app.month}/conflicts`));
    } catch (e) {
      setError(e.message);
    }
  }, [app.month]);
  useEffect(() => {
    setRows(null);
    load();
  }, [load]);

  async function revalidate() {
    setBusy(true);
    try {
      await api(`/roster/${app.month}/validate`, { method: "POST" });
      await load();
      app.refresh();
      app.toast("Re-validated", "ok");
    } catch (e) {
      app.toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  }

  const list = useMemo(
    () =>
      (rows || [])
        .filter(
          (r) =>
            (!f.status || r.status === f.status) &&
            (!f.label || r.label === f.label) &&
            (!f.brand || r.brand_id === f.brand) &&
            (!f.process || r.process_id === f.process) &&
            (!f.pod ||
              r.pod_id === f.pod ||
              (!r.employee_id && f.pod === "")) &&
            (!f.date || r.date === f.date),
        )
        .sort((a, b) =>
          a.label === b.label
            ? (a.date || "").localeCompare(b.date || "")
            : a.label === "CRITICAL"
              ? -1
              : b.label === "CRITICAL"
                ? 1
                : 0,
        ),
    [rows, f],
  );
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const critical = (rows || []).filter(
    (r) => r.status === "OPEN" && r.severity === "ERROR",
  ).length;

  if (error) return <ErrorBox error={error} />;
  if (!rows || !m) return <Loading />;
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row wrap">
        <div className="alert info grow">
          Conflicts for <b>{monthLabel(app.month)}</b>. <b>Critical</b> = a
          mandatory coverage or scheduling rule is broken. <b>Warning</b> = a
          preference or soft rule. <b>Resolved</b> = fixed and confirmed by
          re-validation.
        </div>
        <button className="btn" onClick={revalidate} disabled={busy}>
          <RefreshCw size={14} />
          Re-validate roster
        </button>
      </div>
      <div className="row wrap">
        <select value={f.status} onChange={set("status")} aria-label="Status">
          <option value="">Status: all</option>
          <option value="OPEN">Open</option>
          <option value="RESOLVED">Resolved</option>
        </select>
        <select value={f.label} onChange={set("label")} aria-label="Severity">
          <option value="">Severity: all</option>
          <option value="CRITICAL">Critical</option>
          <option value="WARNING">Warning</option>
          <option value="RESOLVED">Resolved</option>
        </select>
        <select value={f.brand} onChange={set("brand")} aria-label="Brand">
          <option value="">Brand: all</option>
          {opts(m.brands, "id", "name").map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          value={f.process}
          onChange={set("process")}
          aria-label="Process"
        >
          <option value="">Process: all</option>
          {m.processes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.brand_name} – {p.type}
            </option>
          ))}
        </select>
        <select value={f.pod} onChange={set("pod")} aria-label="Pod">
          <option value="">Pod: all</option>
          {opts(m.pods, "id", "name").map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={f.date}
          onChange={set("date")}
          aria-label="Date"
        />
        <button
          className="btn sm ghost"
          onClick={() =>
            setF({
              status: "",
              label: "",
              brand: "",
              process: "",
              pod: "",
              date: "",
            })
          }
        >
          Clear
        </button>
        <div className="grow" />
        <Badge tone={critical ? "red" : "green"}>
          {critical} critical open
        </Badge>
      </div>
      <div className="tablewrap">
        <table className="t">
          <thead>
            <tr>
              <th />
              <th>ID</th>
              <th>Severity</th>
              <th>Date</th>
              <th>Brand</th>
              <th>Process</th>
              <th>Employee</th>
              <th>Description</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <Fragment key={r.id}>
                <tr
                  style={{ cursor: "pointer" }}
                  onClick={() => setOpen(open === r.id ? null : r.id)}
                >
                  <td>
                    {open === r.id ? (
                      <ChevronDown size={14} />
                    ) : (
                      <ChevronRight size={14} />
                    )}
                  </td>
                  <td className="small">{shortId(r.id)}</td>
                  <td>
                    <Badge tone={TONE[r.label]}>{r.label}</Badge>
                  </td>
                  <td>{r.date || "—"}</td>
                  <td>{r.brand_name || "—"}</td>
                  <td>
                    {r.process_label ? r.process_label.split(" – ")[1] : "—"}
                  </td>
                  <td>{r.employee_name || "—"}</td>
                  <td style={{ maxWidth: 420 }}>{r.message}</td>
                  <td>
                    <Badge tone={r.status === "OPEN" ? "amber" : "green"}>
                      {r.status}
                    </Badge>
                  </td>
                </tr>
                {open === r.id && (
                  <tr>
                    <td />
                    <td colSpan={8}>
                      <div className="col">
                        <div>
                          <b>What happened:</b> {r.message}
                        </div>
                        {r.suggestions.length > 0 && (
                          <div>
                            <b>Suggested resolution:</b>
                            <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>
                              {r.suggestions.map((s) => (
                                <li key={s}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <div className="muted small">
                          First seen{" "}
                          {new Date(r.first_seen + "Z").toLocaleString()}
                          {r.resolved_at &&
                            ` · resolved ${new Date(r.resolved_at + "Z").toLocaleString()}`}
                        </div>
                        <div className="row">
                          {r.brand_id && (
                            <Link
                              className="btn sm"
                              to={`/roster?view=brand&id=${r.brand_id}`}
                            >
                              Open brand in planner
                            </Link>
                          )}
                          {r.employee_id && (
                            <Link
                              className="btn sm"
                              to={`/roster?view=employee&id=${r.employee_id}`}
                            >
                              Open employee schedule
                            </Link>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {!list.length && (
              <tr>
                <td colSpan={9}>
                  <div className="empty">No conflicts match these filters.</div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="muted small">{list.length} shown</div>
    </div>
  );
}
