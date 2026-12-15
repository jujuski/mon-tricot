# Mon Tricot

Application de suivi des ouvrages de tricot en HTML, CSS et JavaScript natif.
Gratuite, sans serveur distant et sans suivi. PDF.js est inclus localement.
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
La séance réunit les compteurs, le patron et les commandes sur un seul écran.
Le menu ••• donne accès au patron, au choix du document, aux pelotes et aux réglages.
Le bouton + à côté du total ajoute un sous-compteur. Le bouton « +1 rang » en bas
sert à compter. Toucher le nom d’un sous-compteur ouvre ses réglages.
Glisser sa ligne vers la droite révèle « Modifier », vers la gauche « Supprimer ».
La suppression nécessite une confirmation et efface l’historique d’annulation
de cet ouvrage. Le total de rangs et les autres sous-compteurs sont conservés.
Le nouveau graphisme conserve le vert sauge, le beige et le blanc ; les commandes
respectent les safe areas et les zones tactiles du téléphone.

## Compteurs et annulation

Chaque ouvrage commence à zéro, sans sous-compteur imposé. Ajouter autant de
sous-compteurs que nécessaire ; chacun commence à zéro même en cours d’ouvrage.
Noms suggérés : Augmentations, Diminutions, Motif, Torsades, Boutonnières et Autre.
La fréquence vaut 8 par défaut et accepte un entier strictement positif.
L’objectif facultatif porte sur le nombre total de séries terminées.

Le bouton « +1 rang », fixé en bas de l’écran, avance le total principal
et les sous-compteurs actifs. Ceux en pause ou terminés ne progressent pas.
Un délai minimum d’une seconde empêche les doubles appuis, y compris au clavier.
La validation des confettis attend également une seconde pour ne pas prendre un
double appui pour une confirmation de geste.
Une répétition terminée remet ses rangs en cours à zéro et affiche un rappel discret.
Les confettis sont réservés à l’objectif complet du sous-compteur : par exemple,
5 augmentations tous les 8 rangs donnent des confettis au rang 40 seulement.
Sans objectif de répétitions, aucun confetti n’est déclenché.
Les actions concernées sont affichées ; toucher l’écran confirme explicitement
que le geste a été effectué. Rien n’est confirmé automatiquement. Un objectif atteint
arrête uniquement le sous-compteur concerné. Pause et reprise disposent de boutons
larges et contrastés, hauts d’au moins 44 pixels.

Chaque sous-compteur a sa jauge horizontale : elle se remplit selon sa fréquence,
puis repart à zéro à la fin de la série. Le total général reste un simple nombre.
Les réglages permettent de modifier le nom, la fréquence et l’objectif, ainsi que
les rangs en cours, les séries terminées et l’état. Le total principal reste
indépendant. Changer la fréquence conserve les séries et les rangs saisis ; des
rangs incompatibles doivent être corrigés explicitement. Un objectif inférieur aux
séries déjà terminées est refusé. Pour reprendre après un objectif atteint, relever
ou retirer cet objectif et choisir l’état Actif.

L’annulation restaure exactement l’état précédant chaque ajout de rang, y compris
les pauses et objectifs. Les 100 derniers ajouts sont conservés par ouvrage et
restent annulables après rechargement, sans limite de temps. Mettre en pause,
reprendre, renommer ou enregistrer sans changement conserve cet historique.
Annuler rétablit les pauses telles qu’elles étaient juste avant le rang annulé.
Ajouter, réinitialiser ou supprimer un sous-compteur, corriger les valeurs,
changer la fréquence, l’objectif ou l’état terminé efface l’historique.
Les prochains ajouts seront de nouveau annulables.
Les notes, documents, repères, pelotes et le chronomètre sont indépendants de cet
historique. Confirmer une série conserve la possibilité d’annuler le rang.
Une confirmation est liée au rang : annuler puis retricoter la frontière permet
une nouvelle confirmation. Les confirmations sont conservées sur les 100 derniers ajouts.

## Patron par ouvrage

Le patron apparaît sous le compteur général et tous les sous-compteurs, dans
« Tricoter ». Le total reste en haut et les commandes en bas. Le sélecteur du menu ••• passe d’un document aux explications.
« Préparer le patron » permet d’enregistrer un titre, un lien HTTP/HTTPS, des notes
et des fichiers. Les champs du formulaire ont un bouton d’enregistrement ; les
repères de lecture sont, eux, sauvegardés automatiquement.

Trois types de repères restent indépendants des rangs :

- Une note « Où j’en suis » pour noter la partie de l’ouvrage ou une étape.
- Dans les explications, un repère avance ou recule d’une ligne non vide à la fois.
  Chaque ligne est affichée comme une étape, sans interpréter le patron.
- Sur un document, « Surligner » affiche une bande jaune translucide.
  Le curseur choisit une ligne dans la zone visible du PDF ou de l’image.
  Le repère reste fixé à cette ligne pendant le défilement et le zoom. Quand
  elle sort du cadre, « Mon repère » permet de revenir à la ligne enregistrée.
  La réouverture du document revient automatiquement au repère. Désactiver
  « Surligner » efface ce repère et rétablit la reprise au dernier défilement.

Les jauges compactes au-dessus du patron restent accessibles pendant la lecture.
Faire défiler verticalement la liste pour voir les suivantes. Toucher une ligne pour
ouvrir ses réglages. Sous le patron, les boutons − et + changent le zoom de 100 à 400 % par pas de
25 points. Sur écran tactile, écarter ou rapprocher deux doigts sur une image
ou un PDF ajuste uniquement le zoom du document. Toucher le pourcentage pour revenir à la largeur du cadre.

