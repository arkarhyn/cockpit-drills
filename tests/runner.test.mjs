// node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Sim = require("../sim.js");
const Runner = require("../runner.js");
const ac = require("../aircraft/c172-g1000.js");

// Deterministic rng
function rngFrom(seq) { let i = 0; return () => seq[i++ % seq.length]; }

// Fly a run with the ideal pilot: act when there is something to do, otherwise let time pass.
function fly(run, state, { maxT = 600, rng = Math.random, onStep } = {}) {
  let guard = 0;
  while (!run.done && run.t < maxT && guard++ < 20000) {
    const a = Runner.ideal(ac, Sim, run, state);
    if (a) {
      const r = Runner.act(ac, Sim, run, state, a, rng);
      state = r.state;
      if (onStep) onStep(a, r.fb, state);
    }
    state = Runner.tick(ac, Sim, run, state, a ? 0.5 : 0.5);
  }
  return state;
}

for (const list of ac.normal) {
  test(`normal: ${list.id} flies clean from its preset`, () => {
    let { run, state } = Runner.create(ac, Sim, { kind: "normal", id: list.id });
    state = fly(run, state);
    const s = Runner.summary(run);
    assert.equal(run.done, true, `stuck at item ${run.i}: ${JSON.stringify(Runner.current(run))}`);
    assert.equal(s.misses, 0, JSON.stringify(s.missedKeys));
    assert.equal(s.accuracy, 1);
  });
}

for (const list of ac.emergency) {
  for (const seed of [0.1, 0.9]) {
    test(`emergency: ${list.id} (rng ${seed}) flies clean`, () => {
      const rng = rngFrom([seed]);
      let { run, state } = Runner.create(ac, Sim, { kind: "emergency", id: list.id }, { rng });
      state = fly(run, state, { rng });
      const s = Runner.summary(run);
      assert.equal(run.done, true, `stuck at item ${run.i}: ${JSON.stringify(Runner.current(run))}`);
      assert.equal(s.misses, 0, JSON.stringify(s.missedKeys));
    });
  }
}

test("full flight chains every normal checklist with no misses", () => {
  let { run, state } = Runner.create(ac, Sim, { kind: "full" });
  state = fly(run, state, { maxT: 3000 });
  const s = Runner.summary(run);
  assert.equal(run.done, true, `stuck at item ${run.i}: ${JSON.stringify(Runner.current(run))}`);
  assert.equal(s.misses, 0, JSON.stringify(s.missedKeys));
  assert.equal(s.items, ac.normal.reduce((n, l) => n + l.items.length, 0));
  assert.equal(state.eng.running, false);
});

for (const def of ac.scenarios) {
  test(`drill: ${def.id} triggers, is recognised and is flown`, () => {
    const rng = rngFrom([0.3]);
    let { run, state } = Runner.create(ac, Sim, { kind: "drill", id: def.id }, { rng });
    let declaredAt = null;
    state = fly(run, state, { rng, onStep: (a) => { if (a.type === "declare") declaredAt = run.t; } });
    const s = Runner.summary(run);
    assert.equal(run.done, true, `stuck at item ${run.i}: ${JSON.stringify(Runner.current(run))}`);
    assert.ok(declaredAt != null, "never declared");
    assert.equal(run.scn.phase, "declared");
    assert.ok(s.recognition >= 0);
    assert.equal(s.misses, 0, JSON.stringify(s.missedKeys));
    assert.equal(run.sections.at(-1).listId, def.emergency);
  });
}

test("wrong control counts a miss and does not advance", () => {
  let { run, state } = Runner.create(ac, Sim, { kind: "normal", id: "start" });
  const r = Runner.act(ac, Sim, run, state, { type: "set", control: "beacon", to: "on" });
  assert.equal(r.fb.level, "miss");
  assert.equal(run.i, 0);
  assert.equal(r.state.c.beacon, "on");  // the switch still moved
  assert.equal(Runner.summary(run).misses, 1);
});

test("confirming an item that is not set is a miss; confirming one that is set completes it", () => {
  let { run, state } = Runner.create(ac, Sim, { kind: "normal", id: "start" });
  let r = Runner.act(ac, Sim, run, state, { type: "confirm" });  // throttle still idle
  assert.equal(r.fb.level, "miss");
  r = Runner.act(ac, Sim, run, r.state, { type: "set", control: "throttle", to: "quarter" });
  assert.equal(run.i, 1);
  r = Runner.act(ac, Sim, run, r.state, { type: "confirm" });  // mixture already cutoff
  assert.equal(r.fb.level, "ok");
  assert.equal(run.i, 2);
});

