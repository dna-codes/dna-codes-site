# Design

## Context

The plan document is in another repository, and this site builds without it. The site therefore
copies the values.

## Decisions

### D1. One copy, in the shape of the plan document

`PLANS` in `src/data/pricing.ts` has the fields of the document: two prices, `users`, `aiCredits`,
`workspaces`, `definitions`, `actionsPerMonth` and `features`. The cards, the comparison, the
small print and `/llms.txt` derive every label from it.

A limit is a number, `null` or `'agreed'`. `null` reads "No limit". `'agreed'` reads "Contact" in
the comparison. The document leaves out both an unlimited value and an agreed one, so the site says
which it is. To change a limit is to change one value.

### D2. Both prices are on the card

A switch between yearly and monthly hides one of the two numbers. The card shows the yearly price
large and the monthly price under it. The page needs no script.

### D3. The Action limit is small print

An Action is not a thing to buy, so it is not a row in the comparison. The limit is under the
comparison, with what counts and what happens at the limit.

### D4. No surface has a price of its own

The plan document does not name UI, API or Agent Operations. The pages stop saying that a surface
is "included in every paid plan". They say that a surface has no price of its own, and that a plan
pays for the Studio.

### D5. Business is the suggested plan

The Business card has a brighter border, a filled button and the word "Recommended". The old page
marked one tier "Most teams", which is a claim about customers. "Recommended" is not. The plan
document has no such field, so `recommended` is the site's own choice.
