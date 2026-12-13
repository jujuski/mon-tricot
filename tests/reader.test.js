"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");

function setup() {
  const data = new Map(), nodes = {}, handlers = {};
  const listen = (type,fn) => {handlers[type]=fn;};
  const get = id => nodes[id] ??= { style:{setProperty(k,v){this[k]=v;}}, setAttribute(){}, addEventListener(){} };
  const pages = get("reader-pages");
  Object.assign(pages,{ children:[], replaceChildren(...items){this.children=items;} });
  Object.defineProperties(pages,{
    offsetWidth:{get:()=>3*parseFloat(get("reader-content").style.width)},
    offsetHeight:{get:()=>12*parseFloat(get("reader-content").style.width)},
    childElementCount:{get:()=>pages.children.length}
  });
  const view = get("reader-scroll");
  Object.assign(view,{addEventListener:listen,contains:target=>target===pages,getBoundingClientRect:()=>({left:10,top:200}),clientWidth:300,clientHeight:400,scrollLeft:0,scrollTop:0,
    scrollTo(x,y){this.scrollLeft=Math.max(0,x); this.scrollTop=Math.max(0,y);}
  });

  const reader = vm.runInNewContext(fs.readFileSync(require.resolve("../reader.js"),"utf8")+"\nPatternReader",{
    localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},
    window:{addEventListener(){}},document:{getElementById:get,addEventListener:listen},
    Image:class {async decode(){}},setTimeout,clearTimeout
  });
  const viewer=reader.create();
  const open=(id,reading={})=>viewer.open({name:id,id,type:"image/png"},null,"blob:"+id,{page:1,...reading});
  return {get,view,pages,reader,viewer,open,data,handlers};
}

test("zoom : conserver la ligne sous le surligneur et revenir à la largeur",async()=>{
  const {get,view,open,viewer}=setup();
  await open("a");
  view.scrollTop=180;
  get("show-reading-marker").onclick();
  get("reading-marker").valueAsNumber=30;
  get("reading-marker").oninput();
  get("zoom-in").onclick();
  assert.equal(view.scrollTop,255);
  assert.equal(get("zoom-fit").textContent,"125 %");
  get("zoom-fit").onclick();
  assert.equal(view.scrollTop,180);
  assert.equal(view.scrollLeft,0);
  assert.equal(get("zoom-out").disabled,true);
  viewer.clear();
});

test("lecture : position et zoom indépendants par fichier et suppression ciblée",async()=>{
  const {get,view,open,viewer,reader}=setup();
  await open("a");
  view.scrollTop=300;
  get("zoom-in").onclick();
  viewer.clear();
  await open("b");
  assert.equal(view.scrollTop,0);
  assert.equal(get("zoom-fit").textContent,"100 %");
  viewer.clear();
  await open("a");
  assert.equal(view.scrollTop,425);
  viewer.clear();
  reader.forget("a");
  await open("a");
  assert.equal(view.scrollTop,0);
  viewer.clear();
});

test("lecture : un décodage tardif ne remplace pas le document suivant",async()=>{
  const {pages,open,viewer}=setup();
  const a=open("a");
  viewer.clear();
  await open("b");
  await a;
  assert.equal(pages.children[0].alt,"b");
  viewer.clear();
});

function gesture(pages, distance, target=pages) {
  return {cancelable:true,preventDefault(){this.blocked=true;}, touches:[
    {clientX:160-distance/2,clientY:300,target:pages},
    {clientX:160+distance/2,clientY:300,target}
  ]};
}

test("pincement centré sur le patron, bornes du zoom et fin du geste",async()=>{
  const {handlers,pages,view,viewer,open,get}=setup();
  await open("a");
  view.scrollTop=200;
  handlers.touchstart(gesture(pages,100));
  handlers.touchmove(gesture(pages,200));
  assert.equal(get("zoom-fit").textContent,"200 %");
  assert.equal(view.scrollTop,500);
  assert.equal(view.scrollLeft,150);
  handlers.touchmove(gesture(pages,600));
  assert.equal(get("zoom-fit").textContent,"400 %");
  handlers.touchmove(gesture(pages,30));
  assert.equal(get("zoom-fit").textContent,"100 %");
  handlers.touchend();
  handlers.touchmove(gesture(pages,200));
  assert.equal(get("zoom-fit").textContent,"100 %");
  viewer.clear();
});

test("zoom de page bloqué hors patron, défilement à un doigt préservé",async()=>{
  const {handlers,pages,viewer,open,get}=setup();
  await open("a");
  const mixed=gesture(pages,100,get("add-row"));
  handlers.touchstart(mixed);
  assert.ok(mixed.blocked);
  handlers.touchmove(gesture(pages,200));
  assert.equal(get("zoom-fit").textContent,"100 %");
  const single=gesture(pages,100);
  single.touches.pop();
  handlers.touchstart(single);
  handlers.touchmove(single);
  assert.ok(!single.blocked);
  handlers.gesturestart(single);
  assert.ok(single.blocked);
  viewer.clear();
});

test("repère : consulter une autre page puis retrouver la ligne après fermeture", async()=>{
  const {get,view,viewer,open,handlers}=setup();
  await open("a");
  view.scrollTop=500;
  get("show-reading-marker").onclick();
  const slider=get("reading-marker");
  slider.valueAsNumber=50;
  slider.oninput();
  const y=get("reader-marker").style["--position"];
  view.scrollTop=0;
  handlers.scroll();
  assert.equal(get("reader-marker").style["--position"],y);
  assert.equal(get("return-marker").hidden,false);
  get("return-marker").onclick();
  assert.equal(view.scrollTop,500);
  get("zoom-in").onclick();
  assert.equal(view.scrollTop,675);
  view.scrollTop=0;
  handlers.scroll();
  viewer.clear();
  await open("a");
  assert.equal(get("reader-marker").hidden,false);
  assert.equal(get("reader-marker").style["--position"],y);
  assert.equal(view.scrollTop,675);
  viewer.clear();
});

test("repère : reprise d’un ancien réglage, isolation par document et désactivation",async()=>{
  const {get,view,viewer,open,data}=setup();
  data.set("mon-tricot.reader.a",JSON.stringify({x:0,y:.25,zoom:100}));
  const legacy={page:1,showMarker:true,marker:75};
  await open("a",legacy);
  assert.equal(get("reader-marker").style["--position"],"50%");
  viewer.clear();
  await open("b");
  assert.equal(get("reader-marker").hidden,true);
  viewer.clear();
  await open("a",legacy);
  assert.equal(view.scrollTop,300);
  get("show-reading-marker").onclick();
  viewer.clear();
  await open("a",legacy);
  assert.equal(get("reader-marker").hidden,true);
  viewer.clear();
});
