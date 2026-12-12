"use strict";
const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../app.js');
const setup=()=>{const a=M.createProject('Pull'),b=M.createProject('Bonnet');return {a,b,s:{version:5,projects:[a,b],activeId:a.id}};};

test('ouvrir un ouvrage démarre son chrono, quitter arrête et rouvrir cumule',()=>{
 const {a,s}=setup();
 M.syncSessionTimer(s,{projectId:a.id},1000); assert.equal(a.timerStartedAt,1000);
 M.syncSessionTimer(s,{},6000); assert.equal(a.elapsedMs,5000); assert.equal(a.timerStartedAt,null);
 assert.equal(M.elapsedTime(a,99000),5000);
 M.syncSessionTimer(s,{projectId:a.id},100000); M.syncSessionTimer(s,{},103000);
 assert.equal(a.elapsedMs,8000);
});
test('changer de projet arrête le précédent au même instant',()=>{
 const {a,b,s}=setup();
 M.syncSessionTimer(s,{projectId:a.id},1000); M.syncSessionTimer(s,{projectId:b.id},5000);
 assert.equal(a.elapsedMs,4000); assert.equal(a.timerStartedAt,null); assert.equal(b.timerStartedAt,5000);
 M.syncSessionTimer(s,{},8000); assert.equal(b.elapsedMs,3000);
});
test('arrière-plan et fermeture suspendent, retour visible reprend sans compter l’absence',()=>{
 const {a,s}=setup();
 M.syncSessionTimer(s,{projectId:a.id},1000);
 M.syncSessionTimer(s,{projectId:a.id,visible:false},4000);
 M.syncSessionTimer(s,{projectId:a.id,visible:false},5000);
 assert.equal(a.elapsedMs,3000);
 M.syncSessionTimer(s,{projectId:a.id},100000);
 assert.equal(M.elapsedTime(a,101000),4000);
});
test('pause manuelle respectée au retour et reprise sans double départ',()=>{
 const {a,s}=setup();
 M.syncSessionTimer(s,{projectId:a.id},1000);
 M.syncSessionTimer(s,{projectId:a.id,paused:true},3000);
 M.syncSessionTimer(s,{projectId:a.id,visible:false,paused:true},4000);
 M.syncSessionTimer(s,{projectId:a.id,paused:true},8000);
 assert.equal(a.timerStartedAt,null); assert.equal(a.elapsedMs,2000);
 M.syncSessionTimer(s,{projectId:a.id},10000);
 assert.equal(M.syncSessionTimer(s,{projectId:a.id},11000),false);
 assert.equal(a.timerStartedAt,10000);
});
test('sauvegarde figée : ni les heures hors application ni un arrêt brutal ne sont comptés',()=>{
 const {a,s}=setup(); M.createCounter(a,{name:'Motif',frequency:8}); M.addRow(a);
 M.syncSessionTimer(s,{projectId:a.id},1000);
 const saved=M.stateForStorage(s,5000);
 assert.equal(a.timerStartedAt,1000); assert.equal(a.elapsedMs,0);
 assert.equal(saved.projects[0].timerStartedAt,null); assert.equal(saved.projects[0].elapsedMs,4000);
 const loaded=M.load({getItem:key=>key==='mon-tricot.v2'?JSON.stringify(saved):null}).state;
 assert.equal(M.elapsedTime(loaded.projects[0],1000000),4000);
 M.undoRow(loaded.projects[0]); assert.equal(loaded.projects[0].totalRows,0); assert.equal(loaded.projects[0].elapsedMs,4000);
});
test('points de sauvegarde successifs sans double comptage et sans mutation des notes',()=>{
 const {a,s}=setup(); M.setPattern(a,{notes:'Taille M'});
 M.syncSessionTimer(s,{projectId:a.id},1000);
 assert.equal(M.stateForStorage(s,11000).projects[0].elapsedMs,10000);
 assert.equal(M.stateForStorage(s,21000).projects[0].elapsedMs,20000);
 M.syncSessionTimer(s,{},22000); assert.equal(a.elapsedMs,21000); assert.equal(a.pattern.notes,'Taille M');
});
test('une ouverture invalide ne doit pas arrêter une séance valide',()=>{
 const {a,s}=setup(); M.syncSessionTimer(s,{projectId:a.id},1000);
 assert.throws(()=>M.syncSessionTimer(s,{projectId:'absent'},2000));
 assert.equal(a.timerStartedAt,1000);
});
