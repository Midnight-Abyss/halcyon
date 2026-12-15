import test from "node:test";
import assert from "node:assert/strict";
import { STORAGE_KEY, RECOVERY_KEY, VERSION_HISTORY_KEY, DEFAULT_WORKFLOWS, MAX_WORKFLOW_EXPORT_BYTES, MAX_HISTORY_ENTRIES, MAX_VERSION_SNAPSHOTS, validateWorkflow, loadWorkflows, saveWorkflows, exportWorkflows, importWorkflows, connectNodes, removeNode, createHistoryState, validateHistoryState, recordHistory, undoHistory, redoHistory, createVersionSnapshot, createVersionHistory, recordVersion, diffVersions, diffWorkflowDetails, restoreVersion, loadVersionHistory, saveVersionHistory, moveNode } from "../src/lib/workflowStore.js";

function fakeStorage(initial = null) {
  const values = new Map();
  if (initial !== null) values.set(STORAGE_KEY, initial);
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, next) => { values.set(key, next); },
    removeItem: (key) => { values.delete(key); },
    read: (key = STORAGE_KEY) => values.get(key) ?? null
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

test("workflow save recovers a validated pending snapshot after primary write failure", () => {
  const storage = fakeStorage();
  const changed = structuredClone(DEFAULT_WORKFLOWS);
  changed[0].name = "Recovered after interrupted save";
  const setItem = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === STORAGE_KEY) throw new Error("simulated primary write failure");
    setItem(key, value);
  };

  assert.throws(() => saveWorkflows(changed, storage), /simulated primary write failure/);
  assert.ok(storage.read(RECOVERY_KEY));
  assert.equal(loadWorkflows(storage)[0].name, "Recovered after interrupted save");
});

