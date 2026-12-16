# Cockpit Drills: spec (v1, 2026-12-15)

## Goal
Practise checklist sequences for a specific aeroplane on a mockup panel, without booting the simulator.

## Decisions
- Aircraft: C172S G1000 NXi first. Data-driven so another aircraft is one data file plus its panel layout.
- Modes: Guided (items shown) and Recall (items hidden); scenario drills; emergency practice; full flight chain.
- Hosting: static GitHub Pages site, no build, vanilla JS. History in localStorage only.
- Layout: PC browser first (panel about 900 px plus a 360 px checklist column).

## Item kinds
- `set`: a control to a state. Done by moving it there, or by confirming (Space) if it is already there.
- `press`: a momentary button (AP keys, COM swap, BARO). Optional `expect` check; `repeat` for NOSE UP/DN.
- `verify`: click an instrument; done when its `expect` check holds, otherwise "not there yet" (no miss).
- `ack`: confirm only (briefings, call-outs). `targets` lets an ack cover several switches.
- `if`: an item applies only when its check holds (branches in emergency checklists).
- `memory`: hidden in drills until done.

## Scoring
Miss: an action that is not the current item; confirming something not done; a skip; a false alarm; the wrong
emergency checklist; a press that did not achieve its check. Accuracy = items with no miss / items.
Drills also record time from the failure to naming the right checklist.

## Not in v1
Sheet sync, phone layout, other aircraft, audio, a flight model.
