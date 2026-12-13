# Vérifications de Mon Tricot

Les essais ci-dessous ont été réalisés localement avant publication.

## Tests automatisés

```sh
node --test tests/*.test.js
```

86 tests réussis, dont les 21 scénarios de compteurs initiaux : fréquences 8/6/20,
passages 7/8/9 et 15/16/17, pauses, objectifs, corrections, annulations exactes,
migrations et valeurs invalides. Les fixtures utilisent le schéma 5.
Les tests de transfert JSON ont été remplacés par des contrôles de sauvegarde
locale et d’absence des anciennes fonctions et commandes d’import/export.
Les tests du temps, des pelotes et de suppression restent réussis.

Les 11 nouveaux tests de `tests/patterns.test.js` couvrent :

- Patron vide et indépendance entre ouvrages.
- Migration v3 vers v4 sans perte de temps, pelotes, rangs et historique.
- Refus atomique des liens et valeurs de notes invalides.
- Notes et documents conservés après annulation et remise à zéro.
- Persistance locale des notes et références des documents.
- Limites, doublons, métadonnées invalides et retrait d’un document.
- Refus d’un identifiant de document partagé entre ouvrages.
- Reconnaissance des signatures PDF, PNG, JPEG et WebP.
- Refus des faux PDF, SVG, fichiers vides, trop gros ou mal nommés.
- Dégradation explicite si IndexedDB est absent.
- Présence de l’accueil et des onglets, suppression des commandes d’import
  et d’export et précache de `documents.js`.

Les tests de service worker utilisent un contexte isolé et les vraies ressources :
installation complète, navigation/rechargement sans réseau, téléchargement incomplet,
mise à jour explicite, nettoyage limité au scope, conservation de localStorage et
absence d’interception des requêtes étrangères. Le manifeste, les chemins dans un
sous-répertoire et les dimensions/opacité/zone de sécurité des icônes sont vérifiés.
Les tests Wake Lock vérifient acquisition, reprise, refus, API absente et courses
asynchrones. Ces vérifications simulées complètent les parcours du navigateur.

## Essais de cette version dans le navigateur

Sur l’origine de test `http://127.0.0.1:8003/`, distincte du site publié :

- Création de deux ouvrages, cartes distinctes, ouverture de l’ouvrage choisi et
  retour à l’accueil. Affichage du temps, des pelotes et de « Patron ajouté ».
- Nom, notes multilignes et lien sauvegardés ; refus d’un lien `javascript:`.
- Ajout réel du PNG local `icons/icon-192.png` par le sélecteur de fichiers Chrome.
  Consultation via une URL Blob, image décodée à 192 pixels. Après rechargement,
  le document est toujours listé et s’ouvre de nouveau depuis IndexedDB.
- Dans l’aperçu local, notes sauvegardées puis annulation d’un rang sans perte
  des notes. Le total revient de 8 à 7.
- À 320 pixels : largeur du document égale à la fenêtre, bouton principal de
  72 pixels de haut. À 390 pixels : accueil à deux colonnes et noms longs lisibles.
- Paramètres : aucune commande d’import ou d’export des ouvrages. Mode hors connexion
  prêt ; aucune erreur JavaScript observée dans l’aperçu.
- Serveur arrêté, refus de connexion confirmé par curl : rechargement réussi,
  ouverture de l’ouvrage à 7 rangs, notes retrouvées puis ajout d’un rang vers 8.

Le test de confirmation des notes non enregistrées a bloqué le contrôle automatisé
Chrome lors de l’ouverture de la boîte native. La poursuite de ce scénario, le retrait
confirmé d’un document et la lecture d’un vrai PDF restent à vérifier manuellement.
L’accessibilité hors connexion d’un fichier après redémarrage complet du navigateur
reste également à vérifier ; sa conservation après rechargement a été observée.

## Vérifications antérieures toujours couvertes par les tests

