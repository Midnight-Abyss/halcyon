export type WorkflowNodeType = "trigger" | "condition" | "message" | "delay" | "action";
export interface WorkflowNode {
  id: string;
  type: WorkflowNodeType;
  x: number;
  y: number;
  title: string;
  content: string;
}
export interface WorkflowConnection { from: string; to: string; }
export interface Workflow {
  id: string;
  name: string;
  status: "draft" | "active" | "paused";
  triggers: string[];
  nodes: WorkflowNode[];
  connections: WorkflowConnection[];
  settings: { autoExecute: boolean; notifications: boolean; activityLog: boolean };
  lastModified: string;
}
export const STORAGE_KEY: string;
export const DEFAULT_WORKFLOWS: Workflow[];
export function validateWorkflow(workflow: Workflow): string[];
export function loadWorkflows(storage?: Storage): Workflow[];
export function saveWorkflows(workflows: Workflow[], storage?: Storage): void;
export function createWorkflow(): Workflow;

export declare function removeNode(workflow: Workflow, nodeId: string): Workflow;
