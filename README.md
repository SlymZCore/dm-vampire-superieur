# Death March - Vampire supérieur

Race et profession « Vampire supérieur », d'après le PDF « Profession - Vampire superieur » (création maison).

## Installation

Dans **Modules additionnels → Installer un module**, coller l'URL du manifeste :

```text
https://github.com/SlymZCore/dm-vampire-superieur/releases/latest/download/module.json
```

1. Dans Foundry, reviens à l'écran de configuration (ou redémarre) pour qu'il détecte le module.
2. Dans le monde : Paramètres > Gestion des modules, active « Death March - Vampire supérieur ».
3. Pour créer un vampire : bouton « Créer un personnage » (module [Créateur de personnage](https://github.com/SlymZCore/dm-createur-personnage), version 1.1.0 ou plus, facultatif), ou glisse la race et la profession depuis le compendium « Vampire supérieur ».

## Ce qui est automatique
- **Caractéristiques** : Corps surnaturel, Célérité et Sang de l'Ancien modifient RÉF, DEX, COR, VIT, EMP, PS et END dès que le niveau change.
- **Griffes et morsure** : créées et mises à jour selon Don du sang, la Rage, la Forme de guerre et l'attaque imparable.
- **Réserve de sang** : ni étourdissement à 0 END, ni action de récupération, ni END rendue par le temps. Exsangue : -2 à tout. Le bouton Repos rend la moitié de la RÉC.
- **Début de tour** : régénération et son coût, formes et leur coût, stabilisation des blessures critiques, repas en cours.
- **Morsure** : si elle blesse, le vampire boit, avec le bon multiplicateur et l'ivresse. Immobiliser une cible propose la morsure gratuite.
- **Gisant, détruit, retour** : inconscience, perte du sang, compte à rebours en semaines.
- **Dons, sorts de sang, dévotions** : dans l'onglet Magie, la barre de combat et le panneau. Coût, jet, version (ordinaire, ancienne, primordiale), boutons de défense et de dégâts. Les sorts de sang suivent la présentation des livres (coût, effet, portée, durée, défense), et chaque défense permise a son bouton.

## Le panneau « Sang »
Maj + B, le bouton flottant, ou le menu de la fiche. Les choix à faire (dons, versions primordiales, sorts, dévotions) y apparaissent quand un niveau les débloque.

## À gérer à la table
- Les effets décrits en phrases (contenu d'une illusion, d'un ordre, d'un domaine…).
- La brume et le corps d'ombre rendent intangible : le module le rappelle, mais n'annule pas les dégâts physiques.
- L'invisibilité donne +5 ; le +3 contre qui a repéré le vampire est à corriger au jet.
- Poussière de lune et Sang noir s'activent dans le panneau. L'huile contre les vampires fonctionne seule (type de créature « vampire »).
- Deux tours par round et la Longue Nuit de l'Ancien.
- Le Bouclier magique (Quen) contre un sort, la portée doublée par l'Hémomancie primordiale, et la rupture des Entraves après 15 points de dégâts.

## Développement
- `node --test tests/regles.test.mjs tests/jeu.test.mjs tests/createur.test.mjs`
- `node outils/compendium.mjs` reconstruit le compendium (Foundry fermé).
- `scripts/contenu.mjs` est généré depuis le PDF.
