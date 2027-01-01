# Changelog

All notable changes to this package.

## [0.2.2] - 2027-01-01

- Align promptGuidelines with Mistral Vibe's current `todo.md`: write the list
  as soon as the steps are known and update after each step — never save
  updates for the end; skip todo for simple answers or localized edits.

## [0.2.1] - 2027-01-01

- Leaner `promptGuidelines`: plan once, update the list only when all steps
  finish or you are blocked (instead of after each step); shorter tool
  description. Measured on the eval task: 5 -> 3 todo calls, 11 -> 9 turns,
  same quality score.

## [0.2.0] - 2026-12-31

- Renamed to `pi-nemochonk-todo`.
- The `todo` tool is now active **only** while a NemoChonk model is in use
  (`defaultActive: false`, enabled on `session_start` / `model_select` when the
  model provider or id contains `nemochonk`). Switching to another model
  disables the tool and its `promptGuidelines`.
- `PI_NEMOCHONK_TOOLS=0` disables activation entirely.
- Pure logic moved to `src/todo-logic.ts` (unit-tested).
- Extension wiring covered by `test/extension.test.ts` (gating, events, state
  reconstruction, execution, prepareArguments, rendering, `/todo`).
- Licensing: THIRD_PARTY_NOTICES.md and LICENSES/Apache-2.0.txt for the
  Apache-2.0-derived schema descriptions and guidance from Mistral Vibe; file
  headers carry change notices.
- Package metadata for npm / Pi package gallery: `pi-package` keyword,
  peer dependencies, `files`, repository/homepage/bugs, LICENSE, CHANGELOG.

## [0.1.0] - 2026-12-31

- Initial `todo` tool port of Mistral Vibe's built-in tool
  (`vibe/core/tools/builtins/todo.py`) with its `prompts/todo.md` guidance.
- `action: read | write`, one `in_progress` max, ≤100 items, unique ids.
- `/todo` command.
- State persisted in tool-result `details`, reconstructed from the active
  branch (`session_start`, `session_tree`).
- Accepts JSON-string arguments (`mistral-vibe#271`).
