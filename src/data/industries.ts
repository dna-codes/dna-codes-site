// The six industries in the genome corpus, and the twelve outputs each of them has on its company
// page.
//
// A seventh industry is an entry here plus a genome file. If adding one requires touching a
// renderer, the renderer has industry knowledge in it that belongs in the genome instead.

export type IndustryKey = 'ecommerce' | 'healthcare' | 'ma' | 'security' | 'financial' | 'professional';

export type LayerKey = 'operations' | 'product' | 'technology';

export type OutputId =
  // Operations
  | 'process-flow'
  | 'sop'
  | 'key-positions'
  | 'raci'
  | 'policies'
  // Product
  | 'data-model'
  | 'screen-map'
  | 'example-ui'
  | 'api-surface'
  // Technology
  | 'architecture'
  | 'environments'
  | 'access-control';

export interface OutputType {
  id: OutputId;
  label: string;
  layer: LayerKey;
  /** One line, shown under the label. Says what comes out, not why it matters. */
  description: string;
}

export interface Layer {
  key: LayerKey;
  label: string;
  /** The layer's job, in the buyer's terms rather than the schema's. */
  blurb: string;
}

export const LAYERS: Layer[] = [
  {
    key: 'operations',
    label: 'Operational',
    blurb: 'How the work actually runs — who owns what, in what order, under which rules.',
  },
  {
    key: 'product',
    label: 'Application',
    blurb: 'What gets built on top of it — the data, the screens, the API.',
  },
  {
    key: 'technology',
    label: 'Technical',
    blurb: 'Where it runs and who can reach it.',
  },
];

// Order within a layer is the order they appear on the page, and it is deliberate: the output
// that reads fastest goes first, because the first one is the one that has to land.
export const OUTPUTS: OutputType[] = [
  {
    id: 'process-flow',
    label: 'Process flow',
    layer: 'operations',
    description: 'The end-to-end sequence, each step with its owner.',
  },
  {
    id: 'sop',
    label: 'SOP / runbook',
    layer: 'operations',
    description: 'The same process as a numbered operating procedure.',
  },
  {
    id: 'key-positions',
    label: 'Key positions',
    layer: 'operations',
    description: 'The roles this operation needs and who reports to whom.',
  },
  {
    id: 'raci',
    label: 'RACI matrix',
    layer: 'operations',
    description: 'Every step against every role — responsible, accountable, consulted.',
  },
  {
    id: 'policies',
    label: 'Policies & rules',
    layer: 'operations',
    description: 'The constraints that govern each operation, stated as rules.',
  },
  {
    id: 'data-model',
    label: 'Data model',
    layer: 'product',
    description: 'The entities, their fields, and how they relate.',
  },
  {
    id: 'screen-map',
    label: 'Screen map',
    layer: 'product',
    description: 'Every route and the page it resolves to.',
  },
  {
    id: 'example-ui',
    label: 'Example UI',
    layer: 'product',
    description: 'A working admin table and detail form, built from the fields.',
  },
  {
    id: 'api-surface',
    label: 'API surface',
    layer: 'product',
    description: 'The endpoints, grouped by namespace, with their operations.',
  },
  {
    id: 'architecture',
    label: 'Architecture diagram',
    layer: 'technology',
    description: 'The cells this runs on and what talks to what.',
  },
  {
    id: 'environments',
    label: 'Environment topology',
    layer: 'technology',
    description: 'Dev, staging, and production, with the providers behind each.',
  },
  {
    id: 'access-control',
    label: 'Access-control matrix',
    layer: 'technology',
    description: 'Which role may perform which operation, derived not declared.',
  },
];

export const outputsForLayer = (layer: LayerKey): OutputType[] => OUTPUTS.filter((o) => o.layer === layer);

export interface Industry {
  key: IndustryKey;
  name: string;
}

export const INDUSTRIES: Industry[] = [
  { key: 'ecommerce', name: 'E-commerce' },
  { key: 'healthcare', name: 'Health care' },
  { key: 'ma', name: 'M&A' },
  { key: 'security', name: 'Security & compliance' },
  { key: 'financial', name: 'Financial services' },
  { key: 'professional', name: 'Professional services' },
];

export const INDUSTRY_BY_KEY = Object.fromEntries(INDUSTRIES.map((i) => [i.key, i])) as Record<IndustryKey, Industry>;
