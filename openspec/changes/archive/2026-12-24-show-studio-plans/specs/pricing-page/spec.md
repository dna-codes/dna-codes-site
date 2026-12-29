# Spec Delta

## ADDED Requirements

### Requirement: `/pricing` presents the DNA Studio plans

The pricing page SHALL present four plans in this order: Free, Team, Business and Enterprise. Each
plan with a price SHALL show the price a month when paid yearly and the price a month when paid
monthly. Until DNA Studio is open, the page SHALL say so, and SHALL state that the published prices
are the real ones.

#### Scenario: Both prices are visible

- **WHEN** a visitor loads `/pricing`
- **THEN** the Team plan and the Business plan MUST each show a yearly price and a monthly price
- **AND** the visitor MUST NOT need to use a control to see either one

#### Scenario: Enterprise has no published price

- **WHEN** a visitor reads the Enterprise plan
- **THEN** its price MUST read "Contact"

#### Scenario: Enterprise users and AI credits are agreed

- **WHEN** a visitor reads the users or the AI credits of the Enterprise plan
- **THEN** each MUST read as agreed with the customer, and MUST NOT read as having no limit

#### Scenario: One plan is suggested

- **WHEN** a visitor compares the plan cards
- **THEN** the Business card MUST stand out from the others
- **AND** it MUST say "Recommended" in text, and MUST NOT claim how many customers chose it

#### Scenario: The Studio is not open

- **WHEN** a visitor activates the primary action of any plan before DNA Studio is open
- **THEN** they MUST arrive at `/waitlist`

### Requirement: The page shows only what the plan document holds

Every plan name, price, limit and feature on the page SHALL match the plan document that
`dna-codes-platform` holds and the agent host enforces. The site SHALL keep its copy of these values
in one data module, and SHALL NOT state one of them in a page or a component.

#### Scenario: A limit changes

- **WHEN** a plan's user limit changes in the data module
- **THEN** the plan's card and the comparison MUST both show the new limit with no other edit

#### Scenario: A feature is not in the plan document

- **WHEN** a feature is not in the plan document
- **THEN** the comparison MUST NOT have a row for it

### Requirement: A plan pays for the Studio

The page SHALL say that a plan pays for DNA Studio. No page, `/llms.txt` or structured data that
this repository writes SHALL offer a price for an Action or a pack of Actions.

#### Scenario: A reader looks for the price of an Action

- **WHEN** a visitor reads `/pricing`
- **THEN** the page MUST say that Actions are not for sale

#### Scenario: The published agent pricing still has a price for an Action

- **WHEN** `/agents/pricing.json` holds a price for an Action
- **THEN** the site's structured data MUST NOT repeat it

### Requirement: The fair-use limit is in the small print

The page SHALL state each plan's limit on hosted Actions a month as small print, apart from the
plan cards and the comparison. The small print SHALL say what an Action is, what never counts, and
what happens at the limit.

#### Scenario: A reader checks what counts

- **WHEN** a visitor reads the small print
- **THEN** it MUST say that an Action is one thing done for real in the business
- **AND** it MUST say that modeling, reading, approving and rehearsing never count
- **AND** it MUST say that nothing is charged at the limit

### Requirement: The page says who counts as a user

The page SHALL name the roles owner, designer, operator and viewer, and SHALL say which of them
count as users. It SHALL say that viewers and agents are free on every plan.

#### Scenario: A buyer counts their team

- **WHEN** a visitor reads the roles
- **THEN** owner, designer and operator MUST read as counted
- **AND** viewer MUST read as free on every plan

### Requirement: The page says what AI credits are for

Each plan SHALL show its AI credits a month on its card and in the comparison. The page SHALL say
what uses credits, that modeling with the customer's own Claude or ChatGPT uses none, that unused
credits do not carry over, and what stops when they run out.

#### Scenario: A buyer uses their own Claude or ChatGPT

- **WHEN** a visitor reads the AI credits row of the comparison
- **THEN** it MUST say that credits are for the Studio's own AI
- **AND** it MUST say that their own Claude or ChatGPT uses none

### Requirement: The Business trial is stated

The page SHALL state the length of the Business trial, that it takes no card, and that the
organization goes back to Free without a card at the end.

#### Scenario: A reader asks about a trial

- **WHEN** a visitor reads the Business plan
- **THEN** it MUST show the length of the trial and that it takes no card

### Requirement: Every other page agrees with the plans

Any other page that mentions a plan SHALL agree with `/pricing`. It SHALL NOT sell a seat, and SHALL
NOT say that a surface is included in a plan unless the plan document says so.

#### Scenario: A product page answers a question about price

- **WHEN** a visitor reads about price on `/ui-operations`, `/api-operations` or `/agent-operations`
- **THEN** the page MUST say that a plan pays for DNA Studio
- **AND** it MUST link to `/pricing`

#### Scenario: An agent reads the plans

- **WHEN** an agent reads `/llms.txt`
- **THEN** its plan names and prices MUST equal those on `/pricing`

## REMOVED Requirements

### Requirement: `/pricing` presents the real suite ladder

**Reason**: The suite ladder is gone. DNA Studio has four plans.

**Migration**: "`/pricing` presents the DNA Studio plans" replaces it, and keeps the rule that the
published prices are the real ones.

### Requirement: One ladder for the whole suite

**Reason**: A plan pays for DNA Studio. It is not a ladder across the suite.

**Migration**: "A plan pays for the Studio" replaces it.

### Requirement: The free tier's boundary is explained, not just stated

**Reason**: The Free plan has no boundary on production keys. Its limits are users, AI credits,
workspaces and definitions.

**Migration**: None.
