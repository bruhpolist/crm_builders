import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { get, send } from "./api";
export type User = {
  id: string;
  username: string;
  role: "admin" | "logist" | "financier";
};
const Context = createContext<{
  user: User;
  logout: () => Promise<void>;
} | null>(null);
export function useAuth() {
  return useContext(Context)!;
}
export function AuthGate({ children }: { children: ReactNode }) {
  const cache = useQueryClient();
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    get<{ user: User }>("/api/auth/me")
      .then((r) => {
        if (active) setUser(r.user);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    const expired = () => {
      setUser(null);
      cache.clear();
    };
    window.addEventListener("crm-auth-expired", expired);
    return () => {
      active = false;
      window.removeEventListener("crm-auth-expired", expired);
    };
  }, [cache]);
  if (loading)
    return (
      <main className="login-screen">
        <p>Проверка входа…</p>
      </main>
    );
  if (user)
    return (
      <Context.Provider
        value={{
          user,
          logout: async () => {
            await send("/api/auth/logout", {});
            setUser(null);
            setPassword("");
            cache.clear();
            location.hash = "";
          },
        }}
      >
        {children}
      </Context.Provider>
    );
  return (
    <main className="login-screen">
      <form
        className="login-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const r = await send<{ user: User }>("/api/auth/login", {
              username,
              password,
            });
            cache.clear();
            setUser(r.user);
            setPassword("");
            location.hash = r.user.role === "logist" ? "projects" : "dashboard";
          } catch (e) {
            setError(e instanceof Error ? e.message : "Не удалось войти");
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>CRM Builders</h1>
        <p>Войдите в рабочее пространство</p>
        <label>
          Логин
          <input
            autoComplete="username"
            required
            maxLength={80}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label>
          Пароль
          <input
            type="password"
            autoComplete="current-password"
            required
            maxLength={200}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? "Вход…" : "Войти"}
        </button>
        <small>Демонстрационная версия</small>
      </form>
    </main>
  );
}
