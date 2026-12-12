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
- Training Checklist (was "30/60/90-Day Checklist"; id still onboarding): checklists/onboarding.json (from Drive doc "5 Appendix (Forms)", Mitigation Technician Training Checklist), hhc:state:onboarding@<person> (hhc:people:onboarding lists people; old hhc:state:onboarding is migrated to the first person)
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

## v16-v17 (Nov 27, 2026)
- IICRC guide: Hydro Heroes rule: homeowner verbal OK before discarding any material (noted in Clean Claims with photos); cabinet face plate rule (kitchen: save face frames; vanities: case by case).
- Truck: each item is answered ✓ (have it, minimum met) or ✗ (don't, optional note). Old checked = ✓, old Low/Missing = ✗. Hydro sensor stick removed (`removedIds`).
- Truck + Training Checklist: info card at the top and Submit at the bottom. Submit posts to a Google Form when `checklists/submit.json` has a `formAction`. If you're offline, it's queued in `hhc:submitQueue` and retried when back online or on next app open. With no formAction, Submit opens the share sheet or copies. "Also text it" always shares. The last 10 submissions are kept in `hhc:history:<id>`.
- Training Manual tile (`#/manual`) renders `training-manual/manual.json` (sections > items: title, body markdown, images[{src, caption}], checklistItemId). The content is written in /workspace/training-manual; copy it into the app with `python3 /workspace/crew-checklists-tools/sync_manual.py`. Until then, the tile shows "Coming soon".

## v18 (Nov 27, 2026)
- Training Manual is section-based: `#/manual` (section list + search), `#/manual/<section>` (topic list), `#/manual/<section>/<item>` (one topic: images, collapsible trainer questions, Prev/Next, link to the checklist item). Last-read topic is remembered.
- Training Checklist how-tos come from `howto-updates-steps.json` (via howto_306090.py / appendix_to_json.py). Item “fuel & maverick rules” is now “Fuel & company credit card rules” (same id).
- IICRC guide: Hydro Heroes air-mover counts (one per wet room, plus 50–70 sq ft wet floor / 100–150 sq ft wet wall or ceiling above 2 ft, plus one per 18-inch-or-greater wall offset/inset).
- Truck: chain-of-custody forms item removed (saved state dropped). Hydro sensor stick was already removed in v17.
- Submit posts to the live Google Forms in `checklists/submit.json`.

## v19 (Nov 27, 2026)
- Training Manual topics can be marked as read (per employee, same profile as the Training Checklist). Progress shows on the manual home (overall + per section), on topic lists and search, and as a “Manual read: X / 68” line on the Training Checklist.
- Training Submit (same Google Form): Notes starts with “Manual read: X / 68 (NN%)”; itemStatus includes “_manualRead”: [“m-id”,…]. Share text includes the line.
- First-run Welcome screen (name, role, start date, optional phone) saved as the device profile; prefills truck / training / manual. After that, a required “Get to know you” step (birthday month+day, favorite candy/snack, favorite drink, T-shirt size, sweatshirt size, emergency contact name and phone — no SSN, address, or banking). No skip; must finish before using the app. Existing users who registered without these are prompted on next open. “Me” on the landing page edits the full profile.
- Registration posts to the training Google Form as Notes “REGISTRATION role=… phone=… birthday=… candy=… drink=… tshirt=… sweatshirt=… emergency=… emergencyPhone=…”. Editing via Me posts a single “PROFILE UPDATE …” notes row. Offline queue applies.
- “How to use HHR Toolbox” tour (6 swipeable cards) after Get to know you, and a permanent “How to use this app” link on the landing page.

## v20 (Nov 27, 2026)
- Welcome / Get-to-know no longer auto-opens or blocks the app. A persistent Profile button in the top header (person icon + first name, or highlighted “Set up profile” if incomplete) opens one Profile page with all fields (name, role, start date, phone, birthday month+day, favorite candy/snack, favorite drink, T-shirt and sweatshirt size, emergency contact name and phone). All required to save. First save posts REGISTRATION to the training form; later saves post PROFILE UPDATE. Offline queue applies. A “Finish your profile” banner on the home screen links to it when incomplete. How-to cards still appear after the first profile save; “How to use this app” stays on the landing page.
- Service worker: skipWaiting + clientsClaim, auto-reload once on a real update (or “Update available — tap to refresh”). Cache `hhc-v20-2026-11-27-profile-header`.
- “Training Checklist” is now “Mitigation Training Checklist” in the UI; the manual tile is “Mitigation Training Manual” (right after the checklist). Ids, storage keys, and form fields are unchanged. Checklist name and start date come from Profile (name is read-only with Edit in Profile; start date is a Confirm start date field that writes back to the profile). Truck “Filled out by” is the same. Trainers can still add another person under the tucked-away switcher.
- Truck list is Blue Van 1, Blue Van 2, GMC Box Truck, Extraction Truck (Pepe). Old Large Extraction Truck → Extraction Truck (Pepe), Big Box Truck → GMC Box Truck; anything else is unset.

## v21 (Nov 28, 2026)
- Phase on the Mitigation Training Checklist is auto-computed from the start date (30-Day if 0–30 days, 60-Day if 31–60, otherwise 90-Day) and updates when the start date changes in Profile or in Confirm start date, and whenever the checklist is opened. A trainer can still set Phase by hand (shown as “Set by trainer”) with a Reset to auto link. Existing saved phases that were never pinned as a trainer override become Auto.
- New-hire paperwork (W-4, I-9, state forms, direct deposit) is completed in ADP’s online onboarding portal, not in Profile. How-to cards, the paperwork checklist item, and the Mitigation Training Manual say so; ask Benson if the ADP invite has not arrived.
- HHR Toolbox is the training record (there is no separate paper training packet). The old first-week item about keeping a paper record is now “HHR Toolbox is your training record” (saved progress migrates via idAliases). Goals and questions go in Submit progress notes. The truck item for job-form packs is now “Job forms (10 pages each)”.
- Truck Checklist: each section header has a Mark all ✓ button and shows n/N ✓. Items already marked ✗ are left alone unless you confirm (Keep ✗ / Change all). An Undo toast appears for a few seconds after.
- Drywall flood cuts (Hydro Heroes company rule): measure the baseboard and cut at least 1/2 in below it (4 in baseboard → 3 1/2 in); 2 ft cuts at 24 1/2 in; 4 ft cuts at 48 1/2 in. Wall cuts end left and right on the center of a stud; ceiling cuts end halfway on a joist, clean and straight. Vacuum dust while cutting (HEPA vac at the blade); set up containment and lay down plastic first where feasible. The IICRC guide, how-tos, and Mitigation Training Manual all use this rule, with a cut-height diagram.
- Service worker cache `hhc-v21-2026-11-28-phase-markall`.

## v21b (Nov 28, 2026)
- Visible hierarchical numbering throughout the app, so corrections can be sent as “4.2.5”. Areas follow landing order: 1 Truck Checklist, 2 IICRC Water Damage Guide, 3 Shop Checklist (soon), 4 Mitigation Training Checklist, 5 Mitigation Training Manual, 6 Employee Handbook. Within an area, numbers are section then item (1.2.3 = area 1, section 2, item 3).
- Manual topics mirror the checklist: 5.x.y is the same subject as 4.x.y. Topic pages show “Checklist 4.x.y”; checklist items show “Manual 5.x.y”.
- Guide categories, material cards, and Q&A are numbered (2.1 Basics, 2.2–2.4 categories, 2.5 Q&A). Handbook chapters and sections are 6.x / 6.x.y. Numbers appear on tiles, headers, section headers, item rows, topic pages, search results, and Submit / share summaries (for example “✗ 1.1.8 Hepa Vac Bags”).
- Numbers are generated at build time into `numbering.json` (number → {area, id, title}) by `python3 /workspace/crew-checklists-tools/make_numbering.py`. A human-readable index is at `/workspace/crew-checklists-tools/numbering_index.md`.
- Service worker cache `hhc-v21b-2026-11-28-numbering`.

## v22 (Nov 30, 2026)
- Applied Benson’s HHR Toolbox Review Checklist (Google Sheet). Changes were on the Truck Checklist tab only; the IICRC Guide, Mitigation Training Checklist, Manual, and Handbook tabs had no Action or Notes, so their content is unchanged.
- Truck list updated: items removed, renamed, or had minimums changed; Power & Meters and Moisture Meter Backpack sections removed; Power Box and extension cords moved under Drying & Extraction Equipment; Inspection Backpack added under Tools as a single line.
- New **Inspection Backpack** checklist (Field Tools, area 2) with the backpack contents Benson listed. Truck checks still include one “Inspection Backpack” line under Tools. Submit for the backpack uses the share sheet until a Google Form is added.
- Because a new top-level area was inserted in landing order, numbers after Truck shifted: 2 Inspection Backpack, 3 IICRC Water Damage Guide, 4 Shop Checklist (soon), 5 Mitigation Training Checklist, 6 Mitigation Training Manual, 7 Employee Handbook. Manual **6.x.y** still mirrors checklist **5.x.y**. Truck section numbers also changed (backpack and Power & Meters sections are gone).
- Service worker cache `hhc-v22-2026-11-30-review`.

## v22b (Nov 30, 2026)
- Inspection Backpack checklist no longer asks which truck. The info card is name (from Profile) and date only — no dropdown.
- Added **2 Milwaukee Batteries for Drill** (min 2) immediately after Drill / Drill Bits. Truck Checklist is unchanged.
- Added **Milwaukee Battery Charger** (min 1) to the Truck Checklist Tools section, after Drill bits.
- Renamed **Zip Poles** to **Tension Posts** (and “zip pole(s)” to “tension post(s)”) in the truck list, training how-to, and Training Manual. Guide and handbook had no zip-pole wording. Zippers and zip doors are unchanged.
- Service worker cache `hhc-v22b-2026-11-30-backpack`.

## v23 (Dec 1, 2026)
- Approved by Benson Dec 1 ("put it live"). Service worker cache `hhc-v23-2026-12-01-training-reorg`.
- Mitigation Training Checklist and Manual reorganized by topic (13 sections, 68 → 56 items) from Benson's review-sheet notes plus his request to merge duplicates and keep related topics together (all Clean Claims documentation in one section).
- Each item carries `phase` ("First 7 days" / "By 30 days" / "By 90 days"), shown as a tag under the item name (app.js label line).
- Merged items keep the surviving id; absorbed ids are in `idAliases` (saved checks/sign-offs carry over). Removed items are in `removedIds`. Manual merged topics: `manual.json` `idAliases`, used by `manReads` and `manFind` so old links and read marks still work.
- Proposal PDF and build scripts: /workspace/crew-checklists-review/ (spec.py, build.py, make_numbering_proposed.py, numbering_index.md).
- Numbering regenerated (numbering.json, /workspace/crew-checklists-tools/numbering_index.md); verify.py updated for the 56-item topic layout.

## v24 (Dec 1, 2026)
- Truck Checklist: new **Floor Protection** section (1.3) after Containment: 1.3.1 Sticky plastic (carpet protection film), carpet only (min 1 Roll); 1.3.2 Canvas floor runners, 4 ft x 15 ft (min 4). Later truck sections shift: Chemicals & Cleaning 1.4, PPE & Consumables 1.5, Tools 1.6, Paperwork & Safety 1.7. Truck total 59 → 61.
- Training checklist 5.5.1 / manual 6.5.1 truck walk-through now lists Floor Protection (manual step also updated to the current sections and Inspection Backpack); 5.10.1 / 6.10.1 adds the floor-protection line (sticky plastic on carpet only, canvas runners on walkways).
- Service worker cache `hhc-v24-2026-12-01-floorprotect`.

## v25 (proposal, Dec 1, 2026): sign the Employee Handbook in the app
- New page `#/handbook/sign` (linked from the top of the handbook, from a new "Acknowledgement" section at the end of the handbook, from the Profile page and from training item 5.1.2). It shows the acknowledgement statement with the handbook version and date, the name (pre-filled from the profile), today's date, an "I agree" checkbox, a finger signature pad (Clear button) and a typed-name fallback. "Sign and send" needs the name, the checkbox, and a drawn or typed signature.
- Saved on the phone per person as `hhc:handbookAck:<person>` = {version, hbDate, name, date, at, typed, sig (PNG data URL, about 9 KB, max 40,000 characters), how}. Shows "✅ Signed on <date>". If `handbook.json` `version` changes, the app asks for a new signature.
- Sent like the other checklists: `checklists/submit.json` `handbookAck` (falls back to `onboarding`). It currently uses the Training Checklist Google Form fields. Row: Phase = "Handbook acknowledgement", Completed = "HANDBOOK ACK", Completed items = the statement, Notes = `HANDBOOK ACK version=… agreed=yes signedDate=… signature=drawn|typed typedName=…`, Item status (JSON) = {type:'handbookAck', …, signature:data URL}. Offline submissions are queued and sent later.
- Responses Sheet tab "Handbook Acknowledgements" lists those rows. To see a drawn signature, paste the JSON cell into `#/handbook/signature` (link at the bottom of the handbook).
- Training item 5.1.2 "Read and signed the Employee Handbook" (`d7-read-and-sign-employee-handbook`, First 7 days) is checked automatically with the signing date. Checking it by hand also works. Manual topic 6.1.2 mirrors it. ADP / On time / Dress code moved to 5.1.3-5.1.5 (6.1.3-6.1.5). The training checklist now has 57 items.
- `verify.py` takes `APPDIR=crew-checklists-proposed` (and `SHOTS=`) to test a working copy. It runs the acknowledgement tests when `submit.json` has `handbookAck`.

## v27 (live, Dec 7, 2026): Scope Builder (Field Tools)
- Tile **Scope Builder** (`#/scope`) under Field Tools. Not in `numbering.json` yet. Details, sample outputs and the full item list: `SCOPE_BUILDER_NOTES.md` (working copy on the box).
- One room at a time, no dimensions. Sections: Wall / Ceiling Coverings, Floor Coverings, Trim / Doors, Bathroom, Crawlspace, Kitchen, Containment, PPE, Extra Cleaning (Benson, Dec 7, 10:38 PM). Wording is "Detach" only. Wall cuts are multi-select (e.g. 2 ft and 4 ft in one room).
- Tear-outs add editable, uncheckable follow-on lines (HEPA, clean, anti-microbial); all are merged by line text into one "Cleaning / Anti-microbial" block at the end.
- Files: `scope-builder/scope.js`, `scope-builder/catalog.json` (built by `/workspace/crew-checklists-tools/make_scope_catalog.py`), `.sb-*` styles at the end of styles.css, small hooks in app.js and checklists/index.json (`type: "scope"`). Storage `hhc:scope:v5` (same-items keeps choices, clears numbers), canvas runner SF overrides in `rsf`, backup `hhc:scope:backup`.
- Service worker cache `hhc-v27-2026-12-07-scope-builder`. Preview rebuilt by `make_scope_preview.py`.

- Approved by Benson Dec 7, 10:36 PM ("get this live and put on the toolbox"). Built on live v25; the unpublished v26 DryMAX guide is NOT included. Next room, same items button; canvas runners counted (4 ft x 15 ft = 60 SF each). Section order: Wall/Ceiling, Floor, Trim/Doors, Bathroom, Crawlspace, Kitchen, Containment, PPE, Extra Cleaning.

## v27b (proposal, Dec 7, 2026): Scope Builder quick entry + lath
- After **Next room, same items**, a compact **Quick entry** panel opens at the top: room name, then every kept item's number boxes in section order (LF per cut, SF / LF / EA, wall-area / subfloor SF, toggled insulation / tack strip, extra vinyl layers, canvas runner count if used in the last room). The first number box is focused with the number keypad; Enter / Next jumps to the next box. Auto lines recompute live (Benson, Dec 7 10:47 PM).
- **Done** (or **+ Add more items**) closes it into the normal collapsed section list to add or remove items for that room.
- **Plaster** (wall or ceiling, any cut) auto-adds "Tear out lath, bag for disposal" at the plaster SF, printed right under the plaster line; editable and uncheckable (Benson, Dec 7 10:49 PM). Layered ceilings = a drywall ceiling entry + a plaster ceiling entry in the same room.
- Service worker cache `hhc-v27b-2026-12-07-scope-quick-entry`.

## v27t (Dec 12, 2026): Extra Cleaning flow, rest of the room, trim, exhaust fan
- Extra Cleaning asks how much first (square feet, % of the room, or Cleaned the rest of the room), then which surfaces (walls, ceilings, floors) and which methods (HEPA vacuum, clean / wipe down, anti-microbial). Rest-of-room lines say the selected surfaces were cleaned minus the affected area already in the scope. % of the room still replaces the tear-out cleaning for those methods so it is counted once.
- Tear out fiberglass tub / shower surround checks Detach shower trim (valve trim and head). Uncheck it or change the count if the trim stayed.
- Bathroom: Detach ceiling exhaust fan (EA), same detach wording as the other bathroom fixtures.
- LF drywall insulation starts at 100% of the removal and can be a smaller percent or a typed SF. A perimeter-% cut uses the same percent chips as room coverage, starting at that cut's percent.
- Containment (from the merged main) stays barrier, then tension posts, then canvas runners. The barrier starts at 40 SF and steps 10 SF. Tension posts were billed in days in this release; v27u changes them to a post count.
- Service worker cache `hhc-v27t-2026-12-12-extra-clean`.

## v27u (Dec 12, 2026): Tension posts are a count; flood-cut insulation can be linear feet
- Containment **Tension posts** (`Containment barrier - tension post`) asks for how many posts were used. The first + is 1, then ±1, same as the zipper door and canvas runners. The unit is `posts`, not days (`DA`).
- Copied scope: `- Containment barrier - tension post: 4 posts — estimator calculates post-days from demo days + equipment runtime`. The estimator turns that count into post-days from demo days and equipment runtime.
- Wall flood-cut insulation (percent of the room perimeter, or linear feet) can be entered as linear feet. Square feet = those feet × the cut height (4 in = 0.33 ft). The percent chips stay. A filled-in foot count replaces the percent for that cut: `- Tear out and bag wet insulation, 2 ft high: 12 LF x 2 ft = 24 SF`.
- Service worker cache `hhc-v27u-2026-12-12-tension-posts`.
