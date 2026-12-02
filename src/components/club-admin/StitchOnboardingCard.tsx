import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Landmark, Upload, FileText, X, Loader2, CheckCircle2, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { useClubConstitution } from "@/hooks/use-constitution-summary";

type Slot = {
  key: string;
  label: string;
  multi?: boolean;
};

const SLOTS: Slot[] = [
  { key: "constitution", label: "Grondwet van Klub/Club Constitution (signed)" },
  { key: "board_ids", label: "ID of all Board Members", multi: true },
  { key: "bank_proof", label: "Proof of Bank Account" },
  { key: "address_proof", label: "Proof of Address of Main Member" },
];

type Uploaded = { path: string; filename: string; label: string; slotKey?: string; /** Taken from the club document library. */ fromDocumentId?: string };

export default function StitchOnboardingCard({
  clubId,
  clubName,
  clubSubdomain,
  defaultEmail,
  defaultCell,
  defaultContactName,
  defaultBoardMembers,
}: {
  clubId: string;
  clubName: string;
  clubSubdomain: string | null;
  defaultEmail?: string | null;
  defaultCell?: string | null;
  defaultContactName?: string | null;
  defaultBoardMembers?: string[];
}) {
  const [uploads, setUploads] = useState<Record<string, Uploaded[]>>({});
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [contactName, setContactName] = useState(defaultContactName || "");
  const [contactEmail, setContactEmail] = useState(defaultEmail || "");
  const [contactCell, setContactCell] = useState(defaultCell || "");
  const [boardMembers, setBoardMembers] = useState<string>(
    Array.isArray(defaultBoardMembers) ? defaultBoardMembers.join("\n") : "",
  );
  const clubUrl = useMemo(() => {
    if (clubSubdomain) return `https://${clubSubdomain}.squashhub.co.za`;
    return `https://squashhub.co.za/c/${clubId}`;
  }, [clubSubdomain, clubId]);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(true);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [sent, setSent] = useState<{ cc: string[] } | null>(null);
  const [expanded, setExpanded] = useState(false);

  // Prefill from club defaults when they arrive async (only if the user hasn't typed anything yet)
  useEffect(() => {
    if (!contactName && defaultContactName) setContactName(defaultContactName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultContactName]);
  useEffect(() => {
    if (!contactEmail && defaultEmail) setContactEmail(defaultEmail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultEmail]);
  useEffect(() => {
    if (!contactCell && defaultCell) setContactCell(defaultCell);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultCell]);
  useEffect(() => {
    if (!boardMembers.trim() && Array.isArray(defaultBoardMembers) && defaultBoardMembers.length) {
      setBoardMembers(defaultBoardMembers.join("\n"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultBoardMembers]);

  // Load any existing draft for this club
  useEffect(() => {
    (async () => {
      try {
        const { data } = await fromExt("stitch_onboarding_drafts")
          .select("*")
          .eq("club_id", clubId)
          .maybeSingle();
        if (data) {
          if (data.contact_name) setContactName(data.contact_name);
          if (data.contact_email) setContactEmail(data.contact_email);
          if (data.contact_cell) setContactCell(data.contact_cell);
          if (Array.isArray(data.board_members) && data.board_members.length) setBoardMembers((data.board_members as string[]).join("\n"));
          if (Array.isArray(data.files) && data.files.length) {
            const grouped: Record<string, Uploaded[]> = {};
            for (const f of data.files as Uploaded[]) {
              const key = f.slotKey || SLOTS.find((s) => s.label === f.label)?.key || "constitution";
              (grouped[key] ||= []).push({ ...f, slotKey: key });
            }
            setUploads(grouped);
          }
          if (data.submitted_at) setSent({ cc: [data.contact_email, "admin@stratsol.co.za"].filter(Boolean) as string[] });
          if (data.updated_at) setDraftSavedAt(data.updated_at);
          if (data.contact_email || (Array.isArray(data.files) && data.files.length)) setExpanded(true);
        }
      } catch (e) {
        console.warn("load draft", e);
      } finally {
        setLoadingDraft(false);
      }
    })();
  }, [clubId]);

  const allRequiredUploaded = SLOTS.every((s) => (uploads[s.key]?.length || 0) > 0);
  const canSubmit = allRequiredUploaded && contactEmail.includes("@") && contactCell.trim().length >= 6;

  const collectPayload = () => {
    const files = SLOTS.flatMap((s) =>
      (uploads[s.key] || []).map((f) => ({ ...f, slotKey: s.key, label: s.label }))
    );
    const board = boardMembers
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      club_id: clubId,
      contact_name: contactName.trim() || null,
      contact_email: contactEmail.trim(),
      contact_cell: contactCell.trim(),
      club_url: clubUrl,
      board_members: board,
      files,
    };
  };

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    try {
      const p = collectPayload();
      const { error } = await fromExt("stitch_onboarding_drafts").upsert(
        {
          club_id: p.club_id,
          contact_name: p.contact_name,
          contact_email: p.contact_email || null,
          contact_cell: p.contact_cell || null,
          club_url: p.club_url,
          board_members: p.board_members,
          files: p.files,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "club_id" },
      );
      if (error) throw error;
      setDraftSavedAt(new Date().toISOString());
      toast.success("Draft saved. Come back any time to finish and send.");
    } catch (err: any) {
      toast.error(err.message || "Failed to save draft");
    } finally {
      setSavingDraft(false);
    }
  };

  const handleUpload = async (slot: Slot, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingKey(slot.key);
    try {
      const results: Uploaded[] = [];
      for (const file of Array.from(files)) {
        if (file.size > 10 * 1024 * 1024) {
          toast.error(`${file.name} is larger than 10MB`);
          continue;
        }
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "_");
        const path = `${clubId}/${slot.key}/${Date.now()}_${safeName}`;
        const { error } = await supabase.storage
          .from("stitch-onboarding")
          .upload(path, file, { upsert: false, contentType: file.type || undefined });
        if (error) {
          toast.error(`Upload failed: ${error.message}`);
          continue;
        }
        results.push({ path, filename: file.name, label: slot.label, slotKey: slot.key });
      }
      setUploads((prev) => ({
        ...prev,
        [slot.key]: slot.multi ? [...(prev[slot.key] || []), ...results] : results,
      }));
    } finally {
      setUploadingKey(null);
    }
  };

  // The constitution lives once, under Documents; the application takes a copy from there.
  const { data: constitution } = useClubConstitution(clubId);
  const libraryConstitution = constitution?.latest ?? null;
  const [attachingConstitution, setAttachingConstitution] = useState(false);
  const attachLibraryConstitution = async () => {
    if (!libraryConstitution || attachingConstitution) return;
    setAttachingConstitution(true);
    try {
      const { data: blob, error: dlErr } = await supabase.storage.from("club-documents").download(libraryConstitution.file_path);
      if (dlErr || !blob) throw new Error("Could not open the constitution under Documents");
      if (blob.size > 10 * 1024 * 1024) throw new Error("The constitution under Documents is larger than 10MB");
      const slot = SLOTS[0];
      const safeName = (libraryConstitution.file_name || "constitution").replace(/[^a-zA-Z0-9._-]+/g, "_");
      const path = `${clubId}/${slot.key}/${Date.now()}_${safeName}`;
      const { error } = await supabase.storage.from("stitch-onboarding")
        .upload(path, blob, { upsert: false, contentType: libraryConstitution.mime_type || blob.type || undefined });
      if (error) throw new Error(error.message);
      const old = uploads[slot.key] || [];
      if (old.length) await supabase.storage.from("stitch-onboarding").remove(old.map((f) => f.path)).catch(() => null);
      setUploads((prev) => ({
        ...prev,
        [slot.key]: [{ path, filename: libraryConstitution.file_name, label: slot.label, slotKey: slot.key, fromDocumentId: libraryConstitution.id }],
      }));
    } catch (err: any) {
      toast.error(err?.message || "Could not use the constitution under Documents");
    } finally {
      setAttachingConstitution(false);
    }
  };
  // First time the form is open with no constitution attached: take the one under Documents.
  const constitutionAttached = (uploads.constitution?.length || 0) > 0;
  useEffect(() => {
    if (expanded && !sent && !loadingDraft && !constitutionAttached && libraryConstitution) void attachLibraryConstitution();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, sent, loadingDraft, constitutionAttached, libraryConstitution?.id]);

  const handleRemove = async (slotKey: string, path: string) => {
    await supabase.storage.from("stitch-onboarding").remove([path]);
    setUploads((prev) => ({
      ...prev,
      [slotKey]: (prev[slotKey] || []).filter((f) => f.path !== path),
    }));
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const payload = collectPayload();
      // Persist as draft first so nothing is lost if the send fails.
      await fromExt("stitch_onboarding_drafts").upsert(
        {
          club_id: payload.club_id,
          contact_name: payload.contact_name,
          contact_email: payload.contact_email,
          contact_cell: payload.contact_cell,
          club_url: payload.club_url,
          board_members: payload.board_members,
          files: payload.files,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "club_id" },
      );

      const { data, error } = await supabase.functions.invoke("stitch-onboarding-submit", {
        body: payload,
      });
      if (error) throw new Error(error.message);
      if ((data as any)?.error) throw new Error((data as any).error);
      const cc = ((data as any)?.cc as string[]) || [contactEmail.trim(), "admin@stratsol.co.za"];
      setSent({ cc });
      toast.success("Application sent to Stitch. Copies sent to you and admin@stratsol.co.za.");
    } catch (err: any) {
      toast.error(err.message || "Failed to send application");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="p-4 space-y-3 border-sky-500/30">
      <div className="flex items-start gap-2">
        <Landmark className="h-4 w-4 mt-0.5 text-sky-600 shrink-0" />
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold flex items-center gap-2 flex-wrap">
            Need a payment gateway for {clubName}?
            <Badge variant="secondary" className="text-[10px] h-5">Partner offer (South African clubs)</Badge>
            {draftSavedAt && !sent && (
              <Badge variant="outline" className="text-[10px] h-5">Draft saved</Badge>
            )}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            SquashHub has an informal partnership with <strong>Stitch Express</strong> so we can
            help clubs quickly and easily open a Stitch payment gateway account for member fees
            and online payments. Available to South African clubs only — clubs outside South
            Africa should configure a local gateway instead.
          </p>
        </div>
        {!sent && (
          <Button
            size="sm"
            variant={expanded ? "outline" : "default"}
            className="h-8 text-xs shrink-0"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? "Hide" : draftSavedAt ? "Resume application" : "Yes, help me set it up"}
          </Button>
        )}
      </div>

      {(sent || expanded) && (sent ? (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5" />
          <div className="text-xs">
            <div className="font-semibold text-emerald-700 dark:text-emerald-400">Application sent</div>
            <div className="text-muted-foreground mt-0.5">
              Your application was emailed to Beon Pienaar at Stitch Express and CC'd to{" "}
              {sent.cc.map((c, i) => (
                <span key={c}>
                  <span className="font-mono">{c}</span>
                  {i < sent.cc.length - 1 ? ", " : ""}
                </span>
              ))}
              . Stitch will reach out directly to progress the account opening.
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px] mt-2"
              onClick={() => {
                setSent(null);
                setExpanded(true);
              }}
            >
              Edit and resubmit
            </Button>
          </div>
        </div>
      ) : loadingDraft ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground p-2">
          <Loader2 className="h-3 w-3 animate-spin" /> Loading draft…
        </div>
      ) : (
        <>
          <div className="rounded-md border border-sky-500/30 bg-sky-500/5 p-2.5 text-[11px] text-muted-foreground">
            <div className="font-medium text-sky-700 dark:text-sky-400 mb-1">Stitch contact person</div>
            <div>
              Beon Pienaar · Stitch Express ·{" "}
              <a href="tel:+27689214245" className="text-primary underline">+27 68 921 4245</a> ·{" "}
              <a href="mailto:beon.pienaar@stitch.money" className="text-primary underline">beon.pienaar@stitch.money</a>
            </div>
            <div className="mt-1">
              When you submit, a copy of the application is sent to your contact email
              and to <span className="font-mono">admin@stratsol.co.za</span>.
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Main contact name</Label>
              <Input className="h-8 text-xs" value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Full name of main member" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Contact email <span className="text-destructive">*</span></Label>
              <Input className="h-8 text-xs" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="account@club.co.za" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Contact cell <span className="text-destructive">*</span></Label>
              <Input className="h-8 text-xs" type="tel" value={contactCell} onChange={(e) => setContactCell(e.target.value)} placeholder="+27 ..." />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">SquashHub club URL</Label>
              <Input className="h-8 text-xs font-mono" value={clubUrl} readOnly />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label className="text-xs">Board members (one per line)</Label>
              <Textarea
                className="text-xs min-h-[70px]"
                value={boardMembers}
                onChange={(e) => setBoardMembers(e.target.value)}
                placeholder={"Jane Smith - Chairperson\nJohn Doe - Treasurer"}
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Required documents
            </div>
            {SLOTS.map((slot) => {
              const list = uploads[slot.key] || [];
              const done = list.length > 0;
              return (
                <div key={slot.key} className="rounded-md border p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-medium">
                      {done ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                      {slot.label}
                      {slot.multi && <Badge variant="outline" className="text-[10px] h-4">multiple allowed</Badge>}
                    </div>
                    {slot.key === "constitution" ? (
                      libraryConstitution ? (
                        list.some((f) => f.fromDocumentId === libraryConstitution.id) ? (
                          <span className="text-[11px] text-muted-foreground">From Documents</span>
                        ) : (
                          <button type="button" disabled={attachingConstitution} onClick={attachLibraryConstitution}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md border hover:bg-muted">
                            {attachingConstitution ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileText className="h-3 w-3" />}
                            Use the one under Documents
                          </button>
                        )
                      ) : (
                        <Link to="/club-admin?tab=rules#club-documents" className="text-[11px] text-primary underline" data-testid="stitch-constitution-link">
                          Upload under Documents
                        </Link>
                      )
                    ) : (
                    <label className="inline-flex">
                      <input
                        type="file"
                        className="hidden"
                        multiple={slot.multi}
                        accept="image/*,application/pdf"
                        disabled={uploadingKey === slot.key}
                        onChange={(e) => {
                          handleUpload(slot, e.target.files);
                          e.currentTarget.value = "";
                        }}
                      />
                      <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md border cursor-pointer hover:bg-muted">
                        {uploadingKey === slot.key ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : slot.multi && done ? (
                          <Plus className="h-3 w-3" />
                        ) : (
                          <Upload className="h-3 w-3" />
                        )}
                        {slot.multi && done ? "Add more" : done ? "Replace" : "Upload"}
                      </span>
                    </label>
                    )}
                  </div>
                  {slot.key === "constitution" && !libraryConstitution && (
                    <p className="text-[11px] text-muted-foreground">
                      The constitution is kept in one place. Upload it under Club Admin → Rules &amp; Documents → Constitution &amp; amendments and it is attached here.
                    </p>
                  )}
                  {list.length > 0 && (
                    <ul className="space-y-1">
                      {list.map((f) => (
                        <li key={f.path} className="flex items-center justify-between gap-2 text-[11px] bg-muted/40 rounded px-2 py-1">
                          <span className="truncate">{f.filename}</span>
                          <button
                            type="button"
                            onClick={() => handleRemove(slot.key, f.path)}
                            className="text-muted-foreground hover:text-destructive"
                            aria-label="Remove"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pt-1 flex-wrap">
            <Button size="sm" className="text-xs" onClick={handleSubmit} disabled={!canSubmit || submitting}>
              {submitting ? (
                <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> Sending to Stitch…</>
              ) : (
                "Submit application to Stitch"
              )}
            </Button>
            <Button size="sm" variant="outline" className="text-xs" onClick={handleSaveDraft} disabled={savingDraft || submitting}>
              {savingDraft ? (
                <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> Saving…</>
              ) : (
                <><Save className="h-3.5 w-3.5 mr-1" /> Save draft</>
              )}
            </Button>
            {!allRequiredUploaded && (
              <span className="text-[10px] text-muted-foreground">Upload all required documents to enable submit — or save as a draft and finish later.</span>
            )}
            {draftSavedAt && (
              <span className="text-[10px] text-muted-foreground ml-auto">
                Draft last saved {new Date(draftSavedAt).toLocaleString()}
              </span>
            )}
          </div>
        </>
      ))}
    </Card>
  );
}
