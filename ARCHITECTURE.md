# 🏗️ Researcher Campus Technical Architecture & Design Document

This document details the software architecture, data flow sequences, security models, and internal algorithms powering the **Researcher Campus Autonomous AI Academic Operating System**.

---

## 📐 1. System Topology & Monorepo Architecture

Researcher Campus is engineered on a **Classic MERN Stack Monorepo Architecture** (`client/` React 18 + Vite + TypeScript & `server/` Node.js + Express.js + Mongoose MongoDB), ensuring high performance, rapid iteration, and zero vendor lock-in.

```mermaid
graph TD
    subgraph Client ["Client Layer (React 18 + Vite + TypeScript)"]
        UI["Minimalist UI Design System<br/>(#FAFAFA Canvas, Max 4px Radius)"]
        Router["React Router DOM (7 Stages)"]
        SideDrawer["Persistent Side-by-Side<br/>Paper Drafting Studio Drawer"]
        Axios["Axios API Client<br/>(Bearer Token Interceptor)"]
    end

    subgraph Server ["Server Layer (Node.js + Express.js REST API)"]
        Express["Express App Bootstrap (Port 5000)"]
        AuthMw["JWT Auth Middleware Guard"]
        AuthRoutes["/api/auth & /api/user"]
        AIRoutes["/api/ai (Gemini Reformulator & Auditor)"]
        LitRoutes["/api/literature & /api/project (Gate & Gaps)"]
        RoadmapRoutes["/api/roadmap (AI Co-Pilot & Tasks)"]
        DriveRoutes["/api/drive (Cloud Sync & Report Generator)"]
        VenueRoutes["/api/venues (Matcher & .zip Vault)"]
    end

    subgraph DB ["Persistence & External Services Layer"]
        MongoDB[("Mongoose MongoDB Database<br/>(User & Project Schemas)")]
        Gemini["Google Gemini AI Multi-Model Cascade<br/>(2.0-flash / 1.5-flash / 1.5-pro / 3.7-flash<br/>with JSON Schema Mode)"]
        Apis["5 Academic Literature Engines<br/>(Crossref, arXiv, Semantic Scholar, OpenAlex, Europe PMC)"]
    end

    UI --> Router
    Router --> SideDrawer
    Router --> Axios
    SideDrawer --> Axios
    Axios --> Express
    Express --> AuthMw
    AuthMw --> AuthRoutes
    AuthMw --> AIRoutes
    AuthMw --> LitRoutes
    AuthMw --> RoadmapRoutes
    AuthMw --> DriveRoutes
    AuthMw --> VenueRoutes

    AuthRoutes --> MongoDB
    AIRoutes --> Gemini
    LitRoutes --> Apis
    LitRoutes --> MongoDB
    RoadmapRoutes --> MongoDB
    DriveRoutes --> MongoDB
    VenueRoutes --> MongoDB
```

---

## 🔐 2. Security & Dual-Token Authentication Flow

Authentication utilizes a **Dual-Token JWT Architecture** paired with `bcrypt` password hashing and secure token lookups:
- **Access Token (15 Minutes)**: Short-lived token sent via `Authorization: Bearer <token>` HTTP header.
- **Refresh Token (7 Days)**: Stored securely in client storage and verified for automatic session continuation.
- **Google OAuth Integration**: Direct user lookup by email prevents duplicate index collisions on existing accounts.
- **Google Drive Credentials**: Encrypted at rest using AES-256-GCM authenticated encryption (`crypto.ts`).

---

## 🌐 3. Stage 1 → Stage 2 Architecture: 5-Engine Literature Scan, Round-Robin & Lazy Embedding

When a researcher enters a **Title** (and optional **Description / Abstract**) in Stage 1, they can either click **Refine with AI** (optional Gemini rewrite) or go straight to Stage 2. Stage 2 queries 5 academic databases in parallel (up to 10 papers each → up to 50 unique real papers), interleaves them round-robin, scores the **first 10** immediately with live Gemini embeddings (`gemini-embedding-2` → `gemini-embedding-001` → TF-IDF N-gram fallback), and lazy-scores batches of 10 on **Load More**:

```mermaid
flowchart TD
    S1["Stage 1: User Enters Title + Optional Description"] --> Opt{"Click Refine with AI?"}
    Opt -- "Yes" --> AI["POST /api/ai/reformulate (Gemini Multi-Model Cascade)"]
    Opt -- "No (Skip AI)" --> Create["POST /api/project/create (Full text, profile domain, status: PENDING)"]
    AI --> Create

    Create --> S2["Stage 2: POST /api/literature/scan"]
    S2 --> BuildQ["Build 2 Strings:\n• query = title (or description if title empty)\n• referenceText = title + '. ' + description"]

    BuildQ --> H1["Crossref API (up to 10, 7s timeout)"]
    BuildQ --> H2["arXiv API (up to 10, 7s timeout)"]
    BuildQ --> H3["OpenAlex API (up to 10, real abstract, 7s timeout)"]
    BuildQ --> H4["Semantic Scholar API (up to 10, 7s timeout)"]
    BuildQ --> H5["Europe PMC API (up to 10, 7s timeout)"]

    H1 & H2 & H3 & H4 & H5 --> RR["Round-Robin Merge + Deduplicate Titles\n(Single flat list, up to 50 unique real papers)"]
    RR --> Split{"Split Single Flat List"}

    Split -- "Papers 1–10 (Initial Scan)" --> Embed10["Pairwise Embedding (10 separate calls):\nreferenceText vs each paper's title + abstract\n(gemini-embedding-2 → 001 → TF-IDF)"]
    Split -- "Papers 11–50 (Saved Unscored)" --> StoreUnscored["Save with similarity: null"]

    Embed10 --> Sort["Sort Top 10 by Overlap % Descending"]
    Sort --> Verdict{"Max Overlap %?"}
    Verdict -- "< 25%" --> Pass["PASS (High Novelty)"]
    Verdict -- "25% – 45%" --> Warn["SOFT_WARNING (Moderate Overlap)"]
    Verdict -- "> 45%" --> Stop["HARD_STOP (High Overlap)"]
    RR -- "0 Papers Returned" --> Pending["PENDING (Honest Empty State)"]

    Pass & Warn & Stop & StoreUnscored & Pending --> Save["Persist in MongoDB Project"]
    Save --> UI["GateReport UI: Show Top 10 Papers"]
    UI --> More["User Clicks 'Load More Papers'"]
    More --> Batch["POST /api/literature/score-batch\n(Score next 10 papers on demand & save)"]
    Batch --> UI
```

---

## 📑 4. Document Drafting & Side-by-Side Studio Pipeline

Manuscript state is accessible across stages through `<SidePaperDrawer />` and Stage 5 Paper Studio with background auto-sync and Google Drive report export:

```mermaid
flowchart LR
    Editor["Split-Screen Markdown / LaTeX Canvas"] --> State["In-Memory Draft State"]
    State --> Preview["Live Academic Preview (IEEE 2-Column Render)"]
    State --> Debounce["Debounced Save Trigger"]
    Debounce --> API["PUT /api/project/:id/document"]
    API --> Mongo["Persist Document State in MongoDB"]
    API --> Drive["POST /api/project/:id/drive/sync-report"]
    Drive --> DriveCloud["Google Drive Certified Document (.doc / .md)"]
    DriveCloud --> Status["UI Status Badge: 🟢 Synced to Drive"]
```
