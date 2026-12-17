---
guideId: bm-desk-pay
locale: es
dir: ltr
product: kiorly-for-business-mobile
area: business-mobile
device: mobile
riskTier: critical
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-business-mobile@76f47a2
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED
---

# Cobrar un pago en recepción (donde esté activado)

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Personal de recepción de Radiología o Dental donde el pago en línea está activado.
- **Resultado:** El pago aparece como Pagado, por la confirmación de la pasarela (en línea) o porque registró el efectivo recibido.

Muestre al paciente un enlace de pago y un QR, o registre el efectivo. El pago en línea se marca como pagado solo cuando la pasarela de pago lo confirma; abrir el enlace no es pagar.

## 2. Dónde empezar

- **Ruta:** **Payment** (etiqueta en inglés, aún sin traducir en el producto)
- **Abrir directamente:** `none (opened from a booking or invoice)`
- **En el teléfono:** Esta guía es para la aplicación del teléfono y requiere conexión. Nada se pone en cola sin conexión.

## 3. Antes de empezar

- Abra Cobrar pago desde una reserva o una factura. Si no, verá **Open this screen from a booking or an invoice.** (etiqueta en inglés, aún sin traducir en el producto)
- El producto tiene el pago en línea activado. Si ve **Online payment is not switched on for your organisation. Record cash instead.** (etiqueta en inglés, aún sin traducir en el producto), está desactivado para su centro; consulte al propietario.
- Está en línea.

## 4. Pasos

1. Abra **Payment** (etiqueta en inglés, aún sin traducir en el producto).
2. En **Deposit** (etiqueta en inglés, aún sin traducir en el producto), elija el tipo de importe para un depósito. _(Si cobra en línea + toma un depósito y no el importe total)_
3. Toque **Create payment link and QR** (etiqueta en inglés, aún sin traducir en el producto). _(Si cobra en línea)_
4. Toque **Check status** (etiqueta en inglés, aún sin traducir en el producto). _(Si cobra en línea)_
5. En **Amount received in cash** (etiqueta en inglés, aún sin traducir en el producto), escriba el importe de efectivo realmente recibido. _(Si el paciente paga en efectivo)_
6. Toque **Record cash** (etiqueta en inglés, aún sin traducir en el producto). _(Si el paciente paga en efectivo)_

## 5. Si su pantalla es diferente

- **¿En línea o efectivo?** En línea: paso 2 o 3 (solo uno), luego 4 y 5. Efectivo: pasos 6 y 7. No haga ambos para el mismo saldo.
- **¿Total o depósito?** Paso 2 para todo el saldo, paso 3 para un depósito.

## 6. Lo que debe ver

En línea: la fila del pago muestra **Paid** (etiqueta en inglés, aún sin traducir en el producto) tras la confirmación de la pasarela. Efectivo: verá **Cash recorded** (etiqueta en inglés, aún sin traducir en el producto).

## 7. Corregir, cancelar o revertir

- No hay cancelación de enlace de pago en la aplicación. Un reembolso aparece en el pago como **in progress** (etiqueta en inglés, aún sin traducir en el producto) o **done** (etiqueta en inglés, aún sin traducir en el producto) cuando lo hace el producto; los reembolsos no se inician desde esta pantalla.
- Importe de efectivo erróneo: avise al propietario; la pantalla no permite editar un importe registrado.

## 8. Problemas frecuentes

- **Lo que ve:** **Waiting for the patient** (etiqueta en inglés, aún sin traducir en el producto)
  - **Motivo probable:** El paciente no ha pagado o la pasarela aún no confirmó.
  - **Siguiente paso seguro:** Toque **Check status** (etiqueta en inglés, aún sin traducir en el producto) pasado un minuto. No cree otro enlace ni tome efectivo hasta que el estado esté claro; repetir puede cobrar dos veces.
- **Lo que ve:** **Not paid** (etiqueta en inglés, aún sin traducir en el producto)
  - **Motivo probable:** El pago no se completó.
  - **Siguiente paso seguro:** Pida al paciente que lo intente de nuevo con el mismo enlace si sigue vigente; revise el estado antes de nada.
- **Lo que ve:** **You are offline. Payment actions are never saved for later: nothing will be sent.** (etiqueta en inglés, aún sin traducir en el producto)
  - **Motivo probable:** Está sin conexión; nada se pone en cola.
  - **Siguiente paso seguro:** Vuelva a conectarse y revise el estado antes de repetir nada.

## 9. Relacionado, preguntas frecuentes y comentarios

- Sincronización (guía bm-sync).

**El paciente dice que pagó pero aparece en espera.**

Solo la confirmación de la pasarela marca pagado. Revise el estado de nuevo; si sigue en espera, avise al propietario y no cobre una segunda vez.

**Última verificación:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
