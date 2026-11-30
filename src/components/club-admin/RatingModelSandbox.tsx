import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buildTestMatrix, calculateMatchRating, PROVISIONAL_RATING_MODEL, type RatingModelConfig } from "@/lib/ratings/provisional-engine";

const signed = (n: number) => (n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));
const tone = (n: number) => (n > 0 ? "text-emerald-600 dark:text-emerald-400" : n < 0 ? "text-destructive" : "text-muted-foreground");

/** Try-out calculator for the draft rating model. Nothing typed here is saved or changes any rating. */
export function RatingModelSandbox() {
  const [ratingA, setRatingA] = useState("920");
  const [ratingB, setRatingB] = useState("690");
  const [score, setScore] = useState("3-1");
  const [winner, setWinner] = useState<"a" | "b">("a");
  const [protect, setProtect] = useState(PROVISIONAL_RATING_MODEL.winnerNeverLoses);
  const cfg: RatingModelConfig = useMemo(() => ({ ...PROVISIONAL_RATING_MODEL, winnerNeverLoses: protect }), [protect]);
  const lost = Number(score.split("-")[1]);
  const a = Number(ratingA);
  const b = Number(ratingB);
  const valid = ratingA !== "" && ratingB !== "" && Number.isFinite(a) && Number.isFinite(b);
  const result = valid
    ? calculateMatchRating({ ratingA: a, ratingB: b, gamesA: winner === "a" ? 3 : lost, gamesB: winner === "b" ? 3 : lost }, cfg)
    : null;
  const matrix = useMemo(() => buildTestMatrix(cfg), [cfg]);

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Draft rating model</h3>
          <Badge variant="outline" className="border-amber-500/60 text-amber-600 dark:text-amber-400">Provisional · {cfg.version}</Badge>
          <Badge variant="outline">Not live</Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          A try-out only. It uses who won, the games score and the two ratings before the match — never the points in each game.
          No player's rating changes from anything on this page; today's ratings keep working as they do now until this model is approved.
        </p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="space-y-1">
            <Label htmlFor="sandbox-a" className="text-xs">Player A rating</Label>
            <Input id="sandbox-a" type="number" className="h-9" value={ratingA} onChange={(e) => setRatingA(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sandbox-b" className="text-xs">Player B rating</Label>
            <Input id="sandbox-b" type="number" className="h-9" value={ratingB} onChange={(e) => setRatingB(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Winner</Label>
            <Select value={winner} onValueChange={(v) => setWinner(v as "a" | "b")}>
              <SelectTrigger className="h-9" aria-label="Winner"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="a">Player A</SelectItem><SelectItem value="b">Player B</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Games score</Label>
            <Select value={score} onValueChange={setScore}>
              <SelectTrigger className="h-9" aria-label="Games score"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="3-0">3-0</SelectItem><SelectItem value="3-1">3-1</SelectItem><SelectItem value="3-2">3-2</SelectItem></SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="sandbox-protect" checked={protect} onCheckedChange={setProtect} />
          <Label htmlFor="sandbox-protect" className="text-xs">Winner never loses points <span className="text-amber-600 dark:text-amber-400">(decision pending)</span></Label>
        </div>
        {result ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="sandbox-result">
            {([["Player A", result.a], ["Player B", result.b]] as const).map(([name, p]) => (
              <div key={name} className="rounded-md border p-3">
                <p className="text-xs text-muted-foreground">{name} · {p.won ? "won" : "lost"}</p>
                <p className="text-sm">
                  {p.before} → <span className="font-semibold">{p.after}</span>{" "}
                  <span className={`font-semibold ${tone(p.change)}`}>{signed(p.change)}</span>
                </p>
                {p.protectedWinner && <p className="text-[11px] text-muted-foreground">Would have been {signed(p.rawChange)} without winner protection.</p>}
                {p.capped && <p className="text-[11px] text-muted-foreground">Limited to the maximum of {cfg.maxChange} per match.</p>}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Enter both ratings to see the result.</p>
        )}
      </Card>

      <Card className="p-4 space-y-2">
        <h3 className="text-sm font-semibold">Test matrix</h3>
        <p className="text-xs text-muted-foreground">Reference results for the draft model. Maximum change per match: {cfg.maxChange} points for each player.</p>
        <Table>
          <TableHeader>
            <TableRow><TableHead>Scenario</TableHead><TableHead>Score</TableHead><TableHead className="text-right">Winner</TableHead><TableHead className="text-right">Loser</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {matrix.map((r) => (
              <TableRow key={`${r.label}-${r.score}`}>
                <TableCell className="text-xs">{r.label}</TableCell>
                <TableCell className="text-xs">{r.score}</TableCell>
                <TableCell className={`text-xs text-right font-medium ${tone(r.winnerChange)}`}>{signed(r.winnerChange)}</TableCell>
                <TableCell className={`text-xs text-right font-medium ${tone(r.loserChange)}`}>{signed(r.loserChange)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
