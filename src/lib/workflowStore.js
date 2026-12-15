const STORAGE_KEY = "nudgexr.workflow-store.v1";
const RECOVERY_KEY = `${STORAGE_KEY}.pending`;
const MAX_WORKFLOW_EXPORT_BYTES = 256 * 1024;
const MAX_STORED_WORKFLOW_BYTES = 256 * 1024;
const MAX_STORED_VERSION_HISTORY_BYTES = 5 * 1024 * 1024;
const NODE_TYPES = new Set(["trigger", "condition", "message", "delay", "action"]);

const DEFAULT_WORKFLOWS = [
  {
    id: "workflow-onboarding",
    name: "High-Value Client Onboarding",
    status: "draft",
    triggers: ["Deal value > $100k", "First VR meeting"],
    nodes: [
      { id: "n1", type: "trigger", x: 40, y: 40, title: "Deal value > $100k", content: "Start when the deal meets the configured threshold." },
      { id: "n2", type: "condition", x: 300, y: 40, title: "Client response time", content: "Evaluate the response-time condition." },
      { id: "n3", type: "message", x: 560, y: 20, title: "Premium offer", content: "Prepare a premium-offer message for review." },
      { id: "n4", type: "action", x: 560, y: 180, title: "Draft contract", content: "Create a contract draft; do not send automatically." }
    ],
    connections: [
      { from: "n1", to: "n2" },
      { from: "n2", to: "n3" },
      { from: "n2", to: "n4" }
    ],
    settings: { autoExecute: false, notifications: false, activityLog: true },
    lastModified: "2026-12-13T00:00:00.000Z"
  },
  {
    id: "workflow-objection",
    name: "Objection Handling Sequence",
    status: "draft",
    triggers: ["Price objection detected", "Competitor mentioned"],
    nodes: [
      { id: "o1", type: "trigger", x: 40, y: 80, title: "Objection received", content: "A sales representative records an objection." },
      { id: "o2", type: "condition", x: 340, y: 80, title: "Classify objection", content: "Select the objection category." },
      { id: "o3", type: "message", x: 640, y: 80, title: "Prepare response", content: "Draft a response for human review." }
    ],
    connections: [{ from: "o1", to: "o2" }, { from: "o2", to: "o3" }],
    settings: { autoExecute: false, notifications: false, activityLog: true },
    lastModified: "2026-12-13T00:00:00.000Z"
  }
];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isValidTimestamp(value) {
  if (typeof value !== "string") return false;
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/
  );
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth &&
    hour <= 23 && minute <= 59 && second <= 59;
}

