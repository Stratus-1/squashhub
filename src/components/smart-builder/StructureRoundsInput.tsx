import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

/** A numeric structure field that allows the organiser to clear and retype on a phone. */
export function StructureRoundsInput({
  value,
  onChange,
  label,
  min = 1,
  max = 20,
  placeholder,
  className,
  disabled = false,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  label: string;
  min?: number;
  max?: number;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(value && value > 0 ? String(value) : "");

  useEffect(() => {
    if (!focused) setDraft(value && value > 0 ? String(value) : "");
  }, [value, focused]);

  const valid = (text: string) => {
    if (!text) return null;
    const n = Number(text);
    return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
  };

  return (
    <Input
      disabled={disabled}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      className={className}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const text = e.target.value.replace(/[^0-9]/g, "");
        setDraft(text);
        if (!text) {
          onChange(null);
          return;
        }
        const n = valid(text);
        if (n !== undefined && n !== null) onChange(n);
      }}
      onBlur={() => {
        setFocused(false);
        const n = valid(draft);
        if (n !== undefined && n !== null) {
          onChange(n);
          setDraft(String(n));
        } else {
          setDraft(value && value > 0 ? String(value) : "");
        }
      }}
    />
  );
}
