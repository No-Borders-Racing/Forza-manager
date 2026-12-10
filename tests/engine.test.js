const test = require("node:test"), assert = require("node:assert/strict");
const E = require("../results/engine.js");
const sys = { table: { 1: 25, 2: 18, 3: 15 }, fastestLap: 1, status: { dnf: 0 } };
const race = (results, extra) => Object.assign({ id: "a", name: "Race", results }, extra || {});
const round = (...races) => [{ id: "r1", name: "R1", races }];

test("points come from the table and the fastest-lap bonus", () => {
  assert.equal(E.resultPoints(sys, { position: 1 }, false), 25);
  assert.equal(E.resultPoints(sys, { position: 2, fastestLap: true }, false), 19);
  assert.equal(E.resultPoints(sys, { position: 9 }, false), 0, "off-table position scores 0");
});

test("a doubled race doubles base and bonus", () => {
  assert.equal(E.resultPoints(sys, { position: 1, fastestLap: true }, true), 52);
});

test("DSQ and DNS never earn the fastest-lap bonus", () => {
  assert.equal(E.resultPoints(sys, { position: null, status: "dsq", fastestLap: true }, false), 0);
  assert.equal(E.resultPoints(sys, { position: null, status: "dns", fastestLap: true }, false), 0);
});

test("arrangeRace: a DSQ driver cannot hold the fastest lap", () => {
  const out = E.arrangeRace([
    { driver: "A", position: 1, status: "finished", bestLapMs: 90000 },
    { driver: "B", status: "dsq", bestLapMs: 80000 }
  ]);
  assert.equal(out.find(r => r.driver === "A").fastestLap, true);
  assert.equal(out.find(r => r.driver === "B").fastestLap, false);
});

test("arrangeRace: finishers are renumbered 1..n by the game's order", () => {
  const out = E.arrangeRace([{ driver: "X", position: 5 }, { driver: "Y", position: 2 }]);
  assert.deepEqual(out.map(r => [r.driver, r.position]), [["Y", 1], ["X", 2]]);
});

test("arrangeRace dnfRank: DNFs with a lap rank after finishers, those without become DNS", () => {
  const out = E.arrangeRace([
    { driver: "A", position: 1, status: "finished", bestLapMs: 90000 },
    { driver: "B", status: "dnf", bestLapMs: 95000 },
    { driver: "C", status: "dnf", bestLapMs: 92000 },
    { driver: "D", status: "dnf" }
  ], { dnfRank: true });
  assert.deepEqual(out.map(r => [r.driver, r.position, r.status]), [["A", 1, null], ["C", 2, "dnf"], ["B", 3, "dnf"], ["D", null, "dns"]]);
});

test("a ranked DNF scores for the position it holds", () => {
  assert.equal(E.resultPoints(sys, { position: 2, status: "dnf" }, false), 18);
  assert.equal(E.resultPoints(sys, { position: null, status: "dnf" }, false), 0);
});

test("standings: totals, ordering and shared ranks", () => {
  const s = E.standings(sys, round(race([{ driver: "Zed", position: 1 }, { driver: "amy", position: 2 }, { driver: "b", position: 5 }, { driver: "a", position: 6 }])));
  assert.deepEqual(s.rows.map(r => [r.driver, r.total, r.rank]), [["Zed", 25, 1], ["amy", 18, 2], ["a", 0, 3], ["b", 0, 3]]);
});

test("standings: a per-race points system overrides the championship's", () => {
  const alt = { table: { 1: 10 }, fastestLap: null, status: {} };
  const s = E.standings(sys, round(race([{ driver: "A", position: 1 }], { system: alt })));
  assert.equal(s.rows[0].total, 10);
});

test("standings: wins and podiums count only finishers", () => {
  const s = E.standings(sys, round(race([{ driver: "A", position: 1, status: "dsq" }, { driver: "B", position: 2 }])));
  const a = s.rows.find(r => r.driver === "A"), b = s.rows.find(r => r.driver === "B");
  assert.equal(a.wins, 0); assert.equal(b.podiums, 1);
});

test("standings: equal on points, wins and podiums shares a rank", () => {
  const rs = [{ id: "r", name: "R", races: [
    race([{ driver: "B", position: 1 }, { driver: "A", position: 2 }], { id: "x" }),
    race([{ driver: "A", position: 1 }, { driver: "B", position: 2 }], { id: "y" })] }];
  const s = E.standings(sys, rs);
  assert.deepEqual(s.rows.map(r => r.rank), [1, 1], "equal on points, wins and podiums shares a rank");
});
