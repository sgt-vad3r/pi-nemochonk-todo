/**
 * Pure todo-list logic for the `todo` tool.
 *
 * Copyright 2026 sgt-vad3r. Licensed under the MIT License (see LICENSE).
 *
 * Portions derived from mistralai/mistral-vibe
 * (https://github.com/mistralai/mistral-vibe), Copyright 2025 Mistral AI,
 * licensed under the Apache License, Version 2.0 (see LICENSES/Apache-2.0.txt
 * and THIRD_PARTY_NOTICES.md): the validation rules from
 * `vibe/core/tools/builtins/todo.py`. Changes: ported from Python to
 * TypeScript for Pi.
 *
 * Kept free of Pi imports so it can be unit-tested without the Pi runtime.
 * Semantics follow Mistral Vibe's `todo` tool
 * (vibe/core/tools/builtins/todo.py).
 */

export const MAX_TODOS = 100;

export const STATUSES = ["pending", "in_progress", "completed", "cancelled"] as const;
export const PRIORITIES = ["high", "medium", "low"] as const;

export type TodoStatus = (typeof STATUSES)[number];
export type TodoPriority = (typeof PRIORITIES)[number];

export interface Todo {
	id: string;
	content: string;
	status: TodoStatus;
	priority: TodoPriority;
}

export interface TodoDetails {
	verb: string;
	todos: Todo[];
	total_count: number;
}

/**
 * Coerce whatever the model sent into well-formed todos.
 *
 * Items may be missing `status` or `priority` — models routinely omit them on
 * later items — so they default to `pending` / `medium`.
 */
export function normalize(items: unknown): Todo[] {
	if (!Array.isArray(items)) return [];
	const out: Todo[] = [];
	for (const raw of items) {
		if (raw === null || typeof raw !== "object") continue;
		const item = raw as Record<string, unknown>;
		if (typeof item.id !== "string" || typeof item.content !== "string") continue;
		const status = STATUSES.includes(item.status as TodoStatus)
			? (item.status as TodoStatus)
			: "pending";
		const priority = PRIORITIES.includes(item.priority as TodoPriority)
			? (item.priority as TodoPriority)
			: "medium";
		out.push({ id: item.id, content: item.content, status, priority });
	}
	return out;
}

/** Validate a write payload the way Vibe's `write_todos` does. */
export function validateWrite(todos: unknown): Todo[] {
	if (!Array.isArray(todos)) {
		throw new Error("todo: `todos` is required when action='write'");
	}
	const list = normalize(todos);
	if (list.length !== todos.length) {
		throw new Error("todo: every item needs a string `id` and a string `content`");
	}
	if (list.length > MAX_TODOS) {
		throw new Error(`todo: cannot store more than ${MAX_TODOS} todos`);
	}
	const ids = new Set(list.map((t) => t.id));
	if (ids.size !== list.length) {
		throw new Error("todo: todo IDs must be unique");
	}
	const inProgress = list.filter((t) => t.status === "in_progress").length;
	if (inProgress > 1) {
		throw new Error(
			"todo: only one task may be in_progress at a time; mark the others pending",
		);
	}
	return list;
}

/** One line for the TUI / `/todo`, e.g. `▶ inspect: Read app.py`. */
export function renderTodoLine(t: Todo): string {
	const mark =
		t.status === "completed"
			? "✔"
			: t.status === "in_progress"
				? "▶"
				: t.status === "cancelled"
					? "✖"
					: "·";
	return `${mark} ${t.id}: ${t.content}`;
}

/** The list as the model sees it on `action: "read"`. */
export function renderTodoList(todos: Todo[]): string {
	if (!todos.length) return "(no todos)";
	return todos
		.map((t) => `- [${t.status}] ${t.id}: ${t.content} (priority ${t.priority})`)
		.join("\n");
}
