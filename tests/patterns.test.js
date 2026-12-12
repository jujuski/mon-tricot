"use strict";
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const M=require('../app.js');
const D=require('../documents.js');
const state=(...projects)=>({version:5,projects,activeId:projects[0]?.id??null});
const file=(id='doc-1')=>({id,name:'Patron.pdf',type:'application/pdf',size:1024});
const sample=(name,bytes,type='text/plain')=>new File([new Uint8Array(bytes)],name,{type});

test('patron vide indépendant pour chaque ouvrage',()=>{
 const a=M.createProject('Pull'),b=M.createProject('Bonnet');
 M.setPattern(a,{title:'Mon pull',notes:'Taille M',link:'https://example.com/pull'});
 assert.equal(b.pattern.title,''); assert.deepEqual(b.pattern.files,[]);
 assert.equal(M.validateState(state(a,b)).projects[0].pattern.notes,'Taille M');
});
test('migration v3 : rangs, historique, temps et pelotes conservés',()=>{
 const p=M.createProject('Pull'); M.createCounter(p,{name:'Motif',frequency:8});
 for(let i=0;i<9;i++) M.addRow(p);
 M.updateProject(p,{name:'Pull',yarnBalls:2.5}); p.elapsedMs=12345;
 delete p.pattern;
 const raw={version:3,projects:[p],activeId:p.id};
 const loaded=M.load({getItem:key=>key==='mon-tricot.v2'?JSON.stringify(raw):null});
 assert.equal(loaded.migrated,true); const restored=loaded.state.projects[0];
 assert.deepEqual(restored.pattern,{title:'',link:'',notes:'',files:[]});
 assert.equal(restored.elapsedMs,12345); assert.equal(restored.yarnBalls,2.5);
 M.undoRow(restored); assert.equal(restored.totalRows,8); assert.equal(restored.counters[0].completedSeries,1);
 assert.equal(raw.version,3); assert.equal(p.totalRows,9);
});
test('patron : valeurs et liens invalides refusés sans mutation',()=>{
 const p=M.createProject('Pull'); const before=JSON.stringify(p);
 for(const values of [{link:'javascript:alert(1)'},{link:'data:text/html,test'},{link:'file:///tmp/patron.pdf'},{link:'/patron.pdf'},{title:'x'.repeat(121)},{notes:'x'.repeat(50001)},{notes:null}]) {
  assert.throws(()=>M.setPattern(p,values)); assert.equal(JSON.stringify(p),before);
 }
});
test('les notes et documents survivent à l’annulation et à la remise à zéro',()=>{
 const p=M.createProject('Pull'); M.addRow(p);
 M.setPattern(p,{notes:'Mon repère'}); M.addPatternFile(p,file());
 M.undoRow(p); assert.equal(p.totalRows,0); assert.equal(p.pattern.notes,'Mon repère');
 M.resetProject(p); assert.equal(p.pattern.files.length,1);
});
test('persistance locale du patron : notes et références sans contenu binaire',()=>{
 const p=M.createProject('Pull'); M.setPattern(p,{notes:'Explications\nTaille M'}); M.addPatternFile(p,file());
 const s=state(p); const raw=JSON.stringify(s);
 const restored=M.load({getItem:key=>key==='mon-tricot.v2'?raw:null});
 assert.deepEqual(restored.state,s); assert.equal(restored.migrated,false);
 assert.deepEqual(restored.state.projects[0].pattern,p.pattern);
});
test('documents : limites, doublons et métadonnées invalides',()=>{
 const p=M.createProject('Pull');
 for(let i=0;i<10;i++) M.addPatternFile(p,file('doc-'+i));
 assert.throws(()=>M.addPatternFile(p,file('doc-11'))); assert.equal(p.pattern.files.length,10);
 const q=M.createProject('Bonnet'); M.addPatternFile(q,file());
 assert.throws(()=>M.addPatternFile(q,file()));
 for(const change of [{size:-1},{size:D.MAX_FILE_BYTES+1},{type:'text/html'},{id:'../file'},{name:''}]) assert.throws(()=>M.addPatternFile(q,{...file('other'),...change}));
 M.removePatternFile(q,'doc-1'); assert.equal(q.pattern.files.length,0);
 assert.throws(()=>M.removePatternFile(q,'absent'));
});
test('un document ne peut être partagé implicitement entre deux ouvrages',()=>{
 const a=M.createProject('Pull'),b=M.createProject('Bonnet');
 M.addPatternFile(a,file()); M.addPatternFile(b,file());
 assert.throws(()=>M.validateState(state(a,b)));
});
test('PDF et images reconnus par signature, même avec un type MIME absent ou erroné',async()=>{
 const fixtures=[['patron.pdf',[37,80,68,70,45,49,46,55],'application/pdf'],['photo.png',[137,80,78,71,13,10,26,10],'image/png'],['photo.jpg',[255,216,255,224],'image/jpeg'],['photo.webp',[82,73,70,70,0,0,0,0,87,69,66,80],'image/webp']];
 for(const [name,bytes,type] of fixtures) assert.equal((await D.inspectFile(sample(name,bytes))).type,type);
});
test('faux PDF, SVG, fichier vide, fichier trop gros et nom invalide refusés',async()=>{
 await assert.rejects(D.inspectFile(sample('faux.pdf',[60,104,116,109,108,62],'application/pdf')));
 await assert.rejects(D.inspectFile(new File(['<svg/>'],'dessin.svg',{type:'image/svg+xml'})));
 await assert.rejects(D.inspectFile(new File([],'vide.pdf')));
 await assert.rejects(D.inspectFile({size:D.MAX_FILE_BYTES+1}));
 await assert.rejects(D.inspectFile(sample(' ',[37,80,68,70,45])));
});
test('stockage des documents absent : erreur explicite sans affecter les notes',async()=>{
 const store=D.createStore(null);
 await assert.rejects(store.get('doc-1'),/notes/);
 await assert.rejects(store.put('doc-1',new Blob(['abc']),'application/pdf'),/notes/);
 await store.remove([]);
});
test('navigation accueil et patron, import et export JSON supprimés et module disponible hors connexion',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 const sw=fs.readFileSync(require.resolve('../service-worker.js'),'utf8');
 for(const id of ['home-view','project-grid','back-home','tab-counters','tab-pattern','pattern-file','pattern-notes']) assert.match(html,new RegExp('id="'+id+'"'));
 assert.doesNotMatch(html,/id="(?:import-file|confirm-import|import-review|export-backup|backup-title)"/);
 assert.match(sw,/"\.\/documents\.js"/);
});
