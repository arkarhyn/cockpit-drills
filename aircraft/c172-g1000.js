// Cessna 172S with the G1000 NXi and GFC 700, as flown in MSFS 2024.
// Procedures are written in this project's own words from the usual C172S checklist flow.
// Items marked num:true hold a number worth checking against the in-sim checklist.
// To add a plane: copy this file, change the controls, presets, lists and panel, add a <script> tag.
(function (root) {
  "use strict";
  const S = (control, to, say, resp, x) => ({ kind: "set", control, to, say, resp, ...x });
  const P = (control, say, resp, x) => ({ kind: "press", control, say, resp, ...x });
  const V = (target, say, resp, expect, x) => ({ kind: "verify", target, say, resp, expect, ...x });
  const A = (say, resp, x) => ({ kind: "ack", say, resp, ...x });
  const toggle = (label, x) => ({ type: "toggle", states: ["off", "on"], names: { off: "OFF", on: "ON" }, init: "off", label, ...x });
  const button = (label, x) => ({ type: "button", label, ...x });
  // For an item that covers several switches: each listed switch may be set while it is current.
  const offAll = ids => Object.fromEntries(ids.map(k => [k, "off"]));

  const ac = {
    id: "c172-g1000",
    name: "Cessna 172S, G1000 NXi",
    short: "C172 G1000",
    fieldElev: 500,

    controls: {
      stbyBatt: { type: "select", label: "STBY BATT", states: ["arm", "off", "test"], names: { arm: "ARM", off: "OFF", test: "TEST" }, init: "off" },
      battery: toggle("MASTER BAT", { style: "red" }),
      alternator: toggle("MASTER ALT", { style: "red" }),
      avionics1: toggle("AVIONICS BUS 1"),
      avionics2: toggle("AVIONICS BUS 2"),
      beacon: toggle("BEACON"),
      land: toggle("LAND"),
      taxi: toggle("TAXI"),
      nav: toggle("NAV"),
      strobe: toggle("STROBE"),
      pitotHeat: toggle("PITOT HEAT"),
      fuelPump: toggle("FUEL PUMP"),
      magnetos: { type: "select", label: "MAGNETOS / START", states: ["off", "right", "left", "both", "start"], names: { off: "OFF", right: "R", left: "L", both: "BOTH", start: "START" }, init: "off" },
      throttle: { type: "lever", label: "THROTTLE", states: ["idle", "quarter", "1800", "2300", "full"], names: { idle: "IDLE", quarter: "¼ IN (~1000)", "1800": "1800", "2300": "2300", full: "FULL" }, init: "idle" },
      mixture: { type: "lever", label: "MIXTURE", style: "red", states: ["cutoff", "lean", "rich"], names: { cutoff: "IDLE CUTOFF", lean: "LEAN", rich: "RICH" }, init: "cutoff" },
      fuelSelector: { type: "select", label: "FUEL SELECTOR", states: ["left", "both", "right"], names: { left: "LEFT", both: "BOTH", right: "RIGHT" }, init: "both" },
      fuelShutoff: { type: "select", label: "FUEL SHUTOFF", style: "red", states: ["on", "off"], names: { on: "ON (in)", off: "OFF (out)" }, init: "on" },
      flaps: { type: "select", label: "FLAPS", states: ["0", "10", "20", "30"], names: { 0: "0°", 10: "10°", 20: "20°", 30: "30°" }, init: "0" },
      trim: { type: "select", label: "ELEVATOR TRIM", states: ["dn", "to", "up"], names: { dn: "NOSE DN", to: "TAKEOFF", up: "NOSE UP" }, init: "to" },
      parkingBrake: { type: "select", label: "PARKING BRAKE", states: ["off", "set"], names: { off: "OFF", set: "SET" }, init: "set" },
      doors: { type: "select", label: "DOORS", states: ["open", "closed"], names: { open: "OPEN", closed: "CLOSED" }, init: "open" },
      belts: { type: "select", label: "SEATS & BELTS", states: ["off", "on"], names: { off: "LOOSE", on: "SECURE" }, init: "off" },
      vents: { type: "select", label: "CABIN AIR / HEAT", states: ["open", "closed"], names: { open: "OPEN", closed: "CLOSED" }, init: "open" },
      pitch: { type: "select", label: "PITCH FOR", states: ["climb", "cruise", "glide", "approach"], names: { climb: "Vy 74", cruise: "CRUISE", glide: "GLIDE 68", approach: "APPR 65" }, init: "cruise" },
      controlsCheck: button("FLIGHT CONTROLS"),
      apAp: button("AP"), apFd: button("FD"), apHdg: button("HDG"), apAlt: button("ALT"), apNav: button("NAV"),
      apVs: button("VS"), apFlc: button("FLC"), apApr: button("APR"), apNoseUp: button("NOSE UP"), apNoseDn: button("NOSE DN"),
      hdgSync: button("HDG ⟲ PUSH"),
      altSel: { type: "select", label: "ALT SEL", states: ["none", "1500", "3000", "4500", "6500"], names: { none: "-----", 1500: "1500", 3000: "3000", 4500: "4500", 6500: "6500" }, init: "none" },
      xpdr: { type: "select", label: "XPDR", states: ["stby", "on", "alt"], names: { stby: "STBY", on: "ON", alt: "ALT" }, init: "stby" },
      comSwap: button("COM ⇄"),
      baro: button("BARO")
    },

    instruments: {
      ias: "Airspeed", alt: "Altimeter", att: "Attitude / PFD", fma: "Autopilot mode strip", annun: "Annunciations",
      hsi: "Heading", rpm: "RPM", ff: "Fuel flow", oilP: "Oil pressure", oilT: "Oil temperature",
      fuelQty: "Fuel quantity", volts: "Volts", amps: "Amps", stbyLight: "STBY BATT test light"
    },

    // Tests on the state, named so checklist items can point at them.
    checks: {
      pfdOn: (s, h) => h.pfdOn(s),
      stbyTest: s => s.c.stbyBatt === "test",
      oilGreen: s => s.eng.running && s.eng.oilP >= 25,
      oilTempGreen: s => s.eng.oilT >= 100,
      charging: s => s.elec.amps > 0,
      fuelOk: s => s.fuel.l > 5 && s.fuel.r > 5,
      noAnnun: (s, h) => h.annunciations(s).length === 0,
      engineStopped: s => !s.eng.running,
      magDropOk: s => s.eng.running && s.eng.rpm >= 1640 && s.eng.rpm <= 1760,
      apOff: s => !s.ap.on,
      apClimb: s => s.ap.on && s.ap.lat === "HDG" && s.ap.vert === "FLC",
      altCaptured: s => s.ap.on && s.ap.vert === "ALT",
      vsDown: s => s.ap.on && s.ap.vert === "VS" && s.ap.vsT <= -500,
      vsMode: s => s.ap.vert === "VS",
      lowVoltsOn: (s, h) => h.annunciations(s).some(a => a.text === "LOW VOLTS"),
      lowVoltsOff: (s, h) => !h.annunciations(s).some(a => a.text === "LOW VOLTS"),
      elecEquipOff: s => ["avionics1", "avionics2", "land", "taxi", "nav", "strobe", "beacon", "pitotHeat", "fuelPump"].every(k => s.c[k] === "off"),
      allButMagsOff: s => ["battery", "alternator", "avionics1", "avionics2", "land", "taxi", "nav", "strobe", "beacon", "pitotHeat", "fuelPump"].every(k => s.c[k] === "off") && s.c.stbyBatt !== "arm",
      lightsOffForEmer: s => ["land", "taxi", "pitotHeat"].every(k => s.c[k] === "off"),
      fireOut: s => s.fail.engFire !== "burning" && s.fail.elecFire !== "burning",
      engineRunning: s => s.eng.running
    },

    // Starting points, each built on its base. c = switches and levers; world = engine, flight, autopilot.
    presets: {
      coldDark: { c: {} },
      startReady: { base: "coldDark", c: { belts: "on", doors: "closed" } },
      running: {
        base: "startReady",
        c: { stbyBatt: "arm", battery: "on", alternator: "on", beacon: "on", nav: "on", mixture: "rich", throttle: "quarter", magnetos: "both" },
        world: { eng: { running: true, rpm: 1000, oilP: 60, oilT: 100, sinceCatch: 120 } }
      },
      runupReady: { base: "running", c: { avionics1: "on", avionics2: "on", taxi: "on", parkingBrake: "off", trim: "up" }, world: { eng: { oilT: 150 }, flags: { baroSet: true, comSwapped: true } } },
      holdShort: { base: "runupReady", c: { parkingBrake: "set", trim: "to", altSel: "4500" }, world: { flags: { controlsChecked: true } } },
      initialClimb: {
        base: "holdShort",
        c: { parkingBrake: "off", strobe: "on", land: "on", taxi: "off", xpdr: "alt", throttle: "full", flaps: "10", pitch: "climb" },
        world: { eng: { rpm: 2500, oilT: 180 }, fl: { air: true, ias: 74, alt: 1500, vs: 700, hdg: 270, bug: 270 } }
      },
      levelOff: {
        base: "initialClimb",
        c: { flaps: "0", pitch: "cruise" },
        world: { fl: { air: true, ias: 115, alt: 4500, vs: 0 }, ap: { on: true, fd: true, lat: "HDG", vert: "ALT" } }
      },
      cruise: { base: "levelOff", c: { throttle: "2300", mixture: "lean" }, world: { eng: { rpm: 2300 }, fl: { ias: 108 } } },
      pattern: {
        base: "cruise",
        c: { throttle: "1800", mixture: "rich", altSel: "1500", land: "off" },
        world: { eng: { rpm: 1800 }, fl: { alt: 1500, ias: 90, hdg: 90, bug: 90 }, ap: { on: true, fd: true, lat: "HDG", vert: "ALT" } }
      },
      rollout: {
        base: "pattern",
        c: { flaps: "30", throttle: "idle", land: "on", pitch: "approach" },
        world: { eng: { rpm: 700 }, fl: { air: false, ias: 15, alt: 500, vs: 0 }, ap: { on: false, fd: false, lat: "", vert: "" } }
      },
      parked: { base: "rollout", c: { flaps: "0", strobe: "off", land: "off", taxi: "on", xpdr: "stby", throttle: "quarter", parkingBrake: "off" }, world: { eng: { rpm: 1000 }, fl: { ias: 0 } } },
      fireOnStart: { base: "startReady", c: { stbyBatt: "arm", battery: "on", beacon: "on", throttle: "quarter", magnetos: "start" } }
    },

    // Normal procedures, in flight order.
    normal: [
      { id: "before-start", title: "Before engine start", preset: "coldDark", items: [
        A("Preflight inspection", "COMPLETE"),
        A("Passenger briefing", "COMPLETE"),
        S("belts", "on", "Seats, belts, harnesses", "ADJUSTED & LOCKED"),
        S("doors", "closed", "Cabin doors", "CLOSED & LOCKED"),
        S("parkingBrake", "set", "Brakes", "TEST & SET"),
        A("Circuit breakers", "CHECK IN"),
        A("Electrical equipment", "OFF", { expect: "elecEquipOff", targets: offAll(["land", "taxi", "nav", "strobe", "beacon", "pitotHeat", "fuelPump"]) }),
        S("avionics1", "off", "Avionics BUS 1", "OFF"),
        S("avionics2", "off", "Avionics BUS 2", "OFF"),
        S("fuelSelector", "both", "Fuel selector", "BOTH"),
        S("fuelShutoff", "on", "Fuel shutoff valve", "ON (push full in)")
      ] },
      { id: "start", title: "Engine start", preset: "startReady", items: [
        S("throttle", "quarter", "Throttle", "OPEN ¼ INCH"),
        S("mixture", "cutoff", "Mixture", "IDLE CUTOFF"),
        S("stbyBatt", "test", "STBY BATT switch", "TEST (hold 10 sec)", { num: true }),
        V("stbyLight", "STBY BATT test light", "ON", "stbyTest"),
        S("stbyBatt", "arm", "STBY BATT switch", "ARM"),
        V("att", "PFD", "ON, check", "pfdOn"),
        S("battery", "on", "Master switch BAT", "ON"),
        S("alternator", "on", "Master switch ALT", "ON"),
        S("beacon", "on", "Beacon", "ON"),
        S("fuelPump", "on", "Fuel pump", "ON"),
        S("mixture", "rich", "Mixture", "RICH (3 to 5 sec to prime)", { num: true }),
        S("mixture", "cutoff", "Mixture", "IDLE CUTOFF (after priming)"),
        S("fuelPump", "off", "Fuel pump", "OFF"),
        A("Propeller area", "CLEAR"),
        S("magnetos", "start", "Magnetos", "START (release when engine starts)"),
        S("mixture", "rich", "Mixture", "ADVANCE SMOOTHLY TO RICH"),
        V("oilP", "Oil pressure", "GREEN within 30 sec", "oilGreen", { num: true }),
        V("amps", "Ammeter", "CHARGING (+)", "charging"),
        S("nav", "on", "Navigation lights", "ON")
      ] },
      { id: "before-taxi", title: "Before taxi", preset: "running", items: [
        S("avionics1", "on", "Avionics BUS 1", "ON"),
        S("avionics2", "on", "Avionics BUS 2", "ON"),
        S("flaps", "0", "Flaps", "UP (0°)"),
        P("comSwap", "COM1", "TUNE ATIS / GROUND, SWAP"),
        P("baro", "Altimeter", "SET"),
        S("taxi", "on", "Taxi light", "ON"),
        S("parkingBrake", "off", "Parking brake", "RELEASE"),
        A("Brakes", "CHECK while rolling")
      ] },
      { id: "runup", title: "Run-up", preset: "runupReady", items: [
        S("parkingBrake", "set", "Parking brake", "SET"),
        S("belts", "on", "Seats, belts", "SECURE"),
        S("doors", "closed", "Cabin doors", "CLOSED & LOCKED"),
        P("controlsCheck", "Flight controls", "FREE & CORRECT"),
        V("att", "Flight instruments (PFD)", "CHECK", "pfdOn"),
        P("baro", "Altimeter", "SET"),
        S("altSel", "4500", "ALT SEL", "SET (4500)"),
        V("fuelQty", "Fuel quantity", "CHECK", "fuelOk"),
        S("mixture", "rich", "Mixture", "RICH"),
        S("fuelSelector", "both", "Fuel selector", "BOTH"),
        S("trim", "to", "Elevator trim", "TAKEOFF"),
        S("throttle", "1800", "Throttle", "1800 RPM", { num: true }),
        S("magnetos", "right", "Magnetos", "RIGHT"),
        V("rpm", "RPM drop", "150 MAX", "magDropOk", { num: true }),
        S("magnetos", "both", "Magnetos", "BOTH (after RIGHT check)"),
        S("magnetos", "left", "Magnetos", "LEFT"),
        V("rpm", "RPM drop", "150 MAX, within 50 of RIGHT", "magDropOk", { num: true }),
        S("magnetos", "both", "Magnetos", "BOTH (after LEFT check)"),
        V("oilT", "Engine instruments", "GREEN", "oilTempGreen"),
        V("amps", "Ammeter", "CHARGING", "charging"),
        V("annun", "Annunciations", "NONE", "noAnnun"),
        S("throttle", "idle", "Throttle", "CHECK IDLE"),
        S("throttle", "quarter", "Throttle", "1000 RPM OR LESS"),
        V("fma", "Autopilot", "OFF", "apOff")
      ] },
      { id: "before-takeoff", title: "Before takeoff", preset: "holdShort", items: [
        S("doors", "closed", "Doors and windows", "CLOSED & LATCHED"),
        S("flaps", "0", "Flaps", "0° to 10° (0° normal)"),
        S("trim", "to", "Elevator trim", "TAKEOFF"),
        S("strobe", "on", "Strobe lights", "ON"),
        S("land", "on", "Landing light", "ON"),
        S("taxi", "off", "Taxi light", "OFF"),
        S("xpdr", "alt", "Transponder", "ALT"),
        S("mixture", "rich", "Mixture", "RICH (below 3000 ft density altitude)", { num: true }),
        P("hdgSync", "Heading bug", "SYNC to runway"),
        S("parkingBrake", "off", "Parking brake", "RELEASE")
      ] },
      { id: "climb", title: "After takeoff & climb", preset: "initialClimb", items: [
        S("pitch", "climb", "Airspeed", "Vy 74 KIAS", { num: true }),
        S("flaps", "0", "Flaps", "UP (above 60 KIAS, clear of obstacles)", { num: true }),
        S("throttle", "full", "Throttle", "FULL"),
        S("mixture", "rich", "Mixture", "RICH (lean above 3000 ft)"),
        P("hdgSync", "Heading bug", "SYNC (push HDG knob)"),
        P("apHdg", "HDG mode", "PRESS"),
        S("altSel", "4500", "ALT SEL", "4500"),
        P("apFlc", "FLC mode", "PRESS (holds current speed)"),
        P("apAp", "Autopilot", "ENGAGE", { expect: "apClimb" }),
        V("fma", "Mode strip", "HDG | AP | FLC, ALTS armed", "apClimb")
      ] },
      { id: "cruise", title: "Cruise", preset: "levelOff", items: [
        V("fma", "Mode strip", "ALT captured", "altCaptured"),
        S("throttle", "2300", "Power", "2300 RPM", { num: true }),
        S("mixture", "lean", "Mixture", "LEAN for cruise"),
        V("fuelQty", "Fuel quantity", "CHECK", "fuelOk"),
        V("oilP", "Engine instruments", "GREEN", "oilGreen"),
        V("annun", "Annunciations", "NONE", "noAnnun"),
        S("fuelSelector", "both", "Fuel selector", "BOTH")
      ] },
      { id: "descent", title: "Descent", preset: "cruise", items: [
        P("baro", "Altimeter", "SET (destination)"),
        S("altSel", "3000", "ALT SEL", "3000"),
        P("apVs", "VS mode", "PRESS", { expect: "vsMode" }),
        P("apNoseDn", "NOSE DN", "TO -500 FPM", { expect: "vsDown", repeat: true, num: true }),
        S("throttle", "1800", "Power", "AS REQUIRED (about 1800)", { num: true }),
        S("mixture", "rich", "Mixture", "ENRICH as you descend"),
        S("fuelSelector", "both", "Fuel selector", "BOTH"),
        V("fma", "Mode strip", "VS, ALTS armed", "vsDown")
      ] },
      { id: "before-landing", title: "Before landing", preset: "pattern", items: [
        S("belts", "on", "Seats, belts", "SECURE"),
        P("apAp", "Autopilot", "DISCONNECT", { expect: "apOff" }),
        S("pitch", "approach", "Hand flying", "PITCH FOR 65 KIAS on final", { num: true }),
        S("fuelSelector", "both", "Fuel selector", "BOTH"),
        S("mixture", "rich", "Mixture", "RICH"),
        S("land", "on", "Landing light", "ON"),
        S("flaps", "10", "Flaps", "10° (abeam the numbers)"),
        S("flaps", "20", "Flaps", "20° (base)"),
        S("flaps", "30", "Flaps", "30° (final, as required)")
      ] },
      { id: "after-landing", title: "After landing", preset: "rollout", items: [
        S("flaps", "0", "Flaps", "UP"),
        S("strobe", "off", "Strobe lights", "OFF"),
        S("land", "off", "Landing light", "OFF"),
        S("taxi", "on", "Taxi light", "ON"),
        S("xpdr", "stby", "Transponder", "STBY (or per local practice)"),
        S("pitotHeat", "off", "Pitot heat", "OFF")
      ] },
      { id: "shutdown", title: "Shutdown & securing", preset: "parked", items: [
        S("parkingBrake", "set", "Parking brake", "SET"),
        S("throttle", "idle", "Throttle", "IDLE"),
        S("taxi", "off", "Taxi light", "OFF"),
        S("avionics1", "off", "Avionics BUS 1", "OFF"),
        S("avionics2", "off", "Avionics BUS 2", "OFF"),
        S("mixture", "cutoff", "Mixture", "IDLE CUTOFF (pull full out)"),
        V("rpm", "Engine", "STOPPED", "engineStopped"),
        S("magnetos", "off", "Magnetos", "OFF"),
        S("nav", "off", "Navigation lights", "OFF"),
        S("beacon", "off", "Beacon", "OFF"),
        S("alternator", "off", "Master switch ALT", "OFF"),
        S("battery", "off", "Master switch BAT", "OFF"),
        S("stbyBatt", "off", "STBY BATT switch", "OFF"),
        A("Control lock", "INSTALL"),
        S("fuelSelector", "left", "Fuel selector", "LEFT or RIGHT (stops cross-feeding)")
      ] }
    ],

    // Emergency procedures. memory:true items are the ones flown before the book comes out.
    emergency: [
      { id: "emer-fire-start", title: "Engine fire during start", practice: { preset: "fireOnStart", fail: { engFire: "burning" } }, items: [
        S("magnetos", "start", "Magnetos", "START, keep cranking", { memory: true }),
        S("throttle", "full", "Throttle", "FULL", { memory: true }),
        S("mixture", "cutoff", "Mixture", "IDLE CUTOFF", { memory: true }),
        S("fuelShutoff", "off", "Fuel shutoff valve", "OFF (pull full out)"),
        S("fuelPump", "off", "Fuel pump", "OFF"),
        S("magnetos", "off", "Magnetos", "OFF"),
        S("stbyBatt", "off", "STBY BATT switch", "OFF"),
        S("alternator", "off", "Master switch ALT", "OFF"),
        S("battery", "off", "Master switch BAT", "OFF"),
        S("parkingBrake", "off", "Parking brake", "RELEASE"),
        A("Fire extinguisher", "OBTAIN, EVACUATE, EXTINGUISH", { expect: "fireOut" })
      ] },
      { id: "emer-eng-takeoff", title: "Engine failure right after takeoff", practice: { preset: "initialClimb", fail: { engFail: "mech" } }, items: [
        S("pitch", "glide", "Airspeed", "70 KIAS flaps up / 65 flaps down", { memory: true, num: true }),
        S("mixture", "cutoff", "Mixture", "IDLE CUTOFF"),
        S("fuelShutoff", "off", "Fuel shutoff valve", "OFF (pull full out)"),
        S("magnetos", "off", "Magnetos", "OFF"),
        S("flaps", "30", "Flaps", "AS REQUIRED (30° recommended)"),
        S("stbyBatt", "off", "STBY BATT switch", "OFF"),
        S("alternator", "off", "Master switch ALT", "OFF"),
        S("battery", "off", "Master switch BAT", "OFF"),
        S("doors", "open", "Cabin door", "UNLATCH"),
        A("Land", "STRAIGHT AHEAD")
      ] },
      { id: "emer-eng-flight", title: "Engine failure in flight (restart)", practice: { preset: "cruise", fail: { engFail: "fuel" } }, items: [
        S("pitch", "glide", "Airspeed", "68 KIAS (best glide)", { memory: true, num: true }),
        S("fuelShutoff", "on", "Fuel shutoff valve", "ON (push full in)", { memory: true }),
        S("fuelSelector", "both", "Fuel selector", "BOTH", { memory: true }),
        S("fuelPump", "on", "Fuel pump", "ON", { memory: true }),
        S("mixture", "rich", "Mixture", "RICH (if restart has not occurred)", { memory: true }),
        S("magnetos", "both", "Magnetos", "BOTH (START if propeller stopped)", { memory: true }),
        V("rpm", "Engine", "RESTARTED", "engineRunning"),
        S("fuelPump", "off", "Fuel pump", "OFF once running smoothly"),
        A("Land", "AS SOON AS PRACTICAL")
      ] },
      { id: "emer-elec-fire", title: "Electrical fire in flight", practice: { preset: "cruise", fail: { elecFire: "burning" } }, items: [
        S("stbyBatt", "off", "STBY BATT switch", "OFF", { memory: true }),
        S("alternator", "off", "Master switch ALT", "OFF", { memory: true }),
        S("battery", "off", "Master switch BAT", "OFF", { memory: true }),
        S("vents", "closed", "Cabin air / heat", "CLOSED (avoid drafts)"),
        A("Fire extinguisher", "ACTIVATE"),
        S("avionics1", "off", "Avionics BUS 1", "OFF"),
        S("avionics2", "off", "Avionics BUS 2", "OFF"),
        A("All other switches (not magnetos)", "OFF", { expect: "allButMagsOff", targets: offAll(["land", "taxi", "nav", "strobe", "beacon", "pitotHeat", "fuelPump"]) }),
        S("vents", "open", "Vents", "OPEN once the fire is out", { expect: "fireOut" }),
        A("Land", "AS SOON AS POSSIBLE")
      ] },
      { id: "emer-low-volts", title: "Low volts (alternator failure)", practice: { preset: "cruise", fail: { alt: "random" } }, items: [
        S("avionics1", "off", "Avionics BUS 1", "OFF"),
        S("avionics2", "off", "Avionics BUS 2", "OFF"),
        A("ALT FIELD circuit breaker", "CHECK IN"),
        S("alternator", "off", "Master switch ALT", "OFF"),
        S("alternator", "on", "Master switch ALT", "ON"),
        V("annun", "LOW VOLTS annunciation", "CHECK", null),
        S("avionics1", "on", "If LOW VOLTS is out: Avionics BUS 1", "ON", { if: "lowVoltsOff" }),
        S("avionics2", "on", "If LOW VOLTS is out: Avionics BUS 2", "ON", { if: "lowVoltsOff" }),
        V("amps", "If LOW VOLTS is out: Ammeter", "CHARGING", "charging", { if: "lowVoltsOff" }),
        S("alternator", "off", "If LOW VOLTS stays: Master ALT", "OFF", { if: "lowVoltsOn" }),
        A("If LOW VOLTS stays: Landing/taxi lights, pitot heat", "OFF (shed load)", { if: "lowVoltsOn", expect: "lightsOffForEmer", targets: offAll(["land", "taxi", "pitotHeat"]) }),
        A("If LOW VOLTS stays: Land", "AS SOON AS PRACTICAL", { if: "lowVoltsOn" })
      ] }
    ],

    // Drills: a normal checklist with a failure hidden in it.
    scenarios: [
      { id: "drill-fire-start", title: "Engine fire on start", during: "start", trigger: { onSet: { control: "magnetos", to: "start" } },
        fail: { engFire: "burning" }, emergency: "emer-fire-start",
        cue: "Flames and smoke from under the cowling while cranking.", clearedCue: "Fire is out." },
      { id: "drill-eng-takeoff", title: "Engine failure after takeoff", during: "climb", trigger: { afterItem: [0, 3] },
        fail: { engFail: "mech" }, emergency: "emer-eng-takeoff",
        cue: "A loud bang, then the engine goes quiet." },
      { id: "drill-eng-flight", title: "Engine failure in cruise", during: "cruise", trigger: { afterItem: [1, 5] },
        fail: { engFail: "fuel" }, emergency: "emer-eng-flight",
        cue: "The engine coughs, then goes quiet." },
      { id: "drill-elec-fire", title: "Electrical fire", during: "cruise", trigger: { afterItem: [1, 5] },
        fail: { elecFire: "burning" }, emergency: "emer-elec-fire",
        cue: "A smell of burning insulation; thin smoke from behind the panel.", clearedCue: "The smoke is clearing." },
      { id: "drill-low-volts", title: "Alternator failure", during: "cruise", trigger: { afterItem: [1, 5] },
        fail: { alt: "random" }, emergency: "emer-low-volts",
        cue: "LOW VOLTS is on and the battery is discharging.", cueFrom: "lowVoltsOn" }
    ],

    // Panel layout for panel.js. Displays are drawn as a G1000 pair; rows hold the switches and levers.
    panel: {
      displays: "g1000",
      apColumn: ["apAp", "apFd", "apHdg", "apAlt", "apNav", "apVs", "apFlc", "apApr", "apNoseUp", "apNoseDn"],
      apKnobs: ["hdgSync", "altSel"],
      rows: [
        [
          { title: "Electrical", ctls: ["stbyBatt", "battery", "alternator", "avionics1", "avionics2"] },
          { title: "Lights & pump", ctls: ["beacon", "land", "taxi", "nav", "strobe", "pitotHeat", "fuelPump"] }
        ],
        [
          { title: "Ignition", ctls: ["magnetos"] },
          { title: "Engine", ctls: ["throttle", "mixture"] },
          { title: "Fuel", ctls: ["fuelSelector", "fuelShutoff"] },
          { title: "Brake", ctls: ["parkingBrake"] }
        ],
        [
          { title: "Flaps & trim", ctls: ["flaps", "trim"] },
          { title: "Cabin", ctls: ["doors", "belts", "vents"] },
          { title: "Hand flying", ctls: ["controlsCheck", "pitch"] }
        ]
      ]
    },

    // Numbers worth checking against your own checklist (shown on the About page).
    numbers: [
      "STBY BATT test: hold 10 seconds, test light stays on",
      "Priming: mixture RICH 3 to 5 seconds with the fuel pump on",
      "Oil pressure in the green within 30 seconds of start",
      "Run-up at 1800 RPM; magneto drop 150 RPM max, 50 RPM max difference",
      "Vy 74 KIAS; flaps up above 60 KIAS",
      "Cruise 2300 RPM, leaned",
      "Descent about -500 FPM, about 1800 RPM",
      "Final approach 65 KIAS (flaps 30)",
      "Engine failure after takeoff: 70 KIAS flaps up, 65 flaps down",
      "Best glide 68 KIAS"
    ]
  };

  root.AIRCRAFT = root.AIRCRAFT || {};
  root.AIRCRAFT[ac.id] = ac;
  if (typeof module === "object" && module.exports) module.exports = ac;
})(typeof self !== "undefined" ? self : this);
