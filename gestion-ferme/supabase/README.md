# Supabase

## Journal des modifications

1. Installer les profils avec `user-profiles.sql` si ce n'est pas déjà fait et
   attribuer un profil actif `admin` aux personnes autorisées à lire le journal.
2. Exécuter `journal-modifications.sql` dans le SQL Editor Supabase avec le rôle
   propriétaire. Le script est transactionnel et réexécutable ; il ne détruit
   aucune donnée métier ni aucun événement déjà enregistré.
3. Ouvrir « Journal des modifications » avec un compte administrateur actif.
   Vérifier, sur des données de test, une correction et ses valeurs avant/après.

Le déploiement du frontend n'active pas les déclencheurs. Avant exécution du SQL,
aucun historique n'est collecté, et les anciennes opérations ne sont pas
reconstituées. Une table de module absente est signalée par une notice et ignorée :
réexécuter le script après installation de ce module.

Le journal suit les lots SICA/vente directe, charges, livraisons, mortalités,
commandes de vente directe, références et mouvements d'aliment, planning SICA,
paramètres volailles connus et tarifs figés. Il ne suit pas les comptes, mots de
passe ni les paramètres généraux arbitraires. Les noms d'auteurs sont conservés
au moment de l'opération ; les opérations sans session sont étiquetées système/SQL.

Les écritures du journal sont réalisées par des déclencheurs et font partie de
la même transaction que l'opération métier. Un échec de journalisation annule
donc cette opération. Les clients authentifiés n'ont aucun droit d'ajout,
modification ou suppression sur `audit_events`. La politique de lecture vérifie
en base le profil administrateur actif. Le propriétaire SQL conserve ses droits
d'administration ; le journal ne constitue pas une protection contre ce rôle.

Tests PostgreSQL isolés, sans accès à la base de production :

```bash
npm install --prefix /tmp/gestion-audit-tests --cache /workspace/.npm-cache --no-package-lock --no-audit --no-fund @electric-sql/pglite@0.3.14
PGLITE_MODULE_PATH=/tmp/gestion-audit-tests/node_modules/@electric-sql/pglite/dist/index.js node tests/audit-database.mjs
```

## Tarifs figés des lots SICA

L'archivage conserve une copie des prix alimentaires, de la TVA alimentaire et des
tarifs/TVA de ramassage et de transport dans `app_settings`, catégorie
`lot_tariffs`, clé `lot_tariffs:<lot_id>`. La table existante et ses politiques
suffisent : aucune migration supplémentaire n'est nécessaire.

L'archivage ne se poursuit que si cette copie est sauvegardée et relue avec succès.
Le premier instantané est conservé sans écrasement, y compris en cas de nouvelle
tentative d'archivage. L'analyse complète, l'historique et la gestion des charges
utilisent ensuite ces tarifs pour ce lot. Les quantités restent corrigeables ;
les charges manuelles déjà validées conservent leurs montants.

Pour les lots déjà archivés sans instantané, l'analyse propose « Figer les tarifs
actuels ». Ce gel crée une base à partir des valeurs disponibles au moment du clic,
et ne prétend pas reconstituer les prix historiques. Aucun gel n'est effectué
simplement en consultant une page. Ne pas modifier ni supprimer les entrées
`lot_tariffs` lors d'une mise à jour générale des paramètres.

Ce dossier contient des notes de securite pour preparer la base de donnees.

## Connexion par identifiant et profils

La connexion multi-utilisateurs utilise :

- `app_profiles` pour associer un identifiant libre a un compte Supabase ;
- la fonction Edge `username-login` pour resoudre cet identifiant sans exposer
  l'adresse courriel dans le navigateur ;
- Supabase Auth pour verifier le mot de passe et creer la session.

Ordre d'installation :

1. Executer `user-profiles.sql` dans le SQL Editor.
2. Creer le compte dans `Authentication > Users`.
3. Associer son identifiant depuis le SQL Editor :

```sql
select public.set_app_user_profile(
  'adresse-du-compte@exemple.com',
  'identifiant',
  'Nom affiche',
  'admin'
);
```

4. Deployer la fonction :

```bash
supabase functions deploy username-login --no-verify-jwt
```

5. Executer `check-user-profiles.sql`.
6. Tester la connexion par identifiant avant de supprimer les anciennes
   variables `VITE_AUTH_USERNAME` et `VITE_AUTH_EMAIL` de Vercel.
7. Apres validation, executer `rls-app-users.sql` pour limiter les donnees aux
   profils actifs.

