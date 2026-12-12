import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { api } from "../api";
import { DAY_NAMES } from "../utils";
import { ErrorBox, Loading, Modal, useApp } from "./ui";

const PAGE = 15;

function FormField({ f, value, onChange, error, editing }) {
  const id = `f-${f.key}`;
  const disabled = f.createOnly && editing;
  let input;
  if (f.type === "select") {
    input = (
      <select
        id={id}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">{f.placeholder || "— select —"}</option>
        {f.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  } else if (f.type === "checkbox") {
    input = (
      <input
        id={id}
        type="checkbox"
        checked={!!value}
        onChange={(e) => onChange(e.target.checked)}
      />
    );
  } else if (f.type === "number") {
    input = (
      <input
        id={id}
        type="number"
        min={f.min}
        max={f.max}
        value={value ?? ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? "" : Number(e.target.value))
        }
      />
    );
  } else if (f.type === "weekdays") {
    const sel = value || [];
    input = (
      <div className="chips" id={id}>
        {DAY_NAMES.map((d, i) => (
          <span
            key={d}
            role="checkbox"
            aria-checked={sel.includes(i)}
            className={`chip ${sel.includes(i) ? "on" : ""}`}
            onClick={() =>
              onChange(
                sel.includes(i)
                  ? sel.filter((x) => x !== i)
                  : [...sel, i].sort(),
              )
            }
          >
            {d}
          </span>
        ))}
      </div>
    );
  } else if (f.type === "weekdaymin") {
    const v = value || {};
    input = (
      <div className="row wrap" id={id}>
        {DAY_NAMES.map((d, i) => (
          <div key={d} className="col" style={{ gap: 2, width: 54 }}>
            <span className="small muted">{d}</span>
            <input
              type="number"
              min="0"
              placeholder="—"
              value={v[i] ?? ""}
              onChange={(e) => {
                const n = { ...v };
                if (e.target.value === "") delete n[i];
                else n[i] = Number(e.target.value);
                onChange(n);
              }}
            />
          </div>
        ))}
      </div>
    );
  } else if (f.type === "overrides") {
    const v = value || {};
    const entries = Object.entries(v);
    const set = (obj) => onChange(obj);
    input = (
      <div className="col" id={id} style={{ gap: 6 }}>
        {entries.map(([date, o]) => (
          <div key={date} className="row wrap">
            <input
              type="date"
              value={date}
              onChange={(e) => {
                const n = { ...v };
                delete n[date];
                if (e.target.value) n[e.target.value] = o;
                set(n);
              }}
            />
            <input
              type="number"
              min="0"
              placeholder="min staff"
              style={{ width: 90 }}
              value={o.min_coverage ?? ""}
              onChange={(e) =>
                set({
                  ...v,
                  [date]: {
                    ...o,
                    min_coverage:
                      e.target.value === ""
                        ? undefined
                        : Number(e.target.value),
                  },
                })
              }
            />
            <label className="row small">
              <input
                type="checkbox"
                checked={o.required === false}
                onChange={(e) =>
                  set({
                    ...v,
                    [date]: {
                      ...o,
                      required: e.target.checked ? false : undefined,
                    },
                  })
                }
              />
              Closed that day
            </label>
            <button
              type="button"
              className="btn sm danger"
              onClick={() => {
                const n = { ...v };
                delete n[date];
                set(n);
              }}
            >
              Remove
            </button>
          </div>
        ))}
        <div>
          <button
            type="button"
            className="btn sm"
            onClick={() => set({ ...v, "": { min_coverage: 2 } })}
            disabled={"" in v}
          >
            + Add date rule
          </button>
        </div>
      </div>
    );
  } else if (f.type === "textarea") {
    input = (
      <textarea
        id={id}
        rows={3}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  } else {
    input = (
      <input
        id={id}
        type={f.type || "text"}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  return (
    <div className={`field ${f.full ? "full" : ""}`}>
      <label htmlFor={id}>
        {f.label}
        {f.required ? " *" : ""}
      </label>
      {input}
      {f.help && <span className="help">{f.help}</span>}
      {error && <span className="err">{error}</span>}
    </div>
  );
}

export default function CrudPage({
  title,
  endpoint,
  columns,
  fields,
  defaults = {},
  filters = [],
  searchText,
  pk = "id",
  rowActions,
  baseFilter,
  deactivate = false,
  addLabel = "Add",
  reloadKey,
  intro,
  singular = "record",
  allowEdit = true,
  sort,
}) {
  const app = useApp();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState(params.get("q") || "");
  const [fv, setFv] = useState({});
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState(null); // { isNew, form }
  const [errs, setErrs] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    try {
      setRows(await api(`/${endpoint}`));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, [endpoint]);
  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const openNew = useCallback(() => {
    setErrs({});
    setFormError("");
    setEditing({ isNew: true, form: { ...defaults } });
  }, [defaults]);
  useEffect(() => {
    if (params.get("add") === "1") {
      openNew();
      params.delete("add");
      setParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    return (sort ? [...rows].sort(sort) : rows).filter((r) => {
      if (baseFilter && !baseFilter(r)) return false;
      if (
        needle &&
        !(searchText ? searchText(r) : JSON.stringify(r))
          .toLowerCase()
          .includes(needle)
      )
        return false;
      return filters.every((f) => !fv[f.key] || f.test(r, fv[f.key]));
    });
  }, [rows, q, fv, filters, baseFilter, searchText, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const view = filtered.slice(page * PAGE, page * PAGE + PAGE);
  useEffect(() => {
    if (page >= pages) setPage(0);
  }, [pages, page]);

  async function save() {
    const form = editing.form;
    const e = {};
    fields.forEach((f) => {
      if (
        f.required &&
        (form[f.key] === undefined ||
          form[f.key] === null ||
          form[f.key] === "")
      )
        e[f.key] = "Required";
    });
    setErrs(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    setFormError("");
    try {
      const body = { ...form };
      if (body.day_overrides) {
        delete body.day_overrides[""];
      }
      if (editing.isNew && !body[pk]) delete body[pk];
      const saved = editing.isNew
        ? await api(`/${endpoint}`, { method: "POST", body })
        : await api(`/${endpoint}/${encodeURIComponent(form[pk])}`, {
            method: "PUT",
            body,
          });
      let msg = `${singular} ${editing.isNew ? "added" : "saved"}`;
      if (saved.roster_months_affected?.length)
        msg += `. Rosters already generated for ${saved.roster_months_affected.join(", ")} may need regenerating`;
      app.toast(msg, "ok");
      setEditing(null);
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(row) {
    const word = deactivate ? "Deactivate" : "Delete";
    if (!window.confirm(`${word} this ${singular}?`)) return;
    try {
      const r = await api(`/${endpoint}/${encodeURIComponent(row[pk])}`, {
        method: "DELETE",
      });
      let msg = r.deactivated
        ? `${singular} deactivated (history is kept)`
        : `${singular} deleted`;
      if (r.roster_months_affected?.length)
        msg += `. Existing rosters (${r.roster_months_affected.join(", ")}) include this person: regenerate to refresh`;
      app.toast(msg, "ok");
      load();
    } catch (err) {
      app.toast(err.message, "error");
    }
  }

  return (
    <div>
      {intro && <div className="alert info mb">{intro}</div>}
      <div className="row wrap mb">
        <div className="search">
          <Search size={15} />
          <input
            placeholder="Search…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
            aria-label="Search"
          />
        </div>
        {filters.map((f) => (
          <select
            key={f.key}
            value={fv[f.key] || ""}
            onChange={(e) => {
              setFv({ ...fv, [f.key]: e.target.value });
              setPage(0);
            }}
            aria-label={f.label}
          >
            <option value="">{f.label}: all</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ))}
        <div className="grow" />
        <button className="btn primary" onClick={openNew}>
          <Plus size={15} />
          {addLabel}
        </button>
      </div>
      <ErrorBox error={error} />
      {!rows && !error ? (
        <Loading />
      ) : (
        <>
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c.key}>{c.label}</th>
                  ))}
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {view.map((r) => (
                  <tr key={r[pk]}>
                    {columns.map((c) => (
                      <td key={c.key}>{c.render ? c.render(r) : r[c.key]}</td>
                    ))}
                    <td className="right">
                      <div
                        className="row"
                        style={{ justifyContent: "flex-end", gap: 6 }}
                      >
                        {rowActions?.(r, load)}
                        {allowEdit && (
                          <button
                            className="btn sm"
                            onClick={() => {
                              setErrs({});
                              setFormError("");
                              setEditing({ isNew: false, form: { ...r } });
                            }}
                          >
                            <Pencil size={13} />
                            Edit
                          </button>
                        )}
                        <button
                          className="btn sm danger"
                          onClick={() => remove(r)}
                        >
                          <Trash2 size={13} />
                          {deactivate ? "Deactivate" : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!view.length && (
                  <tr>
                    <td colSpan={columns.length + 1}>
                      <div className="empty">No {singular}s match.</div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <span className="muted small">
              {filtered.length} {singular}
              {filtered.length === 1 ? "" : "s"}
            </span>
            <div className="row">
              <button
                className="btn sm"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span className="small">
                Page {page + 1} of {pages}
              </span>
              <button
                className="btn sm"
                disabled={page >= pages - 1}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
      {editing && (
        <Modal
          title={`${editing.isNew ? "Add" : "Edit"} ${singular}`}
          onClose={() => setEditing(null)}
          footer={
            <>
              <button className="btn" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button className="btn primary" disabled={saving} onClick={save}>
                {saving ? "Saving…" : "Save"}
              </button>
            </>
          }
        >
          <ErrorBox error={formError} />
          <div className="formgrid" style={{ marginTop: formError ? 12 : 0 }}>
            {fields
              .filter((f) => !(f.hideOnCreate && editing.isNew))
              .map((f) => (
                <FormField
                  key={f.key}
                  f={f}
                  editing={!editing.isNew}
                  value={editing.form[f.key]}
                  error={errs[f.key]}
                  onChange={(v) =>
                    setEditing({
                      ...editing,
                      form: { ...editing.form, [f.key]: v },
                    })
                  }
                />
              ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
