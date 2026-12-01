/* Home: the admin landing page with the quick actions and the next race. */
/* These files share one global scope; they load in the order listed in admin/index.html. */
"use strict";

function whenText(iso) {
  try { return new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso)); } catch (e) { return String(iso); }
}
function renderHome() {
  var lg = state.league; state.sel = null; state.nav = { view: "champ" };
  app.innerHTML = navHtml("h") + '<div class="card hero"><div class="adminflag">Admin home</div><h2 style="margin:0">' + esc(lg && lg.name ? lg.name : "League") + '</h2><div id="hm" class="muted" style="margin-top:8px">Loading…</div></div><div id="hcols" class="cols"></div>';
  bindNav();
  var lid = lg.id, now = Date.now();
  sb.from("championships").select("*").eq("league_id", lid).order("created_at", { ascending: false }).then(function (cr) {
    if (cr.error) { $("#hm").innerHTML = '<span class="err">' + esc(dbError(cr.error)) + "</span>"; return; }
    var champs = cr.data || [], cids = champs.map(function (c) { return c.id; });
    var sP = cids.length ? sb.from("seasons").select("*").in("championship_id", cids) : Promise.resolve({ data: [] });
    sP.then(function (sr) {
      var seasons = sr.data || [], sids = seasons.map(function (x) { return x.id; });
      var eP = sids.length ? sb.from("events").select("id,season_id,name,round_number,starts_at,lobby_opens_at,status,track_layout_id").in("season_id", sids) : Promise.resolve({ data: [] });
      eP.then(function (er) {
        var evs = (er.data || []).filter(function (e) { return e.status !== "cancelled" && e.starts_at; });
        var seasonOf = {}; seasons.forEach(function (x) { seasonOf[x.id] = x; });
        var champOf = {}; champs.forEach(function (c) { champOf[c.id] = c; });
        // A round that started earlier today still counts as the next one, until the day is over.
        var dayStart = new Date(now).setHours(0, 0, 0, 0);
        var up = evs.filter(function (e) { return new Date(e.starts_at).getTime() >= dayStart; }).sort(function (a, b) { return a.starts_at < b.starts_at ? -1 : 1; });
        var past = evs.filter(function (e) { return new Date(e.starts_at).getTime() < now; }).sort(function (a, b) { return a.starts_at < b.starts_at ? 1 : -1; }).slice(0, 12);
        var next = up[0] || null;
        var rP = past.length ? sb.from("races").select("id,event_id,name,sort_order").in("event_id", past.map(function (e) { return e.id; })) : Promise.resolve({ data: [] });
        rP.then(function (rr) {
          var races = (rr.data || []).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
          var xP = races.length ? sb.from("results").select("race_id").in("race_id", races.map(function (r) { return r.id; })) : Promise.resolve({ data: [] });
          xP.then(function (xr) {
            var scored = {}; (xr.data || []).forEach(function (x) { scored[x.race_id] = true; });
            // The oldest recent round that still has a race without results is the next one to enter.
            var todo = null, todoBy = {};
            past.slice().reverse().forEach(function (e) { var sn = seasonOf[e.season_id], r = races.filter(function (q) { return q.event_id === e.id && !scored[q.id]; })[0]; if (r && sn && !todoBy[sn.championship_id]) todoBy[sn.championship_id] = { ev: e, race: r }; });
            past.slice().reverse().some(function (e) { var r = races.filter(function (q) { return q.event_id === e.id && !scored[q.id]; })[0]; if (r) { todo = { ev: e, race: r }; return true; } return false; });
            var ids = []; [next, todo && todo.ev].forEach(function (e) { if (e && e.track_layout_id && ids.indexOf(e.track_layout_id) < 0) ids.push(e.track_layout_id); });
            var tP = ids.length ? sb.from("track_layouts").select("id,name,track_venues(name)").in("id", ids) : Promise.resolve({ data: [] });
            tP.then(function (tr) {
              var tn = {}; (tr.data || []).forEach(function (t) { tn[t.id] = (t.track_venues && t.track_venues.name ? t.track_venues.name + " · " : "") + t.name; });
              // Latest results and standings come from the same function the public league page uses, so the two always agree.
              sb.rpc("public_league", { lid: lid }).then(function (pr) {
                drawHome({ champs: champs, seasons: seasons, seasonOf: seasonOf, champOf: champOf, next: next, todo: todo, todoBy: todoBy, tn: tn, pub: pr.error ? null : pr.data });
              });
            });
          });
        });
      });
    });
  });
}
function drawHome(d) {
  var lg = state.league, box = $("#hm"); if (!box) return;
  function label(e) { var s = d.seasonOf[e.season_id], c = s && d.champOf[s.championship_id]; return [e.round_number ? "Round " + e.round_number : (e.name || "Round"), d.tn[e.track_layout_id]].filter(Boolean).join(" · ") + (c ? " — " + c.name + (s ? " · " + s.name : "") : ""); }
  var h = '<div class="row" style="margin:0 0 4px;align-items:stretch">';
  h += d.todo && d.champs.length === 1 ? '<button class="primary" type="button" id="hres">' + FCMFlair.ico("flag") + 'Enter results: ' + esc(label(d.todo.ev).split(" — ")[0]) + "</button>" : '<button class="primary" type="button" id="hres">' + FCMFlair.ico("flag") + 'Enter results</button>';
  h += '<button type="button" id="hround"' + (d.champs.length ? "" : " disabled") + '>' + FCMFlair.ico("plus") + 'Add a round</button><button type="button" id="hcal"' + (d.champs.length ? "" : " disabled") + '>' + FCMFlair.ico("calendar") + 'Calendar and rounds</button><button type="button" id="hchamp">' + FCMFlair.ico("championships") + 'New championship</button><a href="' + esc(pageLink("l", lg.id)) + '" target="_blank" rel="noopener"><button type="button">' + FCMFlair.ico("eye") + 'View league page</button></a></div>';
  h += '<div class="card" id="hpick" hidden style="margin:10px 0 0"></div>';
  if (!d.todo && d.champs.length) h += '<p class="muted" style="margin:6px 0 0">Every recent round has its results.</p>';
  var todayRace = d.next && new Date(d.next.starts_at).toDateString() === new Date().toDateString();
  var main = '<h3 class="sec">' + FCMFlair.ico(todayRace ? "clock" : "calendar", 18) + (todayRace ? "Today's race" : "Next race") + "</h3>";
  if (d.next) {
    var nd = new Date(d.next.starts_at);
    main += FCMFlair.nextTile({ iso: d.next.starts_at, kicker: nextHead(d.next), title: d.tn[d.next.track_layout_id] || "Track to be announced", sub: whenText(d.next.starts_at) + (d.next.lobby_opens_at ? " · Lobby opens " + new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(d.next.lobby_opens_at)) : "") }) +
      '<div class="row" style="margin-top:8px"><button type="button" id="hopen">Open this round</button></div>';
  } else main += '<p class="muted" style="margin:0">' + (d.champs.length ? "No upcoming rounds are scheduled." : "No championships yet.") + "</p>";
  function nextHead(e) { var s = d.seasonOf[e.season_id], c = s && d.champOf[s.championship_id]; return (c ? c.name + " · " : "") + (e.round_number ? "Round " + e.round_number : (e.name || "Round")); }
  // The sidebar: the top three of the latest round and of the standings, as on the public league page.
  var side = "", pub = d.pub || {};
  var latest = pub.latest || [], stand = (pub.standings || []).filter(function (x) { return x.rows && x.rows.length; });
  function rankIt(r, i, a) { var rk = 0, prev = null; for (var k = 0; k <= i; k++) { var sg = [a[k].points, a[k].wins, a[k].podiums].join("|"); if (sg !== prev) { rk = k + 1; prev = sg; } } return Object.assign({ rank: rk }, r); }
  function ranked(rows, pts) { var rank = 0, prev = null; return '<ol class="rk">' + rows.map(function (r, i) { var sig = pts ? [r.points, r.wins, r.podiums].join("|") : String(r.position); if (sig !== prev) { rank = i + 1; prev = sig; } return "<li><span><b>" + (pts ? rank : r.position) + "</b>" + esc(r.driver) + "</span>" + (pts ? "<em>" + esc(+Number(r.points).toFixed(2)) + "</em>" : "") + "</li>"; }).join("") + "</ol>"; }
  if (latest.length) {
    side += '<h3 class="sec">' + FCMFlair.ico("results", 18) + 'Latest results</h3>' + latest.map(function (r) {
      var top = ((r.races || [])[0] || { results: [] }).results.filter(function (y) { return y.position != null && y.position <= 3; });
      return '<div class="card" style="margin:0 0 12px"><div class="rnd">' + esc(r.championship + (r.round ? " · Round " + r.round : "")) + "</div>" + (top.length ? ranked(top, false) : '<span class="muted">No results yet.</span>') + "</div>";
    }).join("");
  }
  if (stand.length) {
    side += '<h3 class="sec">' + FCMFlair.ico("standings", 18) + 'Standings</h3>' + stand.map(function (x) {
      return '<div class="card" style="margin:0 0 12px"><div class="rnd">' + esc(x.championship + (x.season ? " · " + x.season : "")) + "</div>" + FCMFlair.podium(x.rows.slice(0, 3).map(function (r, i, a) { var rk = 0, pv = null; return r; }).map(rankIt)) + "</div>";
    }).join("");
  }
  box.className = ""; box.innerHTML = h;
  var cols = $("#hcols"); if (cols) cols.innerHTML = '<div class="col">' + main + "</div>" + (side ? '<aside class="col">' + side + "</aside>" : "");
  FCMFlair.tick();
  // With more than one championship, ask which one before going anywhere.
  function choose(kind) {
    var pk = $("#hpick"); if (!pk) return;
    if (pk.dataset.kind === kind && !pk.hidden) { pk.hidden = true; pk.dataset.kind = ""; return; }
    pk.dataset.kind = kind; pk.hidden = false;
    pk.innerHTML = '<b>Which championship?</b><div class="list" style="margin-top:6px">' +
      d.champs.map(function (c) {
        var t = d.todoBy[c.id];
        var sub = kind === "results" ? (t ? label(t.ev).split(" — ")[0] + " needs results" : "All recent rounds have results") : (c.status ? c.status : "");
        return '<button type="button" class="item pick' + (kind === "results" && t ? " todo" : "") + '" data-pickc="' + esc(c.id) + '"><span><b>' + esc(c.name) + "</b>" + (sub ? '<span class="sub">' + esc(sub) + "</span>" : "") + '</span><span class="go" aria-hidden="true">&rsaquo;</span></button>';
      }).join("") + "</div>";
    pk.querySelectorAll("[data-pickc]").forEach(function (b) { b.addEventListener("click", function () {
      var id = b.dataset.pickc;
      if (kind === "results") { var t = d.todoBy[id]; if (t) { openChamp(id, { view: "race", rid: t.race.id }); return; } state.wantTab = "results"; openChamp(id); }
      else { state.wantTab = "seasons"; openChamp(id); }
    }); });
  }
  $("#hres").addEventListener("click", function () {
    if (d.champs.length > 1) { choose("results"); return; }
    var only = d.champs[0], t = only && d.todoBy[only.id];
    if (t) { openChamp(only.id, { view: "race", rid: t.race.id }); return; }
    if (only) { state.wantTab = "results"; openChamp(only.id); return; }
    goResults();
  });
  $("#hround").addEventListener("click", function () {
    if (d.champs.length > 1) { choose("round"); return; }
    if (d.champs[0]) { state.wantTab = "seasons"; openChamp(d.champs[0].id); }
  });
  $("#hcal").addEventListener("click", function () {
    if (d.champs.length > 1) { choose("cal"); return; }
    if (d.champs[0]) { state.wantTab = "seasons"; openChamp(d.champs[0].id); }
  });
  $("#hchamp").addEventListener("click", function () { state.focusNew = true; loadChamps(); });
  var ho = $("#hopen"); if (ho) ho.addEventListener("click", function () { var sn = d.seasonOf[d.next.season_id]; if (sn) openChamp(sn.championship_id, { view: "season", sid: sn.id }); });
}
