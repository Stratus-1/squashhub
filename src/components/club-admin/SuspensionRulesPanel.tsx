import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { ShieldOff, Save, Play } from "lucide-react";
import { toast } from "sonner";
import { useUpdateClub, type Club } from "@/hooks/use-club";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_SUSPENSION_NOTICE, SUSPENSION_NOTICE_MAX } from "@/lib/member-suspension-notice";


const BLOCK_OPTIONS: { key: string; label: string }[] = [
  { key: "bookings", label: "Court bookings" },
  { key: "door", label: "Door / access" },
  { key: "league", label: "League signup" },
  { key: "challenges", label: "Challenges" },
  { key: "events", label: "Event RSVPs" },
  { key: "bar", label: "Bar tab" },
];

interface Rules {
  enabled: boolean;
  grace_days: number;
  amount_threshold: number;
  age_days_threshold: number;
  exempt_with_mandate: boolean;
  blocks: string[];
  grace_message: string;
  warning_message: string;
  notification_days: number[];
  channels: string[];
  suspended_reminder_days: number;
  manual_notice_message: string;
}

const DEFAULTS: Rules = {
  enabled: false,
  grace_days: 30,
  amount_threshold: 500,
  age_days_threshold: 60,
  exempt_with_mandate: true,
  blocks: ["bookings", "door", "league", "challenges", "events", "bar"],
  grace_message: "Your account is suspended for arrears. Settle your outstanding balance to restore court bookings, door access, and other club features.",
  warning_message: "Your account is in arrears. Please settle outstanding fees soon to avoid automatic suspension of bookings, door access, and other club features.",
  notification_days: [7, 3, 1],
  channels: ["email", "push", "in_app"],
  suspended_reminder_days: 7,
  manual_notice_message: DEFAULT_SUSPENSION_NOTICE,

};

const CHANNEL_OPTIONS: { key: string; label: string }[] = [
  { key: "email", label: "Email" },
  { key: "push", label: "Push notification" },
  { key: "in_app", label: "In-app banner + Notifications bell" },
];

