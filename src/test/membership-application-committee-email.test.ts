import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sql = readFileSync(
  join(__dirname, "../../drizzle/migrations/0697_membership_application_committee_emails.sql"),
  "utf8",
);
const helper = sql.slice(0, sql.indexOf("CREATE OR REPLACE FUNCTION public.notify_club_admins_of_application()"));
const trigger = sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION public.notify_club_admins_of_application()"));

describe("a new membership application emails the club committee", () => {
  it("goes to admins, people who may approve members and every office bearer", () => {
    expect(helper).toContain("cm.role = 'admin'");
    expect(helper).toContain("'members.approve'");
    expect(helper).toContain("c.chairman_member_id, c.vice_chairman_member_id, c.secretary_member_id");
    expect(helper).toContain("c.treasurer_member_id, c.club_captain_member_id, c.club_manager_member_id");
    expect(helper).toMatch(/club_offices o[\s\S]{0,120}o\.ended_at IS NULL/);
    expect(helper).toContain("cm.status = 'active'");
  });

  it("asks only those who may approve to approve the membership", () => {
    expect(helper).toMatch(/WHEN t\.approver THEN 'New membership application – please approve'/);
    expect(helper).toMatch(/WHEN t\.approver\s+THEN 'Please approve membership:/);
    expect(helper).toContain("no action is needed from you");
    expect(helper).toMatch(/WHEN t\.approver THEN '\/club-admin\?tab=members&filter=pending' ELSE '\/' END/);
  });

  it("sends one email per address per application and stays held until switched on", () => {
    expect(helper).toContain("DISTINCT ON (lower(email))");
    expect(helper).toMatch(/NOT EXISTS \(SELECT 1 FROM public\.email_outbox x[\s\S]{0,160}x\.ref_id = m\.id/);
    expect(helper).toContain("'membership_application_emails_live'");
    expect(helper).toContain("REVOKE ALL ON FUNCTION public._membership_application_email_committee(uuid, text) FROM PUBLIC, anon, authenticated");
  });

  it("family requests keep their own email and a failed email never blocks the application", () => {
    expect(trigger.indexOf("RETURN NEW;")).toBeLessThan(trigger.indexOf("_membership_application_email_committee(NEW.id)"));
    expect(trigger).toMatch(/PERFORM public\._membership_application_email_committee\(NEW\.id\);\s+EXCEPTION WHEN OTHERS THEN/);
  });
});

const passSql = readFileSync(
  join(__dirname, "../../drizzle/migrations/0698_visitor_pass_committee_emails.sql"),
  "utf8",
);

describe("a visitor taking a pass emails the club committee", () => {
  it("only once the pass is settled, and once per address per pass", () => {
    expect(passSql).toContain("IF p.status NOT IN ('pending_approval', 'active') THEN RETURN 0; END IF;");
    expect(passSql).toMatch(/AFTER INSERT OR UPDATE OF status ON public\.club_visitor_passes/);
    expect(passSql).toMatch(/NOT EXISTS \(SELECT 1 FROM public\.email_outbox x[\s\S]{0,160}x\.ref_id = p\.id/);
    expect(passSql).toContain("'membership_application_emails_live'");
  });

  it("asks club admins to approve only where the club requires pass approval", () => {
    expect(passSql).toContain("(p.status = 'pending_approval') AS needs");
    expect(passSql).toContain("WHEN t.needs AND t.approver THEN 'Visitor pass – please approve'");
    expect(passSql).toContain("public.is_club_admin(cm.user_id, p.club_id)) AS approver");
    expect(passSql).toContain("your club does not ask for visitor passes to be approved, so no action is needed");
  });

  it("an email failure never blocks the pass", () => {
    expect(passSql).toMatch(/PERFORM public\._visitor_pass_email_committee\(NEW\.id\);\s+EXCEPTION WHEN OTHERS THEN/);
  });
});
