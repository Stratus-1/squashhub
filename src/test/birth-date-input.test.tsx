import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BirthDateInput } from "@/components/BirthDateInput";

describe("date of birth chooser", () => {
  it("gives a date only once day, month and year are all chosen", () => {
    const onChange = vi.fn();
    render(<BirthDateInput value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Year of birth"), { target: { value: "1970" } });
    fireEvent.change(screen.getByLabelText("Month of birth"), { target: { value: "8" } });
    expect(onChange).toHaveBeenLastCalledWith("");
    fireEvent.change(screen.getByLabelText("Day of birth"), { target: { value: "6" } });
    expect(onChange).toHaveBeenLastCalledWith("1970-08-06");
  });
  it("shows a saved date and keeps the day inside a shorter month", () => {
    const onChange = vi.fn();
    render(<BirthDateInput value="1971-01-31" onChange={onChange} />);
    expect((screen.getByLabelText("Year of birth") as HTMLSelectElement).value).toBe("1971");
    fireEvent.change(screen.getByLabelText("Month of birth"), { target: { value: "2" } });
    expect(onChange).toHaveBeenLastCalledWith("1971-02-28");
  });
});
