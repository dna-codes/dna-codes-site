# Tasks

## 1. Data

- [x] 1.1 Replace the five tiers, the feature groups and the add-ons in `src/data/pricing.ts` with
      `PLANS`, `FEATURES`, `LIMITS` and `ROLES`. Check each value against the plan document.

## 2. Page

- [x] 2.1 Show the four plans in `PricingCards.astro`, with both prices and what each plan adds.
- [x] 2.2 Show only the plan document's rows in `PricingTable.astro`.
- [x] 2.3 Rewrite `src/pages/pricing.astro`: the plans, the comparison, the fair-use small print,
      who counts as a user, and the questions. Keep the waitlist as the call to action.

## 3. Every other page

- [x] 3.1 Remove seats, inspectors and "every paid plan" from the product pages and widgets.
- [x] 3.2 Build the pricing line in `/llms.txt` from `PLANS`.
- [x] 3.3 Failing test, then the change: the structured data offers no price for an Action.

## 4. The plans of 2026-12-29

- [x] 4.1 Merge `main`: the Playground and the status labels are gone, so the page names neither.
- [x] 4.2 Set the users of each plan, and add AI credits to the cards, the comparison and the
      questions.
- [x] 4.3 Highlight Business as the recommended plan, and show "Contact" for Enterprise.

## 5. Checks

- [x] 5.1 Run `npm test`, `npm run check` and `npm run build`. Make sure that each passes.
- [x] 5.2 Run `check:agentic`, `check:ax`, `check:keywords` and `check:crawl`. Make sure that each
      passes.
- [x] 5.3 Set a user limit on Team in a scratch build. Make sure that the card and the comparison
      both change. Restore the value.
- [x] 5.4 Check `/pricing` in dark mode at 1440 and 390 pixels wide. Make sure that the page does
      not scroll sideways.
- [x] 5.5 Run `openspec validate show-studio-plans --strict`. Make sure that it passes.