Les versions précédentes ont été testées en navigateur sous `/mon-tricot/`, avec
fermeture/réouverture hors serveur et activation explicite d’une version B après A.
Les ouvrages et leurs historiques étaient conservés. Le temps, les pelotes,
la suppression indépendante, les pauses/reprises et les erreurs de saisie avaient
également été testés. Les tests automatisés correspondants restent réussis.
Les chemins de la nouvelle ressource `documents.js` sont relatifs.

## À vérifier sur téléphone physique

- Sur iPhone : Safari → Partager → Sur l’écran d’accueil ; nom, icône, standalone,
  safe areas, taille du texte, VoiceOver et clavier.
- Ajouter un vrai PDF et des photos depuis Fichiers/Photos, consulter et télécharger.
  Annuler puis confirmer un retrait ; vérifier l’indépendance des autres ouvrages.
- Enregistrer les notes, fermer et rouvrir ; tester aussi la confirmation lorsqu’on
  quitte des notes non enregistrées.
- Après « Disponible hors connexion », activer le mode avion, fermer l’application
  puis la rouvrir depuis son icône. Vérifier compteurs, documents, notes et annulation.
- Vérifier le maintien de l’écran, la reprise après arrière-plan, le mode économie
  d’énergie et une version sans Wake Lock.
- Tester une mise à jour d’une installation existante : anciens ouvrages, patron,
  fichiers, chronomètre, pauses et historique conservés.
- Télécharger individuellement les documents du patron dans Fichiers.
  Aucun transfert JSON des ouvrages n’est désormais proposé.
- Sur Android : installation native, lecture PDF et réouverture hors connexion.

Les données ne sont pas synchronisées. Safari et l’application installée peuvent
utiliser des espaces distincts ; effacer les données du site peut supprimer les
ouvrages et fichiers. Conserver les originaux des patrons.

## Chrono automatique et affichage discret

Sept tests de `tests/session-timer.test.js` couvrent ouverture/retour accueil,
changement d’ouvrage, arrière-plan et reprise, pause manuelle, sauvegarde figée
après arrêt brutal, points de sauvegarde successifs et identifiant invalide.
Les compteurs et notes restent indépendants des transitions du chrono.

En navigateur : ouverture d’un ouvrage sans appuyer sur le chrono, temps qui
progresse, passage Compteurs/Patron sans arrêt, retour accueil à 8 secondes,
rechargement avec ces mêmes 8 secondes, réouverture et pause manuelle respectée.
Aucune erreur JavaScript observée. Le chrono est désormais placé sous le nom de
l’ouvrage en petit ; la grande carte de temps a été supprimée.
Les essais de fermeture complète et d’arrière-plan sur iPhone restent à réaliser.

## Patron intégré, jauges et confirmations

Les 13 tests de `tests/knitting-view.test.js` couvrent : appuis à 0/100/999/1000 ms,
réentrance et erreur sans verrou bloqué, trois séries simultanées, confirmation
explicite sans toucher à l’historique, confirmation retrouvée au rechargement,
annulation puis nouvelle fin de série, annulations successives, pause et objectif,
limite de 100 confirmations, réinitialisation, repères persistés et valeurs invalides,
changement des notes/document courant et migration v4 vers v5 non destructive.
Les 71 tests antérieurs restent réussis, avec leurs fixtures actualisées.

Essais dans l’origine locale isolée `http://127.0.0.1:8004/` :

- Double clic sur « +1 » : exactement un rang ajouté, bouton bloqué temporairement.
- Fin d’augmentation de fréquence 2 : 48 confettis animés en boucle, nom et série
  affichés, validation explicite. Rechargement puis réouverture avant validation :
  la célébration réapparaît. Après validation, annulation exacte vers le rang précédent.
- Jauge du sous-compteur à 1/2 : valeur accessible 1, fréquence 2 et arc rempli à 50 %.
  Aucun objectif ni jauge globale ajouté au compteur principal.
- Notes dans la page avec repère 2/3, avance et recul indépendants des rangs.
- Ajout réel d’une image via le sélecteur : image décodée dans la page, ligne de
  repère activée et déplacée à 36 %, puis repère retrouvé après changement de document.
