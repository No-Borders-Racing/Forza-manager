/* Results entry and standings. */
/* These files share one global scope; they load in the order listed in admin/index.html. */
"use strict";

/* ---------- drivers, results and standings ---------- */
var ENG = window.FCMResults;
function fmtMs(ms) {
  if (ms == null) return "";
  var t = Math.round(ms), h = Math.floor(t / 3600000), m = Math.floor(t % 3600000 / 60000), s = Math.floor(t % 60000 / 1000), r = t % 1000;
  function p(n, w) { return ("00" + n).slice(-w); }
  return (h ? h + ":" : "") + p(m, 2) + ":" + p(s, 2) + "." + ("000" + r).slice(-3);
}
// "22:14.742", "1:22:14.742" or "39.328" -> milliseconds. Blank -> null, unreadable -> NaN.
// Timed races have no finishing time, only how far each driver got. Accepts 128.338 MI, 206.5 km, or a bare number in the league's unit.
function parseDist(v) {
  v = String(v || "").trim(); if (!/\d/.test(v)) return null;
  if (v.replace(/[0-9.,\s]|miles?|mi|kilomet(er|re)s?|km/ig, "") !== "") return NaN;
  var n = Number(v.replace(/[^0-9.,]/g, "").replace(",", "."));
  if (!isFinite(n)) return NaN;
  var km = /km|kilom/i.test(v) ? n : /mi/i.test(v) ? n * 1.609344 : (isMetric() ? n : n * 1.609344);
  return Math.round(km * 10000) / 10000;
}
function fmtDist(km) { if (km == null) return ""; km = Number(km); return isMetric() ? km.toFixed(3) + " KM" : (km / 1.609344).toFixed(3) + " MI"; }
function parseMs(v) {
  v = (v || "").trim(); if (!v) return null;
  var parts = v.split(":"); if (parts.length > 3) return NaN;
  var secs = Number(parts.pop().replace(",", "."));
  if (!isFinite(secs) || secs < 0) return NaN;
  var ms = secs * 1000, mult = 60;
  while (parts.length) { var n = Number(parts.pop()); if (!isFinite(n) || n < 0 || n % 1) return NaN; ms += n * mult * 1000; mult *= 60; }
  return Math.round(ms);
}
// A lap time as typed: "1:25.876", "01:25.876" or "01.25.876" (minutes.seconds.thousandths). Blank -> null, unreadable -> NaN.
function parseLap(v) {
  v = (v || "").trim(); if (!v) return null;
  var m = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{1,3})$/);
  if (m) { var ms = Number((m[3] + "00").slice(0, 3)); return Number(m[1]) * 60000 + Number(m[2]) * 1000 + ms; }
  var r = parseMs(v); return r != null && r <= 0 ? NaN : r;
}
// The points system a race uses, as the scoring engine wants it. Resolves null when none is set.
function loadSystem(id) {
  if (!id) return Promise.resolve(null);
  return Promise.all([
    sb.from("points_systems").select("*").eq("id", id).single(),
    sb.from("points_table_entries").select("*").eq("points_system_id", id),
    sb.from("points_status_rules").select("*").eq("points_system_id", id),
    sb.from("points_bonuses").select("*").eq("points_system_id", id)
  ]).then(function (rs) {
    var bad = rs.filter(function (r) { return r.error; })[0];
    if (bad) throw bad.error;
    var sys = { id: id, name: rs[0].data.name, table: {}, status: {}, fastestLap: null, dnfRank: !!rs[0].data.dnf_rank_by_best_lap };
    (rs[1].data || []).forEach(function (e) { sys.table[e.position] = Number(e.points); });
    (rs[2].data || []).forEach(function (e) { sys.status[e.status] = Number(e.points); });
    (rs[3].data || []).forEach(function (b) { if (/fastest/i.test(b.name || "") && b.kind === "bonus" && sys.fastestLap == null) sys.fastestLap = Number(b.points); });
    return sys;
  });
}
function raceSystemId(race) { return race.points_system_id || state.sel.champ.points_system_id || null; }
function roundLabel(e) { var n = trackLabel(e) || e.name; return (e.round_number ? "Round " + e.round_number : "") + (e.round_number && n ? " · " : "") + (n || (e.round_number ? "" : "Round")); }
function resultsTabHtml() {
  var S = state.sel, h = '<div class="card"><h2>Results</h2><p class="muted" style="margin:0 0 6px">Pick a race to enter or correct its results.</p>', any = false;
  S.seasons.forEach(function (season) {
    var evs = S.events.filter(function (e) { return e.season_id === season.id; });
    if (!evs.length) return;
    h += "<h3>" + esc(season.name) + "</h3>";
    evs.forEach(function (e) {
      var rs = S.races.filter(function (r) { return r.event_id === e.id; }).sort(function (a, b) { return a.sort_order - b.sort_order; });
      if (!rs.length) return; any = true;
      h += '<div class="row" style="align-items:center;margin:4px 0"><span style="min-width:200px">' + esc(roundLabel(e)) + "</span>" + rs.map(function (r) {
        return '<button type="button" data-rr="' + esc(r.id) + '">' + esc(r.name || "Race") + ' <span class="muted" data-rc="' + esc(r.id) + '"></span></button>';
      }).join("") + '<button type="button" class="danger" data-rclr="' + esc(e.id) + '" hidden style="margin-left:auto" title="Delete every saved result in this round">Clear round</button></div>';
    });
  });
  return h + (any ? "" : '<p class="muted">No races yet. Add a season and rounds first.</p>') + "</div>";
}
function fillCounts() {
  var ids = state.sel.races.map(function (r) { return r.id; }); if (!ids.length) return;
  sb.from("results").select("race_id").in("race_id", ids).then(function (r) {
    var c = {}; (r.data || []).forEach(function (x) { c[x.race_id] = (c[x.race_id] || 0) + 1; });
    app.querySelectorAll("[data-rc]").forEach(function (el) { var n = c[el.dataset.rc]; el.textContent = n ? "✓ " + n : ""; });
    app.querySelectorAll("[data-rclr]").forEach(function (bt) {
      var rids = state.sel.races.filter(function (x) { return x.event_id === bt.dataset.rclr; }).map(function (x) { return x.id; });
      bt.hidden = !rids.some(function (id) { return c[id]; });
    });
  });
}
var STATUSES = [["finished", "Finished"], ["dnf", "DNF"], ["dns", "DNS"], ["dsq", "DSQ"]];
// A bonus round shows its results but gives no championship points.
function isBonusRace(race) { var e = state.sel.events.filter(function (x) { return x.id === race.event_id; })[0]; return !!(e && e.is_bonus); }
function renderRaceResults(rid) {
  var S = state.sel, race = S.races.filter(function (r) { return r.id === rid; })[0];
  if (!race) { state.nav = { view: "champ" }; renderCurrent(); return; }
  app.innerHTML = '<p class="muted">Loading…</p>';
  loadDrivers(function () {
    Promise.all([sb.from("results").select("*").eq("race_id", rid), loadSystem(raceSystemId(race))]).then(function (xs) {
      if (xs[0].error) { app.innerHTML = '<div class="card err">' + esc(dbError(xs[0].error)) + "</div>"; return; }
      var rows = (xs[0].data || []).slice().sort(function (a, b) { return (a.position == null ? 1e9 : a.position) - (b.position == null ? 1e9 : b.position); }).map(function (r) {
        return { driver: driverName(r.driver_id), status: r.status === "other" ? "dns" : r.status, ranked: r.status === "dnf" && r.position != null,
          best: fmtMs(r.best_lap_ms), raceT: fmtMs(r.race_time_ms), pen: r.penalty_ms ? String(r.penalty_ms / 1000) : "", total: race.duration_minutes ? fmtDist(r.distance_km) : fmtMs(r.total_time_ms), places: r.places_gained == null ? "" : String(r.places_gained) };
      });
      state.rr = { race: race, sys: xs[1], rows: rows, dbl: !!race.double_points };
      if (rows.length) { drawRace(); return; }
      // Nothing saved for this race yet: start from the drivers in the most recent earlier race that has results.
      var order = raceOrder(), at = order.map(function (r) { return r.id; }).indexOf(rid), prev = at > 0 ? order.slice(0, at).map(function (r) { return r.id; }) : [];
      (prev.length ? sb.from("results").select("race_id,driver_id,position,status").in("race_id", prev) : Promise.resolve({ data: [] })).then(function (pr) {
        var by = {}; (pr.data || []).forEach(function (x) { (by[x.race_id] = by[x.race_id] || []).push(x); });
        var src = null; for (var k = prev.length - 1; k >= 0; k--) if (by[prev[k]]) { src = by[prev[k]]; break; }
        if (src) {
          src.sort(function (a, b) { return (a.position == null ? 1e9 : a.position) - (b.position == null ? 1e9 : b.position); });
          src.forEach(function (x) { var n = driverName(x.driver_id); if (n) { var b = blankRow(); b.driver = n; rows.push(b); } });
          state.rr.copied = rows.length;
        }
        while (rows.length < 6) rows.push(blankRow());
        drawRace();
      });
    }, function (e) { app.innerHTML = '<div class="card err">' + esc(dbError(e)) + "</div>"; });
  });
}
// Every race of the championship in calendar order: rounds by number then start, races by their order within the round.
function raceOrder() {
  var evs = state.sel.events.slice().sort(function (a, b) { return (a.round_number || 1e9) - (b.round_number || 1e9) || String(a.starts_at || "").localeCompare(String(b.starts_at || "")); }), out = [];
  evs.forEach(function (e) { state.sel.races.filter(function (r) { return r.event_id === e.id; }).sort(function (a, b) { return a.sort_order - b.sort_order; }).forEach(function (r) { out.push(r); }); });
  return out;
}
// Places gained and lost are recorded only for championships that track them (a hidden setting; off for Friday GTX). Until the database has the setting, the column stays hidden.
function placesOn() { var c = state.sel && state.sel.champ; return !!c && c.track_places === true; }
function blankRow() { return { driver: "", status: "finished", ranked: false, best: "", raceT: "", pen: "", total: "", places: "" }; }
function syncRows() {
  var rr = state.rr; if (!rr) return;
  var trs = app.querySelectorAll("tr[data-ri]"); if (!trs.length) return;
  rr.rows = Array.prototype.map.call(trs, function (tr) {
    var old = rr.rows[Number(tr.dataset.ri)] || blankRow(), st = tr.querySelector("[data-f=status]").value;
    return { driver: tr.querySelector("[data-f=driver]").value, status: st, ranked: st === "dnf" && st === old.status ? old.ranked : false,
      best: tr.querySelector("[data-f=best]").value, raceT: tr.querySelector("[data-f=raceT]") ? tr.querySelector("[data-f=raceT]").value : "", pen: tr.querySelector("[data-f=pen]").value, total: tr.querySelector("[data-f=total]").value, places: tr.querySelector("[data-f=places]") ? tr.querySelector("[data-f=places]").value : (old.places || "") };
  });
  var d = $("#rdbl"); if (d) rr.dbl = d.checked;
}
// Grid positions and points from the rows as they stand, in grid order.
function gridResults() {
  var rr = state.rr, pos = 0, fastest = -1, bestMs = null;
  rr.rows.forEach(function (r, i) { var b = parseMs(r.best); if (r.driver.trim() && b != null && isFinite(b) && (bestMs == null || b < bestMs)) { bestMs = b; fastest = i; } });
  return rr.rows.map(function (r, i) {
    var positioned = r.status === "finished" || (r.status === "dnf" && r.ranked), p = positioned && r.driver.trim() ? ++pos : null;
    var res = { position: p, status: r.status === "finished" ? null : r.status, fastestLap: i === fastest };
    return { position: p, res: res, points: rr.sys && r.driver.trim() ? ENG.resultPoints(rr.sys, res, rr.dbl) : null };
  });
}
function refreshGrid() {
  syncRows();
  var g = gridResults();
  app.querySelectorAll("tr[data-ri]").forEach(function (tr) {
    var i = Number(tr.dataset.ri), x = g[i], r = state.rr.rows[i];
    tr.querySelector("[data-pos]").textContent = x.position != null ? x.position : "–";
    tr.querySelector("[data-pts]").textContent = x.points == null || isBonusRace(state.rr.race) ? "" : x.points + (x.res.fastestLap && state.rr.sys && state.rr.sys.fastestLap ? " (FL)" : "");
    var m = !r.driver.trim() ? "" : driverByName(r.driver) ? "" : "new driver";
    tr.querySelector("[data-new]").textContent = m;
    sameBox(tr.querySelector("[data-same]"), m ? r.driver.trim() : "");
  });
}
// On a "new driver" row: pick who they used to be. The existing driver is renamed to the new name (their old name is kept as another
// name), so every earlier result stays with them and this row lands on the same person.
function sameBox(box, name) {
  if ((box.dataset.for || "") === name) return;
  box.dataset.for = name;
  if (!name) { box.innerHTML = ""; return; }
  box.innerHTML = '<select aria-label="Same person as an existing driver" title="Changed their name? Pick their old name" style="max-width:100px;width:100px"><option value="">Renamed?</option>' + state.drivers.map(function (d) { return '<option value="' + esc(d.id) + '">was ' + esc(d.display_name) + "</option>"; }).join("") + "</select>";
  box.firstChild.addEventListener("change", function () {
    var id = this.value, d = state.drivers.filter(function (x) { return x.id === id; })[0], sel = this; if (!d) return;
    if (!window.confirm('Rename "' + d.display_name + '" to "' + name + '"?\n\nAll of ' + d.display_name + '\'s past results stay with them, and "' + d.display_name + '" is kept as another name. This is saved straight away.')) { sel.value = ""; return; }
    sel.disabled = true;
    renameDriver(d, name).then(function (r) {
      if (r.error) { sel.disabled = false; sel.value = ""; msg($("#rm"), dbError(r.error), "err"); return; }
      syncRows(); drawRace(); msg($("#rm"), '"' + r.old + '" is now "' + name + '". Their old results are kept.', "ok");
    });
  });
}
function drawRace() {
  var rr = state.rr, race = rr.race, ev = state.sel.events.filter(function (e) { return e.id === race.event_id; })[0];
  var rowsH = rr.rows.map(function (r, i) {
    return '<tr data-ri="' + i + '"><td data-pos style="text-align:center"></td>' +
      '<td><div style="display:flex;align-items:center;gap:3px;flex-wrap:nowrap"><input data-f="driver" list="dl" value="' + esc(r.driver) + '" placeholder="Type or pick" autocomplete="off" style="min-width:150px;flex:1 1 auto"><select data-pick aria-label="Pick a driver" title="Pick a driver" style="width:34px;flex:0 0 34px"><option value="">▾</option>' + state.drivers.map(function (d) { return '<option value="' + esc(d.display_name) + '">' + esc(d.display_name) + "</option>"; }).join("") + '</select><span class="pill" data-new style="margin-left:4px"></span><span data-same style="margin-left:4px"></span></div></td>' +
      '<td><select data-f="status">' + STATUSES.map(function (s) { return '<option value="' + s[0] + '"' + (r.status === s[0] ? " selected" : "") + ">" + s[1] + "</option>"; }).join("") + "</select>" + (r.ranked ? ' <span class="pill">ranked</span>' : "") + "</td>" +
      '<td><input data-f="best" value="' + esc(r.best) + '" placeholder="00:39.328" style="width:92px"></td>' +
      (race.duration_minutes ? "" : '<td><input data-f="raceT" value="' + esc(r.raceT) + '" placeholder="22:14.742" style="width:104px"></td>') +
      '<td><input data-f="pen" type="number" step="any" min="0" value="' + esc(r.pen) + '" style="width:62px"></td>' +
      '<td><input data-f="total" value="' + esc(r.total) + '" placeholder="' + (race.duration_minutes ? "128.338 MI" : "22:14.742") + '" style="width:104px"></td>' +
      (placesOn() ? '<td><input data-f="places" type="number" step="1" value="' + esc(r.places) + '" placeholder="blank" aria-label="Places gained (negative if lost)" style="width:70px"></td>' : "") +
      '<td data-pts style="text-align:right"></td>' +
      '<td style="white-space:nowrap"><button type="button" data-up="' + i + '" title="Move up">↑</button><button type="button" data-dn="' + i + '" title="Move down">↓</button><button type="button" data-rm="' + i + '" title="Remove row">✕</button></td></tr>';
  }).join("");
  state.tab = "results";
  var sibs = state.sel.races.filter(function (r) { return r.event_id === race.event_id; }).sort(function (x, y) { return x.sort_order - y.sort_order; });
  var raceTabs = sibs.length > 1 ? '<div class="row" style="margin:0 0 12px">' + sibs.map(function (r) { return '<button type="button" data-rtab="' + esc(r.id) + '"' + (r.id === race.id ? ' class="primary"' : "") + ">" + esc(r.name || "Race") + "</button>"; }).join("") + "</div>" : "";
  app.innerHTML = champHeadHtml(state.sel.champ, "results") +
    '<div class="card">' + raceTabs + '<h2>' + esc((ev ? roundLabel(ev) + " · " : "") + (race.name || "Race")) + ' results</h2>' + (ev && ev.is_bonus ? '<p class="muted" style="margin:0 0 8px"><span class="pill">Bonus round</span> Results are kept, but this round gives no championship points.</p>' : "") +
    '<p class="muted" style="margin:0 0 8px">' + (rr.sys ? "Points system: <b>" + esc(rr.sys.name) + "</b>" + (rr.sys.dnfRank ? ". DNFs are ranked after the finishers by best lap." : ". DNFs score by the system\'s DNF rule.") : '<span class="err">No points system is set for this race or the championship, so points are not calculated.</span>') + "</p>" +
    (rr.sys ? "" : '<div class="row" id="rpsys" style="margin:0 0 10px;align-items:flex-end"><div class="field grow"><label for="rpsel">Points system for this race only</label><select id="rpsel"><option value="">Loading…</option></select></div><button type="button" id="rpuse" disabled>Use for this race</button><span class="msg" id="rpm" role="status"></span></div>') +
    '<p class="muted" style="margin:0 0 8px">' + (rr.copied ? rr.copied + " driver" + (rr.copied === 1 ? " is" : "s are") + " filled in from the previous race. Remove anyone who is not racing. " : "") + 'Type the rows as the game shows them, in order. Times look like 22:14.742. Penalties are seconds. Position follows the order of the rows; use the arrows to adjust the final grid.</p>' +
    '<div class="row" style="margin:0 0 10px;align-items:center"><button type="button" id="rimg">Read from a screenshot or photo</button><input type="file" id="rimgf" accept="image/*" multiple hidden><span class="muted" id="rimgm" role="status">Fills the rows below from the game\'s results screen. If the grid needs two photos, choose both at once, top of the grid first. Nothing is saved until you press Save results.</span></div>' +
    '<div id="rprog" class="card" hidden style="margin:0 0 10px" role="status" aria-live="polite"></div>' +
    (rr.shot && rr.shot.length ? '<details open style="margin:0 0 10px"><summary class="muted" style="cursor:pointer">The image' + (rr.shot.length > 1 ? "s" : "") + ' you read from</summary>' + rr.shot.map(function (u, i) { return '<img src="' + u + '" alt="Results screenshot ' + (i + 1) + '" style="max-width:100%;max-height:340px;margin-top:6px;margin-right:6px;border:1px solid var(--line);border-radius:4px">'; }).join("") + '</details>' : "") +
    '<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%"><thead><tr><th>Pos</th><th style="text-align:left">Driver</th><th>Status</th><th>Best lap</th>' + (race.duration_minutes ? "" : "<th>Race time</th>") + '<th>Pen. (s)</th><th>' + (race.duration_minutes ? "Distance" : "Total") + '</th>' + (placesOn() ? '<th title="Places gained (+) or lost (-) as shown next to the position">Places +/−</th>' : "") + '<th>Points</th><th></th></tr></thead><tbody>' + rowsH + "</tbody></table></div>" +
    '<datalist id="dl">' + state.drivers.map(function (d) { return '<option value="' + esc(d.display_name) + '">'; }).join("") + "</datalist>" +
    '<div class="row" style="margin-top:8px"><button type="button" id="radd">Add a row</button><label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="rdbl"' + (rr.dbl ? " checked" : "") + '> Double points for this race</label></div>' +
    '<div class="row" style="margin-top:12px"><button type="button" id="rarr">Arrange final grid</button><button class="primary" id="rsave" type="button">Save results</button><button type="button" id="rreset" title="Clear every row and the image. Press Save results afterwards to delete what is saved.">Reset</button><button type="button" data-cancel="back">Cancel</button></div>' +
    '<p class="muted" style="margin:6px 0 0">"Arrange final grid" keeps finishers in the order typed, ranks DNFs after them by best lap when the points system says so (a DNF with no lap time becomes DNS), and marks the fastest lap. You can still move rows before saving.</p>' +
    '<div class="msg" id="rm"></div></div>';
  bindNav();
  app.querySelectorAll("[data-tab]").forEach(function (t) { t.addEventListener("click", function () { state.tab = t.dataset.tab; state.nav = { view: "champ" }; renderCurrent(); }); });
  app.querySelectorAll("[data-rtab]").forEach(function (t) { t.addEventListener("click", function () {
    if (t.dataset.rtab === race.id) return;
    if (rr.dirty && !confirm("You have unsaved changes on this race. Switch anyway?")) return;
    state.nav = { view: "race", rid: t.dataset.rtab }; renderRaceResults(t.dataset.rtab); }); });
  app.querySelectorAll("[data-pick]").forEach(function (sel) { sel.addEventListener("change", function () { if (sel.value) { rr.dirty = true; sel.closest("td").querySelector("[data-f=driver]").value = sel.value; sel.value = ""; refreshGrid(); } }); });
  app.querySelectorAll("tr[data-ri] input, tr[data-ri] select:not([data-pick]), #rdbl").forEach(function (el) {
    el.addEventListener("input", function () { rr.dirty = true; refreshGrid(); });
    el.addEventListener("change", function () { rr.dirty = true; if (el.dataset.f === "status") { syncRows(); drawRace(); } else refreshGrid(); });
  });
  function move(i, d) { syncRows(); var rows = state.rr.rows, j = i + d; if (j < 0 || j >= rows.length) return; var t = rows[i]; rows[i] = rows[j]; rows[j] = t; drawRace(); }
  app.querySelectorAll("[data-up]").forEach(function (b) { b.addEventListener("click", function () { move(Number(b.dataset.up), -1); }); });
  app.querySelectorAll("[data-dn]").forEach(function (b) { b.addEventListener("click", function () { move(Number(b.dataset.dn), 1); }); });
  app.querySelectorAll("[data-rm]").forEach(function (b) { b.addEventListener("click", function () { syncRows(); state.rr.rows.splice(Number(b.dataset.rm), 1); drawRace(); }); });
  $("#radd").addEventListener("click", function () { syncRows(); state.rr.rows.push(blankRow()); drawRace(); });
  $("#rarr").addEventListener("click", arrangeGrid);
  $("#rsave").addEventListener("click", saveRace);
  $("#rreset").addEventListener("click", function () {
    syncRows();
    var any = state.rr.rows.some(function (r) { return r.driver.trim() || r.best.trim() || r.raceT.trim() || r.total.trim() || r.pen.trim() || (r.places || "").trim() || r.status !== "finished"; });
    if (!any && !(rr.shot && rr.shot.length)) { msg($("#rm"), "The form is already empty.", ""); return; }
    if (!window.confirm("Clear the whole form? Every driver, time and the image are removed. Saved results are only deleted when you then press Save results with the form empty.")) return;
    state.rr.rows = []; for (var i = 0; i < 6; i++) state.rr.rows.push(blankRow());
    state.rr.copied = 0; state.rr.shot = null; state.rr.dbl = !!race.double_points; state.rr.dirty = false;
    drawRace(); msg($("#rm"), "Form cleared.", "ok");
  });
  if (!rr.sys) loadRacePoints();
  $("#rimg").addEventListener("click", function () { $("#rimgf").click(); });
  $("#rimgf").addEventListener("change", function () { var fs = Array.prototype.slice.call(this.files || [], 0, 4); this.value = ""; if (fs.length) readResultsImages(fs); });
  refreshGrid();
}
function arrangeGrid() {
  syncRows();
  var rr = state.rr, old = rr.rows.filter(function (r) { return r.driver.trim(); });
  var entries = old.map(function (r, i) { var b = parseMs(r.best); return { driver: String(i), position: i + 1, status: r.status, bestLapMs: b != null && isFinite(b) ? b : null }; });
  var out = ENG.arrangeRace(entries, { dnfRank: !!(rr.sys && rr.sys.dnfRank) });
  rr.rows = out.map(function (o) { var r = old[Number(o.driver)]; r.status = o.status || "finished"; r.ranked = o.status === "dnf" && o.position != null; return r; });
  drawRace(); msg($("#rm"), "Grid arranged. Check it, then save.", "ok");
}
function saveRace() {
  syncRows();
  var rr = state.rr, m = $("#rm"), rows = rr.rows.filter(function (r) { return r.driver.trim(); });
  if (!rows.length) {
    // An empty form means "clear this race": remove every saved result for it, after a confirm.
    if (!window.confirm("No drivers are entered. Delete ALL saved results for this race?\n\nIts points leave the standings. This cannot be undone.")) return;
    var $c = $("#rsave"); $c.disabled = true; msg(m, "Clearing…");
    sb.from("results").delete().eq("race_id", rr.race.id).then(function (x) {
      if (x.error) { $c.disabled = false; msg(m, dbError(x.error), "err"); return; }
      openChamp(state.sel.champ.id, { view: "race", rid: rr.race.id });
      setTimeout(function () { msg($("#rm"), "All saved results for this race were deleted.", "ok"); }, 600);
    });
    return;
  }
  var seen = {}, parsed = [], err = null;
  rows.forEach(function (r, i) {
    var key = r.driver.trim().toLowerCase(), d = driverByName(r.driver);
    if (d) key = d.id;
    if (seen[key]) err = r.driver.trim() + " appears twice."; seen[key] = true;
    var timed = !!rr.race.duration_minutes;
    var best = parseMs(r.best), rt = timed ? null : parseMs(r.raceT), tot = timed ? null : parseMs(r.total), dist = timed ? parseDist(r.total) : null, pen = r.pen.trim() === "" ? null : Number(r.pen);
    if ([best, rt, tot, dist].some(function (v) { return v !== null && !isFinite(v); }) || (pen !== null && (!isFinite(pen) || pen < 0))) err = "Row " + (i + 1) + " (" + r.driver.trim() + "): " + (timed ? "the distance is not readable. Use a number such as 128.338 MI." : /\d\s*(mi|km)\b/i.test(r.raceT + " " + r.total) ? "these are distances, but this race is set to Laps. Open the round, change this race to Timed (min), save the round, then come back here." : "a time is not in a readable format. Use 22:14.742.");
    var pl = placesOn() ? String(r.places == null ? "" : r.places).trim() : "";
    if (pl !== "" && !/^[+-]?\d{1,2}$/.test(pl)) err = "Row " + (i + 1) + " (" + r.driver.trim() + "): places gained must be a whole number such as 3 or -2, or left blank.";
    parsed.push({ best: best, rt: rt, tot: tot, dist: dist, pen: pen, pl: pl === "" ? null : parseInt(pl, 10) });
  });
  if (err) { msg(m, err, "err"); return; }
  var origRows = rr.rows; rr.rows = rows; var grid = gridResults(); rr.rows = origRows;
  var fresh = [], names = {};
  rows.forEach(function (r) { var n = r.driver.trim(); if (!driverByName(n) && !names[n.toLowerCase()]) { names[n.toLowerCase()] = true; fresh.push(n); } });
  var $s = $("#rsave"); $s.disabled = true; msg(m, "Saving…");
  var fail = function (e) { $s.disabled = false; msg(m, dbError(e), "err"); };
  (fresh.length ? sb.from("drivers").insert(fresh.map(function (n) { return { league_id: state.league.id, display_name: n, aliases: [] }; })).select("id,display_name,aliases") : Promise.resolve({ data: [] })).then(function (dr) {
    if (dr.error) { fail(dr.error); return; }
    (dr.data || []).forEach(function (d) { state.drivers.push(d); });
    var now = new Date().toISOString();
    var out = rows.map(function (r, i) {
      var d = driverByName(r.driver), g = grid[i], p = parsed[i];
      return { race_id: rr.race.id, driver_id: d.id, position: g.position, status: r.status, best_lap_ms: p.best, race_time_ms: p.rt, penalty_ms: p.pen == null ? null : Math.round(p.pen * 1000),
        total_time_ms: p.tot, fastest_lap: !!g.res.fastestLap, points_awarded: isBonusRace(rr.race) ? null : g.points, scored_with_system_id: rr.sys ? rr.sys.id : null, scored_at: rr.sys ? now : null };
    });
    if (placesOn()) out.forEach(function (o, i) { o.places_gained = parsed[i].pl; });
    if (rr.race.duration_minutes) out.forEach(function (o, i) { o.distance_km = parsed[i].dist; });
    sb.from("results").delete().eq("race_id", rr.race.id).then(function (x) {
      if (x.error) { fail(x.error); return; }
      sb.from("results").insert(out).then(function (y) {
        if (y.error) { fail(y.error); return; }
        sb.from("races").update({ double_points: rr.dbl }).eq("id", rr.race.id).then(function (z) {
          if (z.error) { fail(z.error); return; }
          openChamp(state.sel.champ.id, { view: "race", rid: rr.race.id });
          setTimeout(function () { msg($("#rm"), "Saved " + out.length + " results" + (fresh.length ? ". New drivers added: " + fresh.join(", ") : "") + ".", "ok"); }, 600);
        });
      });
    });
  });
}
function renderStandings() {
  var S = state.sel, box = $("#stand"); if (!box) return;
  var ids = S.races.map(function (r) { return r.id; });
  if (!ids.length) { box.innerHTML = '<p class="muted">No races yet.</p>'; return; }
  loadDrivers(function () {
    sb.from("results").select("*").in("race_id", ids).then(function (rr) {
      if (rr.error) { box.innerHTML = '<span class="err">' + esc(dbError(rr.error)) + "</span>"; return; }
      var results = rr.data || [], sysIds = [];
      S.races.forEach(function (r) { var id = raceSystemId(r); if (id && sysIds.indexOf(id) < 0) sysIds.push(id); });
      Promise.all(sysIds.map(loadSystem)).then(function (systems) {
        var byId = {}; systems.forEach(function (s) { if (s) byId[s.id] = s; });
        var empty = { table: {}, status: {}, fastestLap: null }, noSys = false;
        var evs = S.events.slice().sort(function (a, b) { return String(a.starts_at || "~").localeCompare(String(b.starts_at || "~")) || (a.round_number || 0) - (b.round_number || 0); });
        var rounds = evs.map(function (e) {
          var races = S.races.filter(function (r) { return r.event_id === e.id && results.some(function (x) { return x.race_id === r.id; }); }).sort(function (a, b) { return a.sort_order - b.sort_order; }).map(function (r) {
            var sys = byId[raceSystemId(r)]; if (!sys) noSys = true;
            return { id: r.id, name: r.name || "Race", double: !!r.double_points, system: sys || empty,
              results: results.filter(function (x) { return x.race_id === r.id; }).map(function (x) { return { driver: driverName(x.driver_id), position: x.position, status: x.status === "finished" ? null : x.status, fastestLap: !!x.fastest_lap }; }) };
          });
          return { id: e.id, name: e.round_number ? "R" + e.round_number : (e.name || "Round"), races: races };
        }).filter(function (r) { return r.races.length; });
        if (!rounds.length) { box.innerHTML = '<p class="muted">No results entered yet. Enter them on the Results tab.</p>'; return; }
        var st = ENG.standings(empty, rounds);
        var done = !!(S.champ && S.champ.completed_at), champs = done ? st.rows.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.driver; }) : [];
        var banner = champs.length ? '<div class="champion"><span class="trophy">' + FCMFlair.ico("championships", 34) + '</span><div><div class="kick">Champion' + (champs.length > 1 ? "s" : "") + '</div><div class="cname">' + champs.map(esc).join(" · ") + '</div><div class="muted">Awarded automatically from first place in the final standings.</div></div></div>' : "";
        box.innerHTML = banner + (noSys ? '<p class="err">Some races have no points system, so they score 0.</p>' : "") + standingsTableHtml(st, done);
      }, function (e) { box.innerHTML = '<span class="err">' + esc(dbError(e)) + "</span>"; });
    });
  });
}

