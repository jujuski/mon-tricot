"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { inflateSync } = require("node:zlib");
const M = require("../app.js");
const PWA = require("../pwa.js");
const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
const scope = "https://example.test/mon-tricot/";
const makeState = () => {
  const p = M.createProject("Pull sauge");
  M.createCounter(p, { name: "Torsades", frequency: 6, goal: 3 });
  for (let i = 0; i < 7; i++) M.addRow(p);
  return { version: 5, projects: [p], activeId: p.id };
};

test("manifeste : identité, français, standalone, portrait, couleurs et icônes", () => {
  assert.equal(manifest.name, "Mon Tricot"); assert.equal(manifest.lang, "fr");
  assert.equal(manifest.display, "standalone"); assert.equal(manifest.orientation, "portrait");
  assert.equal(manifest.theme_color, "#426454"); assert.equal(manifest.background_color, "#faf8f3");
  for (const size of [192, 512]) assert.ok(manifest.icons.some((icon) => icon.sizes === `${size}x${size}` && icon.type === "image/png" && icon.purpose === "any"));
  assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable" && icon.sizes === "512x512"));
});

test("tous les chemins du manifeste et du HTML restent dans le sous-répertoire", () => {
  for (const relative of [manifest.id, manifest.start_url, manifest.scope, ...manifest.icons.map((icon) => icon.src)]) {
    assert.ok(!relative.startsWith("/")); assert.ok(new URL(relative, scope).href.startsWith(scope));
  }
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  for (const [, relative] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.ok(new URL(relative, scope).href.startsWith(scope));
    assert.ok(fs.existsSync(path.join(root, relative)));
  }
  assert.match(html, /apple-mobile-web-app-capable/); assert.match(html, /apple-touch-icon/); assert.match(html, /viewport-fit=cover/);
});

// Décodeur PNG minimal pour vérifier aussi l'opacité et la zone de sécurité maskable.
function png(file) {
  const buffer = fs.readFileSync(path.join(root, file));
  assert.equal(buffer.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  const width = buffer.readUInt32BE(16); const height = buffer.readUInt32BE(20);
  assert.equal(buffer[24], 8);
  const channels = { 2: 3, 6: 4 }[buffer[25]]; assert.ok(channels);
  assert.equal(buffer[28], 0);
  let offset = 8; const chunks = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset); const type = buffer.toString("ascii", offset + 4, offset + 8);
    if (type === "IDAT") chunks.push(buffer.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(chunks)); const stride = width * channels;
  const pixels = Buffer.alloc(height * stride);
  function paeth(a, b, c) { const p = a + b - c; const da = Math.abs(p-a), db = Math.abs(p-b), dc = Math.abs(p-c); return da <= db && da <= dc ? a : db <= dc ? b : c; }
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride+1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[y*stride+x-channels] : 0;
      const b = y ? pixels[(y-1)*stride+x] : 0;
      const c = y && x >= channels ? pixels[(y-1)*stride+x-channels] : 0;
      const prediction = [0, a, b, Math.floor((a+b)/2), paeth(a,b,c)][filter];
      assert.notEqual(prediction, undefined);
      pixels[y*stride+x] = (raw[y*(stride+1)+x+1]+prediction)&255;
    }
  }
  return { width, height, channels, pixels };
}

test("icônes PNG aux dimensions exactes et Apple Touch Icon opaque", () => {
  for (const [file, size] of [["icon-192.png",192],["icon-512.png",512],["icon-maskable-512.png",512],["apple-touch-icon.png",180],["favicon-32.png",32]]) {
    const image = png(`icons/${file}`); assert.equal(image.width,size); assert.equal(image.height,size);
    if (image.channels === 4) for (let i = 3; i < image.pixels.length; i += 4) assert.equal(image.pixels[i],255);
  }
  const ico = fs.readFileSync(path.join(root,"icons/favicon.ico")); assert.equal(ico.readUInt16LE(2),1); assert.equal(ico.readUInt16LE(4),1);
});

test("maskable : pelote et aiguilles entièrement dans le cercle de sécurité central", () => {
  const image = png("icons/icon-maskable-512.png"); const background = image.pixels.subarray(0, image.channels);
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    if (Math.hypot(x-256, y-256) <= 512 * .4) continue;
    const offset = (y*image.width+x)*image.channels;
    assert.deepEqual(image.pixels.subarray(offset,offset+image.channels),background);
  }
});

