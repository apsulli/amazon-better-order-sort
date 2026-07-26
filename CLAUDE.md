# CLAUDE.md - Assistant & Developer Reference

## Project Summary
**Amazon Better Order Sort** is a Manifest V3 Chrome Extension that injects sorting controls into Amazon order history pages, scrapes up to 5 pages of orders, parses arrival/delivery dates, and sorts orders chronologically directly in the browser DOM.

---

## Strict Versioning Rules
**EVERY update or commit MUST increment the `"version"` field in `manifest.json`** using Semantic Versioning (`MAJOR.MINOR.PATCH`):
- Increment `PATCH` (`1.0.x`) for bug fixes, selector fixes, or minor styling adjustments.
- Increment `MINOR` (`1.x.0`) for new features, UI controls, or expanded capabilities.
- Increment `MAJOR` (`x.0.0`) for breaking changes or architectural overhauls.

---

## File Overview
- `manifest.json`: Chrome Manifest V3 setup matching Amazon domains (`https://www.amazon.*/your-orders*`, `gp/css/order-history*` & `order-history*`).
- `content.js`: Primary logic containing DOM container resolution, multi-page fetcher, relative/range date parser, sorting algorithm, and DOM decorator.
- `styles.css`: Amazon-native styled toolbar (`.amazon-sort-toolbar`), yellow primary button (`#FFD814`), secondary controls, status chip (`.amazon-sort-status-chip`), loading spinner, and date badges (`.amazon-sort-arrival-tag`).
- `icons/`: Contains `icon16.png`, `icon48.png`, `icon128.png`, and `generate_icons.js`.
- `build_zip.js`: Release packaging script for Chrome Web Store uploads.
- `listing/`: Contains plain text files for Chrome Developer Console fields (`single_purpose_description.txt`, `activetab_justification.txt`, `host_permission_justification.txt`, `remote_code_disclosure.txt`, `short_description.txt`, `detailed_description.txt`, `category.txt`).
- `STORE_LISTING.md`: Chrome Web Store listing text and category research.
- `PRIVACY_POLICY.md`: Privacy Policy documentation & Google Sites embed code.
- `AGENTS.md`: Full architectural principles, semantic versioning policy, secure coding rules, and development guidelines.

---

## Quick Testing Commands
```bash
# Verify JavaScript syntax
node -c content.js
node -c icons/generate_icons.js

# Regenerate extension icon PNGs
node icons/generate_icons.js

# Build release ZIP package for Chrome Web Store
node build_zip.js

# Validate Manifest JSON & check version
node -e "const m=JSON.parse(require('fs').readFileSync('manifest.json')); console.log('Manifest version:', m.version);"
```

---

## How to Load Unpacked into Chrome
1. Open Google Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode** (toggle in upper right).
3. Click **Load unpacked**.
4. Select directory: `/Users/alexsullivan/Projects/amazon-better-order-sort`.
5. Open `https://www.amazon.com/your-orders/orders` or `https://www.amazon.com/gp/css/order-history`.
6. Click **"Sort 5 Pages by Arrival Date"** on the injected toolbar.

---

## Architecture Summary
- **Scraper**: Fetches pages 1 to 5 via `fetch(nextPageUrl)` and `DOMParser()`.
- **Date Parser**: Extracts "Arriving tomorrow", "Arriving Jan 15 - Jan 18", "Delivered Yesterday", etc., converting relative/range strings to timestamps.
- **Safe Rendering**: Wipes and re-appends DOM nodes cleanly without `innerHTML` to guarantee XSS safety.
- **Direction Toggle**: Switch between Earliest First ↑ and Latest First ↓ instantaneously.
- **Reset**: Restores original native order view on demand.
