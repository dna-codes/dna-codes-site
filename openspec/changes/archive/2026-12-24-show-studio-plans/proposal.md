# Proposal

## Why

`/pricing` sells five tiers by application, editor seat and ratifier seat. The product has none of
these. DNA Studio has four plans, and the plan document in `dna-codes-platform` (`billing.json`)
holds them. The agent host enforces that document. The page must show it, and nothing it does not
hold.

Other pages repeat the old model. They say that an agent is an editor seat, that inspectors are
unlimited, and that each surface is included in every paid plan. The homepage's structured data
offers a price for each Action, and Actions are not for sale.

## What Changes

- **Four plans in place of five tiers:** Free, Team, Business and Enterprise. Each paid plan shows
  its price a month when paid yearly and when paid monthly.
- **No seats.** A plan has one price and holds a number of users: 1 on Free, 5 on Team, 50 on
  Business, and agreed on Enterprise. The roles are owner, designer, operator and viewer. Viewers
  and agents are free on every plan and do not count as users.
- **AI credits.** Each plan shows its credits a month for the Studio's own AI. Modeling with the
  customer's own Claude or ChatGPT uses none.
- **A plan pays for the Studio.** The page offers no price for an Action. The fair-use limit on
  hosted Actions is in the small print, with what an Action is.
- **The comparison holds only what the plan document holds.** The rows for applications, history,
  API and agent features, SIEM export, provisioning, marketplace packs and support go.
- **The add-ons go:** extra application, extra editor seat, extra year of history.
- **Business stands out** as the recommended plan. Enterprise shows "Contact" in place of a price.
- **The Business trial** is on the page: 14 days, no card.
- **Every other page agrees.** The product pages and `/llms.txt` use the same plans. The
  structured data stops repeating a price for an Action.
- **The waitlist stays the call to action** until DNA Studio is open.

Out of scope:

- `public/agents/`. `dna-codes-platform` generates it, and removes the Action packs there.
- `/terms`.
- The word "seat" in the product demos. There it names a position in the customer's own company.

## Capabilities

### New Capabilities

- _(none)_

### Modified Capabilities

- `pricing-page`: the DNA Studio plans replace the suite ladder.

## Impact

- **Data:** `src/data/pricing.ts` holds the plans, the features and the roles.
- **Page and widgets:** `src/pages/pricing.astro`, `PricingCards.astro`, `PricingTable.astro`.
- **Copy:** `/ui-operations`, `/api-operations`, `/agent-operations`, `/operations`, `/llms.txt`.
- **Structured data:** `src/utils/agent-front-door.ts` keeps the free offer and drops the offer
  for each Action.
