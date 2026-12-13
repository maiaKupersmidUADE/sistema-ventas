# Arquitectura del sistema de gestión

## Objetivo

Convertir el prototipo de Pepinos en una plataforma web multi-comercio. Cada comercio tiene sus propios usuarios, catálogo, ventas, cajas y movimientos. La separación de datos se aplica en el servidor y en la base de datos; nunca se confía en un identificador de comercio enviado libremente por el navegador.

## Arquitectura inicial

- **Frontend:** se conserva el HTML/CSS/JavaScript existente y se publica como sitio estático en Cloudflare Pages.
- **API:** Cloudflare Workers, en el directorio `backend/`.
- **Base de datos:** Cloudflare D1 (SQLite administrado).
- **Identidad:** usuarios con membresías por comercio, roles y sesiones opacas en cookies HttpOnly/Secure.
- **Dinero:** importes enteros en pesos argentinos (`*_ars`), sin usar números de punto flotante para persistencia.
- **Respaldo:** exportaciones periódicas de D1 a un destino independiente del proveedor. No considerar el plan gratuito como estrategia de backup.
- **Continuidad operativa:** requisito de producto: el punto de venta debe poder seguir tomando pedidos ante cortes breves de internet, con una cola local segura y sincronización posterior. No se habilitará hasta diseñar idempotencia, resolución de conflictos y pruebas de recuperación.

## Multi-tenancy

La tabla `tenants` representa cada comercio. `memberships` relaciona usuarios con comercios y asigna roles: `owner`, `admin`, `manager` o `cashier`.

Toda tabla operativa contiene `tenant_id`. Las relaciones entre entidades del mismo comercio usan claves foráneas compuestas cuando corresponde. Cada endpoint privado debe obtener el comercio desde la sesión validada en el servidor; no debe aceptar `tenant_id` del cliente como autoridad.

## Referencia funcional: Datalive

Pepinos utiliza actualmente Datalive. Se toma como referencia del rubro su operación de mostrador, caja, stock, cocina y continuidad ante cortes de internet. La web pública de Datalive informa que su plataforma puede continuar vendiendo sin conexión y sincronizar al recuperar internet; esto se considera un requisito a evaluar para el producto propio, no una afirmación de compatibilidad ni de acceso a su API. Antes de migrar se debe solicitar o generar una exportación autorizada de datos y verificar sus formatos.

## Primera entrega implementada

- Migración inicial con comercios, usuarios, membresías, sesiones, categorías, productos, cajas, ventas, ítems, movimientos y auditoría.
- Worker con health check, configuración inicial de un primer comercio, inicio/cierre de sesión y consulta de sesión.
- Endpoints de categorías y productos, siempre acotados al comercio de la sesión.
- Primera API de caja: consultar caja abierta, abrir, cerrar con cálculo de efectivo esperado y registrar retiros con motivo obligatorio.
- Primera API de ventas: confirmar ventas con precios recalculados en servidor, snapshots de productos, actualización de stock cuando está configurado, auditoría y clave de idempotencia para evitar duplicados por reintentos.
- Migración de idempotencia por comercio y restricción para impedir dos cajas abiertas simultáneamente en el mismo comercio.
- Contraseñas derivadas con PBKDF2-SHA-256 y salt aleatorio. Las sesiones usan tokens aleatorios; en D1 se almacena su SHA-256, no el token de sesión.

## Antes de usar con ventas reales

Esta entrega es una base de infraestructura y API inicial; no reemplaza todavía el prototipo ni está lista para operar una caja real. Las rutas de ventas y caja aún requieren pruebas automatizadas y de integración. Faltan:
1. Crear D1, aplicar migraciones y configurar secretos/dominio.
2. Añadir límites de intentos de login, recuperación de contraseña y gestión de sesiones.
3. Revisar y ampliar los permisos por operación, añadir límites de intentos de acceso y completar operaciones pendientes (anulación controlada, ingresos de caja y reportes).
4. Conectar el frontend a la API y eliminar todos los datos simulados.
5. Añadir copias automáticas verificadas y pruebas de restauración.
6. Probar importes, concurrencia, impresión, cierres y recuperación antes de migrar el uso diario.

## Despliegue local

Desde `backend/`:
- Instalar Wrangler como dependencia de desarrollo en el proyecto.
- Crear la base D1 y reemplazar el identificador de ejemplo en `wrangler.toml`.
- Ejecutar `npx wrangler d1 migrations apply gestion-comercios --local`.
- Ejecutar `npx wrangler dev` para levantar la API local.

No subir secretos al repositorio. `SETUP_SECRET` debe configurarse con `wrangler secret put SETUP_SECRET`. `APP_ORIGIN` debe coincidir exactamente con el origen del frontend.

## Decisiones que evitamos

- No guardar ventas en localStorage ni en memoria como fuente de verdad.
- No guardar contraseñas o permisos en JavaScript del navegador.
- No compartir tablas o datos entre comercios.
- No depender de una computadora encendida en el local.
- No prometer disponibilidad perpetua en un plan gratuito: la aplicación debe poder exportar y migrar sus datos.
