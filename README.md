# Plataforma de gestión comercial

Este repositorio contiene el frontend inicial del punto de venta de Pepinos y la nueva base técnica para convertirlo en una plataforma multi-comercio.

## Estado actual

- `index.html`, `css/` y `js/app.js`: modo de demostración original, con datos en memoria.
- `js/app-api.js`: modo conectado al backend mediante `?api=1`; todavía está en integración y pruebas.
- `backend/`: primera base de API y esquema de base de datos multi-tenant.
- `ARCHITECTURE.md`: decisiones de arquitectura, alcance y próximos pasos.

## Despliegue online

Consultar [DEPLOYMENT.md](DEPLOYMENT.md) para preparar Cloudflare Pages, Workers, D1, dominios y la publicación por etapas. `js/config.js` contiene únicamente la URL pública de la API; nunca debe contener secretos. El alta pública de comercios todavía no está habilitada.

## Arquitectura objetivo

- Frontend estático publicado en Cloudflare Pages.
- API en Cloudflare Workers.
- Base de datos Cloudflare D1.
- Comercios aislados mediante `tenant_id` y membresías.
- Sesiones seguras y permisos validados en el servidor.
- Exportaciones periódicas para respaldos independientes.

## Backend

La base incluye autenticación, categorías, productos, ventas y caja. El modo conectado integra login, catálogo, ventas, retiros, cierres, historial y anulación controlada. CI ejecuta pruebas de API y un recorrido real con Chromium en bases D1 locales aisladas del comercio: login, catálogo, carrito, pago, edición de productos, creación de categorías, retiros, historial, anulación, cierre de caja y cierre de sesión. También verifica reintentos idempotentes, stock insuficiente y aislamiento de membresías. Aún falta la revisión manual de tamaños de pantalla y permisos con distintos perfiles.

Consultar [backend/API.md](backend/API.md) para los contratos de las rutas, [backend/wrangler.toml](backend/wrangler.toml) y [ARCHITECTURE.md](ARCHITECTURE.md) antes de configurar el despliegue.


## Prueba local (Windows)

La interfaz conectada ya está preparada en modo opt-in. Para levantar el entorno local necesitás Node.js 22 o superior.

1. Cloná la rama `foundation/multi-tenant-backend` y abrí una terminal en la carpeta del repositorio.
2. Instalá las dependencias: `npm install`.
3. Copiá `backend/.dev.vars.example` como `backend/.dev.vars`. Podés cambiar el secreto local de configuración; ese archivo está excluido de Git.
4. Aplicá las migraciones a la base local: `npm run db:migrate:local`.
5. Iniciá el servidor de API y el servidor web: `npm run dev`.
6. En otra terminal, ejecutá `npm run setup:local` para crear el primer comercio y su usuario administrador. La contraseña se solicita de forma segura y debe tener al menos 12 caracteres.
7. Abrí [http://localhost:8788/?api=1](http://localhost:8788/?api=1) e iniciá sesión.

La base local D1 es independiente de cualquier base remota. No se crea ni modifica una base de producción con estos comandos. El modo de demostración original sigue disponible abriendo `http://localhost:8788/` sin `?api=1`.

## Pruebas automatizadas

Las pruebas usan bases D1 locales exclusivas (`gestion-comercios-api-test` y `gestion-comercios-browser-test`) y puertos separados (8789–8792). No utilizan ni borran la base local de Pepinos y pueden ejecutarse aunque `npm run dev` esté levantado.

- `npm run check`: sintaxis, referencias del frontend y migraciones.
- `npm run db:backup:local`: exporta la base local de Pepinos a `backups/` en formato SQL. Los archivos de respaldo quedan excluidos de Git porque pueden contener datos comerciales.
- `npm run test:api`: prueba de integración de API; prepara y limpia únicamente su base de pruebas.
- `npx playwright install chromium`: instalar Chromium una sola vez para pruebas de navegador.
- `npm run test:browser`: recorrido de interfaz en una base y puertos aislados.
- `npm run test:all`: ejecuta todas las validaciones anteriores.

Las pruebas reinician sus propias bases de datos de prueba antes de cada ejecución. No cambies sus nombres para apuntarlos a la base del comercio.

Consultar [PILOT_CHECKLIST.md](PILOT_CHECKLIST.md) para el recorrido de prueba en el comercio.

## Importante

**Todavía no es un sistema listo para operar ventas reales.** Pasan las pruebas automáticas de API y el recorrido principal en navegador, pero falta revisar manualmente todos los módulos y tamaños de pantalla, completar la gestión de usuarios y permisos desde la interfaz, reforzar controles de seguridad, configurar backups automáticos y probar recuperación y concurrencia. No se deben cargar ventas reales hasta completar esas etapas.
