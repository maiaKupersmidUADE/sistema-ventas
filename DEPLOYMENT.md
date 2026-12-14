# Despliegue online de Mostrador

Esta guía prepara el paso desde desarrollo local a una prueba online. Revisá también [SECURITY_REVIEW.md](SECURITY_REVIEW.md): documenta los controles observados y los bloqueantes pendientes. No publiques el sistema con datos reales hasta completar la lista de seguridad y validación.

## Arquitectura de publicación

- Frontend estático: Cloudflare Pages.
- API: Cloudflare Workers.
- Datos: Cloudflare D1 remoto, separado de la base local de Pepinos y de las bases de test.
- Dominio recomendado: frontend en `app.TU-DOMINIO` y API en `api.TU-DOMINIO`. Al compartir el mismo dominio registrable, las cookies pueden funcionar como contexto same-site aunque sean orígenes distintos.
- El frontend debe usar HTTPS y `APP_ORIGIN` debe coincidir exactamente con el origen público del frontend (sin barra final).

No usar localhost como API en producción. No reutilizar el D1 local ni bases de pruebas.

## 1. Preparar Cloudflare

1. Crear una cuenta de Cloudflare bajo el control del titular del producto.
2. Agregar un dominio propio y verificar DNS.
3. Crear una base D1 nueva para producción:
   `npx wrangler d1 create gestion-comercios-prod`
4. Copiar el identificador devuelto y reemplazar `REEMPLAZAR_CON_EL_ID_REAL_DE_D1` en `backend/wrangler.toml`.
5. En ese archivo, reemplazar `https://REEMPLAZAR_CON_EL_DOMINIO_DEL_FRONTEND` por el origen exacto, por ejemplo `https://app.tu-dominio.com`.
6. Aplicar migraciones remotas:
   `npx wrangler d1 migrations apply gestion-comercios --remote --config backend/wrangler.toml`
7. Configurar el secreto inicial (no se guarda en Git):
   `npx wrangler secret put SETUP_SECRET --config backend/wrangler.toml`
   Usar una cadena aleatoria larga. No enviarla por chat ni ponerla en archivos versionados.
8. Publicar el Worker:
   `npx wrangler deploy --config backend/wrangler.toml`
9. Configurar el dominio personalizado de API en Cloudflare Workers, por ejemplo `api.tu-dominio.com`.
10. Configurar Pages para publicar el repositorio desde la rama de despliegue elegida, con raíz del proyecto y sin comando de build. Configurar el dominio del frontend, por ejemplo `app.tu-dominio.com`.

## 2. Configurar el frontend

Editar `js/config.js` para que `window.API_BASE_URL` apunte a la URL HTTPS pública de la API, por ejemplo `https://api.tu-dominio.com`. No incluir secretos en ese archivo: todo JavaScript del navegador es público.

La URL configurada debe corresponder al Worker desplegado. El valor de `APP_ORIGIN` del Worker debe ser exactamente el origen de Pages.

## 3. Inicialización del primer comercio

El endpoint de configuración inicial solo crea un comercio si la base está vacía y requiere `X-Setup-Secret`. No publiques un formulario web que exponga ese secreto.

La inicialización debe realizarse con una solicitud administrativa segura desde una máquina confiable. Después de crear el primer owner, rotar o retirar el secreto de bootstrap y comprobar que una segunda solicitud no puede crear otro owner.

El registro público/autoservicio para nuevos comercios todavía no está implementado. No se debe abrir el alta libre hasta agregar verificación de email, protección contra abuso, límites de intentos, términos/privacidad y un flujo seguro de recuperación de contraseña.

## 4. Validaciones obligatorias antes de invitar comercios

- [ ] Confirmar que frontend y API usan HTTPS y dominios propios.
- [ ] Confirmar que login mantiene la sesión al navegar y al recargar.
- [ ] Confirmar que logout invalida la sesión.
- [ ] Confirmar que las solicitudes de otro origen son rechazadas.
- [ ] Crear dos comercios de prueba y verificar aislamiento en todas las rutas (productos, categorías, ventas, caja, historial, perfil y anulaciones).
- [ ] Probar permisos de owner, admin, manager y cashier en el servidor, no solo ocultando botones.
- [ ] Revisar límites de login, expiración/revocación de sesiones y recuperación de contraseña.
- [ ] Probar concurrencia: dos cajas, dos ventas simultáneas, reintentos y anulaciones.
- [ ] Configurar alertas y monitoreo sin registrar contraseñas, cookies ni datos sensibles.
- [ ] Configurar backups automáticos en un destino independiente y ensayar una restauración completa.
- [ ] Revisar privacidad, términos de servicio y política de retención de datos.
- [ ] Probar impresión en equipos y navegadores reales.
- [ ] Documentar cómo exportar y entregar los datos de un comercio.

## 5. Publicación por etapas

1. **Staging:** base D1 independiente, datos ficticios y acceso solo para el equipo.
2. **Piloto cerrado:** Pepinos y uno o dos comercios invitados, con Datalive u otro sistema anterior como respaldo operativo.
3. **Beta privada:** onboarding asistido, monitoreo diario y soporte directo.
4. **Alta general:** solo después de aprobar seguridad, backups/restauración, aislamiento y procesos de soporte.

## Importante

La rama actual contiene una base multi-comercio, pero todavía no ofrece registro público, recuperación de contraseña, administración global del servicio, backups automáticos verificados ni operación offline. La publicación online no convierte por sí sola al producto en un servicio listo para vender.