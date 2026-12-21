Daniel — Android Player follow-up batch (prepared 21 December 2026; SENT to Daniel by direct Slack message from Willem’s account on 21 December 2026, Slack confirmed delivery; implementation and device checks pending Daniel)

Five older notes were reviewed. Two need an Android change, two are checks only, one needs nothing.

1. CHANGE — New booking screen: Member and shared lights by default (member screen)
- Clubs with `lights_integration_enabled`: a fresh ordinary booking starts with Member and Share light fees selected. No actual member is preselected; show partner selection immediately.
- Keep Visitor and the explicit "I'll pay" choice; keep that choice while a partner is picked; reset the defaults for every fresh booking.
- Other clubs and saved bookings unchanged.

2. CHANGE — Light-fee choice follows the partner (member screen, same dialog as 1)
- Label is "Share light fees" (not "Split 50/50").
- Sharing is only possible with a selected member partner. Solo and visitor bookings show "I'll pay" selected with sharing disabled, and submit booker pays.
- Each player pays at his own membership rate. No server contract change; charging and booking rules unchanged.
- Check on device: select / remove / change partner, visitor, solo submission, reopening the screen.

3. CHECK ONLY — Shelly Bluetooth addresses (admin setup is web-only)
- Web admin now fills and saves the Bluetooth address from the full Shelly ID for court lights, main door and other devices. No Android screen.
- Player keeps reading the saved values: court `relay_ble_mac`, door `shelly_door_ble_mac`, registry `ble_mac`; full-ID fallback only when the address is missing; an explicitly different address stays authoritative. Never copy an address between devices; short / non-MAC IDs must not select another relay.
- Please confirm discovery against a real door, court relay and geyser.

4. CHECK ONLY — Uitsig Champs play-by 8 January 2027 (live data, no code)
- All outstanding Uitsig Champs games, finals and third-place included, are play-by 8 Jan 2027. Refresh tournament / fixture caches and confirm they show "Play by 8 Jan 2027", not a fixed playing date and no court reservation. Results and opponents unchanged.

5. NO ACTION — International club registration
- Web-only form for a new club's owner; Player flows unchanged. The currency note was already sent on 21 December.

Status: items 1–3 are web preview only (publication not confirmed); item 4 is live. None of this was tested on a physical Android device.
