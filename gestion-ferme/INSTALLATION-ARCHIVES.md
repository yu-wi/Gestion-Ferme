# Gestion-Ferme · Archives Volailles

Base du dossier : main b82076e. Mise à jour pour une ferme déjà installée.
Aucun script n’a été exécuté sur votre projet Supabase.

## 1. Activer dans Supabase

1. Sauvegardez la base et faites si possible un essai sur une copie. Utilisez PostgreSQL 15 ou ultérieur. Les modules SICA, aliments, vente directe, mortalités et consommations doivent déjà être installés. Vérifiez que les effectifs restants sont à jour (voir supabase/README.md, totaux automatiques). Conservez votre inventaire mensuel existant. Ne rejouez pas tous les anciens scripts.
2. Dans Supabase, activez Cron (extension pg_cron) avec le fuseau UTC/GMT. Dans SQL Editor, en tant que propriétaire, exécutez **supabase/archives-volailles.sql** en entier avant la fin d’année. La transaction installe la vue, les dates de clôture, la table annuelle, les déclencheurs et la tâche. Une réinstallation conserve les photographies et la première année éligible. Si la fonction is_active_app_user existe, elle contrôle la lecture de l’inventaire. Sinon les comptes authentifiés peuvent le lire. Réexécutez le script si vous ajoutez cette fonction plus tard.
3. Exécutez **supabase/check-archives-volailles.sql** (lecture seule). Vérifiez la tâche active poultry-year-martinique, horaire 0 4 1 1 *, et les dates des deux filières. Le journal de tâche et la table annuelle peuvent être vides avant la première échéance. Contrôlez-les après chaque passage. La commande de secours pour une tâche manquée est `select public.capture_poultry_year();` depuis SQL Editor, uniquement si les déclencheurs sont restés actifs. Elle ne remplace jamais une capture existante.

## 2. Vérifier les dates des lots

La vue classe les lots actuellement clôturés dès le 1er janvier à 00 h en Martinique. Les historiques existants restent consultables toutes années confondues. Les liens ouvrent les fiches originales, dont les corrections restent visibles. Réactiver un lot efface son marqueur de clôture et le remet dans le suivi. L’inventaire figé reste intact.

- SICA utilise la dernière livraison connue à la clôture, comme le calcul d’âge existant. Sans livraison, les nouvelles clôtures utilisent la date locale. Une livraison corrigée après clôture ne redéfinit pas automatiquement cette date.
- Vente directe utilise la date locale du passage à « terminé ». Pour les anciens lots sans date explicite, le script prend la dernière livraison ou mortalité uniquement si le solde est nul et si les mouvements datés expliquent l’effectif initial. Vérifiez ces dates déduites, surtout pour les saisies tardives. Les autres clôtures sans date restent dans Historique.
- Pour corriger une date après vérification, modifiez uniquement poultry_closed_on dans Table Editor sur le lot concerné (lots_volailles ou direct_sale_lots), au format AAAA-MM-JJ. Ne renseignez rien sans justificatif.

## 3. Installer l’application

Décompressez et ouvrez gestion-ferme, le dossier contenant package.json. Utilisez Node.js 22 ou 24. Rétablissez vos variables VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans .env.local ou dans votre hébergeur, avec la clé publique du projet. Conservez vos autres variables existantes. Ne placez aucune clé service_role dans le navigateur.

    npm ci
    npm run dev

Ouvrez Volailles → Archives. Choisissez une année et vérifiez les deux rubriques. Pour déployer, utilisez la même racine, la commande npm run build et le dossier dist. Sur Vercel, conservez vos variables et vercel.json.

## 4. Comprendre les valeurs

La capture de l’année d’installation et des suivantes est prévue à 04 h UTC le 1er janvier. Si Cron tarde, une écriture sur les tables de stock ou de prix déclenche la capture avant modification. Elle ne dépend pas du navigateur. Ne désactivez pas les déclencheurs lors des imports. Une restauration ou une écriture qui les contourne peut invalider cette garantie.

Les anciennes données mensuelles ne figent pas les tarifs. Les années sans photographie sont donc signalées comme indisponibles. L’inventaire prend les stocks positifs, les entrées moins les consommations jusqu’au 31 décembre en sacs de 25 kg, le prix HT par sac et les sujets restants des lots en cours. Les prix par sujet utilisent les courbes d’âge et prix au kg d’Inventaire.tsx. Si ces barèmes changent, mettez aussi à jour poultry_unit_value pour les prochaines captures. Les montants sont arrondis par ligne au centime. Un prix absent rend le total indisponible. La marge de vente directe déduit uniquement l’aliment aux tarifs disponibles sur la fiche.

## Tests locaux

    npm run build
    node --test tests/*.test.mjs
    npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3
    node tests/archives-database.mjs

Le dernier test utilise une base PostgreSQL isolée, une horloge simulée et un substitut à cron.schedule. Il ne valide pas l’exécution réelle du planificateur Supabase.
