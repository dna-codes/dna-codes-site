// Records what the platform draws and answers for the Action in src/data/one-action/, so the
// "One Action" animation shows real output. It writes src/data/one-action/recorded.json.
//
//   node scripts/record-one-action.mjs --platform <checkout of dna-codes-platform> --chrome <path>
//
// The checkout needs `pnpm install` and `pnpm --filter @dna-codes/cells-ui build`. The page is
// pressed in a browser, so this also needs playwright-core, which the site does not depend on:
// install it anywhere and name its folder with --playwright <node_modules/playwright-core>.
//
// Recorded: the page the Vue renderer draws (wide and at phone size) with the refund held, the
// check that React draws the same page, the MCP tool, and what MCP and the HTTP API answer.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { format } from 'prettier';

const { values } = parseArgs({
  options: {
    platform: { type: 'string' },
    revision: { type: 'string' },
    chrome: { type: 'string' },
    playwright: { type: 'string' },
  },
});
if (!values.platform || !values.chrome) {
  console.error('Say where: --platform <dna-codes-platform> --chrome <browser> [--playwright <folder>]');
  process.exit(2);
}

const data = resolve(dirname(fileURLToPath(import.meta.url)), '../src/data/one-action');
const platform = resolve(values.platform);
const use = (path) => import(pathToFileURL(join(platform, 'packages', path)).href);
const read = (name) => JSON.parse(readFileSync(join(data, name), 'utf8'));

const ORDER = 'order-5106';
const INPUT = { amount: 240, reason: 'damaged' };

// --- The documents, checked together -----------------------------------------------------------------

const { validatePlatform } = await use('core/src/application/platform.ts');
const { validateApplication } = await use('core/src/application/validate.ts');
const [structure, behaviour] = [[read('orders.json')], [read('orders.behaviour.json')]];
const applications = [read('service-desk.application.json')];
const issues = [
  ...validateApplication(structure, behaviour, applications[0]),
  ...validatePlatform(structure, behaviour, applications, read('shop.platform.json')),
];
if (issues.length > 0) throw new Error(JSON.stringify(issues, null, 2));

// --- The page, drawn by Vue and by React ----------------------------------------------------------

const { chromium } = await import(
  values.playwright ? pathToFileURL(join(resolve(values.playwright), 'index.mjs')).href : 'playwright-core'
);
const { readInjection, writeSite } = await use('cells-ui/scripts/site.ts');
const { injection } = await readInjection(join(data, 'injection.json'));
const browser = await chromium.launch({ executablePath: values.chrome });

/** Refunds the order on the page, and gives what the page shows then. */
async function press(renderer, width) {
  const out = mkdtempSync(join(tmpdir(), 'one-action-'));
  const written = await writeSite({ renderer, injection, out });
  if (!written.ok) throw new Error(JSON.stringify(written.issues, null, 2));
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await page.goto(`${pathToFileURL(join(out, 'index.html')).href}#/refund/${ORDER}`);
  await page.getByLabel('Amount').fill(String(INPUT.amount));
  await page.getByLabel('Reason').selectOption(INPUT.reason);
  await page.getByRole('button', { name: 'Refund order' }).last().click();
  await page
    .getByRole('dialog')
    .or(page.getByRole('alertdialog'))
    .getByRole('button', { name: 'Refund order' })
    .click();
  await page.locator('[data-ui-notice]').waitFor();
  const shown = await page.evaluate((prefix) => {
    const main = document.querySelector('[data-ui-app-frame-main]');
    for (const field of main.querySelectorAll('select')) field.selectedOptions[0]?.setAttribute('selected', '');
    for (const field of main.querySelectorAll('input')) field.setAttribute('value', field.value);
    const copy = main.cloneNode(true);
    const comments = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
    const gone = [];
    while (comments.nextNode()) gone.push(comments.currentNode);
    gone.forEach((node) => node.remove());
    // The two renderers name their ids differently, and one page may hold two of these.
    const ids = new Map([...copy.querySelectorAll('[id]')].map((node, index) => [node.id, `${prefix}-${index}`]));
    for (const name of ['id', 'for', 'aria-describedby'])
      for (const node of copy.querySelectorAll(`[${name}]`)) node.setAttribute(name, ids.get(node.getAttribute(name)));
    // Attributes in one order, so the same page is the same text.
    for (const node of copy.querySelectorAll('*')) {
      const all = [...node.attributes].map(({ name, value }) => [name, value]).sort(([a], [b]) => (a < b ? -1 : 1));
      for (const [name] of all) node.removeAttribute(name);
      for (const [name, value] of all) node.setAttribute(name, value);
    }
    const whole = copy.innerHTML;
    // Only the form and its answer are shown: not the help button, and not the line about what is next.
    copy.querySelectorAll('[data-ui-page-view-reach], [data-role="next"]').forEach((node) => node.remove());
    copy.querySelectorAll('[data-ui-page-view-part]:empty').forEach((node) => node.remove());
    // The home page has its own h1.
    const h1 = copy.querySelector('h1');
    const title = document.createElement('p');
    title.textContent = h1.textContent;
    title.setAttribute('data-h1', '');
    h1.replaceWith(title);
    const notice = main.querySelector('[data-ui-notice]');
    return {
      whole,
      form: copy.innerHTML,
      held: { title: notice.querySelector('strong').textContent, rule: notice.querySelector('p').textContent },
    };
  }, `oa-${width}`);
  await page.close();
  return shown;
}

