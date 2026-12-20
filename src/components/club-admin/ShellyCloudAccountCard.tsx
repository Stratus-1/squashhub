import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Cloud, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { useClubSecrets, useUpdateClubSecrets } from "@/hooks/use-club-secrets";
import { shellyClubSettings, shellyKeyProblem } from "@/lib/shelly-club-settings";

/** The club's one Shelly Cloud account: every door, court light and gadget uses it. */
export function ShellyCloudAccountCard({ clubId }: { clubId: string }) {
  const queryClient = useQueryClient();
  const { data: secrets, isLoading } = useClubSecrets(clubId);
  const updateSecrets = useUpdateClubSecrets();
  const [key, setKey] = useState("");
  const [server, setServer] = useState("");
  const [show, setShow] = useState(false);
  useEffect(() => {
    setKey(secrets?.shelly_auth_key || "");
    setServer(secrets?.shelly_server_url || "");
  }, [secrets?.shelly_auth_key, secrets?.shelly_server_url]);

  const changed = key.trim() !== (secrets?.shelly_auth_key || "") || server.trim() !== (secrets?.shelly_server_url || "");
  const save = async () => {
    const problem = shellyKeyProblem(key);
    if (problem) return toast.error(problem);
    if (server.trim() && !/^https:\/\/[^\s/]+\.shelly\.cloud\/?$/i.test(server.trim())) {
      return toast.error("The server address should look like https://shelly-44-eu.shelly.cloud");
    }
    try {
      await updateSecrets.mutateAsync({ club_id: clubId, ...shellyClubSettings(key, server.trim().replace(/\/+$/, "")) });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["iot-courts", clubId] }),
        queryClient.invalidateQueries({ queryKey: ["club-courts", clubId] }),
        queryClient.invalidateQueries({ queryKey: ["iot-alert-settings", clubId] }),
      ]);
      toast.success("Shelly Cloud key saved for all the club's devices");
    } catch (e: any) {
      toast.error(e?.message || "Could not save the Shelly Cloud key");
    }
  };

  return (
    <Card data-testid="shelly-cloud-account">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm"><Cloud className="h-4 w-4 text-primary" /> Club Shelly Cloud account</CardTitle>
        <p className="text-xs text-muted-foreground">
          Entered once here and used by every door, court light and gadget at this club. If the Shelly app password is changed, generate a new key in the Shelly app and save it here.
        </p>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
        <details data-testid="shelly-app-help" className="rounded-md border bg-muted/30 px-3 py-2 text-xs sm:col-span-2">
          <summary className="cursor-pointer select-none font-medium text-foreground">Where to find this in the Shelly app</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-muted-foreground">
            <li>Open the Shelly app and tap the three dots on the left-hand side.</li>
            <li>Choose <strong>Settings</strong>, then <strong>Home settings</strong>.</li>
            <li>Scroll down until you find <strong>Cloud Key</strong>.</li>
            <li>Generate a key, then copy the <strong>Cloud Key</strong> and <strong>server URL</strong> shown.</li>
            <li>Paste both above and choose <strong>Save for all devices</strong>.</li>
          </ol>
        </details>
        <div className="space-y-1.5">
          <Label htmlFor="club-shelly-key">Shelly Cloud key</Label>
          <div className="flex gap-2">
            <Input id="club-shelly-key" type={show ? "text" : "password"} value={key} disabled={isLoading} autoComplete="off"
              placeholder="Paste the club's Shelly Cloud key" className="font-mono text-xs" onChange={(e) => setKey(e.target.value)} />
            <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label={show ? "Hide key" : "Show key"} onClick={() => setShow(!show)}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="club-shelly-server">Shelly server address</Label>
          <Input id="club-shelly-server" value={server} disabled={isLoading} placeholder="https://shelly-44-eu.shelly.cloud"
            className="font-mono text-xs" onChange={(e) => setServer(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <Button size="sm" onClick={save} disabled={!changed || updateSecrets.isPending}>Save for all devices</Button>
        </div>
      </CardContent>
    </Card>
  );
}