function validateWorkflow(workflow) {
  const errors = [];
  if (!workflow || typeof workflow !== "object") return ["Workflow must be an object."];
  if (typeof workflow.id !== "string" || !workflow.id.trim() || workflow.id.length > 128) {
    errors.push("Workflow ID must contain 1–128 characters.");
  }
  if (typeof workflow.name !== "string" || !workflow.name.trim() || workflow.name.length > 100) errors.push("Workflow name must contain 1–100 characters.");
  if (!["draft", "active", "paused"].includes(workflow.status)) errors.push("Workflow status is invalid.");
  if (!Array.isArray(workflow.triggers) || workflow.triggers.length > 100 ||
      workflow.triggers.some((trigger) => typeof trigger !== "string" ||
        !trigger.trim() || trigger.length > 500)) {
    errors.push("Workflow triggers must be an array of at most 100 non-empty strings of at most 500 characters.");
  }
  if (!workflow.settings || typeof workflow.settings !== "object" ||
      Array.isArray(workflow.settings) ||
      ["autoExecute", "notifications", "activityLog"].some(
        (key) => typeof workflow.settings[key] !== "boolean"
      )) {
    errors.push("Workflow settings must define boolean autoExecute, notifications and activityLog values.");
  }
  if (!isValidTimestamp(workflow.lastModified)) {
    errors.push("Workflow lastModified must be a valid timestamp.");
  }
  if (!Array.isArray(workflow.nodes) || workflow.nodes.length === 0 || workflow.nodes.length > 100) errors.push("Workflow must contain 1–100 nodes.");
  if (!Array.isArray(workflow.connections) || workflow.connections.length > 300) errors.push("Workflow connections are invalid.");

  const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
  const ids = new Set();
  for (const node of nodes) {
    if (!node || typeof node.id !== "string" || !node.id.trim() || node.id.length > 128) errors.push("Every node requires a unique ID of at most 128 characters.");
    else if (ids.has(node.id)) errors.push(`Duplicate node ID: ${node.id}`);
    else ids.add(node.id);
    if (!NODE_TYPES.has(node?.type)) errors.push(`Unsupported node type: ${node?.type}`);
    if (!Number.isFinite(node?.x) || !Number.isFinite(node?.y) ||
        Math.abs(node.x) > 1000000 || Math.abs(node.y) > 1000000) {
      errors.push("Node coordinates must be finite and within ±1,000,000.");
    }
    if (typeof node?.title !== "string" || !node.title.trim() || node.title.length > 100) {
      errors.push("Every node requires a title of at most 100 characters.");
    }
    if (typeof node?.content !== "string" || node.content.length > 262144) {
      errors.push("Node content must be text of at most 256 KiB.");
    }
  }

  const edges = Array.isArray(workflow.connections) ? workflow.connections : [];
  const edgeKeys = new Set();
  const indegree = new Map([...ids].map((id) => [id, 0]));
  const adjacency = new Map([...ids].map((id) => [id, []]));
  for (const edge of edges) {
    if (!edge || !ids.has(edge.from) || !ids.has(edge.to)) {
      errors.push("Every connection must reference existing nodes.");
      continue;
    }
    if (edge.from === edge.to) errors.push("Self-connections are not allowed.");
    const key = `${edge.from}->${edge.to}`;
    if (edgeKeys.has(key)) errors.push(`Duplicate connection: ${key}`);
    edgeKeys.add(key);
    adjacency.get(edge.from).push(edge.to);
    indegree.set(edge.to, indegree.get(edge.to) + 1);
  }

  if (ids.size && errors.length === 0) {
    const queue = [...indegree.entries()].filter(([, degree]) => degree === 0).map(([id]) => id);
    let visited = 0;
    while (queue.length) {
      const current = queue.shift();
      visited += 1;
      for (const next of adjacency.get(current)) {
        indegree.set(next, indegree.get(next) - 1);
        if (indegree.get(next) === 0) queue.push(next);
      }
    }
    if (visited !== ids.size) errors.push("Workflow graph must be acyclic.");
  }

  return errors;
}

function validateWorkflowCollection(workflows) {
  if (!Array.isArray(workflows) || workflows.length === 0 || workflows.length > 100) {
    return ["A workflow store must contain 1–100 workflows."];
  }
  let serialized;
  try {
    serialized = JSON.stringify(workflows);
  } catch (_) {
    return ["Workflow collection must be JSON-serializable and at most 256 KiB."];
  }
  if (
    typeof serialized !== "string" ||
    new TextEncoder().encode(serialized).byteLength > MAX_STORED_WORKFLOW_BYTES
  ) {
    return ["Workflow collection must be JSON-serializable and at most 256 KiB."];
  }
  const errors = [];
  const ids = new Set();
  workflows.forEach((workflow, index) => {
    if (workflow && typeof workflow.id === 'string') {
      if (ids.has(workflow.id)) errors.push('Duplicate workflow ID: ' + workflow.id);
      ids.add(workflow.id);
    }
    errors.push(...validateWorkflow(workflow).map((error) => 'Workflow ' + (index + 1) + ': ' + error));
  });
  return errors;
}

function parseStoredWorkflows(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    if (new TextEncoder().encode(raw).byteLength > MAX_STORED_WORKFLOW_BYTES) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || !Array.isArray(parsed.workflows) ||
        validateWorkflowCollection(parsed.workflows).length !== 0) {
      return null;
    }
    return clone(parsed.workflows);
  } catch (_) {
    return null;
  }
}