Pour ajouter un autre utilisateur, creer son compte dans Authentication puis
executer de nouveau `set_app_user_profile` avec un identifiant different et le
role `user` ou `admin`.

Pour desactiver un compte sans supprimer son historique :

```sql
update public.app_profiles
set is_active = false, updated_at = now()
where username = 'identifiant';
```

## Ordre conseille

1. Sauvegarder la base Supabase.
2. Ajouter une authentification si l'interface doit etre privee.
3. Activer RLS table par table.
4. Tester l'application avec un compte connecte.
5. Verifier que les operations principales fonctionnent :
   - consultation du planning ;
   - creation d'un lot de volailles ;
   - saisie de mortalite ;
   - saisie de livraison ;
   - ajout de charges ;
   - consultation historique/statistiques.

## Fichier fourni

`rls-authenticated.sql` propose une base simple : autoriser uniquement les utilisateurs connectes a lire et modifier les tables utilisees par l'application.

## Totaux automatiques des volailles

Apres la creation des tables `mortalites_volailles` et `livraisons_volailles` :

1. Executer `volailles-automatic-totals.sql` dans le SQL Editor.
2. Executer `check-volailles-automatic-totals.sql`.
3. Verifier que la colonne `statut` affiche `OK` pour chaque lot.

Cette automatisation recalcule `nb_morts`, `sujets_restants` et
`total_poids_livre` apres chaque ajout, modification ou suppression.

`rollback-volailles-automatic-totals.sql` retire seulement cette
automatisation et ne supprime aucune donnee.

## Suivi et stock d'aliment

1. Executer `alimentation-stock-suivi.sql`.
2. Executer `check-alimentation-stock-suivi.sql`.
3. Verifier que les deux tables apparaissent avec le statut `OK`.

L'interface utilise des sacs de 25 kg. Les quantites restent stockees en
kilogrammes dans Supabase pour conserver la precision et la compatibilite des
donnees. Le stock est calcule avec les livraisons moins les consommations.

Pour gerer les references depuis l'interface :

1. Executer `feed-reference-management.sql`.
2. Executer `check-feed-reference-management.sql`.
3. Verifier que le statut affiche `OK`.

## Taches et notes de la page d'accueil

Executer `dashboard-taches-notes.sql` dans le SQL Editor Supabase.

Ce script cree les deux tables utilisees par les nouvelles sections de la page
d'accueil : `dashboard_tasks` et `dashboard_notes`.

## Aquaponie

Executer `aquaponie-suivi.sql` dans le SQL Editor Supabase.

Ce script cree les tables de base pour la premiere version du suivi aquaponique :
`aquaponie_basins`, `aquaponie_tanks`, `aquaponie_water_measures`,
`aquaponie_cultures` et `aquaponie_harvests`.

Les mesures d'eau peuvent etre rattachees soit a un bassin, soit a une cuve de
reserve.

## Planning des livraisons SICA

Executer `planning-livraisons-sica.sql` dans le SQL Editor Supabase.

Ce script cree `sica_delivery_schedule`, utilisee pour remplacer la date
theorique de livraison d'un lot SICA par la date confirmee.

## Suppression definitive d'un lot

1. Executer `suppression-lot-volaille.sql`.
2. Executer `check-suppression-lot-volaille.sql`.
3. Verifier que le statut affiche `OK`.

La fonction supprime le lot et ses donnees rattachees dans une seule
transaction. En cas d'erreur, aucune suppression partielle n'est conservee.

## Nettoyage des anciennes tables

1. Executer `nettoyage-tables-inutilisees.sql`.
2. Verifier les deux tableaux de controle affiches par Supabase.

Le script supprime l'ancienne table `feed_consumption`, remplacee par
`consommations_aliment`, et liste les eventuelles autres tables publiques qui
ne sont pas appelees par l'interface actuelle.

Si le controle affiche encore `daily_tasks`, `feed_stock`,
`feed_stock_movements` ou `mortalites`, executer ensuite
`nettoyage-tables-anciennes-confirmation.sql`.

### Journal des produits ajoutés à l’eau

Après `aquaponie-suivi.sql`, exécuter une seule fois `aquaponie-ajouts-produits.sql` dans Supabase SQL Editor (réexécutable sans effacement). Il crée le journal indépendant des mesures, avec accès réservé aux utilisateurs connectés autorisés. Le script respecte le contrôle des profils actifs lorsqu’il est installé.