test("sauvegarde locale : ouvrages, pauses et historique conservés", () => {
  const original = makeState();
  const restored = M.load({getItem:key=>key === "mon-tricot.v2" ? JSON.stringify(original) : null}).state;
  assert.deepEqual(restored, original);
  M.undoRow(restored.projects[0]); assert.equal(restored.projects[0].totalRows,6);
});

test("sauvegarde locale corrompue : refus sans modification de l’état original", () => {
  const original=makeState(); const before=JSON.stringify(original);
  const invalid=JSON.parse(before); invalid.projects[0].counters[0].frequency=0;
  assert.throws(()=>M.load({getItem:()=>JSON.stringify(invalid)}));
  assert.equal(JSON.stringify(original),before);
});

test("aucune fonction de transfert JSON ni bouton d’export conservé", () => {
  assert.equal(M.exportBackup,undefined); assert.equal(M.parseBackup,undefined); assert.equal(M.restoreBackup,undefined);
  const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
  const pwa=fs.readFileSync(path.join(root,"pwa.js"),"utf8");
  assert.doesNotMatch(html,/id="(?:export-backup|import-file)"/);
  assert.doesNotMatch(pwa,/export-backup|exportBackup/);
});

function sentinel() {
  const listeners = new Set();
  return { released:false, releases:0, addEventListener(type,fn) { if(type==="release") listeners.add(fn); },
    async release() { this.releases++; this.released=true; for(const fn of listeners) fn(); } };
}
test("wake lock : désactivé par défaut, acquisition, libération, reprise de visibilité", async () => {
  const doc = {visibilityState:"visible"}; const locks = []; const statuses = [];
  const wake = PWA.createWakeLockController({navigator:{wakeLock:{async request(type){assert.equal(type,"screen"); const lock=sentinel(); locks.push(lock); return lock;}}},document:doc,onStatus:(s)=>statuses.push(s)});
  await wake.setEnabled(false); assert.equal(locks.length,0);
  await wake.setEnabled(true); assert.equal(locks.length,1); assert.equal(statuses.at(-1),"on");
  doc.visibilityState="hidden"; await wake.visibilityChanged(); assert.equal(locks[0].released,true);
  doc.visibilityState="visible"; await wake.visibilityChanged(); assert.equal(locks.length,2);
  wake.pageHidden(); assert.equal(locks[1].released,true);
  await wake.pageShown(); assert.equal(locks.length,3);
  await wake.setEnabled(false); assert.equal(locks[2].released,true); assert.equal(statuses.at(-1),"off");
});

test("wake lock : API absente ou refus système, dégradation sans exception", async () => {
  const statuses = [];
  const noAPI = PWA.createWakeLockController({navigator:{},document:{visibilityState:"visible"},onStatus:(s)=>statuses.push(s)});
  assert.equal(noAPI.supported,false); await noAPI.setEnabled(true); assert.equal(statuses.at(-1),"unsupported");
  let requests=0;
  const denied = PWA.createWakeLockController({navigator:{wakeLock:{async request(){requests++;throw new Error("NotAllowedError");}}},document:{visibilityState:"visible"},onStatus:(s)=>statuses.push(s)});
  await denied.setEnabled(true); assert.equal(statuses.at(-1),"unavailable"); assert.equal(requests,1);
});

test("wake lock : désactivation pendant une requête en cours, sans verrou oublié", async () => {
  let resolve; const lock=sentinel();
  const wake = PWA.createWakeLockController({navigator:{wakeLock:{request:()=>new Promise((r)=>{resolve=r;})}},document:{visibilityState:"visible"},onStatus:()=>{}});
  const pending=wake.setEnabled(true); await wake.setEnabled(false); resolve(lock); await pending;
  assert.equal(lock.released,true);
});

test("wake lock : pas de double acquisition et libération système tolérée", async () => {
  let requests=0; const locks=[]; const statuses=[];
  const wake = PWA.createWakeLockController({navigator:{wakeLock:{async request(){requests++;const lock=sentinel();locks.push(lock);return lock;}}},document:{visibilityState:"visible"},onStatus:(s)=>statuses.push(s)});
  await Promise.all([wake.setEnabled(true),wake.visibilityChanged(),wake.visibilityChanged()]); assert.equal(requests,1);
  await locks[0].release(); assert.equal(statuses.at(-1),"unavailable");
  await wake.visibilityChanged(); assert.equal(requests,2);
});

