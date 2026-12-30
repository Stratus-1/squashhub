import { CategoryProgressPanel } from "./CategoryProgressPanel";
import { UnavailabilityList } from "@/components/tournaments/PlayerUnavailabilityCard";
import { Fragment, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Check, ChevronRight, Pencil, ArrowLeft, Lock, RotateCcw, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  LIFECYCLE, blockersFor, finalisePrereqs, isOutstanding, lifecycleIndex, loadHandover, loadLifecycle, loadRegistrations,
  nextAction, loadConfirmNeedsPay, rebuildHandoverFromServer, loadLifecycleStrict, paymentWarning, regLabel, saveHandover, saveLifecycle, type BetaLifecycle, type Handover, type LifecycleKey, type RegRow, type EntryGroup,
} from "@/lib/smart-builder/step-handover";
import { StepInformPanel } from "./StepInformPanel";
import { StepInvitePanel } from "./StepInvitePanel";
import { StepGenerateDrawPanel } from "./StepGenerateDrawPanel";
import { MatchDayAccessCard } from "@/components/match-day/MatchDayAccessCard";
import { QrCode, Eye, Shuffle } from "lucide-react";
import { StepRunOverview } from "./StepRunOverview";
import { DailyScheduleSection } from "./DailyScheduleSection";
import { DatesCourtsTimesSection, ProvisionalDrawCard } from "./DatesCourtsTimesSection";
import { dayPlanPilot } from "@/lib/tournaments/day-plan-edit";
import { PlayerNotificationsSection } from "./PlayerNotificationsSection";
import { PendingDrawNoticePrompt } from "./PendingDrawNoticePrompt";
import { FixtureDrawNoticePrompt } from "./FixtureDrawNoticePrompt";
import { StepSwissRoundsPanel } from "./StepSwissRoundsPanel";
import { StepKnockoutRoundsPanel } from "./StepKnockoutRoundsPanel";
import { StandingsAwardsSection } from "./StandingsAwardsSection";
import { fromExt } from "@/lib/supabase-ext";
import { isDiamondTournament } from "@/lib/tournaments/diamond-guard";
import { Link } from "react-router-dom";
import { TournamentRegistrationsDialog } from "@/components/club-admin/TournamentRegistrationsDialog";
import "./tournament-admin.css";

const money = (c: number) => `R${(c / 100).toFixed(c % 100 ? 2 : 0)}`;

/**
 * Tournament Management (Beta) — where the tournament is, what's done, and ONE next action.
 * Completed stages stay clickable (revisiting never undoes later progress); future stages are locked.
 * Payment status comes from club_champs_registrations.status (the tournament's normal payment flow).
 */
