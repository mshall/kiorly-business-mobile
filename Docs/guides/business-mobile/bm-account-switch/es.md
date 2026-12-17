---
guideId: bm-account-switch
locale: es
dir: ltr
product: kiorly-for-business-mobile
area: business-mobile
device: mobile
riskTier: high
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-business-mobile@76f47a2
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED
---

# Agregar otro producto, cambiar de espacio de trabajo o cerrar sesión

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Cualquier miembro del personal con sesión iniciada.
- **Resultado:** Las cuentas conectadas en este teléfono son las que usted quiere.

La pantalla Más lista cada producto conectado en este teléfono. Agregue uno, abra Espacios de trabajo para cambiar, o cierre sesión en un producto o en todos.

## 2. Dónde empezar

- **Ruta:** **Más** › **Cuentas conectadas**
- **Abrir directamente:** `kiorly://me`
- **En el teléfono:** Esta guía es para la aplicación del teléfono. Para los espacios de Passport en la web vea la guía acc-workspace.

## 3. Antes de empezar

- Tiene sesión en al menos un producto (guía bm-sign-in).
- Antes de cerrar sesión, lea el aviso de cambios sin enviar: cerrar sesión borra lo que no llegó al servidor (guía bm-sync).

## 4. Pasos

1. Abra **Más**.
2. Toque **Agregar otro producto**. _(Si quiere conectar otro producto)_
3. Abra **Espacios de trabajo**. _(Si quiere cambiar de espacio de trabajo)_
4. Toque **Cerrar sesión**. _(Si quiere cerrar sesión)_
5. En **Elija de qué desea cerrar sesión**, elija el producto del que cerrar sesión, o **Cerrar todas las sesiones** si tiene varios. _(Si quiere cerrar sesión + hay más de un producto conectado)_
6. En la ventana de confirmación, seleccione **Cerrar sesión**. _(Si quiere cerrar sesión)_

## 5. Si su pantalla es diferente

- **¿Solo hay un producto conectado?** El paso 5 no aplica; la confirmación se abre para ese producto.
- **¿Registrar otro negocio?** La pantalla Espacios de trabajo muestra **Por ahora, el registro de otro negocio se hace en la web.** El registro se hace en la web (guía prov-apply-setup).
- **¿Faltan los espacios de Passport?** Puede ver **Los espacios profesional, hospitalario y de viajes no están disponibles en esta versión.** o **Esta versión no tiene dirección de plataforma, por lo que los espacios profesional, hospitalario y de viajes no están disponibles.** en versiones sin ellos; no es un error de su cuenta.

## 6. Lo que debe ver

Tras cambiar, la aplicación funciona como el espacio elegido (**Trabajando como**). Tras cerrar sesión vuelve al inicio de sesión y el dispositivo deja de recibir notificaciones de ese producto.

## 7. Corregir, cancelar o revertir

- Vuelva a iniciar sesión para reconectar un producto (guía bm-sign-in).
- Cancele la hoja de cierre de sesión con **Cancelar** antes de confirmar.
- Los registros sin enviar se borran del teléfono al cerrar sesión; no se pueden restaurar.

## 8. Problemas frecuentes

- **Lo que ve:** **{{count}} registros aún no han llegado al servidor. Al cerrar sesión se eliminarán de este teléfono.**
  - **Motivo probable:** Algunos cambios están guardados solo en este teléfono.
  - **Siguiente paso seguro:** Cancele, abra Sincronización y espere a que se envíen o resuélvalos primero (guía bm-sync).
- **Lo que ve:** **No se puede conectar con el servidor. Revise su conexión.**
  - **Motivo probable:** No hay conexión.
  - **Siguiente paso seguro:** Vuelva a conectarse e inténtelo de nuevo; no dé por hecho que el cierre llegó al servidor.

## 9. Relacionado, preguntas frecuentes y comentarios

- Iniciar sesión (guía bm-sign-in).
- Dispositivos y sesiones (guía bm-devices).

**¿Cambiar de espacio borra mis datos?**

La pantalla Espacios de trabajo indica que cambiar borra lo cargado del espacio anterior; los datos en los servidores del producto no cambian.

**Última verificación:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