export function SuspensionRulesPanel({ club }: { club: Club }) {
  const updateClub = useUpdateClub();
  const [rules, setRules] = useState<Rules>({
    ...DEFAULTS,
    ...((club as any).suspension_rules || {}),
  });
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);

  const runNow = async () => {
    setRunning(true);
    try {
      const { data, error } = await supabase.functions.invoke("evaluate-member-suspensions", {
        body: { club_id: club.id },
      });
      if (error) throw error;
      const r = (data as any)?.summary?.[0] || {};
      toast.success(
        `Evaluation complete: ${r.warned ?? 0} warned, ${r.suspended ?? 0} suspended, ${r.reinstated ?? 0} reinstated (${r.processed ?? 0} processed)`,
      );

    } catch (e: any) {
      toast.error(e.message || "Failed to run evaluation");
    } finally {
      setRunning(false);
    }
  };


  useEffect(() => {
    setRules({ ...DEFAULTS, ...((club as any).suspension_rules || {}) });
  }, [club.id]);

  const toggleBlock = (k: string) => {
    setRules((r) => ({
      ...r,
      blocks: r.blocks.includes(k) ? r.blocks.filter((b) => b !== k) : [...r.blocks, k],
    }));
  };

  const save = async () => {
    setSaving(true);
    try {
      await updateClub.mutateAsync({ id: club.id, suspension_rules: rules } as any);
      toast.success("Suspension rules saved");
    } catch (e: any) {
      toast.error(e.message || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldOff className="w-5 h-5 text-primary" />
          <div>
            <h3 className="font-semibold text-base">Arrears & Suspension Rules</h3>
            <p className="text-xs text-muted-foreground">
              Automatically restrict members whose fee accounts are in arrears.
            </p>
          </div>
        </div>
        <Switch
          checked={rules.enabled}
          onCheckedChange={(v) => setRules((r) => ({ ...r, enabled: v }))}
        />
      </div>

      <Separator />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <Label htmlFor="grace-days">Grace period (days)</Label>
          <Input
            id="grace-days"
            type="number"
            min={0}
            value={rules.grace_days}
            onChange={(e) => setRules((r) => ({ ...r, grace_days: Number(e.target.value) || 0 }))}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Days after due date before a fee counts as arrears.
          </p>
        </div>
        <div>
          <Label htmlFor="amount">Amount threshold (R)</Label>
          <Input
            id="amount"
            type="number"
            min={0}
            value={rules.amount_threshold}
            onChange={(e) => setRules((r) => ({ ...r, amount_threshold: Number(e.target.value) || 0 }))}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Suspend when outstanding ≥ this amount.
          </p>
        </div>
        <div>
          <Label htmlFor="age">Age threshold (days)</Label>
          <Input
            id="age"
            type="number"
            min={0}
            value={rules.age_days_threshold}
            onChange={(e) => setRules((r) => ({ ...r, age_days_threshold: Number(e.target.value) || 0 }))}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Suspend when any unpaid fee is older than this.
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded border p-3">
        <Switch
          checked={rules.exempt_with_mandate}
          onCheckedChange={(v) => setRules((r) => ({ ...r, exempt_with_mandate: v }))}
        />
        <div>
          <p className="text-sm font-medium">Exempt members with an active recurring card payment</p>
          <p className="text-xs text-muted-foreground">
            Skip suspension for members who have an active Stitch mandate.
          </p>
        </div>
      </div>

      <div>
        <Label>What to block for suspended members</Label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
          {BLOCK_OPTIONS.map((b) => (
            <label key={b.key} className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={rules.blocks.includes(b.key)}
                onCheckedChange={() => toggleBlock(b.key)}
              />
              <span>{b.label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label htmlFor="warn-msg">Warning message (in arrears, not yet suspended)</Label>
          <Textarea
            id="warn-msg"
            value={rules.warning_message}
            onChange={(e) => setRules((r) => ({ ...r, warning_message: e.target.value }))}
            rows={3}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Shown in the amber banner and warning emails before suspension kicks in.
          </p>
        </div>
        <div>
          <Label htmlFor="grace-msg">Suspended message</Label>
          <Textarea
            id="grace-msg"
            value={rules.grace_message}
            onChange={(e) => setRules((r) => ({ ...r, grace_message: e.target.value }))}
            rows={3}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Shown in the red banner and suspension emails once access is blocked.
          </p>
        </div>
      </div>


      <Separator />

      <div className="space-y-3">
        <div>
          <Label className="text-sm font-semibold">Warning notifications</Label>
          <p className="text-xs text-muted-foreground">
            When to nudge members before automatic suspension kicks in.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label htmlFor="warn-days">Warn on these days before suspension</Label>
            <Input
              id="warn-days"
              value={rules.notification_days.join(", ")}
              onChange={(e) =>
                setRules((r) => ({
                  ...r,
                  notification_days: e.target.value
                    .split(/[,\s]+/)
                    .map((v) => parseInt(v.trim(), 10))
                    .filter((n) => Number.isFinite(n) && n >= 0),
                }))
              }
              placeholder="7, 3, 1"
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              Comma-separated. E.g. <code>7, 3, 1</code> sends a warning 7, 3 and 1 day before suspension.
            </p>
          </div>
          <div>
            <Label htmlFor="susp-reminder">Reminder every N days once suspended</Label>
            <Input
              id="susp-reminder"
              type="number"
              min={0}
              value={rules.suspended_reminder_days}
              onChange={(e) =>
                setRules((r) => ({ ...r, suspended_reminder_days: Number(e.target.value) || 0 }))
              }
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              Set 0 to disable reminders after suspension.
            </p>
          </div>
        </div>
        <div>
          <Label>Channels</Label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
            {CHANNEL_OPTIONS.map((c) => (
              <label key={c.key} className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={rules.channels.includes(c.key)}
                  onCheckedChange={() =>
                    setRules((r) => ({
                      ...r,
                      channels: r.channels.includes(c.key)
                        ? r.channels.filter((x) => x !== c.key)
                        : [...r.channels, c.key],
                    }))
                  }
                />
                <span>{c.label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>


      <Separator />

      <div>
        <Label htmlFor="manual-notice">Letter when the committee suspends a member</Label>
        <Textarea
          id="manual-notice"
          value={rules.manual_notice_message}
          onChange={(e) => setRules((r) => ({ ...r, manual_notice_message: e.target.value }))}
          rows={5}
          maxLength={SUSPENSION_NOTICE_MAX}
        />
        <div className="mt-1 flex items-start justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">
            Default wording of the suspension letter, after the rule and the reason. It can still be changed for one member before sending.
          </p>
          <Button type="button" variant="ghost" size="sm" className="h-6 shrink-0 px-2 text-[11px]"
            onClick={() => setRules((r) => ({ ...r, manual_notice_message: DEFAULT_SUSPENSION_NOTICE }))}>
            Use standard wording
          </Button>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={runNow} disabled={running} className="gap-1.5">
          <Play className="w-4 h-4" />
          {running ? "Running…" : "Run evaluation now"}
        </Button>
        <Button onClick={save} disabled={saving} className="gap-1.5">
          <Save className="w-4 h-4" />
          {saving ? "Saving…" : "Save rules"}
        </Button>
      </div>
    </Card>
  );
}
