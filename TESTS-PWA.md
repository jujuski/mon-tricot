# Vérifications PWA de Mon Tricot

Aucun hébergement externe ni déploiement utilisé pour ces vérifications.

## Tests automatisés

```sh
node --test tests/*.test.js
```

Les 21 tests de compteurs existants restent inchangés. Le fichier `tests/pwa.test.js`
ajoute 19 tests : manifeste et chemins relatifs, dimensions/opacité des PNG,
zone maskable, export/import, refus des fichiers invalides, échec de stockage,
Screen Wake Lock et gestion du cache. Les tests de worker utilisent un contexte
isolé avec des objets Cache/Fetch de test et les vraies ressources du projet.
Ils complètent les essais dans le navigateur, sans remplacer un essai sur iPhone.

## Validité du manifeste

Nom, français, standalone, portrait, couleurs, icônes 192/512 et maskable contrôlés.
Les PNG sont décodés dans les tests pour vérifier leurs dimensions, leur opacité
et la présence de tout le dessin dans le cercle central de sécurité maskable.
Les ressources HTML et manifeste existent toutes et leurs URL restent dans
`/mon-tricot/` lorsqu’elles sont résolues dans un sous-répertoire.

## Enregistrement du service worker

Vérifié dans le navigateur : affichage de « Disponible hors connexion » dans les
paramètres après la préparation du cache. L’enregistrement est relatif, avec
`updateViaCache: "none"`. Le fonctionnement a été observé à la racine locale et
sur une copie de test servie à `http://127.0.0.1:8001/mon-tricot/`.

## Fonctionnement hors connexion

Le serveur local de test a été arrêté, puis son inaccessibilité confirmée par
une requête HTTP refusée. Le navigateur a pu recharger l’application, retrouver
17 rangs, puis ajouter le rang 18 sans serveur.

## Fermeture et réouverture hors connexion

Toujours sans serveur : fermeture de l’onglet de test, création d’un nouvel onglet
à la même adresse, restauration des 18 rangs et des trois sous-compteurs, puis
annulation vers 17 rangs avec l’historique restauré. Cela teste la disparition de
la page, sans simuler un arrêt complet du téléphone ou du processus du navigateur.

## Conservation des données après mise à jour

Une copie temporaire de l’application a été servie avec deux numéros de version
de worker et un marqueur de version HTML. La version B s’est téléchargée en
arrière-plan, tandis que la page restait en A. Après activation explicite de la
mise à jour : page en B, total de 17 rangs, avancements 1/8, 5/6 et 17/20 et
historique de 17 ajouts conservés. Les tests vérifient également qu’un téléchargement
incomplet conserve l’ancien cache et que les autres scopes ne sont pas supprimés.

## Export et réimport des ouvrages

Le parcours a été vérifié avec un banc d’essai temporaire dans la copie locale :
le vrai bouton d’export produit un Blob JSON, sa lecture valide la sauvegarde,
puis le même JSON est fourni au vrai gestionnaire du champ fichier. La préparation,
la confirmation et le remplacement restaurent les trois sous-compteurs et
l’historique. Une annulation d’import conserve l’état initial.

Le sélecteur natif et la remise effective du fichier au système n’ont pas pu être
vérifiés complètement : les outils de navigateur ont bloqué sur les événements de
téléchargement/sélection, et le contrôle natif n’était pas autorisé. Le banc d’essai
injecte un objet File dans le champ et intercepte le téléchargement, sans changer
le code produit. Il est resté hors du projet, dans le dossier temporaire de test.
Le cycle « Fichiers » / Safari réel reste à vérifier sur iPhone.

## Rejet des sauvegardes invalides

Vérifié dans les tests et dans le banc d’essai du navigateur : JSON mal formé,
format inconnu, identifiants dupliqués, sélection inexistante, valeurs négatives
ou décimales, fréquence nulle, objectif invalide et historique incohérent.
Un fichier invalide affiche un refus sans confirmation de remplacement ni écriture.
Une écriture refusée par le stockage conserve également les données actuelles.

## Compatibilité avec un sous-répertoire

Installation du cache, import, compteurs, rechargement sans serveur et mise à jour
ont été exécutés à l’adresse `/mon-tricot/`. Les tests résolvent également tous les
chemins du manifeste et du HTML depuis ce préfixe. Aucun chemin n’impose la racine
du futur domaine GitHub Pages.

## Absence de régression des compteurs

Les 21 tests existants passent, dont les fréquences 8/6/20 simultanées, pauses,
objectifs et annulations aux frontières. Dans le navigateur, les compteurs
restaurés ont avancé de 17 à 18, avec fin de série du motif de fréquence 6, puis
l’annulation a restauré exactement le rang 17.

## Confort mobile et Screen Wake Lock

Contrôles à 320 et 390 pixels : aucun débordement horizontal du document ou du
dialogue des paramètres, compteur lisible, bouton principal de 76 pixels de haut,
bouton des paramètres de 44 × 44 pixels, commandes tactiles d’au moins 44 pixels
sur leur axe vertical. Les marges utilisent les safe areas sur les quatre côtés.
La case de maintien de l’écran est décochée par défaut ; l’activation et la
désactivation ont affiché l’état approprié dans le navigateur intégré.

Les tests Wake Lock vérifient aussi : API absente, refus système, pause en
arrière-plan, reprise, libération système, désactivation pendant une requête,
absence de double acquisition et retour visible avant la résolution d’une
ancienne requête. Aucun refus ne provoque d’erreur bloquante.

## À vérifier sur un véritable iPhone

Utiliser une adresse HTTPS accessible au téléphone, sans contourner les alertes
de certificat. Ces opérations n’ont pas été réalisées ici.

- Installer depuis Safari via Partager → Sur l’écran d’accueil. Vérifier le nom,
  l’icône, le mode standalone et la disparition de l’aide dans l’app installée.
- Attendre « Disponible hors connexion », activer le mode avion, fermer l’app
  depuis le sélecteur d’apps, puis la rouvrir depuis son icône. Vérifier les rangs,
  les sous-compteurs, les réglages, l’ajout et l’annulation.
- Vérifier les safe areas sur un modèle avec encoche et indicateur d’accueil,
  ainsi que les changements de taille du texte, VoiceOver et le clavier des formulaires.
- Vérifier que l’écran reste allumé avec l’option activée, puis revient au
  comportement normal à la désactivation, en arrière-plan et après fermeture.
  Essayer aussi le mode économie d’énergie et une version sans Wake Lock.
- Exporter dans Fichiers, réimporter ce même fichier, annuler un import, puis
  essayer un fichier invalide. Vérifier le passage Safari → app installée :
  si les espaces de stockage sont distincts, transférer les ouvrages par JSON.
- Tester une mise à jour depuis une version déjà installée, avec des ouvrages
  en pause, un objectif atteint et un historique d’annulation.
- Sur Android physique, vérifier le bouton d’installation natif lorsqu’il est
  disponible et le lancement hors connexion depuis l’icône installée.

## Références de plateforme

- [Apple : configuration des applications web](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html)
- [WebKit : comportement des apps web dans Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)
- [MDN : cycle d’installation et cache des service workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)
