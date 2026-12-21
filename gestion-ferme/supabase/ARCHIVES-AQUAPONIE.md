# Archives annuelles Aquaponie

## Activation sur Supabase

1. Faire une sauvegarde et essayer sur une copie de la base avant la production. Utiliser le SQL Editor en tant que propriétaire postgres. Prévoir PostgreSQL 15 ou ultérieur et activer Cron (pg_cron) en UTC, comme pour les Volailles.
2. Vérifier la présence des profils et du journal (user-profiles.sql et journal-modifications.sql), puis des tables installées par aquaponie-suivi.sql, aquaponie-heure-mesure.sql, aquaponie-ajouts-produits.sql, aquaponie-ajouts-eau.sql et aquaponie-poissons.sql. Installer seulement les prérequis manquants depuis le dépôt. Une absence de table ne doit pas être interprétée comme une année sans donnée.
3. En dehors de toute saisie, exécuter **check-archives-aquaponie.sql**. Conserver les résultats des différents SELECT, au besoin en les lançant séparément. Vérifier les dates, les volumes, les derniers effectifs et les empreintes des lignes, notamment pour 2025 et 2026. Vérifier que les références invalides sont à zéro et que les nombres de lignes et d’identifiants coïncident. Une référence déjà effacée ou absente ne peut pas être reconstituée.
4. Exécuter **archives-aquaponie.sql** en entier une fois. Le script installe les protections, le journal, la vue et le traitement planifié. Il clôture les exercices passés dès l’installation, y compris 2025. Les lignes restent en place. La date affichée est la date réelle du traitement, y compris en cas de rattrapage.
5. Relancer **check-archives-aquaponie.sql** dans les mêmes conditions. Comparer les résultats à ceux de l’étape 3. Exécuter **verify-archives-aquaponie.sql** et vérifier la tâche active à 04 h UTC, les années archivées, les décomptes et l’année locale ouverte. Examiner tout écart avant de publier le client.
6. Déployer la version du client contenant cet onglet. Vérifier Aquaponie → Archives avec un compte actif. Tester les exports, les cartes et, sur une copie, les corrections avec un administrateur. Les dernières mesures et observations restent accessibles dans le suivi courant. Le filtre Tout l’historique permet les comparaisons entre années.

## Fonctionnement

La date effective locale d’un événement détermine son exercice, du 1er janvier inclus au 1er janvier suivant exclu. La nouvelle année est ouverte implicitement dès minuit en Martinique. Le serveur protège les années passées indépendamment de Cron. Le traitement quotidien à 04 h UTC clôture les années manquantes sous verrou transactionnel. Une clé primaire annuelle empêche les doubles clôtures. Le journal conserve le compte des événements au moment de la clôture. Les vues relisent les lignes originales.

En cas d’indisponibilité du serveur, la prochaine exécution rattrape les exercices manquants. Pour déclencher immédiatement le rattrapage en tant que propriétaire, exécuter la commande suivante puis relancer la vérification.

```sql
select public.close_aqua_years();
```

En cas d’échec consulter le journal général et les exécutions dans Cron. Ne pas supprimer de ligne d’exercice pour relancer une clôture.

## Corrections et limites

Dans un historique, un administrateur actif peut ouvrir **Corriger**, saisir une nouvelle valeur et un motif, puis confirmer. La base vérifie les droits et la version de la ligne. Le déverrouillage d’une ligne, la correction et le reverrouillage sont atomiques et tracés. Les modifications concurrentes sont refusées. Aucune suppression, modification d’identifiant, de date ou de relation n’est proposée. Les champs numériques pris en charge sont les trois mesures, les quantités d’apports, les effectifs et poids observés, la quantité plantée, le poids et la valeur des récoltes. Les éléments en cours continuent à évoluer. Les stocks et effectifs saisis indépendamment ne sont pas recalculés à partir d’une observation.

Les apports sont regroupés par produit et unité. La moyenne mensuelle d’eau correspond au total enregistré divisé par 12, sans interpolation sur les graphiques. Une absence de relevé reste vide. Les pesées et les rations conseillées ne constituent pas un journal de mouvements ni de distributions. Les créations de bassins et cuves utilisent leur horodatage connu. Les autres opérations et fins de culture reposent sur les transitions enregistrées dans le journal. Une date prévisionnelle ou une récolte partielle ne vaut pas clôture de culture. Les noms liés restent ceux disponibles dans l’application.