export function StepTournamentManagement({ clubId, tournamentId, onEditSetup, onBack, onUnavailable, requestSetupEdit = false }: {
  /** Called once when this tournament has no Step-by-Step management (older setup): the host opens its existing setup instead. */
  onUnavailable?: () => void;
  /** Card shortcut: uses the same entered-player warning as the existing Edit button. */
  requestSetupEdit?: boolean;
  clubId: string; tournamentId: string; onEditSetup: (at?: "Summary" | "Messaging" | "Guide" | "Schedule") => void; onBack: () => void;
}) {
  const [h, setH] = useState<Handover | null>(() => loadHandover(clubId, tournamentId));
  const [rebuilding, setRebuilding] = useState(() => !loadHandover(clubId, tournamentId));
  useEffect(() => {
    const cached = loadHandover(clubId, tournamentId);
    if (cached && typeof cached.messageTemplate === "string" && typeof cached.invitePreview === "string") { setRebuilding(false); return; }
    let active = true;
    setRebuilding(true);
    rebuildHandoverFromServer(clubId, tournamentId).then((r) => { if (active && r) setH(r); }).catch(() => {}).finally(() => { if (active) setRebuilding(false); });
    return () => { active = false; };
  }, [clubId, tournamentId]);
  const [diamond, setDiamond] = useState<boolean | null>(null);
  useEffect(() => { let active = true; isDiamondTournament(tournamentId).then((yes) => { if (active) setDiamond(yes); }).catch(() => { if (active) setDiamond(true); }); return () => { active = false; }; }, [tournamentId]);
  // Only a tournament with no Step-by-Step record at all is handed to the older setup; a club still
  // loading (or a different club) must never bounce the organiser back to the list.
  useEffect(() => {
    if (h || rebuilding || diamond !== false) return;
    let active = true;
    // A Step-by-Step tournament that still cannot be opened here belongs to another club (stale link): show this club's list.
    loadLifecycleStrict(tournamentId).then((l) => { if (!active) return; if (!l) onUnavailable?.(); else onBack(); }).catch(() => { if (active) onBack(); });
    return () => { active = false; };
  }, [h, rebuilding, diamond, tournamentId]); // eslint-disable-line react-hooks/exhaustive-deps
  const clubParam = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("club") : null;
  const [open, setOpen] = useState(false);
  const [regs, setRegs] = useState<{ rows: RegRow[]; feeCents: number; invitedCount?: number; entries?: EntryGroup[] | null } | null>(null);
  const [showRegs, setShowRegs] = useState(false);
  const [view, setView] = useState<LifecycleKey | null>(null);
  const [drawOpen, setDrawOpen] = useState(true);
  const [payDlg, setPayDlg] = useState<any>(null);
  const openPayments = async () => { const { data } = await fromExt("club_champs").select("*").eq("id", tournamentId).maybeSingle(); if (data) setPayDlg(data); };
  const [_unpaidOk, _setUnpaidOk] = useState(false);
  const [editWarn, setEditWarn] = useState<null | "Summary" | "Messaging" | "default">(null);
  const reloadRegs = () => loadRegistrations(tournamentId).then(setRegs).catch(() => setRegs({ rows: [], feeCents: 0 }));
  useEffect(() => {
    reloadRegs();
    const onFocus = () => { if (document.visibilityState === "visible") reloadRegs(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [tournamentId]);
  const [life, setLife] = useState<BetaLifecycle | null>(null);
  useEffect(() => {
    loadLifecycle(tournamentId).then((l) => {
      const local = loadHandover(clubId, tournamentId);
      const v: BetaLifecycle = l ?? { stage: local?.stage ?? "invite", completed: local?.completed ?? ["planning"] };
      setLife(v);
      if (!l) saveLifecycle(tournamentId, v).catch(() => {});
      if (local) { const n = { ...local, stage: v.stage, completed: v.completed }; saveHandover(n); setH(n); }
    });
  }, [clubId, tournamentId]);
  const setLifecycle = async (wanted: BetaLifecycle) => {
    // Only the lifecycle step changes here: merge it onto the tournament's latest saved copy, so a page
    // opened earlier never writes back an older setup (answers, format plan, notices) over newer edits.
    const latest = (await loadLifecycle(tournamentId)) ?? wanted;
    const l: BetaLifecycle = { ...latest, stage: wanted.stage, completed: wanted.completed };
    await saveLifecycle(tournamentId, l);
    setLife(l);
    setH((cur) => { if (!cur) return cur; const n = { ...cur, stage: l.stage, completed: l.completed, informedAt: l.inform?.at ?? cur.informedAt }; saveHandover(n); return n; });
  };
  const [needPay, setNeedPay] = useState(false);
  const [pendingTick, setPendingTick] = useState(0);
  const [daysTick, setDaysTick] = useState(0); // Dates, courts & times saved: the Daily schedule re-reads the record
  const [qrOpen, setQrOpen] = useState(false); // must stay above the early returns below
  const [noticeSlot, setNoticeSlot] = useState<HTMLElement | null>(null); // last section of the page: the draw message editor
  useEffect(() => { if (h?.feeDue) loadConfirmNeedsPay(tournamentId).then(setNeedPay).catch(() => {}); }, [tournamentId, h?.feeDue]);
  const setupEditRequested = useRef(false);
  useEffect(() => {
    if (!requestSetupEdit || setupEditRequested.current || rebuilding || diamond !== false || !h || !life) return;
    setupEditRequested.current = true;
    if (lifecycleIndex(h.stage) >= lifecycleIndex("registrations")) setEditWarn("default");
    else onEditSetup();
  }, [requestSetupEdit, rebuilding, diamond, h, life, onEditSetup]);
  if (diamond !== false) return diamond ? <div className="text-sm">Diamond League keeps its existing tournament view. <Link className="underline" to={`/club-champs/${tournamentId}`}>Open tournament</Link></div> : null;
  if (!h && rebuilding) return <div className="text-sm text-muted-foreground">Loading tournament…</div>;
  if (!h) return <div className="text-sm">This tournament's management record isn't on this device. <Button variant="link" onClick={onBack}>Back</Button></div>;
  const advance = (from: LifecycleKey, to: LifecycleKey) => {
    const n = { ...h, stage: to, completed: [...new Set([...h.completed, from])] as LifecycleKey[] };
    saveHandover(n); setH(n); setView(null);
    if (life) setLifecycle({ ...life, stage: n.stage, completed: n.completed }).catch(() => {});
  };
  const cur = lifecycleIndex(h.stage);
  const shown: LifecycleKey = view ?? h.stage;
  const revisiting = shown !== h.stage;
  const invitesSent = h.stage === "invite" && h.mode === "invite" && life?.invite?.method === "sent";
  const next = invitesSent
    ? { title: "Invitations already sent", detail: "Review delivery below. You do not need to invite everyone again.", available: true }
    : nextAction(h);
  const blockers = blockersFor(h, shown);
  const later = h.deferred.filter((d) => lifecycleIndex(d.neededAt) > cur);
  const rows = regs?.rows ?? [];
  const owing = rows.filter((r) => isOutstanding(r.status, h.feeDue));
  const paid = rows.filter((r) => r.status === "paid" || r.status === "waived").length;
  const onAccount = rows.filter((r) => r.status === "on_account").length;
  const prereqs = finalisePrereqs(rows, h.feeDue, needPay);
  const payWarn = paymentWarning(rows, h.feeDue);
  const pairs = rows.filter((r) => r.partnerName).length;
  // Anything past Invite means real registrations / payments may depend on setup.
  const downstream = cur >= lifecycleIndex("registrations");
  const askEdit = (at?: "Summary" | "Messaging") => downstream ? setEditWarn(at ?? "default") : onEditSetup(at);

  // Pilot layout: Dates, courts & times → the draw step with the Daily schedule → the stage panel → messages last.
  const drawFirst = dayPlanPilot(clubId);
  // Pilot: the draw step is always in the Daily schedule box once the tournament reached Generate draw (read-only
  // when a draw exists), so the provisional draw never depends on first opening the "Generate draw" chip.
  const drawAlways = drawFirst && cur >= lifecycleIndex("generate");
  const drawPanel = shown === "generate" || drawAlways ? (
    <StepGenerateDrawPanel reloadKey={daysTick} noticeSlot={drawFirst ? noticeSlot : undefined} clubId={clubId} tournamentId={tournamentId} revisiting={drawAlways ? h.stage !== "generate" : revisiting} onEditSetup={() => askEdit()}
      onDrawDeleted={async () => {
        // The server put the tournament back on "Generate draw & fixtures": mirror it here.
        const l = await loadLifecycle(tournamentId).catch(() => null);
        if (l) { setLife(l); setH((cur) => { if (!cur) return cur; const n = { ...cur, stage: l.stage, completed: l.completed ?? [] }; saveHandover(n); return n; }); }
        setView(null); setDaysTick((n) => n + 1); setPendingTick((n) => n + 1);
      }}
      onGenerated={() => { if (h.stage === "generate") advance("generate", "activate"); setPendingTick((n) => n + 1); }} />
  ) : null;
  const dailySection = !qrOpen && cur >= lifecycleIndex("generate")
    ? <DailyScheduleSection tournamentId={tournamentId} reloadKey={pendingTick + daysTick * 1000} />
    : null;
  // Pilot: draw generation is its own collapsible box between Dates, courts & times and the Daily schedule.
  // The panel stays mounted while closed so the draw-message section it feeds keeps showing.
  const drawSection = !qrOpen && drawFirst && drawPanel ? (
    <Card className="border-primary/50"><CardContent className="space-y-3 p-4 text-xs">
      <Button variant="ghost" aria-expanded={drawOpen} className="flex h-auto w-full items-center justify-between rounded-md bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-500 hover:text-white" onClick={() => setDrawOpen(!drawOpen)}>
        <span className="flex items-center gap-2"><Shuffle className="h-4 w-4" />Draw generation</span><span>{drawOpen ? "Hide ▲" : "Open ▼"}</span>
      </Button>
      <div className={drawOpen ? "space-y-3" : "hidden"}>
        <p className="text-muted-foreground">Once the days, courts, times and primary categories above are saved, generate the provisional draw here. Then confirm it as final, or choose daily release & manual allocation. You can adjust games by hand in the Daily schedule below at any time.</p>
        {drawPanel}
        <ProvisionalDrawCard tournamentId={tournamentId} reloadKey={pendingTick + daysTick * 1000} onChanged={() => { setDaysTick((n) => n + 1); setPendingTick((n) => n + 1); }} />
      </div>
    </CardContent></Card>
  ) : null;

  return (
    <div className="tournament-admin space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}><ArrowLeft className="mr-1 h-4 w-4" />Tournaments</Button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 truncate text-2xl font-bold tracking-tight">{h.name}</h1>
            <span className={cn("shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
              h.stage === "running" ? "border-primary bg-primary/10 text-primary" : h.stage === "complete" ? "border-border bg-muted text-muted-foreground" : "border-primary/50 text-primary")}>
              {LIFECYCLE[cur].label}
            </span>
          </div>
          <h2 className="text-lg font-semibold">Manage running tournament</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">Manage rounds, draws, fixtures, results and player notifications here. To change the tournament configuration, select <span className="font-medium text-foreground">Edit tournament setup</span>.</p>
          <p className="text-xs text-muted-foreground">{h.kind === "period" ? "Club Championships" : "Once-off / weekend"}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 self-start md:mt-2">
          <Button asChild variant="default" className="shrink-0" title="Open the tournament page players see: fixtures, standings and results">
            <Link to={`/tournaments?champ=${tournamentId}${clubParam ? `&club=${encodeURIComponent(clubParam)}` : ""}`}><Eye className="mr-1 h-4 w-4" />View fixtures &amp; standings</Link>
          </Button>
          <Button variant="outline" className="shrink-0" onClick={onBack}><ListChecks className="mr-1 h-4 w-4" />All tournaments</Button>
          <Button variant="outline" className="shrink-0" onClick={() => askEdit()}><Pencil className="mr-1 h-4 w-4" />Edit tournament setup</Button>
        </div>
      </div>

      <ol aria-label="Tournament lifecycle" className="flex flex-wrap gap-1.5 text-xs">
        {LIFECYCLE.map((l, i) => {
          const done = h.completed.includes(l.key);
          const reachable = (done || i === cur) && l.key !== "planning";
          return (<Fragment key={l.key}>
            {l.key === "invite" && (
              // Not a lifecycle stage: available before informing or inviting players.
              <li><button type="button" onClick={() => setQrOpen((o) => !o)} aria-pressed={qrOpen}
                className={cn("flex items-center gap-1 rounded-full border px-2.5 py-1", qrOpen ? "border-primary bg-primary/10 font-semibold text-primary ring-2 ring-primary/60" : "border-primary/50 text-primary hover:bg-primary/10")}>
                <QrCode className="h-3 w-3" />Tournament link &amp; QR</button></li>
            )}
            {/* "Draw ready" is an internal state, not a separate visible step: the chip is hidden
                unless the tournament is actually sitting at it (then it must remain, as the current stage). */}
            {!(l.key === "activate" && i !== cur) && <li aria-current={i === cur ? "step" : undefined}>
              <button type="button" disabled={!reachable} data-workflow-state={i === cur ? "current" : done ? "complete" : "upcoming"} onClick={() => { setQrOpen(false); setView(i === cur ? null : l.key); }}
                title={reachable ? (i === cur ? "Current stage" : "Revisit — nothing later is undone") : l.key === "planning" ? "Use Edit tournament setup" : "Locked until earlier stages are done"}
                className={cn("flex items-center gap-1 rounded-full border px-2.5 py-1",
                  i === cur ? "border-primary bg-primary font-semibold text-primary-foreground" : done ? "border-primary/50 text-primary hover:bg-primary/10" : "border-border text-muted-foreground",
                  shown === l.key && i !== cur && "ring-2 ring-primary/60")}>
                {done && <Check className="h-3 w-3" />}{!done && i > cur && <Lock className="h-3 w-3" />}{l.label}{done && i !== cur && l.key !== "planning" && <span className="ml-1 text-[10px] opacity-80">· Completed ✓ · View / manage</span>}
              </button>
            </li>}
          </Fragment>);
        })}
      </ol>

      {qrOpen && (
        <Card><CardContent className="space-y-2 p-4">
          <p className="text-xs text-muted-foreground">The tournament link is created with the tournament — every draw, reminder and entry email carries this same link. Print the QR for the venue.</p>
          <MatchDayAccessCard kind="tournament" competitionId={tournamentId} competitionName={h.name} />
          <Button onClick={() => { setQrOpen(false); setView(null); }}>Back to current stage<ChevronRight className="ml-1 h-4 w-4" /></Button>
        </CardContent></Card>
      )}

      {/* One page and one saved record for days, courts and hours — sits before Generate draw. Riverside pilot first. */}
      {!qrOpen && dayPlanPilot(clubId) && <DatesCourtsTimesSection clubId={clubId} tournamentId={tournamentId} period={h.kind === "period"} reloadKey={pendingTick} onEditSchedule={() => onEditSetup("Schedule")} onChanged={() => setDaysTick((n) => n + 1)} />}

      {/* Pilot: the draw step (generate, provisional draw, confirm) and the Daily schedule share the second box, above the stage panel. */}
      {drawSection}
      {drawFirst && dailySection}

      {/* The link & QR tab shows only the link card; the stage panel (incl. Generate draw & fixtures) is hidden so nothing is duplicated. */}
      {!qrOpen && (
      <Card className="tournament-primary-panel border-primary/50"><CardContent className="space-y-3 p-4">
        {revisiting ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-muted/40 p-2 text-xs">
            <span>Revisiting <b>{LIFECYCLE[lifecycleIndex(shown)].label}</b> (completed). The tournament stays at <b>{LIFECYCLE[cur].label}</b> — nothing later is undone.</span>
            <Button size="sm" variant="outline" onClick={() => setView(null)}><RotateCcw className="mr-1 h-3 w-3" />Back to current stage</Button>
          </div>
        ) : <div className="tournament-next-action">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">Next action</div>
          <div className="text-base font-semibold">{next.title}</div>
          <p className="text-sm text-muted-foreground">{next.detail}</p>
        </div>}
        {shown === "invite" && blockers.length > 0 && (
          <div role="alert" className="space-y-2 rounded border border-destructive/50 bg-destructive/10 p-3 text-sm">
            <div className="font-semibold">Decide these first (you chose "Decide later")</div>
            <ul className="list-disc space-y-1 pl-5">
              {blockers.map((d) => <li key={d.id}><span className="font-medium">{d.label}</span>: {d.why}</li>)}
            </ul>
            <Button size="sm" variant="outline" onClick={() => askEdit()}>Decide now in setup</Button>
          </div>
        )}
        {shown === "invite" && h.mode === "inform" && life && blockers.length === 0 && (
          <StepInformPanel h={h} lifecycle={life} onLifecycle={setLifecycle} onAddGroup={() => askEdit("Messaging")} />
        )}
      {shown === "invite" && h.mode !== "inform" && (
        <>
          {!open && !invitesSent
            ? <Button disabled={blockers.length > 0} title={blockers.map((d) => `${d.label}: ${d.why}`).join("\n")} onClick={() => setOpen(true)}>Invite players<ChevronRight className="ml-1 h-4 w-4" /></Button>
            : <StepInvitePanel h={h} lifecycle={life} onLifecycle={setLifecycle} onSent={reloadRegs} />}
        </>
      )}
        {shown === "registrations" && (
          <div className="space-y-2 text-xs">
            {life?.inform && <p className="text-muted-foreground">Players {life.inform.method === "sent" ? "notified through SquashHub" : "recorded as told outside SquashHub"} {new Date(life.inform.at).toLocaleString()}{life.inform.note ? ` · ${life.inform.note}` : ""}.</p>}
            {!revisiting && (prereqs.length
              ? <div className="rounded border border-destructive/50 bg-destructive/10 p-2 font-medium">Can't finalise yet: {prereqs.join(" · ")}</div>
              : payWarn
                ? <div className="rounded border border-destructive/50 bg-destructive/10 p-2">
                    <div className="font-medium">{payWarn}</div>
                    <div className="text-muted-foreground">This tournament confirms entries without payment (\"Must the fee be paid before the entry is confirmed?\" = No), so this doesn't block you. The fees stay genuinely outstanding. Players pay with the Pay button on their notification or on their tournament page; payments show here after Refresh.</div>
                  </div>
                : <div className="rounded border border-primary/50 bg-primary/10 p-2 font-medium">Every entry is {h.feeDue ? "paid or waived" : "in"} — you can finalise entries.</div>)}
            <div className="flex flex-wrap gap-2">
              {!revisiting && <Button disabled={prereqs.length > 0} title={prereqs.join(" · ")} onClick={() => { if (!payWarn || confirm(`${payWarn}. Finalise entries anyway? Unpaid players stay unpaid and can still pay later.`)) advance("registrations", "finalise"); }}>
                {prereqs.length ? <Lock className="mr-1 h-4 w-4" /> : null}Close registrations & finalise entries<ChevronRight className="ml-1 h-4 w-4" />
              </Button>}
              <Button variant="outline" size="sm" onClick={reloadRegs}>Refresh payments</Button>
              {h.feeDue && <Button variant="outline" size="sm" onClick={openPayments}>Record a payment / waive (admin)</Button>}
            </div>
          </div>
        )}
        {shown === "finalise" && (
          <div className="space-y-2 text-xs">
            <div className="font-medium">Actual entries vs your estimate</div>
            <ul className="space-y-0.5">
              {(h.expected ?? []).map((e) => <li key={e.label}>{e.label}: <span className="text-muted-foreground">expected {e.expected ?? "not estimated"}{e.doubles ? " pairs" : ""}</span></li>)}
              <li className="font-medium">Entered now: {regs ? `${Math.floor(pairs / 2) || pairs} pair${pairs === 1 ? "" : "s"} · ${rows.length} players${h.feeDue ? ` · ${owing.length} payment outstanding` : ""}` : "loading…"}</li>
            </ul>
            {(() => {
              const why = [...prereqs, ...blockers.map((d) => `"${d.label}" is still "Decide later"`)];
              return <>
                {payWarn && <p className="text-destructive">{payWarn} — this doesn't block the draw because entries are confirmed without payment.</p>}
                {why.length
                  ? <><Button disabled><Lock className="mr-1 h-4 w-4" />Generate draw & fixtures</Button><Button variant="outline" className="ml-2" onClick={() => onEditSetup("Guide")}>Review / Finalise Structure & Format</Button><p className="text-destructive">Blocked because: {why.join(" · ")}. Decide {why.length === 1 ? "it" : "them"} in setup to unlock.</p></>
                  : <><Button onClick={() => { if (revisiting) { setView(null); return; } if (!payWarn || confirm(`${payWarn}. Continue anyway?`)) advance("finalise", "generate"); }}>{revisiting ? "Continue to current stage" : "Continue to Generate draw & fixtures"}<ChevronRight className="ml-1 h-4 w-4" /></Button>
                      <Button variant="outline" className="ml-2" onClick={() => onEditSetup("Guide")}>Review / Finalise Structure & Format</Button>
                      <p className="text-muted-foreground">Prerequisites are met. Next you confirm the final format, preview the draw and generate it.</p></>}
              </>;
            })()}
          </div>
        )}
        {!drawFirst && drawPanel}
        {shown === "generate" && diamond === false && <StandingsAwardsSection tournamentId={tournamentId} />}
        {revisiting && shown === "generate" && diamond === false && <StepSwissRoundsPanel clubId={clubId} tournamentId={tournamentId} onSetupRound={() => onEditSetup("Schedule")} />}
        {diamond === false && <CategoryProgressPanel tournamentId={tournamentId} />}
        {!revisiting && diamond === false && <StepKnockoutRoundsPanel tournamentId={tournamentId} plan={life?.format_plan as any} />}
        {!revisiting && (
          <StepRunOverview clubId={clubId} tournamentId={tournamentId} plan={life?.format_plan as any}
            renderNextActions={(states, openStage) => <StepSwissRoundsPanel clubId={clubId} tournamentId={tournamentId} onSetupRound={() => onEditSetup("Schedule")} stageStates={states} onOpenStage={openStage} />}
            onLifecycle={(to) => {
              if (!life || lifecycleIndex(to) <= cur) return;
              const done = LIFECYCLE.slice(0, lifecycleIndex(to)).map((l) => l.key) as LifecycleKey[];
              setLifecycle({ ...life, stage: to, completed: [...new Set([...life.completed, ...done])] as LifecycleKey[] }).catch(() => {});
            }} />
        )}
      </CardContent></Card>
      )}

      <PendingDrawNoticePrompt clubId={clubId} tournamentId={tournamentId} tournamentName={h.name} reloadKey={pendingTick} />
      <FixtureDrawNoticePrompt clubId={clubId} tournamentId={tournamentId} reloadKey={pendingTick} />
      {!drawFirst && dailySection}
      {/* Messages are the last section; the draw step shows its message editor here (collapsed) in the pilot. */}
      <div ref={setNoticeSlot} className="empty:hidden" />
      {!qrOpen && cur >= lifecycleIndex("generate") && <PlayerNotificationsSection clubId={clubId} tournamentId={tournamentId} tournamentName={h.name} />}

      <div className="grid gap-3 md:grid-cols-2 text-xs">
        <div className="rounded border border-border p-3">
          <div className="mb-1 font-semibold">Entries &amp; payment status</div>
          {regs ? <div>{rows.length} entered{h.feeDue ? ` · ${paid + onAccount} fee${paid + onAccount === 1 ? "" : "s"} settled (${paid} paid · ${onAccount} charged to member account) · ${owing.length} outstanding${owing.length ? ` (${money(owing.reduce((s, r) => s + r.owesCents, 0))} due)` : ""}` : ""}</div> : "Loading…"}
          {(regs?.invitedCount ?? 0) > 0 && <div className="text-muted-foreground">{regs!.invitedCount} invited, not entered yet — no fee is owed until a player enters.</div>}
          <div className="text-muted-foreground">Entering a player never marks them as paid.</div>
          {rows.length > 0 && <button type="button" className="mt-1 text-primary underline" onClick={() => setShowRegs((v) => !v)}>{showRegs ? "Hide players" : "Show players"}</button>}
          {showRegs && regs?.entries?.length ? <div className="mt-1 space-y-2">{regs.entries.map((g) => (
            <div key={String(g.group ?? "none")}>
              <div className="font-semibold">{g.category ?? "Entries"}{g.pairCount ? <span className="font-normal text-muted-foreground"> · {g.pairCount} pair{g.pairCount === 1 ? "" : "s"}</span> : null}</div>
              <ul className="mt-0.5 divide-y divide-border rounded border border-border">{g.lines.map((l) => (
                <li key={l.key} className="space-y-0.5 px-2 py-1">
                  {l.people.map((p) => (
                    <div key={p.memberId} className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span>{p.name}</span>
                      <span className={p.tone === "due" ? "text-destructive" : p.tone === "ok" ? "text-primary" : "text-muted-foreground"}>{p.text}</span>
                    </div>
                  ))}
                  {l.needsPartner && <div className="text-muted-foreground">No partner yet</div>}
                  {l.pair === "awaiting" && <div className="text-muted-foreground">Pair not confirmed yet — waiting for payment</div>}
                </li>
              ))}</ul>
            </div>
          ))}</div> : null}
          {showRegs && !regs?.entries?.length && <ul className="mt-1 divide-y divide-border rounded border border-border">{rows.map((r) => (
            <li key={r.memberId} className="flex flex-wrap justify-between gap-2 px-2 py-1">
              <span>{r.name}{r.partners?.length ? <span className="text-muted-foreground"> + {r.partners.map((p) => `${p.name}${p.category ? ` (${p.category}${p.confirmed ? "" : ", awaiting payment"})` : p.confirmed ? "" : " (awaiting payment)"}`).join(" · ")}</span> : r.partnerName ? <span className="text-muted-foreground"> + {r.partnerName}</span> : null}
                {r.noPartnerEvents?.length ? <span className="text-muted-foreground"> · {r.noPartnerEvents.join(", ")}: no partner yet</span> : null}</span>
              <span className="flex flex-col items-start text-left">
                {r.coveredBy?.map((c, i) => <span key={`c${i}`} className="text-primary">{c.category ? `${c.category} paid by ${c.name}` : `Paid by ${c.name}`}</span>)}
                {h.feeDue && r.owesCents > 0
                  ? <span className="text-destructive">{r.coveredBy?.length && r.unpaidEvents?.length ? `${r.unpaidEvents.join(", ")}: ` : ""}{regLabel(r.status, h.feeDue, needPay)} · {money(r.owesCents)}</span>
                  : <span className={isOutstanding(r.status, h.feeDue) && !r.coveredBy?.length ? "text-destructive" : "text-primary"}>{r.coveredBy?.length && isOutstanding(r.status, h.feeDue) ? "Entered" : regLabel(r.status, h.feeDue, needPay)}</span>}
                {r.coversFor?.length ? <span className="text-muted-foreground">also paid for {r.coversFor.map((c) => `${c.name}${c.category ? ` (${c.category})` : ""}`).join(", ")}</span> : null}
              </span>
            </li>
          ))}</ul>}
        </div>
        {(life as any)?.invite?.allowUnavailability && (
          <div className="rounded border border-border p-3">
            <div className="mb-1 font-semibold">Times players can't play</div>
            <UnavailabilityList champId={tournamentId} />
          </div>
        )}
        <div className="rounded border border-border p-3">
          <div className="mb-1 font-semibold">Decided later — coming up</div>
          {later.length ? <ul className="space-y-0.5">{later.map((d) => <li key={d.id}>{d.label} <span className="text-muted-foreground">· at {LIFECYCLE[lifecycleIndex(d.neededAt)].label}</span></li>)}</ul> : <div className="text-muted-foreground">Nothing outstanding.</div>}
        </div>
      </div>

      {payDlg && <TournamentRegistrationsDialog open onOpenChange={(v) => { if (!v) { setPayDlg(null); reloadRegs(); } }} champ={payDlg} clubId={clubId} />}
      <AlertDialog open={!!editWarn} onOpenChange={(o) => !o && setEditWarn(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Players are already entered</AlertDialogTitle>
            <AlertDialogDescription>
              This tournament is at "{LIFECYCLE[cur].label}". Changing players, pairs, categories or the entry fee can affect existing registrations and payments.
              Saving updates the same tournament (no duplicate) and never deletes registrations or payments already made — but players already informed won't be told about changes automatically.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const at = editWarn; setEditWarn(null); onEditSetup(at === "default" ? undefined : at ?? undefined); }}>Edit anyway</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
