# Audit du parcours utilisateur — 1er décembre 2026

## Portée et limites

Cet audit reprend les constats du plan [sync-plan-20261130.md](./sync-plan-20261130.md), examine le code local du parcours d'authentification, des routes et des modules principaux, et consulte l'URL publique. Il n'a pas modifié `.env`, Supabase, ses données ou ses migrations. Aucun déploiement n'a été effectué.

### Mise à jour — reprise sur les invitations

Le parcours d'invitation a été corrigé localement depuis la première version de ce rapport. Les liens ne sont extraits que depuis la route `/invite`; une erreur du RPC n'est plus ignorée et le jeton reste disponible pour réessayer, y compris si sa première sauvegarde locale échoue. Les erreurs restent visibles après connexion, même lorsqu'un membre est déjà chargé. Le nettoyage local intervient seulement après acceptation ; si `removeItem` échoue, le code tente de vider la valeur, et un échec total est distingué d'un échec du RPC. Une invitation déjà acceptée n'est donc pas présentée comme refusée à cause d'un échec de chargement ultérieur.

Les nouveaux tests d'invitation sont présents, mais n'ont pas pu être exécutés pour le blocage d'environnement décrit ci-dessous. Le nombre de tests passés n'est donc pas établi.

### Mise à jour locale — création de famille et invitations (3 décembre 2026)

Le formulaire vérifie la session active, appelle le RPC de création, vérifie que le membre retourné appartient à l'utilisateur authentifié et exige le rôle `admin` avant d'afficher la famille. Les erreurs sont affichées directement dans l'écran, y compris les RPC absents (`PGRST202`), sans dépendre d'une alerte native qui peut ne pas être visible dans le Web. Le SQL existant attribue `owner_user_id = auth.uid()` et crée l'adhésion initiale en `admin`; la migration locale du 3 décembre ajoute une règle RLS de lecture de sa propre adhésion, des protections sur le rôle administrateur et une sérialisation contre les adhésions doubles.

Le bouton d'invitation appelle désormais une Edge Function qui vérifie le JWT et le rôle administrateur côté serveur puis transmet le lien à Resend. Le code local ne passe pas par Supabase Auth pour envoyer cet e-mail. L'état distant de la fonction et la configuration réelle des secrets n'ont pas été consultés. Le déploiement de la fonction et l'application de la migration restent nécessaires avant que ces changements soient disponibles sur le site.

`npm test`, `npx tsc --noEmit`, `npx expo lint` et `npx expo export --platform web` ont été retentés le 3 décembre ; le sandbox a refusé le démarrage des processus parce que l'accès réseau local vers le proxy est désactivé. Les nouveaux tests unitaires sont donc ajoutés mais non exécutés. Aucun parcours réel de création ou d'envoi n'a été déclaré réussi.

La consultation de `https://repasensemble.expo.app` a retourné uniquement « Chargement… ». Elle ne permet pas de confirmer le rendu final, les interactions, le responsive desktop/mobile ou la disponibilité des routes profondes.

Les commandes `npm test`, `npx tsc --noEmit`, `npx expo lint`, `npx expo export --platform web` et `git status --short` ont été tentées. Aucune n'a démarré : le sandbox a refusé le lancement car l'accès réseau local nécessaire au proxy est désactivé. Il s'agit d'un blocage d'environnement, pas d'une erreur rapportée par ces outils. Il faut réactiver l'accès réseau local dans les paramètres du sandbox, puis relancer les commandes. Les résultats précédemment communiqués dans la conversation ne remplacent pas une validation de cet état courant.

Les affirmations d'état Supabase ci-dessous reprises du plan antérieur (historique de migrations, tables, lignes, RLS et RPC) ne sont pas re-sondées dans cet audit. Elles sont indiquées comme dépendances à confirmer.

## Parcours reconstitué

### 1. Première ouverture et navigation

- `src/app/_layout.tsx` restaure la session avec `supabase.auth.getSession()`, vérifie l'utilisateur, charge son appartenance familiale et choisit entre l'écran d'authentification, la création de famille et les onglets.
- `src/app/index.tsx` réexporte le planning. `src/components/app-tabs.tsx` expose Planning, Famille, Calendrier et Historique.
- Les pages complémentaires sont accessibles via les boutons du planning et des autres pages.
- Le layout remplace le contenu par l'écran de connexion ou de création de famille si le membre n'est pas chargé. C'est une protection UI observable dans le code ; le contrôle de sécurité réel dépend des politiques RLS Supabase.
- L'accès direct, le rafraîchissement, le bouton précédent, l'affichage mobile et desktop n'ont pas pu être testés dans un navigateur. L'URL publique n'a pas fourni un rendu exploitable par la consultation web.

