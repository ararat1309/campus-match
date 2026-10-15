import { useEffect } from "react";
import { hasSession, request, setSession } from "../api";
export function useTelegramSession(preview: boolean) {
  useEffect(() => {
    window.Telegram?.WebApp?.ready();
    window.Telegram?.WebApp?.expand();
  }, []);
  return async function authenticate() {
    if (preview || hasSession()) return null;
    const initData = window.Telegram?.WebApp?.initData;
    if (!initData) throw new Error("Открой MSMA через бота в Telegram.");
    const result = await request<{ access_token: string; first_name: string }>(
      "/auth/telegram/session",
      "POST",
      { init_data: initData },
    );
    setSession(result.access_token);
    return result.first_name;
  };
}
