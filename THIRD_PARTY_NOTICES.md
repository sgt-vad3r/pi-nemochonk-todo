# Third-party notices

This package is licensed under the MIT License (see `LICENSE`). Portions of it
are derived from a third-party project licensed under the Apache License,
Version 2.0, which applies to those portions.

## Mistral Vibe

- **Source:** https://github.com/mistralai/mistral-vibe
- **Copyright:** Copyright 2025 Mistral AI
- **License:** Apache License, Version 2.0 — a copy is in
  [`LICENSES/Apache-2.0.txt`](./LICENSES/Apache-2.0.txt)
- **Files used:**
  - `vibe/core/tools/builtins/todo.py`
  - `vibe/core/tools/builtins/prompts/todo.md`

### What was derived

- The `todo` tool schema: item fields (`id`, `content`, `status`, `priority`),
  their enum values, and the verbatim field descriptions from `todo.py`.
- The tool's validation rules (unique ids, at most one `in_progress` at a
  time, at most 100 items) from `write_todos` in `todo.py`.
- The behavioural guidance in `promptGuidelines`, adapted from the
  instructions in `prompts/todo.md`.

### Changes made

- Rewritten from Python to TypeScript for the Pi coding agent.
- `promptGuidelines` condensed into rule bullets and extended with
  Pi-specific guidance (re-reading the list after an interjection, keeping the
  list small).
- Added execution mode (sequential), `prepareArguments` handling for
  JSON-string arguments, and model gating (active only while a NemoChonk model
  is in use).
- Added the `/todo` command and custom TUI rendering.

The `NOTICE` file in the upstream repository covers third-party components
bundled in its own wheels (for example `libgcc_s`). None of those components
are used or redistributed here, so its text is not reproduced.

## Author

The `todo` tool design and the original guidance text originate from Mistral
AI's Mistral Vibe project.
