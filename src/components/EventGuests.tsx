import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useClubCurrency } from "@/hooks/use-currency";

/** A player from another club added to an event. `guestId` is set once saved. */
export interface EventGuestPlayer {
  memberId: string; name: string; clubName: string; guestId?: string;
  /** Set for a visitor typed in by the organiser who is not on SquashHub yet; saved with the event. */
  contact?: { phone: string; email: string };
  /** Who carries this player's light fees. Empty means the organiser. */
  paidByMemberId?: string | null;
  paidByName?: string | null;
}

export const NEW_GUEST_PREFIX = "new:";

/** What stops a typed-in visitor from being added, or "" when the details are complete. */
export function newGuestProblem(name: string, phone: string, email: string): string {
  if (name.trim().length < 2) return "Please give the visitor's name";
  const digits = phone.replace(/[^0-9]/g, "");
  const mail = email.trim();
  if (!digits && !mail) return "Please give a cell number or an email address";
  if (digits && (digits.length < 7 || digits.length > 15)) return "That cell number does not look right";
  if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return "That email address does not look right";
  return "";
}

const rpc = (name: string, args: Record<string, unknown>) => (supabase.rpc as any)(name, args);
const fromExt = (table: string) => (supabase as any).from(table);

export async function loadEventGuests(eventId: string): Promise<EventGuestPlayer[]> {
  const { data, error } = await fromExt("club_event_guests")
    .select("id, guest_member_id, guest_name, home_club_name, paid_by_member_id, paid_by_name")
    .eq("event_id", eventId)
    .order("guest_name");
  if (error) throw error;
  return ((data || []) as any[]).map((g) => ({
    guestId: g.id, memberId: g.guest_member_id, name: g.guest_name, clubName: g.home_club_name,
    paidByMemberId: g.paid_by_member_id || null, paidByName: g.paid_by_name || null,
  }));
}

/** Makes the saved list match what the organiser chose. Returns the names that could not be added. */
export async function syncEventGuests(eventId: string, wanted: EventGuestPlayer[]): Promise<string[]> {
  const saved = await loadEventGuests(eventId);
  const wantedIds = new Set(wanted.map((g) => g.memberId));
  const savedById = new Map(saved.map((g) => [g.memberId, g]));
  const failed: string[] = [];
  for (const g of saved) {
    if (!wantedIds.has(g.memberId) && g.guestId) await rpc("event_guest_remove", { _guest_id: g.guestId });
  }
  for (const g of wanted) {
    const was = savedById.get(g.memberId);
    let guestId = was?.guestId;
    if (!guestId) {
      const { data, error } = g.contact
        ? await rpc("event_guest_add_new", { _event_id: eventId, _name: g.name, _phone: g.contact.phone, _email: g.contact.email })
        : await rpc("event_guest_add", { _event_id: eventId, _member_id: g.memberId });
      if (error || !data?.guest_id) { failed.push(g.name); continue; }
      guestId = data.guest_id as string;
    }
    const wantPayer = g.paidByMemberId || null;
    if (wantPayer !== (was?.paidByMemberId || null)) {
      const { error } = await rpc("event_guest_set_payer", { _guest_id: guestId, _member_id: wantPayer });
      if (error) failed.push(`${g.name} (who pays)`);
    }
  }
  return failed;
}

