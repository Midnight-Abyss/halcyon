# Halcyon

An XR collaboration prototype with CRM, contract, meeting, and workflow interfaces.


A React/TypeScript interface prototype for CRM, contract, meeting-room and workflow concepts. The current repository primarily implements frontend UI and local workflow editing; it is not a deployed XR collaboration service.

## Tech Stack

- **Frontend**: React 18 + TypeScript + Vite
- **Styling**: Tailwind CSS
- **Icons**: Lucide React

## Getting Started

```bash
npm install
npm run dev
```

## Features

- CRM interface prototype
- Contract-generation interface prototype
- Meeting-room / XR interface prototype
- Voice-control interface elements
- Workflow editor with validated browser-local workflow definitions

The repository does not currently demonstrate a connected AI service, live voice transport, XR session infrastructure, contract-signing provider, CRM backend, or workflow execution service. Treat those screens as prototype interfaces until an integration is implemented and independently tested.


## Workflow editor status

Workflow definitions are validated and stored in browser-local storage using a versioned schema. The editor supports creating and deleting workflows, dragging nodes onto the canvas, editing node labels/descriptions, checking graph integrity (unique node IDs, valid connections and cycle detection), and bounded version-1 JSON import/export (256 KiB maximum, 100 workflows maximum). Import validates every graph before returning data; it never executes imported workflows.

This is a local prototype, not a workflow execution engine. Automatic execution is disabled; no external messages, contracts, payments or CRM actions are triggered. Do not store credentials or sensitive customer data in browser-local workflow definitions.

Run `npm test`, `npm run lint` and `npm run build` before release.


## Engineering roadmap

See [UPGRADE_ROADMAP.md](UPGRADE_ROADMAP.md) for prioritized gaps, implementation order and release gates.


## Workflow history and comparison

Workflow history supports version snapshots and deterministic granular diffs for workflow metadata, node additions/removals/field changes, and connection additions/removals. The diff utility validates both snapshots and does not mutate them. It is a comparison primitive; granular UI rendering and selective restore are not yet exposed.


## Granular version comparison

The version-history panel compares a retained snapshot with the latest revision and displays node-level field changes and connection additions/removals for the selected workflow. Comparison is read-only; restore creates a new validated local revision. History remains local to the browser and workflows are not executed.
