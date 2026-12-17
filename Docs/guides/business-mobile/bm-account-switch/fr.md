---
guideId: bm-account-switch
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

# Ajouter un produit, changer d’espace de travail ou se déconnecter

## 1. Résultat, public et issue

- **Pour qui:** Tout membre du personnel connecté.
- **Résultat:** Les comptes connectés sur ce téléphone sont ceux que vous voulez.

L’écran Plus liste chaque produit connecté sur ce téléphone. Ajoutez-en un, ouvrez Espaces de travail pour changer, ou déconnectez-vous d’un produit ou de tous.

## 2. Où commencer

- **Chemin:** **Plus** › **Comptes connectés**
- **Ouvrir directement:** `kiorly://me`
- **Sur téléphone:** Ce guide concerne l’application mobile. Pour les espaces Passport sur le web, voir le guide acc-workspace.

## 3. Avant de commencer

- Vous êtes connecté à au moins un produit (guide bm-sign-in).
- Avant de vous déconnecter, lisez l’avertissement sur les modifications non envoyées : se déconnecter supprime ce qui n’a pas atteint le serveur (guide bm-sync).

## 4. Étapes

1. Ouvrez **Plus**.
2. Touchez **Ajouter un autre produit**. _(Si vous voulez connecter un autre produit)_
3. Ouvrez **Espaces de travail**. _(Si vous voulez changer d’espace de travail)_
4. Touchez **Se déconnecter**. _(Si vous voulez vous déconnecter)_
5. Dans **Choisissez ce dont vous voulez vous déconnecter**, choisissez le produit dont vous voulez vous déconnecter, ou **Tout déconnecter** si vous en avez plusieurs. _(Si vous voulez vous déconnecter + plusieurs produits sont connectés)_
6. Dans la fenêtre de confirmation, sélectionnez **Se déconnecter**. _(Si vous voulez vous déconnecter)_

## 5. Si votre écran est différent

- **Un seul produit connecté ?** L’étape 5 ne s’applique pas ; la confirmation s’ouvre pour ce produit.
- **Enregistrer une autre entreprise ?** L’écran Espaces de travail affiche **L’enregistrement d’une autre activité se fait pour l’instant sur le web.** L’enregistrement se fait sur le web (guide prov-apply-setup).
- **Espaces Passport absents ?** Vous pouvez voir **Les espaces professionnel, hôpital et voyage ne sont pas disponibles dans cette version.** ou **Cette version n’a pas d’adresse de plateforme : les espaces professionnel, hôpital et voyage ne sont donc pas disponibles.** dans les versions sans ces espaces ; ce n’est pas une erreur de votre compte.

## 6. Ce que vous devez voir

Après le changement, l’application fonctionne comme l’espace choisi (**Connecté en tant que**). Après la déconnexion, vous revenez à la connexion et l’appareil cesse de recevoir les notifications de ce produit.

## 7. Corriger, annuler ou revenir en arrière

- Reconnectez-vous pour relier un produit (guide bm-sign-in).
- Annulez la feuille de déconnexion avec **Annuler** avant de confirmer.
- Les enregistrements non envoyés sont supprimés du téléphone à la déconnexion ; ils ne peuvent pas être restaurés.

## 8. Problèmes courants

- **Ce que vous voyez:** **{{count}} enregistrements n’ont pas encore atteint le serveur. La déconnexion les supprime de ce téléphone.**
  - **Raison probable:** Certaines modifications ne sont enregistrées que sur ce téléphone.
  - **Prochaine étape sûre:** Annulez, ouvrez Synchronisation et attendez leur envoi ou traitez-les d’abord (guide bm-sync).
- **Ce que vous voyez:** **Impossible de joindre le serveur. Vérifiez votre connexion.**
  - **Raison probable:** Pas de connexion.
  - **Prochaine étape sûre:** Reconnectez-vous et réessayez ; ne supposez pas que la déconnexion a atteint le serveur.

## 9. Voir aussi, FAQ et retours

- Se connecter (guide bm-sign-in).
- Appareils et sessions (guide bm-devices).

**Changer d’espace supprime-t-il mes données ?**

L’écran Espaces de travail indique que le changement efface ce qui était chargé pour l’espace précédent ; les données sur les serveurs du produit ne changent pas.

**Dernière vérification:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