test("invalid pending recovery data does not replace a valid primary store", () => {
  const storage = fakeStorage();
  saveWorkflows(DEFAULT_WORKFLOWS, storage);
  const changed = structuredClone(DEFAULT_WORKFLOWS);
  changed[0].name = "Unvalidated recovery";
  storage.setItem(RECOVERY_KEY, JSON.stringify({ version: 99, workflows: changed }));
  assert.deepEqual(loadWorkflows(storage), DEFAULT_WORKFLOWS);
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

test("workflow history supports undo and redo without mutating snapshots", () => {
  const initial = createHistoryState(DEFAULT_WORKFLOWS);
  const changed = structuredClone(DEFAULT_WORKFLOWS);
  changed[0].name = "Renamed workflow";
  const recorded = recordHistory(initial, changed);

  assert.equal(recorded.past.length, 1);
  assert.equal(recorded.present[0].name, "Renamed workflow");
  assert.equal(initial.present[0].name, DEFAULT_WORKFLOWS[0].name);

  const undone = undoHistory(recorded);
  assert.equal(undone.present[0].name, DEFAULT_WORKFLOWS[0].name);
  assert.equal(undone.future[0][0].name, "Renamed workflow");

  const redone = redoHistory(undone);
  assert.equal(redone.present[0].name, "Renamed workflow");
  assert.equal(redone.future.length, 0);
});

test("workflow history clears redo after a new edit and bounds retained snapshots", () => {
  let history = createHistoryState(DEFAULT_WORKFLOWS);
  const first = structuredClone(DEFAULT_WORKFLOWS);
  first[0].name = "First edit";
  history = recordHistory(history, first);
  history = undoHistory(history);
  assert.equal(history.future.length, 1);

  const replacement = structuredClone(DEFAULT_WORKFLOWS);
  replacement[0].name = "Replacement edit";
  history = recordHistory(history, replacement);
  assert.equal(history.future.length, 0);

  for (let index = 0; index < MAX_HISTORY_ENTRIES + 5; index += 1) {
    const next = structuredClone(history.present);
    next[0].name = "Edit " + index;
    history = recordHistory(history, next);
  }
  assert.equal(history.past.length, MAX_HISTORY_ENTRIES);
});

test("undo and redo are safe no-ops when history is empty", () => {
  const history = createHistoryState(DEFAULT_WORKFLOWS);
  assert.equal(undoHistory(history), history);
  assert.equal(redoHistory(history), history);
});


test("version history records bounded immutable snapshots and ignores identical versions", () => {
  let versions = createVersionHistory(DEFAULT_WORKFLOWS);
  const changed = structuredClone(DEFAULT_WORKFLOWS);
  changed[0].name = "Version two";
  versions = recordVersion(versions, changed, { id: "v2", label: "Rename" });
  assert.equal(versions.length, 2);
  assert.equal(recordVersion(versions, changed), versions);
  assert.equal(versions[0].workflows[0].name, DEFAULT_WORKFLOWS[0].name);

  for (let index = 0; index < MAX_VERSION_SNAPSHOTS + 3; index += 1) {
    const next = structuredClone(changed);
    next[0].name = "Version " + index;
    versions = recordVersion(versions, next, { id: "generated-" + index });
  }
  assert.equal(versions.length, MAX_VERSION_SNAPSHOTS);
});

test("version diff identifies additions, removals and modifications", () => {
  const before = createVersionSnapshot(DEFAULT_WORKFLOWS, { id: "before" });
  const changed = structuredClone(DEFAULT_WORKFLOWS);
  changed[0].name = "Renamed onboarding";
  changed.push({
    ...structuredClone(DEFAULT_WORKFLOWS[1]),
    id: "workflow-added",
    name: "New workflow",
  });
  const after = createVersionSnapshot(changed, { id: "after" });
  const diff = diffVersions(before, after);
  assert.deepEqual(diff.map((item) => item.change), ["modified", "added"]);
  assert.equal(diff[0].workflowName, "Renamed onboarding");
});

test("version restore validates and returns an isolated snapshot", () => {
  const versions = createVersionHistory(DEFAULT_WORKFLOWS);
  const restored = restoreVersion(versions, versions[0].id);
  restored[0].name = "Mutated copy";
  assert.equal(versions[0].workflows[0].name, DEFAULT_WORKFLOWS[0].name);
  assert.throws(() => restoreVersion(versions, "missing"), /does not exist/);
});

test("version history storage rejects malformed snapshots and round-trips valid history", () => {
  const storage = fakeStorage();
  const versions = createVersionHistory(DEFAULT_WORKFLOWS);
  saveVersionHistory(versions, storage);
  assert.deepEqual(loadVersionHistory(storage), versions);
  storage.setItem(VERSION_HISTORY_KEY, JSON.stringify([{ id: "bad", workflows: [] }]));
  const fallback = loadVersionHistory(storage);
  assert.equal(fallback.length, 1);
  assert.deepEqual(fallback[0].workflows, DEFAULT_WORKFLOWS);
  assert.notEqual(fallback[0].id, "bad");
});


test("granular workflow diff identifies node field and connection changes", () => {
  const before = structuredClone(DEFAULT_WORKFLOWS);
  const after = structuredClone(DEFAULT_WORKFLOWS);
  after[0].nodes[0].title = "Updated trigger";
  after[0].nodes[1].x = 360;
  after[0].connections = after[0].connections.filter((edge) => edge.to !== "n3");
  after[0].connections.push({ from: "n1", to: "n4" });
  const changes = diffWorkflowDetails(before, after);
  assert.ok(changes.some((item) => item.kind === "node-field" &&
    item.nodeId === "n1" && item.field === "title"));
  assert.ok(changes.some((item) => item.kind === "node-field" &&
    item.nodeId === "n2" && item.field === "x"));
  assert.ok(changes.some((item) => item.kind === "connection-removed" &&
    item.before.from === "n2" && item.before.to === "n3"));
  assert.ok(changes.some((item) => item.kind === "connection-added" &&
    item.after.from === "n1" && item.after.to === "n4"));
  assert.deepEqual(before, DEFAULT_WORKFLOWS);
});

test("granular workflow diff rejects invalid workflow snapshots", () => {
  const invalid = structuredClone(DEFAULT_WORKFLOWS);
  invalid[0].connections.push({ from: "missing", to: "n1" });
  assert.throws(() => diffWorkflowDetails(DEFAULT_WORKFLOWS, invalid), /existing nodes/);
});


test("persisted workflow and recovery snapshots reject oversized storage values", () => {
  const storage = fakeStorage(" ".repeat(256 * 1024 + 1));
  assert.deepEqual(loadWorkflows(storage), DEFAULT_WORKFLOWS);

  const recoveryStorage = fakeStorage();
  recoveryStorage.setItem(RECOVERY_KEY, " ".repeat(256 * 1024 + 1));
  saveWorkflows(DEFAULT_WORKFLOWS, recoveryStorage);
  recoveryStorage.setItem(RECOVERY_KEY, " ".repeat(256 * 1024 + 1));
  assert.deepEqual(loadWorkflows(recoveryStorage), DEFAULT_WORKFLOWS);
});

test("oversized persisted version history falls back to a fresh valid snapshot", () => {
  const storage = fakeStorage();
  storage.setItem(VERSION_HISTORY_KEY, " ".repeat(5 * 1024 * 1024 + 1));
  const history = loadVersionHistory(storage);
  assert.equal(history.length, 1);
  assert.deepEqual(history[0].workflows, DEFAULT_WORKFLOWS);
});


test("moveNode changes only the selected node and preserves the original workflow", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  const original = structuredClone(workflow);
  const moved = moveNode(workflow, "n1", 20, 0);

  assert.equal(moved.nodes.find((node) => node.id === "n1").x,
    original.nodes.find((node) => node.id === "n1").x + 20);
  assert.deepEqual(moved.nodes.filter((node) => node.id !== "n1"),
    original.nodes.filter((node) => node.id !== "n1"));
  assert.deepEqual(workflow, original);
  assert.deepEqual(validateWorkflow(moved), []);
});

test("moveNode clamps positions to the visible editor canvas", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  workflow.nodes[0].x = 0;
  workflow.nodes[0].y = 0;
  const moved = moveNode(workflow, workflow.nodes[0].id, -20, -20);
  assert.equal(moved.nodes[0].x, 0);
  assert.equal(moved.nodes[0].y, 0);

  workflow.nodes[0].x = 640;
  workflow.nodes[0].y = 330;
  const movedToMaximum = moveNode(workflow, workflow.nodes[0].id, 20, 20);
  assert.equal(movedToMaximum.nodes[0].x, 640);
  assert.equal(movedToMaximum.nodes[0].y, 330);
});

