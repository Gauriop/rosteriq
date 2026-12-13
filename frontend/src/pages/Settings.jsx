import { useEffect, useState } from "react";
import { api } from "../api";
import { CAL_OPTIONS } from "../utils";
import { ErrorBox, Loading, useApp } from "../components/ui";

export default function Settings() {
  const app = useApp();
  const [s, setS] = useState(null);
  const [error, setError] = useState("");
  const [pw, setPw] = useState({
    current_password: "",
    new_password: "",
    confirm: "",
  });
  const [pwErr, setPwErr] = useState("");

  useEffect(() => {
    api("/settings")
      .then(setS)
      .catch((e) => setError(e.message));
  }, []);
  async function save() {
    try {
      setS(await api("/settings", { method: "PUT", body: s }));
      app.toast("Settings saved", "ok");
    } catch (e) {
      app.toast(e.message, "error");
    }
  }
  async function changePw() {
    setPwErr("");
    if (pw.new_password.length < 8)
      return setPwErr("New password must be at least 8 characters.");
    if (pw.new_password !== pw.confirm)
      return setPwErr("Passwords do not match.");
    try {
      await api("/auth/change-password", {
        method: "POST",
        body: {
          current_password: pw.current_password,
          new_password: pw.new_password,
        },
      });
      setPw({ current_password: "", new_password: "", confirm: "" });
      app.toast("Password changed", "ok");
    } catch (e) {
      setPwErr(e.message);
    }
  }
  if (error) return <ErrorBox error={error} />;
  if (!s) return <Loading />;
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value });
  return (
    <div className="grid g2">
      <div className="card col">
        <h2>Company & scheduling defaults</h2>
        <div className="field">
          <label htmlFor="cn">Company name</label>
          <input
            id="cn"
            value={s.company_name}
            onChange={set("company_name")}
          />
        </div>
        <div className="field">
          <label htmlFor="dm">Default max consecutive working days</label>
          <input
            id="dm"
            type="number"
            min="1"
            max="13"
            value={s.default_max_consecutive}
            onChange={set("default_max_consecutive")}
          />
          <span className="help">
            Used as the starting value for new employees.
          </span>
        </div>
        <div className="field">
          <label htmlFor="dc">
            Default operating calendar for new processes
          </label>
          <select
            id="dc"
            value={s.default_calendar}
            onChange={set("default_calendar")}
          >
            {CAL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="dn">Default minimum staffing</label>
          <input
            id="dn"
            type="number"
            min="0"
            value={s.default_min_coverage}
            onChange={set("default_min_coverage")}
          />
        </div>
        <div>
          <button className="btn primary" onClick={save}>
            Save settings
          </button>
        </div>
        <div className="alert info small">
          Public holidays are managed under Availability. Rules that decide how
          rosters are built (coverage beats preference, one weekly off per full
          week, max consecutive days) are documented in the README.
        </div>
      </div>
      <div className="card col">
        <h2>Admin profile & authentication</h2>
        <div className="muted">
          Signed in as <b>{app.user?.name}</b> ({app.user?.email})
        </div>
        {pwErr && <div className="alert err">{pwErr}</div>}
        <div className="field">
          <label htmlFor="cp">Current password</label>
          <input
            id="cp"
            type="password"
            value={pw.current_password}
            onChange={(e) => setPw({ ...pw, current_password: e.target.value })}
            autoComplete="current-password"
          />
        </div>
        <div className="field">
          <label htmlFor="np">New password</label>
          <input
            id="np"
            type="password"
            value={pw.new_password}
            onChange={(e) => setPw({ ...pw, new_password: e.target.value })}
            autoComplete="new-password"
          />
        </div>
        <div className="field">
          <label htmlFor="cf">Confirm new password</label>
          <input
            id="cf"
            type="password"
            value={pw.confirm}
            onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
            autoComplete="new-password"
          />
        </div>
        <div>
          <button className="btn primary" onClick={changePw}>
            Change password
          </button>
        </div>
        <div className="muted small">
          Passwords are stored as salted scrypt hashes; sessions use signed
          tokens that expire.
        </div>
      </div>
    </div>
  );
}
