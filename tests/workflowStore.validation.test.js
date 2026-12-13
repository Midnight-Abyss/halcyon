import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_WORKFLOWS, validateWorkflow } from "../src/lib/workflowStore.js";

test("workflow nodes enforce bounded identifiers, titles and content", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  workflow.nodes[0].title = "x".repeat(101);
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("title of at most 100")));
  workflow.nodes[0].title = "valid title";
  workflow.nodes[0].content = "x".repeat(262145);
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("256 KiB")));
});

test("workflow node coordinates are bounded", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  workflow.nodes[0].x = 1000001;
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("within ±1,000,000")));
});
