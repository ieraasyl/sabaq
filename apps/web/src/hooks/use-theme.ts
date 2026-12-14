import { useLayoutEffect, useState } from "react";

export type Theme = "light" | "dark" | "system";
const key = "sabaq.theme";

function readTheme(): Theme {
  try {
    const value = localStorage.getItem(key);
    if (value === "light" || value === "dark") {
      return value;
    }
  } catch {
    // Browser storage can be disabled.
  }
  return "system";
}

export function useTheme() {
  const [theme, setTheme] = useState(readTheme);

  useLayoutEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      document.documentElement.classList.toggle(
        "dark",
        theme === "dark" || (theme === "system" && media.matches),
      );
    }
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) {
        setTheme(readTheme());
      }
    }
    apply();
    media.addEventListener("change", apply);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", apply);
      window.removeEventListener("storage", sync);
    };
  }, [theme]);

  function chooseTheme(value: Theme) {
    setTheme(value);
    try {
      localStorage.setItem(key, value);
    } catch {
      // Keep the preference for this session.
    }
  }
  return { theme, chooseTheme };
}
