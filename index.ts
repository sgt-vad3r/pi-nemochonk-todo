/**
 * pi-nemochonk-todo
 *
 * Copyright 2026 sgt-vad3r. Licensed under the MIT License (see LICENSE).
 *
 * Portions of this file are derived from mistralai/mistral-vibe
 * (https://github.com/mistralai/mistral-vibe), Copyright 2025 Mistral AI,
 * licensed under the Apache License, Version 2.0 (see LICENSES/Apache-2.0.txt
 * and THIRD_PARTY_NOTICES.md): the `todo` tool schema descriptions from
 * `vibe/core/tools/builtins/todo.py` and the guidance adapted from
 * `vibe/core/tools/builtins/prompts/todo.md`. Changes: ported from Python to
 * TypeScript for Pi, added model gating and rendering.
 *
 * Harness support for Mistral 5 Nano (NemoChonk) in Pi. Ports Mistral Vibe's
 * built-in `todo` tool, and activates it only while a NemoChonk model is in use.
 *
 * Why: Mistral 5 Nano outsources task tracking to the harness. Its model card
 * says "For agent workflows, decompose the task into explicit steps and define
 * tools the model can call." Without a todo tool it re-derives sub-tasks inside
 * thinking blocks, and when the user interjects it answers and then stops
 * without resuming the original work.
 *
 * Schema and semantics follow Vibe's `todo` tool
 * (vibe/core/tools/builtins/todo.py); the guidance follows Vibe's
 * `prompts/todo.md`.
 *
 * Activation: the tool is registered with `defaultActive: false` and enabled by
 * `sync()` only when the active model is a NemoChonk model. `promptGuidelines`
 * are included only while the tool is active, so other models never see them.
 *
 * State lives in tool-result `details` (Pi's "State Management" pattern), so it
 * survives restarts and follows the active branch.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { Text } from "@earendil-works/pi-tui";
import { Type, type Static } from "typebox";
import {
	PRIORITIES,
	STATUSES,
	normalize,
	renderTodoLine,
	renderTodoList,
	validateWrite,
	type Todo,
	type TodoDetails,
	type TodoPriority,
	type TodoStatus,
} from "./src/todo-logic.ts";

const TOOL_NAME = "todo";
const DISABLED_ENV = "PI_NEMOCHONK_TOOLS";

/** The subset of a Pi model needed to decide whether this harness applies. */
interface ModelRef {
	id?: string;
	provider?: string;
}

/**
 * Only a NemoChonk model gets the harness tools. Matching the model id rather
 * than the provider keeps a qengine endpoint serving some other model clean.
 */
function isNemochonk(model: ModelRef | undefined): boolean {
	if (!model) return false;
	const hay = `${model.provider ?? ""} ${model.id ?? ""}`.toLowerCase();
	return hay.includes("nemochonk");
}

const TodoItemSchema = Type.Object({
	id: Type.String({
		description: "Stable unique identifier for the task, reused across updates",
	}),
	content: Type.String({ description: "Brief description of the task" }),
	status: Type.Optional(
		StringEnum(STATUSES, {
			description:
				"Current status of the task: pending, in_progress, completed, cancelled",
		}),
	),
	priority: Type.Optional(
		StringEnum(PRIORITIES, {
			description: "Priority level of the task: high, medium, low",
		}),
	),
});

const todoParameters = Type.Object({
	action: StringEnum(["read", "write"] as const, {
		description:
			"Required on every call: 'read' to view the current list, or 'write' to replace it",
	}),
	todos: Type.Optional(
		Type.Array(TodoItemSchema, {
			description:
				"Required when action='write': the full todo list, which replaces the previous one",
		}),
	),
});

// `StringEnum` returns a pi-schema Schema, which typebox's Static cannot read
// (action would infer as `{}`). Declare the input type explicitly, as the
// other published extensions do, and cast the validated params to it.
type TodoInputItem = {
	id: string;
	content: string;
	status?: TodoStatus;
	priority?: TodoPriority;
};

type TodoInput = {
	action: "read" | "write";
	todos?: TodoInputItem[];
};

// The type Pi expects `prepareArguments` to return: typebox's read of the
// schema above (its StringEnum fields come through as `unknown`). Kept only
// for the shim's signature; the code works with TodoInput.
type TodoParams = Static<typeof todoParameters>;

