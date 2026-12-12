"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const M = require("../app.js");
const clone = (value) => JSON.parse(JSON.stringify(value));
const state = (...projects) => ({version:5,projects,activeId:projects[0]?.id ?? null});
const project = () => M.createProject("Pull sauge");

test("anciens ouvrages v2 : temps et pelotes à zéro, rangs et historique conservés", () => {
  const p = project(); M.createCounter(p,{name:"Motif",frequency:8});
  for(let i=0;i<9;i++) M.addRow(p);
  delete p.elapsedMs; delete p.timerStartedAt; delete p.yarnBalls;
  const raw={version:2,projects:[p],activeId:p.id};
  const loaded=M.load({getItem:key=>key==="mon-tricot.v2" ? JSON.stringify(raw) : null});
  assert.equal(loaded.migrated,true); assert.equal(loaded.state.version,5);
  const restored=loaded.state.projects[0];
  assert.equal(restored.elapsedMs,0); assert.equal(restored.timerStartedAt,null); assert.equal(restored.yarnBalls,0);
  assert.equal(restored.totalRows,9); assert.equal(restored.history.length,9);
  M.undoRow(restored); assert.equal(restored.totalRows,8);
});

test("nouvel ouvrage : chrono arrêté et zéro pelote", () => {
  const p=project(); assert.equal(p.elapsedMs,0); assert.equal(p.timerStartedAt,null); assert.equal(p.yarnBalls,0);
  assert.equal(M.elapsedTime(p,1000),0);
});

test("chronomètre : démarrer, mettre en pause et reprendre sans compter la pause", () => {
  const p=project(); const s=state(p);
  M.startTimer(s,p.id,10000);
  assert.equal(M.elapsedTime(p,15000),5000);
  M.pauseTimer(p,18000); assert.equal(p.elapsedMs,8000); assert.equal(p.timerStartedAt,null);
  assert.equal(M.elapsedTime(p,100000),8000);
  M.startTimer(s,p.id,200000); assert.equal(M.elapsedTime(p,205000),13000);
  M.pauseTimer(p,206000); assert.equal(p.elapsedMs,14000);
});

test("démarrer un autre projet met le précédent en pause sans temps compté deux fois", () => {
  const a=project(), b=project(); const s=state(a,b);
  M.startTimer(s,a.id,1000); M.startTimer(s,b.id,5000);
  assert.equal(a.elapsedMs,4000); assert.equal(a.timerStartedAt,null);
  assert.equal(M.elapsedTime(b,9000),4000);
  M.startTimer(s,b.id,10000); assert.equal(b.timerStartedAt,5000);
  assert.doesNotThrow(()=>M.validateState(s));
});

test("un changement de sélection ne démarre et n’arrête aucun chrono", () => {
  const a=project(),b=project(); const s=state(a,b); M.startTimer(s,a.id,1000);
  s.activeId=b.id;
  assert.equal(M.elapsedTime(a,5000),4000); assert.equal(b.timerStartedAt,null);
});

test("le chronomètre continue après fermeture/rechargement", () => {
  const p=project(); const s=state(p); M.startTimer(s,p.id,1000);
  M.updateProject(p,{name:p.name,yarnBalls:2.5});
  const loaded=M.load({getItem:key=>key==="mon-tricot.v2" ? JSON.stringify(s) : null}).state;
  assert.equal(loaded.version,5);
  assert.equal(M.elapsedTime(loaded.projects[0],11000),10000);
  assert.equal(loaded.projects[0].yarnBalls,2.5);
});

test("pelotes et nom modifiables sans perdre les rangs ni leur annulation", () => {
  const p=project(); M.createCounter(p,{name:"Motif",frequency:8}); M.addRow(p);
  const history=clone(p.history); M.updateProject(p,{name:"Pull terminé",yarnBalls:3.75});
  assert.equal(p.yarnBalls,3.75); assert.equal(p.name,"Pull terminé"); assert.deepEqual(p.history,history);
  M.undoRow(p); assert.equal(p.totalRows,0); assert.equal(p.yarnBalls,3.75); assert.equal(p.name,"Pull terminé");
});

