import { DRAFT_AGM_LABEL } from "./minutes";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Email that circulates draft AGM minutes. It never calls them approved and carries no raw link (the action button adds it). */
export function draftMinutesEmail(input: { clubName: string; heading: string }): { subject: string; body: string } {
  const heading = input.heading.trim() || "Minutes of the Annual General Meeting";
  return {
    subject: `Draft: ${heading}`,
    body: `<p>Dear {{name}},</p><p>The <strong>draft</strong> ${esc(heading.charAt(0).toLowerCase() + heading.slice(1))} of ${esc(input.clubName)} are now available under Meeting minutes in the club's documents.</p><p><strong>${esc(DRAFT_AGM_LABEL)}.</strong> Please let the Secretary know of any corrections before then.</p>`,
  };
}
