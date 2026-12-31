import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StructureRoundsInput } from "@/components/smart-builder/StructureRoundsInput";

function Harness() {
  const [rounds, setRounds] = useState(5);
  return <StructureRoundsInput label="Mens B Swiss rounds" value={rounds} onChange={(v) => setRounds(v ?? 5)} />;
}

describe("Structure Swiss rounds phone editing", () => {
  it("allows clearing the suggestion and typing 4", () => {
    render(<Harness />);
    const input = screen.getByLabelText("Mens B Swiss rounds");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "" } });
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "4" } });
    expect(input).toHaveValue("4");
    fireEvent.blur(input);
    expect(input).toHaveValue("4");
  });

  it("accepts another valid round count without restoring the old value", () => {
    render(<Harness />);
    const input = screen.getByLabelText("Mens B Swiss rounds");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "12" } });
    fireEvent.blur(input);
    expect(input).toHaveValue("12");
  });
});
