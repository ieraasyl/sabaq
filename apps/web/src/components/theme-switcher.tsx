import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";

export const modes = {
  light: { icon: Sun, next: "dark" },
  dark: { icon: Moon, next: "system" },
  system: { icon: Monitor, next: "light" },
} as const;

export function ThemeSwitcher() {
  return <ThemeButton {...useTheme()} />;
}

export function ThemeButton({ theme, chooseTheme }: ReturnType<typeof useTheme>) {
  const { icon: Icon, next } = modes[theme];
  const label = `Theme: ${theme}. Switch to ${next}`;
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      onClick={() => chooseTheme(next)}
    >
      <Icon />
    </Button>
  );
}
