// Wording of the junior family-link invitation (email + WhatsApp). Pure: no sending, no database.
// The WhatsApp text fills the approved `club_notice` template's message variable, which allows no line breaks.

export type FamilyContact = { name: string; email: string; phone: string };

export type FamilyMessageInput = {
  orgName: string;
  parentName: string | null;
  parentEmail: string | null;
  children: { name: string; clubName: string | null; clubSubdomain: string | null }[];
  link: string;
  validUntil: string; // e.g. "2 January 2027"
  leader: FamilyContact;
  assistant?: FamilyContact | null;
};

const list = (names: string[]) => names.length <= 1 ? (names[0] ?? "your child") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
const firstNames = (children: { name: string }[]) => children.map((c) => c.name.trim().split(/\s+/)[0]).filter(Boolean);

/** The family's own club address when every child already listed at a club shares one club; otherwise SquashHub itself. */
export function familyClubLink(children: FamilyMessageInput["children"]): { url: string; label: string; clubName: string | null } {
  const clubs = new Map<string, string>();
  for (const c of children) if (c.clubSubdomain && c.clubName) clubs.set(c.clubSubdomain, c.clubName);
  if (clubs.size === 1) {
    const [sub, name] = [...clubs.entries()][0];
    if (/^[a-z0-9-]+$/.test(sub)) return { url: `https://${sub}.squashhub.co.za`, label: `Open ${name} on SquashHub`, clubName: name };
  }
  return { url: "https://squashhub.co.za", label: "Open SquashHub", clubName: null };
}

export function familyEmail(m: FamilyMessageInput) {
  const names = firstNames(m.children), club = familyClubLink(m.children);
  const listed = m.children.filter((c) => c.clubName).map((c) => `${c.name.trim().split(/\s+/)[0]} is already listed at ${c.clubName}.`);
  const body = [
    `${m.orgName} has ${list(names)} on its junior list.`,
    `From 2027 all ${m.orgName} tournaments and entries will be run on SquashHub. Each player registers under their own club or school, and that club is linked to ${m.orgName} for the tournaments.` + (listed.length ? ` ${listed.join(" ")}` : ""),
    [
      "To finish the registration, please open your private family link with the button below. What you will do there:",
      "1. Fill in your own details as parent or guardian: name, cell number, email and home address.",
      "2. Complete each player: first name and surname, boy or girl, date of birth and club or school. The age group is worked out from the date of birth, so please make sure it is correct.",
      "3. Give your consent as parent or guardian.",
      "4. Create your parent login with your own email, so you can see all your children in one place.",
      "5. If a child has their own email address, you can give them their own login. You stay on record as the parent.",
    ].join("\n"),
    `This link is private to your family; please do not forward it. It stays valid until ${m.validUntil}.`,
    `${club.clubName ? `${club.clubName} has its own SquashHub address: ${club.url}\nThe button above opens on that address. Please keep it: it is where you and your children log in from now on.` : `SquashHub: ${club.url}`}`,
    [
      `Questions? Please contact your ${m.orgName} leader:`,
      m.leader.name,
      `Email: ${m.leader.email}`,
      `Cell / WhatsApp: ${m.leader.phone}`,
      ...(m.assistant ? [
        "",
        "Administration assistance:",
        m.assistant.name,
        `Email: ${m.assistant.email}`,
        `Cell / WhatsApp: ${m.assistant.phone}`,
      ] : []),
    ].join("\n"),
    "For help with the SquashHub page itself: support@squashhub.co.za or WhatsApp 083 375 9003.",
    ["Kind regards,", m.leader.name, m.orgName, "via SquashHub"].join("\n"),
  ].join("\n\n");
  return {
    subject: `Finish ${list(names)}'s junior squash registration`,
    recipientName: (m.parentName ?? "").trim() || "parent or guardian",
    body, url: m.link, ctaLabel: "Complete the registration", ctaAfterParagraph: 2, secondaryUrl: club.url, secondaryLabel: club.label,
  };
}

/** One line (no breaks) for the approved WhatsApp notice; the private link goes in the template's own link line. */
export function familyWhatsApp(m: FamilyMessageInput): string {
  const names = firstNames(m.children);
  return [
    `Dear ${(m.parentName ?? "").trim() || "parent or guardian"}, we have ${list(names)} on our junior list.`,
    `From 2027 all ${m.orgName} tournaments run on SquashHub: each player registers under their own club or school, which is linked to ${m.orgName}.`,
    `Please open your private family link below, complete each player's details and date of birth, choose the club or school and give your consent. It takes about 3 minutes.`,
    m.parentEmail ? `The same link was emailed to ${m.parentEmail} (check spam if you cannot find it).` : "",
    `Questions: ${m.leader.name}, ${m.leader.phone}, ${m.leader.email}.`,
    ...(m.assistant ? [`Administration assistance: ${m.assistant.name}, ${m.assistant.phone}, ${m.assistant.email}.`] : []),
  ].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}
