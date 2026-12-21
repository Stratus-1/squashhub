# Club member booking poster

## Goal
Add a reusable “Member booking poster” option to the first Club setup page beside the landing-page and QR links. Each club can preview and download its own print-ready guide. CSIR Squash is the first example.

The current Share & QR Code card already appears on the identity step and exports a simple A4 QR poster. Keep its existing landing-page and membership-application QR tools, and add the booking guide alongside them.

## Poster concept
A clean portrait poster with a white background, club logo, navy headings and restrained golden-amber accents. The black-and-white version must retain contrast without relying on colour. No decorative photograph is needed.

Suggested title:
**CSIR Squash — Book your court with SquashHub**

```text
Club logo + club name
BOOK YOUR COURT WITH SQUASHHUB

1  At the club today
   Same-day pitch-up-and-play instructions,
   only where the club offers this option.

2  Book through your club's web app
   Large scan-to-open QR + printed club address
   Short sign-in and booking steps
   Optional Add to Home Screen instruction

3  Mobile apps — in development
   Verified Android download link + QR
   iOS availability stated accurately
   Short, carefully qualified Bluetooth note

Questions? Contact your club committee
Approved contact name / telephone / email
Powered by SquashHub
```

Proposed wording, editable before printing:
- **At the club today:** “For same-day pitch-up-and-play bookings, use the club’s booking computer or court QR link where available. For other bookings, use the app.”
- **Use the web app:** “Scan this QR code or open your club’s address. Sign in, open Courts, choose a date and available slot, then follow the booking steps.”
- **Keep it on your phone:** “Add the club’s web app to your Home Screen for quick access.” Give concise Android/iPhone instructions after confirming them against the app’s installation guidance.
- **Mobile apps:** “The mobile apps are in development.” Show download instructions only for versions with verified availability.
- **Bluetooth:** “The Android app can use Bluetooth with supported club devices when the club’s internet connection is unavailable. Your phone still needs internet to confirm a new booking.” Do not advertise unverified fully offline booking, iOS Bluetooth fallback, or a fixed cancellation problem.

Use one optional screenshot of the current web court calendar, not the Android screens awaiting Daniel’s changes. Omit screenshots by default to keep the printed guide legible. Any included capture must use synthetic or redacted booking details, never members’ personal information.

## Club setup controls
- A clearly labelled **Member booking poster** action in the existing Share & QR Code area.
- A preview editor with **A4 / A3**, **Colour / Black-and-white**, and **Download PDF**.
- Default concept: A3 portrait, colour. A4 is 210 × 297 mm; A3 is 297 × 420 mm.
- Automatically use the current club’s saved name, logo and subdomain.
- Use saved club contact details as a starting point; let the administrator approve or replace the committee contact printed on the poster.
- Let the administrator include or omit the same-day club-computer section. This changes poster wording only; it never enables QR booking or alters booking rules.
- Include approved mobile download links when available; otherwise omit their download buttons and QR codes rather than print placeholders.
- Let the administrator review the wording before downloading. Initial editing choices are session-only; no new permanent settings or database changes are required.

## Implementation order
1. Confirm CSIR’s current public club address, relevant court-display availability, committee contact, and official Android/iOS distribution details. The checked app files contain no Play Store or App Store URL; request Willem’s official links if they cannot be verified. Optional store details must not block the web-app poster.
2. Add the preview/editor beside the existing club QR tools, keeping current permissions and existing QR exports unchanged.
3. Prepare the print layout from shared poster data so preview and PDF contain the same text, selected sections and links.
4. Produce all four variants: A4 colour, A4 black-and-white, A3 colour and A3 black-and-white. Use selectable text, crisp QR codes, safe margins and no clipping.
5. Review the CSIR concept in the running app and exercise PDF downloads. Do not publish or distribute the poster before Willem reviews its content.

## Technical details
- Extend the existing `ClubQrShareCard` entry point in `ClubInfoTab`’s identity step. Keep the existing `generateClubQrPoster` use intact for the simple QR posters.
- Reuse the existing jsPDF and QR tooling for the new data-driven poster export; no media generation or extra dependency is needed for the proposed design.
- Verify the canonical production address before encoding printable QR codes. The current public URL helper deliberately uses preview-host `/c/:subdomain` links during preview; printed posters must instead encode the verified public club URL, never localhost or a preview address.
- Keep the main QR high-contrast with a clear quiet zone, including in monochrome. Printed URLs and QR destinations must match.
- Do not add stored settings, upload member screenshots, alter club booking rules, change lighting behaviour or implement Android functionality.
- Include a mobile-friendly save/share fallback for generated PDFs and handle missing logo or download failures clearly.

## Checks
- Focused tests for paper dimensions, section inclusion, production URL selection and absent mobile links.
- Test poster data for two different clubs to ensure names, addresses and contacts do not leak across clubs.
- Signed-in CSIR preview at desktop and phone widths; verify the existing landing/application QR tools still behave normally.
- Download all four PDFs and inspect their page sizes, readable text, monochrome contrast and margins. Decode the generated QR codes and compare them to the intended public destinations.
- Check the newest build results after implementation. No live booking, lighting or Android-device test is needed because their behaviour is unchanged.

## Details awaiting confirmation
The exact committee contact for this poster and official mobile app download addresses will be confirmed before inclusion. The poster must not invent links or claim iOS availability without verification.
