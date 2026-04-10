import { useState, useCallback, useEffect } from "react";

export function useAuth() {
  const [user, setUser] = useState<{ id: string } | null>(null);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    // In a real app, this might restore token from localStorage
    const saved = localStorage.getItem("castkit_token");
    if (saved) {
      setToken(saved);
      setUser({ id: "user_" + Math.random().toString(36).slice(2, 8) });
    }
  }, []);

  const login = useCallback(async (newToken: string) => {
    // Simulated auth flow
    setToken(newToken);
    localStorage.setItem("castkit_token", newToken);
    setUser({ id: "user_" + Math.random().toString(36).slice(2, 8) });
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    localStorage.removeItem("castkit_token");
  }, []);

  return { user, token, login, logout };
}
