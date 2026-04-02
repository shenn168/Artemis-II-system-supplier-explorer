# 🚀 Artemis II Knowledge Graph Explorer

> A lightweight Microsoft Edge side-panel extension built with Manifest V3 and Vanilla JavaScript for exploring the Artemis II mission knowledge graph — systems, components, organizations, contracts, and source provenance — all offline-first.

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Screenshots](#screenshots)
- [Project Structure](#project-structure)
- [Data Model](#data-model)
  - [Node Types](#node-types)
  - [Edge (Relationship) Types](#edge-relationship-types)
  - [Drill-Down Flow](#drill-down-flow)
- [Sample Dataset](#sample-dataset)
- [Installation](#installation)
  - [Prerequisites](#prerequisites)
  - [Steps](#steps)
  - [Generating Placeholder Icons](#generating-placeholder-icons)
- [Usage](#usage)
  - [Opening the Explorer](#opening-the-explorer)
  - [Search](#search)
  - [Filters](#filters)
  - [Tree View](#tree-view)
  - [List View](#list-view)
  - [Detail Panel](#detail-panel)
  - [Breadcrumb Navigation](#breadcrumb-navigation)
  - [Online Sync (Stub)](#online-sync-stub)
- [Architecture](#architecture)
  - [High-Level Diagram](#high-level-diagram)
  - [Service Worker (Background)](#service-worker-background)
  - [Side Panel (Frontend)](#side-panel-frontend)
  - [Storage Strategy](#storage-strategy)
- [File Reference](#file-reference)
  - [manifest.json](#manifestjson)
  - [service-worker.js](#service-workerjs)
  - [sidepanel.html](#sidepanelhtml)
  - [sidepanel.js](#sidepaneljs)
  - [styles.css](#stylescss)
  - [data/artemis2-dataset.json](#dataartemis2-datasetjson)
  - [icons/](#icons)
- [Configuration](#configuration)
- [Development](#development)
  - [Local Development Workflow](#local-development-workflow)
  - [Debugging](#debugging)
  - [Modifying the Dataset](#modifying-the-dataset)
  - [Replacing with Production Data](#replacing-with-production-data)
- [Design Decisions](#design-decisions)
- [Permissions](#permissions)
- [Browser Compatibility](#browser-compatibility)
- [Phase 2 Roadmap](#phase-2-roadmap)
- [Known Limitations](#known-limitations)
- [Contributing](#contributing)
- [License](#license)

---

## Overview

The **Artemis II Knowledge Graph Explorer** is a Microsoft Edge extension that provides an intuitive, offline-first interface for navigating the complex web of systems, components, organizations, contracts, and source documentation that make up NASA's Artemis II crewed lunar flyby mission.

It ships with a bundled JSON dataset, indexes it on startup for fast search, and presents the data through a responsive two-panel layout inside Edge's native side panel. Every displayed entity carries source provenance where available, ensuring traceability back to authoritative references.

**Key design principles:**

- **Offline-first** — works entirely from the bundled dataset with no network dependency
- **Fast** — pre-indexed token search with sub-150ms debounced queries
- **Traceable** — source provenance on every entity
- **Lightweight** — zero external dependencies, pure Vanilla JS, under 50 KB total
- **Extensible** — online sync stub ready for Phase 2 API integration

---

## Features

| Category | Capability |
|---|---|
| **Search** | Real-time fuzzy token search across all node labels, descriptions, and types |
| **Filters** | One-click entity type filter chips (mission, system, component, organization, contract, source) |
| **Tree View** | Hierarchical drill-down following relationship edges from mission root to leaf nodes |
| **List View** | Flat sortable card list with type badges and truncated descriptions |
| **Detail Panel** | Full entity view with properties grid, outgoing/incoming relationships, and source provenance |
| **Breadcrumb** | Click-navigable breadcrumb trail tracking the drill-down path |
| **State Persistence** | Selected node, breadcrumb trail, active filters, and current view saved in `chrome.storage.local` |
| **Dark Theme** | Modern dark UI with rounded cards, subtle glow effects, and smooth transitions |
| **Responsive Layout** | Two-panel horizontal layout that stacks vertically below 480px width |
| **Sync Stub** | Toolbar sync button wired to a message-based stub ready for real API integration |
| **Source Provenance** | Every entity displays its source name, URL, and retrieval date when available |

---

## Screenshots

> Since this is a text-based README, refer to the visual description below. Load the extension to see the actual UI.

- **Header**: Brand icon + title, search bar with magnifying glass, filter chip row, breadcrumb trail
- **Left Panel (Tree/List)**: Toggle between hierarchical tree with expand/collapse and flat card list
- **Right Panel (Detail)**: Entity icon, title, type badge, description, properties grid, relationship chips, source provenance box
- **Footer**: Node/edge count and dataset version indicator

---

## Project Structure
artemis-explorer/ ├── manifest.json # Manifest V3 extension configuration ├── service-worker.js # Background script: dataset loading, indexing, sync API ├── sidepanel.html # Side panel HTML shell ├── sidepanel.js # Side panel application logic (Vanilla JS) ├── styles.css # Dark theme styles ├── data/ │ └── artemis2-dataset.json # Bundled offline sample dataset └── icons/ ├── icon16.png # Toolbar icon (16×16) ├── icon48.png # Extension management icon (48×48) └── icon128.png # Store/install icon (128×128)

---

## Data Model

### Node Types

The knowledge graph uses six node types, each represented with a distinct icon and color scheme:

| Type | Icon | Description | Example |
|---|---|---|---|
| `mission` | 🚀 | Top-level mission entity | Artemis II |
| `system` | 🛰️ | Major vehicle or infrastructure system | SLS Block 1, Orion MPCV, EGS |
| `component` | 🔩 | Sub-system or hardware component | RS-25 Engine, Core Stage, ESM |
| `organization` | 🏢 | Company, agency, or institution | NASA, Boeing, Lockheed Martin |
| `contract` | 📄 | Procurement contract or agreement | SLS Core Stage Contract |
| `source` | 📚 | Reference document or publication | NASA OIG Report 2022 |

### Node Schema

Each node follows this structure:

```json
{
  "id": "unique-identifier",
  "type": "mission | system | component | organization | contract | source",
  "label": "Human-readable name",
  "description": "Detailed description text",
  "properties": {
    "key": "value"
  },
  "source": {
    "name": "Source name",
    "url": "https://authoritative-url.example.com",
    "retrieved": "YYYY-MM-DD"
  }
}