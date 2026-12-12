"use strict";
const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../app.js');
const clone=x=>JSON.parse(JSON.stringify(x));
const state=(...projects)=>({version:5,projects,activeId:projects[0]?.id??null});
const project=()=>M.createProject('Pull sauge');

test('doubles appuis : refus à 0, 100 et 999 ms, autorisation exactement à 1000 ms',()=>{
 let now=0; const guard=M.createRowGuard(()=>now),p=project();
 assert.equal(guard.run(()=>M.addRow(p)).accepted,true);
 for(now of [0,100,999]) assert.equal(guard.run(()=>M.addRow(p)).accepted,false);
 assert.equal(p.totalRows,1); now=1000;
 assert.equal(guard.run(()=>M.addRow(p)).accepted,true); assert.equal(p.totalRows,2);
});
test('verrou posé avant l’action : aucune réentrance et erreur sans verrou bloqué',()=>{
 let now=0; const guard=M.createRowGuard(()=>now);
 guard.run(()=>assert.equal(guard.run(()=>assert.fail()).accepted,false));
 now=1000; assert.throws(()=>guard.run(()=>{throw Error('refus');}));
 assert.equal(guard.run(()=>42).value,42);
});
test('trois objectifs simultanés : validation explicite sans toucher à l’historique',()=>{
 const p=project(); for(const [name,frequency] of [['Augmentations',8],['Diminutions',6],['Motif',20]]) M.createCounter(p,{name,frequency,goal:120/frequency});
 for(let i=0;i<120;i++) M.addRow(p);
 assert.equal(M.seriesActions(p).length,3); const history=clone(p.history);
 M.acknowledgeSeries(p); M.acknowledgeSeries(p);
 assert.deepEqual(p.acknowledgedRows,[120]); assert.equal(M.seriesActions(p).length,0); assert.deepEqual(p.history,history);
 assert.deepEqual(M.validateState(state(p)),state(p));
});
test('fin de série non confirmée retrouvée après sauvegarde et rechargement',()=>{
 const p=project(); M.createCounter(p,{name:'Augmentations',frequency:8,goal:1});
 for(let i=0;i<8;i++) M.addRow(p);
 let saved=M.load({getItem:key=>key==='mon-tricot.v2'?JSON.stringify(state(p)):null}).state;
 assert.equal(M.seriesActions(saved.projects[0])[0].name,'Augmentations');
 M.acknowledgeSeries(saved.projects[0]);
 saved=M.load({getItem:()=>JSON.stringify(saved)}).state;
 assert.equal(M.seriesActions(saved.projects[0]).length,0);
});
test('annuler une frontière confirmée puis la retricoter déclenche une nouvelle célébration',()=>{
 const p=project(); M.createCounter(p,{name:'Diminutions',frequency:2,goal:1});
 M.addRow(p); M.addRow(p); M.acknowledgeSeries(p); M.undoRow(p);
 assert.equal(p.totalRows,1); assert.equal(p.counters[0].status,'active'); assert.deepEqual(p.acknowledgedRows,[]);
 M.addRow(p); assert.equal(M.seriesActions(p).length,1); assert.equal(p.counters[0].status,'finished');
});
test('les anciennes confirmations restent valides en annulant plusieurs objectifs',()=>{
 const p=project(); M.createCounter(p,{name:'Augmentations',frequency:2,goal:1}); M.createCounter(p,{name:'Diminutions',frequency:4,goal:1});
 for(let i=0;i<4;i++){M.addRow(p);M.acknowledgeSeries(p);}
 assert.deepEqual(p.acknowledgedRows,[2,4]);
 M.undoRow(p); M.undoRow(p); assert.equal(p.totalRows,2); assert.equal(M.seriesActions(p).length,0);
 M.addRow(p); assert.equal(M.seriesActions(p).length,0);
 M.addRow(p); assert.equal(M.seriesActions(p).length,1);
});
test('pause et objectif atteint : aucune nouvelle célébration pour un compteur qui ne progresse pas',()=>{
 const p=project(); const a=M.createCounter(p,{name:'A',frequency:1,goal:1}),b=M.createCounter(p,{name:'B',frequency:1});
 M.toggleCounter(p,b.id); M.addRow(p); assert.deepEqual(M.seriesActions(p).map(x=>x.id),[a.id]);
 M.acknowledgeSeries(p); M.addRow(p); assert.equal(M.seriesActions(p).length,0);
});
test('confirmation de l’objectif et remise à zéro indépendantes du patron',()=>{
 const p=project(); M.createCounter(p,{name:'Motif',frequency:1,goal:2}); M.setReading(p,{note:'Manche droite'});
 M.addRow(p); M.addRow(p); M.acknowledgeSeries(p);
 assert.deepEqual(p.acknowledgedRows,[2]); M.validateState(state(p));
 M.resetProject(p); assert.deepEqual(p.acknowledgedRows,[]); assert.equal(p.reading.note,'Manche droite');
});
test('repères des notes, page PDF et ligne d’image persistés indépendamment des rangs',()=>{
 const p=project(); M.setPattern(p,{notes:'Monter 80 mailles\n\nTricoter les côtes\nLe corps'});
 M.addPatternFile(p,{id:'doc-1',name:'patron.pdf',type:'application/pdf',size:100});
 M.setReading(p,{fileId:'doc-1',page:4,line:1,marker:62,showMarker:true,note:'Manche droite'});
 M.addRow(p); M.undoRow(p);
 const restored=M.validateState(state(p)).projects[0]; assert.deepEqual(restored.reading,p.reading);
 assert.deepEqual(M.patternLines(p),['Monter 80 mailles','Tricoter les côtes','Le corps']);
});
test('repères invalides refusés sans modifier l’ouvrage',()=>{
 const p=project(); const before=clone(p);
 for(const values of [{page:0},{page:1.2},{page:10000},{fileId:'absent'},{line:1},{marker:-1},{marker:101},{marker:2.4},{showMarker:1},{note:'x'.repeat(301)}]){
  assert.throws(()=>M.setReading(p,values));assert.deepEqual(p,before);
 }
});
test('changer les notes ou retirer le document courant ajuste uniquement le repère incompatible',()=>{
 const p=project();M.setPattern(p,{notes:'A\nB\nC'});M.setReading(p,{line:2,note:'Manche'});
 M.setPattern(p,{notes:'A'});assert.equal(p.reading.line,0);
 M.addPatternFile(p,{id:'doc-1',name:'patron.png',type:'image/png',size:100});
 M.setReading(p,{page:5}); M.removePatternFile(p,'doc-1');
 assert.equal(p.reading.fileId,null);assert.equal(p.reading.page,1);assert.equal(p.reading.note,'Manche');
});
test('migration v4 conserve les fichiers, compteurs, temps et annulation',()=>{
 const p=project();M.createCounter(p,{name:'Motif',frequency:8});M.addRow(p);p.elapsedMs=1234;p.yarnBalls=2.5;
 M.addPatternFile(p,{id:'doc-1',name:'patron.png',type:'image/png',size:100});
 delete p.reading;delete p.acknowledgedRows;
 const raw={version:4,projects:[p],activeId:p.id};const before=clone(raw);
 const loaded=M.load({getItem:key=>key==='mon-tricot.v2'?JSON.stringify(raw):null});
 assert.equal(loaded.migrated,true);assert.equal(loaded.state.version,5);
 const restored=loaded.state.projects[0];assert.equal(restored.reading.fileId,'doc-1');assert.equal(restored.elapsedMs,1234);assert.equal(restored.yarnBalls,2.5);
 M.undoRow(restored);assert.equal(restored.totalRows,0);assert.deepEqual(raw,before);
});
test('refus des confirmations et repères corrompus dans le nouveau schéma',()=>{
 const p=project();M.addRow(p);
 for(const patch of [{acknowledgedRows:[2]},{acknowledgedRows:[1,1]},{acknowledgedRows:null},{reading:null},{reading:{...p.reading,page:0}}]){
  assert.throws(()=>M.validateState(state({...p,...patch})));
 }
});

test('cinq augmentations de huit rangs : aucun confetti aux rangs 8/16/24/32, objectif au rang 40',()=>{
 const p=project();M.createCounter(p,{name:'Augmentations',frequency:8,goal:5});
 for(let row=1;row<=40;row++){
  M.addRow(p);
  assert.equal(M.seriesActions(p).length,row===40?1:0);
  if(row%8===0) assert.equal(p.counters[0].notice,true);
 }
 assert.equal(p.counters[0].status,'finished');
});
test('sans objectif : les répétitions donnent des rappels mais jamais de confettis',()=>{
 const p=project();M.createCounter(p,{name:'Diminutions',frequency:2});
 for(let row=1;row<=20;row++){
  M.addRow(p);assert.equal(M.seriesActions(p).length,0);M.acknowledgeSeries(p);
 }
 assert.equal(p.counters[0].completedSeries,10); assert.equal(p.counters[0].notice,true);assert.deepEqual(p.acknowledgedRows,[]);
});
