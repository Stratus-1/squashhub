# Committee Assistance: committee meetings, AGM and approvals in one place

## What changes for you

The "Approvals" entry in Club Admin becomes **Committee Assistance** ("Meetings, minutes and committee sign-off"). It opens with three tabs:

```text
Committee Assistance
├── Committee meetings   (new)
├── AGM                  (meeting, agenda, reports and minutes move here)
└── Committee approvals  (today's Approvals screen, unchanged)
```

Old links to Approvals keep working and open the third tab.

## Tab 1 – Committee meetings (new)

1. **Schedule a meeting**: date, time, venue and a proposed agenda. The agenda starts with standard points (welcome and apologies, previous minutes, matters arising, treasurer's report, general, next meeting, closure) which can be edited, added, removed and reordered, exactly like the AGM agenda.
2. **Agenda PDF** can be downloaded to share with the committee. No automatic messages are sent.
3. **Generate minutes** after the meeting: the minutes are pre-filled from the meeting details and agenda points, with a section under each point for the discussion and decision, plus attendance and apologies. The secretary edits the wording freely and saves as often as needed (draft).
4. **Send for signature**: the Chairman signs on screen (draw, upload or saved signature – the same signing used for approvals). Until then the PDF is marked "Draft – not signed".
5. **Signed minutes** are locked, the signed PDF is saved in the club's Documents under "Minutes", and a tick decides whether members can see it. Default: committee meeting minutes are not shown to members.
6. A list shows every meeting with its state: Scheduled, Minutes in draft, Awaiting signature, Signed.

## Tab 2 – AGM

1. The AGM **meeting details, agenda points and attached reports** (built last week) are shown and edited here instead of inside Communications.
2. **Generate minutes of meeting**: pre-filled from the AGM date, venue, agenda and attached reports, in the layout of the CSIR minutes I prepared for you (opening and quorum, previous minutes, reports, fees, election of committee, general, closure). Quorum wording, attendance ("as per signed attendance register"), elected committee and fees are editable text – nothing is invented; empty parts are left for the secretary to complete.
3. **Email the draft to members**: AGM minutes are only approved at the next AGM, so they can stay in draft and still go out. "Send draft to members" emails the members a short note with a link to the PDF, clearly marked "Draft – to be approved at the next AGM", and the draft appears in Documents with the same label. It goes through the existing Communications sending, with a test copy to yourself first; nothing is sent automatically.
4. When the next meeting approves them, the secretary records "Approved on <date>", the Chairman signs, and the signed PDF replaces the draft in Documents. Default for AGM minutes: visible to members (can be unticked).
5. AGM **invitations, nominations and voting stay in Communications** as they are today, with a shortcut button in each direction, so the secret-ballot process is not touched.
6. AGMs already held (for example CSIR's) get the "Generate minutes" option too.

## Meeting recordings turned into brief minutes (both meeting tabs)

Yes, this is possible, and it is part of this plan.

1. On a committee meeting or AGM the secretary can **record on the phone/laptop in the app** or **upload a recording** made elsewhere – one recording for the whole meeting, or a separate one under an agenda point.
2. **Write brief minutes from recording**: the recording is turned into text and then into short minutes under each agenda point – what was reported, what was decided, who will do what. Deliberately brief: a few lines per point, no word-for-word account.
3. The result lands in the same editable minutes draft, clearly marked "Drafted from recording – please check". Nothing is final until the secretary has checked the wording and the Chairman has signed. Names, amounts and decisions must be checked by the secretary; the recording can mishear.
4. Anything the secretary already typed is kept; the recording only fills empty points unless the secretary chooses to replace a point.
5. Recordings are private to the people who manage meetings, are never shown to members, and can be deleted by the secretary once the minutes are signed (a suggestion to delete appears after signing).
6. Long meetings: the recording is processed in parts in the background and the screen shows progress; the secretary can leave and come back. The exact maximum length per recording will be confirmed in the first build step and shown on the upload screen.

Cost note: turning a recording into text uses AI credits on each run, so it only runs when the secretary presses the button, once per recording.

## Tab 3 – Committee approvals

Today's Approvals screen moved as it is. No change to how requests, signatures or email links work.

## Who can do what

- **Open Committee Assistance**: office bearers and club admins (same people who see Approvals today). Super Admin sees everything.
- **Schedule meetings, edit agenda and minutes**: Secretary, Chairman and club admins.
- **Sign minutes**: the Chairman (a club admin may sign only where the club has no Chairman appointed).
- **Members**: see only signed minutes that were ticked as visible, in the club's Documents.

## Roll-out

Built for all clubs at once, since it only adds screens and changes no existing data. CSIR is the first real test: you generate the CSIR AGM minutes on screen and compare them with the version 5 document.

## Choices I made – tell me if you want them differently

- Name: "Committee Assistance" (alternative: "Committee & Meetings").
- AGM voting, nominations and invitations stay in Communications; only meeting, agenda, reports and minutes move.
- Committee minutes hidden from members by default; AGM minutes visible by default.
- Only the Chairman signs minutes (no second signature by the Secretary).
- Committee meetings send no emails or WhatsApp messages; only AGM draft or signed minutes can be emailed to members, and only when the secretary presses Send.

## Not included (can follow later)

Committee meeting invitations and attendance replies, action-item tracking, and recognising each speaker's voice.

## Technical details

- Navigation: `ClubAdmin.tsx` tab `approvals` relabelled; new `CommitteeAssistanceTab` with URL-backed sub-tabs (`?tab=approvals&view=meetings|agm|approvals`), default `approvals` when arriving from old links or `/approve` flows. Access check stays `can_use_club_approvals`.
- New table `club_meetings` (club_id, kind `committee`, title, meeting_at, venue, agenda jsonb in the existing `AgendaItem` shape, status) and `club_meeting_minutes` (club_id, meeting_id or agm_ballot_id, content jsonb sections, status draft/awaiting_signature/signed, signed_by_member_id, signature_path, signed_at, document_id, members_visible). RLS on, grants to authenticated/service_role, no client writes: all changes through security-definer RPCs (`meeting_save`, `meeting_minutes_save`, `meeting_minutes_request_signature`, `meeting_minutes_sign`) that check club scope and role (new helper `can_manage_club_meetings`: admins, open `club_offices` secretary/chairman rows; sign = strict chairman, admin fallback only when no chairman, mirroring `guard_permission_allocation`). Signed minutes immutable; an append-only events table records save/sign.
- AGM minutes reference `agm_ballots.id`; agenda keeps being written only by `agm_update_agenda`; ballot, nomination and proxy RPCs untouched. `AgmMeetingCard`/`AgmAgendaEditor` are reused in the AGM tab; `AgmBallotPanel` keeps voting/nominations and links across.
- Reuse `src/lib/agm/agenda.ts` (standard points, clean/move) with a committee standard list; new pure `src/lib/meetings/minutes.ts` (pre-fill from agenda, section model, validation) and `minutes-pdf.ts` (jsPDF, same letterhead approach as `agenda-pdf.ts`, draft watermark, signature block).
- Signature capture reuses `SignaturePad`; signature snapshot stored in the private `club-approvals` bucket path pattern, signed PDF uploaded to `club-documents/<club>/library/` and registered in `club_documents` under the standard "Minutes" category with `source_ref = minutes:<id>` (idempotent) and the chosen `members_visible`, so existing document RLS/storage rules decide member access.
- Recordings: new private bucket `club-meeting-recordings` (path `<club>/<meeting or agm>/<id>`; storage policies via `can_manage_club_meetings`, no member or public read), table `club_meeting_recordings` (meeting/AGM ref, optional agenda item id, path, duration, status queued/transcribing/drafted/failed, transcript text kept server-side only, created_by). In-browser capture with `MediaRecorder` (works in web/PWA and the Capacitor web view; microphone permission prompt on native to be checked on Android/iOS) plus file upload. New edge function `meeting-minutes-draft` (JWT validated in code, caller checked with `can_manage_club_meetings`, zod input): reads the file with the service role, transcribes with the Lovable AI Gateway SDK (`transcribeAudio`, default transcription model), then drafts brief per-agenda-point minutes with the default text model using structured output keyed by agenda item id, and writes only empty sections of the draft through the existing minutes RPC path with an audit event. Explicit button only, one run per recording (status guard), no automatic retries on unknown outcomes; long files split into chunks server-side after confirming the model's input limits from the SDK types. No transcript or audio leaves the club scope; nothing is logged.
- Draft circulation: minutes status adds `draft_circulated` and `approved_at`; the draft PDF is stored like the signed one (`source_ref = minutes:<id>`, title suffixed "(draft)", replaced on signing). Sending creates a Communications campaign from a seeded "AGM draft minutes" template using a logical action key for the document link (no raw URLs), audience = the AGM's invitees/active members, test-send first, via `send-comms-campaign`; no new mail path.
- Tests: minutes pre-fill and section rules, role rules (secretary edits, chairman signs, signed is locked) on a throwaway database, sub-tab routing. Docs: `ARCHITECTURE.md`, issue log, `src/components/club-admin/AGENTS.md`.
- Web/PWA/native: shared React screens only; no native changes, no messaging, no ledger or member-balance changes.