**Statut : NON TESTABLE** en réel. Le parcours et les gardes d'affichage existent dans le code, mais ni le site ni la protection serveur n'ont été exercés.

### 2. Création d'un compte

- Le formulaire propose prénom, e-mail et mot de passe ; validation locale : champs requis et minimum de six caractères.
- `signUpForManualLogin()` appelle `signUp()`. Si Supabase retourne une session, le code appelle `signOut()` avant de conclure l'inscription ; sans session, il garde l'étape de confirmation e-mail.
- Le code de `consumeSignupSignInEvent()` intercepte un premier `SIGNED_IN` lorsque `signupSessionPending.current` est vrai, remet ce verrou à faux et ne consomme pas un deuxième `SIGNED_IN`. Le `finally` de `_layout.tsx` remet également le verrou à faux.
- Après le succès sans confirmation requise, l'écran passe au mode connexion, garde l'e-mail saisi et vide le mot de passe. Les événements d'inscription confirmée sont traités à part.
- Le test unitaire correspondant existe dans `src/lib/auth-session.test.ts`, mais la suite n'a pas pu être exécutée pour cet audit. Aucune création de compte Supabase réelle n'a été faite.

**Statut : À SURVEILLER.** Le flux attendu est présent dans le code, mais l'absence de session après inscription et le retour effectif à la connexion restent à confirmer par un test Supabase réel. Aucun élément de cet audit ne reproduit une redirection actuelle vers « Créer ta famille » après inscription.

### 3. Connexion, déconnexion et session

- La connexion utilise `signInWithPassword()`, vérifie l'utilisateur confirmé, puis cherche son membre familial.
- Un compte sans membre associé est dirigé vers « Créer ta famille » ; un membre chargé voit les onglets.
- La restauration de session est faite à l'initialisation. Les changements `SIGNED_IN`, `SIGNED_OUT` et `USER_UPDATED` sont observés par `onAuthStateChange`.
- La déconnexion appelle le vrai `supabase.auth.signOut()` dans le profil et l'écran Famille. L'événement de déconnexion vide l'état local et redirige vers `/`.
- Les identifiants invalides, l'expiration de session, les redirections après rafraîchissement et le bouton précédent n'ont pas été exercés. La vérification de pages privées dans le layout ne constitue pas un substitut à des tests RLS.

**Statut : NON TESTABLE** sur des comptes réels ; les chemins correspondants sont présents localement.

### 4. Famille et invitations

- La création de famille passe par le RPC `create_family`, puis recharge le membre administrateur.
- La page Famille liste les membres, écoute Realtime et réserve le retrait de membres aux administrateurs.
- La page Invitations est réservée à l'administrateur dans l'interface. Elle appelle désormais l'Edge Function d'envoi par e-mail, liste les invitations et permet de copier/révoquer les liens ; les droits doivent aussi être actifs côté Supabase.
- Le lien `/invite` stocke localement un jeton si l'utilisateur n'est pas connecté ; après connexion, le layout appelle `accept_family_invitation`, recharge le membre et signale les erreurs au lieu de les ignorer. Les erreurs RPC gardent le jeton et proposent une nouvelle tentative.
- Le parseur ignore maintenant les paramètres `token` sur les autres routes et couvre les URL Web, natives et Expo `--/invite`.
- Si l'acceptation a réussi mais que le stockage local ne peut pas être nettoyé, le message précise que l'utilisateur a rejoint la famille et le bouton réessaie le nettoyage au lieu de rejouer le RPC. La page explicite différencie aussi l'acceptation réussie d'un échec ultérieur de chargement du membre.
- Les règles de capacité et de validité dépendent du SQL et des RPC distants. Le rapport antérieur mentionne une limite de six membres au total, mais cela n'a pas été vérifié à nouveau.

**Statut : À SURVEILLER** côté code local : les tests unitaires sont ajoutés mais bloqués avant exécution. **BLOQUANTE** pour une ouverture multi-familles tant que les migrations, les RPC et les politiques réelles ne sont pas déployés et testés. Les cas distants lien expiré, révoqué, déjà utilisé et utilisateur déjà membre restent à tester.

### 5. Sondage hebdomadaire

- `src/app/planning.tsx` charge les réponses et menus de la semaine, utilise les trois repas déclarés dans `src/lib/meals.ts`, propose présence/absence/incertitude, invités et souhaits, sauvegarde les réponses par upsert et écoute Realtime.
- L'interface et `src/lib/week.ts` appliquent localement la clôture jeudi à 14 h en `Europe/Paris`; l'interface se rafraîchit périodiquement et protège les écritures et suppressions. Les tests de fuseau hiver/été sont présents dans `src/lib/week.test.ts`.
- La migration `20261129220000_thursday_close.sql` définit une protection serveur pour les modifications et suppressions de réponses et menus après cette échéance. Elle n'a pas été appliquée dans cette mission ; le contrôle côté client seul peut être contourné.
- Il n'y a pas eu de test d'enregistrement, de concurrence multi-membre ou d'heure réelle au changement d'heure.