test("valeurs de pelotes invalides : modification refusée sans mutation", () => {
  const p=project();
  for(const yarnBalls of [-1,NaN,Infinity,"2",null,1000001,1.001,1e-10]) {
    const before=clone(p); assert.throws(()=>M.updateProject(p,{name:"Autre",yarnBalls})); assert.deepEqual(p,before);
  }
  M.updateProject(p,{name:p.name,yarnBalls:0.29}); assert.equal(p.yarnBalls,0.29);
});

test("temps et pelotes invalides : chargement local refusé", () => {
  for(const patch of [{elapsedMs:-1},{elapsedMs:1.5},{elapsedMs:null},{timerStartedAt:-1},{timerStartedAt:"1000"},{yarnBalls:-2},{yarnBalls:null}]) {
    const p=project(); Object.assign(p,patch);
    assert.throws(()=>M.load({getItem:()=>JSON.stringify(state(p))}));
  }
  const p=project(); delete p.yarnBalls; assert.throws(()=>M.validateState(state(p)),/incomplet/);
});

test("deux chronomètres en marche : sauvegarde locale refusée", () => {
  const a=project(),b=project(); a.timerStartedAt=1000; b.timerStartedAt=2000;
  assert.throws(()=>M.validateState(state(a,b)),/seul chronomètre/);
});

test("annuler un rang conserve exactement le temps et les pelotes", () => {
  const p=project(); const s=state(p); M.createCounter(p,{name:"Motif",frequency:1});
  M.startTimer(s,p.id,1000); M.updateProject(p,{name:p.name,yarnBalls:2.5});
  M.addRow(p); M.pauseTimer(p,10000); M.undoRow(p);
  assert.equal(p.elapsedMs,9000); assert.equal(p.timerStartedAt,null); assert.equal(p.yarnBalls,2.5);
  assert.equal(p.totalRows,0); assert.equal(p.counters[0].completedSeries,0);
});

test("réinitialiser les rangs conserve le temps et les pelotes ; réinitialiser le temps conserve les rangs", () => {
  const p=project(); const s=state(p); M.startTimer(s,p.id,1000); M.addRow(p);
  M.updateProject(p,{name:p.name,yarnBalls:4}); M.resetProject(p);
  assert.equal(p.timerStartedAt,1000); assert.equal(p.yarnBalls,4);
  M.addRow(p); M.resetTimer(p);
  assert.equal(p.totalRows,1); assert.equal(p.elapsedMs,0); assert.equal(p.timerStartedAt,null); assert.equal(p.yarnBalls,4);
  assert.equal(p.history.length,1);
});

test("suppression de l’ouvrage actif : les autres projets et leur historique sont intacts", () => {
  const a=project(),b=project(),c=project(); const s=state(a,b,c);
  M.addRow(b); M.startTimer(s,a.id,1000); const before=clone(b);
  M.deleteProject(s,a.id); assert.equal(s.activeId,b.id); assert.deepEqual(b,before); assert.equal(s.projects.length,2);
  assert.doesNotThrow(()=>M.validateState(s));
});

test("suppression inactive, dernière sélection et état vide", () => {
  const a=project(),b=project(),c=project(); const s=state(a,b,c); s.activeId=c.id;
  M.deleteProject(s,b.id); assert.equal(s.activeId,c.id);
  M.deleteProject(s,c.id); assert.equal(s.activeId,a.id);
  M.deleteProject(s,a.id); assert.deepEqual(s,{version:5,projects:[],activeId:null});
  const before=clone(s); assert.throws(()=>M.deleteProject(s,"absent")); assert.deepEqual(s,before);
});

test("affichage des durées et protection contre les horloges/limites invalides", () => {
  assert.equal(M.formatTime(0),"00:00:00"); assert.equal(M.formatTime(3661000),"01:01:01");
  assert.equal(M.formatTime(100*3600000),"100:00:00");
  const p=project(); p.timerStartedAt=10000;
  assert.equal(M.elapsedTime(p,5000),0);
  p.elapsedMs=M.MAX; assert.equal(M.elapsedTime(p,20000),M.MAX);
  assert.throws(()=>M.elapsedTime(p,-1));
});
