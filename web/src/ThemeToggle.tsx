import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
export function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      const saved = localStorage.getItem("msma-theme");
      if (saved === "dark" || saved === "light") return saved;
    } catch {
      /* Device storage may be unavailable. */
    }
    return window.Telegram?.WebApp.colorScheme === "dark" ||
      matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("msma-theme", theme);
    } catch {
      /* Theme still works in memory. */
    }
    const color = theme === "dark" ? "#181817" : "#faf8f5";
    window.Telegram?.WebApp.setHeaderColor?.(color);
    window.Telegram?.WebApp.setBackgroundColor?.(color);
  }, [theme]);
  return (
    <button
      className="theme-toggle"
      type="button"
      aria-label={
        theme === "light" ? "Включить тёмную тему" : "Включить светлую тему"
      }
      onClick={() => setTheme(theme === "light" ? "dark" : "light")}
    >
      {theme === "light" ? <Moon size={20} /> : <Sun size={20} />}
    </button>
  );
}
