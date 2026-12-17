@AGENTS.md

## Standards documents

**Combined checklist:** `docs/standards/Grony_Multimedia_Complete_Checklist.pdf` — hard limit 3 A4 pages, 4 columns. Combines shop-wide checks (from `build_checklist.py`) with Grony 2 services and inventory (from `build_station_sheet.py`).

**Shop structure:** the shop is treated as ONE unit (no numbered Grony stations in the app; the shop is moving to a new location). The printed checklist PDFs and their build scripts still carry the old Grony 1 to 8 station sections and tags (G2-1 etc.); they are historical and will be rebuilt for the new location.

**Build:** `cd docs/standards && pip install reportlab pypdf && python build_complete_checklist.py [bodyFont] [diagramScale] [out.pdf]` — defaults: `bodyFont=4.7`, `diagramScale=0.54`. If page count exceeds 3, lower the font size.

**Format rules:**
- Every line is a tick-box check; procedures go inline as short grey "How:" notes.
- No emoji, tick marks, or box symbols (Helvetica constraint); use words.
- Preserve marker strings in `build_checklist.py` and `build_station_sheet.py`: `check("A. OPENING /`, `check("I. SHOP WORKS /`, `check("C. STATION CHECK /`, `check("RED MARKERS - FIX FIRST" /`, `svc("BEFORE EVERY JOB /`, `# ================= PAGE 4 /`, `Q=" (qty ___)`, `# ================= PAGE 5 /`, `STRIP="Keep on power`.
- No duplicates across checks.

## Product rule: settings first (the app is being prepared for commercial sale)

For every request, first show the owner how to do it with an existing setting in the app (say where it is). If no setting covers it, build the setting (owner-editable, with a sensible default) instead of hard-coding the change, so the same request is never needed again.

## Where task and rule settings live

Every setting of a task, a fix task or a rule belongs in a column of the page's To do table (`TodoTable` in `app/(protected)/item/_hub/ListEngine.tsx`), editable by the owner and read-only for staff. Do not add task or rule settings to the Guide page (Rules and tasks list) or to the info card; those are for reading. A new setting means a new column in the To do table (give it a short heading, a tip for the tap-a-heading sheet, and a place in the page order).

## Unfinished parts of the app go in Grony's tasks

Grony develops this app. Whenever a part of the app is unfinished, only partly built, untested on a phone, or has a known limit, add it as a task assigned to Grony: a row in `custom_tasks` with `assigned_to = 'grony'` and `task_type = 'App task'` (plain-language title, and notes saying what is missing and where). Do this at the moment the gap is found, and list what was added in the reply.