const [wide, compact] = [await press('vue', 900), await press('vue', 390)];
const same = [await press('react', 900), await press('react', 390)].every(
  (page, index) => page.whole === [wide, compact][index].whole
);
if (!same) throw new Error('React no longer draws the same page as Vue. The page says that it does.');
await browser.close();

// --- The host: MCP, and the same tools over HTTP ----------------------------------------------------

const { createCell, createMemoryDocuments, createMemoryIdentity, createMemoryStore } =
  await use('agent-host/src/index.ts');
const { assign } = await use('agent-host/src/cell/run/testing.ts');
const BASE = 'https://agents.example.test/dna';
const ORG = 'juniper-and-pine';

/** A host of its own for each recording, with nothing in it but this DNA. */
async function host() {
  const identity = createMemoryIdentity();
  const store = createMemoryStore();
  const cell = createCell({
    host: {
      publicBaseUrl: BASE,
      mountPath: '/dna',
      environment: 'development',
      authorizationServers: ['https://issuer.example.test'],
    },
    identity,
    store,
    documents: createMemoryDocuments(),
  });
  const send = async (subject, path, body, clientId = null) => {
    const token = identity.issue({
      subject,
      clientId,
      organization: ORG,
      audience: `${BASE}/o/${ORG}/${path.split('/')[0]}`,
    });
    const answer = await cell.handle(
      new Request(`http://runtime/dna/o/${ORG}/${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
    return { status: answer.status, body: await answer.json() };
  };
  const rpc = async (subject, method, params, clientId) =>
    (await send(subject, 'mcp', { jsonrpc: '2.0', id: 1, method, params }, clientId)).body.result;
  const seeded = await rpc('admin', 'tools/call', {
    name: 'apply',
    arguments: {
      documents: [read('orders.json'), read('orders.behaviour.json')],
      envelope: { idempotencyKey: 'seed', intent: 'Seed the shop' },
    },
  });
  if (seeded.isError) throw new Error(JSON.stringify(seeded.structuredContent));
  await assign(store, ORG, { 'orders/support': ['robin'], 'orders/care-lead': ['ines'] });
  return { send, rpc };
}

const envelope = { idempotencyKey: 'refund-5106', intent: 'Refund order 5106' };
const call = { target: ORDER, ...INPUT, envelope };
const heldOf = ({ refusal: { code, details } }) => ({ code, policy: details.policy, refs: details.refs });

const mcp = await host();
const toolsOf = async (subject) =>
  (await mcp.rpc(subject, 'tools/list', {})).tools.filter((tool) => tool.name.startsWith('orders-'));
const [tool] = await toolsOf('robin');
const held = await mcp.rpc('robin', 'tools/call', { name: tool.name, arguments: call }, 'robins-agent');
const { items } = (await mcp.rpc('ines', 'tools/call', { name: 'inbox', arguments: {} })).structuredContent;
const approve = items.flatMap((item) => item.actions).find((action) => action.arguments.decision === 'approve');
const approved = await mcp.rpc('ines', 'tools/call', {
  name: 'act',
  arguments: { ...approve.arguments, envelope: { idempotencyKey: 'approve-5106', intent: 'Approve the refund' } },
});

const api = await (await host()).send('robin', `api/${tool.name}`, call);

/** The commit of the checkout. An exported copy has none, so --revision says it. */
const revision = () =>
  values.revision ?? execFileSync('git', ['-C', platform, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();

const recorded = {
  platform: revision(),
  page: { wide: wide.form, compact: compact.form, held: wide.held, reactDrawsTheSame: same },
  mcp: {
    tool: { name: tool.name, title: tool.title, inputs: Object.keys(tool.inputSchema.properties) },
    toolsForSomebodyElse: (await toolsOf('somebody-else')).length,
    held: heldOf(held.structuredContent),
    approved: { state: approved.structuredContent.record.state, version: approved.structuredContent.record.version },
  },
  api: { path: `/o/${ORG}/api/${tool.name}`, status: api.status, held: heldOf(api.body) },
};
writeFileSync(join(data, 'recorded.json'), await format(JSON.stringify(recorded), { parser: 'json', printWidth: 120 }));
console.log(`Recorded from dna-codes-platform@${recorded.platform}`);
