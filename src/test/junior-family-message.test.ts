import { describe, expect, it } from "vitest";
import { familyClubLink, familyEmail, familyWhatsApp } from "../../supabase/functions/_shared/junior-family-message";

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
  it("adds the optional administration contact to email and WhatsApp", () => {
    const input = { orgName: "Limpopo Junior Squash", parentName: "A Parent", parentEmail: "parent@example.com",
      children: [kid("A Child")], link: `https://squashhub.co.za/junior-family/${"a".repeat(48)}`,
      validUntil: "2 January 2027", leader: { name: "Vian Crafford", email: "leader@example.com", phone: "083 000 0000" },
      assistant: { name: "Tharina van den Heever", email: "admin@example.com", phone: "079 000 0000" } };
    const email = familyEmail(input);
    const whatsapp = familyWhatsApp(input);
    expect(email.body).toContain("Administration assistance:\nTharina van den Heever\nEmail: admin@example.com\nCell / WhatsApp: 079 000 0000");
    expect(whatsapp).toContain("Administration assistance: Tharina van den Heever, 079 000 0000, admin@example.com.");
    expect(whatsapp.length).toBeLessThan(800);
    expect(familyEmail({ ...input, assistant: null }).body).not.toContain("Administration assistance:");
  });
});