export default function nemochonkTodo(pi: ExtensionAPI) {
	let todos: Todo[] = [];

	// Rebuild from the active branch, not from every entry: abandoned branches
	// are alternative histories.
	const reconstruct = (ctx: { sessionManager: { getBranch(): unknown[] } }): void => {
		todos = [];
		for (const entry of ctx.sessionManager.getBranch()) {
			const e = entry as {
				type?: string;
				message?: {
					role?: string;
					toolName?: string;
					isError?: boolean;
					details?: unknown;
				};
			};
			if (
				e.type === "message" &&
				e.message?.role === "toolResult" &&
				e.message.toolName === TOOL_NAME &&
				e.message.isError !== true
			) {
				const details = e.message.details as Partial<TodoDetails> | undefined;
				if (details && details.verb && Array.isArray(details.todos)) {
					todos = normalize(details.todos);
				}
			}
		}
	};

	/**
	 * Enable the tool only while a NemoChonk model is active, and put it away
	 * again when the user switches to another model. `promptGuidelines` follow
	 * the active set, so a non-NemoChonk model never sees the todo guidance.
	 */
	const sync = (model: ModelRef | undefined): void => {
		const active = pi.getActiveTools();
		const want =
			process.env[DISABLED_ENV] !== "0" && isNemochonk(model);
		const has = active.includes(TOOL_NAME);
		if (want && !has) {
			pi.setActiveTools([...new Set([...active, TOOL_NAME])]);
		} else if (!want && has) {
			pi.setActiveTools(active.filter((name) => name !== TOOL_NAME));
		}
	};

	pi.on("session_start", async (_event, ctx) => {
		reconstruct(ctx);
		sync(ctx.model);
	});

	// `/tree` switches the active branch.
	pi.on("session_tree", async (_event, ctx) => reconstruct(ctx));

	// Switching away from (or back to) a NemoChonk model.
	pi.on("model_select", async (event, _ctx) => sync(event.model));

	pi.registerTool({
		name: TOOL_NAME,
		label: "Todo",
		// Registered inactive: `sync()` turns it on for NemoChonk models only.
		defaultActive: false,
		description:
			"Maintain a task list for the current work. Use 'write' with the complete list " +
			"to record the steps of a multi-step task and update their status as you go; " +
			"'read' to view the current list. The list is the plan: keep it current.",
		promptSnippet: "Track multi-step work in a todo list (action: read | write)",
		promptGuidelines: [
			"Give the user a plan in the todo tool before starting a task with 3 or more distinct steps, then keep it current as you work.",
			"Use todo with action='write' and the complete list to record the steps of a multi-step task; each item needs a unique id and a content string.",
			"Mark exactly one todo in_progress before you start working on it, and mark it completed as soon as it is actually done.",
			"Only mark a todo completed when the work is fully done: never if tests are failing, the change is partial, or an error is unresolved. Add a new todo describing the blocker instead.",
			"After an interjection or a new instruction, re-read the todo list and continue the remaining in_progress and pending items instead of stopping.",
			"Keep the todo list small and actionable: prefer 3-8 items and remove tasks that are no longer relevant rather than marking them cancelled.",
		],
		parameters: todoParameters,
		// Some endpoints/models send arguments as a JSON string (mistral-vibe#271).
		prepareArguments(args) {
			if (typeof args === "string") {
				try {
					return JSON.parse(args) as TodoParams;
				} catch {
					// SAFETY: Invalid JSON is returned unchanged so Pi's schema validation
					// reports it; no valid TodoParams value is assumed here.
					return args as unknown as TodoParams;
				}
			}
			// SAFETY: Pi validates object arguments against todoParameters before
			// execute; the cast only bridges StringEnum's static inference.
			return args as unknown as TodoParams;
		},
		// Shared in-memory state: never run two todo calls concurrently.
		executionMode: "sequential",

		async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
			// SAFETY: Pi validates params against todoParameters before execute;
			// validateWrite still validates the todos payload at runtime.
			const input = params as unknown as TodoInput;

			if (input.action === "read") {
				return {
					content: [{ type: "text" as const, text: renderTodoList(todos) }],
					details: {
						verb: "Retrieved",
						todos: [...todos],
						total_count: todos.length,
					} satisfies TodoDetails,
				};
			}

			const next = validateWrite(input.todos);
			todos = next;
			return {
				content: [
					{ type: "text" as const, text: `Updated ${todos.length} todos` },
				],
				details: {
					verb: "Updated",
					todos: [...todos],
					total_count: todos.length,
				} satisfies TodoDetails,
			};
		},

		renderCall(args, theme) {
			// SAFETY: Rendering only reads optional fields and guards todos with
			// Array.isArray; malformed call arguments cannot affect execution.
			const input = (args ?? {}) as unknown as Partial<TodoInput>;
			let line = theme.fg("toolTitle", theme.bold("todo "));
			line += theme.fg("muted", input.action ?? "");
			if (input.action === "write" && Array.isArray(input.todos)) {
				line += theme.fg("dim", ` (${input.todos.length} items)`);
			}
			return new Text(line, 0, 0);
		},

		renderResult(result, { expanded }, theme) {
			const details = result.details as TodoDetails | undefined;
			const lines: string[] = [];
			lines.push(
				theme.fg(
					"success",
					`✓ ${details?.verb ?? "Updated"} ${details?.total_count ?? 0} todos`,
				),
			);
			if (details?.todos.length) {
				const shown = expanded ? details.todos : details.todos.slice(0, 6);
				for (const t of shown) {
					lines.push(theme.fg("dim", `  ${renderTodoLine(t)}`));
				}
				if (shown.length < details.todos.length) {
					lines.push(
						theme.fg("dim", `  · +${details.todos.length - shown.length} more`),
					);
				}
			}
			return new Text(lines.join("\n"), 0, 0);
		},
	});

	// `/todo` — print the current list without spending tokens.
	pi.registerCommand("todo", {
		description: "Show the current todo list",
		handler: async (_args, ctx) => {
			ctx.ui.notify(
				todos.length ? todos.map(renderTodoLine).join("\n") : "todo: (no todos)",
				"info",
			);
		},
	});
}
