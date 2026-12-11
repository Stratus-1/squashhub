# Court bookings: repeat the names on longer bookings

## What you see now
When a booking covers more than one slot (a double slot, a 90-minute event, a tournament game that runs into the next row), only the first slot shows the names. Every later slot shows a faint "▲ continued".

## What changes
- Every slot a booking covers shows the same names as the first slot: "Player v Partner", the event name for an event, or the reason for a blocked court.
- The word "continued" disappears from the court grid entirely.
- The names look the same in every slot (same size and colour, your own bookings still highlighted), so a long booking reads as one block of repeated names.
- Tournament games that run into the next row repeat the players' names and the category line as well.

## What stays the same
- Tapping any of the slots still opens the same booking details.
- The envelope for "email me if this slot opens" stays on each slot as it is today.
- The hover note with times, lights and fees is unchanged.
- Nothing about bookings, times, fees or lights changes; this is display only.

## Technical details
- `src/pages/Bookings.tsx`, court grid cell (around lines 2592–2715): remove the `isContinuation` branch that renders "▲ continued" so continuation rows fall through to the normal name label; drop the now-unused `isContinuation` constant and update its comment.
- Check in the preview at Riverside on a day with a multi-slot booking that each covered row shows the names and no "continued" text remains.
- Add a line to the court booking visuals memory: multi-slot bookings repeat the names, never "continued".
