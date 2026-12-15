import { describe, expect, it } from "vitest";
import { hasPlayingMembership, staffBasePermissions, clubRegistrationType } from "@/lib/non-playing-staff";
import { applicationStatus, isApplicationIncomplete } from "@/lib/membership-application";

describe("Staff & service provider role", () => {
 it("excludes staff from playing choices, not other members on the same login", () => {
  const family = [{ role: "staff" }, { role: "member" }, { role: "visitor" }];
  expect(family.filter(hasPlayingMembership)).toEqual([family[1],family[2]]);
 });
 it("gives approved active staff only basic maintenance permission", () => {
  expect(staffBasePermissions({role:"staff",status:"active",is_pending_approval:false})).toEqual(["ops_booking"]);
 });
 it("gives pending, inactive or unknown staff no basic access", () => {
  expect(staffBasePermissions({role:"staff",status:"active",is_pending_approval:true})).toEqual([]);
  expect(staffBasePermissions({role:"staff",status:"resigned",is_pending_approval:false})).toEqual([]);
  expect(staffBasePermissions({role:"staff"})).toEqual([]);
  expect(staffBasePermissions({role:"member",status:"active",is_pending_approval:false})).toEqual([]);
 });
 it("passes staff intent separately without changing member registration", () => {
  expect(clubRegistrationType("staff",false)).toBe("staff");
  expect(clubRegistrationType("new",false)).toBe("club_member");
  expect(clubRegistrationType("new",true)).toBe("association_member");
  expect(clubRegistrationType("new",false,"temporary")).toBe("temporary");
  expect(clubRegistrationType("new",true,"temporary")).toBe("association_member");
  expect(clubRegistrationType("staff",false,"temporary")).toBe("staff");
 });
 it("requires staff approval, never a membership category or payment", () => {
  const row={role:"staff",is_pending_approval:true};
  expect(isApplicationIncomplete(row)).toBe(false);
  expect(applicationStatus(row,{unpaidJoiningFees:1})).toBe("awaiting_approval");
 });
});
