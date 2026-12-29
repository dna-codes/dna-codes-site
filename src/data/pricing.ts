import { WAITLIST_HREF, WAITLIST_TEXT } from '~/navigation';

// The plans of DNA Studio, defined once. The cards and the comparison on /pricing and the
// pricing line in /llms.txt all read from here, so no page states a price or a limit itself.
//
// The values copy the plan document in dna-codes-platform (the `plan` instances of
// billing.json), which the agent host enforces. Add nothing here that document does not hold.

export type PlanKey = 'free' | 'team' | 'business' | 'enterprise';

export type PlanFeature =
  'required-review' | 'single-sign-on' | 'audit-log' | 'directory-sync' | 'audit-streaming' | 'private-hosting';

/** A number, null when the plan has no limit, or 'agreed' when it is agreed with the customer. */
export type Limit = number | null | 'agreed';

export interface Plan {
  key: PlanKey;
  name: string;
  /** Who it is for. */
  description: string;
  /** Dollars a month when paid for a year. Null when priced with the customer. */
  yearlyPrice: number | null;
  /** Dollars a month when paid by the month. Null when priced with the customer. */
  monthlyPrice: number | null;
  /** Owners, designers and operators together. Viewers and agents do not count. */
  users: Limit;
  /** Credits a month for the Studio's own AI. A customer's own Claude or ChatGPT uses none. */
  aiCredits: Limit;
  workspaces: Limit;
  /** DNA documents. */
  definitions: Limit;
  /** Fair use: the Actions DNA Codes hosts in a month. Null when agreed with the customer. */
  actionsPerMonth: number | null;
  features: PlanFeature[];
  /** Days of free use, with no card. */
  trialDays?: number;
  /** The plan the page suggests. The site's own choice: the plan document has no such field. */
  recommended?: boolean;
}

export const PLANS: Plan[] = [
  {
    key: 'free',
    name: 'Free',
    description: 'One person trying it.',
    yearlyPrice: 0,
    monthlyPrice: 0,
    users: 1,
    aiCredits: 100,
    workspaces: 1,
    definitions: 8,
    actionsPerMonth: 500,
    features: [],
  },
  {
    key: 'team',
    name: 'Team',
    description: 'A team that keeps one model of its work and its software.',
    yearlyPrice: 99,
    monthlyPrice: 119,
    users: 5,
    aiCredits: 1_000,
    workspaces: null,
    definitions: null,
    actionsPerMonth: 10_000,
    features: [],
  },
  {
    key: 'business',
    name: 'Business',
    description: 'Several workspaces, with rules on who changes what.',
    yearlyPrice: 399,
    monthlyPrice: 479,
    users: 50,
    aiCredits: 5_000,
    workspaces: null,
    definitions: null,
    actionsPerMonth: 100_000,
    features: ['required-review', 'single-sign-on', 'audit-log'],
    trialDays: 14,
    recommended: true,
  },
  {
    key: 'enterprise',
    name: 'Enterprise',
    description: 'Priced with you.',
    yearlyPrice: null,
    monthlyPrice: null,
    // The plan document leaves both out. They are agreed, not unlimited.
    users: 'agreed',
    aiCredits: 'agreed',
    workspaces: null,
    definitions: null,
    actionsPerMonth: null,
    features: [
      'required-review',
      'single-sign-on',
      'audit-log',
      'directory-sync',
      'audit-streaming',
      'private-hosting',
    ],
  },
];

export const FEATURES: { key: PlanFeature; label: string; note?: string }[] = [
  {
    key: 'required-review',
    label: 'Required review',
    note: 'Another designer approves a change before it is published.',
  },
  { key: 'single-sign-on', label: 'Single sign-on' },
  { key: 'audit-log', label: 'Audit log' },
  { key: 'directory-sync', label: 'Directory sync' },
  { key: 'audit-streaming', label: 'Audit streaming' },
  { key: 'private-hosting', label: 'Private hosting' },
];

export const LIMITS: {
  key: 'users' | 'aiCredits' | 'workspaces' | 'definitions';
  one: string;
  many: string;
  /** Set when the limit starts again each month. */
  per?: string;
  note: string;
}[] = [
  {
    key: 'users',
    one: 'user',
    many: 'users',
    note: 'Owners, designers and operators. Viewers and agents do not count.',
  },
  {
    key: 'aiCredits',
    one: 'AI credit',
    many: 'AI credits',
    per: 'a month',
    note: 'For the Studio’s own AI. Your own Claude or ChatGPT uses none.',
  },
  { key: 'workspaces', one: 'workspace', many: 'workspaces', note: 'Where a team works.' },
  { key: 'definitions', one: 'definition', many: 'definitions', note: 'The DNA documents you keep.' },
];

export interface Role {
  name: string;
  description: string;
  /** Whether a person with this role counts toward the users of a plan. */
  counts: boolean;
}

export const ROLES: Role[] = [
  { name: 'Owner', description: 'Does everything, billing and people included.', counts: true },
  { name: 'Designer', description: 'Changes the model, reviews changes and publishes them.', counts: true },
  {
    name: 'Operator',
    description: 'Works the inbox, performs Actions and decides approvals. Suggests changes to the model.',
    counts: true,
  },
  { name: 'Viewer', description: 'Reads the model and its records, and comments.', counts: false },
];

const number = new Intl.NumberFormat('en-US');

/** What the page shows for anything agreed with the customer. */
const CONTACT = 'Contact';

/** A price in dollars. A null price is agreed with the customer. */
export const priceLabel = (price: number | null) => (price === null ? CONTACT : `$${number.format(price)}`);

/** A limit on its own, for a table cell: "5", "No limit" or "Contact". */
export const limitLabel = (limit: Limit) => {
  if (limit === 'agreed') return CONTACT;
  return limit === null ? 'No limit' : number.format(limit);
};

/** A limit with its noun, for a card: "5 users", "No limit on workspaces" or "Users as agreed". */
export const limitPhrase = (limit: Limit, { one, many, per }: (typeof LIMITS)[number]) => {
  if (limit === 'agreed') return `${sentenceCase(many)} as agreed`;
  if (limit === null) return `No limit on ${many}`;
  return [number.format(limit), limit === 1 ? one : many, per].filter(Boolean).join(' ');
};

export const sentenceCase = (text: string) => text[0].toUpperCase() + text.slice(1);

export const actionsLabel = (actions: number | null) => (actions === null ? CONTACT : number.format(actions));

/** What a plan has that the plan before it does not. */
export function addedFeatures(plan: Plan) {
  const before = PLANS[PLANS.indexOf(plan) - 1]?.features ?? [];
  return FEATURES.filter((f) => plan.features.includes(f.key) && !before.includes(f.key));
}

/** Where every pricing CTA goes until DNA Studio is open. */
export const PRICING_CTA = { text: WAITLIST_TEXT, href: WAITLIST_HREF };
