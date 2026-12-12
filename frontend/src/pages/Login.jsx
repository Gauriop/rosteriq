import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarRange, Eye, EyeOff } from "lucide-react";
import { api, setToken } from "../api";
import { useApp } from "../components/ui";

const DEMO_EMAIL = import.meta.env.VITE_DEMO_EMAIL;
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD;

export default function Login() {
  const nav = useNavigate();
  const app = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    if (!/^\S+@\S+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await api("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      setToken(r.access_token);
      app.setUser(r.user);
      nav("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="card box col" onSubmit={submit} noValidate>
        <div
          className="row"
          style={{ justifyContent: "center", marginBottom: 6 }}
        >
          <div className="logo">
            <CalendarRange size={18} />
          </div>
          <h1 style={{ fontSize: 22 }}>RosterIQ</h1>
        </div>
        <p className="muted" style={{ textAlign: "center", margin: 0 }}>
          Smart roster management for multi-brand operations teams
        </p>
        {error && (
          <div className="alert err" role="alert">
            {error}
          </div>
        )}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <div className="pw">
            <input
              id="password"
              style={{ width: "100%" }}
              type={show ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShow(!show)}
              aria-label={show ? "Hide password" : "Show password"}
            >
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        <button
          className="btn primary"
          style={{ justifyContent: "center" }}
          disabled={busy}
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
        {DEMO_EMAIL && (
          <div className="alert info small">
            Demo account: <b>{DEMO_EMAIL}</b>
            {DEMO_PASSWORD && (
              <>
                {" "}
                / <b>{DEMO_PASSWORD}</b>
              </>
            )}
            <div>
              <button
                type="button"
                className="btn sm"
                style={{ marginTop: 6 }}
                onClick={() => {
                  setEmail(DEMO_EMAIL);
                  setPassword(DEMO_PASSWORD || "");
                }}
              >
                Fill demo credentials
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
