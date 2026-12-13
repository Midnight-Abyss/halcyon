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

export const VERSION_HISTORY_KEY: string;
export const MAX_VERSION_SNAPSHOTS: number;
export interface WorkflowVersionSnapshot {
  id: string;
  label: string;
  createdAt: string;
  workflows: Workflow[];
}
export interface WorkflowVersionChange {
  workflowId: string;
  workflowName: string;
  change: "added" | "removed" | "modified";
  before?: Workflow;
  after?: Workflow;
}
export function createVersionSnapshot(workflows: Workflow[], metadata?: { id?: string; label?: string; createdAt?: string }): WorkflowVersionSnapshot;
export function createVersionHistory(workflows: Workflow[]): WorkflowVersionSnapshot[];
export function recordVersion(history: WorkflowVersionSnapshot[], workflows: Workflow[], metadata?: { id?: string; label?: string; createdAt?: string }): WorkflowVersionSnapshot[];
export function diffVersions(before: WorkflowVersionSnapshot, after: WorkflowVersionSnapshot): WorkflowVersionChange[];
export function restoreVersion(history: WorkflowVersionSnapshot[], snapshotId: string): Workflow[];
export function loadVersionHistory(storage?: Storage, fallback?: Workflow[]): WorkflowVersionSnapshot[];
export function saveVersionHistory(history: WorkflowVersionSnapshot[], storage?: Storage): void;

export type WorkflowDetailChange =
  | { workflowId: string; kind: "workflow-added"; after: Workflow }
  | { workflowId: string; kind: "workflow-removed"; before: Workflow }
  | { workflowId: string; kind: "workflow-field"; field: string; before: unknown; after: unknown }
  | { workflowId: string; kind: "node-added"; nodeId: string; after: Workflow["nodes"][number] }
  | { workflowId: string; kind: "node-removed"; nodeId: string; before: Workflow["nodes"][number] }
  | { workflowId: string; kind: "node-field"; nodeId: string; field: string; before: unknown; after: unknown }
  | { workflowId: string; kind: "connection-added"; after: Workflow["connections"][number] }
  | { workflowId: string; kind: "connection-removed"; before: Workflow["connections"][number] };
export function diffWorkflowDetails(before: Workflow[], after: Workflow[]): WorkflowDetailChange[];