function worker({ version, shared = new Map(), fail = null, workerScope = scope } = {}) {
  const handlers = new Map(); let online=true, claims=0, skips=0, network=0;
  const source = fs.readFileSync(path.join(root,"service-worker.js"),"utf8").replace(/const VERSION = "[^"]+";/, `const VERSION = ${JSON.stringify(version ?? 'test')};`);
  async function fetchResource(input) {
    network++;
    if(!online) throw new Error("Hors connexion");
    const url = new URL(typeof input==="string" ? input : input.url);
    const relative = url.href.slice(workerScope.length).split("?")[0];
    if(relative===fail) throw new Error("Ressource manquante");
    const file = path.join(root, relative || "index.html");
    return new Response(fs.readFileSync(file),{status:200});
  }
  const caches = {
    async open(key) {
      if(!shared.has(key)) shared.set(key,new Map()); const entries=shared.get(key);
      return {async addAll(requests) {
        const responses=await Promise.all(requests.map(async(request)=>{assert.equal(request.cache,"reload");return [request.url,await fetchResource(request)];}));
        for(const [url,response] of responses) entries.set(url,response);
      },async match(key) { return entries.get(typeof key==="string" ? key : key.url)?.clone(); }};
    },async keys(){return [...shared.keys()];},async delete(key){return shared.delete(key);}
  };
  const self = {registration:{scope:workerScope},clients:{async claim(){claims++;}},async skipWaiting(){skips++;},addEventListener(type,fn){handlers.set(type,fn);}};
  vm.runInNewContext(source,{self,caches,URL,Request,fetch:fetchResource});
  async function dispatch(type, data={}) {
    const pending=[]; let response;
    handlers.get(type)({...data,waitUntil(p){pending.push(p);},respondWith(p){response=p;}});
    await Promise.all(pending); return response;
  }
  return {shared,dispatch,setOnline(value){online=value;},get claims(){return claims;},get skips(){return skips;},get network(){return network;}};
}

test("service worker : précache complet, activation et navigation/rechargement hors connexion", async () => {
  const sw = worker(); await sw.dispatch("install"); assert.equal(sw.skips,0);
  await sw.dispatch("activate"); assert.equal(sw.claims,1);
  sw.setOnline(false); const before=sw.network;
  for(const url of [scope,`${scope}index.html`,`${scope}?source=accueil`]) {
    const response=await sw.dispatch("fetch",{request:{url,method:"GET",mode:"navigate"}});
    assert.match(await response.text(),/Mon Tricot/);
  }
  for(const resource of ["app.js","pwa.js","reader.js","style.css","manifest.webmanifest","icons/apple-touch-icon.png"]) {
    const response=await sw.dispatch("fetch",{request:{url:scope+resource,method:"GET",mode:"same-origin"}});
    assert.ok(response.ok);
  }
  assert.equal(sw.network,before);
});

test("service worker : installation incomplète rejetée, ancienne version conservée", async () => {
  const first=worker({version:"old"}); await first.dispatch("install"); await first.dispatch("activate");
  const next=worker({version:"new",shared:first.shared,fail:"pwa.js"});
  await assert.rejects(next.dispatch("install"));
  assert.equal(first.shared.size,1); assert.ok([...first.shared.keys()][0].endsWith(":old"));
});

test("service worker : mise à jour explicite, nettoyage limité au scope, ouvrages intacts", async () => {
  const saved=JSON.stringify(makeState()); const data=new Map([["mon-tricot.v2",saved],["mon-tricot.v1","ancienne sauvegarde"]]);
  const first=worker({version:"old"}); await first.dispatch("install"); await first.dispatch("activate");
  first.shared.set("un-autre-site-cache",new Map());
  const other=worker({version:"other",workerScope:"https://example.test/autre/",shared:first.shared}); await other.dispatch("install"); await other.dispatch("activate");
  const next=worker({version:"new",shared:first.shared}); await next.dispatch("install");
  assert.equal(next.skips,0); await next.dispatch("message",{data:{type:"ACTIVATE_UPDATE"}}); assert.equal(next.skips,1);
  await next.dispatch("activate");
  assert.ok([...first.shared.keys()].some((key)=>key.endsWith(":new")));
  assert.ok(![...first.shared.keys()].some((key)=>key.endsWith(":old")));
  assert.ok(first.shared.has("un-autre-site-cache")); assert.ok([...first.shared.keys()].some((key)=>key.endsWith(":other")));
  assert.equal(data.get("mon-tricot.v2"),saved); assert.equal(data.get("mon-tricot.v1"),"ancienne sauvegarde");
});

