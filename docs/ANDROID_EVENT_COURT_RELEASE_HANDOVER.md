# Event card clarity and one-date court release — Daniel

Status: prepared 21 December 2026, NOT SENT. Hold for Willem’s next complete consolidated batch.

## Web/PWA
Larger green Open; skip/pause amber, court control/resend blue, delete red, labelled controls. New Change courts for one date opens saved upcoming event bookings. Tick courts to release and explicitly confirm. Releasing Court 2 this Thursday keeps Court 1, future Thursdays, the event group and attendance unchanged.

## Android applicability
This is organiser functionality, not a general player action. If the independent Player offers organiser controls, add the same action for organisers or club administrators; otherwise open the existing web event page for this task. Ordinary players must not gain this control. No Bluetooth setup/admin settings change is required.

Cloud schema and authenticated web RPCs are live; the web UI remains preview-only. Native code and physical devices have not been changed or tested. Use the Player’s existing verified identity/service boundary: never expose privileged keys or call as an arbitrary organiser. If the Player service needs an adapter, request it rather than bypassing ownership.

- `event_court_release_options(_event_id uuid)` returns occurrence `id`, `instance_date`, `bookings` (`id`, `court_id`, `court_name`, `start_time`, `end_time`). Empty dates should be omitted by the UI.
- `event_release_courts(_instance_id uuid, _booking_ids uuid[])` requires every active slot for each selected court on that event day. Explicit confirmation only. Creator, club admin or platform admin; one date; before each booking starts; no active lights. Stale or mixed selections fail atomically.
- Refresh event courts and court calendar after success. Do not recreate released court bookings: `club_event_instances.released_court_ids` persists the exception and the server rejects revival.
- Existing booking cancellation triggers own lighting schedule deletion. Check on a physical Shelly-equipped club that the released court has no later event-on action, while the retained court still switches normally. No hardware was exercised in our tests.

Verified: 13 focused tests including isolated SQL permission/timing/atomicity tests; real signed-in CSIR desktop/phone card and read-only picker, no real release. Please confirm native applicability, implementation or web delegation, and real-device checks separately.
