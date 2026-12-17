---
guideId: bm-sync
locale: fr
dir: ltr
product: kiorly-for-business-mobile
area: business-mobile
device: mobile
riskTier: high
status: [MACHINE_DRAFT]
sourceVersion: kiorly-business-mobile@76f47a2
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED
---

# Vérifier ce qui attend la synchronisation et résoudre un conflit

## 1. Résultat, public et issue

- **Pour qui:** Tout membre du personnel.
- **Résultat:** Chaque modification faite hors ligne a atteint le serveur, ou vous avez choisi quoi faire de celles qui n’ont pas pu partir.

Les modifications faites sans connexion sont enregistrées sur le téléphone puis envoyées. Utilisez Synchronisation et hors ligne pour voir la file et traiter un enregistrement modifié par quelqu’un d’autre.

## 2. Où commencer

- **Chemin:** **Plus** › **Synchronisation et hors ligne**
- **Ouvrir directement:** `kiorly://sync`
- **Sur téléphone:** Ce guide concerne l’application mobile.

## 3. Avant de commencer

- Vous êtes connecté (guide bm-sign-in).
- Ne vous déconnectez pas et ne changez pas d’espace tant que des modifications attendent (guide bm-account-switch).

## 4. Étapes

1. Ouvrez **Plus**.
2. Ouvrez **Synchronisation et hors ligne**.
3. Touchez **Synchroniser maintenant**. _(Si l’écran affiche **En ligne**)_
4. Touchez **Conserver ma modification**. _(Si un enregistrement affiche **Cet enregistrement a changé sur le serveur**)_
5. Touchez **Réessayer**. _(Si une modification affiche **Échec**)_

## 5. Si votre écran est différent

- **Hors ligne ?** Vous voyez **Vous êtes hors ligne. Les modifications sont enregistrées sur cet appareil.** L’étape 3 ne s’applique pas ; reconnectez-vous d’abord.
- **Conflit ?** Lisez **Copie du serveur** et **Ma modification**, puis faites l’étape 4 pour garder la vôtre ou l’étape 5 pour l’abandonner. Choisissez l’une des deux.
- **Échec ?** Faites l’étape 6.

## 6. Ce que vous devez voir

L’écran affiche **Tout est synchronisé** ou **Rien n’attend d’être synchronisé** quand plus rien n’attend.

## 7. Corriger, annuler ou revenir en arrière

- Abandonner ne retire que votre modification ; la copie du serveur reste.
- Garder ma modification remplace la copie du serveur par la vôtre après examen. Vérifiez d’abord avec votre collègue si l’enregistrement est clinique.

## 8. Problèmes courants

- **Ce que vous voyez:** **{{count}} échecs**
  - **Raison probable:** Le serveur a refusé ou n’a pas pu prendre la modification.
  - **Prochaine étape sûre:** Utilisez Réessayer une fois ; en cas d’échec, laissez la modification dans la file et prévenez votre propriétaire. Ne ressaisissez pas l’enregistrement : il pourrait être dupliqué.

## 9. Voir aussi, FAQ et retours

- Avertissement de déconnexion (guide bm-account-switch).

**Le travail hors ligne est-il sûr ?**

Il reste sur ce téléphone jusqu’à l’envoi. Se déconnecter supprime ce qui n’est pas envoyé.

**Dernière vérification:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Statut du contenu:** MACHINE_DRAFT  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
