# AGENTS.md - Development & AI Agent Guidelines

## 1. Project Overview & Context
This repository contains **Amazon Better Order Sort**, a lightweight Manifest V3 Chrome Extension.
It enhances the standard Amazon "Your Orders" page by injecting controls to fetch up to **5 pages of order history**, extract item arrival and delivery dates, sort orders chronologically by arrival date, and dynamically update the DOM while preserving Amazon's native look and feel.

Target URLs:
- `https://www.amazon.com/your-orders/*`
- `https://www.amazon.*/your-orders*`
- `https://www.amazon.*/gp/css/order-history*`
- `https://www.amazon.*/gp/your-account/order-history*`

---

## 2. Architecture & Execution Workflow

### A. Initialization & Injection
1. `content.js` executes at `document_idle` on matching Amazon order pages.
2. `getOrdersContainer()` locates the native container (`.your-orders-content-container`, `#ordersContainer`, `#yourOrdersContent`, or `#yourOrders`).
3. `injectControlBar()` creates and attaches a native Amazon-styled action toolbar (`.amazon-sort-toolbar`).

### B. Action Controls
- **"Sort 5 Pages by Arrival Date" (`#amazon-sort-trigger-btn`)**: Triggers multi-page scraping, date extraction, and DOM re-ordering.
- **"Earliest First ↑ / Latest First ↓" (`#amazon-sort-direction-btn`)**: Toggles sorting direction without needing to re-fetch pages.
- **"Reset View" (`#amazon-sort-reset-btn`)**: Restores original single-page DOM nodes.
- **Status Chip (`#amazon-sort-status-chip`)**: Provides real-time feedback with loading spinner ("Fetching page 2 of 5...", "Parsing 42 orders...").

### C. Multi-Page Scraping Loop
- Scrapes page 1 directly from the live DOM.
- Asynchronously fetches pages 2–5 using `fetch(nextPageUrl, { credentials: 'include' })` to maintain ambient session cookies.
- Parses response HTML strings using `DOMParser().parseFromString(text, 'text/html')`.
- Locates next page URL using `.a-pagination .a-last a`.
- Adopts scraped card elements into the main document context using `document.adoptNode()`.

### D. Date Parsing & Extraction Engine
- Scans cards for arrival status strings ("Arriving tomorrow", "Arriving Jan 15 - Jan 18", "Arriving today by 10 PM", "Arriving Monday").
- Falls back to delivery text ("Delivered Yesterday", "Delivered Jan 10, 2026") or order placement date ("Order Placed: Jan 5, 2026").
- Resolves relative keywords (Today, Tomorrow, Yesterday, Weekday names) into epoch timestamps.
- Unparseable dates default to `Number.MAX_SAFE_INTEGER` so they group at the bottom gracefully.

### E. DOM Re-Ordering & Decoration
- Employs safe DOM manipulation (`node.remove()`, `container.appendChild()`, `document.createElement()`, `textContent`).
- Decorates each sorted card with an arrival date badge (`.amazon-sort-arrival-tag`) showing date and status.

---

## 3. Strict Semantic Versioning Policy
**MANDATORY RULE FOR ALL DEVELOPERS AND AI AGENTS:**
Every code change, bug fix, feature addition, or configuration update MUST increment the `"version"` string in `manifest.json`.

Follow standard Semantic Versioning (`MAJOR.MINOR.PATCH`):
- **PATCH** (`1.0.x` -> `1.0.1` -> `1.0.2`): Bug fixes, selector adjustments, URL pattern tweaks, minor CSS fixes.
- **MINOR** (`1.0.0` -> `1.1.0`): New user features, UI controls, new date parsing capabilities, extra domain/site support.
- **MAJOR** (`1.0.0` -> `2.0.0`): Breaking architectural changes, Manifest spec upgrades, major refactors.

---

## 4. Security & Code Integrity Guidelines
1. **XSS Prevention:**
   - **STRICTLY PROHIBITED:** `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`.
   - **MANDATORY:** Use `textContent` for string rendering, `document.createElement()` for node creation, and standard DOM append/insert methods.
2. **Session Security:**
   - Standard browser `fetch()` uses ambient session cookies on same-origin Amazon requests. No sensitive credentials or tokens are saved or logged.
3. **No External Dependencies:**
   - Pure Vanilla JS and CSS only. No npm build or bundler setup is required.

---

## 5. Directory Map
```
amazon-better-order-sort/
├── AGENTS.md             # Development guidelines & architecture (this file)
├── CLAUDE.md             # Quick start & developer reference
├── bootstrap.md          # Original project specification
├── manifest.json         # Chrome Manifest V3 setup (with version field)
├── content.js            # Main content script
├── styles.css            # Extension styles & native Amazon components
└── icons/                # Extension icon assets
    ├── generate_icons.js # PNG icon buffer generator
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```