Dans **Aquaponie → Paramètres eau → Ajouts de produits**, enregistrer le nom, la quantité et son unité, le bassin/la cuve ou le circuit complet, la date et l’heure de Martinique. L’historique repliable permet de filtrer, modifier et supprimer un ajout. Une destination supprimée conserve son libellé historique. Aucun dosage ni changement de mesure n’est calculé automatiquement.

Vérifications : `node --test tests/ajoutsProduits.test.mjs`. Le test SQL isolé s’exécute avec `PGLITE_MODULE_PATH=/chemin/vers/@electric-sql/pglite/dist/index.js node tests/ajouts-produits-database.mjs` et ne touche pas la base distante.

Les graphiques pH et EC affichent des lignes orange à l’heure réelle des ajouts des bassins sélectionnés et du circuit complet. Cliquer sur le signe ＋ ou sur le bouton sous le graphique affiche le produit, la quantité, l’unité, la destination et l’heure. Les ajouts simultanés partagent une ligne et restent accessibles individuellement sous le graphique. Les cuves ne sont pas attribuées aux courbes des bassins. Aucun changement SQL supplémentaire n’est nécessaire après l’installation du journal.

### Exports des paramètres eau

Dans l’analyse pH/EC, les boutons Excel et PDF exportent le paramètre actif, la période (jour, 7 jours, mois civil) et les bassins cochés. Les fichiers contiennent les relevés avec leurs dates/heures de Martinique, les valeurs numériques et les ajouts de produits de la même sélection. Les heures et valeurs manquantes restent explicites ; aucune interpolation n’est exportée. Les relevés globaux et les cuves ne sont pas attribués aux bassins. Aucun script SQL supplémentaire n’est requis.

Les exports eau présentent maintenant le graphique filtré en premier, avec la légende des bassins et les repères orange des ajouts de produits. Le PDF place le tableau des relevés sur les pages suivantes ; Excel intègre une image du graphique en haut de la première feuille et le tableau en dessous. Les valeurs restent modifiables dans le tableau Excel. Sans relevé exploitable avec une heure connue, une indication remplace le graphique et les données restent exportables.

Les ajouts de produits en cuve sont désormais inclus comme événements sur la chronologie pH/EC et dans les exports de la période sélectionnée. Le nom de la cuve reste explicite et aucun bassin ne leur est attribué. Les mesures d’eau des cuves ne sont pas transformées en mesures de bassin.

### Ajouts d’eau dans le circuit

Exécuter **`aquaponie-ajouts-eau.sql`** dans Supabase SQL Editor après `aquaponie-suivi.sql`. Le script est réexécutable sans effacer les données. Le journal utilise une table distincte (`aquaponie_water_additions`) protégée par les mêmes droits d’accès que celui des produits.

Dans **Aquaponie → Paramètres eau → Ajouts d’eau**, enregistrer une quantité strictement positive en litres, la date et l’heure réelle (Martinique), et une observation facultative. L’historique permet de corriger/supprimer un ajout et de filtrer par dates. Les ajouts concernent le circuit complet : aucune valeur de pH, d’EC ou de niveau d’eau n’est déduite automatiquement.

Une goutte bleue et une ligne pointillée marquent chaque heure d’ajout dans les graphiques pH/EC du résumé et des paramètres. Les produits gardent leurs repères orange. Les événements simultanés restent accessibles individuellement dans le bandeau. Les exports reprennent le graphique et les apports d’eau de la même période, dans une feuille/page distincte.

Validation SQL isolée : `PGLITE_MODULE_PATH=/chemin/vers/@electric-sql/pglite/dist/index.js node tests/ajouts-eau-database.mjs`.

### Comparaison des bassins et des cuves

Le sélecteur des graphiques pH/EC inclut désormais les cuves, dans le résumé comme dans les paramètres eau. Chaque série porte un libellé « Bassin · … » ou « Cuve · … » et une couleur distincte. Les identifiants des cuves sont isolés de ceux des bassins afin qu’aucun relevé ne puisse être mélangé. Les relevés globaux sans destination précise restent exclus des courbes individuelles. Les filtres de dates et de sources s’appliquent également au tableau et aux exports Excel/PDF. Aucun changement SQL nécessaire.

### Lots de poissons et ration journalière

Exécuter `aquaponie-poissons.sql` dans Supabase SQL Editor après `aquaponie-suivi.sql`. Ce script réexécutable installe les lots, leur historique et la fonction transactionnelle d’enregistrement avec les droits des utilisateurs actifs. Aucun lot de poissons existant n’est créé implicitement depuis les effectifs manuels des bassins.

