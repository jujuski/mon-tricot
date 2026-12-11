# Mon Tricot

Application de suivi des ouvrages de tricot, en HTML, CSS et JavaScript natif.
Aucune dépendance externe, aucun serveur distant, aucune installation nécessaire
pour utiliser l’application.

## Essayer localement

Depuis ce dossier :

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Ouvrir http://127.0.0.1:8000/ et recharger après une modification des fichiers.
Conserver la même adresse et le même navigateur pour retrouver les données.

## Utilisation

Créer un ouvrage, puis ajouter les sous-compteurs nécessaires. Chaque nouvel
ouvrage commence à zéro, sans sous-compteur imposé. Les suggestions de noms
sont Augmentations, Diminutions, Motif, Torsades, Boutonnières et Autre ; le nom
reste libre. La fréquence vaut 8 par défaut et accepte un entier positif saisi
directement. L’objectif facultatif porte sur le nombre total de séries terminées.

Le bouton « +1 rang », fixé en bas de l’écran, avance le total principal et les
sous-compteurs actifs. Les sous-compteurs en pause ou terminés ne progressent pas.
Une fin de série ramène ses rangs en cours à zéro et affiche un rappel de l’action
à effectuer selon le patron. Ce rappel ne confirme jamais un geste physique.
Un objectif atteint arrête uniquement le sous-compteur concerné.

Les réglages permettent de modifier le nom, la fréquence et l’objectif.
La rubrique « Corriger les compteurs et l’état » permet de saisir les rangs en
cours, les séries déjà terminées et l’état. Le total principal reste indépendant.
Une modification de fréquence conserve les séries et les rangs saisis ; des
rangs incompatibles doivent être corrigés explicitement avant l’enregistrement.
Un objectif inférieur aux séries déjà terminées est refusé. Pour reprendre après
un objectif atteint, relever ou retirer cet objectif et choisir l’état Actif.

Réinitialiser un sous-compteur remet ses compteurs à zéro et le réactive, en
conservant ses réglages et le total principal. Sa suppression et sa réinitialisation
demandent confirmation. La réinitialisation de l’ouvrage est accessible par
« Modifier » ; elle conserve les réglages et réactive tous ses sous-compteurs.

## Annulation

Chaque ajout de rang conserve l’état complet avant et après l’action, y compris
les pauses, les objectifs et les alertes. L’annulation fonctionne après rechargement.
Les 100 derniers ajouts sont conservés par ouvrage pour limiter le stockage.

Tout ajout, modification, changement de pause, correction, suppression ou
réinitialisation d’un sous-compteur efface l’historique de cet ouvrage.
Les prochains ajouts de rang sont de nouveau annulables. Renommer un ouvrage ou
passer à un autre ouvrage conserve l’historique. Une incohérence détectée interdit
la restauration, sans modifier les compteurs.

## Sauvegarde et migration

La version actuelle écrit dans la clé localStorage `mon-tricot.v2`, avec un schéma
versionné et validation des valeurs et de l’historique à la lecture.

En l’absence de données v2, la clé `mon-tricot.v1` est convertie automatiquement :
chaque ouvrage conserve son identifiant, son nom, son total et sa sélection.
L’ancienne fréquence devient un sous-compteur « Répétitions » avec les rangs en
cours et les séries terminées correspondants. Aucun ancien historique d’annulation
n’est inventé. La clé v1 reste intacte ; les chargements suivants utilisent v2.

Une sauvegarde illisible est préservée et bloque son remplacement. Si le stockage
est indisponible ou plein, un avertissement signale que les modifications sont
seulement en mémoire. Les données restent propres au navigateur et à l’adresse
utilisés ; effacer les données du site peut les supprimer. Il n’y a pas de
synchronisation entre appareils.

## Vérifications

Les tests utilisent uniquement le module natif `node:test` (Node.js 18 ou ultérieur) :

```sh
node --test tests/*.test.js
```

Les 21 tests couvrent les fréquences 8, 6 et 20 simultanées, les frontières
7/8/9 et 15/16/17, les créations en cours d’ouvrage, les modifications de fréquence,
la pause/reprise, les objectifs, l’annulation exacte, les corrections manuelles,
la suppression/réinitialisation indépendante, les valeurs invalides, les limites
numériques, la migration v1 et le rechargement avec historique.

L’interface a aussi été vérifiée dans le navigateur à 320 et 390 pixels de large,
avec des ajouts réels, la migration des données existantes, le rechargement,
les formulaires et les confirmations. Les appareils iPhone/Android physiques
restent à vérifier.

## PWA et installation

Le manifeste, les métadonnées iOS/Android et les icônes sont configurés.
L’application utilise le nom « Mon Tricot », la langue française, le mode
standalone et une préférence pour l’orientation portrait (selon le navigateur).
Tous les chemins sont relatifs, y compris le scope du service worker, pour un
futur hébergement sous une adresse comme `https://exemple.github.io/mon-tricot/`.
Aucun déploiement n’a été réalisé.

