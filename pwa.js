"use strict";

const MonTricotPWA = (() => {
  // Contrôleur isolé pour tester les changements de visibilité et les requêtes concurrentes.
  function createWakeLockController({ navigator: nav, document: doc, onStatus, schedule = setTimeout, unschedule = clearTimeout }) {
    const supported = typeof nav.wakeLock?.request === "function";
    let enabled = false;
    let sentinel = null;
    let pending = false;
    let generation = 0;
    let suspended = false;
    const eligible = () => enabled && supported && !suspended && doc.visibilityState === "visible";
    function report(status) { onStatus(status); }
    let retry = null, attempts = 0;
    function cancelRetry() {
      if (retry !== null) unschedule(retry);
      retry = null;
    }
    function lost() {
      report(eligible() ? "unavailable" : (enabled ? "background" : "off"));
      // Une libération système peut survenir sans changement de visibilité.
      const delays = [1000, 5000, 20000];
      if (!eligible() || retry !== null || attempts >= delays.length) return;
      retry = schedule(() => {
        retry = null;
        if (eligible()) void sync();
      }, delays[attempts++]);
      retry?.unref?.();
    }
    function release() {
      cancelRetry();
      attempts = 0;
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
      if (sentinel?.released) sentinel = null;
      if (sentinel) { report("on"); return; }
      if (pending) return;
      cancelRetry();
      pending = true;
      const token = generation;
      report("requesting");
      try {
        const acquired = await nav.wakeLock.request("screen");
        if (token !== generation || !eligible()) {
          await acquired.release();
        } else {
          sentinel = acquired;
          const acquiredAt = Date.now();
          acquired.addEventListener("release", () => {
            if (sentinel === acquired) {
              sentinel = null;
              if (Date.now() - acquiredAt > 30000) attempts = 0;
              lost();
            }
          });
          if (acquired.released) { sentinel = null; lost(); }
          else report("on");
        }
      } catch {
        if (token === generation) lost();
      } finally {
        pending = false;
        // Repartir après une ancienne requête, mais jamais boucler sur un refus système.
        if (token !== generation && eligible()) void sync();
      }
    }
    return {
      supported,
      setEnabled(value) { enabled = supported && Boolean(value); if (!enabled) release(); return sync(); },
      activity() {
        if (eligible() && !pending && (!sentinel || sentinel.released)) return sync();
      },
      visibilityChanged() { return sync(); },
      pageHidden() { suspended = true; release(); report(enabled ? "background" : (supported ? "off" : "unsupported")); },
      pageShown() { suspended = false; return sync(); }
    };
  }

  function init({ flush }) {
    const $ = (id) => document.getElementById(id);
    const status = (id, message) => { $(id).textContent = message; };
    let installPrompt = null;
    let registration = null;
    let reloadRequested = false;
    let reloadAvailable = false;
    let dismissed = null;
    const observed = new WeakSet();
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
      if (document.visibilityState === "visible") checkInBackground();
    });
    window.addEventListener("focus", () => void wake.activity());
    document.addEventListener("pointerdown", () => void wake.activity(), {passive:true});
    window.addEventListener("pagehide", () => wake.pageHidden());
    window.addEventListener("pageshow", () => { void wake.pageShown(); });

    function checkInBackground() {
      if (navigator.onLine && registration && !registration.installing && !registration.waiting) {
        void registration.update().catch(() => {});
      }
    }
    window.addEventListener("online", checkInBackground);

    function availableVersion() {
      return (registration?.active && registration.waiting) ||
        (reloadAvailable && navigator.serviceWorker.controller);
    }
    function showUpdate() {
      const version = availableVersion();
      $("update-banner").hidden = !version || version === dismissed;
      $("apply-update").hidden = !version;
      if (registration?.waiting) status("update-status", "Une nouvelle version est prête. Vos ouvrages seront conservés.");
      else if (reloadAvailable) status("update-status", "Une nouvelle version a été activée dans une autre fenêtre. Rechargez pour en profiter ; vos ouvrages seront conservés.");
      else status("update-status", registration?.installing ? "Préparation de l’application…" : "Votre version est à jour.");
    }
    function observeDownload() {
      const worker = registration.installing;
      if (!worker || observed.has(worker)) return;
      observed.add(worker);
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed") showUpdate();
        if (worker.state === "redundant") {
          showUpdate();
          status("update-status", "Téléchargement incomplet. Réessayez en ligne.");
        }
      });
    }
    function updateMessage(message) {
      status("banner-status", message);
      status("update-status", message);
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
          else updateMessage("Enregistrement impossible. Gardez cette fenêtre ouverte pour préserver vos modifications.");
        }
      });
      try {
        registration = await navigator.serviceWorker.register("./service-worker.js", { scope: "./", updateViaCache: "none" });
        showUpdate();
        registration.addEventListener("updatefound", observeDownload);
        observeDownload();
        checkInBackground();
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
    function applyUpdate() {
      if (reloadRequested) return;
      if (!availableVersion()) { showUpdate(); return; }
      if (!flush()) {
        updateMessage("Mise à jour suspendue. Impossible d’enregistrer vos ouvrages. Gardez cette fenêtre ouverte.");
        return;
      }
      if (!registration?.waiting) { window.location.reload(); return; }
      reloadRequested = true;
      updateMessage("Mise à jour en cours…");
      registration.waiting.postMessage({ type: "ACTIVATE_UPDATE" });
    }
    $("apply-update").addEventListener("click", applyUpdate);
    $("banner-apply").addEventListener("click", applyUpdate);
    $("banner-later").addEventListener("click", () => {
      dismissed = availableVersion();
      $("update-banner").hidden = true;
    });
    void registerWorker();
  }
  return { createWakeLockController, init };
})();
if (typeof module !== "undefined" && module.exports) module.exports = MonTricotPWA;
