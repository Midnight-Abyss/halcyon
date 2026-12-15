import React, { useMemo, useState } from 'react';
import { Play, Plus, Settings, Trash2, Zap, MessageSquare, Clock, CheckCircle, GitBranch } from 'lucide-react';
import {
  connectNodes,
  removeNode,
  moveNode,
  createWorkflow,
  createHistoryState,
  recordHistory,
  undoHistory,
  redoHistory,
  exportWorkflows,
  importWorkflows,
  loadWorkflows,
  MAX_WORKFLOW_EXPORT_BYTES,
  saveWorkflows,
  validateWorkflow,
  loadVersionHistory,
  diffVersions,
  diffWorkflowDetails,
  recordVersion,
  restoreVersion,
  saveVersionHistory,
} from '../lib/workflowStore';
import type { Workflow, WorkflowNode, WorkflowNodeType } from '../lib/workflowStore';

const NODE_TYPES = [
  { type: 'trigger', icon: Zap, label: 'Trigger', color: 'green' },
  { type: 'message', icon: MessageSquare, label: 'Prepare Message', color: 'blue' },
  { type: 'delay', icon: Clock, label: 'Wait / Delay', color: 'yellow' },
  { type: 'condition', icon: Settings, label: 'Condition', color: 'purple' },
  { type: 'action', icon: CheckCircle, label: 'Draft Action', color: 'red' },
] as const;

const NODE_COLORS: Record<WorkflowNodeType, string> = {
  trigger: 'from-green-500 to-green-600',
  condition: 'from-purple-500 to-purple-600',
  message: 'from-blue-500 to-blue-600',
  action: 'from-red-500 to-red-600',
  delay: 'from-yellow-500 to-yellow-600',
};

const NODE_ICONS: Record<WorkflowNodeType, React.ComponentType<{ className?: string }>> = {
  trigger: Zap,
  condition: Settings,
  message: MessageSquare,
  action: CheckCircle,
  delay: Clock,
};

