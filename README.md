# HH Crew Hub (Hydro Heroes Restoration)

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