test("service worker : requêtes étrangères, POST et ressources hors shell non interceptées", async () => {
  const sw=worker();
  for(const request of [
    {url:"https://other.test/",method:"GET",mode:"navigate"},
    {url:"https://example.test/autre/",method:"GET",mode:"navigate"},
    {url:scope,method:"POST",mode:"navigate"},
    {url:scope+"inconnu.json",method:"GET",mode:"same-origin"}
  ]) assert.equal(await sw.dispatch("fetch",{request}),undefined);
});

test("service worker : réinstallation du même numéro sans altérer le cache actif", async () => {
  const first=worker({version:"stable"}); await first.dispatch("install"); await first.dispatch("activate");
  const previousKeys=[...first.shared.keys()];
  const reinstall=worker({version:"stable",shared:first.shared,fail:"app.js"});
  await reinstall.dispatch("install");
  assert.equal(reinstall.network,0); assert.deepEqual([...first.shared.keys()],previousKeys);
  reinstall.setOnline(false);
  const response=await reinstall.dispatch("fetch",{request:{url:scope,method:"GET",mode:"navigate"}});
  assert.match(await response.text(),/Mon Tricot/);
});

test("wake lock : retour visible avant la résolution d’une ancienne acquisition", async () => {
  const doc={visibilityState:"visible"}; const resolvers=[]; const statuses=[];
  const wake=PWA.createWakeLockController({navigator:{wakeLock:{request:()=>new Promise((resolve)=>resolvers.push(resolve))}},document:doc,onStatus:(s)=>statuses.push(s)});
  const first=wake.setEnabled(true);
  doc.visibilityState="hidden"; await wake.visibilityChanged();
  doc.visibilityState="visible"; await wake.visibilityChanged();
  const old=sentinel(); resolvers[0](old); await first;
  assert.equal(old.released,true); assert.equal(resolvers.length,2);
  const current=sentinel(); resolvers[1](current); await new Promise(setImmediate);
  assert.equal(statuses.at(-1),"on"); assert.equal(current.released,false);
  await wake.setEnabled(false); assert.equal(current.released,true);
});

test("PDF.js : moteur, worker, polices et décodeurs disponibles hors connexion sous /mon-tricot/", async () => {
  const sw = worker();
  await sw.dispatch("install");
  await sw.dispatch("activate");
  sw.setOnline(false);
  const base = "vendor/pdfjs/";
  const files = fs.readdirSync(path.join(root, base), {recursive:true})
    .filter(name => /\.(mjs|js|wasm|ttf|pfb)$/.test(name));
  assert.ok(files.includes("pdf.min.mjs") && files.includes("pdf.worker.min.mjs"));
  for (const name of files) {
    const url = new URL(base + name, scope).href;
    const response = await sw.dispatch("fetch", {request:{url, method:"GET", mode:"cors"}});
    assert.ok(response?.ok, name);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(root,base,name)));
  }
});

test("wake lock : réacquisition après libération spontanée et arrêt en arrière-plan",async()=>{
  const locks=[], tasks=new Set(),doc={visibilityState:"visible"};
  const wake=PWA.createWakeLockController({
    navigator:{wakeLock:{async request(){const s=sentinel();locks.push(s);return s;}}},
    document:doc,onStatus(){},schedule(fn){tasks.add(fn);return fn;},unschedule(fn){tasks.delete(fn);}
  });
  await wake.setEnabled(true);
  await locks[0].release();
  assert.equal(tasks.size,1);
  const [retry]=tasks;tasks.delete(retry);retry();await new Promise(setImmediate);
  assert.equal(locks.length,2);
  await locks[1].release();wake.pageHidden();
  assert.equal(tasks.size,0);
  await wake.activity();assert.equal(locks.length,2);
  await wake.pageShown();assert.equal(locks.length,3);
  await locks[2].release();await wake.setEnabled(false);assert.equal(tasks.size,0);
});

test("wake lock : refus répétés bornés puis reprise au toucher sans doublon",async()=>{
  const tasks=[],locks=[];let calls=0;
  const wake=PWA.createWakeLockController({
    navigator:{wakeLock:{async request(){if(++calls<=4)throw Error();const s=sentinel();locks.push(s);return s;}}},
    document:{visibilityState:"visible"},onStatus(){},schedule(fn){tasks.push(fn);return fn;},unschedule(){}
  });
  await wake.setEnabled(true);
  for(let i=0;i<3;i++){tasks.shift()();await new Promise(setImmediate);}
  assert.equal(calls,4);assert.equal(tasks.length,0);
  await Promise.all([wake.activity(),wake.activity()]);assert.equal(locks.length,1);
  locks[0].released=true;
  await wake.activity();assert.equal(locks.length,2);
  await wake.setEnabled(false);
});
