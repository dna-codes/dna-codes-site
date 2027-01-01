// The example map on /map-your-company, read from the files that `dna map` itself wrote (src/data/maps/
// spoke-street). Nothing that the page shows about a step is typed by hand: the name and the person come
// from the DNA, and the words come from the file that the map names. A quote that is not in its file
// stops the build, which is the same promise that `dna map check` makes.
import behaviour from '~/data/maps/spoke-street/workshop.behaviour.json';
import code from '~/data/maps/spoke-street/found-code.json';
import docs from '~/data/maps/spoke-street/found-docs.json';
import map from '~/data/maps/spoke-street/map.json';
import questions from '~/data/maps/spoke-street/questions.json';
import chat from '~/data/maps/spoke-street/files/workshop.txt.txt?raw';
import handbook from '~/data/maps/spoke-street/files/repairs.md.txt?raw';
import newsletter from '~/data/maps/spoke-street/files/newsletter.js.txt?raw';
import reminders from '~/data/maps/spoke-street/files/reminders.js.txt?raw';
import runs from '~/data/maps/spoke-street/files/found-runs.md.txt?raw';
import schedule from '~/data/maps/spoke-street/files/schedule.yml.txt?raw';

interface Source {
  file: string;
  quote: string;
}
interface Found {
  id: string;
  statusSource: Source;
  steps: { source: Source }[];
  rules?: { source: Source }[];
}

const FILES: Record<string, { kind: string; text: string }> = {
  'company/handbook/repairs.md': { kind: 'Handbook', text: handbook },
  'company/chat/workshop.txt': { kind: 'Chat', text: chat },
  'company/app/reminders.js': { kind: 'Code', text: reminders },
  'company/app/newsletter.js': { kind: 'Code', text: newsletter },
  'company/app/schedule.yml': { kind: 'Settings', text: schedule },
  'found-runs.md': { kind: 'What ran', text: runs },
};
const FOUND: Record<string, Found[]> = { docs: docs.workflows, code: code.workflows as Found[] };

/** `docs:repair-a-bike/2` is a step, `…/rule-1` a rule, and `docs:repair-a-bike` what shows its status. */
function source(ref: string): Source {
  const [, kind, rest] = ref.match(/^(docs|code|runs):(.*)$/)!;
  if (kind === 'runs') return { file: 'found-runs.md', quote: rest };
  const [id, part] = rest.split('/');
  const found = FOUND[kind].find((workflow) => workflow.id === id);
  if (!found) throw new Error(`map example: nothing found under ${ref}`);
  if (!part) return found.statusSource;
  const rule = part.match(/^rule-(\d+)$/);
  return rule ? found.rules![Number(rule[1]) - 1].source : found.steps[Number(part) - 1].source;
}

export interface Piece {
  text: string;
  /** Which quotes cover these words, by the names that the caller gave them. */
  marks: string[];
}
export interface File {
  name: string;
  kind: string;
  lines: Piece[][];
}

/** A file, cut into lines and pieces, so that each quote can light up. Spaces may differ, as in the check. */
function file(name: string, quotes: { mark: string; quote: string }[]): File {
  const { kind, text } = FILES[name];
  const spans = quotes.map(({ mark, quote }) => {
    const words = quote
      .trim()
      .split(/\s+/)
      .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const at = new RegExp(words.join('\\s+')).exec(text);
    if (!at) throw new Error(`map example: “${quote}” is not in ${name}`);
    return { mark, from: at.index, to: at.index + at[0].length };
  });
  let start = 0;
  const lines = text
    .trimEnd()
    .split('\n')
    .map((line) => {
      const end = start + line.length;
      const cuts = [start, end, ...spans.flatMap(({ from, to }) => [from, to])]
        .filter((at) => at >= start && at <= end)
        .sort((a, b) => a - b);
      const pieces = cuts.slice(1).flatMap((to, index) => {
        const from = cuts[index];
        if (from === to) return [];
        const marks = spans.filter((span) => span.from <= from && span.to >= to).map(({ mark }) => mark);
        return [{ text: text.slice(from, to), marks: text.slice(from, to).trim() ? marks : [] }];
      });
      start = end + 1;
      return pieces;
    });
  return { name: name.replace(/^company\//, ''), kind, lines };
}

/** The files behind some quotes, each one once, in the order in which the quotes name them. */
function files(quotes: { mark: string; from: Source }[]): File[] {
  return [...new Set(quotes.map(({ from }) => from.file))].map((name) =>
    file(
      name,
      quotes.filter(({ from }) => from.file === name).map(({ mark, from }) => ({ mark, quote: from.quote }))
    )
  );
}

const roles = new Map(behaviour.roles.map(({ id, name }) => [id, name]));
const operations = new Map(behaviour.operations.map((operation) => [operation.id, operation]));

export const WORKFLOWS = map.workflows.map(({ workflow, status, statusSays, statusFrom, states: refs }) => {
  const drawn = behaviour.workflows.find(({ id }) => id === workflow)!;
  const steps = drawn.states
    .filter((state) => !('final' in state && state.final))
    .map((state) => {
      const operation = operations.get((state as { operations?: string[] }).operations![0])!;
      return { id: state.id, name: state.name, who: roles.get(operation.actor)! };
    });
  const from = refs as unknown as Record<string, string[]>;
  return {
    id: workflow,
    name: drawn.name,
    what: drawn.description,
    status,
    statusSays,
    steps,
    files: files([
      ...steps.flatMap(({ id }) => from[id].map((ref) => ({ mark: id, from: source(ref) }))),
      ...statusFrom.map((ref) => ({ mark: 'status', from: source(ref) })),
    ]),
  };
});

const [mismatch] = map.mismatches;
const sides = [mismatch.a, mismatch.b].map(({ says, from }) => ({
  says,
  file: files(from.map((ref) => ({ mark: 'here', from: source(ref) })))[0],
}));
export const MISMATCH = { ...mismatch, sides };

const [question] = questions;
export const QUESTION = {
  ...question,
  // The line that raises the question, without the days before it.
  file: file('company/handbook/repairs.md', [{ mark: 'here', quote: 'After that we sell it.' }]),
};