const WorkflowEditor: React.FC = () => {
  const [workflows, setWorkflows] = useState<Workflow[]>(() => loadWorkflows());
  const [history, setHistory] = useState(() => createHistoryState(loadWorkflows()));
  const [versionHistory, setVersionHistory] = useState(() => loadVersionHistory(globalThis.localStorage, loadWorkflows()));
  const [compareVersionId, setCompareVersionId] = useState('');
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(() => loadWorkflows()[0]?.id ?? '');
  const [notice, setNotice] = useState('Workflow definitions are stored locally on this device.');
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [connectionFrom, setConnectionFrom] = useState('');
  const [connectionTo, setConnectionTo] = useState('');

  const selectedWorkflow = useMemo(
    () => workflows.find((workflow) => workflow.id === selectedWorkflowId) ?? workflows[0],
    [workflows, selectedWorkflowId]
  );

  const latestVersion = versionHistory[versionHistory.length - 1];
  const comparisonVersion = versionHistory.find((snapshot) => snapshot.id === compareVersionId);
  const versionChanges = comparisonVersion && latestVersion
    ? diffVersions(comparisonVersion, latestVersion)
    : [];
  const detailedVersionChanges = comparisonVersion && latestVersion
    ? diffWorkflowDetails(comparisonVersion.workflows, latestVersion.workflows)
        .filter((change) => change.workflowId === selectedWorkflowId)
    : [];

  const commit = (next: Workflow[], previous: Workflow[] = workflows) => {
    try {
      const nextVersions = recordVersion(versionHistory, next, { label: 'Editor change' });
      saveWorkflows(next);
      saveVersionHistory(nextVersions);
      setVersionHistory(nextVersions);
      setHistory((current) => recordHistory({ ...current, present: previous }, next));
      setWorkflows(next);
      setNotice('Saved locally.');
      setNoticeIsError(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to save workflow.');
      setNoticeIsError(true);
    }
  };

  const applyHistory = (direction: 'undo' | 'redo') => {
    try {
      const current = { ...history, present: workflows };
      const next = direction === 'undo' ? undoHistory(current) : redoHistory(current);
      if (next === current) return;
      const nextVersions = recordVersion(versionHistory, next.present, { label: direction === 'undo' ? 'Undo' : 'Redo' });
      saveWorkflows(next.present);
      saveVersionHistory(nextVersions);
      setVersionHistory(nextVersions);
      setHistory(next);
      setWorkflows(next.present);
      setNotice(direction === 'undo' ? 'Last workflow change undone.' : 'Workflow change restored.');
      setNoticeIsError(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to change workflow history.');
      setNoticeIsError(true);
    }
  };

  const handleRestoreVersion = (snapshotId: string) => {
    try {
      const restored = restoreVersion(versionHistory, snapshotId);
      commit(restored);
      setSelectedWorkflowId(restored[0]?.id ?? '');
      setNotice('Version restored as a new local revision.');
      setNoticeIsError(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to restore version.');
      setNoticeIsError(true);
    }
  };

  const updateSelected = (patch: Partial<Workflow>) => {
    if (!selectedWorkflow) return;
    const updated = {
      ...selectedWorkflow,
      ...patch,
      lastModified: new Date().toISOString(),
    };
    commit(workflows.map((workflow) => workflow.id === selectedWorkflow.id ? updated : workflow));
  };

  const handleCreateWorkflow = () => {
    const workflow = createWorkflow();
    const next = [...workflows, workflow];
    commit(next);
    setSelectedWorkflowId(workflow.id);
  };

  const handleDeleteWorkflow = () => {
    if (!selectedWorkflow) return;
    if (workflows.length <= 1) {
      setNotice('Keep at least one workflow in the local workspace.');
      setNoticeIsError(true);
      return;
    }
    const next = workflows.filter((workflow) => workflow.id !== selectedWorkflow.id);
    commit(next);
    setSelectedWorkflowId(next[0].id);
  };

  const handleExport = () => {
    try {
      const serialized = exportWorkflows(workflows);
      const blob = new Blob([serialized], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'nudgexr-workflows-v1.json';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Workflow definitions exported. Imported files are validated and never executed.');
      setNoticeIsError(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to export workflows.');
      setNoticeIsError(true);
    }
  };

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_WORKFLOW_EXPORT_BYTES) {
      setNotice('Workflow import exceeds the 256 KiB size limit.');
      setNoticeIsError(true);
      event.target.value = '';
      return;
    }
    try {
      const imported = importWorkflows(await file.text());
      commit(imported);
      setSelectedWorkflowId(imported[0].id);
      setNotice('Imported ' + imported.length + ' validated workflow(s). No workflow was executed.');
      setNoticeIsError(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to import workflows.');
      setNoticeIsError(true);
    } finally {
      event.target.value = '';
    }
  };
  const handleValidate = () => {
    if (!selectedWorkflow) return;
    const errors = validateWorkflow(selectedWorkflow);
    setNotice(errors.length ? errors.join(' ') : 'Workflow structure is valid. Dry-run only; no external actions are executed.');
    setNoticeIsError(errors.length > 0);
  };

  const handleConnect = () => {
    if (!selectedWorkflow || !connectionFrom || !connectionTo) return;
    try {
      const next = connectNodes(selectedWorkflow, connectionFrom, connectionTo);
      updateSelected({ connections: next.connections });
      setNotice('Connection added and validated. No workflow was executed.');
      setNoticeIsError(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to connect nodes.');
      setNoticeIsError(true);
    }
  };

  const addNodeAt = (type: WorkflowNodeType, x: number, y: number) => {
    if (!selectedWorkflow) return;
    const node: WorkflowNode = {
      id: globalThis.crypto?.randomUUID?.() ?? `node-${Date.now()}-${selectedWorkflow.nodes.length}`,
      type,
      x,
      y,
      title: `New ${type}`,
      content: 'Configure this node before activating the workflow.',
    };
    updateSelected({ nodes: [...selectedWorkflow.nodes, node] });
  };

  const handleAddNode = (type: WorkflowNodeType) => {
    if (!selectedWorkflow) return;
    const slots = Array.from({ length: 9 }, (_, index) => ({
      x: 40 + (index % 3) * 280,
      y: 30 + Math.floor(index / 3) * 135,
    }));
    const position = slots.find(({ x, y }) =>
      selectedWorkflow.nodes.every((node) =>
        Math.abs(node.x - x) >= 240 || Math.abs(node.y - y) >= 105
      )
    );
    if (!position) {
      setNotice('The canvas has no free keyboard-add position. Move or delete a node first.');
      setNoticeIsError(true);
      return;
    }
    addNodeAt(type, position.x, position.y);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!selectedWorkflow) return;
    const type = event.dataTransfer.getData('application/x-nudgexr-node') as WorkflowNodeType;
    if (!NODE_TYPES.some((node) => node.type === type)) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    addNodeAt(
      type,
      Math.max(20, Math.min(640, event.clientX - bounds.left - 80)),
      Math.max(20, Math.min(330, event.clientY - bounds.top - 50))
    );
  };

  const updateNode = (nodeId: string, patch: Partial<WorkflowNode>) => {
    if (!selectedWorkflow) return;
    updateSelected({
      nodes: selectedWorkflow.nodes.map((node) => node.id === nodeId ? { ...node, ...patch } : node),
    });
  };

  const deleteNode = (nodeId: string) => {
    if (!selectedWorkflow) return;
    try {
      const next = removeNode(selectedWorkflow, nodeId);
      updateSelected({ nodes: next.nodes, connections: next.connections });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to remove node.');
      setNoticeIsError(true);
    }
  };

  const moveSelectedNode = (nodeId: string, deltaX: number, deltaY: number) => {
    if (!selectedWorkflow) return;
    try {
      const next = moveNode(selectedWorkflow, nodeId, deltaX, deltaY);
      updateSelected({ nodes: next.nodes });
      setNotice('Node position updated and saved locally.');
      setNoticeIsError(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to move node.');
      setNoticeIsError(true);
    }
  };

  if (!selectedWorkflow) return <div className="p-8 text-white">No workflow is available.</div>;

  const validationErrors = validateWorkflow(selectedWorkflow);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 p-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-white mb-2">Workflow Editor</h1>
            <p className="text-gray-300">Design and validate local workflow definitions</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => applyHistory('undo')} disabled={!history.past.length} className="px-4 py-3 bg-slate-600 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg" aria-label="Undo last workflow change">Undo</button>
            <button type="button" onClick={() => applyHistory('redo')} disabled={!history.future.length} className="px-4 py-3 bg-slate-600 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg" aria-label="Redo workflow change">Redo</button>
            <button onClick={handleExport} className="px-5 py-3 bg-slate-600 hover:bg-slate-700 text-white rounded-lg">Export JSON</button>
            <label className="px-5 py-3 bg-slate-600 hover:bg-slate-700 text-white rounded-lg cursor-pointer">
              Import JSON
              <input type="file" accept="application/json,.json" onChange={handleImport} className="sr-only" aria-label="Import workflow JSON" />
            </label>
            <button onClick={handleValidate} className="px-5 py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg flex items-center gap-2">
              <Play className="w-4 h-4" /> Validate workflow
            </button>
            <button onClick={handleCreateWorkflow} className="px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-2">
              <Plus className="w-4 h-4" /> New workflow
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <aside className="lg:col-span-1 bg-white/10 border border-white/20 rounded-xl p-5">
            <h2 className="text-lg font-bold text-white mb-4">Workflows</h2>
            <div className="space-y-3">
              {workflows.map((workflow) => (
                <button
                  key={workflow.id}
                  type="button"
                  onClick={() => setSelectedWorkflowId(workflow.id)}
                  className={`w-full text-left p-4 rounded-lg border transition-all ${selectedWorkflow.id === workflow.id ? 'bg-blue-600/30 border-blue-500' : 'bg-white/5 border-white/10 hover:bg-white/10'}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <strong className="text-white text-sm">{workflow.name}</strong>
                    <span className="text-xs text-gray-300">{workflow.status}</span>
                  </span>
                  <span className="block mt-2 text-xs text-gray-400">{workflow.nodes.length} nodes · {workflow.connections.length} connections</span>
                  <span className="block mt-1 text-xs text-gray-500">Saved: {new Date(workflow.lastModified).toLocaleDateString()}</span>
                </button>
              ))}
            </div>

            <div className="mt-8">
              <h3 className="text-white font-semibold mb-3">Add nodes</h3>
              <div className="space-y-2">
                {NODE_TYPES.map((nodeType) => {
                  const Icon = nodeType.icon;
                  return (
                    <div
                      key={nodeType.type}
                      draggable
                      onDragStart={(event) => event.dataTransfer.setData('application/x-nudgexr-node', nodeType.type)}
                      className="p-3 bg-white/5 hover:bg-white/10 rounded-lg cursor-grab flex items-center gap-3"
                    >
                      <span className={`w-8 h-8 bg-gradient-to-br from-${nodeType.color}-500 to-${nodeType.color}-600 rounded-lg flex items-center justify-center`}>
                        <Icon className="w-4 h-4 text-white" />
                      </span>
                      <span className="text-white text-sm">{nodeType.label}</span>
                      <button
                        type="button"
                        onClick={() => handleAddNode(nodeType.type)}
                        className="ml-auto rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-300"
                        aria-label={`Add ${nodeType.label} node`}
                      >
                        Add
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-gray-400">Drag a node onto the canvas. Definitions are saved in local browser storage.</p>
            </div>

            <section className="mt-8 border-t border-white/10 pt-5" aria-label="Workflow version history">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-white font-semibold">Version history</h3>
                <span className="text-xs text-gray-400">{versionHistory.length}/20</span>
              </div>
              <p className="text-xs text-gray-400 mb-3">Local snapshots only. Restoring creates a new revision; it does not execute workflows.</p>
              <label className="block text-xs text-gray-300 mb-2" htmlFor="version-compare">Compare an earlier snapshot with the latest</label>
              <select
                id="version-compare"
                value={compareVersionId}
                onChange={(event) => setCompareVersionId(event.target.value)}
                className="w-full rounded-lg border border-white/10 bg-slate-800 p-2 text-xs text-white"
                disabled={versionHistory.length < 2}
              >
                <option value="">Choose an earlier version</option>
                {versionHistory.slice(0, -1).map((snapshot) => (
                  <option key={snapshot.id} value={snapshot.id}>
                    {snapshot.label} · {new Date(snapshot.createdAt).toLocaleString()}
                  </option>
                ))}
              </select>
              {compareVersionId && (
                <div className="mt-3 rounded-lg border border-white/10 bg-slate-950/40 p-3" aria-live="polite">
                  <div className="text-xs font-semibold text-white mb-2">
                    {versionChanges.length} workflow-level change{versionChanges.length === 1 ? '' : 's'}
                  </div>
                  <div className="mt-3 border-t border-white/10 pt-3">
                    <div className="text-xs font-semibold text-white mb-2">
                      Selected workflow details · {detailedVersionChanges.length} change{detailedVersionChanges.length === 1 ? '' : 's'}
                    </div>
                    {detailedVersionChanges.length === 0 ? (
                      <p className="text-xs text-gray-400">No node, field, or connection differences in the selected workflow.</p>
                    ) : (
                      <ul className="space-y-2">
                        {detailedVersionChanges.map((change, index) => (
                          <li key={`${change.workflowId}:${change.kind}:${'nodeId' in change ? change.nodeId : ''}:${'field' in change ? change.field : ''}:${index}`} className="rounded bg-black/20 p-2 text-xs text-gray-300">
                            <span className="font-semibold text-white">{change.kind}</span>
                            {'nodeId' in change ? ` · node ${change.nodeId}` : ''}
                            {'field' in change ? ` · ${change.field}` : ''}
                            {'before' in change ? <span className="block mt-1 break-words text-gray-400">Before: {JSON.stringify(change.before)}</span> : null}
                            {'after' in change ? <span className="block break-words text-gray-400">After: {JSON.stringify(change.after)}</span> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {versionChanges.length === 0 ? (
                    <p className="text-xs text-gray-400">No workflow-level differences.</p>
                  ) : (
                    <ul className="space-y-2">
                      {versionChanges.map((change) => (
                        <li key={change.workflowId} className="text-xs text-gray-300">
                          <span className="font-semibold text-white">{change.change}</span>
                          {' · '}{change.workflowName}
                          {change.change === 'modified' && (
                            <span className="block mt-1 text-gray-500">See the selected workflow details below for node fields and connection changes.</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <ol className="space-y-2">
                {[...versionHistory].reverse().map((snapshot) => (
                  <li key={snapshot.id} className="rounded-lg bg-white/5 p-3">
                    <div className="text-xs text-white font-medium">{snapshot.label}</div>
                    <time className="block mt-1 text-xs text-gray-400" dateTime={snapshot.createdAt}>{new Date(snapshot.createdAt).toLocaleString()}</time>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-xs text-gray-500">{snapshot.workflows.length} workflows</span>
                      <button type="button" onClick={() => handleRestoreVersion(snapshot.id)} disabled={JSON.stringify(snapshot.workflows) === JSON.stringify(workflows)} className="rounded bg-slate-700 px-2 py-1 text-xs text-white hover:bg-slate-600 disabled:opacity-40 disabled:cursor-not-allowed" aria-label={`Restore version ${snapshot.label}`}>Restore</button>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </aside>

          <section className="lg:col-span-3 bg-white/5 border border-white/20 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <input
                  aria-label="Workflow name"
                  value={selectedWorkflow.name}
                  maxLength={100}
                  onChange={(event) => setWorkflows((current) => current.map((workflow) =>
                    workflow.id === selectedWorkflow.id
                      ? { ...workflow, name: event.target.value, lastModified: new Date().toISOString() }
                      : workflow
                  ))}
                  onBlur={() => {
                    try {
                      commit(workflows, history.present);
                      setNotice('Saved locally.');
                      setNoticeIsError(false);
                    } catch (error) {
                      setNotice(error instanceof Error ? error.message : 'Unable to save workflow.');
                      setNoticeIsError(true);
                    }
                  }}
                  className="w-full max-w-lg bg-transparent text-xl font-bold text-white border-b border-white/20 focus:border-blue-400 outline-none pb-1"
                />
                <p className="text-xs text-gray-400 mt-2">Draft · local definition · execution engine not connected</p>
              </div>
              <button onClick={handleDeleteWorkflow} className="p-2 bg-red-600/80 hover:bg-red-700 rounded-lg" aria-label="Delete workflow">
                <Trash2 className="w-4 h-4 text-white" />
              </button>
            </div>

            <div
              className="overflow-auto rounded-lg border border-white/10 bg-slate-950/30"
              onDragOver={(event) => event.preventDefault()}
              onDrop={handleDrop}
            >
              <div className="relative min-w-[900px] h-[460px] bg-[linear-gradient(90deg,rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)] bg-[size:24px_24px]">
                <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 900 460" preserveAspectRatio="none">
                  {selectedWorkflow.connections.map((connection, index) => {
                    const fromNode = selectedWorkflow.nodes.find((node) => node.id === connection.from);
                    const toNode = selectedWorkflow.nodes.find((node) => node.id === connection.to);
                    if (!fromNode || !toNode) return null;
                    return <line key={`${connection.from}-${connection.to}-${index}`} x1={fromNode.x + 230} y1={fromNode.y + 50} x2={toNode.x} y2={toNode.y + 50} stroke="rgba(96,165,250,.65)" strokeWidth="2" />;
                  })}
                </svg>

                {selectedWorkflow.nodes.map((node) => {
                  const Icon = NODE_ICONS[node.type];
                  return (
                    <article key={node.id} className={`absolute w-60 bg-gradient-to-br ${NODE_COLORS[node.type]} rounded-lg p-3 shadow-lg border border-white/20`} style={{ left: node.x, top: node.y }}>
                      <div className="flex items-center gap-2 mb-2">
                        <Icon className="w-4 h-4 text-white" />
                        <span className="text-white text-xs uppercase tracking-wide">{node.type}</span>
                        <div className="ml-auto flex items-center gap-1">
                          <button type="button" onClick={() => moveSelectedNode(node.id, -20, 0)} className="rounded bg-black/20 px-1.5 py-1 text-xs text-white hover:bg-black/40 focus:outline-none focus:ring-2 focus:ring-white" aria-label={`Move ${node.title} left`} title="Move left">←</button>
                          <button type="button" onClick={() => moveSelectedNode(node.id, 20, 0)} className="rounded bg-black/20 px-1.5 py-1 text-xs text-white hover:bg-black/40 focus:outline-none focus:ring-2 focus:ring-white" aria-label={`Move ${node.title} right`} title="Move right">→</button>
                          <button type="button" onClick={() => moveSelectedNode(node.id, 0, -20)} className="rounded bg-black/20 px-1.5 py-1 text-xs text-white hover:bg-black/40 focus:outline-none focus:ring-2 focus:ring-white" aria-label={`Move ${node.title} up`} title="Move up">↑</button>
                          <button type="button" onClick={() => moveSelectedNode(node.id, 0, 20)} className="rounded bg-black/20 px-1.5 py-1 text-xs text-white hover:bg-black/40 focus:outline-none focus:ring-2 focus:ring-white" aria-label={`Move ${node.title} down`} title="Move down">↓</button>
                          <button type="button" onClick={() => deleteNode(node.id)} className="rounded bg-black/20 p-1 hover:bg-black/40 focus:outline-none focus:ring-2 focus:ring-white" aria-label={`Delete ${node.title}`}>
                            <Trash2 className="w-3 h-3 text-white" />
                          </button>
                        </div>
                      </div>
                      <input
                        aria-label={`Node title ${node.id}`}
                        defaultValue={node.title}
                        onBlur={(event) => updateNode(node.id, { title: event.target.value.trim() || 'Untitled node' })}
                        className="w-full bg-black/15 text-white text-sm font-semibold rounded px-2 py-1 outline-none"
                      />
                      <textarea
                        aria-label={`Node description ${node.id}`}
                        defaultValue={node.content}
                        rows={2}
                        onBlur={(event) => updateNode(node.id, { content: event.target.value })}
                        className="w-full mt-2 bg-black/10 text-white/80 text-xs rounded px-2 py-1 outline-none resize-y"
                      />
                    </article>
                  );
                })}
              </div>
            </div>

            <section className="mt-6 rounded-lg border border-white/10 bg-white/5 p-4" aria-label="Workflow connections">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-xs text-gray-300">
                  From node
                  <select value={connectionFrom} onChange={(event) => setConnectionFrom(event.target.value)} className="rounded bg-slate-800 px-3 py-2 text-sm text-white">
                    <option value="">Select source</option>
                    {selectedWorkflow.nodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}
                  </select>
                </label>
                <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-xs text-gray-300">
                  To node
                  <select value={connectionTo} onChange={(event) => setConnectionTo(event.target.value)} className="rounded bg-slate-800 px-3 py-2 text-sm text-white">
                    <option value="">Select destination</option>
                    {selectedWorkflow.nodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}
                  </select>
                </label>
                <button type="button" onClick={handleConnect} disabled={!connectionFrom || !connectionTo} className="rounded bg-blue-600 px-4 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-50">
                  Connect nodes
                </button>
              </div>
              <ul className="mt-3 space-y-2">
                {selectedWorkflow.connections.map((connection) => {
                  const from = selectedWorkflow.nodes.find((node) => node.id === connection.from);
                  const to = selectedWorkflow.nodes.find((node) => node.id === connection.to);
                  return (
                    <li key={`${connection.from}->${connection.to}`} className="flex items-center justify-between gap-3 text-xs text-gray-300">
                      <span>{from?.title ?? connection.from} → {to?.title ?? connection.to}</span>
                      <button
                        type="button"
                        onClick={() => updateSelected({ connections: selectedWorkflow.connections.filter((edge) => edge.from !== connection.from || edge.to !== connection.to) })}
                        className="rounded bg-red-600/70 px-2 py-1 text-white hover:bg-red-600"
                        aria-label={`Remove connection from ${from?.title ?? connection.from} to ${to?.title ?? connection.to}`}
                      >
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-gray-400">Connections are validated for missing nodes, duplicates, self-links and cycles before saving.</p>
            </section>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
              <div className="bg-white/10 rounded-lg p-4">
                <h4 className="text-white font-semibold mb-2">Validation</h4>
                <p className={`text-sm ${validationErrors.length ? 'text-red-300' : 'text-green-300'}`}>
                  {validationErrors.length ? `${validationErrors.length} issue(s)` : 'Structure valid'}
                </p>
                <p className="text-xs text-gray-400 mt-2">Cycles and dangling connections are rejected.</p>
              </div>
              <div className="bg-white/10 rounded-lg p-4">
                <h4 className="text-white font-semibold mb-2">Graph</h4>
                <p className="text-sm text-gray-300 flex items-center gap-2"><GitBranch className="w-4 h-4" /> {selectedWorkflow.nodes.length} nodes</p>
                <p className="text-sm text-gray-300 mt-1">{selectedWorkflow.connections.length} connections</p>
              </div>
              <div className="bg-white/10 rounded-lg p-4">
                <h4 className="text-white font-semibold mb-2">Execution</h4>
                <label className="flex items-center gap-2 text-sm text-gray-300">
                  <input type="checkbox" checked={false} disabled />
                  Auto-execute disabled
                </label>
                <p className="text-xs text-gray-400 mt-2">No external actions run from this prototype.</p>
              </div>
            </div>
            <p role="status" className={`mt-4 text-xs ${noticeIsError ? 'text-red-300' : 'text-gray-300'}`}>{notice}</p>
          </section>
        </div>
      </div>
    </div>
  );
};

export default WorkflowEditor;
