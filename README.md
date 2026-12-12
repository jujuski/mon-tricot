# Mon Tricot

Application de suivi des ouvrages de tricot en HTML, CSS et JavaScript natif.
Gratuite, sans dépendance externe à l’exécution, sans serveur distant et sans suivi.
La publication sur GitHub Pages reste manuelle.

## Essayer localement

Depuis le dossier du projet :

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Ouvrir http://127.0.0.1:8000/ dans le navigateur. Garder la même adresse et le même
navigateur pour retrouver les ouvrages. Un service worker conserve les ressources :
après modification du code, incrémenter sa version puis utiliser « Rechercher une
mise à jour » et « Mettre à jour et recharger » dans les paramètres.
Ne pas effacer les données du site pour actualiser l’application.

## Accueil et navigation

L’application s’ouvre sur les cartes des ouvrages. Elles affichent le nom, les
rangs, les pelotes, le temps et la présence d’un patron. Toucher une carte ouvre
l’ouvrage. « Mes ouvrages » revient à l’accueil. « Nouveau » crée un ouvrage.
Les deux onglets de l’ouvrage séparent « Compteurs » et « Patron ».
Le nouveau graphisme conserve le vert sauge, le beige et le blanc ; les commandes
respectent les safe areas et les zones tactiles du téléphone.

## Compteurs et annulation

Chaque ouvrage commence à zéro, sans sous-compteur imposé. Ajouter autant de
sous-compteurs que nécessaire ; chacun commence à zéro même en cours d’ouvrage.
Noms suggérés : Augmentations, Diminutions, Motif, Torsades, Boutonnières et Autre.
La fréquence vaut 8 par défaut et accepte un entier strictement positif.
L’objectif facultatif porte sur le nombre total de séries terminées.

Le bouton « +1 rang », fixé en bas de l’onglet Compteurs, avance le total principal
et les sous-compteurs actifs. Ceux en pause ou terminés ne progressent pas.
Une fin de série ramène ses rangs en cours à zéro et rappelle l’action à effectuer
selon le patron. Ce rappel ne confirme jamais un geste physique. Un objectif atteint
arrête uniquement le sous-compteur concerné. Pause et reprise disposent de boutons
larges et contrastés, hauts d’au moins 52 pixels.

Les réglages permettent de modifier le nom, la fréquence et l’objectif, ainsi que
les rangs en cours, les séries terminées et l’état. Le total principal reste
indépendant. Changer la fréquence conserve les séries et les rangs saisis ; des
rangs incompatibles doivent être corrigés explicitement. Un objectif inférieur aux
séries déjà terminées est refusé. Pour reprendre après un objectif atteint, relever
ou retirer cet objectif et choisir l’état Actif.

L’annulation restaure exactement l’état précédant chaque ajout de rang, y compris
les pauses et objectifs. Les 100 derniers ajouts sont conservés par ouvrage et
restent annulables après rechargement. Ajouter, régler, corriger, réinitialiser,
supprimer ou mettre en pause un sous-compteur efface cet historique pour prévenir
une restauration incohérente. Les prochains ajouts seront de nouveau annulables.
Les notes, documents, pelotes et le chronomètre sont indépendants de cet historique.

## Patron par ouvrage

L’onglet Patron permet d’enregistrer un titre, un lien HTTP/HTTPS et des notes ou
explications. Appuyer sur « Enregistrer le patron » pour conserver les champs.
Une confirmation protège les changements non enregistrés lorsqu’on quitte l’onglet.
Le lien nécessite Internet ; les notes et fichiers enregistrés sont locaux.

Ajouter un PDF ou une image PNG/JPG/WebP depuis ses fichiers : 15 Mo par fichier,
10 documents par ouvrage. Le format est contrôlé à partir de sa signature, et
les métadonnées sont validées avant enregistrement. Les fichiers sont stockés en
IndexedDB, sans envoi à un serveur. Ils sont indépendants du cache de l’application.
Les images se consultent dans l’application ; les PDF s’ouvrent dans le lecteur du
navigateur. Chaque document peut être téléchargé ou retiré après confirmation.
En cas de stockage de fichiers indisponible, les compteurs et notes restent utilisables.

Les documents ne sont pas analysés automatiquement : le patron reste un support
consultable, sans déduction de l’avancement de l’objet ni interprétation du PDF.
Le stockage dépend de l’espace disponible et du navigateur. Conserver les fichiers
originaux : effacer les données du site peut supprimer ouvrages et documents.

## Temps, pelotes et suppression

