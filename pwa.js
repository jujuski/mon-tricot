"use strict";

const MonTricotPWA = (() => {
  // Contrôleur isolé pour tester les changements de visibilité et les requêtes concurrentes.
  function createWakeLockController({ navigator: nav, document: doc, onStatus }) {
    const supported = typeof nav.wakeLock?.request === "function";
    let enabled = false;
    let sentinel = null;
    let pending = false;
    let generation = 0;
    let suspended = false;
    const eligible = () => enabled && supported && !suspended && doc.visibilityState === "visible";
    function report(status) { onStatus(status); }
    function release() {
      generation += 1;
      const previous = sentinel;
      sentinel = null;
      if (previous) void (async () => { try { await previous.release(); } catch { /* Libération sans interruption de la séance. */ } })();
    }
    async function sync() {
      if (!supported) { report("unsupported"); return; }
      if (!eligible()) {
        release(); report(enabled ? "background" : "off"); return;
      }
      if (sentinel) { report("on"); return; }
      if (pending) return;
      pending = true;
      const token = generation;
      report("requesting");
      try {
        const acquired = await nav.wakeLock.request("screen");
        if (token !== generation || !eligible()) {
          await acquired.release();
        } else {
          sentinel = acquired;
          acquired.addEventListener("release", () => {
            if (sentinel === acquired) {
              sentinel = null;
              report(eligible() ? "unavailable" : (enabled ? "background" : "off"));
            }
          });
          if (acquired.released) { sentinel = null; report("unavailable"); }
          else report("on");
        }
      } catch {
        if (token === generation) report(eligible() ? "unavailable" : (enabled ? "background" : "off"));
      } finally {
        pending = false;
        // Repartir après une ancienne requête, mais jamais boucler sur un refus système.
        if (token !== generation && eligible()) void sync();
      }
    }
    return {
      supported,
      setEnabled(value) { enabled = supported && Boolean(value); if (!enabled) release(); return sync(); },
      visibilityChanged() { return sync(); },
      pageHidden() { suspended = true; release(); report(enabled ? "background" : (supported ? "off" : "unsupported")); },
      pageShown() { suspended = false; return sync(); }
    };
  }

  function init({ model, getState, replaceState, flush }) {
    const $ = (id) => document.getElementById(id);
    const status = (id, message) => { $(id).textContent = message; };
    let pendingImport = null;
    let installPrompt = null;
    let registration = null;
    let reloadRequested = false;
    let reloadAvailable = false;
    let installationObserved = false;
    let previousController = navigator.serviceWorker?.controller;
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const isInstalled = () => displayMode.matches || navigator.standalone === true || installationObserved;

    $("open-settings").addEventListener("click", () => {
      updateInstallHelp();
      $("settings-dialog").showModal();
    });
    $("close-settings").addEventListener("click", () => $("settings-dialog").close());

    function updateInstallHelp() {
      const installed = isInstalled();
      $("install-help").hidden = installed;
      $("installed-info").hidden = !installed;
      $("install-native").hidden = installed || !installPrompt;
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      $("install-ios").hidden = !ios;
      $("install-other").hidden = ios;
    }
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault(); installPrompt = event; updateInstallHelp();
    });
    window.addEventListener("appinstalled", () => {
      installPrompt = null;
      installationObserved = true;
      $("install-help").hidden = true;
      $("installed-info").hidden = false;
    });
    displayMode.addEventListener?.("change", updateInstallHelp);
    $("install-native").addEventListener("click", async () => {
      if (!installPrompt) return;
      const prompt = installPrompt;
      installPrompt = null;
      try { await prompt.prompt(); await prompt.userChoice; }
      catch { /* L'aide manuelle reste disponible si le navigateur refuse l'invite. */ }
      updateInstallHelp();
    });
    updateInstallHelp();

    const wakeMessages = {
      unsupported: "Le maintien de l’écran allumé n’est pas pris en charge par ce navigateur. Vous pouvez ajuster le verrouillage automatique du téléphone.",
      off: "Désactivé. L’écran suit les réglages habituels de votre téléphone.",
      requesting: "Activation du maintien de l’écran…",
      on: "Écran maintenu allumé pendant que Mon Tricot est visible.",
      background: "Maintien suspendu en arrière-plan ; reprise au retour si le téléphone l’autorise.",
      unavailable: "Le téléphone n’autorise pas le maintien pour le moment (par exemple en économie d’énergie). Nouvelle tentative au retour dans l’application."
    };
    const wake = createWakeLockController({ navigator, document, onStatus: (value) => status("wake-status", wakeMessages[value]) });
    let keepAwake = false;
    try { keepAwake = JSON.parse(localStorage.getItem("mon-tricot.preferences.v1"))?.keepAwake === true; } catch { /* Désactivé par défaut. */ }
    $("keep-awake").checked = wake.supported && keepAwake;
    $("keep-awake").disabled = !wake.supported;
    void wake.setEnabled($("keep-awake").checked);
    $("keep-awake").addEventListener("change", () => {
      const checked = $("keep-awake").checked;
      try { localStorage.setItem("mon-tricot.preferences.v1", JSON.stringify({ keepAwake: checked })); } catch { /* Aucun effet sur les ouvrages. */ }
      void wake.setEnabled(checked);
    });
    document.addEventListener("visibilitychange", () => {
      void wake.visibilityChanged();
      if (document.visibilityState === "visible" && navigator.onLine) void registration?.update().catch(() => {});
    });
    window.addEventListener("pagehide", () => wake.pageHidden());
    window.addEventListener("pageshow", () => { void wake.pageShown(); });

    $("export-backup").addEventListener("click", () => {
      try {
        const content = model.exportBackup(getState());
        const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `mon-tricot-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        status("backup-status", "Fichier JSON préparé. Conservez-le dans vos fichiers pour pouvoir restaurer vos ouvrages.");
      } catch (error) { status("backup-status", `Export impossible : ${error.message}`); }
    });
    const cancelImport = () => {
      pendingImport = null;
      $("import-review").hidden = true;
      $("import-file").value = "";
    };
    $("import-file").addEventListener("change", async (event) => {
      cancelImportReview();
      const file = event.target.files[0];
      if (!file) return;
      try {
        if (file.size > model.BACKUP_MAX_BYTES) throw new Error("Ce fichier dépasse la limite de 10 Mo.");
        const text = await file.text();
        // Un changement de fichier ou d'onglet pendant la lecture rend ce résultat caduc.
        if (event.target.files[0] !== file) return;
        pendingImport = model.parseBackup(text);
        $("import-review").hidden = false;
        status("import-summary", `Sauvegarde valide : ${pendingImport.projects.length} ouvrage(s). Confirmez pour remplacer tous les ouvrages actuels et leur historique par cette sauvegarde. Cette opération est définitive ; exportez vos ouvrages actuels si vous souhaitez les conserver.`);
        status("backup-status", "Aucune donnée n’a encore été remplacée.");
      } catch (error) {
        if (event.target.files[0] !== file) return;
        cancelImport(); status("backup-status", `Import refusé : ${error.message} Vos ouvrages sont conservés.`);
      }
    });
    function cancelImportReview() { pendingImport = null; $("import-review").hidden = true; }
    $("cancel-import").addEventListener("click", () => { cancelImport(); status("backup-status", "Import annulé. Vos ouvrages sont conservés."); });
    $("confirm-import").addEventListener("click", () => {
      if (!pendingImport) return;
      try {
        // setItem est atomique : l'état en mémoire n'est remplacé qu'après son succès.
        const validated = model.restoreBackup(localStorage, pendingImport);
        replaceState(validated);
        cancelImport(); status("backup-status", "Import terminé. Tous les ouvrages et leur historique ont été restaurés.");
      } catch (error) { status("backup-status", `Import impossible : ${error.message} Vos ouvrages sont conservés.`); }
    });
    document.addEventListener("mon-tricot-data-changed", () => {
      if (pendingImport) status("backup-status", "Les données ont changé dans un autre onglet. Sélectionnez de nouveau votre sauvegarde avant de confirmer.");
      cancelImport();
    });
    $("settings-dialog").addEventListener("close", cancelImport);

    function showUpdate() {
      $("apply-update").hidden = !registration?.waiting && !reloadAvailable;
      if (registration?.waiting) status("update-status", "Une nouvelle version est prête. Vos ouvrages seront conservés.");
      else if (reloadAvailable) status("update-status", "Une nouvelle version a été activée dans une autre fenêtre. Rechargez pour en profiter ; vos ouvrages seront conservés.");
      else status("update-status", registration?.installing ? "Préparation de l’application…" : "Votre version est à jour.");
    }
    async function registerWorker() {
      if (!("serviceWorker" in navigator) || !window.isSecureContext) {
        status("offline-status", "Le mode hors connexion nécessite HTTPS ou une adresse localhost, avec un navigateur compatible.");
        $("check-update").disabled = true;
        return;
      }
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        reloadAvailable = Boolean(previousController);
        previousController = navigator.serviceWorker.controller;
        showUpdate();
        status("offline-status", "Disponible hors connexion. Vous pouvez fermer puis rouvrir Mon Tricot.");
        if (reloadRequested) {
          reloadRequested = false;
          // Une autre fenêtre peut avoir modifié les données pendant l'activation.
          if (flush()) window.location.reload();
          else status("update-status", "Version activée. Exportez vos ouvrages avant de recharger : l’enregistrement local est indisponible.");
        }
      });
      try {
        registration = await navigator.serviceWorker.register("./service-worker.js", { scope: "./", updateViaCache: "none" });
        showUpdate();
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed") showUpdate();
            if (worker.state === "redundant") status("update-status", "Téléchargement incomplet. La version précédente reste disponible ; réessayez en ligne.");
          });
        });
        await navigator.serviceWorker.ready;
        showUpdate();
        status("offline-status", "Disponible hors connexion. Vous pouvez fermer puis rouvrir Mon Tricot.");
      } catch {
        status("offline-status", navigator.serviceWorker.controller ? "La version déjà enregistrée reste disponible hors connexion." : "Préparation hors connexion impossible. Réessayez en ligne avant de fermer l’application.");
      }
    }
    $("check-update").addEventListener("click", async () => {
      if (!registration) { void registerWorker(); return; }
      $("check-update").disabled = true;
      status("update-status", "Recherche d’une mise à jour…");
      try {
        await registration.update();
        status("update-status", registration.installing ? "Téléchargement de la nouvelle version…" : (registration.waiting ? "Une nouvelle version est prête. Vos ouvrages seront conservés." : "Votre version est à jour."));
        showUpdate();
      } catch { status("update-status", "Vérification impossible hors connexion. Votre version actuelle est conservée."); }
      finally { $("check-update").disabled = false; }
    });
    $("apply-update").addEventListener("click", () => {
      if (!registration?.waiting && !reloadAvailable) { showUpdate(); return; }
      if (!flush()) { status("update-status", "Exportez vos ouvrages avant la mise à jour : l’enregistrement local est indisponible."); return; }
      if (!registration?.waiting) { window.location.reload(); return; }
      reloadRequested = true;
      status("update-status", "Activation de la nouvelle version…");
      registration.waiting.postMessage({ type: "ACTIVATE_UPDATE" });
    });
    void registerWorker();
  }
  return { createWakeLockController, init };
})();
if (typeof module !== "undefined" && module.exports) module.exports = MonTricotPWA;
