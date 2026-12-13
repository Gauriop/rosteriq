import { useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { api } from "../api";
import CrudPage from "../components/CrudPage";
import { Badge, ErrorBox, Loading, Tabs, useApp } from "../components/ui";
import { opts, useMasters } from "../hooks";
import { DAY_NAMES } from "../utils";

function WeeklyOffs({ m, reload }) {
  const app = useApp();
  const [pod, setPod] = useState("");
  const [q, setQ] = useState("");
  const rows = useMemo(
    () =>
      m.employees.filter(
        (e) =>
          e.active &&
          (!pod || e.pod_id === pod) &&
          (!q || e.name.toLowerCase().includes(q.toLowerCase())),
      ),
    [m, pod, q],
  );
  async function save(emp, patch) {
    try {
      await api(`/employees/${emp.id}`, {
        method: "PUT",
        body: { ...emp, ...patch },
      });
      reload();
    } catch (e) {
      app.toast(e.message, "error");
    }
  }
  return (
    <div>
      <div className="alert info mb">
        Preferred weekly-off days are <b>soft preferences</b>. The generator
        honours them when client coverage allows, and coverage always takes
        priority. To pin a specific day, edit that cell in the Roster Planner;
        manual edits are locked and kept on regeneration. Changes apply the next
        time you generate a roster.
      </div>
      <div className="row wrap mb">
        <input
          placeholder="Search employee…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search employee"
        />
        <select
          value={pod}
          onChange={(e) => setPod(e.target.value)}
          aria-label="Pod"
        >
          <option value="">All pods</option>
          {opts(m.pods, "id", "name").map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="tablewrap">
        <table className="t">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Pod</th>
              <th>Preferred weekly off</th>
              <th>Max consecutive days</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td>
                  <b>{e.name}</b>{" "}
                  {e.is_floater && <Badge tone="amber">Relief</Badge>}
                </td>
                <td>{m.pods.find((p) => p.id === e.pod_id)?.name || "—"}</td>
                <td>
                  <div className="chips">
                    {DAY_NAMES.map((d, i) => {
                      const on = (e.preferred_off || []).includes(i);
                      return (
                        <span
                          key={d}
                          role="checkbox"
                          aria-checked={on}
                          className={`chip ${on ? "on" : ""}`}
                          onClick={() =>
                            save(e, {
                              preferred_off: on
                                ? e.preferred_off.filter((x) => x !== i)
                                : [...(e.preferred_off || []), i].sort(),
                            })
                          }
                        >
                          {d}
                        </span>
                      );
                    })}
                  </div>
                </td>
                <td>
                  <input
                    type="number"
                    min="1"
                    max="13"
                    style={{ width: 70 }}
                    defaultValue={e.max_consecutive}
                    onBlur={(ev) =>
                      Number(ev.target.value) !== e.max_consecutive &&
                      save(e, { max_consecutive: Number(ev.target.value) })
                    }
                    aria-label={`Max consecutive days for ${e.name}`}
                  />
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={4}>
                  <div className="empty">No employees.</div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LeaveTab({ m, type }) {
  const app = useApp();
  const [rk, setRk] = useState(0);
  const word = type === "COMP_OFF" ? "Comp-off" : "Leave";
  const names = Object.fromEntries(m.employees.map((e) => [e.id, e]));
  async function setStatus(r, status) {
    try {
      await api(`/leaves/${r.id}`, { method: "PUT", body: { ...r, status } });
      app.toast(`${word} ${status}`, "ok");
      setRk((x) => x + 1);
    } catch (e) {
      app.toast(e.message, "error");
    }
  }
  const tone = { approved: "green", pending: "amber", rejected: "red" };
  return (
    <CrudPage
      key={type}
      title={word}
      endpoint="leaves"
      singular={word.toLowerCase()}
      addLabel={`Add ${word.toLowerCase()}`}
      reloadKey={rk}
      baseFilter={(r) => r.type === type}
      defaults={{ type, status: "approved", reason: "" }}
      intro={
        type === "LEAVE"
          ? "Approved leaves are respected when you generate a roster. For a roster that already exists, use “What-if leave” in the Roster Planner to see the coverage impact first."
          : "Approved comp-offs block the employee on that day, exactly like leave."
      }
      columns={[
        {
          key: "employee_name",
          label: "Employee",
          render: (r) => <b>{r.employee_name}</b>,
        },
        {
          key: "pod",
          label: "Pod",
          render: (r) =>
            m.pods.find((p) => p.id === names[r.employee_id]?.pod_id)?.name ||
            "—",
        },
        { key: "date", label: "Date" },
        {
          key: "status",
          label: "Status",
          render: (r) => <Badge tone={tone[r.status]}>{r.status}</Badge>,
        },
        { key: "reason", label: "Reason" },
      ]}
      fields={[
        {
          key: "employee_id",
          label: "Employee",
          type: "select",
          required: true,
          options: opts(
            m.employees.filter((e) => e.active),
            "id",
            (e) => `${e.name} (${e.id})`,
          ),
        },
        { key: "date", label: "Date", type: "date", required: true },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: [
            { value: "approved", label: "Approved" },
            { value: "pending", label: "Pending" },
            { value: "rejected", label: "Rejected" },
          ],
        },
        { key: "reason", label: "Reason", full: true },
      ]}
      filters={[
        {
          key: "status",
          label: "Status",
          options: [
            { value: "approved", label: "Approved" },
            { value: "pending", label: "Pending" },
            { value: "rejected", label: "Rejected" },
          ],
          test: (r, v) => r.status === v,
        },
        {
          key: "emp",
          label: "Employee",
          options: opts(m.employees, "id", "name"),
          test: (r, v) => r.employee_id === v,
        },
      ]}
      searchText={(r) => `${r.employee_name} ${r.date} ${r.reason}`}
      rowActions={(r) =>
        r.status === "pending" ? (
          <>
            <button className="btn sm" onClick={() => setStatus(r, "approved")}>
              <Check size={13} />
              Approve
            </button>
            <button
              className="btn sm danger"
              onClick={() => setStatus(r, "rejected")}
            >
              <X size={13} />
              Reject
            </button>
          </>
        ) : null
      }
    />
  );
}

function Holidays() {
  const dow = (d) =>
    new Date(d + "T00:00:00").toLocaleDateString("en", { weekday: "long" });
  return (
    <CrudPage
      title="Public holidays"
      endpoint="holidays"
      pk="date"
      singular="holiday"
      addLabel="Add holiday"
      sort={(a, b) => a.date.localeCompare(b.date)}
      intro="Holidays close every process whose calendar says “except holidays”. 365-day processes still need coverage, and staff on them work (and are planned for) as normal."
      columns={[
        { key: "date", label: "Date", render: (r) => <b>{r.date}</b> },
        { key: "day", label: "Day", render: (r) => dow(r.date) },
        { key: "name", label: "Holiday" },
      ]}
      fields={[
        {
          key: "date",
          label: "Date",
          type: "date",
          required: true,
          createOnly: true,
        },
        { key: "name", label: "Name", required: true },
      ]}
      searchText={(r) => `${r.date} ${r.name}`}
    />
  );
}

export default function Availability() {
  const { m, error, reload } = useMasters();
  const [tab, setTab] = useState("weekly");
  if (error) return <ErrorBox error={error} />;
  if (!m) return <Loading />;
  return (
    <>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "weekly", label: "Weekly offs & preferences" },
          { id: "leaves", label: "Planned leaves" },
          { id: "comp", label: "Comp-offs" },
          { id: "holidays", label: "Public holidays" },
        ]}
      />
      {tab === "weekly" && <WeeklyOffs m={m} reload={reload} />}
      {tab === "leaves" && <LeaveTab m={m} type="LEAVE" />}
      {tab === "comp" && <LeaveTab m={m} type="COMP_OFF" />}
      {tab === "holidays" && <Holidays />}
    </>
  );
}
