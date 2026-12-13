import test from "node:test";
import assert from "node:assert/strict";
import { toStepFunctionsDraft } from "../src/lib/stepFunctionsDraft.js";

test("exports a linear workflow as non-executable Pass states", () => {
  const result = toStepFunctionsDraft({
    nodes: [
      { id: "start", type: "trigger", title: "Start" },
      { id: "draft", type: "action", title: "Prepare draft", content: "Review only" }
    ],
    connections: [{ from: "start", to: "draft" }]
  });
  assert.equal(result.definition.StartAt, "Step1");
  assert.equal(result.definition.States.Step1.Next, "Step2");
  assert.equal(result.definition.States.Step2.End, true);
  assert.equal(result.definition.States.Step2.Type, "Pass");
  assert.equal(result.warnings.length, 2);
});

test("refuses branching, condition and disconnected workflows", () => {
  const base = {
    nodes: [
      { id: "start", type: "trigger" },
      { id: "left", type: "action" },
      { id: "right", type: "message" }
    ],
    connections: [{ from: "start", to: "left" }, { from: "start", to: "right" }]
  };
  assert.throws(() => toStepFunctionsDraft(base), /Branching/);
  assert.throws(() => toStepFunctionsDraft({
    nodes: [{ id: "condition", type: "condition" }], connections: []
  }), /Choice\/Task semantics/);
  assert.throws(() => toStepFunctionsDraft({
    nodes: [{ id: "a", type: "trigger" }, { id: "b", type: "action" }],
    connections: []
  }), /exactly one start node/);
});
