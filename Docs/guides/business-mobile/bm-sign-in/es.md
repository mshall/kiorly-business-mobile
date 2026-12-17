---
guideId: bm-sign-in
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

# Iniciar sesión en un producto de la aplicación Kiorly for Business

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Personal de un consultorio, equipo de enfermería, farmacia, laboratorio, centro de imagen o consultorio dental.
- **Resultado:** Ha iniciado sesión en el producto elegido y llega a Inicio (o a la pantalla del plan si su plan no incluye la aplicación).

Elija el producto en el que trabaja y entre con Kiorly Passport (número móvil verificado) o con la contraseña del producto.

## 2. Dónde empezar

- **Ruta:** **Iniciar sesión**
- **Abrir directamente:** `kiorly://sign-in`
- **En el teléfono:** Esta guía es para la aplicación del teléfono. En un ordenador use el producto en la web.

## 3. Antes de empezar

- Su propietario le agregó como personal del producto. Para Passport, vinculó su número móvil verificado a su cuenta.
- Sabe qué producto usa. Enfermería entra con su cuenta de Kiorly Clinic y llega a las visitas a domicilio de hoy.
- Entrar con contraseña también puede pedir el código de la organización, según el producto.

## 4. Pasos

1. Abra **Iniciar sesión**.
2. En **Elija el producto de su lugar de trabajo**, elija el producto en el que trabaja, de la cuadrícula.
3. En **Método de inicio de sesión**, elija **Kiorly Passport** o **Contraseña**. _(Si la aplicación ofrece ambos métodos)_
4. Toque **Iniciar sesión con Kiorly Passport**. _(Si el método es Kiorly Passport)_
5. En **Correo electrónico**, escriba su correo de trabajo. _(Si el método es Contraseña)_
6. En **Contraseña**, escriba la contraseña del producto. _(Si el método es Contraseña)_
7. Toque **Iniciar sesión**. _(Si el método es Contraseña)_
8. En **Código de verificación**, escriba el código de verificación de su aplicación de autenticación. _(Si el método es Contraseña + la aplicación pide un código de verificación)_

## 5. Si su pantalla es diferente

- **¿Método Passport?** Haga el paso 4; el navegador abre Kiorly Passport y vuelve. Los pasos 5 a 8 no aplican.
- **¿Método contraseña?** Haga los pasos 5 a 7; el paso 4 no aplica. El paso 8 aparece solo si se pide un código.
- **¿Vinculado a varios centros?** Verá **Elegir el consultorio** Elija dónde entrar ahora.
- **¿Solo se muestra un método?** El paso 3 no aplica.

## 6. Lo que debe ver

Llega a Inicio. Si vuelve a abrir el inicio de sesión, el producto muestra **Conectado**.

## 7. Corregir, cancelar o revertir

- Para cerrar sesión, vea la guía bm-account-switch.
- Si el navegador se cerró antes de que Passport le devolviera, verá **No se completó el inicio de sesión** Elija **Intentar de nuevo** o **Elegir otro producto**.

## 8. Problemas frecuentes

- **Lo que ve:** **Este Kiorly Passport no está vinculado a una cuenta de miembro del equipo de {{product}}. Pida a su propietario que agregue su número de teléfono verificado.**
  - **Motivo probable:** Este Passport no está vinculado a una cuenta de personal de ese producto.
  - **Siguiente paso seguro:** Pida a su propietario que agregue su número móvil verificado. No cree una segunda cuenta.
- **Lo que ve:** **Correo electrónico o contraseña incorrectos**
  - **Motivo probable:** El correo o la contraseña son incorrectos.
  - **Siguiente paso seguro:** Escríbalos de nuevo con cuidado. Si se repite, pida al propietario que restablezca su acceso; no siga adivinando.
- **Lo que ve:** **No se puede conectar con el servidor. Revise su conexión.**
  - **Motivo probable:** No hay conexión con el servidor.
  - **Siguiente paso seguro:** Compruebe su conexión e inténtelo de nuevo.
- **Lo que ve:** **{{product}} aún no admite el inicio de sesión con Kiorly Passport. Use el acceso de su producto.**
  - **Motivo probable:** Ese producto aún no acepta Passport.
  - **Siguiente paso seguro:** Use el método Contraseña.

## 9. Relacionado, preguntas frecuentes y comentarios

- Cambiar de cuenta o cerrar sesión (guía bm-account-switch).
- Pantalla del plan (guía bm-plan-lite).

**¿Puedo tener sesión en dos productos?**

Sí. Use **Agregar otro producto** en la pantalla Más para conectar otro producto.

**Última verificación:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