Après la première visite en ligne, ouvrir les paramètres avec le bouton ⚙ et
attendre « Disponible hors connexion » avant de fermer l’application. Le service
worker met en cache le HTML, le CSS, les deux scripts, le manifeste et les icônes.
Les ouvrages restent en localStorage ; ils sont indépendants du cache de fichiers.
Le chargement, l’ajout de rangs, l’annulation et les réglages fonctionnent sans
serveur après cette préparation, y compris après fermeture et réouverture.

L’aide à l’installation se trouve dans les paramètres et ne s’ouvre pas toute
seule. Elle est masquée en mode installé. Sur iPhone : ouvrir l’adresse dans
Safari, ouvrir le menu de partage, choisir « Sur l’écran d’accueil », garder
« Ouvrir comme app web » activé si cette option est proposée, puis « Ajouter ».
Sur Android, utiliser le bouton natif lorsqu’il est disponible, ou l’option
« Installer l’application » / « Ajouter à l’écran d’accueil » du navigateur.

L’installation et les service workers exigent HTTPS, sauf sur localhost.
L’adresse localhost du Mac n’est pas celle d’un iPhone ; un essai physique
nécessitera une adresse HTTPS accessible au téléphone. Les étapes de validation
sur appareils physiques sont détaillées dans [TESTS-PWA.md](TESTS-PWA.md).

## Écran allumé

L’option « Garder l’écran allumé pendant le tricot » se trouve dans les paramètres.
Elle est désactivée par défaut ; le choix est enregistré séparément des ouvrages.
Si Screen Wake Lock est disponible, le verrou est demandé pour l’écran visible,
libéré en arrière-plan ou à la désactivation, puis redemandé au retour.
Un refus système ou une API absente ne bloque jamais le tricot ; un texte indique
la disponibilité réelle. Le téléphone peut refuser le verrou, notamment selon
ses réglages d’énergie. Il faut vérifier ce comportement sur un véritable appareil.

## Exporter et importer

« Exporter tous mes ouvrages » prépare un fichier JSON contenant tous les
ouvrages, leurs compteurs, leur sélection et leur historique d’annulation. Le
fichier peut être transféré et importé sur un autre appareil. Il n’est envoyé à
aucun serveur par l’application. Les préférences du téléphone ne sont pas exportées.

L’import accepte les exports Mon Tricot et les structures de données v1/v2
valides, jusqu’à 10 Mo. Les identifiants, les valeurs, les états, les objectifs,
la sélection et la cohérence de chaque étape de l’historique sont contrôlés
avant toute demande de remplacement. Une confirmation distincte est obligatoire,
y compris pour une sauvegarde vide. Annuler ou charger un fichier invalide ne
modifie aucun ouvrage. Si l’écriture localStorage échoue, l’état en mémoire
n’est pas remplacé. L’import remplace tous les ouvrages ; il ne les fusionne pas.

Exporter depuis Safari avant l’installation si l’on veut s’assurer de retrouver
ses ouvrages dans la fenêtre installée : les espaces de stockage peuvent différer
selon le contexte de navigation. Si les ouvrages ne sont pas visibles après
installation, importer le fichier JSON. Effacer les données du site peut supprimer
les ouvrages : conserver une copie du JSON en dehors du navigateur.

## Préparer une nouvelle version (sans déployer)

1. Modifier les ressources nécessaires.
2. Incrémenter `VERSION` dans `service-worker.js` pour toute modification d’une
   ressource de `APP_SHELL`. Ajouter à cette liste toute nouvelle ressource requise
   hors connexion. Ne pas renommer le fichier du service worker.
3. Exécuter `node --test tests/*.test.js` et vérifier la version dans le navigateur.
4. Lors d’une visite en ligne, la nouvelle version télécharge son cache complet
   et attend. Si un fichier manque, l’installation échoue et l’ancienne version
   reste disponible. L’utilisateur choisit « Mettre à jour et recharger » dans les
   paramètres. Le rechargement est bloqué si les ouvrages ne peuvent pas être sauvés.
5. À l’activation, seuls les anciens caches de cette application et de ce scope
   sont supprimés. Les autres caches de l’origine et toutes les clés localStorage
   sont conservés. Une autre fenêtre déjà ouverte peut proposer de recharger à son tour.

Pendant le développement, un simple rechargement utilise donc la version mise en
cache. Après une modification, incrémenter `VERSION`, rechercher une mise à jour
puis l’activer depuis les paramètres. Ne pas effacer les données du site pour
actualiser l’application.

## Icônes

Le dessin original est dans `icons/icon.svg` : pelote sage sur beige, avec deux
aiguilles. Les PNG fournis mesurent 192, 512 et 180 pixels ; l’icône maskable de
512 pixels garde le dessin dans le cercle de sécurité central. Les favicons PNG
32 pixels et ICO sont également inclus. Aucun dessin distant ni service payant
n’a été utilisé.

Le script de génération local, réservé au développement sur macOS, n’est pas
nécessaire pour utiliser l’application :

```sh
swift -module-cache-path /tmp/mon-tricot-swift-cache scripts/generate-icons.swift
```

Il utilise uniquement les bibliothèques système Apple. Les fichiers PNG/ICO sont
déjà générés, et l’application n’a aucune dépendance externe à l’exécution.

