import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, ExternalLink, FileImage, Monitor, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { fromExt } from "@/lib/supabase-ext";
import { buildClubPublicUrl } from "@/lib/club-public-url";
import { supabase } from "@/integrations/supabase/client";

/** Club setup: the member shown under "Urgent queries" on the court display page. */
function UrgentContact({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const term = q.trim();
  const key = ["court-display-contact", clubId];
  const { data: contact } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data: club, error } = await fromExt("clubs").select("court_display_contact_member_id").eq("id", clubId).maybeSingle();
      if (error) throw error;
      const id = club?.court_display_contact_member_id as string | null;
      if (!id) return null;
      const { data: m, error: e2 } = await fromExt("club_members").select("id, name, phone").eq("id", id).maybeSingle();
      if (e2) throw e2;
      return m as { id: string; name: string; phone: string | null } | null;
    },
  });
  const { data: found = [], isFetching } = useQuery({
    queryKey: ["court-display-contact-search", clubId, term],
    queryFn: async () => {
      const { data, error } = await fromExt("club_members").select("id, name, phone").eq("club_id", clubId).eq("status", "active").ilike("name", `%${term}%`).order("name").limit(8);
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; phone: string | null }[];
    },
    enabled: term.length >= 2,
  });
  const save = async (memberId: string | null) => {
    try {
      const { data, error } = await fromExt("clubs").update({ court_display_contact_member_id: memberId }).eq("id", clubId).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("You do not have permission to change this setting");
      setQ("");
      await qc.invalidateQueries({ queryKey: key });
      toast.success(memberId ? "Urgent contact saved" : "Urgent contact removed");
    } catch (e: any) { toast.error(e.message || "Could not save"); }
  };
  return (
    <div className="space-y-2 rounded-md border p-3">
      <Label htmlFor="court-display-contact" className="text-sm font-medium">Urgent queries contact</Label>
      <p className="text-xs text-muted-foreground">The member whose name and telephone number show at the top of the page as "Urgent queries: contact …". Anyone with the link can see them. Leave empty to show nothing.</p>
      {contact ? (
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 text-sm">{contact.name}{contact.phone ? <span className="text-muted-foreground"> · {contact.phone}</span> : <span className="text-destructive"> · no telephone number saved, so nothing shows</span>}</span>
          <Button size="sm" variant="outline" className="shrink-0" onClick={() => save(null)}>Remove</Button>
        </div>
      ) : <p className="text-xs text-muted-foreground">No contact chosen.</p>}
      <Input id="court-display-contact" placeholder={contact ? "Change: type a member's name" : "Type a member's name"} value={q} onChange={(e) => setQ(e.target.value)} />
      {term.length >= 2 && (
        <div className="max-h-40 overflow-y-auto rounded-md border">
          {isFetching && !found.length && <p className="p-2 text-xs text-muted-foreground">Searching…</p>}
          {!isFetching && !found.length && <p className="p-2 text-xs text-muted-foreground">No member found.</p>}
          {found.map((m) => (
            <button key={m.id} type="button" className="block w-full px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => save(m.id)}>
              {m.name}{m.phone ? <span className="text-muted-foreground"> · {m.phone}</span> : <span className="text-muted-foreground"> · no telephone number</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Admin card: create a view-only, full-screen "today's court schedule" link + QR for a club screen. */
export function CourtDisplayCard({ clubId, clubName }: { clubId: string; clubName: string; logoUrl?: string | null }) {
  const qc = useQueryClient();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const key = ["court-display-token", clubId];
  const { data: token, isLoading } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await fromExt("court_display_tokens").select("id, token")
        .eq("club_id", clubId).is("revoked_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data as { id: string; token: string } | null;
    },
  });

  const bookKey = ["court-qr-booking-setting", clubId];
  const { data: bookSetting } = useQuery({
    queryKey: bookKey,
    queryFn: async () => {
      const { data, error } = await fromExt("clubs").select("court_qr_booking_enabled, uses_gobook, external_booking_provider, subdomain").eq("id", clubId).maybeSingle();
      if (error) throw error;
      return data as { court_qr_booking_enabled: boolean; uses_gobook: boolean | null; external_booking_provider: string | null; subdomain: string | null } | null;
    },
  });
  const booksElsewhere = !!bookSetting && (!!bookSetting.uses_gobook || (!!bookSetting.external_booking_provider && bookSetting.external_booking_provider !== "none"));
  const setBooking = async (on: boolean) => {
    try {
      const { data, error } = await fromExt("clubs").update({ court_qr_booking_enabled: on }).eq("id", clubId).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("You do not have permission to change this setting");
      await qc.invalidateQueries({ queryKey: bookKey });
      toast.success(on ? "Members can now book from the court display page" : "Booking from the court display page switched off");
    } catch (e: any) { toast.error(e.message || "Could not save"); }
  };

  const create = async (replace: boolean) => {
    try {
      const { data: u } = await supabase.auth.getUser();
      if (replace && token) await fromExt("court_display_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", token.id);
      const { error } = await fromExt("court_display_tokens").insert({ club_id: clubId, created_by: u.user?.id ?? null });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: key });
      toast.success(replace ? "New link created — the old one no longer works" : "Display link created");
    } catch (e: any) { toast.error(e.message || "Could not create link"); }
  };

  const url = token ? `${window.location.origin}/courts-display/${token.token}` : "";
  const shortUrl = token && bookSetting?.subdomain ? buildClubPublicUrl(bookSetting.subdomain, "/courts") : "";
  const copyShort = async () => { await navigator.clipboard.writeText(shortUrl); toast.success("Short link copied"); };
  const copy = async () => { await navigator.clipboard.writeText(url); toast.success("Link copied"); };
  const downloadPng = async () => {
    const svg = svgRef.current; if (!svg) return;
    const blobUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
    const img = new Image();
    await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = blobUrl; });
    const c = document.createElement("canvas"); c.width = c.height = 1024;
    const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 1024, 1024); ctx.drawImage(img, 0, 0, 1024, 1024);
    URL.revokeObjectURL(blobUrl);
    const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = `${clubName}-court-display-qr.png`; a.click();
  };

  return (
    <Card className="p-4 space-y-3">
      <div>
        <h3 className="font-semibold text-sm flex items-center gap-2"><Monitor className="w-4 h-4" /> Court display screen</h3>
        <p className="text-xs text-muted-foreground">A full-screen schedule of today's court bookings for a TV or screen at the club. It refreshes automatically and is view-only unless you switch on bookings below.</p>
      </div>
      <div className="flex items-start gap-3 rounded-md border p-3">
        <Switch id="court-qr-booking-switch" checked={!!bookSetting?.court_qr_booking_enabled} disabled={!bookSetting} onCheckedChange={setBooking} />
        <div className="min-w-0 space-y-1">
          <Label htmlFor="court-qr-booking-switch" className="text-sm font-medium">Members can make a booking from this page</Label>
          <p className="text-xs text-muted-foreground">Adds a "Make a booking" button. A member logs in with his member number and the last four digits of his cell number as the password, then books or cancels his own courts. That login opens court bookings only, and his normal booking rules and account apply.</p>
          {booksElsewhere && <p className="text-xs text-destructive">This club still books its courts through another booking system, so the button stays hidden until bookings move to SquashHub.</p>}
        </div>
      </div>
      <UrgentContact clubId={clubId} />
      {isLoading ? null : !token ? (
        <Button size="sm" onClick={() => create(false)}>Create display link & QR code</Button>
      ) : (
        <div className="flex flex-col sm:flex-row gap-4 items-start">
          <div className="rounded-lg border bg-white p-3"><QRCodeSVG ref={svgRef} value={url} size={150} fgColor="#1E3A5F" level="M" /></div>
          <div className="flex-1 space-y-2 min-w-0">
            {shortUrl && (
              <div className="space-y-1 rounded-md border border-accent/60 bg-accent/10 p-2">
                <p className="text-xs font-semibold">Short link for members</p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 break-all text-sm font-semibold">{shortUrl.replace(/^https?:\/\//, "")}</code>
                  <Button size="sm" className="gap-1.5" onClick={copyShort}><Copy className="w-3.5 h-3.5" /> Copy short link</Button>
                </div>
                <p className="text-xs text-muted-foreground">Members can save this on their phone. It always opens the club's current court page, so anyone who knows the address can see today's bookings; booking still needs the member login.</p>
              </div>
            )}
            <code className="block text-[11px] break-all rounded-md border bg-muted/40 px-2 py-1.5">{url}</code>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => window.open(url, "_blank")}><ExternalLink className="w-3.5 h-3.5" /> Open display</Button>
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={copy}><Copy className="w-3.5 h-3.5" /> Copy link</Button>
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={downloadPng}><FileImage className="w-3.5 h-3.5" /> QR PNG</Button>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => create(true)}><RefreshCw className="w-3.5 h-3.5" /> New link (disable old)</Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
