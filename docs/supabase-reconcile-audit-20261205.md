# Revue locale de la réconciliation Supabase — 5 décembre 2026

## Résumé

Revue statique de `supabase/migrations/20261204100000_reconcile_production.sql` contre l'inventaire de production transmis et les 12 migrations d'origine. Aucune requête SQL n'a été exécutée sur Supabase ; la migration n'a pas été appliquée et aucune donnée distante n'a été modifiée.

Deux corrections locales ont été apportées :

1. La migration ajoute maintenant à `supabase_realtime` les cinq tables auxquelles l'application s'abonne réellement : `family_members`, `meal_responses`, `weekly_menus`, `family_events` et `weekly_shopping_items`.
2. `supabase/verify_reconcile.sql` avait une expression invalide pour `pg_proc.proconfig` (`->>` appliqué à un tableau `text[]`) et indiquait à tort que l'absence de toute extension était attendue. Le script utilise maintenant `array_to_string`, vérifie explicitement `pgcrypto`, inclut les cinq tables Realtime, liste les event triggers en lecture seule et affiche les privilèges effectifs des quatre tables fondatrices.

L'inventaire ne contient pas les définitions détaillées des colonnes, contraintes, politiques et grants. La migration vérifie plusieurs colonnes prérequises mais ne peut pas démontrer seule que les contraintes/FK et politiques préexistantes des tables fondamentales sont compatibles. Ces éléments doivent être lus et comparés avant toute exécution de production.

## Périmètre et état distant communiqué

État fourni par l'utilisateur, non re-sondé ici :

- quatre tables fondatrices : `families`, `family_members`, `meal_responses`, `weekly_menus` ;
- quatre fonctions : `is_family_admin(uuid)`, `is_family_member(uuid)`, `is_own_family_member(uuid,text)`, `rls_auto_enable()` ;
- RLS activé sur les quatre tables, aucun trigger classique sur les tables publiques, aucun objet public dans `supabase_realtime` ;
- `pgcrypto` installée ;
- `is_own_family_member` est `SECURITY DEFINER` avec `search_path` vide ;
- privilèges SQL effectifs accordés à `anon` sur les tables, politiques RLS existantes ciblant `authenticated` ;
- décomptes existants : 2 familles, 2 membres, 1 réponse, 0 menu.

Les éléments non fournis — définitions exactes des colonnes et contraintes, politiques présentes sur les quatre tables et privilèges par opération — restent des prérequis à inspecter. Les requêtes ajoutées à `verify_reconcile.sql` ne sont que des contrôles post-migration et ne constituent pas une capture pré-migration.

## Comparaison avec les 12 migrations originales

La réconciliation condense les migrations suivantes dans l'ordre :

1. `20261122180000_preferences_invitations.sql` : préférences, invitations, helpers, capacité familiale et création de famille.
2. `20261122190000_notifications_and_automation.sql` : jetons push, tâches/récapitulatifs et premières fonctions de clôture.
3. `20261124190000_meal_wishes_thursday_close.sql` : `meal_wish` et première version jeudi 14 h.
4. `20261124195200_summary_recipes_and_shopping.sql` : retry des tâches, recettes et affectation des recettes aux repas.
5. `20261124210500_bind_invitation_email.sql` : invitation liée à une adresse e-mail.
6. `20261124214000_breakfast_meal_type.sql` : ajout du petit-déjeuner et trigger sur les recettes hebdomadaires.
7. `20261124214500_family_calendar.sql` : agenda, RLS, trigger et adhésion Realtime de l'agenda.
8. `20261124230000_family_recipe_cookbook.sql` : colonnes du livre de recettes et RPC `save_family_recipe` à 14 arguments.
9. `20261125213000_persistent_shopping_list.sql` : liste de courses persistante, RLS, grants et adhésion Realtime.
10. `20261129120000_friday_close_sunday_summary.sql` : version intermédiaire de clôture vendredi 21 h.
11. `20261129220000_thursday_close.sql` : état final de clôture jeudi 14 h Europe/Paris.
12. `20261203170000_harden_family_setup_and_invitations.sql` : rôle propriétaire/admin, capacité, invitations uniques et lecture de sa propre appartenance.