function loadWorkflows(storage = globalThis.localStorage) {
  if (!storage) return clone(DEFAULT_WORKFLOWS);
  try {
    const pending = parseStoredWorkflows(storage.getItem(RECOVERY_KEY));
    if (pending) {
      // The pending snapshot is written before the primary key. If a prior
      // save was interrupted, prefer the last validated intent and promote it.
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, workflows: pending }));
        storage.removeItem(RECOVERY_KEY);
      } catch (_) {
        // Recovery remains available in the journal for the next startup.
      }
      return pending;
    }
    return parseStoredWorkflows(storage.getItem(STORAGE_KEY)) || clone(DEFAULT_WORKFLOWS);
  } catch (_) {
    return clone(DEFAULT_WORKFLOWS);
  }
}

function saveWorkflows(workflows, storage = globalThis.localStorage) {
  if (!storage) throw new Error("Local storage is unavailable.");
  const errors = validateWorkflowCollection(workflows);
  if (errors.length) throw new Error(errors.join(" "));
  const serialized = JSON.stringify({ version: 1, workflows });
  // Write-ahead snapshot: if the primary write fails or the page closes
  // between writes, loadWorkflows can recover this validated snapshot.
  storage.setItem(RECOVERY_KEY, serialized);
  storage.setItem(STORAGE_KEY, serialized);
  storage.removeItem(RECOVERY_KEY);
}

function exportWorkflows(workflows) {
  const errors = validateWorkflowCollection(workflows);
  if (errors.length) throw new Error(errors.join(" "));
  const serialized = JSON.stringify({ version: 1, workflows });
  if (new TextEncoder().encode(serialized).byteLength > MAX_WORKFLOW_EXPORT_BYTES) {
    throw new Error("Workflow export exceeds the 256 KiB size limit.");
  }
  return serialized;
}

function importWorkflows(serialized) {
  if (typeof serialized !== "string") {
    throw new Error("Workflow import must be a non-empty JSON string.");
  }
  if (new TextEncoder().encode(serialized).byteLength > MAX_WORKFLOW_EXPORT_BYTES) {
    throw new Error("Workflow import exceeds the 256 KiB size limit.");
  }
  if (!serialized.trim()) {
    throw new Error("Workflow import must be a non-empty JSON string.");
  }

  let parsed;
  try {
    parsed = JSON.parse(serialized);
  } catch (_) {
    throw new Error("Workflow import is not valid JSON.");
  }
  if (parsed?.version !== 1 || !Array.isArray(parsed.workflows) ||
      parsed.workflows.length === 0 || parsed.workflows.length > 100) {
    throw new Error("Workflow import must use version 1 and contain 1–100 workflows.");
  }
  const errors = validateWorkflowCollection(parsed.workflows);
  if (errors.length) throw new Error(errors.join(" "));
  return clone(parsed.workflows);
}


const VERSION_HISTORY_KEY = `${STORAGE_KEY}.versions`;
const MAX_VERSION_SNAPSHOTS = 20;

function validateVersionSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" ||
      typeof snapshot.id !== "string" || !snapshot.id.trim() || snapshot.id.length > 128 ||
      typeof snapshot.label !== "string" || !snapshot.label.trim() || snapshot.label.length > 120 ||
      !isValidTimestamp(snapshot.createdAt)) {
    return ["Version snapshot metadata is invalid."];
  }
  return validateWorkflowCollection(snapshot.workflows);
}

function validateVersionHistory(history) {
  if (!Array.isArray(history) || history.length === 0 ||
      history.length > MAX_VERSION_SNAPSHOTS) {
    return ["Version history must contain 1–20 snapshots."];
  }
  const ids = new Set();
  for (const snapshot of history) {
    const errors = validateVersionSnapshot(snapshot);
    if (errors.length) return errors;
    if (ids.has(snapshot.id)) return ["Version history contains duplicate snapshot IDs."];
    ids.add(snapshot.id);
  }
  return [];
}

