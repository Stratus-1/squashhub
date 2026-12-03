import { describe, expect, it } from "vitest";
import { familyClubLink, familyWhatsApp } from "../../supabase/functions/_shared/junior-family-message";

const kid = (name: string, clubName: string | null = null, clubSubdomain: string | null = null) => ({ name, clubName, clubSubdomain });

describe("junior family invitation", () => {
  it("links to the family's club only when the listed children share one club", () => {
    expect(familyClubLink([kid("A B", "Polokwane Squash Club", "psc8"), kid("C B")]).url).toBe("https://psc8.squashhub.co.za");
    expect(familyClubLink([kid("A B", "Polokwane Squash Club", "psc8"), kid("C B", "Tzaneen Squash Club", "tsc3")]).url).toBe("https://squashhub.co.za");
    expect(familyClubLink([kid("A B")]).url).toBe("https://squashhub.co.za");
  });
  it("keeps the WhatsApp text on one line and inside the notice's size limit", () => {
    const text = familyWhatsApp({ orgName: "Limpopo Junior Squash", parentName: "Divan & Tharina van den Heever", parentEmail: "parent@example.com",
      children: [kid("Caria van den Heever"), kid("Aurora Skye van den Heever")], link: `https://squashhub.co.za/junior-family/${"a".repeat(48)}`,
      validUntil: "2 January 2027", leader: { name: "Vian Crafford", email: "leader@example.com", phone: "083 000 0000" } });
    expect(text).not.toMatch(/[\n\t]/);
    expect(text.length).toBeLessThan(800); // template frame + link stay under WhatsApp's 1024
  });
});
