import test from "node:test";
import assert from "node:assert/strict";
import {
	MAX_TODOS,
	normalize,
	renderTodoLine,
	renderTodoList,
	validateWrite,
} from "../src/todo-logic.ts";

test("normalize fills defaults for missing status and priority", () => {
	const out = normalize([
		{ id: "inspect", content: "Read app.py", status: "in_progress" },
		{ id: "test", content: "Add a test" },
	]);
	assert.equal(out.length, 2);
	assert.deepEqual(out[0], {
		id: "inspect",
		content: "Read app.py",
		status: "in_progress",
		priority: "medium",
	});
	assert.equal(out[1].status, "pending");
	assert.equal(out[1].priority, "medium");
});

test("normalize drops items without string id or content", () => {
	const out = normalize([
		{ id: "ok", content: "fine" },
		{ id: "no-content" },
		{ content: "no-id" },
		null,
		42,
	]);
	assert.deepEqual(out.map((t) => t.id), ["ok"]);
});

test("normalize ignores unknown status and priority values", () => {
	const out = normalize([
		{ id: "a", content: "x", status: "weird", priority: "urgent" },
	]);
	assert.equal(out[0].status, "pending");
	assert.equal(out[0].priority, "medium");
});

test("normalize returns [] for non-arrays", () => {
	assert.deepEqual(normalize(undefined), []);
	assert.deepEqual(normalize("nope"), []);
	assert.deepEqual(normalize({}), []);
});

test("validateWrite rejects a missing list", () => {
	assert.throws(() => validateWrite(undefined), /todos` is required/);
});

test("validateWrite rejects an item without id/content", () => {
	assert.throws(
		() => validateWrite([{ id: "a" }]),
		/every item needs a string/,
	);
});

test("validateWrite rejects duplicate ids", () => {
	assert.throws(
		() =>
			validateWrite([
				{ id: "a", content: "one" },
				{ id: "a", content: "two" },
			]),
		/IDs must be unique/,
	);
});

test("validateWrite rejects more than one in_progress", () => {
	assert.throws(
		() =>
			validateWrite([
				{ id: "a", content: "one", status: "in_progress" },
				{ id: "b", content: "two", status: "in_progress" },
			]),
		/only one task may be in_progress/,
	);
});

test("validateWrite accepts exactly one in_progress", () => {
	const out = validateWrite([
		{ id: "a", content: "one", status: "in_progress" },
		{ id: "b", content: "two", status: "pending" },
	]);
	assert.equal(out.filter((t) => t.status === "in_progress").length, 1);
});

test("validateWrite rejects beyond MAX_TODOS", () => {
	const many = Array.from({ length: MAX_TODOS + 1 }, (_, i) => ({
		id: String(i),
		content: `task ${i}`,
	}));
	assert.throws(() => validateWrite(many), /cannot store more than/);
});

test("renderTodoList renders status, id, content and priority", () => {
	const text = renderTodoList([
		{ id: "a", content: "one", status: "in_progress", priority: "high" },
	]);
	assert.match(text, /- \[in_progress\] a: one \(priority high\)/);
	assert.equal(renderTodoList([]), "(no todos)");
});

test("renderTodoLine marks each status", () => {
	const base = { id: "a", content: "x", priority: "medium" as const };
	assert.match(renderTodoLine({ ...base, status: "completed" }), /^✔ /);
	assert.match(renderTodoLine({ ...base, status: "in_progress" }), /^▶ /);
	assert.match(renderTodoLine({ ...base, status: "cancelled" }), /^✖ /);
	assert.match(renderTodoLine({ ...base, status: "pending" }), /^· /);
});
