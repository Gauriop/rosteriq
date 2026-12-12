import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { api, getToken } from "./api";
import { defaultMonth } from "./utils";
import { AppCtx, Toasts } from "./components/ui";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Overview from "./pages/Overview";
import Employees from "./pages/Employees";
import Brands from "./pages/Brands";
import Processes from "./pages/Processes";
import Pods from "./pages/Pods";
import Availability from "./pages/Availability";
import Roster from "./pages/Roster";
import Conflicts from "./pages/Conflicts";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";

function Protected({ children }) {
  return getToken() ? children : <Navigate to="/login" replace />;
}

export default function App() {
  const [month, setMonth] = useState(defaultMonth);
  const [user, setUser] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [tick, setTick] = useState(0);

  const toast = useCallback((text, type = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, type }]);
    setTimeout(
      () => setToasts((t) => t.filter((x) => x.id !== id)),
      type === "error" ? 7000 : 3500,
    );
  }, []);

  useEffect(() => {
    if (getToken() && !user)
      api("/auth/me")
        .then(setUser)
        .catch(() => {});
  }, [user]);

  const value = useMemo(
    () => ({
      month,
      setMonth,
      user,
      setUser,
      toast,
      tick,
      refresh: () => setTick((t) => t + 1),
    }),
    [month, user, toast, tick],
  );

  return (
    <AppCtx.Provider value={value}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          element={
            <Protected>
              <Layout />
            </Protected>
          }
        >
          <Route index element={<Overview />} />
          <Route path="employees" element={<Employees />} />
          <Route path="brands" element={<Brands />} />
          <Route path="processes" element={<Processes />} />
          <Route path="pods" element={<Pods />} />
          <Route path="availability" element={<Availability />} />
          <Route path="roster" element={<Roster />} />
          <Route path="conflicts" element={<Conflicts />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toasts items={toasts} />
    </AppCtx.Provider>
  );
}