Le chrono est une petite information sous le nom de l’ouvrage, visible dans les
onglets Compteurs et Patron. Il démarre automatiquement à l’ouverture de l’ouvrage,
s’arrête au retour à l’accueil et reprend lors d’une nouvelle ouverture.
L’arrière-plan et la fermeture suspendent le chrono ; revenir dans l’ouvrage visible
le reprend, sauf pause manuelle. Le petit bouton adjacent permet de mettre en pause
et reprendre sans quitter l’ouvrage. Changer d’onglet Compteurs/Patron ne l’arrête pas.

La durée cumulée est sauvegardée au départ, à l’arrêt et toutes les 10 secondes.
Les valeurs sauvegardées sont figées pour ne pas compter les heures d’absence après
un arrêt brutal ; un tel arrêt peut perdre au maximum le temps depuis le dernier
point de sauvegarde (10 secondes normalement). Le temps repose sur l’horloge de
l’appareil ; une correction de cette horloge peut l’affecter.

Les pelotes se saisissent à la création ou via « Modifier », jusqu’à deux décimales.
Dans « Modifier », supprimer l’ouvrage demande confirmation et retire ses données
et documents, en conservant les autres ouvrages. Une écriture locale refusée empêche
la suppression des données. Remettre les rangs à zéro conserve le temps, les pelotes
et le patron ; le temps a sa propre remise à zéro après confirmation.

## Sauvegarde et migration

Les ouvrages, compteurs, notes et métadonnées sont sauvegardés dans localStorage,
à la même clé `mon-tricot.v2`, avec le schéma version 4. Les anciens formats v1/v2/v3
migrent sans perte d’avancement. Les champs du patron sont initialisés à vide ;
les anciens temps, pelotes et historiques sont conservés. Une ancienne fenêtre
qui ne connaît pas ce schéma le refuse au lieu de supprimer les nouveaux champs.
Fermer les anciennes fenêtres après mise à jour.

L’importation et l’exportation JSON des ouvrages ont été retirées. La sauvegarde
automatique sur l’appareil reste active. Les documents du patron peuvent toujours
être téléchargés individuellement. Les ouvrages restent propres au navigateur,
à l’origine et à l’installation utilisés, sans synchronisation.

## Installation et mises à jour

L’aide est accessible depuis les paramètres. Sur iPhone : Safari → Partager →
Sur l’écran d’accueil → Ajouter. Sur Android, utiliser le bouton d’installation
natif lorsqu’il est proposé, sinon le menu du navigateur. L’aide n’est pas ouverte
systématiquement, et indique lorsque l’application est déjà installée.
Attendre « Disponible hors connexion » avant de fermer la première visite.

Le service worker conserve toutes les ressources de l’application. Les chemins
relatifs conviennent à GitHub Pages dans un sous-répertoire. L’hébergement requiert
HTTPS, sauf sur localhost pour le développement.

Pour préparer une nouvelle version :

1. Modifier les ressources et incrémenter `VERSION` dans `service-worker.js`.
2. Ajouter à `APP_SHELL` toute nouvelle ressource indispensable hors connexion.
3. Exécuter `node --test tests/*.test.js` et vérifier la version localement.
4. Après publication manuelle, rechercher puis activer la mise à jour dans les paramètres.

La nouvelle version attend l’accord de l’utilisateur. Un téléchargement incomplet
conserve l’ancienne version. Le nettoyage ne concerne que les anciens caches de ce
scope : ni localStorage ni IndexedDB ne sont effacés par les mises à jour.

L’option « Garder l’écran allumé pendant le tricot » utilise Screen Wake Lock,
désactivé par défaut, avec reprise à la visibilité et dégradation silencieuse si
indisponible. Elle ne remplace pas un essai sur iPhone physique.

## Fichiers à publier manuellement

À la racine du dépôt : `index.html`, `style.css`, `app.js`, `pwa.js`, `documents.js`,
`manifest.webmanifest`, `service-worker.js` et le dossier `icons` complet.
Les fichiers de tests, la documentation et les scripts sont réservés au développement.

## Icônes et vérifications

Dessin original dans `icons/icon.svg`. PNG 192/512, maskable 512, Apple Touch Icon
180, favicon PNG 32 et ICO inclus, sans ressource distante. Régénération macOS :

```sh
swift -module-cache-path /tmp/mon-tricot-swift-cache scripts/generate-icons.swift
```

La suite comprend 71 tests, dont 7 pour le chrono automatique et 11 pour les patrons et documents.
Les tests de transfert JSON retiré ont été remplacés par des contrôles de
persistance locale et d’absence des commandes de transfert.
Les détails et essais restant à faire sur téléphone figurent dans `TESTS-PWA.md`.
