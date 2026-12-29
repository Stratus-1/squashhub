import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { csirFormProblem, emptyCsirFormFields, type CsirFormFields } from "@/lib/csir-application-forms";

const complete = (): CsirFormFields => ({
  ...emptyCsirFormFields,
  fullNames: "Test Applicant", surname: "Example", cellphone: "0820000000", email: "applicant@example.com",
  gender: "M", rsaIdNumber: "9001015009087", nextOfKinName: "Next", nextOfKinSurname: "Kin",
  nextOfKinRelationship: "Spouse", nextOfKinPhone: "0830000000", startDate: "2027-01-01",
});

describe("CSIR membership and access-card form completion", () => {
  it("accepts a complete adult application", () => {
    expect(csirFormProblem(complete(), false, true)).toBeNull();
  });
  it("uses the ID already supplied on the application without revealing it", () => {
    const f = { ...complete(), rsaIdNumber: "", hasIdNumber: true, idNumberMasked: "*********9087" };
    expect(csirFormProblem(f, false, true)).toBeNull();
    expect(f.rsaIdNumber).toBe("");
  });
  it("requires a full SA ID or a passport", () => {
    expect(csirFormProblem({ ...complete(), rsaIdNumber: "" }, false, true)).toMatch(/ID number or your passport/);
    expect(csirFormProblem({ ...complete(), rsaIdNumber: "", passportNumber: "A1234567" }, false, true)).toBeNull();
    expect(csirFormProblem({ ...complete(), rsaIdNumber: "900101" }, false, true)).toMatch(/exactly 13 digits/);
  });
  it("requires the CSIR department only for a CSIR employee", () => {
    expect(csirFormProblem({ ...complete(), memberType: "csir_employee" }, false, true)).toMatch(/department/);
    expect(csirFormProblem({ ...complete(), memberType: "csir_employee", csirDepartment: "ICT" }, false, true)).toBeNull();
  });
  it("requires a parent or guardian name for an under-18 applicant", () => {
    expect(csirFormProblem(complete(), true, true)).toMatch(/parent or guardian/);
    expect(csirFormProblem({ ...complete(), guardianName: "Parent Example" }, true, true)).toBeNull();
  });
  it("lets an unknown-age applicant declare that a guardian is needed", () => {
    expect(csirFormProblem({ ...complete(), applicantUnder18: true }, false, false)).toMatch(/parent or guardian/);
  });
});

const sql = readFileSync(join(__dirname, "../../supabase/migrations/20261229120000_csir_membership_application_forms.sql"), "utf8");
describe("CSIR form invitation database contract", () => {
  it("is limited to new CSIR applicants after their application is complete", () => {
    expect(sql).toContain("c.subdomain = 'csi'");
    expect(sql).toContain("NOT COALESCE(m.is_pending_approval, false)");
    expect(sql).toContain("m.fee_category_id IS NULL");
    expect(sql).toContain("m.join_source IS NOT NULL OR m.join_kind IS NOT NULL");
    expect(sql).toContain("m.role IN ('staff','visitor','temporary')");
    expect(sql).toContain("f.club_member_id = m.id AND f.status <> 'removed'");
  });
  it("starts with delivery off and does not email existing members", () => {
    expect(sql).toContain("VALUES ('csir_membership_forms_live', 'false')");
    expect(sql).toContain("(_test_email IS NULL AND NOT v_live)");
    expect(sql).not.toContain("UPDATE public.club_members");
    expect(sql).not.toContain("csirclub@csir.co.za");
  });
  it("keeps the existing committee notification and never lets form email failure block an application", () => {
    expect(sql).toContain("PERFORM public._membership_application_email_committee(NEW.id);");
    expect(sql).toMatch(/PERFORM public\._csir_membership_forms_invite\(NEW\.id\);\s+EXCEPTION WHEN OTHERS THEN/);
  });
  it("limits saved form reads to membership approvers", () => {
    expect(sql).toContain("REVOKE ALL ON TABLE public.csir_membership_form_submissions FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("public.has_club_permission(auth.uid(), club_id, 'members.approve')");
    expect(sql).not.toContain("INSERT INTO storage.buckets");
  });
});
