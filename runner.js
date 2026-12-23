// Runs a checklist against the panel: matches each pilot action to the current item, counts misses,
// hides a failure in drills and switches to the emergency checklist once the pilot names it.
// Pure logic, no DOM: app.js drives it in the browser, tests drive it in Node.
(function (root) {
  "use strict";

  const findList = (ac, id) => ac.normal.find(l => l.id === id) || ac.emergency.find(l => l.id === id);
  const itemKey = (listId, it) => `${listId}:${it.say}:${it.resp}`;
  const check = (ac, Sim, name, s) => {
    if (!name) return true;
    const f = ac.checks[name];
    if (!f) throw new Error("unknown check " + name);
    return !!f(s, Sim);
  };

  function itemsOf(ac, list, section) {
    return list.items.map(it => ({ ...it, key: itemKey(list.id, it), listId: list.id, section }));
  }

  // spec: {kind:'normal'|'emergency', id} | {kind:'full'} | {kind:'drill', id} | {kind:'surprise'}
  function create(ac, Sim, spec, opts) {
    opts = opts || {};
    const rng = opts.rng || Math.random;
    const run = { acId: ac.id, spec, mode: opts.mode || "guided", sections: [], items: [], res: [], i: 0, t: 0,
      done: false, scn: null, hints: 0, log: [], showMemory: !!opts.showMemory };
    let state;
    const addSection = (list, kind) => {
      run.sections.push({ listId: list.id, title: list.title, preset: list.preset || (list.practice && list.practice.preset), kind, start: run.items.length });
      run.items.push(...itemsOf(ac, list, run.sections.length - 1));
    };

    if (spec.kind === "normal" || spec.kind === "emergency") {
      const list = findList(ac, spec.id);
      if (!list) throw new Error("unknown checklist " + spec.id);
      addSection(list, spec.kind);
      run.title = list.title;
      if (spec.kind === "emergency") {
        state = Sim.fromPreset(ac, list.practice.preset);
        state = inject(state, list.practice.fail, rng);
        if (state.fail.alt) state.elec.volts = Sim.BATT_VOLTS;  // practice starts with the failure already showing
      } else state = Sim.fromPreset(ac, list.preset);
    } else if (spec.kind === "full") {
      for (const l of ac.normal) addSection(l, "normal");
      run.title = "Full flight";
      state = Sim.fromPreset(ac, ac.normal[0].preset);
    } else if (spec.kind === "drill" || spec.kind === "surprise") {
      let def = null;
      if (spec.kind === "drill") def = ac.scenarios.find(d => d.id === spec.id);
      else if (rng() < 0.7) def = ac.scenarios[Math.floor(rng() * ac.scenarios.length)];
      const list = def ? findList(ac, def.during) : ac.normal[Math.floor(rng() * ac.normal.length)];
      addSection(list, "normal");
      run.title = spec.kind === "drill" ? def.title : "Surprise: " + list.title;
      state = Sim.fromPreset(ac, list.preset);
      if (def) {
        const scn = { id: def.id, def, phase: "armed", tTrig: null, tDecl: null, tSign: null, tTold: null };
        if (def.trigger.afterItem) {
          const [a, b] = def.trigger.afterItem;
          scn.at = Math.min(list.items.length - 1, a + Math.floor(rng() * (b - a + 1)));
        }
        run.scn = scn;
      }
      run.surprise = spec.kind === "surprise";
    } else throw new Error("unknown run kind " + spec.kind);

    run.res = run.items.map(() => ({ misses: [], done: false, skipped: false, na: false, abandoned: false }));
    if (spec.kind === "emergency") run.scn = { id: "practice", def: { emergency: spec.id, title: run.title }, phase: "declared", tTrig: 0, tDecl: 0, practice: true };
    state = settle(ac, Sim, run, state);
    return { run, state };
  }

  function inject(state, fail, rng) {
    state = JSON.parse(JSON.stringify(state));
    for (const [k, v] of Object.entries(fail)) state.fail[k] = v === "random" ? ((rng || Math.random)() < 0.5 ? "trip" : "dead") : v;
    return state;
  }

  const current = run => run.items[run.i] || null;

  // Move past conditional items that do not apply, and set up the world when a new section starts.
  function settle(ac, Sim, run, state) {
    while (run.i < run.items.length) {
      const it = run.items[run.i];
      const sec = run.sections[it.section];
      if (sec.start === run.i && run.i > 0 && !sec.entered && sec.kind === "normal" && run.spec.kind === "full") {
        state = Sim.applyWorld(ac, state, sec.preset);
      }
      sec.entered = true;
      if (it.if && !check(ac, Sim, it.if, state)) { run.res[run.i].na = true; run.i++; continue; }
      break;
    }
    if (run.i >= run.items.length && !(run.scn && run.scn.phase === "triggered")) run.done = true;
    return state;
  }

  function fire(ac, run, state, rng) {
    const scn = run.scn;
    state = inject(state, scn.def.fail, rng);
    scn.phase = "triggered";
    scn.tTrig = run.t;
    return state;
  }

  // The text that describes a failure. It waits, so the pilot can notice first; with no sound it does not wait.
  // The wait counts from the first sign of trouble: the failure itself, or the scenario's cueFrom check.
  const CUE_WAIT = 10, CUE_SHOW = 8;
  function cue(run, silent) {
    const scn = run.scn;
    if (!scn || scn.phase !== "triggered" || !scn.def.cue || scn.tSign == null) return "";
    if (scn.tTold == null && run.t - scn.tSign >= (silent ? 0 : CUE_WAIT)) scn.tTold = run.t;
    return scn.tTold != null && run.t - scn.tTold < CUE_SHOW ? scn.def.cue : "";
  }

  function miss(run, why) {
    const r = run.res[Math.min(run.i, run.items.length - 1)];
    if (r) r.misses.push({ t: run.t, why });
    return { level: "miss", text: why };
  }

  function complete(ac, Sim, run, state, rng) {
    run.res[run.i].done = true;
    run.i++;
    const scn = run.scn;
    if (scn && scn.phase === "armed" && scn.at != null) {
      const sec = run.sections[0];
      const doneInList = run.res.slice(sec.start, sec.start + run.items.length).filter(r => r.done || r.skipped).length;
      if (doneInList > scn.at) state = fire(ac, run, state, rng);
    }
    return settle(ac, Sim, run, state);
  }

  function describe(ac, a) {
    if (a.type === "set") { const d = ac.controls[a.control]; return `${d.label} to ${d.names ? d.names[a.to] : a.to}`; }
    if (a.type === "press") return `${ac.controls[a.control].label} pressed`;
    if (a.type === "verify") return `checked ${ac.instruments[a.target] || a.target}`;
    return a.type;
  }

  function act(ac, Sim, run, state, a, rng) {
    if (run.done) return { state, fb: null };
    const scn = run.scn;

    if (a.type === "declare") {
      if (!scn || scn.phase === "armed") return { state, fb: miss(run, "False alarm: nothing has failed (yet).") };
      if (scn.phase === "declared") return { state, fb: { level: "info", text: "Already working the emergency checklist." } };
      if (a.id !== scn.def.emergency) {
        const l = findList(ac, a.id);
        return { state, fb: miss(run, `Wrong checklist: ${l ? l.title : a.id}.`) };
      }
      scn.phase = "declared";
      scn.tDecl = run.t;
      for (let k = run.i; k < run.items.length; k++) run.res[k].abandoned = true;
      const list = findList(ac, a.id);
      run.sections.push({ listId: list.id, title: list.title, kind: "emergency", start: run.items.length, entered: true });
      const add = itemsOf(ac, list, run.sections.length - 1);
      run.items.push(...add);
      run.res.push(...add.map(() => ({ misses: [], done: false, skipped: false, na: false, abandoned: false })));
      run.i = run.sections[run.sections.length - 1].start;
      run.done = false;
      state = settle(ac, Sim, run, state);
      return { state, fb: { level: "ok", text: `Recognised in ${(scn.tDecl - scn.tTrig).toFixed(1)} s. Run the checklist.` } };
    }

    const it = current(run);
    if (a.type === "skip") {
      if (!it) return { state, fb: null };
      run.res[run.i].skipped = true;
      const fb = miss(run, `Skipped: ${it.say}.`);
      run.i++;
      state = settle(ac, Sim, run, state);
      return { state, fb };
    }
    if (a.type === "hint") { run.hints++; return { state, fb: null }; }

    if (a.type === "confirm") {
      if (!it) return { state, fb: { level: "info", text: "Nothing left to confirm." } };
      const exp = check(ac, Sim, it.expect, state);
      if (it.kind === "verify") return { state, fb: { level: "info", text: `Look at it: click the ${ac.instruments[it.target]}.` } };
      if (it.kind === "set" && state.c[it.control] !== it.to) return { state, fb: miss(run, `Not set: ${ac.controls[it.control].label} is ${ac.controls[it.control].names[state.c[it.control]]}.`) };
      if (it.kind === "press" && !it.expect) return { state, fb: miss(run, `Needs doing, not just confirming: ${it.say}.`) };
      if (!exp) return { state, fb: it.kind === "set" ? { level: "info", text: "Set, but not finished yet. Watch the panel." } : miss(run, `Not done yet: ${it.say}.`) };
      state = complete(ac, Sim, run, state, rng);
      return { state, fb: { level: "ok", text: "✓ " + it.say } };
    }

    // a real panel action: always happens, then gets judged
    const before = state;
    state = Sim.apply(ac, state, a);
    if (scn && scn.phase === "armed" && scn.def.trigger.onSet && a.type === "set") {
      const t = scn.def.trigger.onSet;
      if (a.control === t.control && a.to === t.to) state = fire(ac, run, state, rng);
    }
    if (!it) return { state, fb: { level: "info", text: "Checklist complete. Something on the panel needs your attention." } };

    if (it.targets && a.type === "set" && it.targets[a.control] === a.to) {
      if (!check(ac, Sim, it.expect, state)) return { state, fb: { level: "info", text: "Keep going." } };
      state = complete(ac, Sim, run, state, rng);
      return { state, fb: { level: "ok", text: "✓ " + it.say } };
    }
    const matches =
      (it.kind === "set" && a.type === "set" && a.control === it.control && a.to === it.to) ||
      (it.kind === "press" && a.type === "press" && a.control === it.control) ||
      (it.kind === "verify" && a.type === "verify" && a.target === it.target);
    if (!matches) {
      if (a.type === "set" && before.c[a.control] === a.to) return { state, fb: null };  // clicked a control already in that position
      return { state, fb: miss(run, `Not this step: ${describe(ac, a)}.`) };
    }
    if (!check(ac, Sim, it.expect, state)) {
      if (it.kind === "verify") return { state, fb: { level: "info", text: `${ac.instruments[it.target]}: not there yet. Wait and check again.` } };
      if (it.kind === "press" && !it.repeat) return { state, fb: miss(run, `${it.say}: that did not do it.`) };
      return { state, fb: { level: "info", text: "Keep going." } };
    }
    state = complete(ac, Sim, run, state, rng);
    return { state, fb: { level: "ok", text: "✓ " + it.say } };
  }

  function tick(ac, Sim, run, state, dt) {
    if (run.done) return state;
    run.t += dt;
    state = Sim.tick(state, dt);
    const scn = run.scn;
    if (scn && scn.phase === "triggered" && scn.tSign == null && check(ac, Sim, scn.def.cueFrom, state)) scn.tSign = scn.def.cueFrom ? run.t : scn.tTrig;
    return state;
  }

  // The action a perfect pilot would take now, or null to wait. Drives the tests and the hint.
  function ideal(ac, Sim, run, state) {
    const scn = run.scn;
    if (scn && scn.phase === "triggered") return { type: "declare", id: scn.def.emergency };
    const it = current(run);
    if (!it) return null;
    const ok = check(ac, Sim, it.expect, state);
    switch (it.kind) {
      case "set": return state.c[it.control] !== it.to ? { type: "set", control: it.control, to: it.to } : ok ? { type: "confirm" } : null;
      case "press": return it.expect && ok ? { type: "confirm" } : { type: "press", control: it.control };
      case "verify": return ok ? { type: "verify", target: it.target } : null;
      case "ack": {
        if (ok) return { type: "confirm" };
        const k = Object.keys(it.targets || {}).find(c => state.c[c] !== it.targets[c]);
        return k ? { type: "set", control: k, to: it.targets[k] } : null;
      }
    }
    return null;
  }

  function summary(run) {
    const counted = run.items.map((it, k) => ({ it, r: run.res[k] })).filter(x => !x.r.na && !x.r.abandoned);
    const missed = counted.filter(x => x.r.misses.length || x.r.skipped);
    const scn = run.scn;
    return {
      title: run.title, spec: run.spec, mode: run.mode, t: run.t,
      items: counted.length, missedItems: missed.length,
      misses: counted.reduce((n, x) => n + x.r.misses.length, 0),
      accuracy: counted.length ? (counted.length - missed.length) / counted.length : 1,
      hints: run.hints,
      recognition: scn && !scn.practice && scn.tDecl != null ? scn.tDecl - scn.tTrig : null,
      noticed: scn && !scn.practice && scn.tDecl != null ? scn.tTold == null : null,
      scenario: scn && !scn.practice ? scn.def.title : null,
      missedKeys: missed.map(x => ({ key: x.it.key, say: x.it.say, resp: x.it.resp, why: x.r.misses.map(m => m.why).concat(x.r.skipped ? ["skipped"] : []) }))
    };
  }

  // ---- save and resume (Full flight) ----
  // The signature covers everything a saved run depends on, so a save from older checklists is refused.
  const SAVE_V = 1;
  function signature(ac) {
    const src = JSON.stringify([ac.normal, ac.controls, ac.presets]);
    let h = 5381;
    for (let k = 0; k < src.length; k++) h = ((h * 33) ^ src.charCodeAt(k)) >>> 0;
    return `${SAVE_V}:${ac.id}:${h.toString(36)}`;
  }
  const snapshot = (ac, run, state) => JSON.parse(JSON.stringify({ sig: signature(ac), run, state }));
  function restore(ac, snap) {
    if (!snap || !snap.run || !snap.state || snap.run.done || snap.sig !== signature(ac)) return null;
    return JSON.parse(JSON.stringify({ run: snap.run, state: snap.state }));
  }

  const api = { cue, CUE_WAIT, snapshot, restore, create, act, tick, current, ideal, summary, describe, findList, check };
  if (typeof module === "object" && module.exports) module.exports = api; else root.Runner = api;
})(typeof self !== "undefined" ? self : this);