L’onglet **Poissons**, après **Paramètres eau**, permet d’enregistrer un nom de lot, une date approximative de naissance, un bassin, un effectif et le poids unitaire moyen **en grammes**. « Actualiser le suivi » ajoute une nouvelle observation datée : l’historique conserve les effectifs, les pesées et le bassin de chaque observation. La carte présente l’observation la plus récente par date, puis par heure d’enregistrement ; un suivi antidaté ne remplace donc pas le suivi courant.

Le calculateur et les cartes utilisent **biomasse (kg) = effectif × poids unitaire (g) ÷ 1 000** et **ration journalière = 2 % de la biomasse**. Exemple : 100 poissons de 250 g représentent 25 kg de biomasse et environ 500 g d’aliment par jour. Un effectif nul donne une ration nulle ; aucun poids manquant ne devient une recommandation fictive. Les calculs n’enregistrent pas de consommation d’aliment.

Vérifications : `node --test tests/poissons.test.mjs` et, pour la transaction SQL isolée, `PGLITE_MODULE_PATH=/chemin/vers/@electric-sql/pglite/dist/index.js node tests/poissons-database.mjs`.

### Planning opérationnel

Installer les prérequis existants si absents (profils, paramètres, tâches et dates SICA via `user-profiles.sql`, `app-settings.sql`, `dashboard-taches-notes.sql`, `planning-livraisons-sica.sql`). La table historique `evenements` doit déjà être présente. Dans le SQL Editor Supabase, exécuter la version à jour de `journal-modifications.sql`, puis `planning-operationnel.sql` avant de publier le client. Les deux scripts sont réexécutables. Aucune saisie historique n’est transformée. La colonne `planning_key` identifie uniquement le suivi d’une source automatique. Les lignes sans cette clé restent des événements manuels. Les récurrences créent de 2 à 365 occurrences indépendantes en une insertion.

Les tâches datées sont lues dans `dashboard_tasks`. Une intervention réalisée peut être rapprochée explicitement d’une autre saisie réalisée du même lot et du même type. Une confirmation dans le planning ne comptabilise aucune vente ni aucun mouvement de stock. Pour les sources verrouillées, corriger la fiche d’origine. Les dates de livraison SICA modifiées sont écrites dans `sica_delivery_schedule` dans la même transaction. Les échéances d’inventaire suivent les fins de mois du module inventaire, seule une capture existante atteste sa réalisation.

Dans Paramètres, renseigner la durée de vide sanitaire en jours complets et cocher la cohabitation interdite uniquement pour les bâtiments concernés. En SICA, le diagramme utilise la clôture et la livraison prévisionnelle. En vente directe, seule la dernière livraison d’un lot terminé fixe la fin constatée. Les lots en élevage ou prêts à vendre restent en occupation. La mise en vente ne constitue pas une fin d’occupation. Pour une intervention sur plusieurs jours, indiquer la date de fin incluse. Une zone grise ne suffit pas à confirmer la disponibilité lorsque des dates manquent.

Pour les sauvegardes JSON, conserver les colonnes `planning` et `planning_key`, les identifiants des lots et des tâches et les lignes du groupe Planning. Restaurer les sources avant leurs liens. L’export des paramètres de ce groupe est limité à la clé `planning_buildings`.

### Bilans annuels Volailles

Après installation des archives et de la mise à jour des pintades SICA, exécuter
`bilans-annuels-volailles.sql` dans SQL Editor en tant que propriétaire de la base,
avec pg_cron configuré en UTC. Le script est réexécutable. Il ne faut pas
réinitialiser l’année de départ pour tenter de reconstruire les années passées.

Vérifier la programmation et la première année couverte.

```sql
select jobname, schedule, active from cron.job where jobname = 'poultry-reports-martinique';
select first_year from public.poultry_report_start;
```

Le job actif doit afficher `0 4 1 1 *` (1er janvier à minuit en Martinique).
Après le changement d’année, vérifier la capture et consulter Volailles → Archives.

```sql
select year, captured_at, jsonb_array_length(lots) as lots
from public.poultry_year_reports order by year desc;
```

La capture utilise l’année de clôture des lots, toutes leurs opérations datées avant
la coupure et les charges connues. Elle fige les entrées de calcul, y compris les
tarifs de lot disponibles. Conserver la compatibilité des formules avec la version 1
lors des changements futurs. Les fiches et analyses courantes peuvent évoluer
après correction. L’analyse par dernière livraison peut couvrir un autre exercice.
Les lots sans date de clôture ne sont pas inclus. Les bilans ne remplacent pas
les sauvegardes de la base.
