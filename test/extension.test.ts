import test from "node:test";
import assert from "node:assert/strict";
import nemochonkTodo from "../index.ts";

type AnyFn = (...args: any[]) => any;

/** Minimal fake of the Pi ExtensionAPI the extension actually uses. */
function makeHarness(initialActive: string[] = ["read", "bash"]) {
	const handlers = new Map<string, AnyFn[]>();
	const tools: any[] = [];
	const commands: any[] = [];
	let active = [...initialActive];

	const pi = {
		on(event: string, handler: AnyFn) {
			const list = handlers.get(event) ?? [];
			list.push(handler);
			handlers.set(event, list);
			return () => {};
		},
		registerTool(def: any) {
			tools.push(def);
		},
		registerCommand(name: string, opts: any) {
			commands.push({ name, ...opts });
		},
		getActiveTools() {
			return [...active];
		},
		setActiveTools(names: string[]) {
			active = [...names];
		},
	};

	nemochonkTodo(pi as any);

	const fire = async (event: string, payload: any, ctx: any) => {
		for (const handler of handlers.get(event) ?? []) await handler(payload, ctx);
	};

	return { pi, handlers, tools, commands, fire, getActive: () => [...active] };
}

const NEMO = { provider: "qengine", id: "nemochonk-spellbreak-dual" };
const OTHER = { provider: "deepseek", id: "deepseek-v4-pro" };

function ctxWith(model: any, branch: any[] = []) {
	return { model, sessionManager: { getBranch: () => branch } };
}

const FOUR = [
	{ id: "inspect", content: "Inspect app.py", status: "in_progress", priority: "high" },
	{ id: "impl", content: "Add config", status: "pending", priority: "high" },
	{ id: "test", content: "Add test", status: "pending", priority: "medium" },
	{ id: "verify", content: "Run tests", status: "pending", priority: "medium" },
];

const toolResultEntry = (todos: any[], opts: { isError?: boolean; verb?: string } = {}) => ({
	type: "message",
	message: {
		role: "toolResult",
		toolName: "todo",
		isError: opts.isError ?? false,
		details: { verb: opts.verb ?? "Updated", todos, total_count: todos.length },
	},
});

const run = (tool: any, params: any) =>
	tool.execute("call-id", params, undefined, undefined, {});

const textOf = (res: any) =>
	res.content.map((c: any) => c.text).join("\n");

// ---------- registration ----------

test("registers the todo tool inactive with sequential execution", () => {
	const h = makeHarness();
	const tool = h.tools.find((t) => t.name === "todo");
	assert.ok(tool, "todo tool registered");
	assert.equal(tool.defaultActive, false);
	assert.equal(tool.executionMode, "sequential");
	assert.equal(typeof tool.description, "string");
	assert.ok(tool.promptSnippet.includes("todo"));
	assert.ok(Array.isArray(tool.promptGuidelines) && tool.promptGuidelines.length > 0);
	for (const line of tool.promptGuidelines) {
		assert.match(line, /todo/i, "every guideline names the tool");
	}
});

test("registers the /todo command", () => {
	const h = makeHarness();
	const cmd = h.commands.find((c) => c.name === "todo");
	assert.ok(cmd);
	assert.equal(typeof cmd.handler, "function");
	assert.equal(typeof cmd.description, "string");
});

// ---------- model gating ----------

test("activates todo when a NemoChonk model is active on session_start", async () => {
	const h = makeHarness(["read", "bash"]);
	await h.fire("session_start", { reason: "startup" }, ctxWith(NEMO));
	const active = h.getActive();
	assert.ok(active.includes("todo"));
	assert.ok(active.includes("read") && active.includes("bash"), "keeps existing tools");
});

test("does not activate todo for a non-NemoChonk model", async () => {
	const h = makeHarness(["read", "bash"]);
	await h.fire("session_start", { reason: "startup" }, ctxWith(OTHER));
	assert.equal(h.getActive().includes("todo"), false);
});

test("matches the model by id or provider containing nemochonk", async () => {
	const h1 = makeHarness(["read"]);
	await h1.fire("session_start", {}, ctxWith({ provider: "x", id: "NemoChonk-whatever" }));
	assert.ok(h1.getActive().includes("todo"));

	const h2 = makeHarness(["read"]);
	await h2.fire("session_start", {}, ctxWith({ provider: "nemochonk", id: "some-model" }));
	assert.ok(h2.getActive().includes("todo"));
});

