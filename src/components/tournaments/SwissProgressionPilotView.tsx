import { useRef, useState, type ReactNode } from "react";
import { rrFinalRanking } from "@/lib/tournaments/rr-final-ranking";
import { TournamentPlayerInfoNotice } from "./TournamentPlayerInfo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TournamentInteractiveViewer } from "@/components/tournaments/viewer/TournamentInteractiveViewer";
import { SwissPositionGrid } from "@/components/tournaments/SwissPositionGrid";
import type { FixtureSchedule } from "@/lib/tournaments/swiss-positional-draw";
import { cn } from "@/lib/utils";
import { FixtureCalendar } from "@/components/tournaments/FixtureCalendar";
import { swissRrDisplay } from "@/lib/tournaments/swiss-rr-display";
import { RIVERSIDE_CLUB_ID } from "@/lib/tournaments/swiss-riverside-aabb-charts";
import { SwissRoundHintsPanel } from "@/components/tournaments/SwissRoundHintsPanel";
import { applyRoundHints, hintsAllowed, type SwissRoundHints } from "@/lib/tournaments/swiss-round-hints";
import { buildSwissCalendar, type SwissCalendarEntry, buildProposedSwissGrid, movement, SWISS_FORMAT_LABEL, type StageScheduleConfig, type SwissProgressionModel } from "@/lib/tournaments/swiss-progression-view";

const STATE_LABEL = { completed: "Played", scheduled: "To play", awaiting_opponent: "Opponent to be decided", bye: "Bye" } as const;

