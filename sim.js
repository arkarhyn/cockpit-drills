// A small, deliberately simple model of the aeroplane, so the panel reacts the way the
// checklist expects: power comes on, the engine starts and stops, gauges move, failures show.
// Not a flight model. Pure functions on a plain state object, so tests run it in Node.
(function (root) {
  "use strict";

  const clone = o => JSON.parse(JSON.stringify(o));
  const approach = (v, target, rate, dt) => v + Math.max(-rate * dt, Math.min(rate * dt, target - v));

  // ---- build a state from the aircraft's control defaults plus a named preset ----
  function initial(ac) {
    const c = {};
    for (const [id, d] of Object.entries(ac.controls)) if (d.type !== "button") c[id] = d.init;
    return {
      c,
      eng: { running: false, rpm: 0, oilP: 0, oilT: 60, crank: 0, primed: 0, sinceCatch: 0 },
      elec: { volts: 0, amps: 0 },
      fl: { air: false, ias: 0, alt: ac.fieldElev, vs: 0, hdg: 270, bug: 0 },
      ap: { on: false, fd: false, lat: "", vert: "", vsT: 0, flcT: 74 },
      com: { act: "121.900", stby: "124.250" },
      fuel: { l: 26, r: 26 },
      fail: { alt: null, engFire: null, engFail: null, elecFire: null },
      flags: {},
      groundElev: ac.fieldElev,
      t: 0
    };
  }
  function merge(dst, src) {
    for (const [k, v] of Object.entries(src || {})) {
      if (v && typeof v === "object" && !Array.isArray(v) && dst[k] && typeof dst[k] === "object") merge(dst[k], v);
      else dst[k] = v;
    }
    return dst;
  }
  function presetChain(ac, name) {
    const chain = [];
    for (let n = name; n; n = ac.presets[n].base) {
      if (!ac.presets[n]) throw new Error("unknown preset " + n);
      chain.unshift(ac.presets[n]);
    }
    return chain;
  }
  function fromPreset(ac, name) {
    const s = initial(ac);
    for (const p of presetChain(ac, name)) { merge(s.c, p.c); merge(s, p.world); }
    return tick(s, 0);
  }
  // The world part only (flight, engine, autopilot), keeping the pilot's switches: used between
  // the sections of a full flight, where the checklists, not the preset, set the controls.
  function applyWorld(ac, s, name) {
    s = clone(s);
    const w = {};
    for (const p of presetChain(ac, name)) merge(w, clone(p.world || {}));
    delete w.eng;  // the engine is whatever the pilot left it as
    merge(s, w);
    return tick(s, 0);
  }

  // ---- derived values ----
  const bat = s => s.c.battery === "on";
  const pfdOn = s => bat(s) || s.c.stbyBatt === "arm";
  const mfdOn = s => bat(s);
  const mapOn = s => bat(s) && s.c.avionics1 === "on";
  const apPower = s => bat(s) && s.c.avionics2 === "on";
  const xpdrPower = s => bat(s) && s.c.avionics2 === "on";
  const altOk = s => bat(s) && s.c.alternator === "on" && s.eng.rpm >= 950 && !s.fail.alt;
  const magsOn = s => ["right", "left", "both", "start"].includes(s.c.magnetos);
  const fuelFlowing = s => s.c.fuelShutoff === "on" && s.c.mixture !== "cutoff";
  const RPM = { idle: 700, quarter: 1000, "1800": 1800, "2300": 2300 };

  const BATT_VOLTS = 24.1, SAG = 0.18;  // volts, volts per second

  function annunciations(s) {
    const out = [];
    if (!pfdOn(s)) return out;
    if (s.eng.oilP < 20) out.push({ text: "OIL PRESSURE", level: "warn" });
    if (bat(s) && s.elec.volts < 24.5) out.push({ text: "LOW VOLTS", level: "warn" });
    if (s.fl.air && s.fl.ias < 50) out.push({ text: "STALL", level: "warn" });
    if (s.fuel.l < 5) out.push({ text: "LOW FUEL L", level: "caution" });
    if (s.fuel.r < 5) out.push({ text: "LOW FUEL R", level: "caution" });
    return out;
  }

  // ---- pilot actions ----
  // {type:'set', control, to} | {type:'press', control} | {type:'verify', target}
  function apply(ac, s, a) {
    s = clone(s);
    if (a.type === "set") {
      const prev = s.c[a.control];
      s.c[a.control] = a.to;
      if (a.control === "alternator" && a.to === "off" && s.fail.alt === "trip") s.fail.alt = null;  // cycling ALT resets a tripped field
      if (a.control === "magnetos" && a.to === "start" && prev !== "start") s.eng.crank = 0;
      if (a.control === "pitch" && s.ap.on) { s.ap.on = false; s.flags.apDisc = s.t; }  // hand flying
    } else if (a.type === "press") {
      press(s, a.control);
    }
    return tick(s, 0);
  }
  function press(s, id) {
    const ap = s.ap;
    switch (id) {
      case "hdgSync": s.fl.bug = s.fl.hdg; s.flags.bugSynced = true; return;
      case "comSwap": if (mapOn(s)) { [s.com.act, s.com.stby] = [s.com.stby, s.com.act]; s.flags.comSwapped = true; } return;
      case "baro": if (pfdOn(s)) s.flags.baroSet = true; return;
      case "controlsCheck": s.flags.controlsChecked = true; return;
    }
    if (!id.startsWith("ap") || !apPower(s)) return;
    const fdOn = () => { ap.fd = true; if (!ap.lat) ap.lat = "ROL"; if (!ap.vert) { ap.vert = "PIT"; } };
    switch (id) {
      case "apAp":
        if (ap.on) { ap.on = false; s.flags.apDisc = s.t; }
        else { ap.on = true; fdOn(); }
        return;
      case "apFd":
        if (ap.on) return;
        ap.fd = !ap.fd;
        if (!ap.fd) { ap.lat = ""; ap.vert = ""; } else fdOn();
        return;
      case "apHdg": fdOn(); ap.lat = ap.lat === "HDG" ? "ROL" : "HDG"; return;
      case "apNav": fdOn(); ap.lat = ap.lat === "GPS" ? "ROL" : "GPS"; return;
      case "apApr": fdOn(); ap.lat = ap.lat === "APR" ? "ROL" : "APR"; return;
      case "apAlt": fdOn(); ap.vert = "ALT"; ap.altT = Math.round(s.fl.alt / 10) * 10; return;
      case "apVs": fdOn(); ap.vert = "VS"; ap.vsT = Math.round(s.fl.vs / 100) * 100; return;
      case "apFlc": fdOn(); ap.vert = "FLC"; ap.flcT = Math.round(s.fl.ias) || 74; return;
      case "apNoseUp": if (ap.vert === "VS") ap.vsT += 100; else if (ap.vert === "FLC") ap.flcT -= 1; return;
      case "apNoseDn": if (ap.vert === "VS") ap.vsT -= 100; else if (ap.vert === "FLC") ap.flcT += 1; return;
    }
  }

  // ---- time ----
  function tick(s, dt) {
    s = dt ? clone(s) : s;
    s.t += dt;
    const c = s.c, e = s.eng, f = s.fail, fl = s.fl;

    // fuel starvation in flight clears once the pump is on with fuel flowing (the restart drill)
    if (f.engFail === "fuel" && c.fuelPump === "on" && fuelFlowing(s)) f.engFail = null;
    const fuelOk = fuelFlowing(s) && !f.engFail && (s.fuel.l + s.fuel.r) > 0;

    // priming: pump on, mixture rich, fuel on, engine stopped
    if (!e.running && bat(s) && c.fuelPump === "on" && c.mixture === "rich" && c.fuelShutoff === "on") e.primed = Math.min(10, e.primed + dt);

    if (!e.running) {
      const cranking = c.magnetos === "start" && bat(s);
      if (cranking) {
        e.crank += dt;
        e.rpm = approach(e.rpm, 180, 400, dt);
        const fuelForStart = c.fuelShutoff === "on" && !f.engFail && (c.mixture === "rich" || e.primed >= 2);
        if (fuelForStart && !f.engFire && e.crank >= 1) {
          e.running = true; e.sinceCatch = 0; e.rpm = 900;
          c.magnetos = "both";  // the key springs back from START
        }
      } else if (fl.air && fuelOk && magsOn(s) && !f.engFail && e.rpm > 300) {
        e.running = true; e.sinceCatch = 10;  // windmilling restart
      } else {
        e.rpm = approach(e.rpm, fl.air && fl.ias > 55 && f.engFail !== "mech" ? 900 : 0, 900, dt);
      }
    } else {
      e.sinceCatch += dt;
      // mixture can sit at cutoff for a few seconds on primed fuel right after a start
      const starving = c.mixture === "cutoff" ? e.sinceCatch > 4 : !fuelOk;
      if (!magsOn(s) || starving || f.engFail) {
        e.running = false;
      } else {
        let target = c.throttle === "full" ? (fl.air ? 2500 : 2350) : RPM[c.throttle];
        if (c.magnetos === "left") target -= 100;
        if (c.magnetos === "right") target -= 120;
        if (c.mixture === "cutoff") target = 900;
        if (c.mixture === "lean" && !fl.air && c.throttle === "full") target -= 150;
        e.rpm = approach(e.rpm, target, 1500, dt);
      }
    }
    e.oilP = approach(e.oilP, e.running ? 60 : 0, e.running ? 12 : 30, dt);
    e.oilT = approach(e.oilT, e.running ? (e.rpm > 2000 ? 185 : 150) : 60, 1, dt);

    // electrical
    if (altOk(s)) { s.elec.volts = 28.1; s.elec.amps = e.sinceCatch < 60 ? 8 : 3; }
    else if (bat(s)) {
      // A failed alternator shows on the ammeter at once; the volts sag for about 20 s before LOW VOLTS.
      // Switching ALT off takes the last of its voltage away.
      const sagging = f.alt && c.alternator === "on" && s.elec.volts > BATT_VOLTS;
      s.elec.volts = sagging ? Math.max(BATT_VOLTS, s.elec.volts - SAG * dt) : BATT_VOLTS;
      const loads = ["avionics1", "avionics2", "land", "taxi", "nav", "strobe", "beacon", "pitotHeat", "fuelPump"].filter(k => c[k] === "on").length;
      s.elec.amps = -(4 + loads * 2);
    } else { s.elec.volts = 0; s.elec.amps = 0; }
    if (!apPower(s) && s.ap.on) { s.ap.on = false; s.flags.apDisc = s.t; }
    if (!apPower(s)) { s.ap.fd = false; s.ap.lat = ""; s.ap.vert = ""; }

    // fires
    if (f.elecFire === "burning" && !bat(s) && c.alternator === "off" && c.stbyBatt !== "arm") f.elecFire = "out";
    if (f.engFire === "burning" && c.mixture === "cutoff" && c.fuelShutoff === "off") f.engFire = "out";

    // flight: just enough for the numbers on the PFD to make sense
    if (fl.air) {
      const power = e.running ? e.rpm : 0;
      const climbRate = power >= 2400 ? 700 : power >= 2200 ? 300 : power >= 1700 ? -300 : -700;
      const ap = s.ap;
      let vs, iasT;
      if (ap.on && ap.vert === "ALT") { vs = 0; iasT = power >= 2400 ? 118 : power >= 2200 ? 108 : power >= 1700 ? 90 : 55; }
      else if (ap.on && ap.vert === "VS") { vs = ap.vsT; iasT = power >= 2200 ? 110 + (-vs / 100) : power >= 1700 ? 95 - vs / 50 : 60 - vs / 50; }
      else if (ap.on && ap.vert === "FLC") { vs = climbRate; iasT = ap.flcT; }
      else if (ap.on) { vs = fl.vs; iasT = fl.ias; }
      else {
        const p = c.pitch;
        if (p === "climb") { vs = power ? climbRate : -900; iasT = power ? 74 : 50; }
        else if (p === "glide") { vs = -700; iasT = 68; }
        else if (p === "approach") { vs = -500; iasT = 65; }
        else { vs = power >= 2200 ? 0 : power ? -300 : -800; iasT = power >= 2200 ? 108 : power ? 90 : 55; }
      }
      if (!e.running && (ap.on || c.pitch === "climb" || c.pitch === "cruise")) iasT = 45;  // holding altitude with no power
      fl.vs = Math.round(approach(fl.vs, Math.max(-1500, Math.min(1200, vs)), 600, dt));
      fl.ias = approach(fl.ias, Math.max(40, Math.min(150, iasT)), 3, dt);
      fl.alt += fl.vs / 60 * dt;
      if (ap.on && (ap.vert === "VS" || ap.vert === "FLC") && /^\d+$/.test(c.altSel)) {
        const sel = +c.altSel;
        if ((fl.vs > 0 && fl.alt >= sel) || (fl.vs < 0 && fl.alt <= sel)) { ap.vert = "ALT"; fl.alt = sel; fl.vs = 0; }
      }
      if (ap.on && ap.lat === "HDG") {
        const d = ((fl.bug - fl.hdg + 540) % 360) - 180;
        fl.hdg = (fl.hdg + Math.max(-3 * dt, Math.min(3 * dt, d)) + 360) % 360;
      }
      if (fl.alt <= s.groundElev) { fl.alt = s.groundElev; fl.air = false; fl.vs = 0; fl.ias = 0; s.flags.landed = true; }
    }
    if (e.running) {
      const ffw = e.rpm / 2500 * (c.mixture === "lean" ? 8.5 : 11) / 3600 * dt;  // gal per second
      const tanks = c.fuelSelector === "both" ? ["l", "r"] : [c.fuelSelector === "left" ? "l" : "r"];
      for (const k of tanks) s.fuel[k] = Math.max(0, s.fuel[k] - ffw / tanks.length);
    }
    return s;
  }

  const fuelFlow = s => s.eng.running ? Math.round(s.eng.rpm / 2500 * (s.c.mixture === "lean" ? 8.5 : 11) * 10) / 10 : 0;

  const api = { initial, fromPreset, applyWorld, apply, tick, annunciations, pfdOn, mfdOn, mapOn, apPower, xpdrPower, altOk, fuelFlow, clone, BATT_VOLTS };
  if (typeof module === "object" && module.exports) module.exports = api; else root.Sim = api;
})(typeof self !== "undefined" ? self : this);
