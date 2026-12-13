# Plataforma de gestión comercial

Este repositorio contiene el frontend inicial del punto de venta de Pepinos y la nueva base técnica para convertirlo en una plataforma multi-comercio.

## Estado actual

- `index.html`, `css/` y `js/app.js`: prototipo frontend existente. Todavía usa datos en memoria y no debe utilizarse como caja de producción.
- `backend/`: primera base de API y esquema de base de datos multi-tenant.
- `ARCHITECTURE.md`: decisiones de arquitectura, alcance y próximos pasos.

## Arquitectura objetivo

- Frontend estático publicado en Cloudflare Pages.
- API en Cloudflare Workers.
- Base de datos Cloudflare D1.
- Comercios aislados mediante `tenant_id` y membresías.
- Sesiones seguras y permisos validados en el servidor.
- Exportaciones periódicas para respaldos independientes.

## Backend

La base incluye autenticación, categorías y productos. También se incorporó una primera API de ventas y caja: apertura/cierre, retiros, confirmación de ventas, cálculo de importes en servidor e idempotencia. Todavía requiere pruebas de integración y conexión con el frontend.

Consultar [backend/API.md](backend/API.md) para los contratos de las rutas, [backend/wrangler.toml](backend/wrangler.toml) y [ARCHITECTURE.md](ARCHITECTURE.md) antes de configurar el despliegue.

## Importante

**Todavía no es un sistema listo para operar ventas reales.** Falta implementar la API de negocio, conectar el frontend, reforzar controles de seguridad, preparar backups automáticos y probar recuperación y concurrencia. No se deben cargar ventas reales hasta completar esas etapas.
