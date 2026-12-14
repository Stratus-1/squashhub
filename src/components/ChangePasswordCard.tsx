import { useState } from "react";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { passwordChangeError } from "@/lib/password-change";

/** Lets a signed-in person set a new password for their login, without an email link. */
export function ChangePasswordCard() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  const reset = () => { setPassword(""); setConfirm(""); setOpen(false); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordChangeError(password, confirm);
    if (problem) { toast.error(problem); return; }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      toast.error(
        /session|jwt|auth/i.test(error.message) && !/password/i.test(error.message)
          ? "Please log in again, then change your password."
          : error.message,
      );
      return;
    }
    toast.success("Password changed. Use the new password next time you log in.");
    reset();
  };

  return (
    <Card className="border-border/60" data-testid="change-password-card">
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5" /> Password
            </p>
            <p className="text-xs text-muted-foreground">
              Set a new password for this login. No email is needed.
            </p>
          </div>
          {!open && (
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>Change password</Button>
          )}
        </div>
        {open && (
          <form onSubmit={submit} className="space-y-2 pt-1">
            <div className="space-y-1">
              <Label htmlFor="profile-new-password">New password</Label>
              <Input id="profile-new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="profile-confirm-password">Confirm new password</Label>
              <Input id="profile-confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={reset} disabled={saving}>Cancel</Button>
              <Button type="submit" size="sm" disabled={saving}>{saving ? "Saving…" : "Save password"}</Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
