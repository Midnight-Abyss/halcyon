/**
 * Export a linear workflow as a non-executable Step Functions ASL draft.
 *
 * Every node becomes a Pass state. No external resource ARN or side effect is
 * inferred; operators must replace Pass states with reviewed Task/Choice states.
 */
const SUPPORTED_NODE_TYPES = new Set(["trigger", "message", "delay", "action"]);

export function toStepFunctionsDraft(workflow) {
  if (!workflow || typeof workflow !== "object" || !Array.isArray(workflow.nodes) ||
      !Array.isArray(workflow.connections) || workflow.nodes.length === 0) {
    throw new TypeError("A workflow with nodes and connections is required");
  }
  const ids = new Set();
  for (const node of workflow.nodes) {
    if (!node || typeof node.id !== "string" || !node.id.trim() || ids.has(node.id)) {
      throw new TypeError("Workflow node IDs must be unique non-empty strings");
    }
    if (!SUPPORTED_NODE_TYPES.has(node.type)) {
      throw new Error(`Node type '${node.type}' requires explicit Choice/Task semantics and cannot be exported automatically`);
    }
    ids.add(node.id);
  }

  const outgoing = new Map([...ids].map(id => [id, []]));
  const incoming = new Map([...ids].map(id => [id, 0]));
  for (const edge of workflow.connections) {
    if (!ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to) {
      throw new TypeError("Workflow contains an invalid connection");
    }
    outgoing.get(edge.from).push(edge.to);
    incoming.set(edge.to, incoming.get(edge.to) + 1);
  }
  if ([...outgoing.values()].some(targets => targets.length > 1)) {
    throw new Error("Branching workflows require explicit Choice-state semantics");
  }
  if ([...incoming.values()].some(count => count > 1)) {
    throw new Error("Workflow joins require explicit synchronization semantics");
  }

  const starts = [...incoming].filter(([, count]) => count === 0).map(([id]) => id);
  if (starts.length !== 1) throw new Error("Workflow must have exactly one start node");

  const byId = new Map(workflow.nodes.map(node => [node.id, node]));
  const ordered = [];
  const visited = new Set();
  let current = starts[0];
  while (current) {
    if (visited.has(current)) throw new Error("Workflow contains a cycle");
    visited.add(current);
    ordered.push(byId.get(current));
    current = outgoing.get(current)[0];
  }
  if (visited.size !== workflow.nodes.length) {
    throw new Error("Workflow contains disconnected or unreachable nodes");
  }

  const states = {};
  ordered.forEach((node, index) => {
    const name = `Step${index + 1}`;
    const next = index + 1 < ordered.length ? `Step${index + 2}` : null;
    states[name] = {
      Type: "Pass",
      Result: {
        nodeId: node.id,
        nodeType: node.type,
        title: String(node.title || ""),
        content: String(node.content || "")
      },
      ...(next ? { Next: next } : { End: true })
    };
  });

  return {
    definition: {
      Comment: "Non-executable draft: all workflow nodes are Pass states pending operator review.",
      StartAt: "Step1",
      States: states
    },
    warnings: [
      "No workflow action was executed or assigned an AWS resource ARN.",
      "Replace Pass states with reviewed Task/Choice states and configure IAM before deployment."
    ]
  };
}
