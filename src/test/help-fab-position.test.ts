import { describe, expect, it } from "vitest";
import { clampFabPosition, isFabDrag, parseFabPosition } from "@/lib/help-fab-position";

const bubble = { width: 130, height: 40 };
const phone = { width: 384, height: 680 };

describe("movable Help & support bubble", () => {
  it("stays fully on screen and above the bottom menu wherever it is dropped", () => {
    expect(clampFabPosition({ x: 900, y: 900 }, bubble, phone, 76)).toEqual({ x: 246, y: 564 });
    expect(clampFabPosition({ x: -50, y: -50 }, bubble, phone, 76)).toEqual({ x: 8, y: 8 });
    expect(clampFabPosition({ x: 100, y: 200 }, bubble, phone, 76)).toEqual({ x: 100, y: 200 });
  });
  it("comes back on screen when the phone is turned and the saved spot no longer fits", () => {
    expect(clampFabPosition({ x: 246, y: 564 }, bubble, { width: 680, height: 384 }, 76)).toEqual({ x: 246, y: 268 });
  });
  it("treats a small wobble as a tap and a real move as a drag", () => {
    expect(isFabDrag({ x: 10, y: 10 }, { x: 13, y: 12 })).toBe(false);
    expect(isFabDrag({ x: 10, y: 10 }, { x: 10, y: 30 })).toBe(true);
  });
  it("ignores a damaged saved position", () => {
    expect(parseFabPosition('{"x":12,"y":40}')).toEqual({ x: 12, y: 40 });
    expect(parseFabPosition("nonsense")).toBeNull();
    expect(parseFabPosition('{"x":"a"}')).toBeNull();
    expect(parseFabPosition(null)).toBeNull();
  });
});
