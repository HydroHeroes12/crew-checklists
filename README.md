# crew-checklists

HH Checklists (Hydro Heroes Restoration). Static PWA. No build step. Host this folder anywhere (GitHub Pages subfolder works; all paths are relative).

Published at <https://hydroheroes12.github.io/crew-checklists/> by [`.github/workflows/pages.yml`](.github/workflows/pages.yml) on every push to `main` (or when the workflow is run manually). After that workflow is on `main`, open **Settings → Pages** and set **Source** to **GitHub Actions** if it is not already.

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
