# HHR Toolbox (Hydro Heroes Restoration)

(Formerly "HH HHR Toolbox". Ids and storage keys, all `hhc:`-prefixed, were kept so saved progress carries over.)

Static PWA. No build step. Host this folder anywhere (GitHub Pages subfolder works; all paths are relative).

## Add a new checklist
1. Create `checklists/<id>.json`:
   {"id":"shop","title":"Shop Checklist","subtitle":"...","icon":"🏭","readyMessage":"Shop ready!",
    "categories":[{"id":"tools","name":"Tools","items":[{"id":"tools-drill","name":"Drill","qty":"1"}]}]}
   Item ids must be unique and stable (saved progress is keyed by them).
2. Add it to `checklists/index.json` under "checklists" (remove it from "comingSoon").
3. Add the file to ASSETS in `sw.js` and bump VERSION so phones pick up the change.

Progress is stored per checklist in localStorage key `hhc:state:<id>`.
Truck list generated from the Working Draft xlsx by /workspace/crew-checklists-tools/xlsx_to_json.py.
Logo + icons: from the Estimator bot template logo (icons/source/estimator-logo-original.png); rebuild with /workspace/crew-checklists-tools/make_icons.py.

## Facets (separate data + separate storage)
- Truck Checklist: checklists/truck.json (from Truck Checklist Working Draft.xlsx), localStorage hhc:state:truck
- 30/60/90-Day Checklist: checklists/onboarding.json (from Drive doc "5 Appendix (Forms)", Mitigation Technician Training Checklist), hhc:state:onboarding
- Employee Handbook: handbook/handbook.json (from Drive "HHR Employee Handbook 20260820.pdf"), read-only; hhc:handbook:open only remembers which sections are open
Rebuild: /workspace/crew-checklists-tools/{xlsx_to_json,appendix_to_json,handbook_to_json}.py
Checklists can set "itemFields" (qty, low, date, initials) and "summaryFields".

## IICRC Water Damage Guide (separate facet)
- Data: `water-guide/guide.json` (built by `/workspace/crew-checklists-tools/make_water_guide.py`; edit the text there and rerun).
- Route: `#/guide`, deep links `#/guide/<id>` (e.g. `#/guide/cat2-pad`, `#/guide/b-asbestos`, `#/guide/ask`).
- Storage: `hhc:guide:open` only (which cards are expanded). It never reads or writes checklist or handbook keys.
- Contents: 7 basics sections, Category 1/2/3 with 16 material cards each, 47 Q&A with offline fuzzy search, and an "Ask Benson" share button (share sheet → SMS → clipboard).
- Plain-language paraphrase of general ANSI/IICRC S500 (5th Ed., 2021) principles. No standard text is quoted and no section numbers are given.

## 30/60/90 edits (v9, Nov 27, 2026)
- Apps: ADP = clock in/out, breaks, timecards, pay stubs · Jobber = schedule/visits, job details, client info, notes · Clean Claims = job documentation (photos, rooms, moisture, equipment, drying logs, signatures).
- Item edits, new items and every "How to" note live in `/workspace/crew-checklists-tools/appendix_to_json.py` (RENAME / INSERT_AFTER) and `howto_306090.py`; run `python3 appendix_to_json.py` to rebuild `checklists/onboarding.json`. Renamed items keep their old ids so saved progress carries over.
- Each item has Date + a "Signed off by" dropdown (Joas Torres default, Ted Huestis, Benson Morales) stored in `hhc:state:onboarding` → `signoff`. The summary's Supervisor field uses the same list.

## Landing page & groups (v12)
- `#/` is the landing page with one big tile per group from `checklists/index.json` → `groups[]` (Field Tools, Training & Resources). Tiles show checklist progress.
- `#/g/<groupId>` lists that group's sections. Each section's back link returns to its group.
- To add a section: add an entry `{type, id, file, title, subtitle, icon[, short]}` to a group's `items`. For a placeholder use `{"title":..., "icon":..., "soon": true}`. Section routes, storage keys and deep links are unchanged.
