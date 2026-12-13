"use strict";

const PatternReader = (() => {
  const key = id => "mon-tricot.reader." + id;
  const $ = id => document.getElementById(id);
  const clamp = value => Math.min(1, Math.max(0, value));
  function preferences(id) {
    try {
      const p = JSON.parse(localStorage.getItem(key(id)));
      if (p && Number.isInteger(p.zoom) && p.zoom >= 100 && p.zoom <= 400 &&
          Number.isFinite(p.x) && Number.isFinite(p.y)) return {zoom:p.zoom, x:clamp(p.x), y:clamp(p.y)};
    } catch { /* La lecture reste possible sans stockage. */ }
    return null;
  }
  function forget(id) {
    try { localStorage.removeItem(key(id)); } catch { /* stockage indisponible */ }
  }

  // Seules les pages proches du cadre occupent de la mémoire graphique.
  async function showPDF(blob, view, pages, current, active) {
    const [pdfjs, data] = await Promise.all([import("./vendor/pdfjs/pdf.min.mjs"), blob.arrayBuffer()]);
    if (!active()) return;
    const base = new URL("./vendor/pdfjs/", document.baseURI);
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", base).href;
    const loading = pdfjs.getDocument({
      data, isEvalSupported:false,
      standardFontDataUrl:new URL("standard_fonts/", base).href,
      wasmUrl:new URL("wasm/", base).href
    });
    const nearby = new Set(), jobs = new Map();
    let observer, resize, timer;
    function release(node) {
      const job = jobs.get(node);
      if (!job) return;
      jobs.delete(node);
      job.task.cancel();
      job.canvas.remove();
      job.canvas.width = job.canvas.height = 0;
      job.page.cleanup();
    }
    current.dispose = () => {
      observer?.disconnect();
      resize?.disconnect();
      clearTimeout(timer);
      for (const node of jobs.keys()) release(node);
      loading.destroy().catch(() => {});
    };
    const pdf = await loading.promise;
    if (!active()) return;
    const sheet = new Map();
    function draw(node) {
      const width = node.clientWidth;
      if (!width || !active() || jobs.get(node)?.width === width) return;
      const page = sheet.get(node);
      const size = page.getViewport({scale:1});
      // Limiter la surface des grands scans et des zooms sur mobile.
      const scale = Math.min(width * Math.min(devicePixelRatio, 3) / size.width,
        Math.sqrt(3200000 / (size.width * size.height)), 4096 / Math.max(size.width, size.height));
      const viewport = page.getViewport({scale});
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      release(node);
      node.replaceChildren(canvas);
      const task = page.render({canvasContext:canvas.getContext("2d"), viewport});
      jobs.set(node, {page, task, canvas, width});
      task.promise.catch(() => {
        if (jobs.get(node)?.task !== task) return;
        release(node);
        node.textContent = "Page illisible. Essayez le lien sous le patron.";
      });
    }
    observer = new IntersectionObserver(entries => {
      if (!active()) return;
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) { nearby.add(target); draw(target); }
        else { nearby.delete(target); release(target); }
      }
    }, {root:view, rootMargin:"120px 0px"});
    resize = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => nearby.forEach(draw), 85);
    });
    resize.observe(pages);
    // Mesurer les pages à leur format propre avant de rétablir le défilement.
    const fragment = document.createDocumentFragment();
    for (let first = 1; first <= pdf.numPages; first += 8) {
      const batch = await Promise.all(Array.from({length:Math.min(8,pdf.numPages-first+1)}, (_,i)=>pdf.getPage(first+i)));
      if (!active()) return;
      for (const page of batch) {
        const size = page.getViewport({scale:1});
        const node = document.createElement("div");
        node.className = "reader-page";
        node.style.aspectRatio = size.width + " / " + size.height;
        node.setAttribute("role","img");
        node.setAttribute("aria-label", "Page " + page.pageNumber + " sur " + pdf.numPages);
        sheet.set(node,page);
        fragment.append(node);
        observer.observe(node);
      }
    }
    pages.replaceChildren(fragment);
  }

  function create() {
    const view = $("reader-scroll"), pages = $("reader-pages");
    let session, timeout, pinch;
    function save() {
      clearTimeout(timeout);
      if (!session?.ready) return;
      try { localStorage.setItem(key(session.id), JSON.stringify(session.position)); }
      catch { $("reader-status").textContent = "Position de lecture non enregistrée."; }
    }
    function track() {
      if (!session?.ready || !view.clientWidth) return;
      session.position = {zoom:session.zoom, x:view.scrollLeft/pages.offsetWidth, y:view.scrollTop/pages.offsetHeight};
      clearTimeout(timeout);
      timeout = setTimeout(save, 180);
    }
    function clear() {
      save();
      const last = session;
      session = null;
      pinch = null;
      last?.dispose?.();
      pages.replaceChildren();
      pages.style.width = "100%";
      view.scrollTo(0,0);
    }
    function resize(zoom) {
      zoom = Math.max(100, Math.min(400, Math.round(zoom)));
      session.zoom = zoom;
      pages.style.width = zoom + "%";
      $("zoom-fit").textContent = zoom + " %";
      $("zoom-out").disabled = zoom <= 100;
      $("zoom-in").disabled = zoom >= 400;
    }
    function zoomTo(zoom) {
      if (!session?.ready) return;
      // Conserver le même passage sous le surligneur pendant le zoom.
      const marker = $("reader-marker");
      const dy = marker.hidden ? view.clientHeight / 2 : marker.offsetTop;
      const dx = view.clientWidth / 2;
      const x = (view.scrollLeft + dx) / pages.offsetWidth;
      const y = (view.scrollTop + dy) / pages.offsetHeight;
      resize(zoom);
      view.scrollTo(x * pages.offsetWidth - dx, y * pages.offsetHeight - dy);
      track();
    }
    // Safari peut émettre des gestes de zoom distincts des événements tactiles.
    for (const type of ["gesturestart", "gesturechange"]) {
      document.addEventListener(type, event => event.preventDefault(), {passive:false});
    }
    function fingers(touches) {
      const [a,b] = touches;
      const rect = view.getBoundingClientRect();
      return {
        x:(a.clientX + b.clientX)/2 - rect.left,
        y:(a.clientY + b.clientY)/2 - rect.top,
        distance:Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      };
    }
    document.addEventListener("touchstart", event => {
      pinch = null;
      if (event.touches.length < 2) return;
      if (event.cancelable) event.preventDefault();
      if (!session?.ready || event.touches.length !== 2 ||
          !Array.from(event.touches).every(touch => view.contains(touch.target))) return;
      const point = fingers(event.touches);
      if (!point.distance) return;
      pinch = {
        distance:point.distance, zoom:session.zoom,
        x:(view.scrollLeft + point.x)/pages.offsetWidth,
        y:(view.scrollTop + point.y)/pages.offsetHeight
      };
    }, {passive:false});
    view.addEventListener("touchmove", event => {
      if (!pinch || event.touches.length !== 2) return;
      if (event.cancelable) event.preventDefault();
      // Le point du patron entre les deux doigts reste sous leur centre.
      const point = fingers(event.touches);
      resize(pinch.zoom * point.distance / pinch.distance);
      view.scrollTo(pinch.x * pages.offsetWidth - point.x, pinch.y * pages.offsetHeight - point.y);
      track();
    }, {passive:false});
    function endPinch() { pinch = null; }
    document.addEventListener("touchend", endPinch);
    document.addEventListener("touchcancel", endPinch);
    $("zoom-fit").onclick = () => zoomTo(100);
    $("zoom-out").onclick = () => session && zoomTo(session.zoom - 25);
    $("zoom-in").onclick = () => session && zoomTo(session.zoom + 25);
    view.addEventListener("scroll", track);
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", save);
    async function open(file, blob, url, reading) {
      const saved = preferences(file.id);
      const current = session = {id:file.id, ready:false};
      resize(saved?.zoom ?? 100);
      if (file.type === "application/pdf") {
        await showPDF(blob, view, pages, current, () => session === current);
      } else {
        const image = new Image();
        image.alt = file.name;
        image.src = url;
        await image.decode();
        if (session !== current) return;
        pages.replaceChildren(image);
      }
      if (session !== current) return;
      const start = pages.children[Math.min(reading.page, pages.childElementCount)-1];
      view.scrollTo(saved ? saved.x * pages.offsetWidth : 0, saved ? saved.y * pages.offsetHeight : start?.offsetTop || 0);
      current.ready = true;
      track();
    }
    return {open,clear};
  }
  return {create,forget};
})();
