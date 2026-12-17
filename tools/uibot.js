// Headless UI test: an ideal pilot that works the page only through DOM clicks and keys.
// Injected after app.js. Confirms by Space and by tapping the current row in turn; set window.__botMs to change its pace. Writes PASS/FAIL into the page title and a banner.
(function () {
  var ac = Object.values(window.AIRCRAFT)[0], n = 0, last = "";
  function q(s) { var e = document.querySelector(s); if (!e) throw new Error("no element " + s); return e; }
  function report(msg, ok) {
    document.title = (ok ? "PASS " : "FAIL ") + msg;
    document.body.insertAdjacentHTML("afterbegin", '<pre id="uibot" style="position:fixed;z-index:99;top:0;left:0;right:0;margin:0;padding:6px;font-size:16px;background:' + (ok ? "#1a7f37" : "#b62324") + ';color:#fff">' + (ok ? "PASS " : "FAIL ") + msg + "</pre>");
  }
  var timer = setInterval(function () {
    try {
      var L = window.__cd();
      if (!L) return;
      if (L.run.done) {
        clearInterval(timer);
        var s = Runner.summary(L.run);
        var shown = !!document.querySelector(".overlay");
        report(L.run.title + ": " + s.items + " items, " + s.misses + " misses, " + n + " clicks, results " + (shown ? "shown" : "MISSING") +
          (s.recognition != null ? ", recognised " + s.recognition.toFixed(1) + "s" : ""), s.misses === 0 && shown);
        return;
      }
      var a = Runner.ideal(ac, Sim, L.run, L.state);
      if (!a) return;
      var d = ac.controls[a.control];
      if (a.type === "set") (d.type === "toggle" ? q('[data-toggle][data-ctl="' + a.control + '"]') : q('[data-ctl="' + a.control + '"][data-to="' + a.to + '"]')).click();
      else if (a.type === "press") q('[data-press="' + a.control + '"]').click();
      else if (a.type === "verify") q('[data-inst="' + a.target + '"]').click();
      else if (a.type === "confirm" && n % 2) q("#curItem").click();
      else if (a.type === "confirm") document.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
      else if (a.type === "declare") { q('[data-do="emergency"]').click(); q('[data-em="' + a.id + '"]').click(); }
      n++;
      if (n > 3000) { clearInterval(timer); report("runaway at item " + L.run.i, false); }
    } catch (e) { clearInterval(timer); report(e.message, false); }
  }, window.__botMs || 250);
})();
