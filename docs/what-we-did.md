# What we did — pi-nemochonk-todo

A record of why this extension exists, what it does, what was verified, and
what was deliberately left out.

## Background

**Mistral 5 Nano** (model id `mistralai/NemoChonk-Nano-95B-A7B-Preview`) is a
frontier MoE model (95B total / 6.7B active, 1.05M context) that Mistral ships
for agentic coding. A widely cited r/LocalLLaMA post —
[*Harnessing Mistral 5 Nano — A Perfect Local Model (Alt: Your Harness is the Problem)*](https://www.reddit.com/r/LocalLLaMA/comments/1yyeep2/harnessing_mistral_5_nano_a_perfect_local_model/) —
found that its quality depends heavily on the harness it runs in.

The model's card says:

> For agent workflows, decompose the task into **explicit steps** and define
> tools the model can call.

The author's finding: the model *outsources* task tracking to the harness. With
no `todo` tool it re-derives sub-tasks inside thinking blocks instead of
persisting them, and when the user interjects it answers and then **stops**
without resuming the original work. With the tool, it writes the plan once and
works through it. The post's own conclusion:

> If you take one thing from this post, take this: give the model a `todo` list
> tool.

The author used Pi as their harness and ported Mistral Vibe's built-in `todo`
tool to a Pi extension to fix it. This package is that port, done from Vibe's
source so the tool schema matches.

## What we built

### The `todo` tool

Ported from Mistral Vibe's built-in tool (`vibe/core/tools/builtins/todo.py`):

```
todo({ action: "read" | "write", todos?: [{ id, content, status, priority }] })
```

- `write` replaces the whole list; `read` returns it.
- `status`: `pending` | `in_progress` | `completed` | `cancelled`
- `priority`: `high` | `medium` | `low`
- Rules enforced as in Vibe's `write_todos`:
  - every item needs a string `id` and `content`
  - ids must be unique
  - at most 100 items
  - **at most one `in_progress`** at a time

`promptGuidelines` carry the behavioural contract from Vibe's
`prompts/todo.md`, so the model knows to *reach for* the tool: plan before a
3+ step task, mark one item in progress before starting, complete only when the
work is genuinely done, and re-read the list after an interjection instead of
stopping.

A `/todo` command prints the current list without spending model tokens.

### Activation: only with a NemoChonk model

The tool is registered `defaultActive: false` and switched on by `sync()`:

- `session_start` — enables when `ctx.model` (provider or id) contains
  `nemochonk`, case-insensitive
- `model_select` — switching to a NemoChonk model enables it; switching away
  disables it again

Because `promptGuidelines` follow the active tool set, a non-NemoChonk model
never sees the todo guidance either. `PI_NEMOCHONK_TOOLS=0` disables the tool,
including removing an already-active or restored instance.

### State model

- Todos live in tool-result `details` and are rebuilt from
  `ctx.sessionManager.getBranch()` on `session_start` and `session_tree`.
  State survives restarts and follows the active branch; an abandoned branch
  does not leak into the current one.
- `executionMode: "sequential"` — the list is shared mutable state, so two
  `todo` calls never run concurrently.
- `prepareArguments` accepts arguments sent as a JSON string (some
  endpoints/models do this; Vibe hit the same thing: `mistral-vibe#271`).
- `src/todo-logic.ts` (`normalize`) tolerates items that omit `status` or
  `priority`, defaulting to `pending` / `medium`.

## Verified against the live endpoint

Endpoint: `http://10.10.50.95:8260` (`qengine`, model
`nemochonk-spellbreak-dual`). The requests were shaped as Pi sends them
(`developer` role, `max_completion_tokens`, `reasoning_effort`, streaming with
`stream_options.include_usage`) and carried the extension's exact `todo`
schema alongside `read`, `bash`, `edit`, `write`.

| Step | Result |
|---|---|
| Turn 1 — fresh 3-step task | `finish: tool_calls`; first action `todo write`, 4 items, one `in_progress`, correct schema |
| Turn 2 — tool result returned | model continued working (`bash`), did not stop |
| Turn 3 — interjection after the todo write | model called `todo read` — re-read the list rather than answering and going idle (the post's failure mode) |
| Streaming | `todo` tool_call deltas arrived; usage chunk present |
| `developer` role, `max_completion_tokens`, `reasoning_effort=high`, `store`, `$schema` in tool parameters, `tool_choice` forced/none | all accepted |
| No `todo` tool, plain prompt (control) | model jumped to a shell command and invented a tool name (`terminal`) — no plan |

## Tests

```
node --test test/todo-logic.test.ts test/extension.test.ts
```

- `test/todo-logic.test.ts` — the pure logic in `src/todo-logic.ts`
  (normalisation defaults, malformed items, validation rules, rendering).
- `test/extension.test.ts` — the extension itself through a fake
  `ExtensionAPI`: registration, model gating (`session_start`, `model_select`,
  env override), branch reconstruction, execution, `prepareArguments`,
  rendering, and the `/todo` command.

## What was deliberately left out

- **`ask_user_question`** — the post's #2 recommendation, but `pi-ask-user`
  already provides it, and the author noted it should be scoped per model since
  it makes some models ask too much.
- **`web_search` / `web_fetch`** — `pi-web-access` already provides plain
  tools (the post's point was to avoid MCP for these).
- **Vibe's operating-contract system prompt** — the post's author called the
  extract-and-inject approach "crude" and appended in the wrong place; the
  model-side fix that mattered was the tool itself.
- **Compaction (`pi-vcc`)** — optional; not installed.
- **Chat template / context-window changes** — server-side (qengine), not an
  extension concern. Note the post's context rule: 250k is too small (it
  auto-compacts before doing work); 500k–1M is recommended.

## Naming history

Started as `pi-nemochonk-tools`, then `pi-nemochonk-harness`, and is now
`pi-nemochonk-todo` — scoped to the one tool that turned out to be the gap.
The *tool* the model sees stays `todo`, because Vibe-trained models recognise
that name.

## Licensing

Mistral Vibe is Apache License 2.0 (Copyright 2025 Mistral AI), and this
package's todo schema descriptions and guidance are derived from
vibe/core/tools/builtins/todo.py and prompts/todo.md. Its package licence is
therefore MIT for this package's own code, with the derived portions under
Apache 2.0: THIRD_PARTY_NOTICES.md records the source and the changes made,
LICENSES/Apache-2.0.txt carries the licence text, and index.ts /
src/todo-logic.ts carry change notices. Upstream's NOTICE (bundled GCC
runtime) does not apply here.

## Verification status

`npm run check` (typecheck + tests) passes on the host, including the
kill-switch regression test. The extension has also been observed operating in
a live NemoChonk Pi session. Live model switching, restart/resume, and
compaction/resume remain unverified integration scenarios.
