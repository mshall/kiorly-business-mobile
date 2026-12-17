---
guideId: bm-devices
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

# Voir vos appareils, en déconnecter un, activer le verrouillage et les notifications

## 1. Résultat, public et issue

- **Pour qui:** Tout membre du personnel ; propriétaires et administrateurs voient aussi les appareils de l’équipe.
- **Résultat:** Seuls les appareils de confiance restent connectés, l’application demande Face ID ou l’empreinte au retour, et les notifications sont activées ou non selon votre choix.

Utilisez Appareils et sessions pour retrouver un téléphone perdu ou ancien et le déconnecter à distance. Utilisez les commutateurs de verrouillage et de notification de l’écran Plus pour protéger ce téléphone.

## 2. Où commencer

- **Chemin:** **Plus** › **Appareils et sessions**
- **Ouvrir directement:** `kiorly://devices`
- **Sur téléphone:** Ce guide concerne l’application mobile. Les sessions de votre compte Passport sur le web sont dans le guide acc-sessions.

## 3. Avant de commencer

- Vous êtes connecté (guide bm-sign-in).
- Pour le verrouillage, le téléphone a Face ID ou une empreinte configurés. Sinon vous voyez **La biométrie n’est pas disponible sur cet appareil**
- Pour déconnecter un autre appareil, il est listé comme actif et n’est pas **Cet appareil**.

## 4. Étapes

1. Ouvrez **Plus**.
2. Ouvrez **Appareils et sessions**.
3. Touchez **Déconnecter cet appareil**. _(Si un autre appareil actif est listé)_
4. Dans la fenêtre de confirmation, sélectionnez **Déconnecter cet appareil**. _(Si un autre appareil actif est listé)_
5. Touchez **Verrouillage biométrique de l’application** pour le mettre sur activé. _(Si la biométrie est disponible sur ce téléphone)_
6. Dans **Verrouiller après**, choisissez **Immédiatement**, 30 s ou 300 s. _(Si la biométrie est disponible sur ce téléphone + le verrouillage est activé)_
7. Touchez **Notifications push** pour le mettre sur activé. _(Si les notifications ne sont pas bloquées dans les réglages système)_
8. Touchez **Ouvrir les paramètres du système**. _(Si vous voyez **Bloquées dans les paramètres du système**)_

## 5. Si votre écran est différent

- **Seul cet appareil est listé ?** Les étapes 3 et 4 ne s’appliquent pas ; il affiche **Cet appareil** sans bouton de déconnexion.
- **Pas de biométrie ?** Les étapes 5 et 6 ne s’appliquent pas ; le commutateur est désactivé et indique **La biométrie n’est pas disponible sur cet appareil**
- **Notifications bloquées dans les réglages système ?** L’étape 7 ne s’applique pas ; utilisez l’étape 8 pour ouvrir les réglages du téléphone et les autoriser.
- **Notifications non prises en charge ?** Vous voyez **Non disponibles sur cet appareil** Les étapes 7 et 8 ne s’appliquent pas.

## 6. Ce que vous devez voir

Après la déconnexion d’un appareil, vous voyez **Déconnecté** et son statut change. La ligne de verrouillage affiche le commutateur activé et celle des notifications indique **Activées : alertes critiques, ordonnances et événements de laboratoire**.

## 7. Corriger, annuler ou revenir en arrière

- Un appareil déconnecté doit se reconnecter avec sa propre méthode.
- Désactivez le verrouillage ou les notifications avec le même commutateur.
- Appareils et notifications sont propres à chaque produit : vérifiez chaque produit connecté.

## 8. Problèmes courants

- **Ce que vous voyez:** **Une erreur s’est produite**
  - **Raison probable:** Le serveur n’a pas accepté la déconnexion.
  - **Prochaine étape sûre:** Réessayez une fois. Si cela échoue encore, changez votre mode de connexion (guide acc-passkey) et demandez au propriétaire de revoir les accès ; ne supposez pas que l’appareil est déconnecté.
- **Ce que vous voyez:** **Aucun appareil enregistré**
  - **Raison probable:** Aucun appareil enregistré pour ce produit.
  - **Prochaine étape sûre:** Rien à faire ; l’enregistrement des notifications se fait après la connexion.
- **Ce que vous voyez:** **La biométrie n’est pas disponible sur cet appareil**
  - **Raison probable:** Aucun Face ID ni empreinte n’est configuré sur ce téléphone.
  - **Prochaine étape sûre:** Configurez-en un dans les réglages du téléphone puis revenez.

## 9. Voir aussi, FAQ et retours

- Se déconnecter ou changer d’espace (guide bm-account-switch).
- Sessions sur le web (guide acc-sessions).

**Déconnecter un appareil efface-t-il son travail non envoyé ?**

Les enregistrements non envoyés sur cet appareil sont perdus à la déconnexion ; demandez si possible à la personne de synchroniser d’abord.

**Dernière vérification:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
