"use strict";

// Le modèle fonctionne aussi dans Node pour tester les règles sans dépendance.
const MonTricot = (() => {
  const D = typeof module !== "undefined" && module.exports ? require("./documents.js") : MonTricotDocuments;
  const MAX = Number.MAX_SAFE_INTEGER;
  const HISTORY_LIMIT = 100;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const id = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const integer = (value, min = 0) => Number.isSafeInteger(value) && value >= min;
  function name(value) {
    if (typeof value !== "string" || !value.trim() || value.trim().length > 80) throw new Error("Saisissez un nom de 1 à 80 caractères.");
    return value.trim();
  }
  function counter(value) {
    if (!value || typeof value.id !== "string" || !value.id) throw new Error("Identifiant du sous-compteur invalide.");
    if (!integer(value.frequency, 1)) throw new Error("La fréquence doit être un entier positif valide.");
    if (!integer(value.currentRows) || value.currentRows >= value.frequency) throw new Error("Corrigez explicitement les rangs en cours : ils doivent être compris entre 0 et la fréquence moins 1.");
    if (!integer(value.completedSeries)) throw new Error("Le nombre de séries terminées doit être un entier positif ou nul.");
    if (value.goal !== null && !integer(value.goal, 1)) throw new Error("L’objectif doit être vide ou être un entier strictement positif.");
    if (!["active", "paused", "finished"].includes(value.status)) throw new Error("État du sous-compteur invalide.");
    if (value.goal !== null && value.completedSeries > value.goal) throw new Error("L’objectif ne peut pas être inférieur aux séries déjà terminées.");
    if (value.goal !== null && value.completedSeries === value.goal && (value.currentRows !== 0 || value.status !== "finished")) throw new Error("Objectif atteint : les rangs en cours doivent être à zéro et l’état doit être terminé.");
    if (typeof value.notice !== "boolean") throw new Error("Alerte du sous-compteur invalide.");
    return { id: value.id, name: name(value.name), frequency: value.frequency, currentRows: value.currentRows, completedSeries: value.completedSeries, goal: value.goal, status: value.status, notice: value.notice };
  }
  function snapshot(value) {
    if (!value || !integer(value.totalRows) || !Array.isArray(value.counters)) throw new Error("Compteurs invalides.");
    const counters = value.counters.map(counter);
    if (new Set(counters.map((item) => item.id)).size !== counters.length) throw new Error("Identifiants de sous-compteurs dupliqués.");
    return { totalRows: value.totalRows, counters };
  }
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function createProject(projectName) {
    return { id: id(), name: name(projectName), totalRows: 0, counters: [], history: [], elapsedMs: 0, timerStartedAt: null, yarnBalls: 0, pattern: { title: "", link: "", notes: "", files: [] } };
  }
  function projectTracking(value) {
    // Les ouvrages v1/v2 existants acquièrent ces champs sans perdre leurs rangs.
    const elapsedMs = value.elapsedMs === undefined ? 0 : value.elapsedMs;
    const timerStartedAt = value.timerStartedAt === undefined ? null : value.timerStartedAt;
    const yarnBalls = value.yarnBalls === undefined ? 0 : value.yarnBalls;
    if (!integer(elapsedMs)) throw new Error("Le temps enregistré doit être un nombre entier positif ou nul.");
    if (timerStartedAt !== null && !integer(timerStartedAt)) throw new Error("Le démarrage du chronomètre est invalide.");
    if (typeof yarnBalls !== "number" || !Number.isFinite(yarnBalls) || yarnBalls < 0 || yarnBalls > 1000000 || Math.round(yarnBalls * 100) / 100 !== yarnBalls) throw new Error("Indiquez un nombre de pelotes entre 0 et 1 000 000, avec deux décimales au maximum.");
    return { elapsedMs, timerStartedAt, yarnBalls };
  }
  function updateProject(project, values) {
    const nextName = name(values.name);
    const tracking = projectTracking({ ...project, yarnBalls: values.yarnBalls });
    project.name = nextName;
    Object.assign(project, tracking);
    // Le temps et les pelotes sont indépendants de l'annulation des rangs.
  }
  function elapsedTime(project, now = Date.now()) {
    if (!integer(now)) throw new Error("L’heure du chronomètre est invalide.");
    const { elapsedMs, timerStartedAt } = projectTracking(project);
    return Math.min(MAX, elapsedMs + (timerStartedAt === null ? 0 : Math.max(0, now - timerStartedAt)));
  }
  function pauseTimer(project, now = Date.now()) {
    const elapsedMs = elapsedTime(project, now);
    project.elapsedMs = elapsedMs;
    project.timerStartedAt = null;
  }
  function startTimer(state, projectId, now = Date.now()) {
    const project = state.projects.find((item) => item.id === projectId);
    if (!project) throw new Error("Ouvrage introuvable.");
    if (!integer(now)) throw new Error("L’heure du chronomètre est invalide.");
    // Valider avant toute mutation, puis arrêter les autres séances au même instant.
    for (const item of state.projects) projectTracking(item);
    for (const item of state.projects) if (item.id !== projectId && item.timerStartedAt !== null) pauseTimer(item, now);
    if (project.timerStartedAt === null) project.timerStartedAt = now;
  }
  // Seul l’ouvrage ouvert et visible peut compter du temps.
  function syncSessionTimer(state, { projectId = null, visible = true, paused = false } = {}, now = Date.now()) {
    if (!integer(now)) throw new Error("L’heure du chronomètre est invalide.");
    const target = projectId === null ? null : state.projects.find((item) => item.id === projectId);
    if (projectId !== null && !target) throw new Error("Ouvrage introuvable.");
    for (const project of state.projects) projectTracking(project);
    const runningId = visible && !paused ? target?.id : null;
    let changed = false;
    for (const project of state.projects) {
      if (project.id === runningId && project.timerStartedAt === null) {
        project.timerStartedAt = now; changed = true;
      } else if (project.id !== runningId && project.timerStartedAt !== null) {
        pauseTimer(project, now); changed = true;
      }
    }
    return changed;
  }
  // Sur disque, les temps sont figés au dernier enregistrement : un arrêt brutal
  // du navigateur ne doit jamais compter les heures passées hors de l’application.
  function stateForStorage(state, now = Date.now()) {
    const saved = validateState(state);
    syncSessionTimer(saved, {}, now);
    return saved;
  }
  function resetTimer(project) { project.elapsedMs = 0; project.timerStartedAt = null; }
  function formatTime(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");
  }
  function deleteProject(state, projectId) {
    const index = state.projects.findIndex((project) => project.id === projectId);
    if (index < 0) throw new Error("Ouvrage introuvable.");
    state.projects.splice(index, 1);
    if (state.activeId === projectId) state.activeId = state.projects[Math.min(index, state.projects.length - 1)]?.id ?? null;
  }
  function validatePattern(value = { title: "", link: "", notes: "", files: [] }) {
    if (!value || typeof value.title !== "string" || value.title.length > 120 || typeof value.notes !== "string" || value.notes.length > 50000 || typeof value.link !== "string" || value.link.length > 2000 || !Array.isArray(value.files) || value.files.length > D.MAX_FILES) throw new Error("Le patron est invalide ou trop volumineux.");
    const link = value.link.trim();
    if (link) {
      let url;
      try { url = new URL(link); } catch { throw new Error("Saisissez un lien complet commençant par https:// ou http://."); }
      if (!["https:", "http:"].includes(url.protocol)) throw new Error("Le lien du patron doit commencer par https:// ou http://.");
    }
    const files = value.files.map((file) => {
      if (!file || typeof file.id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(file.id) || typeof file.name !== "string" || !file.name.trim() || file.name.length > 200 || !D.TYPES.includes(file.type) || !integer(file.size, 1) || file.size > D.MAX_FILE_BYTES) throw new Error("Un document du patron est invalide.");
      return { id: file.id, name: file.name.trim(), type: file.type, size: file.size };
    });
    if (new Set(files.map((file) => file.id)).size !== files.length) throw new Error("Documents dupliqués dans le patron.");
    return { title: value.title.trim(), link, notes: value.notes, files };
  }
  function setPattern(project, values) {
    project.pattern = validatePattern({ ...project.pattern, ...values, files: project.pattern.files });
  }
  function addPatternFile(project, file) {
    project.pattern = validatePattern({ ...project.pattern, files: [...project.pattern.files, file] });
  }
  function removePatternFile(project, fileId) {
    if (!project.pattern.files.some((file) => file.id === fileId)) throw new Error("Document introuvable.");
    project.pattern = validatePattern({ ...project.pattern, files: project.pattern.files.filter((file) => file.id !== fileId) });
  }
  function createCounter(project, values) {
    const item = counter({ id: id(), name: values.name, frequency: values.frequency ?? 8, currentRows: 0, completedSeries: 0, goal: values.goal ?? null, status: "active", notice: false });
    project.counters.push(item);
    project.history = [];
    return item;
  }
  function editCounter(project, counterId, values) {
    const index = project.counters.findIndex((item) => item.id === counterId);
    if (index < 0) throw new Error("Sous-compteur introuvable.");
    const item = { ...project.counters[index], ...values, id: counterId, notice: false };
    // Un changement de fréquence conserve les séries et les rangs saisis.
    // Seule une correction explicite de l'utilisateur peut les changer.
    if (item.goal !== null && item.completedSeries === item.goal) item.status = "finished";
    const validated = counter(item);
    project.counters[index] = validated;
    project.history = [];
    return validated;
  }
  function toggleCounter(project, counterId) {
    const item = project.counters.find((entry) => entry.id === counterId);
    if (!item) throw new Error("Sous-compteur introuvable.");
    if (item.status === "finished" && item.goal !== null && item.completedSeries === item.goal) throw new Error("Pour reprendre, relevez ou retirez l’objectif dans les réglages.");
    return editCounter(project, counterId, { status: item.status === "active" ? "paused" : "active" });
  }
  function resetCounter(project, counterId) {
    return editCounter(project, counterId, { currentRows: 0, completedSeries: 0, status: "active" });
  }
  function deleteCounter(project, counterId) {
    if (!project.counters.some((item) => item.id === counterId)) throw new Error("Sous-compteur introuvable.");
    project.counters = project.counters.filter((item) => item.id !== counterId);
    project.history = [];
  }
  function nextRow(previous) {
    const next = clone(previous);
    if (next.totalRows >= MAX) throw new Error("La limite du compteur principal est atteinte.");
    next.totalRows += 1;
    for (const item of next.counters) {
      if (item.status !== "active") continue;
      item.notice = false;
      item.currentRows += 1;
      if (item.currentRows === item.frequency) {
        if (item.completedSeries >= MAX) throw new Error(`La limite de séries de « ${item.name} » est atteinte.`);
        item.currentRows = 0;
        item.completedSeries += 1;
        item.notice = true;
        if (item.goal !== null && item.completedSeries === item.goal) item.status = "finished";
      }
    }
    return next;
  }
  function addRow(project) {
    const before = snapshot(project);
    const after = nextRow(before);
    project.history.push({ before, after });
    if (project.history.length > HISTORY_LIMIT) project.history.shift();
    Object.assign(project, clone(after));
    return project.counters.filter((item, index) => before.counters[index].status === "active" && item.notice);
  }
  function undoRow(project) {
    const entry = project.history.at(-1);
    if (!entry) throw new Error("Aucun ajout de rang à annuler depuis la dernière modification.");
    if (!equal(snapshot(project), entry.after)) {
      project.history = [];
      throw new Error("L’ouvrage a été modifié. L’ancien historique a été effacé pour protéger vos compteurs.");
    }
    Object.assign(project, clone(entry.before));
    project.history.pop();
  }
  function resetProject(project) {
    project.totalRows = 0;
    project.counters = project.counters.map((item) => ({ ...item, currentRows: 0, completedSeries: 0, status: "active", notice: false }));
    project.history = [];
  }
  function validateState(value) {
    if (!value || ![2, 3, 4].includes(value.version) || !Array.isArray(value.projects)) throw new Error("Sauvegarde de format inconnu.");
    const projects = value.projects.map((project) => {
      if (!project || typeof project.id !== "string" || !project.id || !Array.isArray(project.history) || project.history.length > HISTORY_LIMIT) throw new Error("Ouvrage invalide.");
      if (value.version >= 3 && ["elapsedMs", "timerStartedAt", "yarnBalls"].some((key) => project[key] === undefined)) throw new Error("Le suivi de l’ouvrage est incomplet.");
      if (value.version >= 4 && project.pattern === undefined) throw new Error("Le patron de l’ouvrage est manquant.");
      const current = snapshot(project);
      const history = project.history.map((entry) => {
        if (!entry || typeof entry !== "object") throw new Error("Historique invalide.");
        return { before: snapshot(entry.before), after: snapshot(entry.after) };
      });
      for (let i = 0; i < history.length; i++) {
        if (!equal(nextRow(history[i].before), history[i].after) || (i > 0 && !equal(history[i - 1].after, history[i].before))) throw new Error("Historique incohérent.");
      }
      if (history.length && !equal(history.at(-1).after, current)) throw new Error("Historique incompatible avec les compteurs.");
      return { id: project.id, name: name(project.name), ...current, history, ...projectTracking(project), pattern: validatePattern(project.pattern) };
    });
    if (projects.filter((project) => project.timerStartedAt !== null).length > 1) throw new Error("Une sauvegarde ne peut contenir qu’un seul chronomètre en marche.");
    const documentIds = projects.flatMap((project) => project.pattern.files.map((file) => file.id));
    if (new Set(documentIds).size !== documentIds.length) throw new Error("Un même document appartient à plusieurs ouvrages.");
    const ids = new Set(projects.map((project) => project.id));
    if (ids.size !== projects.length) throw new Error("Identifiants d’ouvrages dupliqués.");
    return { version: 4, projects, activeId: ids.has(value.activeId) ? value.activeId : (projects[0]?.id ?? null) };
  }
  function migrate(value) {
    if (!value || value.version !== 1 || !Array.isArray(value.projects)) throw new Error("Ancienne sauvegarde invalide.");
    const projects = value.projects.map((old) => {
      if (!old || !integer(old.frequency, 1) || !integer(old.totalRows)) throw new Error("Ancien compteur invalide.");
      return { id: old.id, name: old.name, totalRows: old.totalRows, counters: [{ id: id(), name: "Répétitions", frequency: old.frequency, currentRows: old.totalRows % old.frequency, completedSeries: Math.floor(old.totalRows / old.frequency), goal: null, status: "active", notice: false }], history: [] };
    });
    return validateState({ version: 2, projects, activeId: value.activeId });
  }
  // La clé v1 reste intacte. Le schéma 4 conserve la clé v2 pour prévenir les
  // anciennes fenêtres : elles refusent ce format au lieu d’en effacer les nouveaux champs.
  function load(storage) {
    const current = storage.getItem("mon-tricot.v2");
    if (current !== null) {
      const saved = JSON.parse(current);
      return { state: validateState(saved), migrated: saved.version < 4 };
    }
    const legacy = storage.getItem("mon-tricot.v1");
    return legacy !== null ? { state: migrate(JSON.parse(legacy)), migrated: true } : { state: { version: 4, projects: [], activeId: null }, migrated: false };
  }
  return { syncSessionTimer, stateForStorage, MAX, HISTORY_LIMIT, validatePattern, setPattern, addPatternFile, removePatternFile, projectTracking, updateProject, elapsedTime, pauseTimer, startTimer, resetTimer, formatTime, deleteProject, createProject, createCounter, editCounter, toggleCounter, resetCounter, deleteCounter, addRow, undoRow, resetProject, validateState, migrate, load };
})();

