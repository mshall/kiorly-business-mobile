---
guideId: bm-sign-in
locale: fr
dir: ltr
product: kiorly-for-business-mobile
area: business-mobile
device: mobile
riskTier: high
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-business-mobile@76f47a2
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED
---

# Se connecter à un produit dans l’application Kiorly for Business

## 1. Résultat, public et issue

- **Pour qui:** Personnel d’un cabinet, d’une équipe infirmière, d’une pharmacie, d’un laboratoire, d’un centre d’imagerie ou d’un cabinet dentaire.
- **Résultat:** Vous êtes connecté au produit choisi et arrivez sur l’accueil (ou sur l’écran de formule si votre formule n’inclut pas l’application).

Choisissez le produit où vous travaillez, puis connectez-vous avec Kiorly Passport (numéro mobile vérifié) ou avec le mot de passe du produit.

## 2. Où commencer

- **Chemin:** **Se connecter**
- **Ouvrir directement:** `kiorly://sign-in`
- **Sur téléphone:** Ce guide concerne l’application mobile. Sur ordinateur, utilisez le produit sur le web.

## 3. Avant de commencer

- Votre propriétaire vous a ajouté comme membre du personnel du produit. Pour Passport, il a lié votre numéro mobile vérifié à votre compte.
- Vous savez quel produit vous utilisez. Les infirmiers se connectent avec leur compte Kiorly Clinic et arrivent sur les visites à domicile du jour.
- La connexion par mot de passe peut aussi demander le code de l’organisation, selon le produit.

## 4. Étapes

1. Ouvrez **Se connecter**.
2. Dans **Choisissez votre produit de travail**, choisissez le produit où vous travaillez, dans la grille.
3. Dans **Méthode de connexion**, choisissez **Kiorly Passport** ou **Mot de passe**. _(Si l’application propose les deux méthodes)_
4. Touchez **Se connecter avec Kiorly Passport**. _(Si la méthode est Kiorly Passport)_
5. Dans **E-mail**, saisissez votre e-mail professionnel. _(Si la méthode est Mot de passe)_
6. Dans **Mot de passe**, saisissez le mot de passe du produit. _(Si la méthode est Mot de passe)_
7. Touchez **Se connecter**. _(Si la méthode est Mot de passe)_
8. Dans **Code de vérification**, saisissez le code de vérification de votre application d’authentification. _(Si la méthode est Mot de passe + l’application demande un code de vérification)_

## 5. Si votre écran est différent

- **Méthode Passport ?** Faites l’étape 4 ; le navigateur ouvre Kiorly Passport puis revient. Les étapes 5 à 8 ne s’appliquent pas.
- **Méthode mot de passe ?** Faites les étapes 5 à 7 ; l’étape 4 ne s’applique pas. L’étape 8 n’apparaît que si un code est demandé.
- **Lié à plusieurs établissements ?** Vous voyez **Choisir le cabinet** Choisissez où vous connecter maintenant.
- **Une seule méthode affichée ?** L’étape 3 ne s’applique pas.

## 6. Ce que vous devez voir

Vous arrivez sur l’accueil. Si vous rouvrez la connexion, le produit affiche **Connecté**.

## 7. Corriger, annuler ou revenir en arrière

- Pour vous déconnecter, voir le guide bm-account-switch.
- Si le navigateur s’est fermé avant le retour de Passport, vous voyez **La connexion n’a pas abouti** Choisissez **Réessayer** ou **Choisir un autre produit**.

## 8. Problèmes courants

- **Ce que vous voyez:** **Ce Kiorly Passport n’est pas relié à un compte de membre de l’équipe {{product}}. Demandez à votre propriétaire d’ajouter votre numéro de téléphone vérifié.**
  - **Raison probable:** Ce Passport n’est pas lié à un compte du personnel pour ce produit.
  - **Prochaine étape sûre:** Demandez à votre propriétaire d’ajouter votre numéro mobile vérifié. Ne créez pas un second compte.
- **Ce que vous voyez:** **E-mail ou mot de passe incorrect**
  - **Raison probable:** L’e-mail ou le mot de passe est incorrect.
  - **Prochaine étape sûre:** Saisissez-les à nouveau avec soin. Si cela se répète, demandez au propriétaire de réinitialiser votre accès ; n’essayez pas au hasard.
- **Ce que vous voyez:** **Impossible de joindre le serveur. Vérifiez votre connexion.**
  - **Raison probable:** Pas de connexion au serveur.
  - **Prochaine étape sûre:** Vérifiez votre connexion et réessayez.
- **Ce que vous voyez:** **{{product}} n’accepte pas encore la connexion avec Kiorly Passport. Utilisez l’identifiant de votre produit.**
  - **Raison probable:** Ce produit n’accepte pas encore Passport.
  - **Prochaine étape sûre:** Utilisez la méthode Mot de passe.

## 9. Voir aussi, FAQ et retours

- Changer de compte ou se déconnecter (guide bm-account-switch).

**Puis-je être connecté à deux produits ?**

Oui. Utilisez **Ajouter un autre produit** sur l’écran Plus pour connecter un autre produit.

**Dernière vérification:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