**Statut : À SURVEILLER** côté code local ; **BLOQUANTE** côté serveur tant que le trigger de clôture n'est pas installé et vérifié.

### 6. Modules familiaux

| Fonctionnalité | Parcours constaté dans le code | Statut |
|---|---|---|
| Calendrier | Lecture par famille, vues mois/semaine, création/modification/suppression, participants et écoute Realtime. Le champ `reminder_minutes` est enregistré. | **NON TESTABLE** : migration et synchronisation non vérifiées ; aucun envoi/planificateur de rappel n'a été confirmé. |
| Recettes | Les membres peuvent proposer une recette via RPC ; l'administrateur peut valider, éditer, supprimer et affecter aux repas. Les recettes non vérifiées sont exclues des courses. | **BLOQUANTE** pour usage réel sans les tables/RPC du schéma correspondant ; aucun parcours multi-compte testé. |
| Liste de courses | Les réponses, menus, recettes vérifiées et ingrédients servent au calcul ; la migration locale fournit une table d'état partagé, les coches, la modification et les ajouts manuels. Les abonnements Realtime sont prévus. | **BLOQUANTE** en production tant que `weekly_shopping_items` n'est pas présent ; aucune écriture ni synchronisation réelle testée. |
| Préférences et allergies | Un membre peut charger/enregistrer ses préférences, allergies, aliments évités, restrictions et notes. Le planning admin affiche le résumé familial. | **BLOQUANTE** tant que `food_preferences` et les RLS correspondantes ne sont pas confirmées. |
| Historique | Lecture des anciennes réponses et menus, agrégation par semaine. | **NON TESTABLE** : dépend des données et permissions Supabase ; aucune donnée d'historique réelle vérifiée. |
| Notifications | Enregistrement du jeton Expo sur appareil physique ; le code du récapitulatif Edge Function prévoit un push hebdomadaire. | **BLOQUANTE** pour annoncer des notifications opérationnelles : APNs, jetons, configuration, migration, fonction et livraison réelle non vérifiés. Les erreurs d'enregistrement du jeton sont actuellement ignorées par des `catch` dans le chargement du membre. |
| Rappels d'événements | Le calendrier persiste le délai de rappel dans la ligne d'événement ; aucun déclenchement de notification d'événement n'a été confirmé dans les pages examinées. | **BLOQUANTE** pour la promesse de rappels. |

### 7. Compte, récupération et suppression

- Le profil montre le prénom, le rôle et l'identifiant membre ; aucune édition du prénom ou du rôle n'est exposée dans l'écran consulté. Le changement de mot de passe passe par le parcours de récupération.
- La récupération construit une redirection vers le domaine courant sur Web, parse les paramètres de callback et le fragment, établit une session, puis appelle `updateUser({ password })`. Elle propose un retour à la connexion et gère le lien invalide/expiré.
- La durée de 24 h ne peut pas être garantie par le code client : elle dépend du réglage OTP/Email dans Supabase Auth. Ce réglage distant n'a pas été lu ou modifié. Il faut le confirmer dans le Dashboard et effectuer un vrai test e-mail.
- La suppression appelle la fonction Edge `delete-account`. Le code de la fonction empêche l'auto-suppression d'un administrateur et retire l'appartenance avant de supprimer l'utilisateur Auth. Si la suppression Auth échoue après le retrait, l'opération est partielle ; le code le signale mais n'est pas transactionnel.
- Aucune récupération réelle, modification de mot de passe, suppression ou confirmation d'e-mail n'a été testée.

**Statut : NON TESTABLE** pour le fonctionnement distant ; la durée de validité e-mail et la suppression sont des points **À SURVEILLER** avant ouverture.

### 8. Erreurs réseau et cohérence

- Les principales écritures du planning, du calendrier, des recettes et des préférences affichent une erreur à l'utilisateur ou proposent une nouvelle tentative.
- Certaines opérations de chargement initial utilisent des alertes génériques ; la disponibilité dépend du schéma Supabase et des permissions.
- Le formulaire de création familiale avertit qu'une erreur ne garantit pas que la création n'a pas eu lieu et recommande de vérifier avant de réessayer, ce qui réduit le risque de doublon.
- Aucun mode hors-ligne/synchronisation différée n'a été confirmé.
- Les comportements avec perte réseau, erreurs RLS, session révoquée et retry n'ont pas été simulés.

**Statut : À SURVEILLER.**

## Corrections réalisées pendant la reprise