if (typeof module !== "undefined" && module.exports) module.exports = MonTricot;

if (typeof document !== "undefined") (() => {
  const M = MonTricot;
  const $ = (id) => document.getElementById(id);
  let state = { version: 4, projects: [], activeId: null };
  let storageWarning = "";
  let saveBlocked = false;
  let editingProject = false;
  let editingCounterId = null;
  let currentView = "home";
  let activeTab = "counters";
  let timerManuallyPaused = false;
  let patternOwner = null;
  let documentURL = null;
  let documentRequest = 0;
  let fileBusy = false;
  const documentStore = MonTricotDocuments.createStore();
  const activeProject = () => state.projects.find((project) => project.id === state.activeId);

  function load() {
    try {
      const loaded = M.load(localStorage);
      state = loaded.state;
      const timerStopped = M.syncSessionTimer(state);
      if (loaded.migrated || timerStopped) save();
    } catch {
      saveBlocked = true;
      storageWarning = "Sauvegarde inaccessible ou invalide : elle est conservée sans modification. Les changements de cette session ne seront pas enregistrés. Vérifiez l’accès au stockage avant de recharger.";
    }
  }
  function save() {
    if (saveBlocked) return false;
    try {
      localStorage.setItem("mon-tricot.v2", JSON.stringify(M.stateForStorage(state)));
      storageWarning = "";
      return true;
    } catch {
      storageWarning = "Enregistrement impossible. Gardez cette page ouverte : les changements restent seulement en mémoire.";
      return false;
    }
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(text, className, action, label) {
    const node = element("button", className, text);
    node.type = "button";
    if (label) node.setAttribute("aria-label", label);
    node.addEventListener("click", action);
    return node;
  }
  function commit(action, message = "") {
    try { const result = action(); save(); render(typeof message === "function" ? message(result) : message); }
    catch (error) { render(error.message); }
  }
  function persistCandidate(candidate) {
    if (saveBlocked) throw new Error("Le stockage local est indisponible. Vos données actuelles sont conservées.");
    const validated = M.validateState(candidate);
    localStorage.setItem("mon-tricot.v2", JSON.stringify(M.stateForStorage(validated)));
    state = validated;
    storageWarning = "";
  }
  function renderHome() {
    $("project-count").textContent = state.projects.length;
    $("project-grid").replaceChildren(...state.projects.map((project, index) => {
      const card = button("", `project-card tone-${index % 3}`, () => openProjectView(project.id), `Ouvrir ${project.name}, ${project.totalRows} rang${project.totalRows > 1 ? "s" : ""}`);
      const cover = element("div", "project-cover");
      const top = element("div", "project-cover-top");
      top.append(element("span", "project-label", `OUVRAGE ${String(index + 1).padStart(2, "0")}`), element("span", "project-arrow", "↗"));
      const icon = document.createElement("img"); icon.src = "./icons/icon.svg"; icon.alt = ""; icon.width = 76; icon.height = 76;
      cover.append(top, icon);
      if (project.timerStartedAt !== null) cover.append(element("span", "running-badge", "● Séance en cours"));
      const body = element("div", "project-card-body");
      body.append(element("h3", "", project.name));
      const metrics = element("p", "project-metrics", `${project.totalRows} rang${project.totalRows > 1 ? "s" : ""} · ${new Intl.NumberFormat("fr-FR").format(project.yarnBalls)} pelotes`);
      const bottom = element("div", "project-card-bottom");
      const clock = element("span", "card-clock", M.formatTime(M.elapsedTime(project))); clock.dataset.projectClock = project.id;
      const hasPattern = project.pattern.title || project.pattern.notes || project.pattern.link || project.pattern.files.length;
      bottom.append(clock, element("span", "pattern-indicator", hasPattern ? "Patron ajouté" : "À vos aiguilles"));
      body.append(metrics, bottom); card.append(cover, body); return card;
    }));
  }
  function patternDirty() {
    const project = activeProject();
    return project && patternOwner === project.id && ["title", "link", "notes"].some((field) => $("pattern-" + field).value !== project.pattern[field]);
  }
  function leavePattern() {
    if (activeTab === "pattern" && patternDirty() && !window.confirm("Quitter le patron sans enregistrer vos dernières modifications ?")) return false;
    patternOwner = null;
    return true;
  }
  function openProjectView(projectId) {
    if (!leavePattern()) return;
    if (!state.projects.some((project) => project.id === projectId)) return;
    state.activeId = projectId; currentView = "project"; activeTab = "counters";
    timerManuallyPaused = false; syncTimer();
    save(); render(); window.scrollTo({ top: 0, behavior: "auto" });
    $("project-name").tabIndex = -1; $("project-name").focus({ preventScroll: true });
  }
  function selectTab(tab) {
    if (tab === activeTab) return;
    if (!leavePattern()) return;
    activeTab = tab; render(); $("tab-" + tab).focus();
  }
  $("back-home").addEventListener("click", () => {
    if (!leavePattern()) return;
    currentView = "home"; syncTimer(); render(); window.scrollTo({ top: 0, behavior: "auto" }); $("new-project").focus({ preventScroll: true });
  });
  for (const tab of ["counters", "pattern"]) {
    $("tab-" + tab).addEventListener("click", () => selectTab(tab));
    $("tab-" + tab).addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      selectTab(event.key === "Home" ? "counters" : event.key === "End" ? "pattern" : tab === "counters" ? "pattern" : "counters");
    });
  }
  function renderPattern() {
    const project = activeProject();
    if (!project) return;
    patternOwner = project.id;
    for (const field of ["title", "link", "notes"]) $("pattern-" + field).value = project.pattern[field];
    $("open-pattern-link").hidden = !project.pattern.link;
    $("open-pattern-link").href = project.pattern.link || "#";
    $("pattern-form-status").textContent = "";
    $("document-status").textContent = "";
    renderDocuments();
  }
  function renderDocuments() {
    const project = activeProject();
    if (!project) return;
    $("document-count").textContent = project.pattern.files.length;
    $("pattern-documents").replaceChildren(...project.pattern.files.map((file) => {
      const row = element("div", "document-row");
      const badge = element("span", "document-type", file.type === "application/pdf" ? "PDF" : "IMG");
      const open = button("", "document-name", () => { void openDocument(file); }, `Consulter ${file.name}`);
      open.append(element("strong", "", file.name), element("span", "", `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(file.size / (file.size < 1048576 ? 1024 : 1048576))} ${file.size < 1048576 ? "Ko" : "Mo"} · Consulter`));
      const remove = button("×", "document-remove", () => { void removeDocument(file); }, `Retirer ${file.name}`);
      row.append(badge, open, remove); return row;
    }));
  }
  $("pattern-form").addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const candidate = M.validateState(state);
      const project = candidate.projects.find((item) => item.id === state.activeId);
      M.setPattern(project, { title: $("pattern-title").value, link: $("pattern-link").value, notes: $("pattern-notes").value });
      persistCandidate(candidate); render(); renderPattern();
      $("pattern-form-status").textContent = "Patron enregistré sur cet appareil.";
    } catch (error) { $("pattern-form-status").textContent = error.message; }
  });
  $("pattern-file").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    const projectId = activeProject()?.id;
    if (!file || !projectId || fileBusy) return;
    fileBusy = true; $("pattern-file").disabled = true;
    $("document-status").textContent = "Enregistrement du document…";
    let fileId = null;
    let stored = false;
    try {
      const details = await MonTricotDocuments.inspectFile(file);
      const project = state.projects.find((item) => item.id === projectId);
      if (!project) throw new Error("Cet ouvrage n’existe plus.");
      if (project.pattern.files.length >= MonTricotDocuments.MAX_FILES) throw new Error("Cet ouvrage contient déjà 10 documents. Retirez-en un avant d’en ajouter un autre.");
      fileId = globalThis.crypto?.randomUUID?.() ?? `doc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      await documentStore.put(fileId, file, details.type); stored = true;
      const candidate = M.validateState(state);
      const target = candidate.projects.find((item) => item.id === projectId);
      if (!target) throw new Error("Cet ouvrage n’existe plus.");
      M.addPatternFile(target, { id: fileId, ...details });
      persistCandidate(candidate); render();
      if (activeProject()?.id === projectId) { renderDocuments(); $("document-status").textContent = "Document ajouté. Il reste disponible hors connexion sur cet appareil."; }
    } catch (error) {
      if (stored) await documentStore.remove([fileId]).catch(() => {});
      $("document-status").textContent = error.message;
    } finally { fileBusy = false; $("pattern-file").disabled = false; $("pattern-file").value = ""; }
  });
  async function removeDocument(file) {
    if (!window.confirm(`Retirer « ${file.name} » de cet ouvrage ? Les autres documents et vos notes sont conservés.`)) return;
    try {
      const candidate = M.validateState(state);
      M.removePatternFile(candidate.projects.find((project) => project.id === state.activeId), file.id);
      persistCandidate(candidate); render(); renderDocuments();
      await documentStore.remove([file.id]);
      $("document-status").textContent = "Document retiré.";
    } catch (error) { $("document-status").textContent = error.message; }
  }
  async function openDocument(file) {
    const request = ++documentRequest;
    $("document-dialog-title").textContent = file.name;
    $("document-view-status").textContent = "Ouverture du document…";
    $("document-image").hidden = true; $("document-open").hidden = true; $("document-download").hidden = true;
    $("document-dialog").showModal();
    try {
      const blob = await documentStore.get(file.id);
      if (request !== documentRequest || !$("document-dialog").open) return;
      if (!blob) throw new Error("Ce fichier n’est plus disponible sur cet appareil. Ajoutez-le à nouveau depuis vos fichiers.");
      documentURL = URL.createObjectURL(blob);
      $("document-download").href = documentURL; $("document-download").download = file.name; $("document-download").hidden = false;
      if (file.type.startsWith("image/")) {
        $("document-image").src = documentURL; $("document-image").alt = file.name; $("document-image").hidden = false;
        $("document-image").onerror = () => { $("document-view-status").textContent = "L’image ne peut pas être affichée. Vous pouvez la télécharger ci-dessous."; };
      } else {
        $("document-open").href = documentURL; $("document-open").hidden = false;
      }
      $("document-view-status").textContent = file.type === "application/pdf" ? "Ouvrez le PDF dans le lecteur de votre navigateur, ou téléchargez-le." : "";
    } catch (error) { $("document-view-status").textContent = error.message; }
  }
  $("close-document").addEventListener("click", () => $("document-dialog").close());
  $("document-dialog").addEventListener("close", () => {
    documentRequest += 1;
    $("document-image").onerror = null; $("document-image").removeAttribute("src");
    if (documentURL) { URL.revokeObjectURL(documentURL); documentURL = null; }
  });
  window.addEventListener("beforeunload", (event) => { if (patternDirty()) { event.preventDefault(); event.returnValue = ""; } });

  function counterCard(item) {
    const card = element("article", `subcounter-card${item.notice ? " celebrate" : ""}${item.status === "paused" ? " is-paused" : ""}`);
    card.dataset.counterId = item.id;
    card.setAttribute("aria-label", item.name);
    const heading = element("div", "section-heading");
    const title = element("h3", "", item.name);
    heading.append(title, button("Réglages", "text-button", () => openCounter(item), `Réglages de ${item.name}`));
    const status = { active: "Actif", paused: "En pause", finished: "Terminé" }[item.status];
    const badge = element("span", `status-badge ${item.status}`, status);
    const numbers = element("div", "subcounter-numbers");
    const rows = element("p", "subcounter-rows");
    rows.append(element("strong", "current-rows", item.currentRows), document.createTextNode(` / ${item.frequency} rangs`));
    const plural = (item.goal ?? item.completedSeries) > 1 ? "s" : "";
    const series = element("p", "series-count", `${item.completedSeries}${item.goal === null ? "" : ` / ${item.goal}`} série${plural} terminée${plural}`);
    numbers.append(rows, series);
    const progress = element("div", "progress");
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", `Série de ${item.name}`);
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", String(item.frequency));
    progress.setAttribute("aria-valuenow", String(item.currentRows));
    const fill = element("div", "progress-fill");
    fill.style.width = `${item.currentRows / item.frequency * 100}%`;
    progress.append(fill);
    card.append(heading, badge, numbers, progress);
    if (item.notice) card.append(element("p", "counter-notice", `Série ${item.completedSeries} terminée${item.status === "finished" ? " · objectif atteint" : ""}. ${item.name} : action à effectuer selon votre patron. Le geste n’est pas confirmé par le compteur.`));
    const toggle = button(item.status === "active" ? "Mettre en pause" : "Reprendre", `pause-button ${item.status === "active" ? "pause-action" : "resume-action"}`, () => {
      commit(() => M.toggleCounter(activeProject(), item.id));
      const restored = [...$("subcounters").children].find((node) => node.dataset.counterId === item.id);
      restored?.querySelector(".pause-button")?.focus({ preventScroll: true });
    }, `${item.status === "active" ? "Mettre en pause" : "Reprendre"} ${item.name}`);
    if (item.status === "finished" && item.goal !== null && item.completedSeries === item.goal) {
      card.append(element("p", "field-help goal-help", "Objectif atteint. Modifiez l’objectif dans les réglages pour reprendre."));
    } else card.append(toggle);
    return card;
  }
  function renderTimer() {
    for (const clock of document.querySelectorAll("[data-project-clock]")) {
      const item = state.projects.find((project) => project.id === clock.dataset.projectClock);
      if (item) clock.textContent = M.formatTime(M.elapsedTime(item));
    }
    const project = activeProject();
    if (!project) return;
    const running = project.timerStartedAt !== null;
    const elapsed = M.elapsedTime(project);
    $("project-time").textContent = M.formatTime(elapsed);
    $("project-time").setAttribute("aria-label", `Temps passé : ${Math.floor(elapsed / 3600000)} heures et ${Math.floor(elapsed / 60000) % 60} minutes`);
    $("timer-toggle").textContent = running ? "Pause" : "Reprendre";
    $("timer-toggle").setAttribute("aria-label", running ? "Mettre le chrono en pause" : "Reprendre le chrono");
    $("timer-toggle").classList.toggle("is-paused", !running);
    $("timer-state").textContent = running ? "En cours · démarre à l’ouverture de l’ouvrage et s’arrête quand vous le quittez." : timerManuallyPaused ? "En pause manuelle · reprenez le chrono quand vous le souhaitez." : "En pause · reprend au retour dans cet ouvrage.";

  }
  function render(message = "") {
    const project = activeProject();
    if (!project) { currentView = "home"; activeTab = "counters"; patternOwner = null; }
    $("home-view").hidden = currentView !== "home";
    $("empty-state").hidden = state.projects.length > 0;
    $("project-panel").hidden = currentView !== "project" || !project;
    document.body.classList.toggle("counter-screen", currentView === "project" && activeTab === "counters");
    $("counter-view").hidden = activeTab !== "counters";
    $("pattern-view").hidden = activeTab !== "pattern";
    for (const tab of ["counters", "pattern"]) {
      $("tab-" + tab).setAttribute("aria-selected", String(activeTab === tab));
      $("tab-" + tab).tabIndex = activeTab === tab ? 0 : -1;
    }
    renderHome();
    $("save-status").textContent = storageWarning || "Sauvegarde automatique · sur cet appareil";
    $("save-status").parentElement.classList.toggle("warning", Boolean(storageWarning));
    $("milestone").textContent = currentView === "project" ? message : "";
    $("app-notice").textContent = currentView === "home" ? message : "";
    if (!project) return;
    $("project-name").textContent = project.name;
    $("total-rows").textContent = project.totalRows;
    $("yarn-used").textContent = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(project.yarnBalls);
    renderTimer();
    $("undo-row").disabled = project.history.length === 0;
    $("undo-help").textContent = project.history.length ? `${project.history.length} ajout${project.history.length > 1 ? "s" : ""} annulable${project.history.length > 1 ? "s" : ""} · 100 derniers au maximum` : "L’annulation sera disponible après le prochain ajout de rang.";
    $("add-row").disabled = project.totalRows === M.MAX;
    $("subcounters").replaceChildren(...project.counters.map(counterCard));
    $("no-counters").hidden = project.counters.length > 0;
    if (currentView === "project" && activeTab === "pattern" && patternOwner !== project.id) renderPattern();
  }
  function openProject(edit) {
    editingProject = edit;
    $("project-actions").hidden = !edit;
    $("project-form").reset();
    $("project-error").textContent = "";
    $("dialog-title").textContent = edit ? "Modifier l’ouvrage" : "Un nouvel ouvrage";
    $("submit-project").textContent = edit ? "Enregistrer" : "Créer l’ouvrage";
    $("name-input").value = edit ? activeProject().name : "";
    $("yarn-input").value = edit ? activeProject().yarnBalls : 0;
    $("project-dialog").showModal();
    $("name-input").focus();
  }
  function openCounter(item = null) {
    editingCounterId = item?.id ?? null;
    $("counter-form").reset();
    $("counter-error").textContent = "";
    $("counter-dialog-title").textContent = item ? "Régler le sous-compteur" : "Un sous-compteur";
    $("counter-name").value = item?.name ?? "Augmentations";
    $("frequency-input").value = item?.frequency ?? 8;
    $("goal-input").value = item?.goal ?? "";
    $("rows-input").value = item?.currentRows ?? 0;
    $("series-input").value = item?.completedSeries ?? 0;
    $("status-input").value = item?.status ?? "active";
    $("corrections").hidden = !item;
    $("corrections").open = false;
    $("counter-danger").hidden = !item;
    $("submit-counter").textContent = item ? "Enregistrer" : "Ajouter le sous-compteur";
    $("counter-dialog").showModal();
    $("counter-name").focus();
  }
  const readNumber = (field) => {
    const input = $(field);
    const value = input.valueAsNumber;
    if (!input.value.trim() || !Number.isSafeInteger(value)) throw new Error("Saisissez des nombres entiers valides, sans décimales.");
    return value;
  };
  function closeCounter() { $("counter-dialog").close(); $("add-counter").focus(); }
  $("new-project").addEventListener("click", () => openProject(false));
  $("first-project").addEventListener("click", () => openProject(false));
  $("edit-project").addEventListener("click", () => openProject(true));
  $("edit-yarn").addEventListener("click", () => { openProject(true); $("yarn-input").focus(); });
  function syncTimer(visible = document.visibilityState === "visible") {
    const changed = M.syncSessionTimer(state, {
      projectId: currentView === "project" ? state.activeId : null,
      visible, paused: timerManuallyPaused
    });
    if (changed) save();
  }
  $("timer-toggle").addEventListener("click", () => commit(() => {
    timerManuallyPaused = !timerManuallyPaused;
    syncTimer();
  }));
  setInterval(() => { if (document.visibilityState === "visible") renderTimer(); }, 1000);
  // Points de sauvegarde sans laisser un chrono tourner dans la sauvegarde.
  setInterval(() => {
    if (currentView === "project" && document.visibilityState === "visible" && activeProject()?.timerStartedAt !== null) save();
  }, 10000);
  document.addEventListener("visibilitychange", () => { syncTimer(); renderTimer(); });
  window.addEventListener("pagehide", () => { syncTimer(false); });
  window.addEventListener("pageshow", () => { syncTimer(); renderTimer(); });
  $("reset-time").addEventListener("click", () => {
    if (!window.confirm("Remettre le temps de cet ouvrage à zéro et arrêter son chronomètre ? Les rangs et les pelotes sont conservés.")) return;
    commit(() => { M.resetTimer(activeProject()); timerManuallyPaused = true; }, "Temps remis à zéro."); $("project-dialog").close();
  });
  $("delete-project").addEventListener("click", () => {
    const project = activeProject();
    if (!window.confirm(`Supprimer définitivement « ${project.name} », ses compteurs, son temps et ses pelotes ? Les autres ouvrages seront conservés.`)) return;
    // Enregistrer avant de remplacer l'écran : un échec ne doit pas masquer l'ouvrage.
    const candidate = M.validateState(state);
    M.deleteProject(candidate, project.id);
    try {
      if (saveBlocked) throw new Error("Sauvegarde inaccessible.");
      localStorage.setItem("mon-tricot.v2", JSON.stringify(M.stateForStorage(candidate)));
      state = candidate; storageWarning = "";
      currentView = "home"; activeTab = "counters"; patternOwner = null;
      render("Ouvrage supprimé."); $("project-dialog").close(); $("new-project").focus();
      void documentStore.remove(project.pattern.files.map((file) => file.id)).catch(() => {});
    } catch { $("project-error").textContent = "Suppression impossible : l’enregistrement local est indisponible. L’ouvrage est conservé."; }
  });
  $("close-dialog").addEventListener("click", () => $("project-dialog").close());
  $("close-counter").addEventListener("click", closeCounter);
  $("add-counter").addEventListener("click", () => openCounter());
  $("project-form").addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const candidate = M.createProject($("name-input").value);
      const yarnBalls = $("yarn-input").valueAsNumber;
      M.updateProject(candidate, { name: candidate.name, yarnBalls });
      if (editingProject) M.updateProject(activeProject(), { name: candidate.name, yarnBalls });
      else { state.projects.push(candidate); state.activeId = candidate.id; currentView = "project"; activeTab = "counters"; patternOwner = null; }
      if (!editingProject) { timerManuallyPaused = false; syncTimer(); }
      save(); render(); $("project-dialog").close(); $(activeTab === "pattern" ? "tab-pattern" : "add-row").focus();
    } catch (error) { $("project-error").textContent = error.message; }
  });
  $("counter-form").addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const values = { name: $("counter-name").value, frequency: readNumber("frequency-input"), goal: $("goal-input").value === "" && !$("goal-input").validity.badInput ? null : readNumber("goal-input") };
      if (editingCounterId) {
        Object.assign(values, { currentRows: readNumber("rows-input"), completedSeries: readNumber("series-input"), status: $("status-input").value });
        M.editCounter(activeProject(), editingCounterId, values);
      } else M.createCounter(activeProject(), values);
      save(); render("Sous-compteur enregistré. L’historique d’annulation de cet ouvrage repart de zéro."); closeCounter();
    } catch (error) {
      $("counter-error").textContent = error.message;
      if (editingCounterId) $("corrections").open = true;
    }
  });
  $("add-row").addEventListener("click", () => commit(() => M.addRow(activeProject()), (notices) =>
    notices.map((item) => `${item.name} : série ${item.completedSeries} terminée${item.status === "finished" ? ", objectif atteint" : ""}. Action à effectuer selon votre patron ; geste non confirmé.`).join(" ")
  ));
  $("undo-row").addEventListener("click", () => commit(() => M.undoRow(activeProject()), "Dernier ajout annulé : tous les compteurs ont retrouvé leur état précédent."));
  $("reset-counter").addEventListener("click", () => {
    if (!window.confirm("Réinitialiser ce sous-compteur et le réactiver ? Le total de l’ouvrage sera conservé. L’historique d’annulation sera effacé.")) return;
    commit(() => M.resetCounter(activeProject(), editingCounterId), "Sous-compteur réinitialisé."); closeCounter();
  });
  $("delete-counter").addEventListener("click", () => {
    if (!window.confirm("Supprimer ce sous-compteur ? Le total de l’ouvrage sera conservé. Cette action est définitive et efface l’historique d’annulation.")) return;
    commit(() => M.deleteCounter(activeProject(), editingCounterId), "Sous-compteur supprimé."); closeCounter();
  });
  $("reset-project").addEventListener("click", () => {
    if (!window.confirm(`Remettre les rangs et séries de « ${activeProject().name} » à zéro et réactiver ses sous-compteurs ? Le temps, les pelotes et les réglages sont conservés. Cette action est définitive.`)) return;
    commit(() => M.resetProject(activeProject()), "Ouvrage réinitialisé."); $("project-dialog").close();
  });
  // Un autre onglet ne doit pas laisser cet écran travailler sur un ancien historique.
  window.addEventListener("storage", (event) => {
    if (event.key !== "mon-tricot.v2" && event.key !== null) return;
    saveBlocked = false;
    storageWarning = "";
    $("counter-dialog").close(); $("project-dialog").close();
    timerManuallyPaused = false;
    state = { version: 4, projects: [], activeId: null };
    currentView = "home"; activeTab = "counters"; patternOwner = null; $("document-dialog").close();
    document.dispatchEvent(new Event("mon-tricot-data-changed"));
    load(); render("Les données ont changé dans un autre onglet. L’affichage a été actualisé.");
  });
  load(); render();
  MonTricotPWA.init({
    flush: save
  });
})();
