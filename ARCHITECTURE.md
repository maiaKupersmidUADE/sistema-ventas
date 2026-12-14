# Arquitectura de Mostrador

## Objetivo

Construir Mostrador como una plataforma web multi-comercio. Pepinos es solo el primer entorno de prueba; cada comercio tendrá sus propios usuarios, catálogo, ventas, cajas y movimientos. Cada comercio tiene sus propios usuarios, catálogo, ventas, cajas y movimientos. La separación de datos se aplica en el servidor y en la base de datos; nunca se confía en un identificador de comercio enviado libremente por el navegador.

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

## Estado implementado

- Esquema multi-comercio con comercios, usuarios, membresías, sesiones, categorías, productos, cajas, ventas, ítems, movimientos y auditoría.
- Autenticación con contraseña derivada mediante PBKDF2-SHA-256 y salt aleatorio; tokens de sesión aleatorios almacenados como hash SHA-256 y cookie HttpOnly/Secure.
- API de categorías y productos limitada al comercio de la sesión.
- API de caja: consultar caja abierta, abrir, cerrar, historial y registrar retiros con motivo obligatorio.
- API de ventas: confirmar con precios recalculados en servidor, snapshots, actualización de stock, auditoría e idempotencia; consulta de historial/detalle y anulación controlada con motivo.
- Restricciones y triggers SQL para membresías, relaciones entre comercios, ventas/retiros solo en cajas abiertas, una caja abierta por comercio y request_id único por comercio.
- Frontend conectado opt-in con login, catálogo, ventas, caja e historial. El modo de demostración original continúa separado.

## Brechas conocidas antes del piloto y producción

La implementación sigue en fase de desarrollo y no debe considerarse un servicio listo para operar ventas reales. La lista priorizada y los controles revisados están en [SECURITY_REVIEW.md](SECURITY_REVIEW.md). En particular faltan:

1. Rate limiting de login y monitoreo de intentos.
2. Recuperación segura de contraseñas.
3. Administración/invitación de usuarios, membresías, roles y revocación de sesiones.
4. Pruebas de integración completas con dos comercios y una matriz automatizada de permisos.
5. Backups remotos automáticos, retención y restauración probada.
6. Pruebas de concurrencia, carga, recuperación y jornadas reales.
7. Prueba física de impresión y revisión de dispositivos del comercio.
8. Entorno staging y despliegue productivo verificado con HTTPS, secretos y D1 remoto.
9. Modo offline con cola y sincronización; no está implementado y no debe prometerse.
10. Facturación fiscal/ARCA; la comanda actual es solo un comprobante interno.

El alta pública de comercios no está habilitada. El endpoint de bootstrap solo crea el primer comercio cuando la base está vacía y requiere un secreto administrativo.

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