test("moveNode rejects invalid offsets and unknown node IDs", () => {
  const workflow = structuredClone(DEFAULT_WORKFLOWS[0]);
  for (const [dx, dy] of [[0, 0], [1.5, 0], [0, Number.NaN], [1001, 0]]) {
    assert.throws(() => moveNode(workflow, workflow.nodes[0].id, dx, dy), /integer offsets/);
  }
  assert.throws(() => moveNode(workflow, "missing", 20, 0), /Node does not exist/);
});


test("undo and redo reject malformed or oversized history before cloning snapshots", () => {
  const valid = createHistoryState(DEFAULT_WORKFLOWS);
  const invalidSnapshot = structuredClone(DEFAULT_WORKFLOWS);
  invalidSnapshot[0].connections.push({ from: "missing", to: "n1" });

  for (const malformed of [
    null,
    { past: {}, present: DEFAULT_WORKFLOWS, future: [] },
    { past: [invalidSnapshot], present: DEFAULT_WORKFLOWS, future: [] },
    { past: [], present: invalidSnapshot, future: [] },
    { past: [], present: DEFAULT_WORKFLOWS, future: [invalidSnapshot] },
    { past: Array.from({ length: MAX_HISTORY_ENTRIES + 1 }, () => DEFAULT_WORKFLOWS),
      present: DEFAULT_WORKFLOWS, future: [] }
  ]) {
    assert.throws(() => undoHistory(malformed), /history|History|snapshot|workflow/i);
    assert.throws(() => redoHistory(malformed), /history|History|snapshot|workflow/i);
    assert.throws(() => recordHistory(malformed, DEFAULT_WORKFLOWS), /history|History|snapshot|workflow/i);
  }

  assert.deepEqual(validateHistoryState(valid), []);
});


test("undo history rejects aggregate serialized state above the 5 MiB ceiling", () => {
  const oversized = createHistoryState(DEFAULT_WORKFLOWS);
  oversized.present[0].extensionPayload = "x".repeat(5 * 1024 * 1024 + 1);

  assert.match(validateHistoryState(oversized).join(" "), /5 MiB/);
  assert.throws(() => undoHistory(oversized), /5 MiB/);
  assert.throws(() => redoHistory(oversized), /5 MiB/);
  assert.throws(() => recordHistory(oversized, DEFAULT_WORKFLOWS), /5 MiB/);
});


