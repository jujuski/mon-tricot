"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const M = require("../app.js");
const copy = (value) => JSON.parse(JSON.stringify(value));
const project = () => M.createProject("Pull sauge");
const add = (p, frequency = 8, goal = null, name = "Motif") => M.createCounter(p, { name, frequency, goal });
const rows = (p, n) => { for (let i = 0; i < n; i++) M.addRow(p); };
const state = (p) => ({ version: 5, projects: [p], activeId: p.id });
const counts = (p) => p.counters.map(({ currentRows, completedSeries, status }) => [currentRows, completedSeries, status]);

test("trois sous-compteurs simultanés : 8, 6 et 20", () => {
  const p = project(); [8, 6, 20].forEach((f) => add(p, f));
  rows(p, 40);
  assert.equal(p.totalRows, 40);
  assert.deepEqual(counts(p), [[0, 5, "active"], [4, 6, "active"], [0, 2, "active"]]);
  assert.equal(new Set(p.counters.map((c) => c.id)).size, 3);
});

test("passages des rangs 7, 8, 9, 15, 16, 17 et alertes", () => {
  const p = project(); add(p);
  for (let n = 1; n <= 17; n++) {
    const notices = M.addRow(p);
    if ([7, 8, 9, 15, 16, 17].includes(n)) {
      assert.deepEqual(counts(p), [[n % 8, Math.floor(n / 8), "active"]]);
      assert.equal(notices.length, n % 8 === 0 ? 1 : 0);
    }
  }
});

test("création en cours d’ouvrage à zéro, sans rattrapage", () => {
  const p = project(); rows(p, 17); add(p, 6);
  assert.deepEqual(counts(p), [[0, 0, "active"]]);
  M.addRow(p);
  assert.equal(p.totalRows, 18);
  assert.deepEqual(counts(p), [[1, 0, "active"]]);
});

test("fréquence modifiée sans recalcul rétroactif", () => {
  const p = project(); const c = add(p); rows(p, 19);
  M.editCounter(p, c.id, { frequency: 6 });
  assert.deepEqual(counts(p), [[3, 2, "active"]]);
  rows(p, 3);
  assert.deepEqual(counts(p), [[0, 3, "active"]]);
  assert.equal(p.totalRows, 22);
});

test("fréquence incompatible : refus atomique puis correction explicite", () => {
  const p = project(); const c = add(p); rows(p, 15);
  const before = copy(p);
  assert.throws(() => M.editCounter(p, c.id, { frequency: 6 }), /Corrigez explicitement/);
  assert.deepEqual(p, before);
  M.editCounter(p, c.id, { frequency: 6, currentRows: 2 });
  assert.deepEqual(counts(p), [[2, 1, "active"]]);
});

test("pause, reprise et annulation respectent les compteurs concernés", () => {
  const p = project(); const a = add(p, 8); const b = add(p, 6);
  rows(p, 3); M.toggleCounter(p, b.id); rows(p, 4);
  const before = copy(p); M.addRow(p); M.undoRow(p);
  assert.deepEqual(p, before);
  assert.deepEqual(counts(p), [[7, 0, "active"], [3, 0, "paused"]]);
  M.toggleCounter(p, b.id); M.addRow(p);
  assert.deepEqual(counts(p), [[0, 1, "active"], [4, 0, "active"]]);
  assert.equal(p.counters[0].id, a.id);
});

test("objectif atteint : arrêt, annulation exacte, reprise après objectif relevé", () => {
  const p = project(); const c = add(p, 2, 2);
  rows(p, 3); const before = copy(p); const alerts = M.addRow(p);
  assert.equal(alerts.length, 1);
  assert.deepEqual(counts(p), [[0, 2, "finished"]]);
  M.undoRow(p); assert.deepEqual(p, before);
  M.addRow(p); M.addRow(p);
  assert.deepEqual(counts(p), [[0, 2, "finished"]]);
  assert.throws(() => M.toggleCounter(p, c.id), /objectif/);
  M.editCounter(p, c.id, { goal: 3, status: "active" }); M.addRow(p);
  assert.deepEqual(counts(p), [[1, 2, "active"]]);
});

test("annulation aux frontières simultanées et après plusieurs rangs", () => {
  const p = project(); [8, 6, 20].forEach((f) => add(p, f)); rows(p, 119);
  const before = copy(p); assert.equal(M.addRow(p).length, 3);
  M.undoRow(p);
  assert.equal(p.totalRows, before.totalRows);
  assert.deepEqual(p.counters, before.counters);
  assert.deepEqual(p.history, before.history.slice(1));
  M.undoRow(p); assert.equal(p.totalRows, 118);
  assert.deepEqual(counts(p), [[6, 14, "active"], [4, 19, "active"], [18, 5, "active"]]);
});

