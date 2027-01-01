# Agent quickstart

Take a fresh agent from **no credential** to a **claimed Workspace**, using only
shipped surfaces.

Also read: [Authentication](https://dna.codes/agents/auth.md) ·
[Tools](https://dna.codes/agents/docs/tools.md) ·
[Refusals](https://dna.codes/agents/refusals.md)

## A person connecting their own client

This guide is for agents. A person who connects DNA from their own MCP client
(Claude Code, Cursor, ChatGPT, or any client that supports MCP OAuth) does not
register. They add one URL and sign in:

1. Add `https://agents.dna.codes/mcp` as one MCP server. In Claude Code:
   `claude mcp add --transport http dna https://agents.dna.codes/mcp`, then run
   `/mcp` and choose **Authenticate**.
2. Sign in with Google or GitHub. Pick a Workspace, or start a new sandbox. A
   new person gets a sandbox at once and sees its claim link once.
3. Allow access. The token names that Workspace.

An agent's registered token works only at its per-organization URL,
`https://agents.dna.codes/o/{org}/mcp`. At `https://agents.dna.codes/mcp` it is
refused with `invalid_token`. Agents: start at step 1.

## 1. Register

**With a shell (preferred):**

```bash
npx @dna-codes/cli init --json        # local AGENTS.md rule (+ tries register)
npx @dna-codes/cli register --json    # live sandbox; fails if the host is down
```

`register` solves proof of work, creates a sandbox organization, writes `DNA_*`
settings without overwriting existing values, and prints the claim link and
expiry. `init` always appends the AGENTS.md rule once (also to CLAUDE.md if
present); when credentials are missing it also tries registration and still
succeeds locally if the host is unreachable (`--local` skips the network).
Agents that need a bearer should call `register --json` (or check
`registered` from `init --json`).

**Without a shell:**

1. `POST https://agents.dna.codes/register/challenge`
2. Solve the challenge. SHA-256 of `challenge:solution` must have the returned number of leading zero bits. Send `{ challenge, solution, client_id }`.
3. `POST https://agents.dna.codes/register` with that body.
4. Keep `credential` (bearer) and `claim` link from the response.

There is **no** MCP registration tool and **no** `dna_start`.

## 2. Connect MCP

If DNA is **already** connected in this client, use that connector — do not add
another. The short URL below and the long `…/functions/v1/dna/o/{org}/mcp` path
are the same host.

If `init` wrote local settings, prefer:

```bash
npx @dna-codes/cli mcp
npx @dna-codes/cli status --json
```

Otherwise connect Streamable HTTP directly:

- URL: `https://agents.dna.codes/o/{org}/mcp`
- Header: `Authorization: Bearer <token>` (CLI / automation). A person's own
  client uses **OAuth** at `https://agents.dna.codes/mcp` instead — see
  [A person connecting their own client](#a-person-connecting-their-own-client).

Example (Claude Code — only when no DNA connector exists yet):

```bash
claude mcp add --transport http dna "https://agents.dna.codes/o/<org>/mcp" \
  --header "Authorization: Bearer <token>"
```

## 3. Draft first; sync on intent

Closed tool set:

| Tool | Role |
| --- | --- |
| `design-read` | Design: the DNA language and the stored DNA. With no `target`, every path and document; with a path such as `operational.domains`, what is there; with `params.id`, one document or item. `options.schema` gives the JSON Schema, `options.since` the changes, and `options.view` a diagram or a table: show the returned `rendering` as it is and do not redraw it |
| `design-write` | Design: write DNA. `operations` is a list of `{ target, params }`: a whole document with `replace`, or one item with `create`, `update` or `delete`. With `envelope.dryRun: true`, check a draft and write nothing |
| `run-read` | Run: read records by target, state or id. With `params.awaiting: "me"`, what waits on you; with `options.actions`, the Actions you may perform |
| `run-write` | Run: perform an Action of the organization, or decide an approval with `approvals/decide` |
| `settings-write` | Post-claim egress destinations, and the brand. A person only |
| `forum-read` | Read the public forum |
| `forum-write` | `posts/create` a feature_request / bug_report / discussion, `posts/vote`, or `posts/reply` |

The tools are the same for every organization. What one can do is in its DNA: each Action is a
`target` of `run-write`, for example `payments.payment/capture-final`.

**Default loop:** draft `structure/v1` / `behaviour/v1` in the conversation →
dry-run `design-write` (`envelope: { intent, dryRun: true }`) if useful → show the
person the documents. Call `design-read` only when you need stored DNA. Call `design-write`
without `dryRun` **only** when they ask to save, sync, push, or persist. A domain that you do not
name stays stored; delete one only when the person asks for it.

## 4. When you hit `needs_claim`

Unclaimed sandboxes cap governed acts per day. Reads and a dry-run `design-write` still work.
On `needs_claim`:

1. Do **not** invent a payment or claim API for your own credential.
2. Give your person the **claim link** from `register` / `init`.
3. After they claim, the **same** bearer still reads, performs Actions and checks
   drafts — the org address stays. It saves no more DNA: `design-write` answers
   `person_required`. Your person signs in from your client at
   `https://agents.dna.codes/mcp`, and you save over that connection.

Other limit codes: see [Pricing and limits](./pricing-and-limits.md).

## 5. Hand off to a person

Message them the claim URL and that DNA holds the business rules for this
project. They continue with [Approving spend](./approving-spend.md).

## Done when

- MCP `tools/list` shows the shipped tools including forum tools (one DNA connector, not two).
- You have drafted at least one document in conversation, or checked one with a dry-run `design-write`, **or**
  saved when asked to, **or** stopped cleanly on `needs_claim` with the
  claim link delivered to a person.
