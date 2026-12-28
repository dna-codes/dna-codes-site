// Asks the platform if the story of the Studio tour holds. src/data/starflix/ is the DNA of a made-up
// streaming service. This checks the documents, with each change that a visitor can make, and lets the
// platform's own rule engine decide every press. It writes src/data/starflix/recorded.json.
//
//   node scripts/check-starflix.mjs --platform <checkout of dna-codes-platform>
//
// The checkout needs `pnpm install`.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { format } from 'prettier';

const { values } = parseArgs({ options: { platform: { type: 'string' }, revision: { type: 'string' } } });
if (!values.platform) {
  console.error('Say where: --platform <dna-codes-platform>');
  process.exit(2);
}
const data = resolve(dirname(fileURLToPath(import.meta.url)), '../src/data/starflix');
const read = (name) => JSON.parse(readFileSync(join(data, name), 'utf8'));
const use = (path) => import(pathToFileURL(join(resolve(values.platform), 'packages/core/src', path)).href);

const { validateStructure } = await use('structure/validate.ts');
const { validateBehaviour } = await use('behaviour/validate.ts');
const { validateApplication } = await use('application/validate.ts');
const { validatePlatform } = await use('application/platform.ts');
const { evaluatePolicies } = await use('behaviour/policy.ts');

const structure = read('movies.json');
const application = read('starflix.application.json');
const platform = read('starflix.platform.json');
const { limits, pin } = read('changes.json');
const NAMES = { 1: 'one screen', 2: 'two screens', 4: 'four screens' };

/** The model after a visitor's changes: how many screens at once, and if a PIN comes first. */
function changed(limit, withPin) {
  const things = structuredClone(structure);
  const work = structuredClone(read('movies.behaviour.json'));
  const rule = work.policies.find(({ id }) => id === 'screens-at-once');
  rule.when.value = limit;
  rule.description = `A household watches on ${NAMES[limit]} at once.`;
  if (withPin) {
    const [flow] = work.workflows;
    things.entities[1].attributes.find(({ name }) => name === 'status').states.splice(1, 0, 'unlocked');
    work.actions.splice(1, 0, pin.action);
    work.actions.find(({ id }) => id === 'watch').transition.from = ['unlocked'];
    work.operations.splice(1, 0, pin.operation);
    flow.mainPath.splice(1, 0, pin.state.id);
    flow.states.splice(1, 0, pin.state);
    flow.states[0].transitions[0].to = pin.state.id;
  }
  return { things, work };
}

const rules = {};
for (const limit of limits)
  for (const withPin of [false, true]) {
    const { things, work } = changed(limit, withPin);
    const issues = [
      ...validateStructure([things]),
      ...validateBehaviour([things], [work]),
      ...validateApplication([things], [work], application),
      ...validatePlatform([things], [work], [application], platform),
    ];
    if (issues.length > 0) throw new Error(`${limit} screens, PIN ${withPin}: ${JSON.stringify(issues, null, 2)}`);
    const answers = [0, 1, 2, 3, 4].map((screensPlaying) => {
      const { allowed, policy } = evaluatePolicies(work, 'watch', {
        actor: { roles: ['viewer'] },
        context: { screensPlaying },
      });
      return { screensPlaying, allowed, ...(allowed ? {} : { policy }) };
    });
    // The page plays while fewer screens are on than the rule says, and names the rule when it refuses.
    for (const { screensPlaying, allowed, policy } of answers)
      if (allowed !== screensPlaying < limit || (!allowed && policy !== 'screens-at-once'))
        throw new Error(`The page would answer something else than the platform: ${JSON.stringify(answers)}`);
    rules[limit] = { says: work.policies.at(-1).description, answers };
  }

const recorded = { platform: values.revision ?? 'unknown', rules };
writeFileSync(join(data, 'recorded.json'), await format(JSON.stringify(recorded), { parser: 'json', printWidth: 120 }));
console.log(`Checked ${limits.length * 2} models. Every press gets the platform's own answer.`);
