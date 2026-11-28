# ⁹Tournament entries: permanent safeguards

## What is permanent already

Shared permanent fixes include club search, external contacts, gender confirmation, category-specific partners, partner payments and host-club checkout routing. The latest entered/unpaid wording is saved and checked live.

No Frills settings, closing date and individual player/pair repairs are event-specific, not defaults for future tournaments. **Shared fixes are permanent; the complete scenario matrix is not yet proven.**

This is a review plan only. No live entries, balances, pairs, draws or messages will be changed during planning.

## 1. Separate four facts

Track identity/membership, tournament entry, per-category pairing readiness and fee/payment separately. Invited, awaiting verification, entered and withdrawn are not payment statuses.

Viewing is not entering: require explicit player or authorised organiser/proxy action. Pay-before-entry off means confirmed paid/unpaid entrants count; complete pairs cannot be excluded just for unpaid fees. Preserve pay-before-entry when selected.

Keep Paid, Added to account, Waived and Outstanding separate. Entered doubles players can still be waiting for partners; they are not draw-ready.

## 2. Confirm tournament settings before opening entries

Organiser confirms: owner/host, eligible population, singles/doubles per category, gender/age rules, dates, fees/package basis, payment timing/methods, host-member account policy and permitted external partners/guests.

Club search follows eligibility: open national events include all eligible clubs, not three; club/association restrictions remain. Selected invitation clubs are an audience, not an entry restriction unless explicitly configured.

No Frills policy: debit registered genuine Uitsig members' unpaid fees once; outside players pay through tournament links, not home-club accounts. Other organisers must explicitly select their account policy.

## 3. Resolve identity and own-club registration


| Situation                           | Steps and outcome                                                                                                                                                                                                                  |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host member with login              | Sign in; select the correct playing member; reuse membership and any existing entry.                                                                                                                                               |
| Outside member with login           | Select their real eligible membership; enter host tournament, not a new host-club application.                                                                                                                                     |
| Listed at own club, no login        | Verify existing identity; collect missing contacts; offer own-club activation returning to this entry. No duplicate member.                                                                                                        |
| Listed and linked to another login  | Use sign-in/recovery or identity review; never attach a new login merely because a name/email matches.                                                                                                                             |
| Existing club member, not listed    | Search/reuse national person; collect name, gender, email/cell; record existing-unlisted membership pending club confirmation. No joining/automatic league fees.                                                                   |
| Genuine new club applicant          | Use normal application availability and club approval, separately from tournament acceptance. No silent unsigned-club exception.                                                                                                   |
| Club not active on SquashHub        | Preserve existing-listed activation/unlisted linking. Pending tournament participation gives no active membership, billing, ordinary bookings or admin rights. Genuine new applications still obey the existing availability gate. |
| No club / club missing              | Do not choose an arbitrary club or silently create one. Use existing organiser-controlled tournament guest entry only when permitted; public self-entry expansion needs approved eligibility/identity rules.                       |
| Shared family login / several clubs | Explicitly select the actual playing member and club. Shared email does not merge people or choose a sibling.                                                                                                                      |
| Organiser/proxy enters someone      | Record who entered whom, reuse identity, apply the same category/fee rules; personal link reopens that entry.                                                                                                                      |


Name-only claims need organiser verification; association numbers use existing trusted checks. No-email activation needs verified proof, not a name alone. Guests stay subscription-exempt with no ordinary member privileges.

## 4. Details and categories

Show the actual player/club before saving. Collect missing external email/cell through verified, missing-only updates across all entry paths; never overwrite contacts or claim another login silently. Collect missing gender, with verified correction of conflicts—not name guessing.

Men's = men; Ladies = ladies; Mixed doubles = one man + one lady; Open = any eligible combination. Missing gender blocks restricted categories/pairs, not an Open composition. Apply existing age/association rules without DOB scraping. One registration holds separate category entries; reopening retains them.

## 5. Singles and doubles step by step

**Singles:** select allowed category → confirm entry → assess fee once → show payment/account outcome. No partner screen.

**Doubles, for every selected category:**