test("corrections manuelles indépendantes du total et invalidation de l’historique", () => {
  const p = project(); const c = add(p); rows(p, 20);
  M.editCounter(p, c.id, { currentRows: 5, completedSeries: 12, status: "paused" });
  assert.equal(p.totalRows, 20);
  assert.deepEqual(counts(p), [[5, 12, "paused"]]);
  assert.throws(() => M.undoRow(p), /Aucun ajout/);
  const before = copy(p); M.addRow(p); M.undoRow(p); assert.deepEqual(p, before);
});

test("les modifications incompatibles invalident l’ancien historique", () => {
  const mutations = [
    (p, c) => M.editCounter(p, c.id, { frequency: 10 }),
    (p, c) => M.editCounter(p, c.id, { goal: 5 }),
    (p) => add(p),
    (p, c) => M.resetCounter(p, c.id),
    (p, c) => M.deleteCounter(p, c.id),
    (p) => M.resetProject(p),
  ];
  for (const mutate of mutations) {
    const p = project(); const c = add(p); M.addRow(p); mutate(p, c);
    assert.equal(p.history.length, 0);
    assert.throws(() => M.undoRow(p));
  }
});

test("une incohérence d’historique empêche la restauration", () => {
  const p = project(); add(p); M.addRow(p); p.counters[0].status = "paused";
  assert.throws(() => M.undoRow(p), /modifié/);
  assert.equal(p.totalRows, 1); assert.equal(p.counters[0].status, "paused");
  assert.equal(p.history.length, 0);
});

test("réinitialisation et suppression indépendantes", () => {
  const p = project(); const c = add(p, 2, 1); add(p, 6); rows(p, 5);
  M.resetCounter(p, c.id);
  assert.equal(p.totalRows, 5);
  assert.deepEqual(counts(p), [[0, 0, "active"], [5, 0, "active"]]);
  M.deleteCounter(p, c.id);
  assert.equal(p.totalRows, 5); assert.deepEqual(counts(p), [[5, 0, "active"]]);
  M.resetProject(p);
  assert.equal(p.totalRows, 0); assert.deepEqual(counts(p), [[0, 0, "active"]]);
});

test("sauvegarde JSON, rechargement et annulation après rechargement", () => {
  const p = project(); add(p, 8); add(p, 6); rows(p, 23);
  const before = copy(p); M.addRow(p);
  const stored = JSON.stringify(state(p));
  const storage = { getItem: (key) => key === "mon-tricot.v2" ? stored : null };
  const loaded = M.load(storage).state;
  assert.deepEqual(loaded, state(p));
  M.undoRow(loaded.projects[0]); assert.deepEqual(loaded.projects[0], before);
});

test("migration v1 non destructive, plusieurs ouvrages, avancement et sélection", () => {
  const old = { version: 1, activeId: "b", projects: [
    { id: "a", name: "Pull", frequency: 8, totalRows: 17 },
    { id: "b", name: "Écharpe", frequency: 6, totalRows: 15 },
  ] };
  const raw = JSON.stringify(old);
  const data = new Map([["mon-tricot.v1", raw]]);
  const storage = { getItem: (key) => data.get(key) ?? null };
  const result = M.load(storage);
  assert.equal(result.migrated, true);
  assert.equal(result.state.activeId, "b");
  assert.deepEqual(result.state.projects.map((p) => p.totalRows), [17, 15]);
  assert.deepEqual(counts(result.state.projects[0]), [[1, 2, "active"]]);
  assert.deepEqual(counts(result.state.projects[1]), [[3, 2, "active"]]);
  data.set("mon-tricot.v2", JSON.stringify(result.state));
  assert.equal(data.get("mon-tricot.v1"), raw);
  M.addRow(result.state.projects[0]);
  assert.equal(M.load(storage).migrated, false);
  assert.equal(M.load(storage).state.projects[0].totalRows, 17);
});

test("migration aux frontières 7, 8, 9, 15, 16, 17", () => {
  for (const n of [7, 8, 9, 15, 16, 17]) {
    const migrated = M.migrate({ version: 1, activeId: "a", projects: [{ id: "a", name: "Pull", frequency: 8, totalRows: n }] });
    assert.deepEqual(counts(migrated.projects[0]), [[n % 8, Math.floor(n / 8), "active"]]);
    assert.equal(migrated.projects[0].history.length, 0);
  }
});

test("données corrompues et historique altéré refusés", () => {
  assert.throws(() => M.load({ getItem: () => "{" }));
  assert.throws(() => M.load({ getItem: () => { throw new Error("Accès refusé"); } }));
  const p = project(); add(p); M.addRow(p);
  const corrupt = copy(state(p)); corrupt.projects[0].history[0].before.totalRows = 10;
  assert.throws(() => M.validateState(corrupt), /Historique incohérent/);
  const duplicate = copy(state(p)); duplicate.projects.push(copy(p));
  assert.throws(() => M.validateState(duplicate), /dupliqués/);
});

