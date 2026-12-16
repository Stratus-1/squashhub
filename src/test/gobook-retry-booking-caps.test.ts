import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { checkBookingCaps, todayJohannesburg } from "../../supabase/functions/_shared/booking-caps";

// Exercises the real retry worker and book action against a fictional database/provider.
const source = readFileSync("supabase/functions/gobook-api/index.ts", "utf8").replace(/^import .*;$/gm, "");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;

function harness({ maxDaily = 4, maxPeak = 1, otherBookings = [] as Array<Record<string, unknown>> } = {}) {
  let handler: (req: Request) => Promise<Response> = async () => new Response();
  const pending = {
    id: "booking-1", club_id: "club", club_member_id: "member", opponent_member_id: null,
    court_id: 1, date: "2099-12-16", start_time: "18:00:00", end_time: "19:00:00",
    guest_name: null, gobook_sync_attempts: 0, status: "active", source: "squashhub",
    external_id: null, external_booker_name: null, gobook_sync_status: "pending",
  };
  const member = {
    id: "member", user_id: "user", name: "Test Member", email: "member@example.test",
    club_member_number: "1", gobook_client_id: 7, gobook_client_name: "Test Member", status: "active",
  };
  const updates: Array<Record<string, unknown>> = [];
  const retryBodies: Array<Record<string, unknown>> = [];
  const providerBookings: Array<Record<string, unknown>> = [];

  const admin = {
    auth: { getUser: async () => ({ data: { user: { id: "user" } } }) },
    rpc: async (name: string) => ({ data: name === "is_club_member" }),
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let limited = false;
      let mutation: Record<string, unknown> | null = null;
      const q: any = {
        select: () => q,
        eq: (key: string, value: unknown) => { filters[key] = value; return q; },
        or: () => q,
        in: () => q,
        order: () => q,
        limit: () => { limited = true; return q; },
        update: (value: Record<string, unknown>) => { mutation = value; return q; },
        insert: async () => ({ error: null }),
        maybeSingle: async () => ({
          data: table === "app_settings" ? { value: "private-secret" }
            : table === "club_secrets" ? { gobook_api_username: "fake", gobook_api_password: "fake" }
            : table === "clubs" ? {
                uses_gobook: true, external_booking_provider: "gobook", gobook_api_enabled: true,
                gobook_service_id: 42, peak_weekday_start: "16:00", peak_weekday_end: "19:00",
                peak_weekend_start: "08:00", peak_weekend_end: "12:00", peak_day_overrides: null,
                max_bookings_per_day: maxDaily, max_peak_bookings_per_day: maxPeak,
                peak_limit_off_same_day: false, booking_limit_off_same_day: false,
              }
            : table === "club_members" ? member
            : table === "courts" ? { name: "Court 1" }
            : null,
        }),
        then(resolve: (value: unknown) => unknown) {
          if (mutation) updates.push({ ...mutation, id: filters.id });
          const data = table === "bookings" ? (limited ? [pending] : [pending, ...otherBookings])
            : table === "club_members" ? [member]
            : [];
          return Promise.resolve({ data, error: null }).then(resolve);
        },
      };
      return q;
    },
  };

  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.pathname === "/functions/v1/gobook-api") {
      retryBodies.push(JSON.parse(String(init?.body)));
      return handler(new Request(url, init));
    }
    if (url.pathname === "/Authentication/Token") return Response.json({ success: true, token: "provider-token" });
    if (url.pathname === "/Facility/ListForProviderService") {
      return Response.json({ facilities: [{ consultantName: "Court 1", providerConsultantId: 11 }] });
    }
    if (url.pathname === "/Schedule/ListBookingSlots") {
      return Response.json([{ startTime: "18:00", providerServiceScheduleTimeId: 91, isBooked: false }]);
    }
    if (url.pathname === "/Booking/List") return Response.json([]);
    if (url.pathname === "/Booking/Book") {
      providerBookings.push(JSON.parse(String(init?.body)));
      return Response.json({ success: true, bookingId: 777 });
    }
    throw new Error(`Unexpected request: ${url.pathname}`);
  };

  vm.runInNewContext(compiled, {
    checkBookingCaps, todayJohannesburg, createClient: () => admin,
    PLAYER_SECRET_HEADER: "x-squashhub-internal-secret",
    verifyPlayerRequest: async () => ({ ok: false, status: 401, error: "Unauthorized" }),
    fetch, Request, Response, URL, console,
    Deno: {
      env: { get: (key: string) => key === "SUPABASE_URL" ? "https://local.test" : key === "SUPABASE_SERVICE_ROLE_KEY" ? "service-key" : "" },
      serve: (fn: typeof handler) => { handler = fn; },
    },
  });

  const retry = () => handler(new Request("https://local.test/functions/v1/gobook-api", {
    method: "POST", headers: { "Content-Type": "application/json", "x-internal-secret": "private-secret" },
    body: JSON.stringify({ action: "retry_unsynced" }),
  }));
  const directBookWithRetryId = () => handler(new Request("https://local.test/functions/v1/gobook-api", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer member-token" },
    body: JSON.stringify({
      action: "book", club_id: "club", club_member_id: "member", booking_date: pending.date,
      court_id: 1, start_time: "18:00", end_time: "19:00", retry_booking_id: pending.id,
    }),
  }));
  return { retry, directBookWithRetryId, retryBodies, providerBookings, updates };
}

describe("GoBook unsynced retry booking limits", () => {
  it("does not count the pending booking against its own daily or peak limits", async () => {
    const h = harness();
    const response = await h.retry();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ processed: 1, results: [{ id: "booking-1", outcome: "synced" }] });
    expect(h.retryBodies[0]).toMatchObject({ action: "book", retry_booking_id: "booking-1" });
    expect(h.providerBookings).toHaveLength(1);
    expect(h.updates).toContainEqual(expect.objectContaining({ id: "booking-1", gobook_sync_status: "synced" }));
    expect(h.updates).not.toContainEqual(expect.objectContaining({ id: "booking-1", status: "cancelled" }));
  });

  it("does not count the pending booking against its own one-booking daily limit", async () => {
    const h = harness({ maxDaily: 1 });
    const response = await h.retry();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ results: [{ id: "booking-1", outcome: "synced" }] });
    expect(h.providerBookings).toHaveLength(1);
  });

  it("still refuses the retry when a different booking already uses the peak limit", async () => {
    const h = harness({ otherBookings: [{ id: "booking-2", start_time: "18:00:00", end_time: "19:00:00", source: "squashhub", external_id: null, external_booker_name: null }] });
    const response = await h.retry();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ results: [{ id: "booking-1", outcome: "refused", reason: "Peak-hour booking limit reached (max 1 per day)" }] });
    expect(h.providerBookings).toHaveLength(0);
    expect(h.updates).toContainEqual(expect.objectContaining({ id: "booking-1", status: "cancelled" }));
  });

  it("does not let an ordinary member bypass the peak limit by supplying a retry booking ID", async () => {
    const h = harness();
    const response = await h.directBookWithRetryId();
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Peak-hour booking limit reached (max 1 per day)" });
    expect(h.providerBookings).toHaveLength(0);
  });
});
