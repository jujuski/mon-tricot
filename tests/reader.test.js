"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");

function setup() {
  const data = new Map(), nodes = {};
  const get = id => nodes[id] ??= { style:{setProperty(){}}, addEventListener(){} };
  const pages = get("reader-pages");
  Object.assign(pages,{ children:[], replaceChildren(...items){this.children=items;} });
  Object.defineProperties(pages,{
    offsetWidth:{get:()=>3*parseFloat(pages.style.width)},
    offsetHeight:{get:()=>12*parseFloat(pages.style.width)},
    childElementCount:{get:()=>pages.children.length}
  });
  const view = get("reader-scroll");
  Object.assign(view,{clientWidth:300,clientHeight:400,scrollLeft:0,scrollTop:0,
    scrollTo(x,y){this.scrollLeft=Math.max(0,x); this.scrollTop=Math.max(0,y);}
  });
  get("reader-marker").offsetTop=120;
  const reader = vm.runInNewContext(fs.readFileSync(require.resolve("../reader.js"),"utf8")+"\nPatternReader",{
    localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},
    window:{addEventListener(){}},document:{getElementById:get,addEventListener(){}},
    Image:class {async decode(){}},setTimeout,clearTimeout
  });
  const viewer=reader.create();
  const open=id=>viewer.open({name:id,id,type:"image/png"},null,"blob:"+id,{page:1});
  return {get,view,pages,reader,viewer,open,data};
}

test("zoom : conserver la ligne sous le surligneur et revenir à la largeur",async()=>{
  const {get,view,open,viewer}=setup();
  await open("a");
  view.scrollTop=180;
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
  assert.equal(view.scrollTop,405);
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
