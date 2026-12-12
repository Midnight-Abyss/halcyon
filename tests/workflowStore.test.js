import test from "node:test";
import assert from "node:assert/strict";
import { STORAGE_KEY, DEFAULT_WORKFLOWS, validateWorkflow, loadWorkflows, saveWorkflows } from "../src/lib/workflowStore.js";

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