- Ajout réel d’un PDF fictif de deux pages, préparé et rendu visuellement avec les
  outils PDF locaux. L’iframe reçoit bien l’URL Blob et le paramètre de page 2 ;
  le repère et « Où j’en suis » sont conservés au rechargement. Le rendu PDF natif
  reste blanc dans le navigateur intégré : sa lecture visuelle n’est pas validée.
- Note « Où j’en suis » enregistrée pendant la saisie, conservée après annulation
  d’un rang et après rechargement.
- À 320 et 390 pixels : largeur du document égale à la fenêtre. Total et bouton
  principal restent en bas pendant la consultation du patron. Aucune erreur JavaScript.

Le contrôle automatisé du navigateur a été interrompu pendant le transfert du PDF ;
le sélecteur a été repris ensuite sans modifier les ouvrages de l’application publiée.
Les vérifications iPhone restent requises : rendu PDF/page/zoom, gestes tactiles,
repère sur image, VoiceOver, célébration avec « Réduire les animations », réouverture
hors connexion et conservation des documents lors d’une mise à jour.
Le mode sans animations remplace la pluie de confettis par des éléments statiques.
Les vérifications décrites dans cette section précèdent la publication.

## Correction : confettis à la fin de l’objectif complet

Les rappels de fréquence restent discrets. Les confettis apparaissent uniquement
lorsque le sous-compteur atteint toutes ses répétitions prévues, jamais après
chaque augmentation ou diminution. Sans objectif défini, aucun confetti.
Deux tests supplémentaires vérifient 5 augmentations tous les 8 rangs (aucun
confetti à 8/16/24/32, célébration à 40) et les répétitions sans objectif.
Les scénarios de confirmation/rechargement/annulation ont été adaptés à un objectif
complet ; 86 tests passent. Les essais navigateur décrits plus haut précèdent cette
correction de déclenchement. Le patron est placé sous tous les compteurs ;
l’ordre du document HTML a été vérifié avant publication.

## Lecteur du 13 décembre 2026

- Tests automatisés du zoom centré sur le surligneur, des positions distinctes par
  fichier et des changements rapides de document.
- Chrome local à 320 et 390 px de large, sur une image de test. Vérification de la
  largeur à 100 %, du zoom à 150 %, du surligneur à 36 %, de trois jauges à 1/8,
  du maintien du défilement après +1 et de la reprise hors ligne.
- Sur iPhone physique, essayer un long patron en mode installé, le déplacement au
  doigt, le passage entre les pages, un retour après verrouillage et VoiceOver.

### PDF.js intégré

Le lecteur continu remplace l’ancien cadre PDF natif. Chrome local, PDF de test
de deux pages, largeurs 320 et 390 px. Vérification du rendu de la deuxième page
à 150 %, du maintien de la position après ajout d’un rang, puis du rechargement
hors ligne avec reprise du zoom et du repère. Retour à 100 % et contrôle du contenu
des deux pages visibles ensemble à la jonction. Le test du cache sous /mon-tricot/
compare chaque ressource locale de PDF.js à sa copie hors ligne.
Le test sur un véritable iPhone reste à réaliser.


## Gestes tactiles de la séance

Chrome en émulation mobile, projet de test uniquement.

- Pincer sur les compteurs laisse la page à 100 %. Écarter les doigts sur le PDF
  ou une image agrandit le document à 200 % sans modifier la taille du cadre.
  Le défilement à un doigt et les boutons de zoom restent utilisables.
- Vérifier les glissements gauche et droite, un geste court, le défilement vertical,
  le retour aux réglages, le refus puis la confirmation de suppression, le maintien
  du total et de la deuxième ligne après rechargement.
- À vérifier sur iPhone physique dans Safari et depuis l’écran d’accueil, notamment
  les gestes à proximité du bord et le double toucher.

## Bandeau de mise à jour

Essai local dans Chrome avec deux versions successives et un ouvrage fictif.
Première installation sans bandeau, détection au retour du réseau pendant une
séance, annonce sur l’accueil, report et disponibilité dans les paramètres.
Après rechargement, activation depuis le bandeau et vérification du nouveau cache
et du nombre de rangs. Refaire le parcours sur iPhone installé.
