import { describe, expect, it } from "vitest";
import { getNotificationNavigation, resolveNotificationUrl, prioritizeMonthlySetupReminders } from "@/lib/notification-navigation";

describe("notification navigation", () => {
  it("maps legacy AI Assistance alerts to the existing admin activity screen", () => {
    expect(resolveNotificationUrl("/admin/ai-assistance")).toBe("/admin/support?view=ai");
    expect(getNotificationNavigation({
      id: "notification-1",
      type: "ai_open_queries",
      url: "/admin/ai-assistance",
    })).toMatchObject({
      canNavigate: true,
      targetUrl: "/admin/support?view=ai",
    });
  });

  it("leaves current notification destinations unchanged", () => {
    expect(resolveNotificationUrl("/events/123")).toBe("/events/123");
  });

  it("turns full SquashHub links into in-app paths so they don't open Page not found", () => {
    expect(resolveNotificationUrl("https://uit.squashhub.co.za/i/abc123")).toBe("/i/abc123");
    expect(resolveNotificationUrl("https://squashhub.co.za/club-champs/x?tab=1")).toBe("/club-champs/x?tab=1");
  });

  it("leaves links to other websites as they are", () => {
    expect(resolveNotificationUrl("https://example.com/pay")).toBe("https://example.com/pay");
  });
});

describe("monthly reminders in the bell", () => {
  it("opens the reminder details rather than skipping its choices", () => {
    expect(getNotificationNavigation({ id: "monthly", type: "monthly_setup", url: "/my-account" }).targetUrl).toBe("/notifications?notificationId=monthly");
  });
  it("retains an older pending reminder ahead of newer ordinary messages", () => {
    expect(prioritizeMonthlySetupReminders([{id:"new",type:"general"},{id:"later",type:"monthly_setup"}],1).map(n=>n.id)).toEqual(["later"]);
  });
});