test("undo history rejects non-serializable retained state", () => {
  const cyclic = createHistoryState(DEFAULT_WORKFLOWS);
  cyclic.present[0].extensionState = cyclic;
  assert.match(validateHistoryState(cyclic).join(" "), /JSON-serializable/);
  assert.throws(() => undoHistory(cyclic), /JSON-serializable/);
});


test("workflow collection rejects oversized extension fields before clone and history creation", () => {
  const oversized = structuredClone(DEFAULT_WORKFLOWS);
  oversized[0].extensionPayload = "x".repeat(MAX_WORKFLOW_EXPORT_BYTES + 1);
  assert.throws(() => createHistoryState(oversized), /256 KiB/);
  assert.throws(() => exportWorkflows(oversized), /256 KiB/);
});

test("workflow collection rejects cyclic and non-JSON extension state", () => {
  const cyclic = structuredClone(DEFAULT_WORKFLOWS);
  cyclic[0].extensionState = cyclic;
  assert.throws(() => createHistoryState(cyclic), /JSON-serializable/);

  const bigint = structuredClone(DEFAULT_WORKFLOWS);
  bigint[0].extensionValue = 1n;
  assert.throws(() => createHistoryState(bigint), /JSON-serializable/);
});


test("version history rejects duplicate IDs and non-RFC3339 timestamps", () => {
  const first = createVersionSnapshot(DEFAULT_WORKFLOWS, {
    id: "rotation-check-1",
    createdAt: "2026-12-15T10:00:00Z",
    label: "Initial"
  });
  const duplicate = structuredClone(first);
  duplicate.label = "Duplicate ID";

  const storage = fakeStorage();
  assert.throws(() => saveVersionHistory([first, duplicate], storage), /Version history is invalid/);
  storage.setItem(VERSION_HISTORY_KEY, JSON.stringify([first, duplicate]));
  assert.equal(loadVersionHistory(storage).length, 1);
  assert.equal(loadVersionHistory(storage)[0].label, "Initial version");

  const malformedTime = structuredClone(first);
  malformedTime.id = "rotation-check-2";
  malformedTime.createdAt = "2026-02-30T10:00:00Z";
  assert.throws(() => saveVersionHistory([malformedTime], storage), /Version history is invalid/);
});



test("workflow save remains recoverable when journal cleanup fails after primary commit", () => {
  const storage = fakeStorage();
  const changed = structuredClone(DEFAULT_WORKFLOWS);
  changed[0].name = "Committed with stale recovery journal";
  const removeItem = storage.removeItem;
  storage.removeItem = (key) => {
    if (key === RECOVERY_KEY) throw new Error("simulated journal cleanup failure");
    removeItem(key);
  };

  assert.throws(() => saveWorkflows(changed, storage), /journal cleanup failure/);
  assert.deepEqual(JSON.parse(storage.read()).workflows, changed);
  assert.ok(storage.read(RECOVERY_KEY));
  assert.deepEqual(loadWorkflows(storage), changed);
});


test("workflow save remains recoverable when journal cleanup fails after primary commit", () => {
  const storage = fakeStorage();
  const changed = structuredClone(DEFAULT_WORKFLOWS);
  changed[0].name = "Committed with stale recovery journal";
  const removeItem = storage.removeItem;
  let failCleanup = true;
  storage.removeItem = (key) => {
    if (key === RECOVERY_KEY && failCleanup) {
      failCleanup = false;
      throw new Error("simulated journal cleanup failure");
    }
    removeItem(key);
  };

  assert.throws(() => saveWorkflows(changed, storage), /journal cleanup failure/);
  assert.equal(JSON.parse(storage.read()).workflows[0].name, changed[0].name);
  assert.ok(storage.read(RECOVERY_KEY));
  assert.equal(loadWorkflows(storage)[0].name, changed[0].name);
  assert.equal(storage.read(RECOVERY_KEY), null);
});

test("workflow recovery remains readable when promotion repeatedly fails", () => {
  const storage = fakeStorage();
  const changed = structuredClone(DEFAULT_WORKFLOWS);
  changed[0].name = "Pending promotion retry";
  storage.setItem(RECOVERY_KEY, JSON.stringify({ version: 1, workflows: changed }));
  storage.setItem = () => {
    throw new Error("simulated persistent storage quota");
  };

  assert.equal(loadWorkflows(storage)[0].name, changed[0].name);
  assert.ok(storage.read(RECOVERY_KEY));
});
