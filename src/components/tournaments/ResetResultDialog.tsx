import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { rpcExt } from "@/lib/supabase-ext";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";

type ResetMatch = { id: string; updated_at: string };
type ResetPreview = { blockers: string[] };
export function ResetResultDialog({ match, onClose, playerAName, playerBName }: {
  match: ResetMatch | null; onClose: () => void; playerAName: string; playerBName: string;
}) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<ResetPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setReason(""); setPreview(null); setError(""); }, [match?.id]);
  async function submit() {
    if (!match || busy) return;
    setBusy(true); setError("");
    try {
      const { data, error: failure } = await rpcExt("reset_tournament_result", {
        p_match_id: match.id, p_expected_updated_at: match.updated_at,
        p_preview: !preview, p_reason: reason,
      });
      if (failure) throw failure;
      if (!preview) { setPreview(data as ResetPreview); return; }
      for (const key of ["tournaments-all-matches", "club-champ-matches", "matches", "my-champ-matches", "my-champ-matches-dashboard", "club-champs-all-entries", "bells-match"])
        void qc.invalidateQueries({ queryKey: [key] });
      toast.success("Game reset — ready to mark again"); onClose();
    } catch (failure) {
      setError((failure as { message?: string })?.message ?? "Could not reset this game.");
    } finally { setBusy(false); }
  }
  return <Dialog open={!!match} onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><RotateCcw className="h-4 w-4" />Reset game</DialogTitle>
        <DialogDescription className="break-words">{playerAName} v {playerBName}</DialogDescription>
      </DialogHeader>
      <p className="text-sm">Clear the result, points and timer and return this game to Upcoming Fixtures. Players, court and scheduled time stay unchanged.</p>
      <div className="space-y-1"><Label htmlFor="reset-reason">Reason for reset</Label><Input id="reset-reason" maxLength={500} disabled={busy} value={reason} onChange={e => { setReason(e.target.value); setPreview(null); }} /></div>
      {preview && !preview.blockers.length && <p className="text-sm">Ready to reset. The previous result will remain in the audit record.</p>}
      {preview?.blockers.map((blocker, i) => <p key={i} role="alert" className="text-sm text-destructive">{blocker}</p>)}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={onClose}>Close</Button>
        <Button variant={preview ? "destructive" : "default"} disabled={busy || !reason.trim() || !!preview?.blockers.length} onClick={submit}>
          {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{preview ? "Confirm reset" : "Review reset"}
        </Button>
      </div>
    </DialogContent>
  </Dialog>;
}