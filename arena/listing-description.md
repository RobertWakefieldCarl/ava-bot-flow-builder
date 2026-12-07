# ava-bot-flow-builder — detailed description

## Summary

Builds, publishes and verifies the Genesys Cloud Architect bot flow that fronts a published
Agentic Virtual Agent (AVA), including escalation routing, outcome and milestone tracking, After
Contact summary and wrap-up codes, and speech and text analytics mapping.

## The problem it solves

A published AVA cannot take a call on its own. It needs an Architect bot flow around it, and that
flow has to be built a particular way for the assistant to behave as designed: no greeting ahead
of it, no processing prompt interrupting it, escalation that honours the exit reason the assistant
returns, and reporting that distinguishes a contained call from a transferred one. Assembled by
hand in the Architect UI, that is around forty clicks across five screens, repeated for every
assistant and re-done from memory whenever the assistant changes.

The harder problem is that a bot flow can look finished and not be. Architect **silently discards
YAML keys it does not recognise**: the document imports, the flow publishes, and the setting you
thought you applied is simply absent. The After Contact summary setting is the expensive example —
four plausible-looking key names all publish cleanly and leave the flow running on the org default
summary. This skill exists as much to prove what was applied as to apply it.

## What it builds

One bot flow, assembled from a reviewable plan file and published through the Architect job API:

| Element | What it does |
|---|---|
| Silent start | No Communicate or Play Audio action is ever emitted, and the voice processing prompt is turned off, so the assistant is the first and only voice the caller hears. |
| The assistant | A Call Agentic Virtual Agent action bound to the AVA's latest published version, with start context, end context and exit reason mapped to flow variables. |
| Escalation | One Transfer to ACD per queue the AVA can name, plus a default queue that catches every unmatched escalation, guardrail stop and assistant error. Separate wording for the normal, error and failed-transfer cases. |
| Reporting | A flow outcome opened before the assistant and closed on every path, and two milestones bracketing it, created in the org if they do not exist. |
| After Contact | Conversation summarisation on, bound to a specific custom-prompt summary setting by name, plus 15 to 25 wrap-up codes the assistant can assign. |
| Analytics | The flow added to the General speech and text analytics program, merging the existing mappings rather than replacing them, and the program republished. |

Branch order is deliberate and was derived from a live failure. Escalation is tested **before**
containment, and the contained branch additionally requires an empty escalation queue. An
assistant that calls its transfer tool, tells the caller it is connecting them, and is then thanked
exits as `TriggeredByUser` with the queue already set; testing containment first hangs up on a
caller who was promised a person.

## Who it is for

Solution consultants, AI engineers and delivery teams standing up an AVA proof of concept or pilot
in a Genesys Cloud org, who need the assistant reachable, escalating correctly and reporting
properly, and who have to show someone else exactly what was configured.

## Prerequisites

- A **published** AVA. The flow binds the latest published version; a saved-only version fails.
- **Node.js 22 or later.** No npm dependencies; the scripts use the built-in HTTP client.
- A Genesys Cloud **OAuth client-credentials** client reachable through an AVA harness MCP entry,
  with the `architect`, `routing`, `ai-studio` and `speech-and-text-analytics` scopes. Because a
  client-credentials grant has no user, authorisation comes from the role assigned to the client
  and the divisions it is granted in; a missing division is the most common cause of a 403 that
  looks like a missing permission. Every required permission, and the failure signature each
  missing one produces, is documented in the skill.
- An answer to one design question the skill asks out loud: **where does the escalation queue
  value come from?** AVA end context is populated only from start context or mapped tool outputs,
  never from the model's reasoning, so either a tool produces the queue or the flow routes
  everything to a single default.

## How it works

The workflow runs in seven steps, and nothing is written to the org until the apply step is
confirmed.

1. **Preflight** confirms which org the credentials actually resolve to, and reads the AVA and its
   context names through the harness.
2. **Discover** inventories the org's bot flows, queues, wrap-up codes, summary settings, flow
   outcomes, milestones and analytics programs, and can scan existing flows to find one already
   calling this assistant, so a duplicate is not created by accident.
3. **Summary** produces a custom-prompt After Contact summary setting from the assistant's spec
   and tools, through the ava-custom-summary skill.
4. **Wrap-up codes** produces 15 to 25 codes from the assistant's use cases and assigns them to
   the queues the author chose, through the ava-wrap-up-codes skill. The author is asked which
   queues; nothing defaults to every queue in a shared org.
5. **Plan** validates the whole plan against the live org — every queue, every code and its
   description, the summary setting's existence and uniqueness, the flow name and whether it is
   locked — and writes the complete flow document for review before anything is applied.
6. **Apply** creates the outcome and milestones, imports and publishes the flow, maps it into the
   General program, then re-exports the published flow and checks thirteen constructs one by one.
   Results are written to an HTML handoff.
7. **Navigator** asks whether the finished flow should sit behind an intent-routed Navigator, and
   hands off to the ava-navigator skill with the flow as a routing target if so.

## Verification, not optimism

Because a clean publish proves nothing, the skill treats its own output as unverified until the
flow is read back out of the org. The apply step re-exports the published YAML and confirms, construct
by construct, that the assistant call, the exit-reason mapping, the end-context outputs, the
silent start, the outcome, the milestones, the transfer, the summary toggle, the bound summary
setting, the wrap-up toggle and every individual code are present. Anything that cannot be
confirmed is reported as a named manual Architect step rather than claimed as done.

A separate schema probe imports each construct as a disposable flow and deletes it again, which
turns "Architect rejected something" into a specific answer about which construct an org version
will not accept. A degraded profile lets a flow ship without the optional constructs when that
happens, recording every dropped item.

## What it changes in an org

- Creates and publishes an Architect bot flow, and maps it into the General analytics program.
- Creates one flow outcome and two milestones. **The Platform API has no delete for flow
  outcomes**, so the name is effectively permanent and is confirmed with the author first.
- Creates wrap-up codes and a summary setting, and asks before assigning codes to queues.
- Never attaches a phone number, never edits the inbound call flow, and never deletes anything.
  The single exception is the schema probe, which removes only the disposable flows it created.

## Outputs

A session folder containing the discovery inventory, the plan, the emitted flow document, the
published document as re-exported from the org, a machine-readable result with every id and
verification outcome, and an HTML handoff for the author covering the flow, outcome and
milestones, After Contact state, escalation routing, analytics mapping and anything left manual.

## Dependencies

The Genesys Cloud engine ships inside this package, so it authenticates and builds a flow with no
other skill installed. The summary and wrap-up steps call **ava-custom-summary** and
**ava-wrap-up-codes**; the final step optionally calls **ava-navigator**. Each is independently
useful and none is required to produce a working flow.