/** Create/Edit Event: switch plus name search over players registered at other clubs. */
export function EventGuestPicker({ clubId, guests, invitedMemberGuests = [], payerOptions = [], onChange, onRemoveInvitedMember }: {
  clubId: string | null;
  guests: EventGuestPlayer[];
  /** Visitor-type members already invited through the host club's ordinary member list. */
  invitedMemberGuests?: EventGuestPlayer[];
  /** The event's invited members: any of them can be chosen to carry a visiting player's light fees. */
  payerOptions?: Array<{ memberId: string; name: string }>;
  onChange: (next: EventGuestPlayer[]) => void;
  onRemoveInvitedMember?: (memberId: string) => void;
}) {
  const [enabled, setEnabled] = useState(guests.length > 0 || invitedMemberGuests.length > 0);
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newError, setNewError] = useState("");

  function addNewVisitor() {
    const problem = newGuestProblem(newName, newPhone, newEmail);
    if (problem) { setNewError(problem); return; }
    const id = `${NEW_GUEST_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    onChange([...guests, { memberId: id, name: newName.trim().replace(/\s+/g, " "), clubName: "Visitor", contact: { phone: newPhone.trim(), email: newEmail.trim() } }]);
    setNewName(""); setNewPhone(""); setNewEmail(""); setNewError(""); setAdding(false);
  }
  /** Invited members first, then the other visiting players already saved on this event. */
  const payersFor = (g: EventGuestPlayer) => [
    ...payerOptions.filter((o) => o.memberId !== g.memberId),
    ...guests.filter((o) => o.memberId !== g.memberId && !o.memberId.startsWith(NEW_GUEST_PREFIX)
      && !payerOptions.some((m) => m.memberId === o.memberId)).map((o) => ({ memberId: o.memberId, name: `${o.name} – ${o.clubName}` })),
  ];

  useEffect(() => { if (guests.length > 0 || invitedMemberGuests.length > 0) setEnabled(true); }, [guests.length, invitedMemberGuests.length]);
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const { data: results = [], isFetching, error } = useQuery({
    queryKey: ["event-guest-search", clubId, query],
    queryFn: async () => {
      const { data, error } = await rpc("event_guest_search", { _club_id: clubId, _q: query });
      if (error) throw error;
      return (data || []) as Array<{ member_id: string; name: string; club_name: string }>;
    },
    enabled: enabled && !!clubId && query.length >= 3,
  });

  const chosen = useMemo(() => new Set(guests.map((g) => g.memberId)), [guests]);
  const open = results.filter((r) => !chosen.has(r.member_id));
  const selectedVisitors = [...guests, ...invitedMemberGuests.filter((m) => !chosen.has(m.memberId))];

  return (
    <div className="rounded-lg border border-border p-3 space-y-2" data-testid="event-guest-picker">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label htmlFor="event-guests-switch" className="text-xs font-medium">Include players from other clubs</Label>
          <p className="text-[11px] text-muted-foreground">
            Players registered at another club, or a visitor you add by name. Their share of the court lights goes onto the organiser's account unless you choose another player to pay.
          </p>
        </div>
        <Switch
          id="event-guests-switch"
          checked={enabled}
          onCheckedChange={(v) => { setEnabled(v); if (!v) setText(""); }}
        />
      </div>

      {enabled && (
        <>
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type a name (at least 3 letters)…"
            aria-label="Search players from other clubs"
            className="h-7 text-xs"
          />
          {query.length >= 3 && (
            <div className="max-h-40 overflow-y-auto rounded-md border border-border p-1 space-y-0.5">
              {error ? (
                <p className="text-[11px] text-destructive p-2">{(error as any)?.message || "Could not search"}</p>
              ) : isFetching ? (
                <p className="text-[11px] text-muted-foreground p-2">Searching…</p>
              ) : open.length === 0 ? (
                <p className="text-[11px] text-muted-foreground p-2">
                  Nobody at another club matches "{query}". Use "Add a visitor who is not on SquashHub" below.
                </p>
              ) : (
                open.map((r) => (
                  <button
                    key={r.member_id}
                    type="button"
                    className="w-full text-left rounded-md px-2 py-1.5 text-xs hover:bg-accent/50"
                    onClick={() => { onChange([...guests, { memberId: r.member_id, name: r.name, clubName: r.club_name }]); setText(""); }}
                  >
                    <span className="font-medium">{r.name}</span>
                    <span className="text-muted-foreground"> – {r.club_name}</span>
                  </button>
                ))
              )}
            </div>
          )}
          {adding ? (
            <div className="rounded-md border border-border p-2 space-y-1.5" data-testid="event-guest-new">
              <p className="text-[11px] font-medium">Visitor who is not on SquashHub</p>
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name and surname" aria-label="Visitor's name" maxLength={80} className="h-7 text-xs" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <Input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="Cell number" aria-label="Visitor's cell number" inputMode="tel" maxLength={20} className="h-7 text-xs" />
                <Input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Email address" aria-label="Visitor's email address" type="email" maxLength={254} className="h-7 text-xs" />
              </div>
              {newError && <p className="text-[11px] text-destructive">{newError}</p>}
              <div className="flex gap-2">
                <Button type="button" size="sm" className="h-7 text-xs" onClick={addNewVisitor}>Add visitor</Button>
                <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setAdding(false); setNewError(""); }}>Cancel</Button>
              </div>
              <p className="text-[11px] text-muted-foreground">He shares in the light fees like any other player and can pay from a payment link. He is on this event only: not a club member or visitor, no member number, no login.</p>
            </div>
          ) : (
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setAdding(true)}>
              Add a visitor who is not on SquashHub
            </Button>
          )}
        </>
      )}
      {selectedVisitors.length > 0 && (
        <div className="space-y-1" data-testid="event-guest-selected-list">
          <p className="text-[11px] text-muted-foreground">Visiting players ({selectedVisitors.length})</p>
          {selectedVisitors.map((g) => (
            <div key={g.memberId} className="flex items-center justify-between gap-2 rounded-md bg-accent/50 px-2 py-1 text-xs">
              <span className="min-w-0 break-words">
                <span className="font-medium">{g.name}</span>
                <span className="text-muted-foreground"> – {g.clubName}</span>
                {chosen.has(g.memberId) && (
                  <label className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                    Light fees paid by
                    <select
                      aria-label={`Who pays the light fees for ${g.name}`}
                      value={g.paidByMemberId || ""}
                      onChange={(e) => {
                        const opt = payersFor(g).find((o) => o.memberId === e.target.value);
                        onChange(guests.map((x) => x.memberId === g.memberId ? { ...x, paidByMemberId: opt?.memberId || null, paidByName: opt?.name || null } : x));
                      }}
                      className="h-6 max-w-[11rem] rounded-md border border-input bg-background px-1 text-[11px] text-foreground"
                    >
                      <option value="">Organiser</option>
                      {g.paidByMemberId && !payersFor(g).some((o) => o.memberId === g.paidByMemberId) && (
                        <option value={g.paidByMemberId}>{g.paidByName || "Chosen player"}</option>
                      )}
                      {payersFor(g).map((o) => <option key={o.memberId} value={o.memberId}>{o.name}</option>)}
                    </select>
                  </label>
                )}
              </span>
              <button
                type="button"
                aria-label={`Remove ${g.name}`}
                className="shrink-0 rounded p-0.5 hover:bg-background"
                onClick={() => chosen.has(g.memberId)
                  ? onChange(guests.filter((x) => x.memberId !== g.memberId))
                  : onRemoveInvitedMember?.(g.memberId)}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {!enabled && <p className="text-[11px] text-muted-foreground">Search is off. These players stay selected unless you remove them.</p>}
        </div>
      )}
    </div>
  );
}

interface GuestInviteRow { guest_id: string; name: string; club_name: string; has_email: boolean; status: string | null; invited_at: string | null }
interface GuestInviteStatus { instance_id: string | null; instance_date: string | null; guests: GuestInviteRow[] }

/** What the organiser reads next to a visiting player for the next event day. */
export function guestReplyLabel(g?: Pick<GuestInviteRow, "has_email" | "status" | "invited_at"> | null): string {
  if (!g) return "";
  if (g.status === "confirmed") return "Confirmed";
  if (g.status === "declined") return "Declined";
  if (!g.has_email) return "No email address";
  return g.invited_at ? "Invited, no reply" : "Not invited yet";
}

interface GuestShareRow { id: string; guest_name: string; home_club_name: string; occurrence_date: string; amount: number }

/** Event page: who is visiting, and (organiser and club admins only) each visiting player's light fees. */
export function EventVisitingPlayers({ eventId }: { eventId: string | undefined }) {
  const { format: fmtMoney } = useClubCurrency();
  const money = (n: number) => fmtMoney(n, 2);

  const { data: guests = [] } = useQuery({
    queryKey: ["event-guests", eventId],
    queryFn: () => loadEventGuests(eventId as string),
    enabled: !!eventId,
  });
  // Row-level rules return rows only to the organiser and club admins.
  const { data: shares = [] } = useQuery({
    queryKey: ["event-guest-light-fees", eventId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_event_light_guest_shares")
        .select("id, guest_name, home_club_name, occurrence_date, amount")
        .eq("event_id", eventId)
        .order("occurrence_date")
        .order("guest_name");
      if (error) throw error;
      return (data || []) as GuestShareRow[];
    },
    enabled: !!eventId,
  });

  // Only the organiser, club admins and Events permission holders get an answer here.
  const queryClient = useQueryClient();
  const [sending, setSending] = useState<"" | "send" | "test">("");
  const { data: invite } = useQuery({
    queryKey: ["event-guest-invite-status", eventId],
    queryFn: async () => {
      const { data, error } = await rpc("event_guest_invite_status", { _event_id: eventId });
      if (error) return null;
      return data as GuestInviteStatus;
    },
    enabled: !!eventId && guests.length > 0,
  });
  const replyOf = (guestId?: string) => invite?.guests.find((g) => g.guest_id === guestId);
  const toInvite = (invite?.guests || []).filter((g) => g.has_email && !g.invited_at && g.status !== "confirmed" && g.status !== "declined").length;
  const toRemind = (invite?.guests || []).filter((g) => g.has_email && g.invited_at && g.status === "invited").length;

  async function sendInvites(mode: "send" | "test", resend = false) {
    setSending(mode);
    try {
      const { data, error } = await supabase.functions.invoke("event-guest-invite", { body: { event_id: eventId, test: mode === "test", resend } });
      if (error || (data as any)?.error) throw new Error((data as any)?.error || "The invitations could not be sent");
      if (mode === "test") toast.success("A test copy was sent to your own email address.");
      else {
        const r = data as { sent: number; no_email: number; failed: number };
        toast.success(`${r.sent} invitation${r.sent === 1 ? "" : "s"} sent.${r.no_email ? ` ${r.no_email} without an email address.` : ""}${r.failed ? ` ${r.failed} could not be sent.` : ""}`);
      }
      queryClient.invalidateQueries({ queryKey: ["event-guest-invite-status", eventId] });
    } catch (e: any) {
      toast.error(e?.message || "The invitations could not be sent");
    } finally {
      setSending("");
    }
  }

  const totals = useMemo(() => {
    const map = new Map<string, { name: string; club: string; total: number }>();
    for (const s of shares) {
      const key = `${s.guest_name}|${s.home_club_name}`;
      const cur = map.get(key) || { name: s.guest_name, club: s.home_club_name, total: 0 };
      cur.total += Number(s.amount) || 0;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [shares]);

  if (guests.length === 0 && shares.length === 0) return null;

  return (
    <>
      {guests.length > 0 && (
        <Card className="p-4" data-testid="event-visiting-players">
          <p className="text-sm font-semibold font-heading">Visiting players</p>
          <ul className="mt-2 space-y-1">
            {guests.map((g) => (
              <li key={g.memberId} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 break-words">
                  {g.name} <span className="text-muted-foreground">– {g.clubName}</span>
                  {g.paidByName ? <span className="text-muted-foreground"> · light fees paid by {g.paidByName}</span> : null}
                </span>
                {invite?.instance_id ? (
                  <span className="shrink-0 text-[11px] text-muted-foreground" data-testid="event-guest-reply">{guestReplyLabel(replyOf(g.guestId))}</span>
                ) : null}
              </li>
            ))}
          </ul>
          {invite?.instance_id && invite.instance_date ? (
            <div className="mt-3 space-y-2 border-t pt-3" data-testid="event-guest-invite">
              <p className="text-[11px] text-muted-foreground">
                Replies shown are for {format(new Date(`${invite.instance_date}T12:00:00`), "EEE d MMM yyyy")}. The email has an Accept / Decline button that needs no login.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={!!sending || toInvite === 0} onClick={() => sendInvites("send")}>
                  {toInvite > 0 ? `Email invitation to ${toInvite} visiting player${toInvite === 1 ? "" : "s"}` : "Invitations sent"}
                </Button>
                {toRemind > 0 ? (
                  <Button size="sm" variant="outline" disabled={!!sending} onClick={() => sendInvites("send", true)}>
                    Send again to {toRemind} without a reply
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" disabled={!!sending} onClick={() => sendInvites("test")}>Send a test copy to me</Button>
              </div>
            </div>
          ) : null}
        </Card>
      )}
      {shares.length > 0 && (
        <Card className="p-4" data-testid="event-visiting-light-fees">
          <p className="text-sm font-semibold font-heading">Visiting players' light fees</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Charged to the organiser's member account. Use this list to collect from each player.</p>
          <div className="mt-2 divide-y">
            {shares.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                <span className="min-w-0 break-words">
                  {format(new Date(`${s.occurrence_date}T12:00:00`), "EEE d MMM yyyy")} · {s.guest_name}{" "}
                  <span className="text-muted-foreground">– {s.home_club_name}</span>
                </span>
                <span className="shrink-0 font-medium">{money(Number(s.amount) || 0)}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 rounded-lg bg-muted/50 p-2 space-y-1">
            <p className="text-[11px] font-medium">Total per player</p>
            {totals.map((t) => (
              <div key={`${t.name}|${t.club}`} className="flex items-center justify-between gap-2 text-xs">
                <span>{t.name} <span className="text-muted-foreground">– {t.club}</span></span>
                <span className="font-medium">{money(t.total)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
