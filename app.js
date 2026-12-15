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
    return { id: id(), name: name(projectName), totalRows: 0, counters: [], history: [], elapsedMs: 0, timerStartedAt: null, yarnBalls: 0, acknowledgedRows: [], reading: defaultReading(), pattern: { title: "", link: "", notes: "", files: [] } };
  }
  function defaultReading(pattern) {
    return { fileId: pattern?.files[0]?.id ?? null, page: 1, line: 0, marker: 35, showMarker: false, note: "" };
  }
  function patternLines(project) { return project.pattern.notes.split(/\r?\n/).map((line) => line.trim()).filter(Boolean); }
  function validateReading(value, pattern) {
    if (!value || (value.fileId !== null && !pattern.files.some((file) => file.id === value.fileId)) || !integer(value.page, 1) || value.page > 9999 || !integer(value.line) || value.line > Math.max(0, patternLines({ pattern }).length - 1) || !integer(value.marker) || value.marker > 100 || typeof value.showMarker !== "boolean" || typeof value.note !== "string" || value.note.length > 300) throw new Error("Le repère du patron est invalide.");
    return { fileId: value.fileId, page: value.page, line: value.line, marker: value.marker, showMarker: value.showMarker, note: value.note };
  }
  function setReading(project, values) {
    project.reading = validateReading({ ...project.reading, ...values }, project.pattern);
  }
  function createRowGuard(now = () => performance.now()) {
    let availableAt = -Infinity;
    return {
      remaining: () => Math.max(0, availableAt - now()),
      run(action) {
        if (now() < availableAt) return { accepted: false };
        const previous = availableAt;
        availableAt = now() + 1000;
        try { return { accepted: true, value: action() }; }
        catch (error) { availableAt = previous; throw error; }
      }
    };
  }
  function seriesActions(project) {
    const latest = project.history.at(-1);
    if (!latest || project.acknowledgedRows.includes(project.totalRows)) return [];
    return project.counters.filter((item, index) => item.goal !== null && item.status === "finished" && item.completedSeries === item.goal && latest.before.counters[index]?.status === "active" && item.completedSeries === latest.before.counters[index].completedSeries + 1 && item.notice);
  }
  function acknowledgeSeries(project) {
    if (seriesActions(project).length) project.acknowledgedRows.push(project.totalRows);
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
    project.reading.line = Math.min(project.reading.line, Math.max(0, patternLines(project).length - 1));
  }
  function addPatternFile(project, file) {
    project.pattern = validatePattern({ ...project.pattern, files: [...project.pattern.files, file] });
    if (project.pattern.files.length === 1) setReading(project, { fileId: file.id, page: 1 });
  }
  function removePatternFile(project, fileId) {
    if (!project.pattern.files.some((file) => file.id === fileId)) throw new Error("Document introuvable.");
    project.pattern = validatePattern({ ...project.pattern, files: project.pattern.files.filter((file) => file.id !== fileId) });
    if (project.reading.fileId === fileId) setReading(project, { fileId: project.pattern.files[0]?.id ?? null, page: 1 });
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
    const previous = project.counters[index];
    const validated = counter(item);
    const sameProgress = ["frequency", "currentRows", "completedSeries", "goal"]
      .every(key => previous[key] === validated[key]);
    const compatibleStatus = previous.status === validated.status ||
      (previous.status !== "finished" && validated.status !== "finished");
    if (sameProgress && compatibleStatus) {
      validated.notice = previous.notice;
      if (previous.name !== validated.name) {
        for (const entry of project.history) {
          entry.before.counters[index].name = validated.name;
          entry.after.counters[index].name = validated.name;
        }
      }
      const latest = project.history.at(-1);
      if (latest && previous.status !== validated.status) {
        // Mémoriser les pauses postérieures au rang sans changer qui l’a tricoté.
        const pauses = new Set(latest.pauses);
        if (pauses.has(counterId)) pauses.delete(counterId);
        else pauses.add(counterId);
        if (pauses.size) latest.pauses = [...pauses];
        else delete latest.pauses;
        latest.after.counters[index].status = validated.status;
      }
    } else {
      project.history = [];
    }
    project.counters[index] = validated;
    return validated;
  }
  function toggleCounter(project, counterId) {
    const item = project.counters.find((entry) => entry.id === counterId);
    if (!item) throw new Error("Sous-compteur introuvable.");
    if (item.status === "finished" && item.goal !== null && item.completedSeries === item.goal) throw new Error("Pour reprendre, relevez ou retirez l’objectif dans les réglages.");
    return editCounter(project, counterId, { status: item.status === "active" ? "paused" : "active" });
  }
  function resetCounter(project, counterId) {
    const reset = editCounter(project, counterId, { currentRows: 0, completedSeries: 0, status: "active" });
    reset.notice = false;
    project.history = [];
    return reset;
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
    project.acknowledgedRows = project.acknowledgedRows.filter((row) => row > project.history[0].before.totalRows);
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
    project.acknowledgedRows = project.acknowledgedRows.filter((row) => row <= project.totalRows);
  }
  function resetProject(project) {
    project.totalRows = 0;
    project.counters = project.counters.map((item) => ({ ...item, currentRows: 0, completedSeries: 0, status: "active", notice: false }));
    project.history = [];
    project.acknowledgedRows = [];
  }
  function validateState(value) {
    if (!value || ![2, 3, 4, 5].includes(value.version) || !Array.isArray(value.projects)) throw new Error("Sauvegarde de format inconnu.");
    const projects = value.projects.map((project) => {
      if (!project || typeof project.id !== "string" || !project.id || !Array.isArray(project.history) || project.history.length > HISTORY_LIMIT) throw new Error("Ouvrage invalide.");
      if (value.version >= 3 && ["elapsedMs", "timerStartedAt", "yarnBalls"].some((key) => project[key] === undefined)) throw new Error("Le suivi de l’ouvrage est incomplet.");
      if (value.version >= 4 && project.pattern === undefined) throw new Error("Le patron de l’ouvrage est manquant.");
      if (value.version >= 5 && ["reading", "acknowledgedRows"].some((key) => project[key] === undefined)) throw new Error("Le suivi visuel de l’ouvrage est incomplet.");
      const current = snapshot(project);
      const history = project.history.map((entry) => {
        if (!entry || typeof entry !== "object") throw new Error("Historique invalide.");
        const checked = { before: snapshot(entry.before), after: snapshot(entry.after) };
        if (entry.pauses !== undefined) {
          if (!Array.isArray(entry.pauses) || new Set(entry.pauses).size !== entry.pauses.length) throw new Error("Historique de pause invalide.");
          checked.pauses = [...entry.pauses];
        }
        return checked;
      });
      for (let i = 0; i < history.length; i++) {
        const expected = nextRow(history[i].before);
        for (const id of history[i].pauses ?? []) {
          const item = expected.counters.find(counter => counter.id === id);
          if (!item || item.status === "finished") throw new Error("Historique de pause incohérent.");
          item.status = item.status === "active" ? "paused" : "active";
        }
        if (!equal(expected, history[i].after) || (i > 0 && !equal(history[i - 1].after, history[i].before))) throw new Error("Historique incohérent.");
      }
      if (history.length && !equal(history.at(-1).after, current)) throw new Error("Historique incompatible avec les compteurs.");
      const pattern = validatePattern(project.pattern);
      const acknowledgedRows = project.acknowledgedRows === undefined && value.version < 5 ? [] : project.acknowledgedRows;
      if (!Array.isArray(acknowledgedRows) || acknowledgedRows.length > HISTORY_LIMIT || acknowledgedRows.some((row, index) => !integer(row, 1) || row > current.totalRows || (index > 0 && row <= acknowledgedRows[index - 1]))) throw new Error("Les confirmations de séries sont invalides.");
      return { id: project.id, name: name(project.name), ...current, history, ...projectTracking(project), acknowledgedRows: [...acknowledgedRows], pattern, reading: validateReading(value.version < 5 ? project.reading ?? defaultReading(pattern) : project.reading, pattern) };
    });
    if (projects.filter((project) => project.timerStartedAt !== null).length > 1) throw new Error("Une sauvegarde ne peut contenir qu’un seul chronomètre en marche.");
    const documentIds = projects.flatMap((project) => project.pattern.files.map((file) => file.id));
    if (new Set(documentIds).size !== documentIds.length) throw new Error("Un même document appartient à plusieurs ouvrages.");
    const ids = new Set(projects.map((project) => project.id));
    if (ids.size !== projects.length) throw new Error("Identifiants d’ouvrages dupliqués.");
    return { version: 5, projects, activeId: ids.has(value.activeId) ? value.activeId : (projects[0]?.id ?? null) };
  }
  function migrate(value) {
    if (!value || value.version !== 1 || !Array.isArray(value.projects)) throw new Error("Ancienne sauvegarde invalide.");
    const projects = value.projects.map((old) => {
      if (!old || !integer(old.frequency, 1) || !integer(old.totalRows)) throw new Error("Ancien compteur invalide.");
      return { id: old.id, name: old.name, totalRows: old.totalRows, counters: [{ id: id(), name: "Répétitions", frequency: old.frequency, currentRows: old.totalRows % old.frequency, completedSeries: Math.floor(old.totalRows / old.frequency), goal: null, status: "active", notice: false }], history: [] };
    });
    return validateState({ version: 2, projects, activeId: value.activeId });
  }
  // La clé v1 reste intacte. Le schéma 5 conserve la clé v2 pour prévenir les
  // anciennes fenêtres : elles refusent ce format au lieu d’en effacer les nouveaux champs.
  function load(storage) {
    const current = storage.getItem("mon-tricot.v2");
    if (current !== null) {
      const saved = JSON.parse(current);
      return { state: validateState(saved), migrated: saved.version < 5 };
    }
    const legacy = storage.getItem("mon-tricot.v1");
    return legacy !== null ? { state: migrate(JSON.parse(legacy)), migrated: true } : { state: { version: 5, projects: [], activeId: null }, migrated: false };
  }
  return { defaultReading, patternLines, validateReading, setReading, createRowGuard, seriesActions, acknowledgeSeries, syncSessionTimer, stateForStorage, MAX, HISTORY_LIMIT, validatePattern, setPattern, addPatternFile, removePatternFile, projectTracking, updateProject, elapsedTime, pauseTimer, startTimer, resetTimer, formatTime, deleteProject, createProject, createCounter, editCounter, toggleCounter, resetCounter, deleteCounter, addRow, undoRow, resetProject, validateState, migrate, load };
})();