/* ---------- read a results screenshot or photo (Supabase Edge Function read-results, which calls Gemini) ---------- */
function normName(n) { return String(n || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
// A driver already in the league whose name or other name matches once case, spaces and punctuation are ignored; otherwise the name as read.
function matchDriverName(raw) {
  var k = normName(raw); if (!k) return raw;
  var d = state.drivers.filter(function (x) { return normName(x.display_name) === k || (x.aliases || []).some(function (a) { return normName(a) === k; }); })[0];
  return d ? d.display_name : raw;
}
// Shrinks the picture (phone photos are huge) and returns { mime, data } with data as base64.
function shrinkImage(file) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var max = 1600, sc = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      var data = c.toDataURL("image/jpeg", 0.82); URL.revokeObjectURL(url);
      resolve({ mime: "image/jpeg", data: data.slice(data.indexOf(",") + 1), preview: data });
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("That file could not be opened as an image.")); };
    img.src = url;
  });
}
/* While an image is being read: a progress panel with a timer, a warning if the page is left, and a Cancel after a while. */
var reading = null;
function readingGuard(e) {
  if (!reading) return;
  var t = e.target && e.target.closest ? e.target.closest("a[href], [id^=nav-], [data-tab], [data-rtab], [data-cancel], .hnav a, .hbi") : null;
  if (!t || t.closest("#rprog")) return;
  e.preventDefault(); e.stopPropagation(); var m = $("#rprogwarn"); if (m) m.textContent = "Still reading the image. Please wait here, or press Cancel.";
}
function beforeLeave(e) { if (reading) { e.preventDefault(); e.returnValue = ""; return ""; } }
function startReading() {
  var box = $("#rprog"), t0 = Date.now(), job = { id: t0, step: "Preparing the image" };
  reading = job; window.addEventListener("beforeunload", beforeLeave); document.addEventListener("click", readingGuard, true);
  box.hidden = false;
  function draw() {
    if (reading !== job) return;
    var secs = Math.floor((Date.now() - t0) / 1000), slow = secs >= 45;
    box.innerHTML = '<div class="row" style="align-items:center;gap:12px"><span class="spin" aria-hidden="true"></span><div class="grow"><b>' + esc(slow ? "Still working. This is taking longer than usual." : job.step + "…") + '</b><div class="muted">Reading the screenshot usually takes 10 to 30 seconds. Keep this page open. <span id="rprogt">' + secs + ' s</span></div></div>' +
      (slow ? '<button type="button" id="rprogx">Cancel</button>' : "") + '</div><div class="muted" id="rprogwarn" role="status" style="margin-top:6px"></div>';
    var x = $("#rprogx"); if (x) x.addEventListener("click", function () { stopReading(job); msg($("#rimgm"), "Cancelled. You can try again.", ""); });
  }
  draw(); job.timer = setInterval(function () { if (reading !== job) { clearInterval(job.timer); return; } var el = $("#rprogt"), secs = Math.floor((Date.now() - t0) / 1000); if (secs === 45) draw(); else if (el) el.textContent = secs + " s"; }, 1000);
  job.setStep = function (n) { job.step = n; draw(); };
  return job;
}
function stopReading(job) {
  if (reading !== job) return; reading = null; clearInterval(job.timer);
  window.removeEventListener("beforeunload", beforeLeave); document.removeEventListener("click", readingGuard, true);
  var box = $("#rprog"); if (box) { box.hidden = true; box.innerHTML = ""; } var b = $("#rimg"); if (b) b.disabled = false;
}
// Turns a failed read-results call into an Error with the server's own message.
function readError(err) {
  if (err.context && typeof err.context.text === "function") {
    var st = err.context.status;
    return err.context.text().then(function (t) {
      var j = null; try { j = JSON.parse(t); } catch (e) {}
      var m2 = j && (j.error || j.message) ? (j.error || j.message) : String(t || "").slice(0, 200);
      throw new Error((m2 || err.message) + (st ? " (status " + st + ")" : ""));
    }, function () { throw new Error(err.message + (st ? " (status " + st + ")" : "")); });
  }
  throw new Error(err.message);
}
// Reads one or more screenshots in the order given (a grid that does not fit on one screen is two photos: top first). A driver
// seen in more than one photo is kept once, from the first photo that showed them.
function readResultsImages(files) {
  var rr = state.rr, m = $("#rimgm"), btn = $("#rimg"), n = files.length;
  if (!n || files.some(function (f) { return !/^image\//.test(f.type || ""); })) { msg(m, "Choose image files.", "err"); return; }
  syncRows();
  // Names copied in from the previous race are only placeholders; ask only when real results (times, penalties or a status) have been typed.
  var filled = rr.rows.filter(function (r) { return r.driver.trim() && (r.best.trim() || r.raceT.trim() || r.total.trim() || r.pen.trim() || r.status !== "finished"); }).length;
  if (filled && !window.confirm("This replaces the " + filled + " row" + (filled === 1 ? "" : "s") + " already typed. Continue?")) return;
  btn.disabled = true; msg(m, "");
  var job = startReading(), all = [], seen = {}, shots = [], dup = 0, ms = 0, flags = { provisional: false, unreadable: [], trail: [], model: "" };
  function one(i) {
    var tag = n > 1 ? " (image " + (i + 1) + " of " + n + ")" : "";
    job.setStep("Preparing the image" + tag);
    return shrinkImage(files[i]).then(function (img) {
      if (reading !== job) throw new Error("cancelled");
      job.setStep("Reading the results" + tag); shots.push(img.preview);
      return sb.functions.invoke("read-results", { body: { league_id: state.league.id, image: img.data, mime: img.mime, drivers: state.drivers.map(function (d) { return d.display_name; }) } });
    }).then(function (r) {
      if (reading !== job) throw new Error("cancelled");
      if (r.error) return readError(r.error);
      var data = r.data; if (!data || data.error) throw new Error(data && data.error ? data.error : "No answer came back.");
      var got = data.rows || [];
      if (!got.length) throw new Error("No results were found in " + (n > 1 ? "image " + (i + 1) : "that image") + "." + (data.unreadable ? " " + data.unreadable : ""));
      got.forEach(function (o) {
        var k = normName(o.driver); if (k && seen[k]) { dup++; return; } if (k) seen[k] = 1;
        all.push({ driver: matchDriverName(o.driver), status: o.status || "finished", ranked: false, best: o.best_lap || "", raceT: state.rr.race.duration_minutes ? "" : (o.race_time || ""), pen: o.penalty_seconds ? String(o.penalty_seconds) : "", total: state.rr.race.duration_minutes ? (o.distance || "") : (o.total_time || ""), places: typeof o.places_gained === "number" && isFinite(o.places_gained) ? String(Math.round(o.places_gained)) : "" });
      });
      ms += data.ms || 0; if (data.provisional) flags.provisional = true; if (data.unreadable) flags.unreadable.push(data.unreadable);
      if (data.trail && data.trail.length) { flags.trail.push(data.trail.join(", ")); flags.model = data.model || flags.model; }
      if (i + 1 < n) return one(i + 1);
    });
  }
  one(0).then(function () {
    job.setStep("Filling in the rows");
    stopReading(job);
    rr.rows = all; rr.copied = 0; rr.dirty = true; rr.shot = shots;
    var unknown = all.filter(function (r) { return !driverByName(r.driver); }).length;
    drawRace();
    msg($("#rimgm"), "Read " + all.length + " row" + (all.length === 1 ? "" : "s") + (n > 1 ? " from " + n + " images" + (dup ? " (" + dup + " repeated row" + (dup === 1 ? "" : "s") + " skipped)" : "") : "") + (ms ? " in " + Math.round(ms / 1000) + " s" : "") + ". Check every row against the image" + (n > 1 ? "s, and that they follow the order of the photos" : "") + (unknown ? " (" + unknown + " driver" + (unknown === 1 ? " is" : "s are") + " not in the league yet, marked new driver)" : "") + ", then press Arrange final grid and Save results." + (flags.provisional ? " WARNING: a screen says the race is still in progress, so these may not be the final positions. Read it again once the race has ended." : "") + (flags.unreadable.length ? " The reader said: " + flags.unreadable.join(" ") : "") + (flags.trail.length ? " [" + (flags.model || "") + ": " + flags.trail.join("; ") + "]" : ""), flags.provisional ? "err" : "ok");
  }).catch(function (e) {
    if (reading !== job && String(e && e.message) === "cancelled") return;
    stopReading(job);
    msg($("#rimgm"), String(e && e.message || e), "err");
  });
}

/* ---------- choose a points system for one race when neither the race nor the championship has one ---------- */
function loadRacePoints() {
  var sel = $("#rpsel"), use = $("#rpuse"); if (!sel) return;
  var C = state.sel.champ, lid = state.league.id;
  Promise.all([
    sb.from("points_systems").select("id,name").eq("league_id", lid).is("championship_id", null).order("name", { ascending: true }),
    sb.from("points_systems").select("id,name").eq("championship_id", C.id).order("name", { ascending: true }),
    sb.from("points_systems").select("id,name").is("championship_id", null).is("league_id", null).order("name", { ascending: true })
  ]).then(function (rs) {
    var bad = rs.filter(function (r) { return r.error; })[0], sel2 = $("#rpsel"); if (!sel2) return;
    if (bad) { msg($("#rpm"), dbError(bad.error), "err"); sel2.innerHTML = '<option value="">Unavailable</option>'; return; }
    function grp(label, rows) { return rows.length ? '<optgroup label="' + esc(label) + '">' + rows.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + "</option>"; }).join("") + "</optgroup>" : ""; }
    var h = grp("This league", rs[0].data || []) + grp("This championship", rs[1].data || []) + grp("Ready-made", rs[2].data || []);
    sel2.innerHTML = h ? '<option value="">Choose a points system</option>' + h : '<option value="">No points systems exist yet</option>';
    use.disabled = true;
    sel2.addEventListener("change", function () { use.disabled = !sel2.value; });
    use.addEventListener("click", function () {
      var id = sel2.value, race = state.rr.race; if (!id) { msg($("#rpm"), "Choose a points system first.", "err"); return; }
      use.disabled = true; msg($("#rpm"), "Saving…");
      sb.from("races").update({ points_system_id: id }).eq("id", race.id).then(function (r) {
        if (r.error) { use.disabled = false; msg($("#rpm"), dbError(r.error), "err"); return; }
        race.points_system_id = id;
        syncRows(); var rows = state.rr.rows; // keep what has been typed or read, only the scoring changes
        loadSystem(id).then(function (sys) { state.rr.sys = sys; state.rr.rows = rows; drawRace(); msg($("#rm"), "Points system set for this race only: " + sys.name + ".", "ok"); },
          function (e) { use.disabled = false; msg($("#rpm"), dbError(e), "err"); });
      });
    });
  });
}

/* The admin standings table. Each round is a group of columns headed by the round, with its races underneath.
   Totals per kind of race (all Sprints, all Mains) only appear once there is more than one round, otherwise they
   would repeat the round columns exactly. */
function standingsTableHtml(st, done) {
  var cols = st.raceColumns, rounds = [];
  cols.forEach(function (c) { var g = rounds[rounds.length - 1]; if (!g || g.id !== c.roundId) { g = { id: c.roundId, name: /^R\d+$/.test(c.round) ? "Round " + c.round.slice(1) : c.round, cols: [] }; rounds.push(g); } g.cols.push(c); });
  var kinds = []; cols.forEach(function (c) { if (kinds.indexOf(c.race) < 0) kinds.push(c.race); });
  if (kinds.length < 2 || rounds.length < 2) kinds = [];
  function kindPts(r, k) { var n = null; cols.forEach(function (c) { if (c.race === k && r.perRace[c.key] != null) n = (n || 0) + r.perRace[c.key]; }); return n; }
  var top = st.rows.reduce(function (m, r) { return Math.max(m, Number(r.total) || 0); }, 0) || 1;
  var lead = {}; // best score in each column, highlighted
  cols.forEach(function (c) { var m = null; st.rows.forEach(function (r) { var v = r.perRace[c.key]; if (v != null && (m == null || v > m)) m = v; }); lead[c.key] = m; });
  function num(v, hi) { return v == null ? '<td class="nil">–</td>' : '<td' + (hi ? ' class="hi"' : v === 0 ? ' class="zero"' : "") + ">" + +Number(v).toFixed(2) + "</td>"; }
  var h = '<div class="stwrap"><table class="st"><thead><tr><th rowspan="2" class="sk1">#</th><th rowspan="2" class="sk2 l">Driver</th><th rowspan="2" class="tot">Total</th>' +
    (kinds.length ? '<th colspan="' + kinds.length + '" class="grp">All rounds by race type</th>' : "") +
    rounds.map(function (g) { return '<th colspan="' + g.cols.length + '" class="grp">' + esc(g.name) + "</th>"; }).join("") +
    '<th rowspan="2" class="stat">Wins</th><th rowspan="2" class="stat">Podiums</th><th rowspan="2" class="stat">Fastest laps</th></tr><tr>' +
    kinds.map(function (k) { return '<th class="sub">' + esc(k) + "</th>"; }).join("") +
    rounds.map(function (g) { return g.cols.map(function (c) { return '<th class="sub" title="' + esc(c.round + " " + c.race) + '">' + esc(c.race) + "</th>"; }).join(""); }).join("") + "</tr></thead><tbody>";
  st.rows.forEach(function (r) {
    h += '<tr class="' + (r.rank <= 3 ? "r" + r.rank : "") + '"><td class="sk1"><span class="chip">' + r.rank + '</span></td><td class="sk2 l">' + FCMFlair.av(r.driver) + '<span class="dn">' + esc(r.driver) + "</span>" + (done && r.rank === 1 ? ' <span class="pill champ">Champion</span>' : "") +
      '<span class="bar"><i style="width:' + Math.max(2, Math.round(100 * (Number(r.total) || 0) / top)) + '%"></i></span></td><td class="tot"><b>' + r.total + "</b></td>" +
      kinds.map(function (k) { return num(kindPts(r, k), false); }).join("") +
      cols.map(function (c) { var v = r.perRace[c.key]; return num(v, v != null && v > 0 && v === lead[c.key]); }).join("") +
      '<td class="stat">' + r.wins + '</td><td class="stat">' + r.podiums + '</td><td class="stat">' + r.fastestLaps + "</td></tr>";
  });
  return h + "</tbody></table></div>";
}