/** Riverside pilot: read-only Swiss grid (default) or classic progression tables, in the shared viewer. */
export function SwissProgressionPilotView({ title, model, clubId, positionalPreview = false, exactMensCChart = false, exactLadiesAChart = false, exactSixteenChart = false, classicStandings, calendar, stageSchedule, courtName, slots, appliedPlayBy, hideCalendar = false, stageNoun = "Swiss", formatNote, noRepeats = true, infoTournamentId, rrStandings, roundHints, onSaveRoundHints }: { /** Organiser round hints (preview only); the save handler is passed to organisers only. */ roundHints?: SwissRoundHints; onSaveRoundHints?: (hints: SwissRoundHints) => Promise<void>; clubId?: string | null; rrStandings?: ReactNode; calendar?: ReactNode; exactMensCChart?: boolean; exactSixteenChart?: boolean; exactLadiesAChart?: boolean; infoTournamentId?: string | null; noRepeats?: boolean; appliedPlayBy?: Record<number, string>; hideCalendar?: boolean; slots?: Record<string, FixtureSchedule>; title: string; model: SwissProgressionModel; positionalPreview?: boolean; classicStandings?: ReactNode; stageSchedule?: StageScheduleConfig | null; courtName?: (id: number | string) => string; /** Wording for non-Swiss stages (e.g. "Round robin") so later-stage logs don't read as Swiss. */ stageNoun?: string; formatNote?: string }) {
  const [mode, setMode] = useState<"grid" | "classic" | "calendar">("grid");
  const roundNums = model.rounds.map((r) => r.round);
  // Final standing locks when the Swiss stage's own rounds are complete — later follow-up stage games don't block it.
  const allComplete = model.swissStageComplete;
  const finalRank = rrFinalRanking(model);
  const finalRankTable = finalRank ? (
<section aria-label="Final ranking" data-testid="rr-final-ranking" className="rounded-md border border-success/50 p-2 text-xs">
              <h3 className="mb-1 font-semibold">Final ranking after {model.configuredRounds} rounds</h3>
              <table className="w-full">
                <thead><tr className="text-left text-muted-foreground"><th className="w-10 px-2">Pos</th><th className="px-2">Player</th><th className="px-2">Group</th><th className="px-2 text-right">RR wins</th></tr></thead>
                <tbody>{finalRank.map((r) => (
                  <tr key={r.id} className={cn("border-t border-border", r.group === 1 && "bg-success/10", r.group === 2 && "bg-warning/10")}>
                    <td className="px-2 font-semibold tabular-nums">{r.place}</td><td className="px-2">{r.name}</td>
                    <td className="px-2 text-muted-foreground">{r.group ? `Group ${r.group}` : "Swiss"}</td>
                    <td className="px-2 text-right tabular-nums">{r.rrWins ?? ""}</td>
                  </tr>))}</tbody>
              </table>
            </section>
  ) : null;
  const rr = swissRrDisplay(model, clubId);
  const kind = model.format === "positional" ? "fixed-position" : "score-based";
  const proposed = buildProposedSwissGrid(model, { finalSwissAdjacencyPreview: clubId === RIVERSIDE_CLUB_ID && infoTournamentId === "5899d31f-c829-4dfc-a1fd-d963648f1a3f" && title.includes("Ladies B"), factualOpeningRounds: clubId === RIVERSIDE_CLUB_ID && !!model.rrFinish?.enabled, schedule: stageSchedule, courtName, slots, appliedPlayBy, noRepeats, previewFinals: positionalPreview, exactMensCChart, mensCRemainderChart: infoTournamentId === "f954222a-0f0a-4d8c-ac7b-9c74042cc69e" && title.startsWith("Mens C"), exactLadiesAChart, exactSixteenChart });
  const canHint = !!onSaveRoundHints && positionalPreview && !model.rrFinish?.enabled && hintsAllowed(model);
  const [hintDraft, setHintDraft] = useState<SwissRoundHints>(roundHints ?? {});
  const proposedRounds = canHint ? applyRoundHints(model, proposed.rounds, hintDraft) : proposed.rounds;
  const gridWrapRef = useRef<HTMLDivElement>(null);
  // Scroll the round track (inside the viewer) so the target column comes into view.
  const jumpTo = (sel: string, from?: Element | null) => {
    const root = (from?.closest("[data-testid=swiss-position-grid]") as Element | null) ?? gridWrapRef.current;
    const el = root?.querySelector(sel) as HTMLElement | null;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
    el.focus({ preventScroll: true });
  };
  // Combined Swiss + final-three RR only: live group standings sit after the last round in the same horizontal track.
  const rrColumn = rr.enabled && rr.showStandings && rrStandings ? (
    <section tabIndex={-1} aria-label="Round Robin Standings" data-testid="rr-standings-column" className="round-panel w-[340px] max-w-[85vw] shrink-0 self-start space-y-2 rounded-md border border-border p-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <button type="button" data-testid="rr-back-to-rounds" className="rounded border border-border px-2 py-0.5 text-[11px] font-medium hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" onClick={(e) => jumpTo("[data-testid=swiss-round-1]", e.currentTarget)}>← Back to Rounds</button>
      {rrStandings}
    </section>
  ) : null;
  const unavailable = positionalPreview && ((proposed.issues.length > 0 && !model.rrFinish?.enabled) || !model.rows.length || !model.rounds.some((r) => r.created));
  return (
    <div className="space-y-3" data-testid="swiss-progression-pilot">
      {infoTournamentId && <TournamentPlayerInfoNotice tournamentId={infoTournamentId} />}
      <div role="tablist" aria-label="Swiss view" className={cn("grid border border-border", hideCalendar ? "grid-cols-2" : "grid-cols-3")}>
        {([["grid", positionalPreview ? "Positional Preview" : "Grid"], ["classic", "Log View"], ...(hideCalendar ? [] : [["calendar", "Calendar View"]])] as ["grid" | "classic" | "calendar", string][]).map(([k, label]) => (
          <button key={k} type="button" role="tab" id={`swiss-tab-${k}`} aria-selected={mode === k} aria-controls="swiss-tabpanel" onClick={() => setMode(k)}
            className={cn("px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm",
              mode === k ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground")}>{label}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant="outline">Pilot · read-only view</Badge>
        <span className="text-muted-foreground">{formatNote ?? SWISS_FORMAT_LABEL[model.format]}</span>
        {allComplete && (
          <div data-testid="category-completed-banner" className="flex items-center gap-2 rounded-md border border-success/40 bg-success/10 px-3 py-1.5">
            <span className="text-sm font-bold uppercase tracking-wider text-success">Completed</span>
            <span className="text-[11px] text-muted-foreground">All rounds played — category completed</span>
          </div>
        )}
      </div>
      <div id="swiss-tabpanel" role="tabpanel" aria-labelledby={`swiss-tab-${mode}`} className="space-y-3">
      {!!proposed.warnings?.length && <div role="status" data-testid="swiss-pairing-exceptions" className="space-y-1 text-xs text-muted-foreground">{proposed.warnings.map((warning) => <p key={warning}>{warning}</p>)}</div>}
      {mode !== "calendar" && rr.enabled && <div className="space-y-1 text-xs" data-testid="rr-pairing-groups">
        <h3 className="font-semibold">{rr.heading}{rr.locked && <Badge variant="outline" className="ml-2 text-[10px]">Locked</Badge>}</h3>
        <div className="flex flex-wrap gap-2">
          {rr.groupRanges.map(([lo, hi], i) => <span key={lo} className="riverside-rr-band px-2 py-1" data-rr-group={i + 1}>Group {i + 1} · positions {lo}–{hi}</span>)}
          {rr.remainder && <span className="riverside-rr-band px-2 py-1" data-rr-group="swiss">{rr.remainderLabel} · positions {rr.remainder[0]}–{rr.remainder[1]}</span>}
        </div>
      </div>}
      {mode === "grid" && unavailable && classicStandings ? classicStandings : null}
      {mode === "classic" && finalRankTable}
      {mode === "classic" && classicStandings ? classicStandings : null}
      {mode === "calendar" ? calendar ?? <SwissCalendarView entries={buildSwissCalendar(model, proposed.issues.length ? undefined : proposed.rounds, appliedPlayBy ? Object.fromEntries(Object.entries(slots ?? {}).filter(([k]) => !appliedPlayBy[Number(/^r(\d+)-/.exec(k)?.[1])])) : slots)} title={title} /> : null}
      {mode === "calendar" ? null : mode === "grid" ? (
        <div className="min-w-0 space-y-3" ref={gridWrapRef}>
          {rrColumn ? <section aria-label="Round Robin Standings" data-testid="rr-standings-top" className="rounded-md border border-border p-2 [&_table]:w-full">{rrStandings}</section> : null}
          {finalRankTable}
          {!positionalPreview ? <TournamentInteractiveViewer title={`${title} — ${stageNoun} grid (${kind})`} inlineHeight={420} wheelZoom="direct"><SwissPositionGrid model={model} rrGroupOf={rr.enabled ? rr.groupOf : undefined} rrLocked={rr.locked} afterRounds={null} /></TournamentInteractiveViewer> : <>
          {canHint && <SwissRoundHintsPanel players={model.rows.length} rounds={model.totalRounds} saved={roundHints ?? {}} onDraft={setHintDraft} onSave={onSaveRoundHints!} />}
          <div className="space-y-1 text-xs">
            <h3 className="font-semibold">PREVIEW · Proposed fixed-position Swiss · {model.rows.length} entrants · {model.totalRounds} rounds</h3>
          </div>
          {proposed.issues.length && model.rrFinish?.enabled ? <p role="status" className="text-xs text-muted-foreground">{proposed.issues.join(" ")}</p> : null}{(
            <TournamentInteractiveViewer title={`${title} — PREVIEW proposed positional slots`} inlineHeight={420} defaultFit="none" wheelZoom="direct">
              <SwissPositionGrid model={model} proposedRounds={proposedRounds} rrGroupOf={rr.enabled ? rr.groupOf : undefined} rrLocked={rr.locked} afterRounds={null} />
            </TournamentInteractiveViewer>
          )}
          </>}
        </div>
      ) : (
        <>
          <TournamentInteractiveViewer title={`${title} — ${stageNoun} progression (${kind})`} inlineHeight={360}>
            <table className="text-xs border-collapse bg-background text-foreground">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="px-2 py-1">Pos</th><th className="px-2">Move</th><th className="px-2">Player</th><th className="px-2">Seed</th>{rr.locked && <><th className="px-2 whitespace-nowrap">Pairing pos.</th><th className="px-2 whitespace-nowrap">Group</th></>}
                  {roundNums.map((r) => <th key={r} className="px-2 whitespace-nowrap">Round {r}</th>)}
                  <th className="px-2 whitespace-nowrap">{allComplete ? "Final standings" : "Current positions"}</th>
                </tr>
              </thead>
              <tbody>
                {model.rows.map((row) => {
                  const mv = movement(row);
                  const membership = rr.memberships.get(row.id);
                  const grp = rr.groupOf(row.id, row.current);
                  return (
                    <tr key={row.id} data-rr-group={grp ?? undefined} className={cn("border-t border-border", grp != null && "riverside-rr-band")}>
                      <td className="px-2 py-1 font-semibold">{row.current}</td>
                      <td className="px-2" aria-label="movement">{mv == null || mv === 0 ? "–" : mv > 0 ? `▲${mv}` : `▼${-mv}`}</td>
                      <td className="px-2 font-medium whitespace-nowrap">{row.name}</td>
                      <td className="px-2">{row.seed}</td>
                      {rr.locked && <><td className="px-2">{membership?.position ?? "—"}</td><td className="px-2 whitespace-nowrap">{membership?.group ? <>Group {membership.group} <Badge variant="outline" className="ml-1 text-[10px]">Locked</Badge></> : "Continued Swiss"}</td></>}
                      {row.cells.map((c, i) => (
                        <td key={i} className={`px-2 whitespace-nowrap ${c.startsWith("W ") ? "text-primary font-medium" : c.startsWith("L ") ? "text-muted-foreground" : ""}`}>
                          {c}{row.positions[i] != null ? <span className="text-muted-foreground"> · {row.positions[i]}</span> : null}
                        </td>
                      ))}
                      <td data-testid={`swiss-final-standing-${row.id}`} className={allComplete ? "px-2 whitespace-nowrap bg-success/10 font-semibold" : "px-2 whitespace-nowrap text-muted-foreground"}>{row.swissFinalPosition ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TournamentInteractiveViewer>
          {rr.showStandings ? rrStandings : null}
          <TournamentInteractiveViewer title={`${title} — ${stageNoun} rounds`} inlineHeight={360}>
            <div className="space-y-3 bg-background p-2 text-xs text-foreground">
              {model.rounds.map((rd) => (
                <div key={rd.round}>
                  <div className="font-semibold">Round {rd.round} {rd.complete ? <Badge variant="secondary" className="ml-1 text-[10px]">Complete</Badge> : !rd.created ? <Badge variant="outline" className="ml-1 text-[10px]">Not drawn yet</Badge> : null}</div>
                  {!rd.created ? (
                    <div className="text-muted-foreground">Opponents to be decided once round {rd.round - 1} is finished.</div>
                  ) : (
                    <table className="mt-1 border-collapse">
                      <thead><tr className="text-left text-muted-foreground"><th className="pr-3">Match</th><th className="pr-3">Winner</th><th className="pr-3">Loser</th><th className="pr-3">Score</th><th className="pr-3">Date / time</th><th className="pr-3">Court</th><th className="pr-3">Play by</th><th>Status</th></tr></thead>
                      <tbody>
                        {rd.fixtures.map((f) => (
                          <tr key={f.id} className="border-t border-border">
                            <td className="pr-3 py-0.5 whitespace-nowrap">{f.aLabel} v {f.bLabel}</td>
                            <td className="pr-3">{f.state === "completed" ? (f.winner === f.a ? f.aLabel : f.bLabel) : f.state === "bye" ? f.aLabel : "—"}</td>
                            <td className="pr-3">{f.state === "completed" ? (f.loser === f.a ? f.aLabel : f.bLabel) : "—"}</td>
                            <td className="pr-3">{f.score ?? "—"}</td>
                            <td className="pr-3 whitespace-nowrap">{f.when ?? "Not set"}</td>
                            <td className="pr-3">{f.court ?? "—"}</td>
                            <td className="pr-3">{f.playBy ?? "—"}</td>
                            <td>{STATE_LABEL[f.state]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ))}
            </div>
          </TournamentInteractiveViewer>
        </>
      )}
      </div>
    </div>
  );
}

const KIND_LABEL: Record<SwissCalendarEntry["kind"], string> = { confirmed: "Saved fixture", proposed: "Proposed slot · not booked", play_by: "Play by", unscheduled: "Not scheduled" };
/** Read-only calendar: saved fixtures vs proposed positional slots, grouped by day. Rescheduling (drag) is a later, separately approved phase. */
export function SwissCalendarView({ entries, title }: { entries: SwissCalendarEntry[]; title: string }) {
  const days = new Map<string, SwissCalendarEntry[]>();
  for (const e of entries) { const k = e.kind === "unscheduled" ? "Not scheduled" : e.date ?? "Not scheduled"; if (!days.has(k)) days.set(k, []); days.get(k)!.push(e); }
  return (
    <div className="space-y-2 text-xs" data-testid="swiss-calendar">
      <p className="text-muted-foreground">Read-only calendar for this category. Solid blocks are saved fixtures; dashed blocks are proposed positional slots (not bookings, players TBD).</p>
      <FixtureCalendar events={entries.filter((e) => e.date && e.kind !== "unscheduled").map((e, i) => ({ id: `${e.round}-${i}`, date: e.date!, time: e.kind === "play_by" ? null : e.time, court: e.court, title: e.label, subtitle: `R${e.round}`, kind: e.kind === "proposed" ? "proposed" : e.kind === "play_by" ? "play_by" : "confirmed", state: e.status === "completed" ? "completed" : "upcoming" }))} />
      {entries.some((e) => e.kind === "unscheduled") && <p className="text-[11px] text-muted-foreground">{entries.filter((e) => e.kind === "unscheduled").length} match(es) not scheduled yet.</p>}
    </div>
  );
}
function fmtCalDay(d: string) {
  const [y, m, da] = d.split("-").map(Number);
  if (!y) return d;
  const dt = new Date(Date.UTC(y, m - 1, da));
  return `${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dt.getUTCDay()]} ${da} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`;
}