- `src/app/_layout.tsx` : correction de l'imbrication de `retryPendingInvitation`; erreurs d'acceptation visibles dans les parcours restauration, lien profond et connexion ; nouvelle tentative selon l'étape réellement échouée, y compris le nettoyage local après acceptation ; jeton conservé en mémoire si son premier enregistrement échoue ; état d'erreur nettoyé à la déconnexion.
- `src/lib/family-invitation.ts` : extraction du jeton limitée aux routes d'invitation ; acceptation contrôlée ; suppression après succès seulement ; solution de repli au nettoyage local et erreur typée si ce nettoyage échoue malgré tout.
- `src/lib/family-invitation.test.ts` : tests de liens Web/native/Expo, routes non-invitation, erreurs RPC, jeton conservé après échec, nettoyage de repli, distinction acceptation/nettoyage et protection contre la suppression d'un jeton remplacé.
- `src/app/invite.tsx` : nettoyage sûr du jeton et message fidèle si le RPC a réussi mais que le chargement du membre échoue.
- `docs/audit-parcours-utilisateur-20261201.md` : mise à jour de cet état d'audit.

Aucun statut Git courant n'a pu être relevé ; `git status --short` n'a pas démarré dans le sandbox.

## Résultats des commandes demandées

| Commande | Résultat dans cette mission |
|---|---|
| `npm test` | **Tentée, non démarrée** : le sandbox refuse le lancement, accès réseau local vers le proxy désactivé. Aucun résultat Vitest. |
| `npx tsc --noEmit` | **Tentée, non démarrée** : même blocage du sandbox. |
| `npx expo lint` | **Tentée, non démarrée** : même blocage du sandbox. |
| `npx expo export --platform web` | **Tentée, non démarrée** : même blocage du sandbox. Aucun export n'a été généré. |
| Consultation de `https://repasensemble.expo.app` | **Non concluante** : contenu retourné « Chargement… », sans interaction navigateur. |
| Parcours Supabase réel | **Non exécuté** : aucun compte, donnée, paramètre ou service distant n'a été modifié. |

## Problèmes restants — priorité

### P0 — Bloquants avant une ouverture publique

1. Activer « local network access » dans les paramètres du sandbox, puis relancer Vitest, TypeScript, lint et l'export Web. Si la politique gérée désactive ce réglage, demander à l'administrateur de l'activer ; aucune commande de contournement n'a été utilisée.
2. Confirmer l'état du projet Supabase en lecture seule et comparer les quatre tables fondatrices, leurs colonnes, leurs RPC et leurs RLS. Le rapport antérieur n'est pas une confirmation actuelle.
3. Après sauvegarde et autorisation distincte, appliquer puis vérifier les migrations nécessaires. Sans elles, invitations, préférences, recettes, calendrier et liste persistante peuvent échouer.
4. Tester avec deux familles distinctes que les RLS isolent effectivement toutes les données et RPC.
5. Vérifier la clôture côté serveur jeudi 14 h Paris, pas seulement la garde UI.
6. Vérifier la configuration Auth des liens et leur validité 24 h, puis réaliser un parcours complet de récupération.

### P1 — Avant d'inviter des familles

1. Tester création de compte, session automatique, retour connexion, connexion manuelle, confirmation e-mail, déconnexion et session restaurée.
2. Tester sur Supabase les invitations valides, expirées, révoquées, déjà utilisées, utilisateurs déjà membres et erreurs après connexion ; les tests locaux couvrent le traitement et la visibilité, mais aucun RPC réel n'a été appelé.
3. Tester le planning et ses réponses synchronisées sur plusieurs appareils.
4. Tester la liste de courses persistante, les coches, modifications et ajouts d'un second membre.
5. Confirmer la livraison d'e-mails récapitulatifs et l'idempotence de bout en bout.
6. Vérifier la suppression d'un compte membre et définir la procédure en cas d'échec partiel ; tester les protections admin.

### P2 — Fiabilisation des fonctions secondaires promises

1. Implémenter et tester les rappels du calendrier ; le stockage de `reminder_minutes` ne prouve pas une notification.
2. Tester les notifications iPhone réelles et rendre les erreurs de jeton visibles ou diagnostiquables plutôt que silencieuses.
3. Tester les routes web directes, rafraîchissements, bouton précédent et rendu responsive sur navigateurs desktop et mobile.

## Conclusion

Le code présente un parcours d'authentification, de création de famille et plusieurs modules métier, avec une clôture UI locale alignée sur jeudi 14 h et des contrôles unitaires existants. Cela ne permet pas de qualifier l'application de prête pour plusieurs familles : la base distante, ses politiques, l'envoi e-mail, les notifications, les parcours multi-comptes et le site public n'ont pas été validés en réel dans cet audit.

Aucune opération Supabase ou publication n'a été effectuée.