Les tables nouvelles de la réconciliation sont les dix objets métier de ces migrations. Avec les quatre fondations, le contrôle attend 14 tables. Les opérations sur les fondations sont limitées aux contrôles de colonnes, au remplacement de fonctions de sécurité, à l'activation idempotente de RLS sur `family_members`, à l'ajout d'une policy SELECT propre et à l'installation du trigger de capacité. Elles n'ajoutent ni ne retirent de colonne sur les quatre tables fondatrices et ne modifient pas leurs grants.

La migration couvre les états finaux attendus : trois repas, `meal_wish`, clôture jeudi 14 h, RPC recettes finale, invitations par e-mail et capacité de six membres. La règle vendredi 21 h de la migration 10 est remplacée par la version jeudi de la migration 11, conformément à la séquence originale.

## Sécurité, politiques, grants et données

### Fonctions

- `is_family_member`, `is_family_admin` et `is_own_family_member` sont remplacées en `SECURITY INVOKER`, avec `search_path=public`, conformément à la migration d'origine. Pour `is_own_family_member`, cela change l'état de production fourni (`SECURITY DEFINER`, chemin vide) ; c'est un changement de sécurité effectif, pas une simple absence de conflit.
- La policy ajoutée sur `family_members` permet à un utilisateur authentifié de lire sa propre ligne. Elle soutient les helpers invoker pour le compte courant. Les policies antérieures de cette table ne sont pas supprimées par ce script ; PostgreSQL combine les policies permissives en OR. Il faut donc lire toutes les policies préexistantes avant l'application et confirmer qu'aucune n'accorde une lecture plus large.
- Les routines `create_family`, `create_family_invitation`, `accept_family_invitation`, `enforce_family_capacity` et `validate_family_event` sont `SECURITY DEFINER`, avec chemin désormais épinglé à `pg_catalog, public, pg_temp`. Les références aux tables et fonctions Auth dans leur corps sont qualifiées par schéma.
- `create_family_invitation` diffère de la version invoker de la migration 5 : la réconciliation la passe en definer pour vérifier les membres déjà enregistrés dans `auth.users`. La fonction vérifie d'abord `auth.uid()` et `is_family_admin`; son exécuteur doit rester restreint à `authenticated`.
- La fonction de capacité vérifie que seul le propriétaire référencé par `families.owner_user_id` peut créer/promouvoir le membre admin. `create_family` assigne le propriétaire depuis `auth.uid()`, pas depuis une adresse e-mail.
- Les fonctions de fermeture restent invoker. `save_family_recipe` et `claim_weekly_summary_job` sont definer avec chemin `pg_catalog, public, pg_temp`, et les droits d'exécution sont respectivement réservés à `authenticated` et `service_role`.

La migration ne contient pas de trigger interdisant le changement de `families.owner_user_id`. Les policies existantes sur `families` n'étant pas dans l'inventaire, la protection de la propriété familiale ne peut pas être certifiée ici. Vérifier les droits UPDATE et policies de cette table avant l'application.

### RLS et privilèges

- Les tables métier nouvellement créées activent RLS et recréent les policies ciblées décrites dans les migrations.
- Les `REVOKE` et `GRANT` de tables portent uniquement sur les tables métier listées (recettes, ingrédients, recettes par semaine, agenda, courses), qui ne figurent pas dans l'inventaire actuel.
- Aucun `REVOKE`/`GRANT` de table ne cible `families`, `family_members`, `meal_responses` ou `weekly_menus`. Les privilèges effectifs `anon` des quatre tables restent donc inchangés par cette migration.
- Les RPC exposées ont des grants explicites. Le script de vérification emploie `has_function_privilege` par rôle afin de tenir compte des droits hérités et d'un éventuel grant à `PUBLIC`.
- Il ne faut pas conclure que les grants `anon` sont sûrs uniquement parce que les policies ciblent `authenticated` : conserver l'inventaire par opération et auditer les policies/grants ensemble. Aucun changement de grants sur les fondations n'est proposé.

### Contraintes, données et triggers