function createVersionSnapshot(workflows, metadata = {}) {
  const errors = validateWorkflowCollection(workflows);
  if (errors.length) throw new Error(errors.join(" "));
  const createdAt = metadata.createdAt || new Date().toISOString();
  const snapshot = {
    id: metadata.id || `version-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    label: typeof metadata.label === "string" ? metadata.label.slice(0, 120) : "Saved version",
    createdAt,
    workflows: clone(workflows),
  };
  const snapshotErrors = validateVersionSnapshot(snapshot);
  if (snapshotErrors.length) throw new Error(snapshotErrors.join(" "));
  return snapshot;
}

function createVersionHistory(workflows) {
  return [createVersionSnapshot(workflows, { label: "Initial version" })];
}

function recordVersion(history, workflows, metadata = {}) {
  if (history.length > MAX_VERSION_SNAPSHOTS ||
      (history.length > 0 && validateVersionHistory(history).length)) {
    throw new Error("Version history is invalid.");
  }
  const latest = history[history.length - 1];
  if (latest && JSON.stringify(latest.workflows) === JSON.stringify(workflows)) return history;
  const next = createVersionSnapshot(workflows, metadata);
  if (history.some((snapshot) => snapshot.id === next.id)) {
    throw new Error("Version snapshot ID already exists.");
  }
  return [...history, next].slice(-MAX_VERSION_SNAPSHOTS);
}

function diffVersions(before, after) {
  const beforeErrors = validateVersionSnapshot(before);
  const afterErrors = validateVersionSnapshot(after);
  if (beforeErrors.length || afterErrors.length) {
    throw new Error("Both version snapshots must be valid.");
  }
  const left = new Map(before.workflows.map((workflow) => [workflow.id, workflow]));
  const right = new Map(after.workflows.map((workflow) => [workflow.id, workflow]));
  const changes = [];
  for (const [id, workflow] of left) {
    if (!right.has(id)) {
      changes.push({ workflowId: id, workflowName: workflow.name, change: "removed" });
    } else if (JSON.stringify(workflow) !== JSON.stringify(right.get(id))) {
      changes.push({
        workflowId: id,
        workflowName: right.get(id).name,
        change: "modified",
        before: clone(workflow),
        after: clone(right.get(id)),
      });
    }
  }
  for (const [id, workflow] of right) {
    if (!left.has(id)) {
      changes.push({ workflowId: id, workflowName: workflow.name, change: "added", after: clone(workflow) });
    }
  }
  return changes;
}

function restoreVersion(history, snapshotId) {
  if (!Array.isArray(history) || history.some((snapshot) => validateVersionSnapshot(snapshot).length)) {
    throw new Error("Version history is invalid.");
  }
  const snapshot = history.find((item) => item.id === snapshotId);
  if (!snapshot) throw new Error("Version snapshot does not exist.");
  const restored = clone(snapshot.workflows);
  const errors = validateWorkflowCollection(restored);
  if (errors.length) throw new Error(errors.join(" "));
  return restored;
}

function loadVersionHistory(storage = globalThis.localStorage, fallback = DEFAULT_WORKFLOWS) {
  if (!storage) return createVersionHistory(fallback);
  try {
    const raw = storage.getItem(VERSION_HISTORY_KEY) || "null";
    if (new TextEncoder().encode(raw).byteLength > MAX_STORED_VERSION_HISTORY_BYTES) {
      return createVersionHistory(fallback);
    }
    const parsed = JSON.parse(raw);
    if (validateVersionHistory(parsed).length) {
      return createVersionHistory(fallback);
    }
    return clone(parsed);
  } catch (_) {
    return createVersionHistory(fallback);
  }
}

function saveVersionHistory(history, storage = globalThis.localStorage) {
  if (!storage) throw new Error("Local storage is unavailable.");
  if (validateVersionHistory(history).length) {
    throw new Error("Version history is invalid.");
  }
  const serialized = JSON.stringify(history);
  if (new TextEncoder().encode(serialized).byteLength > MAX_STORED_VERSION_HISTORY_BYTES) {
    throw new Error("Version history exceeds the 5 MiB storage limit.");
  }
  storage.setItem(VERSION_HISTORY_KEY, serialized);
}

function diffWorkflowDetails(beforeWorkflows, afterWorkflows) {
  const beforeErrors = validateWorkflowCollection(beforeWorkflows);
  const afterErrors = validateWorkflowCollection(afterWorkflows);
  if (beforeErrors.length || afterErrors.length) {
    throw new Error([...beforeErrors, ...afterErrors].join(" "));
  }
  const beforeById = new Map(beforeWorkflows.map((workflow) => [workflow.id, workflow]));
  const afterById = new Map(afterWorkflows.map((workflow) => [workflow.id, workflow]));
  const changes = [];
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const workflowFields = ["name", "status", "triggers", "settings", "lastModified"];

  for (const id of [...new Set([...beforeById.keys(), ...afterById.keys()])].sort()) {
    const before = beforeById.get(id);
    const after = afterById.get(id);
    if (!before) {
      changes.push({ workflowId: id, kind: "workflow-added", after: clone(after) });
      continue;
    }
    if (!after) {
      changes.push({ workflowId: id, kind: "workflow-removed", before: clone(before) });
      continue;
    }
    for (const field of workflowFields) {
      if (!same(before[field], after[field])) {
        changes.push({ workflowId: id, kind: "workflow-field", field,
          before: clone(before[field]), after: clone(after[field]) });
      }
    }

    const beforeNodes = new Map(before.nodes.map((node) => [node.id, node]));
    const afterNodes = new Map(after.nodes.map((node) => [node.id, node]));
    for (const nodeId of [...new Set([...beforeNodes.keys(), ...afterNodes.keys()])].sort()) {
      const oldNode = beforeNodes.get(nodeId);
      const newNode = afterNodes.get(nodeId);
      if (!oldNode) {
        changes.push({ workflowId: id, kind: "node-added", nodeId, after: clone(newNode) });
      } else if (!newNode) {
        changes.push({ workflowId: id, kind: "node-removed", nodeId, before: clone(oldNode) });
      } else {
        for (const field of ["type", "title", "content", "x", "y"]) {
          if (!same(oldNode[field], newNode[field])) {
            changes.push({ workflowId: id, kind: "node-field", nodeId, field,
              before: clone(oldNode[field]), after: clone(newNode[field]) });
          }
        }
      }
    }

    const edgeKey = (edge) => JSON.stringify([edge.from, edge.to]);
    const oldEdges = new Map(before.connections.map((edge) => [edgeKey(edge), edge]));
    const newEdges = new Map(after.connections.map((edge) => [edgeKey(edge), edge]));
    for (const key of [...new Set([...oldEdges.keys(), ...newEdges.keys()])].sort()) {
      if (!oldEdges.has(key)) changes.push({ workflowId: id, kind: "connection-added", after: clone(newEdges.get(key)) });
      else if (!newEdges.has(key)) changes.push({ workflowId: id, kind: "connection-removed", before: clone(oldEdges.get(key)) });
    }
  }
  return changes;
}

const MAX_HISTORY_ENTRIES = 50;

function createHistoryState(workflows) {
  const errors = validateWorkflowCollection(workflows);
  if (errors.length) throw new Error(errors.join(" "));
  return { past: [], present: clone(workflows), future: [] };
}

function validateHistoryState(history) {
  if (!history || typeof history !== "object" || Array.isArray(history) ||
      !Array.isArray(history.past) || !Array.isArray(history.future) ||
      history.past.length > MAX_HISTORY_ENTRIES ||
      history.future.length > MAX_HISTORY_ENTRIES) {
    return ["Workflow history structure or retained snapshot count is invalid."];
  }
  let serializedHistory;
  try {
    serializedHistory = JSON.stringify(history);
  } catch (_) {
    return ["Workflow history must be JSON-serializable."];
  }
  if (typeof serializedHistory !== "string" ||
      new TextEncoder().encode(serializedHistory).byteLength > MAX_STORED_VERSION_HISTORY_BYTES) {
    return ["Workflow history exceeds the 5 MiB retained-state limit."];
  }
  const errors = [];
  const snapshots = history.past.map((value) => ["past", value]);
  snapshots.push(["present", history.present]);
  snapshots.push(...history.future.map((value) => ["future", value]));
  for (const [label, snapshot] of snapshots) {
    const snapshotErrors = validateWorkflowCollection(snapshot);
    if (snapshotErrors.length) {
      errors.push(...snapshotErrors.map((error) => "History " + label + " snapshot: " + error));
    }
  }
  return errors;
}

function recordHistory(history, nextWorkflows) {
  const historyErrors = validateHistoryState(history);
  if (historyErrors.length) throw new Error(historyErrors.join(" "));
  const errors = validateWorkflowCollection(nextWorkflows);
  if (errors.length) throw new Error(errors.join(" "));
  if (JSON.stringify(history.present) === JSON.stringify(nextWorkflows)) return history;
  return {
    past: [...history.past, clone(history.present)].slice(-MAX_HISTORY_ENTRIES),
    present: clone(nextWorkflows),
    future: [],
  };
}

function undoHistory(history) {
  const errors = validateHistoryState(history);
  if (errors.length) throw new Error(errors.join(" "));
  if (!history.past.length) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: clone(previous),
    future: [clone(history.present), ...history.future].slice(0, MAX_HISTORY_ENTRIES),
  };
}

function redoHistory(history) {
  const errors = validateHistoryState(history);
  if (errors.length) throw new Error(errors.join(" "));
  if (!history.future.length) return history;
  const next = history.future[0];
  return {
    past: [...history.past, clone(history.present)].slice(-MAX_HISTORY_ENTRIES),
    present: clone(next),
    future: history.future.slice(1),
  };
}

function createWorkflow() {
  const id = globalThis.crypto?.randomUUID?.() || `workflow-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return {
    id,
    name: "Untitled workflow",
    status: "draft",
    triggers: [],
    nodes: [{ id: `${id}-trigger`, type: "trigger", x: 40, y: 40, title: "New trigger", content: "Configure this trigger before activation." }],
    connections: [],
    settings: { autoExecute: false, notifications: false, activityLog: true },
    lastModified: new Date().toISOString()
  };
}

function connectNodes(workflow, from, to) {
  if (!workflow || !Array.isArray(workflow.connections)) {
    throw new Error("A valid workflow with a connections array is required.");
  }
  const next = {
    ...workflow,
    connections: [...workflow.connections, { from, to }]
  };
  const errors = validateWorkflow(next);
  if (errors.length) throw new Error(errors.join(" "));
  return next;
}

function removeNode(workflow, nodeId) {
  if (!workflow || !Array.isArray(workflow.nodes) || !Array.isArray(workflow.connections)) {
    throw new Error("A valid workflow is required.");
  }
  if (!workflow.nodes.some((node) => node.id === nodeId)) {
    throw new Error("Node does not exist.");
  }
  const next = {
    ...workflow,
    nodes: workflow.nodes.filter((node) => node.id !== nodeId),
    connections: workflow.connections.filter((edge) => edge.from !== nodeId && edge.to !== nodeId)
  };
  const errors = validateWorkflow(next);
  if (errors.length) throw new Error(errors.join(" "));
  return next;
}

function moveNode(workflow, nodeId, deltaX, deltaY) {
  if (!workflow || !Array.isArray(workflow.nodes)) {
    throw new Error("A valid workflow is required.");
  }
  if (!Number.isInteger(deltaX) || !Number.isInteger(deltaY) ||
      Math.abs(deltaX) > 1000 || Math.abs(deltaY) > 1000 ||
      (deltaX === 0 && deltaY === 0)) {
    throw new Error("Node movement must use non-zero integer offsets within ±1,000.");
  }
  if (!workflow.nodes.some((node) => node.id === nodeId)) {
    throw new Error("Node does not exist.");
  }
  const next = {
    ...workflow,
    nodes: workflow.nodes.map((node) => node.id !== nodeId ? node : {
      ...node,
      x: Math.max(0, Math.min(640, node.x + deltaX)),
      y: Math.max(0, Math.min(330, node.y + deltaY))
    })
  };
  const errors = validateWorkflow(next);
  if (errors.length) throw new Error(errors.join(" "));
  return next;
}

export { STORAGE_KEY, RECOVERY_KEY, DEFAULT_WORKFLOWS, MAX_WORKFLOW_EXPORT_BYTES, MAX_HISTORY_ENTRIES, VERSION_HISTORY_KEY, MAX_VERSION_SNAPSHOTS, validateWorkflow, validateWorkflowCollection, loadWorkflows, saveWorkflows, exportWorkflows, importWorkflows, createWorkflow, connectNodes, removeNode, moveNode, createHistoryState, validateHistoryState, recordHistory, undoHistory, redoHistory, createVersionSnapshot, createVersionHistory, recordVersion, diffVersions, diffWorkflowDetails, restoreVersion, loadVersionHistory, saveVersionHistory };