test("fréquences, objectifs, noms et corrections invalides : aucune mutation", () => {
  const p = project(); const c = add(p); M.addRow(p);
  const invalid = [
    { frequency: 0 }, { frequency: -1 }, { frequency: 1.5 }, { frequency: NaN },
    { frequency: Infinity }, { frequency: M.MAX + 1 }, { frequency: "8" },
    { goal: 0 }, { goal: -1 }, { goal: 2.5 }, { goal: "" },
    { name: "   " }, { name: "a".repeat(81) }, { currentRows: 8 },
    { currentRows: -1 }, { currentRows: 1.5 }, { completedSeries: -1 },
    { completedSeries: 1.5 }, { status: "inconnu" },
  ];
  for (const values of invalid) {
    const before = copy(p);
    assert.throws(() => M.editCounter(p, c.id, values), JSON.stringify(values));
    assert.deepEqual(p, before);
  }
  assert.throws(() => M.createProject(" "));
  assert.throws(() => add(p, 0));
  assert.throws(() => add(p, 8, 0));
});

test("objectif inférieur aux séries et objectif atteint avec rangs en cours refusés", () => {
  const p = project(); const c = add(p, 2); rows(p, 5);
  assert.throws(() => M.editCounter(p, c.id, { goal: 1 }), /inférieur/);
  assert.throws(() => M.editCounter(p, c.id, { goal: 2 }), /zéro/);
  M.editCounter(p, c.id, { goal: 2, currentRows: 0 });
  assert.deepEqual(counts(p), [[0, 2, "finished"]]);
});

test("fréquence 1, grandes fréquences libres et protection des limites numériques", () => {
  const p = project(); add(p, 1); add(p, 1000000); rows(p, 3);
  assert.deepEqual(counts(p), [[0, 3, "active"], [3, 0, "active"]]);
  p.totalRows = M.MAX; const before = copy(p);
  assert.throws(() => M.addRow(p), /limite/); assert.deepEqual(p, before);
  const q = project(); const c = add(q, 1);
  M.editCounter(q, c.id, { completedSeries: M.MAX }); const previous = copy(q);
  assert.throws(() => M.addRow(q), /limite/); assert.deepEqual(q, previous);
});

test("historique limité à 100 ajouts, sans perte de l’avancement", () => {
  const p = project(); add(p); rows(p, 105);
  assert.equal(p.history.length, 100);
  assert.doesNotThrow(() => M.validateState(state(p)));
  for (let i = 0; i < 100; i++) M.undoRow(p);
  assert.equal(p.totalRows, 5); assert.throws(() => M.undoRow(p));
});

test("les ouvrages restent indépendants", () => {
  const a = project(); const b = project(); add(a); add(b, 6); rows(a, 17); rows(b, 9);
  M.toggleCounter(a, a.counters[0].id); M.resetProject(a);
  assert.equal(b.totalRows, 9); assert.deepEqual(counts(b), [[3, 1, "active"]]);
  assert.equal(b.history.length, 9);
});

test("annuler après pause, reprise, renommage et rechargement plusieurs heures après", () => {
  const p = project(), a = add(p, 2), b = add(p, 3);
  rows(p, 2);
  M.toggleCounter(p, a.id);
  M.addRow(p);
  M.toggleCounter(p, a.id);
  M.editCounter(p, b.id, {name:"Motif"});
  M.editCounter(p, b.id, {});
  const s = state(p);
  M.startTimer(s,p.id,1000);
  const saved = M.stateForStorage(s, 1000 + 8 * 3600000);
  const q = M.validateState(copy(saved)).projects[0];
  assert.equal(q.history.length,3);
  M.undoRow(q);
  assert.deepEqual(counts(q),[[0,1,"paused"],[2,0,"active"]]);
  M.undoRow(q);
  assert.deepEqual(counts(q),[[1,0,"active"],[1,0,"active"]]);
  assert.equal(q.counters[1].name,"Motif");
  assert.doesNotThrow(()=>M.validateState(state(q)));
  M.undoRow(q);
  assert.equal(q.totalRows,0);
});

test("annulation après pause à la frontière de série et contrôle des transitions", () => {
  const p=project(), a=add(p,2);
  rows(p,2);
  const before=copy(p);
  M.toggleCounter(p,a.id); M.toggleCounter(p,a.id);
  assert.deepEqual(p,before);
  M.toggleCounter(p,a.id);
  const invalid=copy(p);
  invalid.history.at(-1).pauses=["inconnu"];
  assert.throws(()=>M.validateState(state(invalid)),/pause/);
  const q=M.validateState(state(p)).projects[0];
  M.undoRow(q);
  assert.deepEqual(counts(q),[[1,0,"active"]]);
});
