/* Sharing: who can view each public page, with copy links. */
/* These files share one global scope; they load in the order listed in admin/index.html. */
"use strict";

// League settings > Sharing: who can view each page, with its link, and whether to open the league page first at sign-in.
function renderSharing() {
  var lg = state.league; state.sel = null; state.nav = { view: "champ" };
  app.innerHTML = navHtml("l", "s") + '<div class="card"><h2>Sharing</h2><div id="hm" class="muted">Loading…</div></div>';
  bindNav();
  sb.from("championships").select("*").eq("league_id", lg.id).order("created_at", { ascending: false }).then(function (cr) {
    if (cr.error) { $("#hm").innerHTML = '<span class="err">' + esc(dbError(cr.error)) + "</span>"; return; }
    var champs = cr.data || [];
    var champOf = {}; champs.forEach(function (c) { champOf[c.id] = c; });
    drawSharing({ champs: champs, champOf: champOf });
  });
}
function drawSharing(d) {
  var lg = state.league, box = $("#hm"); if (!box) return;
  var rows = [], pub = function (url, name) { return '<div class="row" style="align-items:center;margin:4px 0"><span style="flex:1 1 180px">' + esc(name) + "</span>" + copyBtnHtml(url) + "</div>"; };
  rows.push(pub(pageLink("l", lg.id), "League page"));
  d.champs.forEach(function (c) { rows.push(pub(pageLink("c", c.id), c.name + " page")); });
  var h = '<p class="muted" style="margin:0 0 8px">The public pages, with a link to share each one.</p>' + rows.join("");
  box.className = ""; box.innerHTML = h;
  box.querySelectorAll("[data-hgo]").forEach(function (b) { b.addEventListener("click", function () {
    if (b.dataset.hgo === "league") { renderLeague(); return; }
    state.wantTab = "settings"; openChamp(b.dataset.id);
  }); });
}
/* ---------- public championship and league pages ---------- */
function pageLink(kind, id) { return new URL("../league/?" + kind + "=" + encodeURIComponent(id), location.href).href; }
// kind "c" = a championship page (builds, calendar, results, standings); "l" = the league page.
function pagePublishHtml(kind, row) {
  var what = kind === "c" ? "Championship page" : "League page", link = pageLink(kind, row.id);
  return '<div class="card"><h3 style="margin-top:0">' + what + '</h3>' +
    '<div class="row" style="align-items:center;margin-top:8px"><input readonly id="pgl-' + kind + '" value="' + esc(link) + '" style="flex:1 1 260px" aria-label="Page link">' +
    '<button type="button" data-pgcopy="' + kind + '">Copy link</button><a href="' + esc(link) + '" target="_blank" rel="noopener"><button type="button">Open</button></a></div>' +
    '<p class="muted" style="margin:6px 0 0">' + (kind === "c" ? "Anyone with the link sees this championship\'s calendars, results, standings and the car builds that belong to its cars. It updates as you edit. Driver gamertags are not shown." : "Anyone with the link sees the league profile and its championships. It updates as you edit.") + "</p>" +
    '<div class="msg" id="pgm-' + kind + '"></div></div>';
}
document.addEventListener("click", function (e) {
  var b = e.target.closest && e.target.closest("[data-pgcopy]"); if (!b) return;
  var inp = $("#pgl-" + b.dataset.pgcopy), m = $("#pgm-" + b.dataset.pgcopy); inp.select();
  copyText(inp.value, function (ok) { msg(m, ok ? "Link copied." : "Press Ctrl+C to copy the selected link.", ok ? "ok" : ""); });
});
