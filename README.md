# pi-nemochonk-todo

[![CI](https://github.com/sgt-vad3r/pi-nemochonk-todo/actions/workflows/ci.yml/badge.svg)](https://github.com/sgt-vad3r/pi-nemochonk-todo/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/pi-nemochonk-todo.svg)](https://www.npmjs.com/package/pi-nemochonk-todo)
[![license](https://img.shields.io/npm/l/pi-nemochonk-todo.svg)](./LICENSE)

Harness support for **Mistral 5 Nano** (`NemoChonk-Nano-95B-A7B-Preview`) in
[Pi](https://pi.dev). Ports Mistral Vibe's built-in `todo` tool, and turns it on
**only while a NemoChonk model is in use**.

See [docs/what-we-did.md](./docs/what-we-did.md) for the background, the live
verification, and what was deliberately left out.

## Why

Mistral 5 Nano outsources task tracking to the harness. Its model card says:

> For agent workflows, decompose the task into **explicit steps** and define
> tools the model can call.

Without a `todo` tool it re-derives sub-tasks inside thinking blocks instead of
persisting them, and when you interject it answers and then **stops** without
resuming the original work.

This is the fix from
[*Harnessing Mistral 5 Nano — A Perfect Local Model (Alt: Your Harness is the Problem)*](https://www.reddit.com/r/LocalLLaMA/comments/1yyeep2/harnessing_mistral_5_nano_a_perfect_local_model/),
where a Pi user ported Vibe's `todo` tool to a Pi extension.

## Install

From npm:

```bash
pi install npm:pi-nemochonk-todo
```

From git:

```bash
pi install git:github.com/sgt-vad3r/pi-nemochonk-todo
```

Project-local: add `--local` (`-l`) to the install command, or copy the package
into `<project>/.pi/extensions/pi-nemochonk-todo/`.

Then run `/reload` in an open Pi session, or restart Pi.

Try it without installing:

```bash
pi -e ./index.ts
```

## Activation

The `todo` tool is registered with `defaultActive: false`. It is activated by:

- `session_start` — if `ctx.model` is a NemoChonk model (provider or id
  contains `nemochonk`, case-insensitive)
- `model_select` — switching to a NemoChonk model enables it; switching away
  disables it again

`promptGuidelines` follow the active tool set, so a non-NemoChonk model never
sees the todo guidance.

Set `PI_NEMOCHONK_TOOLS=0` to disable the tool, including removing an
already-active or restored instance.

## What it provides

- **`todo` tool** — `action: "read" | "write"`.
  - `write` replaces the whole list; items: `id`, `content`,
    `status` (`pending` | `in_progress` | `completed` | `cancelled`),
    `priority` (`high` | `medium` | `low`).
  - `read` returns the current list.
  - Enforces Vibe's rules: unique ids, ≤100 items, at most **one**
    `in_progress` at a time.
- **`promptGuidelines`** — behavioural contract (from Vibe's `prompts/todo.md`).
- **`/todo`** — print the current list.

## Design notes

- **State lives in tool-result `details`**, rebuilt from
  `ctx.sessionManager.getBranch()` on `session_start` and `session_tree`.
  Survives restarts, follows the active branch.
- **`executionMode: "sequential"`** — the list is shared mutable state.
- **`prepareArguments`** accepts arguments sent as a JSON string
  (`mistral-vibe#271`).
- **`normalize`** tolerates items with only `id`/`content`, defaulting to
  `pending` / `medium`.

## Verified against the model

Tested against a live NemoChonk endpoint (`qengine`,
`nemochonk-spellbreak-dual`):

| Setup | Model's first action |
|---|---|
| no `todo` tool | jumped straight to a shell command, no plan |
| `todo` tool present | `todo write`, 4 steps, one `in_progress` |
| reduced schema | still correct; defaults filled in |

## Development

```bash
npm install --ignore-scripts
npm run check      # tsc --noEmit && node --test
```

`index.ts` is the extension entry. `src/todo-logic.ts` holds the pure logic
(no Pi imports) and is unit-tested in `test/todo-logic.test.ts`.

## License

MIT for this package's own code (see [LICENSE](./LICENSE)).

The `todo` tool schema and guidance are derived from
[Mistral Vibe](https://github.com/mistralai/mistral-vibe)
(`vibe/core/tools/builtins/todo.py`, `prompts/todo.md`), Copyright 2025 Mistral
AI, licensed under Apache License 2.0. See
[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) and
[LICENSES/Apache-2.0.txt](./LICENSES/Apache-2.0.txt).
