---
guideId: bm-desk-pay
locale: fr
dir: ltr
product: kiorly-for-business-mobile
area: business-mobile
device: mobile
riskTier: critical
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-business-mobile@76f47a2
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED
---

# Encaisser un paiement à l’accueil (si activé)

## 1. Résultat, public et issue

- **Pour qui:** Personnel d’accueil de Radiologie ou Dentaire lorsque le paiement en ligne est activé.
- **Résultat:** Le paiement affiche Payé, soit grâce à la confirmation de la passerelle (en ligne), soit parce que vous avez enregistré des espèces reçues.

Montrez au patient un lien de paiement et un QR, ou enregistrez les espèces. Un paiement en ligne n’est marqué payé que lorsque la passerelle de paiement le confirme ; ouvrir le lien n’est pas payer.

## 2. Où commencer

- **Chemin:** **Payment** (libellé anglais, non traduit dans le produit)
- **Ouvrir directement:** `none (opened from a booking or invoice)`
- **Sur téléphone:** Ce guide concerne l’application mobile et exige une connexion. Rien n’est mis en file hors ligne.

## 3. Avant de commencer

- Ouvrez Encaisser un paiement depuis une réservation ou une facture. Sinon vous voyez **Open this screen from a booking or an invoice.** (libellé anglais, non traduit dans le produit)
- Le produit a le paiement en ligne activé. Si vous voyez **Online payment is not switched on for your organisation. Record cash instead.** (libellé anglais, non traduit dans le produit), il est désactivé pour votre établissement ; demandez au propriétaire.
- Vous êtes en ligne.

## 4. Étapes

1. Ouvrez **Payment** (libellé anglais, non traduit dans le produit).
2. Dans **Deposit** (libellé anglais, non traduit dans le produit), choisissez le type de montant pour un acompte. _(Si vous encaissez en ligne + vous prenez un acompte et non le montant total)_
3. Touchez **Create payment link and QR** (libellé anglais, non traduit dans le produit). _(Si vous encaissez en ligne)_
4. Touchez **Check status** (libellé anglais, non traduit dans le produit). _(Si vous encaissez en ligne)_
5. Dans **Amount received in cash** (libellé anglais, non traduit dans le produit), saisissez le montant d’espèces réellement reçu. _(Si le patient paie en espèces)_
6. Touchez **Record cash** (libellé anglais, non traduit dans le produit). _(Si le patient paie en espèces)_

## 5. Si votre écran est différent

- **En ligne ou espèces ?** En ligne : étape 2 ou 3 (une seule), puis 4 et 5. Espèces : étapes 6 et 7. Ne faites pas les deux pour le même solde.
- **Total ou acompte ?** Étape 2 pour tout le solde, étape 3 pour un acompte.

## 6. Ce que vous devez voir

En ligne : la ligne du paiement affiche **Paid** (libellé anglais, non traduit dans le produit) après confirmation de la passerelle. Espèces : vous voyez **Cash recorded** (libellé anglais, non traduit dans le produit).

## 7. Corriger, annuler ou revenir en arrière

- Il n’y a pas d’annulation de lien de paiement dans l’application. Un remboursement apparaît sur le paiement comme **in progress** (libellé anglais, non traduit dans le produit) ou **done** (libellé anglais, non traduit dans le produit) lorsque le produit l’effectue ; les remboursements ne se lancent pas depuis cet écran.
- Mauvais montant en espèces : prévenez le propriétaire ; l’écran ne permet pas de modifier un montant enregistré.

## 8. Problèmes courants

- **Ce que vous voyez:** **Waiting for the patient** (libellé anglais, non traduit dans le produit)
  - **Raison probable:** Le patient n’a pas payé ou la passerelle n’a pas encore confirmé.
  - **Prochaine étape sûre:** Touchez **Check status** (libellé anglais, non traduit dans le produit) après une minute. Ne créez pas un autre lien et ne prenez pas d’espèces tant que le statut n’est pas clair ; redemander peut débiter deux fois.
- **Ce que vous voyez:** **Not paid** (libellé anglais, non traduit dans le produit)
  - **Raison probable:** Le paiement n’a pas abouti.
  - **Prochaine étape sûre:** Demandez au patient de réessayer avec le même lien s’il est encore valide ; vérifiez le statut avant tout.
- **Ce que vous voyez:** **You are offline. Payment actions are never saved for later: nothing will be sent.** (libellé anglais, non traduit dans le produit)
  - **Raison probable:** Vous êtes hors ligne ; rien n’est mis en file.
  - **Prochaine étape sûre:** Reconnectez-vous, puis vérifiez le statut avant de répéter quoi que ce soit.

## 9. Voir aussi, FAQ et retours

- Synchronisation (guide bm-sync).

**Le patient dit avoir payé mais cela affiche en attente.**

Seule la confirmation de la passerelle marque payé. Revérifiez le statut ; s’il reste en attente, prévenez le propriétaire et n’encaissez pas une seconde fois.

**Dernière vérification:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
