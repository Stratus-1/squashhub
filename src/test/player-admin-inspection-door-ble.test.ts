import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Source contract for the Player app's door Bluetooth settings (`door_ble_config`).
const source = readFileSync("supabase/functions/player-admin-inspection/index.ts", "utf8");
const section = source.slice(source.lastIndexOf("// door_ble_config"));

describe("player-admin-inspection door_ble_config", () => {
  it("returns the club's saved Bluetooth-backup switch as an explicit boolean", () => {
    expect(section).toMatch(/\.from\("club_secrets"\)\s*\.select\("[^"]*\bble_fallback_enabled\b[^"]*"\)\s*\.eq\("club_id", body\.clubId\)/);
    expect(section).toContain("ble_fallback_enabled: cfg.ble_fallback_enabled === true,");
  });

  it("keeps the existing config keys", () => {
    for (const key of ["shelly_door_ble_mac", "shelly_ble_control_password", "shelly_door_channel", "shelly_door_pulse_ms"]) {
      expect(section).toContain(`${key}: cfg.${key},`);
    }
  });

  it("still refuses suspended members and visitors without door access before reading the config", () => {
    const read = section.indexOf('.from("club_secrets")');
    const suspended = section.indexOf("Door access is suspended for this member");
    const visitor = section.indexOf("Visitors do not have door access at this club");
    expect(suspended).toBeGreaterThan(-1);
    expect(visitor).toBeGreaterThan(suspended);
    expect(read).toBeGreaterThan(visitor);
  });

  it("never writes club data", () => {
    expect(section).not.toMatch(/\.(insert|update|upsert|delete)\(/);
  });
});
