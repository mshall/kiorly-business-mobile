---
guideId: bm-devices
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

# Ver sus dispositivos, cerrar uno, activar el bloqueo y las notificaciones

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Cualquier miembro del personal; propietarios y administradores también ven los dispositivos del equipo.
- **Resultado:** Solo los dispositivos de confianza siguen con sesión, la aplicación pide Face ID o huella al volver, y las notificaciones están activadas o no según su elección.

Use Dispositivos y sesiones para encontrar un teléfono perdido o antiguo y cerrarle la sesión a distancia. Use los interruptores de bloqueo y notificaciones de la pantalla Más para proteger este teléfono.

## 2. Dónde empezar

- **Ruta:** **Más** › **Dispositivos y sesiones**
- **Abrir directamente:** `kiorly://devices`
- **En el teléfono:** Esta guía es para la aplicación del teléfono. Las sesiones de su cuenta Passport en la web están en la guía acc-sessions.

## 3. Antes de empezar

- Tiene sesión iniciada (guía bm-sign-in).
- Para el bloqueo, el teléfono tiene Face ID o huella configurados. Si no, verá **La biometría no está disponible en este dispositivo**
- Para cerrar otro dispositivo, aparece como activo y no es **Este dispositivo**.

## 4. Pasos

1. Abra **Más**.
2. Abra **Dispositivos y sesiones**.
3. Toque **Cerrar sesión en este dispositivo**. _(Si aparece otro dispositivo activo)_
4. En la ventana de confirmación, seleccione **Cerrar sesión en este dispositivo**. _(Si aparece otro dispositivo activo)_
5. Toque **Bloqueo biométrico de la aplicación** para dejarlo en activado. _(Si hay biometría disponible en este teléfono)_
6. En **Bloquear después de**, elija **Inmediatamente**, 30 s o 300 s. _(Si hay biometría disponible en este teléfono + el bloqueo está activado)_
7. Toque **Notificaciones push** para dejarlo en activado. _(Si las notificaciones no están bloqueadas en los ajustes del sistema)_
8. Toque **Abrir la configuración del sistema**. _(Si ve **Bloqueadas en la configuración del sistema**)_

## 5. Si su pantalla es diferente

- **¿Solo aparece este dispositivo?** Los pasos 3 y 4 no aplican; muestra **Este dispositivo** sin botón de cierre.
- **¿Sin biometría?** Los pasos 5 y 6 no aplican; el interruptor está desactivado y explica **La biometría no está disponible en este dispositivo**
- **¿Notificaciones bloqueadas en los ajustes del sistema?** El paso 7 no aplica; use el paso 8 para abrir los ajustes del teléfono y permitirlas allí.
- **¿Notificaciones no compatibles?** Verá **No disponibles en este dispositivo** Los pasos 7 y 8 no aplican.

## 6. Lo que debe ver

Tras cerrar un dispositivo verá **Sesión cerrada** y cambia su estado. La fila de bloqueo muestra el interruptor activado y la de notificaciones indica **Activadas: alertas críticas, recetas y eventos de laboratorio**.

## 7. Corregir, cancelar o revertir

- Un dispositivo cerrado debe volver a entrar con su propio método.
- Desactive el bloqueo o las notificaciones con el mismo interruptor.
- Dispositivos y notificaciones son por producto: revise cada producto conectado.

## 8. Problemas frecuentes

- **Lo que ve:** **Algo salió mal**
  - **Motivo probable:** El servidor no aceptó el cierre de sesión.
  - **Siguiente paso seguro:** Inténtelo una vez más. Si falla de nuevo, cambie cómo entra (guía acc-passkey) y pida al propietario que revise los accesos; no dé por hecho que el dispositivo se cerró.
- **Lo que ve:** **No hay dispositivos registrados**
  - **Motivo probable:** No hay dispositivos registrados para ese producto.
  - **Siguiente paso seguro:** No hay nada que hacer; el registro de notificaciones ocurre tras iniciar sesión.
- **Lo que ve:** **La biometría no está disponible en este dispositivo**
  - **Motivo probable:** No hay Face ID ni huella configurados en este teléfono.
  - **Siguiente paso seguro:** Configure uno en los ajustes del teléfono y vuelva.

## 9. Relacionado, preguntas frecuentes y comentarios

- Cerrar sesión o cambiar (guía bm-account-switch).
- Sesiones en la web (guía acc-sessions).

**¿Cerrar un dispositivo borra su trabajo sin enviar?**

Los registros sin enviar en ese dispositivo se pierden al cerrar sesión; si es posible, pida a la persona que sincronice antes.

**Última verificación:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
