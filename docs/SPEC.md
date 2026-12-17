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

## Added 2026-12-17: fluidity
- Feedback on the control: `Panel.flash` / `flashItem`, coloured by the feedback level (ok, miss, info).
- A tap on the current row is the same action as Space, misses included. Taps within 0.3 s of the last are ignored.
- Upcoming items fade by distance in Guided mode and drills (3 bright, 3 dimmer, the rest dimmest).
- Full flight saves after every action (`Runner.snapshot` / `restore`, localStorage `cockpit-drills:resume`). A signature of
  the controls, presets and normal lists refuses a save made with other checklists. Bump `SAVE_V` if the run or state shape changes.
- Touch layout (`html.touch`): buttons 40 px tall with 13 px text; `Panel.build` puts the levers beside the other groups.

## Not in v1
Sheet sync, phone layout, other aircraft, audio, a flight model.
