import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Download,
  History,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  UserMinus,
} from "lucide-react";
import { api, downloadCsv } from "../api";
import ChangeModal from "../components/ChangeModal";
import {
  Badge,
  ErrorBox,
  Loading,
  Modal,
  Stat,
  useApp,
} from "../components/ui";
import { opts, useMasters } from "../hooks";
import {
  DAY_NAMES,
  STATUS_CODE,
  STATUS_LABEL,
  daysOf,
  monthLabel,
} from "../utils";

const VIEWS = [
  ["company", "Company-wide"],
  ["pod", "Pod-wise"],
  ["brand", "Brand-wise"],
  ["process", "Process-wise"],
  ["employee", "Employee-wise"],
];

export default function Roster() {
  const app = useApp();
  const { m, error: mErr } = useMasters();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") || "company";
  const target = params.get("id") || "";
  const month = app.month;
  const days = useMemo(() => daysOf(month), [month]);

  const [roster, setRoster] = useState(null);
  const [holidays, setHolidays] = useState(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [cell, setCell] = useState(null);
  const [whatIf, setWhatIf] = useState(false);
  const [history, setHistory] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    setRoster(null);
    setError("");
    try {
      setRoster(await api(`/roster/${month}`));
    } catch (e) {
      setError(e.message);
    }
  }, [month]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    api("/holidays")
      .then((h) => setHolidays(new Set(h.map((x) => x.date))))
      .catch(() => {});
  }, []);

  const setView = (v, id = "") =>
    setParams(v === "company" ? {} : id ? { view: v, id } : { view: v }, {
      replace: true,
    });

  // ---------- derived data ----------
  const D = useMemo(() => {
    if (!m || !roster) return null;
    const emps = m.employees.filter((e) => e.active);
    const procLabel = (p) =>
      `${m.brands.find((b) => b.id === p.brand_id)?.name || ""} – ${p.type}`;
    const options = {
      pod: opts(
        m.pods.filter((p) => p.active),
        "id",
        "name",
      ),
      brand: opts(
        m.brands.filter((b) => b.active),
        "id",
        "name",
      ),
      process: opts(
        m.processes.filter((p) => p.active),
        "id",
        procLabel,
      ),
      employee: opts(emps, "id", (e) => `${e.name} (${e.id})`),
    };
    const id = target || options[view]?.[0]?.value || "";
    let rows = emps;
    let covProcs = [];
    if (view === "pod") rows = emps.filter((e) => e.pod_id === id);
    if (view === "brand") {
      covProcs = m.processes.filter((p) => p.brand_id === id && p.active);
      const ids = new Set(covProcs.map((p) => p.id));
      rows = emps.filter((e) =>
        e.assignments.some((a) => ids.has(a.process_id)),
      );
    }
    if (view === "process") {
      covProcs = m.processes.filter((p) => p.id === id);
      rows = emps.filter((e) => e.assignments.some((a) => a.process_id === id));
    }
    if (view === "employee") rows = emps.filter((e) => e.id === id);
    rows = [...rows].sort(
      (a, b) =>
        (view === "company"
          ? (a.pod_id || "").localeCompare(b.pod_id || "")
          : 0) || a.name.localeCompare(b.name),
    );
    const rowIds = new Set(rows.map((r) => r.id));
    const myProcs = new Set(
      rows.flatMap((e) =>
        e.assignments
          .filter((a) => a.role === "PRIMARY")
          .map((a) => a.process_id),
      ),
    );
    const brandProcIds = new Set(
      m.processes.filter((p) => p.brand_id === id).map((p) => p.id),
    );
    let issues = roster.issues;
    if (view === "pod")
      issues = issues.filter(
        (i) => rowIds.has(i.employee_id) || myProcs.has(i.process_id),
      );
    if (view === "brand")
      issues = issues.filter(
        (i) =>
          i.brand_id === id ||
          brandProcIds.has(i.process_id) ||
          (rowIds.has(i.employee_id) && !i.process_id),
      );
    if (view === "process") issues = issues.filter((i) => i.process_id === id);
    if (view === "employee")
      issues = issues.filter(
        (i) => i.employee_id === id || myProcs.has(i.process_id),
      );
    issues = [...issues].sort((a, b) =>
      a.severity === b.severity ? 0 : a.severity === "ERROR" ? -1 : 1,
    );
    const cells = new Map(
      roster.entries.map((e) => [`${e.employee_id}|${e.date}`, e]),
    );
    const gapsPerDay = {};
    Object.values(roster.coverage).forEach((row) =>
      Object.entries(row).forEach(([d, [have, need]]) => {
        if (have < need) gapsPerDay[d] = (gapsPerDay[d] || 0) + 1;
      }),
    );
    return {
      options,
      id,
      rows,
      covProcs,
      issues,
      cells,
      gapsPerDay,
      procLabel,
    };
  }, [m, roster, view, target]);

  // ---------- actions ----------
  async function run(name, fn) {
    setBusy(name);
    try {
      await fn();
    } catch (e) {
      app.toast(e.message, "error");
    } finally {
      setBusy("");
    }
  }
  const generate = (keep) =>
    run("gen", async () => {
      if (
        roster?.generated &&
        !window.confirm(
          keep
            ? `Regenerate the ${monthLabel(month)} roster? Your manual edits are kept.`
            : "Discard ALL manual edits and rebuild the roster from scratch?",
        )
      )
        return;
      setRoster(
        await api(`/roster/${month}/generate`, {
          method: "POST",
          body: { keep_locked: keep },
        }),
      );
      app.toast("Roster generated and validated", "ok");
      app.refresh();
    });
  const validate = () =>
    run("val", async () => {
      setRoster(await api(`/roster/${month}/validate`, { method: "POST" }));
      app.toast("Validation complete", "ok");
      app.refresh();
    });
  const publish = () =>
    run("pub", async () => {
      try {
        setRoster(await api(`/roster/${month}/publish`, { method: "POST" }));
        app.toast("Roster published", "ok");
      } catch (e) {
        if (e.status === 409 && e.data?.issues) setBlocked(e.data);
        else throw e;
      }
    });
  const quickFix = (p) =>
    run("fix", async () => {
      try {
        const out = await api(`/roster/${month}/apply`, {
          method: "POST",
          body: { changes: [p.change], note: "Applied suggested cover" },
        });
        setRoster(out.roster);
        app.toast("Cover applied", "ok");
        app.refresh();
      } catch (e) {
        app.toast(e.message, "error");
      }
    });
  const openHistory = () =>
    run("hist", async () => setHistory(await api(`/roster/${month}/history`)));
  const applied = (r) => {
    setRoster(r);
    setCell(null);
    setWhatIf(false);
    app.refresh();
  };

  if (mErr || error) return <ErrorBox error={mErr || error} />;
  if (!m || !roster || !D) return <Loading text="Loading roster…" />;

  const st = roster.stats;
  const statusTone = { published: "green", draft: "amber", none: "grey" }[
    roster.status
  ];
  const empName = (id) => m.employees.find((e) => e.id === id)?.name || id;
  const shown = showAll ? D.issues : D.issues.slice(0, 12);

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="card">
        <div className="row wrap">
          <select
            value={view}
            onChange={(e) => setView(e.target.value)}
            aria-label="View"
          >
            {VIEWS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          {view !== "company" && (
            <select
              value={D.id}
              onChange={(e) => setView(view, e.target.value)}
              aria-label="Target"
              style={{ minWidth: 200 }}
            >
              {D.options[view].map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
          <div className="grow" />
          <button
            className="btn primary"
            disabled={!!busy}
            onClick={() => generate(true)}
          >
            <Play size={15} />
            {busy === "gen"
              ? "Generating…"
              : roster.generated
                ? "Regenerate"
                : "Generate roster"}
          </button>
          <button
            className="btn"
            disabled={!!busy || !roster.generated}
            onClick={validate}
          >
            <ShieldCheck size={15} />
            Validate
          </button>
          <button
            className="btn"
            disabled={!roster.generated}
            onClick={() => setWhatIf(true)}
          >
            <UserMinus size={15} />
            What-if leave
          </button>
          <button
            className="btn"
            disabled={!roster.generated}
            onClick={() =>
              downloadCsv(month).catch((e) => app.toast(e.message, "error"))
            }
          >
            <Download size={15} />
            Export CSV
          </button>
          <button
            className="btn"
            disabled={!roster.generated}
            onClick={openHistory}
          >
            <History size={15} />
            History
          </button>
          <button
            className="btn primary"
            disabled={!!busy || !roster.generated}
            onClick={publish}
          >
            <Send size={15} />
            Publish
          </button>
        </div>
      </div>

      {!roster.generated ? (
        <div className="card empty">
          <h2>No roster for {monthLabel(month)} yet</h2>
          <p>
            The generator uses each process’s operating calendar, weekly-off
            preferences, holidays, approved leaves and comp-offs, minimum
            staffing and backups.
          </p>
          <button
            className="btn primary"
            disabled={!!busy}
            onClick={() => generate(true)}
          >
            <Play size={15} />
            Generate roster for {monthLabel(month)}
          </button>
        </div>
      ) : (
        <>
          {roster.needs_regeneration && (
            <div className="alert warn">
              Employees were added after this roster was generated. Regenerate
              to include them.
            </div>
          )}
          <div className="grid g4">
            <div className="card stat">
              <span className="label">Status</span>
              <span>
                <Badge tone={statusTone}>{roster.status}</Badge>
              </span>
            </div>
            <Stat
              label="Coverage"
              value={`${st.coverage_pct}%`}
              tone={st.coverage_pct === 100 ? "good" : "bad"}
            />
            <Stat
              label="Critical conflicts"
              value={st.errors}
              tone={st.errors ? "bad" : "good"}
            />
            <Stat label="Warnings (preferences etc.)" value={st.warnings} />
          </div>

          <div className="card">
            <div className="row between wrap mb">
              <h2 style={{ margin: 0 }}>
                {monthLabel(month)} · {VIEWS.find(([v]) => v === view)[1]} ·{" "}
                {D.rows.length} employee{D.rows.length === 1 ? "" : "s"}
              </h2>
              <div className="legend">
                {["WORK", "WO", "PH", "LEAVE", "COMP_OFF"].map((s) => (
                  <span key={s}>
                    <span
                      className={`cell ${s}`}
                      style={{
                        display: "inline-grid",
                        width: 22,
                        height: 18,
                        borderRadius: 4,
                        cursor: "default",
                      }}
                    >
                      {STATUS_CODE[s]}
                    </span>{" "}
                    {STATUS_LABEL[s]}
                  </span>
                ))}
                <span>
                  <b>+</b> covering
                </span>
                <span>
                  <span
                    className="lock"
                    style={{
                      display: "inline-block",
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      background: "#1e2a78",
                    }}
                  />{" "}
                  manual edit
                </span>
              </div>
            </div>
            <div className="rosterwrap">
              <table className="roster">
                <thead>
                  <tr>
                    <th className="name">Employee</th>
                    {days.map((d) => (
                      <th
                        key={d.iso}
                        className={`${d.weekday === 6 ? "sun" : ""} ${holidays.has(d.iso) ? "hol" : ""}`}
                        title={
                          holidays.has(d.iso)
                            ? "Public holiday"
                            : DAY_NAMES[d.weekday]
                        }
                      >
                        <div style={{ fontSize: 10, fontWeight: 500 }}>
                          {DAY_NAMES[d.weekday][0]}
                        </div>
                        {d.day}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {D.rows.map((e) => (
                    <tr key={e.id}>
                      <td className="name">
                        <div
                          style={{
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {e.name}
                        </div>
                        <div className="muted small">
                          {m.pods.find((p) => p.id === e.pod_id)?.name || "—"}
                          {e.is_floater ? " · relief" : ""}
                        </div>
                      </td>
                      {days.map((d) => {
                        const c = D.cells.get(`${e.id}|${d.iso}`);
                        const cov = c?.covering?.length
                          ? c.covering
                              .map((pid) => {
                                const p = m.processes.find((x) => x.id === pid);
                                return p ? D.procLabel(p) : pid;
                              })
                              .join(", ")
                          : "";
                        return (
                          <td
                            key={d.iso}
                            className={d.weekday === 6 ? "sun" : ""}
                          >
                            <button
                              className={`cell ${c?.status || "none"}`}
                              onClick={() =>
                                setCell({
                                  employee_id: e.id,
                                  date: d.iso,
                                  status: c?.status || "WORK",
                                })
                              }
                              title={`${e.name} · ${d.iso} · ${STATUS_LABEL[c?.status] || "Unassigned"}${cov ? ` · covering ${cov}` : ""}${c?.locked ? " · manual edit" : ""}`}
                              aria-label={`${e.name} ${d.iso} ${STATUS_LABEL[c?.status] || "unassigned"}`}
                            >
                              {c ? STATUS_CODE[c.status] : "—"}
                              {cov && <span className="cov">+</span>}
                              {c?.locked && <span className="lock" />}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {D.covProcs.map((p) => (
                    <tr key={p.id} className="cov-row">
                      <td className="name">
                        <b>{D.procLabel(p)}</b>
                        <div className="muted small">
                          coverage (working / needed)
                        </div>
                      </td>
                      {days.map((d) => {
                        const v = roster.coverage[p.id]?.[d.iso];
                        return v ? (
                          <td
                            key={d.iso}
                            className={v[0] < v[1] ? "cov-bad" : "cov-ok"}
                            title={v[0] < v[1] ? "Coverage gap" : "Covered"}
                          >
                            {v[0]}/{v[1]}
                          </td>
                        ) : (
                          <td
                            key={d.iso}
                            className="cov-na"
                            title="Process closed"
                          >
                            ·
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {view === "company" && (
                    <tr className="cov-row">
                      <td className="name">
                        <b>Processes short of cover</b>
                        <div className="muted small">coverage gaps per day</div>
                      </td>
                      {days.map((d) =>
                        D.gapsPerDay[d.iso] ? (
                          <td
                            key={d.iso}
                            className="cov-bad"
                            title="Coverage gap(s)"
                          >
                            {D.gapsPerDay[d.iso]}
                          </td>
                        ) : (
                          <td key={d.iso} className="cov-ok">
                            ✓
                          </td>
                        ),
                      )}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2>
              {view === "company"
                ? "Conflicts & warnings"
                : "Conflicts & warnings for this selection"}{" "}
              ({D.issues.length})
            </h2>
            {!D.issues.length && (
              <div className="alert ok">
                No conflicts. Every required process has enough people working.
              </div>
            )}
            <div className="col">
              {shown.map((i) => (
                <div
                  key={i.id}
                  className={`issue ${i.severity === "ERROR" ? "" : "warn"}`}
                >
                  <div className="row between wrap">
                    <div className="row">
                      <Badge tone={i.severity === "ERROR" ? "red" : "amber"}>
                        {i.severity === "ERROR" ? "CRITICAL" : "WARNING"}
                      </Badge>
                      <span>{i.message}</span>
                    </div>
                    <span className="muted small">
                      {i.date || (i.employee_id && empName(i.employee_id))}
                    </span>
                  </div>
                  {i.suggestions?.length > 0 && (
                    <ul
                      className="small"
                      style={{ margin: "6px 0 0 18px", padding: 0 }}
                    >
                      {i.suggestions.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  )}
                  {i.proposals?.length > 0 && (
                    <div className="row mt wrap">
                      {i.proposals.slice(0, 2).map((p) => (
                        <button
                          key={p.label}
                          className="btn sm primary"
                          disabled={!!busy}
                          onClick={() => quickFix(p)}
                        >
                          Apply: {p.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {D.issues.length > 12 && (
              <button
                className="btn sm mt"
                onClick={() => setShowAll(!showAll)}
              >
                {showAll ? "Show fewer" : `Show all ${D.issues.length}`}
              </button>
            )}
          </div>
        </>
      )}

      {cell && (
        <ChangeModal
          month={month}
          m={m}
          roster={roster}
          initial={cell}
          onClose={() => setCell(null)}
          onApplied={applied}
        />
      )}
      {whatIf && (
        <ChangeModal
          month={month}
          m={m}
          roster={roster}
          initial={{ status: "LEAVE" }}
          pickable
          onClose={() => setWhatIf(false)}
          onApplied={applied}
        />
      )}
      {history && (
        <Modal
          title={`Change history – ${monthLabel(month)}`}
          onClose={() => setHistory(null)}
          footer={
            <button className="btn" onClick={() => setHistory(null)}>
              Close
            </button>
          }
        >
          <ul className="list">
            {history.map((h) => (
              <li key={h.id}>
                <span>
                  <Badge
                    tone={
                      h.kind === "PUBLISH"
                        ? "green"
                        : h.kind === "GENERATE"
                          ? "blue"
                          : "amber"
                    }
                  >
                    {h.kind}
                  </Badge>{" "}
                  {h.description}
                </span>
                <span className="muted small">
                  {new Date(h.at + "Z").toLocaleString()}
                </span>
              </li>
            ))}
            {!history.length && <li className="muted">No changes recorded.</li>}
          </ul>
        </Modal>
      )}
      {blocked && (
        <Modal
          title="Cannot publish yet"
          onClose={() => setBlocked(null)}
          footer={
            <button className="btn primary" onClick={() => setBlocked(null)}>
              Back to roster
            </button>
          }
        >
          <div className="alert err mb">
            <AlertTriangle size={14} /> {blocked.detail}
          </div>
          <ul className="list">
            {blocked.issues.map((i) => (
              <li key={i.id}>{i.message}</li>
            ))}
          </ul>
        </Modal>
      )}
      {roster.generated && (
        <div className="row">
          <button className="btn sm ghost" onClick={() => generate(false)}>
            <RotateCcw size={13} />
            Discard manual edits and rebuild
          </button>
        </div>
      )}
    </div>
  );
}