- Les contrôles préalables vérifient les colonnes utilisées sur `families`, `family_members`, `meal_responses` et `weekly_menus`, mais ne valident pas les types, clés primaires, clés étrangères ou contraintes existantes. `verify_reconcile.sql` affiche maintenant ces contraintes en lecture seule.
- La migration ne fait aucun `UPDATE`, `DELETE`, `TRUNCATE` ou `DROP TABLE`; les comptages existants ne sont pas modifiés par les instructions écrites.
- L'inventaire indique zéro trigger classique sur les tables publiques. La réconciliation installe cinq triggers applicatifs : capacité membre, clôture réponses, clôture menus, clôture recettes semaine et validation agenda. Les `DROP TRIGGER IF EXISTS` concernent uniquement ces noms de triggers relationnels avant leur recréation idempotente.

### Event triggers, extension et Realtime

- Aucune instruction `CREATE/DROP/ALTER EVENT TRIGGER`, ni accès à `pg_event_trigger`, n'existe dans la migration. Les event triggers internes Supabase sont un mécanisme distinct des triggers relationnels ci-dessus et ne sont ni supprimés ni remplacés. Le script de vérification les énumère sans les modifier ; comparer sa sortie à l'inventaire initial.
- La migration ne crée ni ne supprime d'extension. `gen_random_uuid()` est disponible nativement sur PostgreSQL 17 ; `pgcrypto` déjà installée ne crée donc pas de conflit. Le contrôle d'extension attend maintenant explicitement `pgcrypto`.
- Avant correction, la réconciliation n'ajoutait que `family_events` et `weekly_shopping_items`, alors que l'application souscrit aussi à `family_members`, `meal_responses` et `weekly_menus`. Comme aucune table publique n'est actuellement dans la publication, les abonnements de planning et de membres n'auraient pas fonctionné après cette migration. La migration locale ajoute maintenant les cinq tables requises, de façon idempotente, si `supabase_realtime` existe. Si la publication est absente, elle n'est pas créée : le script affiche une notice et l'application doit retomber sur ses rafraîchissements.

## Corrections locales et fichiers modifiés

- `supabase/migrations/20261204100000_reconcile_production.sql`
  - ajoute les trois tables fondatrices manquantes à la publication Realtime ;
  - épingle le `search_path` des routines SECURITY DEFINER à `pg_catalog` en tête et `pg_temp` en dernier ;
  - corrige l'en-tête, qui prétendait que les objets existants corrects ne seraient pas modifiés alors que les trois helpers existants sont remplacés.
- `supabase/verify_reconcile.sql`
  - corrige la lecture de `proconfig` ;
  - vérifie les grants d'exécution effectifs par rôle et par signature ;
  - attend les cinq tables Realtime et vérifie l'existence de la publication ;
  - inspecte les event triggers, `pgcrypto`, les contraintes des tables fondatrices et les privilèges effectifs des fondations en lecture seule.
- `docs/supabase-reconcile-audit-20261205.md` : présent rapport.

## Préconditions restantes avant toute exécution en production

1. Capturer les colonnes, types, PK/FK/contraintes, policies et grants exacts des quatre tables avant application ; comparer aux contrôles dans `verify_reconcile.sql`.
2. Vérifier en particulier que les policies existantes de `family_members` n'élargissent pas l'accès, que `families.owner_user_id` n'est pas modifiable de façon à contourner la règle admin, et que les comptes existants concordent avec leurs propriétaires. Cette migration ne corrige volontairement aucune ligne existante.
3. Vérifier l'owner des fonctions, les grants des helpers `is_*`, les signatures, et que `supabase_realtime` existe.
4. Réaliser sauvegarde restaurable et revue de sécurité des grants avant toute application.
5. L'Edge Function d'envoi d'invitation, ses secrets et la configuration Resend ne sont pas déployés/configurés par cette migration SQL.

Aucune de ces étapes n'autorise implicitement une migration distante ; ne pas exécuter SQL ni `db push` sans autorisation distincte.

## Validations de cette intervention

Tentatives réellement lancées depuis le workspace :

| Commande | Résultat |
|---|---|
| `npm test` | Non démarrée : le sandbox a refusé le lancement, accès réseau local vers le proxy désactivé. |
| `npx tsc --noEmit` | Non démarrée pour le même blocage. |
| `npx expo lint` | Non démarrée pour le même blocage. |

Aucune commande SQL, aucun test de production, aucun `db push` et aucun déploiement n'ont été exécutés. Le statut reste une revue statique locale ; les validations TypeScript/tests/lint doivent être relancées après activation de « local network access » dans les paramètres du sandbox.
