# Confirmed event reply — Daniel handover

Willem asked that a member who has already confirmed an event day is not asked to confirm again. The PWA event card now says **You have confirmed**, removes **Confirm**, and retains **Withdraw** so the member can still change plans.

## Android Player change

- Use the existing event `myStatus` for the addressed occurrence. When it is `confirmed`, show **You have confirmed** and do not render a Confirm/Accept action.
- Keep the existing ability to change that reply, labelled **Withdraw** rather than Decline. It must continue through the existing occurrence-scoped `join_club_event` reply with `p_response = 'declined'` and the payload's `actions.respondInstanceId`; do not leave the whole recurring series or alter another event day.
- An unanswered invitation still shows **Confirm** and **Decline**. A declined invitation may be changed back to confirmed.
- Refresh the same event/occurrence after a reply so its saved status, rather than a stale card, decides which controls appear. No new backend field or event-rule change is required; `mobile_player_home_payload.events[].myStatus` and `actions.canRespond` already carry the state and permission.

## Status and checks

Website/PWA presentation is preview-only and unpublished. Focused reply-state and notification regressions pass; simulated signed-in browser verification covers confirmed, unanswered and declined states without saving a real reply. No native Player source, physical Android device or real member reply was changed or tested here.

Sent to Daniel via Willem’s Slack on 21 December 2026 in the consolidated batch Willem authorised; Slack confirmed delivery. Native implementation and device checks remain pending.
