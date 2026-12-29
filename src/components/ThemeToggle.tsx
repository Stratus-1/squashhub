import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { setThemeChoice, shouldUseDarkTheme, subscribeTheme } from "@/lib/theme-preference";

/**
 * The person's own switch wins; otherwise a computer starts light and a phone
 * follows the light or dark setting saved on it. Opening the app never saves a
 * choice, so someone who has not switched keeps following their device.
 */
export function useDarkTheme() {
  const [dark, setDark] = useState(() => shouldUseDarkTheme(localStorage));

  useEffect(
    () => subscribeTheme(() => setDark(shouldUseDarkTheme(localStorage))),
    [],
  );

  return [dark, () => setThemeChoice(!shouldUseDarkTheme(localStorage))] as const;
}

export function ThemeToggle() {
  const [dark, toggle] = useDarkTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="member-tap h-8 w-8 rounded-full"
      onClick={toggle}
      aria-label="Toggle theme"
    >
      {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </Button>
  );
}
