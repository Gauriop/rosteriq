import { useState } from "react";
import CrudPage from "../components/CrudPage";
import { Badge, ErrorBox, Loading, Tabs } from "../components/ui";
import { opts, useMasters } from "../hooks";
import { CAL_LABEL, CAL_OPTIONS, DAY_NAMES } from "../utils";

export default function Processes() {
  const { m, error } = useMasters();
  const [tab, setTab] = useState("processes");
  if (error) return <ErrorBox error={error} />;
  if (!m) return <Loading />;
  const brandName = (id) => m.brands.find((b) => b.id === id)?.name || id;
  const procLabel = (p) => `${brandName(p.brand_id)} – ${p.type}`;

  const processCols = [
    { key: "brand_name", label: "Brand", render: (r) => <b>{r.brand_name}</b> },
    {
      key: "type",
      label: "Process",
      render: (r) => <Badge tone="violet">{r.type}</Badge>,
    },
    {
      key: "calendar",
      label: "Operating days",
      render: (r) => (
        <Badge tone={r.calendar === "ALL_365" ? "amber" : "blue"}>
          {CAL_LABEL[r.calendar]}
        </Badge>
      ),
    },
    {
      key: "min_coverage",
      label: "Min staffing",
      render: (r) => (
        <span>
          {r.min_coverage}
          {Object.keys(r.weekday_min || {}).length > 0 && (
            <span className="muted small">
              {" "}
              (
              {Object.entries(r.weekday_min)
                .map(([d, n]) => `${DAY_NAMES[d]} ${n}`)
                .join(", ")}
              )
            </span>
          )}
          {Object.keys(r.day_overrides || {}).length > 0 && (
            <span className="muted small">
              {" "}
              +{Object.keys(r.day_overrides).length} date rule(s)
            </span>
          )}
        </span>
      ),
    },
    { key: "primary_count", label: "Primary", render: (r) => r.primary_count },
    { key: "backup_count", label: "Backup", render: (r) => r.backup_count },
    {
      key: "active",
      label: "Status",
      render: (r) => (
        <Badge tone={r.active ? "green" : "grey"}>
          {r.active ? "Active" : "Inactive"}
        </Badge>
      ),
    },
  ];
  const processFields = [
    {
      key: "brand_id",
      label: "Brand",
      type: "select",
      required: true,
      options: opts(m.brands, "id", "name"),
    },
    {
      key: "type",
      label: "Process",
      type: "select",
      required: true,
      options: opts(m.processTypes, "code", (t) => `${t.code} – ${t.name}`),
    },
    {
      key: "calendar",
      label: "Operating calendar",
      type: "select",
      options: CAL_OPTIONS,
      required: true,
      help: "When this process needs coverage. Independent of any employee’s own schedule.",
    },
    {
      key: "min_coverage",
      label: "Minimum staff on a working day",
      type: "number",
      min: 0,
      required: true,
    },
    {
      key: "weekday_min",
      label: "Different minimum on specific weekdays (optional)",
      type: "weekdaymin",
      full: true,
      help: "e.g. Sat = 2 and Sun = 2 when weekends need more people.",
    },
    {
      key: "day_overrides",
      label: "Rules for specific dates (optional)",
      type: "overrides",
      full: true,
      help: "e.g. a sale day needing extra staff, or a one-off closure.",
    },
    { key: "description", label: "Description", full: true },
    { key: "active", label: "Active", type: "checkbox" },
  ];
  const typeCols = [
    {
      key: "code",
      label: "Code",
      render: (r) => <Badge tone="violet">{r.code}</Badge>,
    },
    { key: "name", label: "Name" },
    { key: "description", label: "Description" },
    {
      key: "used",
      label: "Used by",
      render: (r) =>
        `${m.processes.filter((p) => p.type === r.code).length} brand process(es)`,
    },
  ];
  const asgCols = [
    {
      key: "employee_name",
      label: "Employee",
      render: (r) => <b>{r.employee_name}</b>,
    },
    { key: "process_label", label: "Brand – process" },
    {
      key: "role",
      label: "Role",
      render: (r) => (
        <Badge tone={r.role === "PRIMARY" ? "blue" : "grey"}>{r.role}</Badge>
      ),
    },
  ];
  const asgFields = [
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
    {
      key: "process_id",
      label: "Brand – process",
      type: "select",
      required: true,
      options: opts(m.processes, "id", procLabel),
    },
    {
      key: "role",
      label: "Role",
      type: "select",
      required: true,
      options: [
        { value: "PRIMARY", label: "Primary (normally works it)" },
        { value: "BACKUP", label: "Backup (covers gaps only)" },
      ],
    },
  ];
  return (
    <>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "processes", label: "Brand processes" },
          { id: "types", label: "Process types" },
          { id: "assignments", label: "Assignments" },
        ]}
      />
      {tab === "processes" && (
        <CrudPage
          key="p"
          title="Processes"
          endpoint="processes"
          singular="process"
          addLabel="Add process"
          columns={processCols}
          fields={processFields}
          defaults={{
            calendar: "EXCEPT_HOLIDAYS",
            min_coverage: 1,
            weekday_min: {},
            day_overrides: {},
            active: true,
            description: "",
          }}
          searchText={(r) =>
            `${r.brand_name} ${r.type} ${CAL_LABEL[r.calendar]}`
          }
          filters={[
            {
              key: "brand",
              label: "Brand",
              options: opts(m.brands, "id", "name"),
              test: (r, v) => r.brand_id === v,
            },
            {
              key: "type",
              label: "Process",
              options: opts(m.processTypes, "code", "code"),
              test: (r, v) => r.type === v,
            },
            {
              key: "cal",
              label: "Calendar",
              options: CAL_OPTIONS,
              test: (r, v) => r.calendar === v,
            },
          ]}
          intro="Each brand can run each process on its own calendar, e.g. Customer Support 365 days while NDR is off on Sundays."
        />
      )}
      {tab === "types" && (
        <CrudPage
          key="t"
          title="Process types"
          endpoint="process-types"
          pk="code"
          singular="process type"
          addLabel="Add process type"
          columns={typeCols}
          fields={[
            {
              key: "code",
              label: "Code",
              required: true,
              createOnly: true,
              help: "Short code, e.g. CS",
            },
            { key: "name", label: "Name", required: true },
            { key: "description", label: "Description", full: true },
          ]}
          defaults={{ description: "" }}
        />
      )}
      {tab === "assignments" && (
        <CrudPage
          key="a"
          title="Assignments"
          endpoint="assignments"
          singular="assignment"
          addLabel="Add assignment"
          columns={asgCols}
          fields={asgFields}
          allowEdit={false}
          defaults={{ role: "PRIMARY" }}
          searchText={(r) => `${r.employee_name} ${r.process_label} ${r.role}`}
          filters={[
            {
              key: "role",
              label: "Role",
              options: [
                { value: "PRIMARY", label: "Primary" },
                { value: "BACKUP", label: "Backup" },
              ],
              test: (r, v) => r.role === v,
            },
            {
              key: "brand",
              label: "Brand",
              options: opts(m.brands, "id", "name"),
              test: (r, v) => r.brand_id === v,
            },
          ]}
          intro="One employee can be assigned to several brands and processes. Several employees can share one process (raise its minimum staffing if all are needed each day)."
        />
      )}
    </>
  );
}
