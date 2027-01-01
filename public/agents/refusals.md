# Refusal codes

Every refusal from the DNA agent host has one shape, and its `code` is drawn from the closed set below.

```json
{
  "refusal": {
    "code": "…",
    "message": "…",
    "next": "…"
  }
}
```

Over HTTP the refusal is the response body. In an MCP tool result it is `structuredContent`, with `isError: true`. In a JSON-RPC error it is `error.data`.

| Code | HTTP status | What to do next |
| --- | --- | --- |
| `unauthenticated` | 401 | Follow resource_metadata in the WWW-Authenticate header to the authorization server, get a token for this resource, and retry with an Authorization: Bearer header. |
| `invalid_token` | 401 | Get a new token whose audience is exactly this endpoint, and retry. The error_description in WWW-Authenticate says why this one was refused. |
| `wrong_organization` | 403 | Call the endpoint of the organization your token names, or get a token for this organization. |
| `insufficient_scope` | 403 | Get a token carrying the scope this act requires, and retry. |
| `not_found` | 404 | Take endpoint URLs from the discovery document under https://dna.codes/agents/ rather than constructing them. |
| `outside_execution_scope` | 403 | Act only with the Actions your work order permits, and report only your own execution's result. |
| `mirror_drift` | 409 | Deploy the mirror compiled from the DNA the order pins. A hand-edited or stale mirror cannot settle work. |
| `artifact_digest_mismatch` | 409 | Report the artifact's current digest, or store the artifact again and report that. |
| `credential_expired` | 401 | Your execution has ended or passed its deadline. Stop; the host has escalated or completed the work. |
| `undeclared_route` | 404 | Use a route the discovery document lists. The cell serves no state-changing route it does not declare. |
| `method_not_allowed` | 405 | Use a method named in the Allow header. |
| `invalid_request` | 400 | Correct the request as the message describes, and retry. |
| `unsupported_protocol_version` | 400 | Initialize again and use the protocol version the server answers with. |
| `payload_too_large` | 413 | Send a smaller document, split by domain. |
| `unknown_tool` | 400 | Call tools/list and use a tool it names. An Action of the organization is not a tool: run-write performs it by its target. |
| `unknown_target` | 404 | Call run-read with options { actions: true } to list the Actions you may perform, and use a target it names. |
| `internal_error` | 500 | Retry later. Nothing was changed by a request refused this way. |
| `invalid_dna` | 422 | Fix what each path in details.issues names (design-read with options.schema returns the schema of a path), dry-run design-write to check it, and write again. Nothing was written. |
| `document_not_found` | 404 | Call design-read with no target to see this organization's documents and their versions, and name one that exists. |
| `version_conflict` | 409 | Another act changed the document first. Read its current version with design-read, dry-run design-write to see what yours would change, and write again with that version in baseVersions. |
| `batch_aborted` | 409 | An atomic batch stopped at the item details.index names, so nothing was performed. Fix or drop that item and send the batch again, or send it with mode each. |
| `idempotency_conflict` | 409 | This idempotency key was already used for a different act. Use a new key for a new act; resend the original arguments to read the original result. |
| `rule_failed` | 422 | Read the failing rule in the refusal, change the input or the resource's state so it holds, and retry. |
| `needs_approval` | 403 | Follow the approval handle in the refusal. The act completes when a person approves it; do not resend it. |
| `needs_claim` | 403 | Ask your person to claim this sandbox with the claim link returned at registration. Until then, effects that leave the platform are refused and governed acts are capped per UTC day; reads and dry runs still answer. |
| `proof_required` | 400 | POST {base}/register/challenge, find a solution whose SHA-256 with the challenge has the stated leading zero bits, and register again with a fresh challenge. |
| `rate_limited` | 429 | Wait the number of seconds in the Retry-After header, then try again. |
| `joining_is_governed` | 403 | Register without naming an organization to get a sandbox of your own. To join an existing organization, ask a person who governs it to add you. |
| `claim_incomplete` | 502 | The sandbox is claimed and yours, but the identity provider did not record you as its member. Send the same claim request again to finish. |
| `flow_unavailable` | 501 | This host's identity provider does not offer this flow. Use a host whose discovery document lists it. |
| `plan_limit` | 402 | This feature needs a plan that includes it. Upgrade the workspace plan, or use a host whose discovery document lists the feature as provided and entitled. |
| `allowance_exhausted` | 429 | Wait for the allowance to reset, or ask your person to raise the plan's allowance. |
| `spend_cap_reached` | 402 | Ask your person to raise the spend cap for this workspace. An agent credential cannot raise it. |
| `person_required` | 403 | Only a person may do this. Ask your person to sign in and do it; an agent credential cannot. |

The same table as JSON: [refusals.json](https://dna.codes/agents/refusals.json).
