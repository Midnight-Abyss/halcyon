import test from "node:test";
import assert from "node:assert/strict";
import { STORAGE_KEY, DEFAULT_WORKFLOWS, MAX_WORKFLOW_EXPORT_BYTES, validateWorkflow, loadWorkflows, saveWorkflows, exportWorkflows, importWorkflows, connectNodes, removeNode } from "../src/lib/workflowStore.js";

function fakeStorage(initial = null) {
  let value = initial;
  return {
    getItem: () => value,
    setItem: (_key, next) => { value = next; },
    read: () => value
  };
}

test("default workflows are valid directed acyclic graphs", () => {
  for (const workflow of DEFAULT_WORKFLOWS) assert.deepEqual(validateWorkflow(workflow), []);
});

test("workflow store persists and restores versioned definitions", () => {
  const storage = fakeStorage();
  saveWorkflows(DEFAULT_WORKFLOWS, storage);
  const raw = JSON.parse(storage.read());
  assert.equal(raw.version, 1);
  assert.deepEqual(loadWorkflows(storage), DEFAULT_WORKFLOWS);
  assert.equal(STORAGE_KEY, "nudgexr.workflow-store.v1");
});

test("dangling edges and duplicate IDs are rejected", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  workflow.connections.push({ from: "missing", to: "n2" });
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("existing nodes")));
});

test("cyclic workflows are rejected", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  workflow.connections.push({ from: "n3", to: "n1" });
  assert.ok(validateWorkflow(workflow).some((error) => error.includes("acyclic")));
});

test("invalid persisted data falls back to safe defaults", () => {
  const storage = fakeStorage("{not-json");
  assert.deepEqual(loadWorkflows(storage), DEFAULT_WORKFLOWS);
});

test("workflow exports round-trip through the versioned import validator", () => {
  const serialized = exportWorkflows(DEFAULT_WORKFLOWS);
  assert.deepEqual(importWorkflows(serialized), DEFAULT_WORKFLOWS);
});

test("workflow imports reject unsupported versions and malformed graphs", () => {
  assert.throws(() => importWorkflows(JSON.stringify({ version: 2, workflows: DEFAULT_WORKFLOWS })), /version 1/);
  const invalid = structuredClone(DEFAULT_WORKFLOWS[0]);
  invalid.connections.push({ from: "missing", to: "n1" });
  assert.throws(() => importWorkflows(JSON.stringify({ version: 1, workflows: [invalid] })), /existing nodes/);
});

test("workflow import and export enforce the same bounded payload size", () => {
  const oversized = " ".repeat(MAX_WORKFLOW_EXPORT_BYTES + 1);
  assert.throws(() => importWorkflows(oversized), /256 KiB/);
  const huge = structuredClone(DEFAULT_WORKFLOWS);
  huge[0].nodes[0].content = "x".repeat(MAX_WORKFLOW_EXPORT_BYTES);
  assert.throws(() => exportWorkflows(huge), /256 KiB/);
});

test("workflow collections reject duplicate workflow identifiers", () => {
  const duplicate = structuredClone(DEFAULT_WORKFLOWS[0]);
  assert.throws(() => saveWorkflows([DEFAULT_WORKFLOWS[0], duplicate], fakeStorage()), /Duplicate workflow ID/);
  assert.throws(() => importWorkflows(JSON.stringify({ version: 1, workflows: [DEFAULT_WORKFLOWS[0], duplicate] })), /Duplicate workflow ID/);
});


test("connectNodes adds a valid edge without mutating the original workflow", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  const next = connectNodes(workflow, "n3", "n4");
  assert.equal(next.connections.length, workflow.connections.length + 1);
  assert.deepEqual(next.connections.at(-1), { from: "n3", to: "n4" });
  assert.equal(workflow.connections.length, 3);
});

test("connectNodes rejects self, duplicate, dangling and cyclic edges", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  assert.throws(() => connectNodes(workflow, "n1", "n1"), /Self-connections/);
  assert.throws(() => connectNodes(workflow, "n1", "n2"), /Duplicate connection/);
  assert.throws(() => connectNodes(workflow, "missing", "n2"), /existing nodes/);
  assert.throws(() => connectNodes(workflow, "n4", "n1"), /acyclic/);
});


test("removeNode deletes the node and all incident edges without mutating the source", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  const next = removeNode(workflow, "n2");
  assert.equal(next.nodes.some((node) => node.id === "n2"), false);
  assert.equal(next.connections.some((edge) => edge.from === "n2" || edge.to === "n2"), false);
  assert.equal(workflow.nodes.some((node) => node.id === "n2"), true);
});

test("removeNode rejects unknown node identifiers", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  assert.throws(() => removeNode(workflow, "missing"), /does not exist/);
});