1. Search existing eligible players, including other eligible clubs. Show available/already-paired players.
2. Reject self-pairing, duplicate person, wrong gender, ineligible club or another active pair in that category.
3. Missing partner: allowed external route → own club/permitted guest → identity search → missing details. No duplicate or implicit active membership.
4. External proxy entry retains the agreed consent declaration and organiser visibility, without compulsory second acceptance. Other nomination/identity-review modes retain their existing requirements.
5. Save a reciprocal pair atomically, separately per category. Different partners in Men's/Ladies and Mixed are valid; singles categories never inherit a pair.
6. Either partner may pay own/both where allowed. Preview category, partner, payer and cover; never choose the wrong category via a latest-pair fallback.
7. Incomplete: “Entered · Waiting for partner”. All required pairs must be ready; loading errors/one ready family pair cannot bypass server checks. Offer retry.
8. Reopen retains saved partners; organiser saves preserve player choices. Post-payment/draw changes require controlled correction, preserving fees/results.

## 6. Fee and payment outcomes


| Scenario                                                  | Required treatment                                                                                                                                              |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registered genuine host member, unpaid, account policy on | Assess/debit configured amount once; distinguish fee assessment, account settlement and money received. No second charge.                                       |
| Registered outside player, unpaid                         | Tournament fee due; host tournament gateway/link; no home-club debit or host-account spending privilege. Internal host billing identity is not host membership. |
| Own fee already paid                                      | Retain payment; charge only real additional categories or unpaid partner share.                                                                                 |
| Partner covers one category                               | Cover that category only, once; leave unrelated categories due.                                                                                                 |
| Own/both fees or package                                  | Use shared fee/package and per-category cover rules; show whose fees and the precise balance.                                                                   |
| Fee added to member account                               | Do not settle the same tournament fee again by card; account debt stays visible until settled.                                                                  |
| EFT/cash claim or payment in progress                     | Awaiting verification, not paid; existing finance/provider authority confirms settlement.                                                                       |
| Cancellation before closing                               | Remove only allowed unpaid charges, including additional categories; preserve paid/invoiced/protected history and audit exceptions.                             |


Aggregate primary fee, additional-category charges and partner cover. An old overall paid label must not hide extra debt—Freddy's R100 is already debited and must not be charged again. Fees/statuses must agree on links, dashboard, organiser lists, statements and reports.

Prove callback recovery between session completion and financial/entry/pair writes. A “completed” session is not proof of completed settlement.

## 7. Confirmation and return links

Show saved categories/pairs, remaining steps, exact fees and separate statuses. Sign-in, activation and payment return to the same entry on the correct club address. Contact saving alone does not activate a login. Keep verified link-only entry/payment usable. Preview emails/links for Willem; Communications and selected channels only, without new automatic reminders or real-player test messages.

## Technical work and release order

1. Verify deployed writers and add failing tests for status/extra-debt mismatches, membership/eligibility gaps, gender/duplicates, ambiguous category payment, incomplete-pair readiness, cancellation cleanup and partial callback settlement.
2. Reuse existing identity/eligibility writers for missing details and registration gaps; no second engine or client-derived authority.
3. Make category pairs, payer choices and repeated saves consistent across organiser/player routes.
4. Aggregate fee lines; separate paid/account-added/waived/outstanding; prove retryable settlement and audited cancellation. No speculative live backfills.
5. Rehearse fresh tournaments at Riverside with synthetic players and sandbox payments. Structural changes stay club-flagged; preserve No Frills and other live draws.
6. Willem signs off, then staged club/regional/national release. Existing-data corrections and real messages require separate approval.

## Proof required before completion

Extend existing join, invite, gender, entry-state, doubles, fee and database tests against current writers, not just old migrations.

Run all scenarios for singles/doubles, club/association/open scope and payment timing on/off, including multiple partners, guests, own/both fees, extra debt and cancellation. Test wrong/revoked/forwarded tokens, closed entries, stale sessions, duplicates/families, ineligible clubs/genders, pair races, repeated saves and failed/out-of-order settlement.

Read back entries, pairs, fees and account totals through player/organiser screens. Verify web/PWA/native activation/payment returns. Viewing/reopening creates no entries, pair changes or charges.

**Done:** fresh tournaments pass the matrix; all statuses agree; outside accounts stay untouched; fees never duplicate; published journeys work. Live financial corrections, mass messaging and historical changes need separate approval.