test("skip counts as a miss and advances", () => {
  let { run, state } = Runner.create(ac, Sim, { kind: "normal", id: "before-taxi" });
  Runner.act(ac, Sim, run, state, { type: "skip" });
  assert.equal(run.i, 1);
  assert.equal(Runner.summary(run).missedItems, 1);
});

test("false alarm and wrong emergency checklist count as misses", () => {
  let { run, state } = Runner.create(ac, Sim, { kind: "drill", id: "drill-elec-fire" }, { rng: rngFrom([0]) });
  let r = Runner.act(ac, Sim, run, state, { type: "declare", id: "emer-elec-fire" });
  assert.equal(r.fb.level, "miss");  // nothing failed yet
  r = Runner.act(ac, Sim, run, r.state, { type: "verify", target: "fma" });  // completes item 0, trigger at 1
  r = Runner.act(ac, Sim, run, r.state, { type: "set", control: "throttle", to: "2300" });
  assert.equal(run.scn.phase, "triggered");
  r = Runner.act(ac, Sim, run, r.state, { type: "declare", id: "emer-low-volts" });
  assert.equal(r.fb.level, "miss");
  r = Runner.act(ac, Sim, run, r.state, { type: "declare", id: "emer-elec-fire" });
  assert.equal(r.fb.level, "ok");
  assert.equal(Runner.current(run).listId, "emer-elec-fire");
});

test("engine start needs priming; without it the engine does not catch", () => {
  let s = Sim.fromPreset(ac, "startReady");
  for (const [control, to] of [["stbyBatt", "arm"], ["battery", "on"], ["throttle", "quarter"], ["magnetos", "start"]]) s = Sim.apply(ac, s, { type: "set", control, to });
  for (let k = 0; k < 20; k++) s = Sim.tick(s, 0.5);
  assert.equal(s.eng.running, false);
});

test("a tripped alternator resets by cycling ALT; a dead one does not", () => {
  for (const [kind, expectLow] of [["trip", false], ["dead", true]]) {
    let s = Sim.fromPreset(ac, "cruise");
    s.fail.alt = kind;
    s = Sim.tick(s, 1);
    assert.ok(s.elec.amps < 0, "the ammeter shows it at once");
    assert.ok(!Sim.annunciations(s).some(a => a.text === "LOW VOLTS"), "the volts take a while to sag");
    s = Sim.apply(ac, s, { type: "set", control: "alternator", to: "off" });
    s = Sim.apply(ac, s, { type: "set", control: "alternator", to: "on" });
    s = Sim.tick(s, 1);
    assert.equal(Sim.annunciations(s).some(a => a.text === "LOW VOLTS"), expectLow, kind);
  }
});

test("a full flight saved partway and restored finishes clean", () => {
  let { run, state } = Runner.create(ac, Sim, { kind: "full" }, { mode: "recall" });
  for (let n = 0; n < 4000 && run.i < 60; n++) {
    const a = Runner.ideal(ac, Sim, run, state);
    if (a) state = Runner.act(ac, Sim, run, state, a).state;
    state = Runner.tick(ac, Sim, run, state, 0.5);
  }
  assert.equal(run.i, 60);
  const stored = JSON.stringify(Runner.snapshot(ac, run, state));
  const got = Runner.restore(ac, JSON.parse(stored));
  assert.deepEqual(got, { run, state });
  fly(got.run, got.state, { maxT: 3000 });
  assert.ok(got.run.done);
  const sum = Runner.summary(got.run);
  assert.equal(sum.misses, 0);
  assert.equal(sum.mode, "recall");
  assert.ok(sum.t > run.t);
  assert.equal(run.i, 60, "the saved run is a copy");
});

test("a save is refused when the checklists changed, the run is over or it is not a save", () => {
  const { run, state } = Runner.create(ac, Sim, { kind: "full" }, {});
  const snap = Runner.snapshot(ac, run, state);
  assert.ok(Runner.restore(ac, snap));
  const changed = { ...ac, normal: ac.normal.map((l, k) => k ? l : { ...l, items: l.items.slice(1) }) };
  assert.equal(Runner.restore(changed, snap), null);
  assert.equal(Runner.restore(ac, { ...snap, run: { ...snap.run, done: true } }), null);
  for (const bad of [null, {}, { sig: snap.sig }]) assert.equal(Runner.restore(ac, bad), null);
});