test("switching away from NemoChonk disables todo; switching back re-enables it", async () => {
	const h = makeHarness(["read", "bash"]);
	await h.fire("session_start", {}, ctxWith(NEMO));
	assert.ok(h.getActive().includes("todo"));

	await h.fire("model_select", { model: OTHER }, {});
	assert.equal(h.getActive().includes("todo"), false);
	assert.ok(h.getActive().includes("read"), "other tools stay active");

	await h.fire("model_select", { model: NEMO }, {});
	assert.ok(h.getActive().includes("todo"));
});

test("PI_NEMOCHONK_TOOLS=0 disables activation", async () => {
	const previous = process.env.PI_NEMOCHONK_TOOLS;
	process.env.PI_NEMOCHONK_TOOLS = "0";
	try {
		const h = makeHarness(["read"]);
		await h.fire("session_start", {}, ctxWith(NEMO));
		assert.equal(h.getActive().includes("todo"), false);
		await h.fire("model_select", { model: NEMO }, {});
		assert.equal(h.getActive().includes("todo"), false);
	} finally {
		if (previous === undefined) delete process.env.PI_NEMOCHONK_TOOLS;
		else process.env.PI_NEMOCHONK_TOOLS = previous;
	}
});

test("PI_NEMOCHONK_TOOLS=0 removes an already active todo tool", async () => {
	const previous = process.env.PI_NEMOCHONK_TOOLS;
	process.env.PI_NEMOCHONK_TOOLS = "0";
	try {
		const h = makeHarness(["read", "todo"]);
		await h.fire("session_start", {}, ctxWith(NEMO));
		assert.deepEqual(h.getActive(), ["read"]);
		await h.fire("model_select", { model: NEMO }, {});
		assert.deepEqual(h.getActive(), ["read"]);
	} finally {
		if (previous === undefined) delete process.env.PI_NEMOCHONK_TOOLS;
		else process.env.PI_NEMOCHONK_TOOLS = previous;
	}
});

// ---------- state ----------

test("write then read returns the stored list", async () => {
	const h = makeHarness();
	const tool = h.tools.find((t) => t.name === "todo");

	const write = await run(tool, { action: "write", todos: FOUR });
	assert.equal(write.details.verb, "Updated");
	assert.equal(write.details.total_count, 4);
	assert.deepEqual(write.details.todos, FOUR);

	const read = await run(tool, { action: "read" });
	const text = textOf(read);
	assert.match(text, /- \[in_progress\] inspect: Inspect app\.py \(priority high\)/);
	assert.match(text, /- \[pending\] verify: Run tests \(priority medium\)/);
});

test("read on an empty list says (no todos)", async () => {
	const h = makeHarness();
	const tool = h.tools.find((t) => t.name === "todo");
	const read = await run(tool, { action: "read" });
	assert.equal(textOf(read), "(no todos)");
});

