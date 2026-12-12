# Vérifications de Mon Tricot

Cette version a été vérifiée localement, sans déploiement.

## Tests automatisés

```sh
node --test tests/*.test.js
```

71 tests réussis, dont les 21 scénarios de compteurs initiaux : fréquences 8/6/20,
passages 7/8/9 et 15/16/17, pauses, objectifs, corrections, annulations exactes,
migrations et valeurs invalides. Les fixtures utilisent le schéma 4.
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