Ajouter un PDF ou une image PNG/JPG/WebP : 15 Mo par fichier, 10 documents par
ouvrage. Le format est contrôlé à partir de sa signature. Les fichiers restent en
IndexedDB, sans serveur ; leurs métadonnées et repères sont en localStorage.
Leur conservation est indépendante du cache de l’application.

Les PDF et images conservent leur position et leur zoom par fichier. Les pages
du PDF défilent à la suite et seules celles proches de la zone visible sont rendues.
Le premier affichage reprend l’ancien numéro de page si disponible.

Le dossier `vendor/pdfjs` contient PDF.js 5.6.205 (Mozilla, licence Apache 2.0),
sa version de compatibilité, son worker, les polices standard et les décodeurs
avec leurs licences. Le service worker met ces fichiers en cache hors ligne.
Aucun envoi du patron à Mozilla. Les PDF protégés par mot de passe et certains
jeux de caractères nécessitant des tables CMap externes peuvent poser problème.
La rubrique « Problème d’affichage du document ? » propose une ouverture de secours.

Le patron n’est pas analysé automatiquement. Les étapes et repères ne changent pas
avec « +1 rang » ou l’annulation ; l’utilisateur indique lui-même où il en est.
Retirer le document courant réajuste le repère vers un autre document ou les notes,
sans supprimer les autres repères. Réduire les notes borne le repère à une ligne valide.

Chaque document peut toujours être téléchargé ou retiré après confirmation dans la
préparation. En cas de stockage de fichiers indisponible, compteurs et notes restent
utilisables. Conserver les originaux : effacer les données du site peut supprimer
ouvrages et documents. Le lien web du patron nécessite Internet.

## Temps, pelotes et suppression

Le chrono figure à côté du nom de l’ouvrage pendant la séance et la préparation. Il démarre automatiquement à l’ouverture de l’ouvrage,
s’arrête au retour à l’accueil et reprend lors d’une nouvelle ouverture.
L’arrière-plan et la fermeture suspendent le chrono ; revenir dans l’ouvrage visible
le reprend, sauf pause manuelle. Toucher le chrono pour le suspendre ou le reprendre. Préparer le patron ne l’arrête pas.

La durée cumulée est sauvegardée au départ, à l’arrêt et toutes les 10 secondes.
Les valeurs sauvegardées sont figées pour ne pas compter les heures d’absence après
un arrêt brutal ; un tel arrêt peut perdre au maximum le temps depuis le dernier
point de sauvegarde (10 secondes normalement). Le temps repose sur l’horloge de
l’appareil ; une correction de cette horloge peut l’affecter.

Les pelotes se saisissent à la création ou via « Pelotes utilisées », jusqu’à deux décimales.
Dans « Modifier l’ouvrage », supprimer l’ouvrage demande confirmation et retire ses données
et documents, en conservant les autres ouvrages. Une écriture locale refusée empêche
la suppression des données. Remettre les rangs à zéro conserve le temps, les pelotes
et le patron ; le temps a sa propre remise à zéro après confirmation.

## Sauvegarde et migration

Les ouvrages, compteurs, notes et métadonnées sont sauvegardés dans localStorage,
à la même clé `mon-tricot.v2`, avec le schéma version 5. Les anciens formats v1/v2/v3/v4
migrent sans perte d’avancement. Les nouveaux repères et confirmations sont initialisés sans effacer le patron ;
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

L’application vérifie les mises à jour au lancement, au retour au premier plan
et au rétablissement de la connexion. Le téléchargement se fait en arrière-plan.
Une fois le téléchargement terminé, un bandeau sur l’accueil propose « Mettre à jour »
ou « Plus tard ». Le report masque le bandeau pour cette session. Les paramètres
restent accessibles pour lancer la mise à jour. Aucun rechargement forcé pendant
le tricot. Le navigateur peut activer une version en attente après fermeture de
toutes les fenêtres de l’application.

Un téléchargement incomplet
conserve l’ancienne version. Le nettoyage ne concerne que les anciens caches de ce
scope : ni localStorage ni IndexedDB ne sont effacés par les mises à jour.

L’option « Garder l’écran allumé pendant le tricot » utilise Screen Wake Lock,
désactivé par défaut. Après une interruption par le système, trois nouvelles
tentatives sont espacées de 1, 5 puis 20 secondes si l’application est visible.
Un geste ou un retour au premier plan permet également de redemander le maintien.
Le système peut refuser la demande. Vérifier le statut dans les paramètres.

## Fichiers à publier manuellement

À la racine du dépôt : `index.html`, `style.css`, `app.js`, `pwa.js`, `documents.js`, `reader.js`,
`manifest.webmanifest`, `service-worker.js` et les dossiers `icons` et `vendor` complets.
Les fichiers de tests, la documentation et les scripts sont réservés au développement.

## Icônes et vérifications

Dessin original dans `icons/icon.svg`. PNG 192/512, maskable 512, Apple Touch Icon
180, favicon PNG 32 et ICO inclus, sans ressource distante. Régénération macOS :

```sh
swift -module-cache-path /tmp/mon-tricot-swift-cache scripts/generate-icons.swift
```

La suite comprend 98 tests, dont 8 pour le lecteur et son cache et 15 pour la séance visuelle, les repères, les
confirmations et la protection des appuis, ainsi que 75 autres scénarios.
Les tests de transfert JSON retiré ont été remplacés par des contrôles de
persistance locale et d’absence des commandes de transfert.
Les détails et essais restant à faire sur téléphone figurent dans `TESTS-PWA.md`.