test("write rejects bad payloads (duplicate ids, two in_progress, missing todos)", async () => {
	const h = makeHarness();
	const tool = h.tools.find((t) => t.name === "todo");

	await assert.rejects(
		() =>
			run(tool, {
				action: "write",
				todos: [
					{ id: "a", content: "one" },
					{ id: "a", content: "two" },
				],
			}),
		/IDs must be unique/,
	);
	await assert.rejects(
		() =>
			run(tool, {
				action: "write",
				todos: [
					{ id: "a", content: "one", status: "in_progress" },
					{ id: "b", content: "two", status: "in_progress" },
				],
			}),
		/only one task may be in_progress/,
	);
	await assert.rejects(() => run(tool, { action: "write" }), /todos` is required/);
});

test("reconstructs the list from the active branch on session_start", async () => {
	const h = makeHarness();
	const branch = [
		{ type: "message", message: { role: "user", content: "hi" } },
		toolResultEntry(FOUR),
	];
	await h.fire("session_start", { reason: "resume" }, ctxWith(NEMO, branch));

	const tool = h.tools.find((t) => t.name === "todo");
	const read = await run(tool, { action: "read" });
	assert.equal(read.details.total_count, 4);
	assert.match(textOf(read), /inspect: Inspect app\.py/);
});

test("ignores errored or malformed todo tool results when reconstructing", async () => {
	const h = makeHarness();
	const branch = [
		toolResultEntry(FOUR, { isError: true }),
		{ type: "message", message: { role: "toolResult", toolName: "todo", details: {} } },
		{ type: "message", message: { role: "toolResult", toolName: "bash", details: { verb: "Updated", todos: FOUR, total_count: 4 } } },
	];
	await h.fire("session_start", {}, ctxWith(NEMO, branch));
	const tool = h.tools.find((t) => t.name === "todo");
	assert.equal(textOf(await run(tool, { action: "read" })), "(no todos)");
});

test("last todo result in the branch wins", async () => {
	const h = makeHarness();
	const later = [
		{ id: "only", content: "Only task", status: "pending", priority: "low" },
	];
	const branch = [toolResultEntry(FOUR), toolResultEntry(later)];
	await h.fire("session_start", {}, ctxWith(NEMO, branch));
	const tool = h.tools.find((t) => t.name === "todo");
	const read = await run(tool, { action: "read" });
	assert.equal(read.details.total_count, 1);
	assert.match(textOf(read), /only: Only task/);
});

test("session_tree rebuilds from the new branch", async () => {
	const h = makeHarness();
	const tool = h.tools.find((t) => t.name === "todo");
	await h.fire("session_start", {}, ctxWith(NEMO, []));
	await run(tool, { action: "write", todos: FOUR });

	const other = [{ id: "a", content: "Alpha", status: "pending", priority: "low" }];
	await h.fire("session_tree", {}, ctxWith(NEMO, [toolResultEntry(other)]));
	const read = await run(tool, { action: "read" });
	assert.equal(read.details.total_count, 1);
	assert.match(textOf(read), /a: Alpha/);
});

// ---------- prepareArguments ----------

test("prepareArguments parses JSON-string args and passes objects through", () => {
	const h = makeHarness();
	const tool = h.tools.find((t) => t.name === "todo");

	assert.deepEqual(tool.prepareArguments('{"action":"read"}'), { action: "read" });
	const obj = { action: "read" };
	assert.equal(tool.prepareArguments(obj), obj);
	// invalid JSON is returned untouched so validation can report it
	assert.equal(tool.prepareArguments("not json"), "not json");
});

// ---------- rendering ----------

const theme = { fg: (_color: string, text: string) => text, bold: (text: string) => text } as any;

test("renderCall shows action and item count", () => {
	const h = makeHarness();
	const tool = h.tools.find((t) => t.name === "todo");
	const out = tool.renderCall({ action: "write", todos: FOUR }, theme).render(200).join("\n");
	assert.match(out, /todo write \(4 items\)/);

	const readOut = tool.renderCall({ action: "read" }, theme).render(200).join("\n");
	assert.match(readOut, /todo read/);
});

test("renderResult shows the summary and collapsed tasks", () => {
	const h = makeHarness();
	const tool = h.tools.find((t) => t.name === "todo");
	const result = { details: { verb: "Updated", todos: FOUR, total_count: 4 } };
	const out = tool.renderResult(result, { expanded: false }, theme).render(200).join("\n");
	assert.match(out, /✓ Updated 4 todos/);
	assert.match(out, /inspect/);

	const many = Array.from({ length: 8 }, (_, i) => ({
		id: String(i),
		content: `task ${i}`,
		status: "pending",
		priority: "medium",
	}));
	const collapsed = tool
		.renderResult({ details: { verb: "Updated", todos: many, total_count: 8 } }, { expanded: false }, theme)
		.render(200)
		.join("\n");
	assert.match(collapsed, /\+2 more/);

	const expanded = tool
		.renderResult({ details: { verb: "Updated", todos: many, total_count: 8 } }, { expanded: true }, theme)
		.render(200)
		.join("\n");
	assert.doesNotMatch(expanded, /more/);
});

// ---------- /todo command ----------

test("/todo prints (no todos) when empty and the list after a write", async () => {
	const h = makeHarness();
	const tool = h.tools.find((t) => t.name === "todo");
	const cmd = h.commands.find((c) => c.name === "todo");

	const notices: string[] = [];
	const ctx = { ui: { notify: (msg: string) => notices.push(msg) } };

	await cmd.handler("", ctx);
	assert.equal(notices[0], "todo: (no todos)");

	await run(tool, { action: "write", todos: FOUR });
	await cmd.handler("", ctx);
	assert.match(notices[1], /▶ inspect: Inspect app\.py/);
	assert.match(notices[1], /· test: Add test/);
});
