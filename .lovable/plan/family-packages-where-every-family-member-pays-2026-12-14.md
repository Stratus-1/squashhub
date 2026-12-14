# Family packages where every family member pays

## How it works today (checked in the app)

- A family is already a stored link: one main member plus the people added to him, each with a relationship (spouse, child, other). So SquashHub does know who belongs to whom.
- Only the main member can build it, from My Account, and a club admin approves each addition. There is no place in Club Admin to link existing members into a family.
- A package has one "Additional Family Member" fee. Everyone added gets that one fee, so a child cannot get Family Jnr (R910) while the spouse gets Family Second (R1,805).
- The added members' fees are moved to the main member: they show only on his account and he is the only one who can pay them.
- Gordon's Bay (9 families) and Nelspruit (7 families) use it this way. Durbanville has no families linked yet.

## What changes

### 1. A fee per kind of family member
On the Family package card under Fees, instead of one "Additional Family Member fee":

- Spouse / partner fee (Durbanville: Family Second, R1,805)
- Child / dependent fee (Durbanville: Family Jnr 1, R910), with an optional different fee from the second child onwards (Family Jnr 2)
- Other family member fee (optional)

A club can have more than one package (Durbanville: Family and Dual, each with its own second-member fee). Clubs that have one additional fee today keep it for all three.

### 2. Who pays: a choice per club
New setting on the same card:

- **Main member pays for everyone** – as today. Gordon's Bay and Nelspruit stay on this, unchanged.
- **Each member is invoiced, main member may pay for all** – new, switched on for Durbanville.

With the second choice:

- Every family member gets his own invoice on his own account, with the renewal and due dates added today.
- The main member gets pay access to each family member's account straight away, with no request to accept. Fees only, never bookings or anything else.
- A family member without an own email address (a child) has his invoice sent to the main member.

### 3. Linking families in Club Admin
A new "Families" view in Club Admin → Members:

- Pick the main member, then add members with a relationship. Each one's membership type is set from the fees in point 1, and the admin can change it before saving.
- A "Suggested families" list to make it quick: members sharing a surname with the same address, phone or email, and members already on matching types (Dual Principle with Dual Second, Family Principle with Family Second / Jnr). The admin confirms each suggestion; nothing links by itself.
- Remove a member from a family, or change the main member.
- A family linked by an admin is active at once (the admin is the approver). Each adult linked gets one in-app notice that the main member can now see and pay his membership fees.
- Members can still build their own family from My Account with admin approval, as today.

### 4. Paying
- **Main member's invoice email:** lists his own fee and each family member's fee, with two buttons: "Pay for the whole family – R5,430" and "Pay my own fee – R1,805". One card payment settles every invoice it covers; each fee is marked paid on its own member's account and the receipt shows whose fees were paid.
- **Family member's invoice email:** his own fee and Pay now, plus a line that the main member may also pay it.
- **My Account (main member):** a "My family" section listing each member's unpaid fee with tick boxes and "Pay selected", all ticked by default.
- **Monthly payments:** one recurring payment per member account, as you suggested. The main member can set each one up from My Account with his own card; a family member can set up his own. No combined monthly payment in this mode. Clubs on "Main member pays for everyone" keep their combined monthly payment.
- A fee already paid by one person cannot be paid again by the other; an overpayment stays as credit on the payer's account.

## Durbanville
- Family package: Family Principle (main), Family Second (spouse), Family Jnr 1 (first child), Family Jnr 2 (further children).
- Dual package: Dual Principle (main), Dual Second (spouse).
- Who pays: each member invoiced, main member may pay for all.
- The 9 Dual Principle and 9 Dual Second members are offered as suggested families for the admin to confirm. No invoices are created by this work.

## Open points I have assumed
- Admin linking needs no acceptance from the family member, only a notice.
- The second child onwards uses Family Jnr 2 when the club sets it, otherwise the same child fee.
- Leaving a family returns the member to the membership type the admin chooses, as today.

## Technical details
- Additive schema: on `member_fee_categories` add `family_spouse_category_id`, `family_child_category_id`, `family_next_child_category_id`, `family_other_category_id` (fallback to existing `family_additional_category_id`); on `clubs` add `family_billing_mode` (`primary_pays` default, `each_invoiced`).
- `_chairman_family_activate_approved`: choose the category by relationship and child order; in `each_invoiced` mode leave `paid_by_member_id` empty, set `family_group_id` on the fee, and create an active fees-only row in `member_account_delegations` (main member as delegate) through a private writer; removal revokes it.
- New admin RPCs (members permission, club-scoped, audited): link/unlink member, change main member, list suggestions (read-only). Reuse the existing atomic family writer so category and fee changes stay in one place.
- Family payment: extend the signed invoice Pay link with a family purpose that takes the fee list and amounts only from saved unpaid invoices of the group; settlement marks each fee through the existing fee-paid path (idempotent per fee) under one payment session, following the club's active card provider.
- `send-renewal-invoices` and the invoice template: family breakdown and the two buttons for the main member; redirect child invoices without an email to the main member.
- My Account: family section built on the existing delegation "pay for someone else" data; `PaymentMethodsCard` keeps the combined family amount only in `primary_pays` mode.
- Tests: category by relationship and child order; both billing modes; one family payment settles each fee once; a fee paid by the member cannot be paid again by the main member; Gordon's Bay / Nelspruit behaviour unchanged.
- Player app: no change; the family member's own fee appears on his own account figures.

## Optional ideas
- Read families straight from the club's member spreadsheet when it carries a family reference.
- A combined monthly payment for the whole family in the new mode.
