---
guideId: bm-sync
locale: es
dir: ltr
product: kiorly-for-business-mobile
area: business-mobile
device: mobile
riskTier: high
status: [MACHINE_DRAFT]
sourceVersion: kiorly-business-mobile@76f47a2
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED
---

# Comprobar qué espera sincronización y resolver un conflicto

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Cualquier miembro del personal.
- **Resultado:** Cada cambio hecho sin conexión llegó al servidor, o usted decidió qué hacer con los que no pudieron enviarse.

Los cambios hechos sin conexión se guardan en el teléfono y se envían después. Use Sincronización y sin conexión para ver la cola y tratar un registro que otra persona cambió.

## 2. Dónde empezar

- **Ruta:** **Más** › **Sincronización y modo sin conexión**
- **Abrir directamente:** `kiorly://sync`
- **En el teléfono:** Esta guía es para la aplicación del teléfono.

## 3. Antes de empezar

- Tiene sesión iniciada (guía bm-sign-in).
- No cierre sesión ni cambie de espacio mientras haya cambios en espera (guía bm-account-switch).

## 4. Pasos

1. Abra **Más**.
2. Abra **Sincronización y modo sin conexión**.
3. Toque **Sincronizar ahora**. _(Si la pantalla muestra **Con conexión**)_
4. Toque **Conservar mi cambio**. _(Si un registro muestra **Este registro cambió en el servidor**)_
5. Toque **Intentar de nuevo**. _(Si un cambio muestra **Fallido**)_

## 5. Si su pantalla es diferente

- **¿Sin conexión?** Verá **Está sin conexión. Los cambios se guardan en este dispositivo.** El paso 3 no aplica; conéctese primero.
- **¿Conflicto?** Lea **Copia del servidor** y **Mi cambio**, y luego haga el paso 4 para conservar el suyo o el paso 5 para descartarlo. Elija uno.
- **¿Falló?** Haga el paso 6.

## 6. Lo que debe ver

La pantalla muestra **Todo sincronizado** o **No hay nada en espera de sincronizar** cuando no queda nada en espera.

## 7. Corregir, cancelar o revertir

- Descartar solo quita su cambio; la copia del servidor se queda.
- Conservar mi cambio reemplaza la copia del servidor por la suya tras revisarla. Consulte antes a su colega si el registro es clínico.

## 8. Problemas frecuentes

- **Lo que ve:** **{{count}} fallidos**
  - **Motivo probable:** El servidor rechazó o no pudo aceptar el cambio.
  - **Siguiente paso seguro:** Use Reintentar una vez; si falla, deje el cambio en la cola y avise a su propietario. No vuelva a escribir el registro: podría duplicarse.

## 9. Relacionado, preguntas frecuentes y comentarios

- Aviso al cerrar sesión (guía bm-account-switch).

**¿Es seguro trabajar sin conexión?**

Se guarda en este teléfono hasta enviarse. Cerrar sesión borra lo que no se envió.

**Última verificación:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Estado del contenido:** MACHINE_DRAFT  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
