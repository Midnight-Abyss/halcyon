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

test("workflow metadata and required node content match the persisted schema", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);

  workflow.id = "x".repeat(129);
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("Workflow ID must contain")));

  workflow.id = "valid-id";
  workflow.triggers = ["valid", 42];
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("Workflow triggers")));

  workflow.triggers = [];
  workflow.settings.autoExecute = "false";
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("Workflow settings")));

  workflow.settings.autoExecute = false;
  workflow.lastModified = "not-a-timestamp";
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("lastModified")));

  workflow.lastModified = "2026-12-14T00:00:00.000Z";
  delete workflow.nodes[0].content;
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("Node content")));
});

test("workflow triggers enforce bounded text values", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  workflow.triggers = ["x".repeat(501)];
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("Workflow triggers")));
});


test("workflow lastModified requires a valid RFC 3339 timestamp with timezone", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  for (const invalid of [
    "2026-12-14T00:00:00",
    "2026-02-30T00:00:00Z",
    "2026-12-14T25:00:00Z",
    "2026-12-14T00:00:00+25:00",
    "not-a-timestamp"
  ]) {
    workflow.lastModified = invalid;
    assert.ok(
      validateWorkflow(workflow).some((error) => error.includes("lastModified")),
      invalid
    );
  }
  workflow.lastModified = "2026-12-14T00:00:00.000Z";
  assert.equal(validateWorkflow(workflow).some((error) => error.includes("lastModified")), false);
  workflow.lastModified = "2026-12-14T05:30:00+05:30";
  assert.equal(validateWorkflow(workflow).some((error) => error.includes("lastModified")), false);
});