if (typeof module !== "undefined" && module.exports) module.exports = MonTricot;

if (typeof document !== "undefined") (() => {
  const M = MonTricot;
  const $ = (id) => document.getElementById(id);
  let state = { version: 5, projects: [], activeId: null };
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
  const rowGuard = M.createRowGuard();
  let cooldownTimeout;
  let readerURL = null, readerFileKey = "", readerOwner = null, readerSourceKey = "";
  let readerRequest = 0;
  const viewer = PatternReader.create();
  let celebrationReadyAt = 0;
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
  const counterList = $("subcounters");
  function updateCounterRange() {
    const range = $("counter-range");
    const count = counterList.childElementCount;
    const height = counterList.firstElementChild?.offsetHeight;
    if (!height) { range.hidden = true; return; }
    const visible = Math.round(counterList.clientHeight / height);
    range.hidden = count <= visible;
    if (range.hidden) return;
    const start = Math.min(count - visible, Math.max(0, Math.round(counterList.scrollTop / height)));
    range.textContent = `↕ ${start + 1}–${start + visible}/${count}`;
    range.setAttribute("aria-label", `Sous-compteurs ${start + 1} à ${start + visible} sur ${count}`);
  }
  counterList.addEventListener("scroll", updateCounterRange, {passive:true});
  window.addEventListener("resize", updateCounterRange);
  function showLatestCounters() {
    counterList.scrollTop = counterList.scrollHeight;
    updateCounterRange();
  }
  function openProjectView(projectId) {
    if (!leavePattern()) return;
    if (!state.projects.some((project) => project.id === projectId)) return;
    state.activeId = projectId; currentView = "project"; activeTab = "counters";
    timerManuallyPaused = false; syncTimer();
    save(); render(); showLatestCounters(); window.scrollTo({ top: 0, behavior: "auto" });
    $("project-name").tabIndex = -1; $("project-name").focus({ preventScroll: true });
  }
  function selectTab(tab) {
    if (tab === activeTab) return;
    if (!leavePattern()) return;
    activeTab = tab; render();
    if (tab === "counters") showLatestCounters();
    window.scrollTo(0, 0); $("project-name").focus({preventScroll:true});
  }
  $("back-home").addEventListener("click", () => {
    if (activeTab === "pattern") return selectTab("counters");
    currentView = "home"; syncTimer(); render(); window.scrollTo({ top: 0, behavior: "auto" }); $("new-project").focus({ preventScroll: true });
  });
  const menu = $("session-menu");
  $("open-session").addEventListener("click", () => menu.showModal());
  $("close-session").addEventListener("click", () => menu.close());
  menu.addEventListener("click", event => {
    if (event.target.closest("button")) menu.close();
  }, true);
  $("session-settings").addEventListener("click", () => $("open-settings").click());
  $("menu-add").addEventListener("click", () => openCounter());
  $("tab-pattern").addEventListener("click", () => selectTab("pattern"));
  $("tab-counters").addEventListener("click", () => selectTab("counters"));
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
      PatternReader.forget(file.id);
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

  function clearReaderFile() {
    readerRequest += 1;
    readerFileKey = "";
    viewer.clear();
    $("reader-open-file").removeAttribute("href");
    if (readerURL) URL.revokeObjectURL(readerURL);
    readerURL = null;
  }
  async function loadReaderFile(project, file) {
    const key = `${project.id}:${file.id}`;
    if (readerFileKey === key) return;
    clearReaderFile(); readerFileKey = key;
    const request = ++readerRequest;
    $("reader-status").textContent = "Chargement du patron…";
    try {
      const blob = await documentStore.get(file.id);
      if (request !== readerRequest) return;
      if (!blob) throw new Error("Document introuvable sur cet appareil. Ajoutez-le à nouveau dans « Préparer le patron ».");
      readerURL = URL.createObjectURL(blob);
      $("reader-open-file").href = readerURL;
      await viewer.open(file, blob, readerURL, project.reading);
      if (request === readerRequest) $("reader-status").textContent = "";
    } catch (error) {
      if (request === readerRequest) {
        $("reader-status").textContent = readerURL ? "Lecture impossible. Ouvrez le document depuis le menu •••." : error.message;
      }
    }
  }
  function renderReader() {
    const project = activeProject();
    if (!project || currentView !== "project" || activeTab !== "counters") {
      if (readerFileKey || readerURL) clearReaderFile();
      return;
    }
    const reading = project.reading;
    const file = project.pattern.files.find((item) => item.id === reading.fileId);
    const lines = M.patternLines(project);
    $("reader-title").textContent = project.pattern.title || "Mon patron";
    const sourceKey = JSON.stringify(project.pattern.files.map(({id,name}) => [id,name]));
    if (readerSourceKey !== sourceKey) {
      readerSourceKey = sourceKey;
      const notes = element("option", "", "Mes explications"); notes.value = "";
      $("reader-source").replaceChildren(notes, ...project.pattern.files.map((file) => { const option = element("option", "", file.name); option.value = file.id; return option; }));
    }
    $("reader-source").value = reading.fileId ?? "";
    $("reader-source").hidden = !project.pattern.files.length;
    $("reader-empty").hidden = Boolean(file || lines.length);
    $("reader-notes").hidden = Boolean(file) || !lines.length;
    if (lines.length) {
      $("reader-step-label").textContent = `REPÈRE ${reading.line + 1} / ${lines.length}`;
      $("reader-instruction").textContent = lines[reading.line];
      $("previous-step").disabled = reading.line === 0;
      $("next-step").disabled = reading.line === lines.length - 1;
      $("step-progress").setAttribute("aria-valuemin", "1");
      $("step-progress").setAttribute("aria-valuemax", String(lines.length));
      $("step-progress").setAttribute("aria-valuenow", String(reading.line + 1));
      $("step-progress-fill").style.width = `${(reading.line + 1) / lines.length * 100}%`;
    }
    $("reader-file").hidden = !file;
    $("reader-fallback").hidden = !file;
    if (document.activeElement !== $("reading-note") || readerOwner !== project.id) $("reading-note").value = reading.note;
    readerOwner = project.id;
    if (file) void loadReaderFile(project, file);
    else { if (readerFileKey || readerURL) clearReaderFile(); $("reader-status").textContent = ""; }
  }
  function updateReading(values) {
    try {
      const candidate = M.validateState(state);
      M.setReading(candidate.projects.find((item) => item.id === state.activeId), values);
      persistCandidate(candidate); renderReader(); $("reader-status").textContent = "";
      $("save-status").textContent = "Sauvegarde automatique · sur cet appareil";
      $("save-status").parentElement.classList.remove("warning");
    } catch (error) { renderReader(); $("reader-status").textContent = error.message; }
  }
  $("reader-source").addEventListener("change", (event) => updateReading({ fileId: event.target.value || null, page: 1 }));
  const saveReadingNote = (event) => {
    if (activeProject()?.reading.note !== event.target.value) updateReading({ note: event.target.value });
  };
  $("reading-note").addEventListener("input", saveReadingNote);
  $("reading-note").addEventListener("change", saveReadingNote);
  $("previous-step").addEventListener("click", () => updateReading({ line: activeProject().reading.line - 1 }));
  $("next-step").addEventListener("click", () => updateReading({ line: activeProject().reading.line + 1 }));
  $("edit-inline-pattern").addEventListener("click", () => { selectTab("pattern"); $("pattern-title").focus(); });

  function renderRowButton() {
    const cooling = rowGuard.remaining() > 0;
    $("add-row").disabled = cooling || activeProject()?.totalRows === M.MAX;
    $("add-row").classList.toggle("is-cooling", cooling);
  }
  function renderCelebration() {
    const dialog = $("celebration-dialog");
    const project = activeProject();
    const actions = project && currentView === "project" ? M.seriesActions(project) : [];
    if (!actions.length) { if (dialog.open) dialog.close(); return; }
    $("celebration-actions").replaceChildren(...actions.map((item) => {
      const line = element("p", "celebration-action");
      line.append(element("strong", "", item.name), element("span", "", `${item.completedSeries} / ${item.goal} répétitions · terminé`));
      return line;
    }));
    if (dialog.open) return;
    $("celebration-instruction").textContent = "Réalisez le geste prévu par votre patron, puis touchez l’écran pour le confirmer.";
    $("confetti").replaceChildren(...Array.from({length:48}, (_,index) => {
      const particle = element("i", "confetti-piece");
      particle.style.setProperty("--x", `${(index * 37 + 11) % 100}%`);
      particle.style.setProperty("--delay", `${-(index % 17) / 5}s`);
      particle.style.setProperty("--duration", `${2.5 + index % 5 * .35}s`);
      particle.style.setProperty("--color", ["#a8c29a","#e1b976","#fff9e9","#84b8a4","#d4a396"][index % 5]);
      return particle;
    }));
    celebrationReadyAt = performance.now() + 1000;
    $("confirm-series").disabled = true;
    setTimeout(() => { $("confirm-series").disabled = false; }, 1010);
    dialog.showModal();
  }
  $("celebration-dialog").addEventListener("cancel", (event) => event.preventDefault());
  $("celebration-dialog").addEventListener("click", () => {
    if (performance.now() < celebrationReadyAt) return;
    try {
      const candidate = M.validateState(state);
      M.acknowledgeSeries(candidate.projects.find((item) => item.id === state.activeId));
      persistCandidate(candidate); $("celebration-dialog").close(); render(); $("add-row").focus({preventScroll:true});
    } catch { $("celebration-instruction").textContent = "Confirmation non enregistrée. Vérifiez le stockage de cet appareil, puis touchez l’écran pour réessayer."; }
  });

  function removeCounter(id) {
    const project = activeProject();
    const item = project.counters.find(counter => counter.id === id);
    if (!item || !window.confirm(`Supprimer « ${item.name} » ? Le total des rangs et les autres sous-compteurs seront conservés. Cette action est définitive et efface l’historique d’annulation de cet ouvrage.`)) return;
    commit(() => M.deleteCounter(project, id), "Sous-compteur supprimé.");
    if ($("counter-dialog").open) closeCounter();
  }

  function closeSwipes(except) {
    for (const card of $("subcounters").querySelectorAll("[data-swipe]")) {
      if (card !== except) delete card.dataset.swipe;
    }
  }
  document.addEventListener("pointerdown", event => closeSwipes(event.target.closest(".session-counter")));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeSwipes();
  });

  function attachSwipe(card, row, item) {
    const edit = button("Modifier", "swipe-edit", () => {
      closeSwipes();
      openCounter(item);
    }, "Modifier " + item.name);
    const remove = button("Supprimer", "swipe-delete", () => {
      closeSwipes();
      removeCounter(item.id);
    }, "Supprimer " + item.name);
    function addIcon(action, path) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      const shape = document.createElementNS(svg.namespaceURI, "path");
      shape.setAttribute("d", path);
      svg.append(shape);
      action.prepend(svg);
    }
    addIcon(edit, "M14 5l5 5M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15z");
    addIcon(remove, "M3 6h18M9 6V3h6v3M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14M10 10v7m4-7v7");
    card.append(edit, remove, row);
    let start, drag, origin, width;
    function cancel() {
      start = drag = null;
      card.classList.remove("dragging");
      card.style.removeProperty("--slide");
    }
    row.addEventListener("touchstart", event => {
      cancel();
      if (event.touches.length === 1) start = event.touches[0];
    }, {passive:true});
    row.addEventListener("touchmove", event => {
      if (!start || event.touches.length !== 1) return cancel();
      const dx = event.touches[0].clientX - start.clientX;
      const dy = event.touches[0].clientY - start.clientY;
      if (drag == null) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
        if (Math.abs(dx) < 1.3 * Math.abs(dy)) return cancel();
        width = edit.offsetWidth;
        origin = card.dataset.swipe === "edit" ? width : card.dataset.swipe === "delete" ? -width : 0;
        card.classList.add("dragging");
      }
      if (event.cancelable) event.preventDefault();
      drag = Math.max(-width, Math.min(width, origin + dx));
      card.dataset.swipe = drag > 0 ? "edit" : "delete";
      card.style.setProperty("--slide", drag + "px");
    }, {passive:false});
    row.addEventListener("touchend", event => {
      if (drag != null) {
        if (event.cancelable) event.preventDefault();
        if (Math.abs(drag) < width / 2) delete card.dataset.swipe;
      }
      cancel();
    }, {passive:false});
    row.addEventListener("touchcancel", () => { cancel(); closeSwipes(); });
    row.addEventListener("click", event => {
      if (!card.dataset.swipe) return;
      event.stopPropagation();
      closeSwipes();
    }, true);
  }

  function counterCard(item) {
    const due = item.notice && item.status === "active";
    const card = element("article", "session-counter " + item.status + (due ? " due" : ""));
    card.dataset.counterId = item.id;
    const row = element("div", "counter-face");
    const series = item.completedSeries + (item.goal === null ? "" : " / " + item.goal) +
      (item.completedSeries === 1 && item.goal === null ? " série" : " séries");
    const settings = button("", "counter-settings", () => openCounter(item),
      item.name + ", " + item.currentRows + " sur " + item.frequency + ", " + series + ", réglages");
    const label = element("span", "counter-label", item.name);
    const detail = due ? "✦ Geste à effectuer" : item.status === "paused" ? "En pause" :
      item.status === "finished" ? "Terminé" : "";
    if (detail || item.goal !== null || item.completedSeries) {
      label.append(element("small", "", [detail, series].filter(Boolean).join(" · ")));
    }
    const value = element("strong", "", item.currentRows);
    value.append(element("span", "", " / " + item.frequency));
    settings.append(label, value);
    row.append(settings);
    if (item.status === "finished" && item.goal !== null && item.completedSeries === item.goal) {
      row.append(element("span", "done-icon", "✓"));
    } else {
      const active = item.status === "active";
      row.append(button(active ? "Ⅱ" : "▶", "pause-button", () => {
        commit(() => M.toggleCounter(activeProject(), item.id));
        const restored = [...$("subcounters").children].find(node => node.dataset.counterId === item.id);
        restored?.querySelector(".pause-button")?.focus({preventScroll:true});
      }, (active ? "Mettre en pause " : "Reprendre ") + item.name));
    }
    const gauge = element("progress", "");
    gauge.max = item.frequency;
    gauge.value = item.currentRows;
    gauge.setAttribute("aria-label", "Série de " + item.name);
    row.append(gauge);
    attachSwipe(card, row, item);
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
    $("open-session").hidden = activeTab !== "counters";
    $("tab-counters").hidden = activeTab === "counters";
    $("back-home").setAttribute("aria-label", activeTab === "pattern" ? "Retour au tricot" : "Mes ouvrages");
    renderHome();
    $("save-status").textContent = storageWarning || "Sauvegarde automatique · sur cet appareil";
    $("save-status").parentElement.classList.toggle("warning", Boolean(storageWarning));
    $("milestone").textContent = currentView === "project" ? message : "";
    $("app-notice").textContent = currentView === "home" ? message : "";
    if (!project) { renderReader(); renderCelebration(); return; }
    $("project-name").textContent = project.name;
    $("total-rows").textContent = project.totalRows;
    $("yarn-used").textContent = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(project.yarnBalls);
    renderTimer();
    $("undo-row").disabled = project.totalRows === 0;
    $("undo-row").classList.toggle("no-history", project.history.length === 0);
    $("undo-help").textContent = project.history.length ? `${project.history.length} ajout${project.history.length > 1 ? "s" : ""} annulable${project.history.length > 1 ? "s" : ""} · 100 derniers au maximum` : "L’annulation sera disponible après le prochain ajout de rang.";
    renderRowButton();
    const list = $("subcounters");
    const previousTop = list.scrollTop;
    list.replaceChildren(...project.counters.map(counterCard));
    list.scrollTop = previousTop;
    updateCounterRange();
    // Ne pas manquer les rappels des compteurs hors du cadre.
    if (!message && list.scrollHeight > list.clientHeight) {
      const due = project.counters.filter(item => item.notice && item.status === "active");
      if (due.length) $("milestone").textContent = "✦ Geste à effectuer · " + due.map(item => item.name).join(", ");
    }
    if (currentView === "project" && activeTab === "pattern" && patternOwner !== project.id) renderPattern();
    renderReader();
    renderCelebration();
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
  function closeCounter() { $("counter-dialog").close(); $("add-counter").focus({preventScroll:true}); }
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
      project.pattern.files.forEach(file => PatternReader.forget(file.id));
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
      save(); render(); $("project-dialog").close(); $("add-row").focus();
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
      save(); render("Répétition enregistrée."); closeCounter();
      if (!editingCounterId) showLatestCounters();
    } catch (error) {
      $("counter-error").textContent = error.message;
      if (editingCounterId) $("corrections").open = true;
    }
  });
  $("add-row").addEventListener("click", () => {
    if ($("celebration-dialog").open) return;
    try {
      const result = rowGuard.run(() => M.addRow(activeProject()));
      if (!result.accepted) return;
      save(); render();
      clearTimeout(cooldownTimeout);
      cooldownTimeout = setTimeout(renderRowButton, Math.ceil(rowGuard.remaining()) + 10);
    } catch (error) { render(error.message); }
  });
  $("undo-row").addEventListener("click", () => {
    if (!activeProject().history.length) {
      $("milestone").textContent = "Aucun rang à annuler dans l’historique. Le prochain ajout sera annulable.";
      return;
    }
    commit(() => M.undoRow(activeProject()), "Dernier rang annulé.");
  });
  $("reset-counter").addEventListener("click", () => {
    if (!window.confirm("Réinitialiser ce sous-compteur et le réactiver ? Le total de l’ouvrage sera conservé. L’historique d’annulation sera effacé.")) return;
    commit(() => M.resetCounter(activeProject(), editingCounterId), "Sous-compteur réinitialisé."); closeCounter();
  });
  $("delete-counter").addEventListener("click", () => removeCounter(editingCounterId));
  $("reset-project").addEventListener("click", () => {
    if (!window.confirm(`Remettre les rangs et séries de « ${activeProject().name} » à zéro et réactiver ses sous-compteurs ? Le temps, les pelotes et les réglages sont conservés. Cette action est définitive.`)) return;
    commit(() => M.resetProject(activeProject()), "Ouvrage réinitialisé."); $("project-dialog").close();
  });
  // Un autre onglet ne doit pas laisser cet écran travailler sur un ancien historique.
  window.addEventListener("storage", (event) => {
    if (event.key !== "mon-tricot.v2" && event.key !== null) return;
    saveBlocked = false;
    storageWarning = "";
    menu.close(); $("counter-dialog").close(); $("project-dialog").close();
    timerManuallyPaused = false;
    state = { version: 5, projects: [], activeId: null };
    currentView = "home"; activeTab = "counters"; patternOwner = null; $("document-dialog").close();
    document.dispatchEvent(new Event("mon-tricot-data-changed"));
    load(); render("Les données ont changé dans un autre onglet. L’affichage a été actualisé.");
  });
  load(); render();
  MonTricotPWA.init({
    flush: save
  });
})();
