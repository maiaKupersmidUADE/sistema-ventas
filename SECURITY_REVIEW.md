# Revisión de seguridad y preparación para piloto

Última revisión del código: 2026-12-15.
Rama revisada: `foundation/multi-tenant-backend`.

## Alcance

Revisión estática del Worker, esquema/migraciones, pruebas de integración y documentación. Esta revisión no equivale a una auditoría externa, una prueba de penetración ni una certificación de seguridad. No se probaron servicios desplegados en producción.

## Controles presentes

- Las rutas privadas resuelven el comercio a partir de la sesión validada en el servidor; no reciben `tenant_id` como autoridad desde el navegador.
- Las sesiones almacenan el hash SHA-256 del token opaco y expiran a los siete días.
- La cookie de sesión usa `HttpOnly`, `Secure` y `SameSite=None`.
- Los cambios de estado (`POST`, `PATCH`, `DELETE`) requieren un encabezado `Origin` exactamente igual a `APP_ORIGIN`.
- Las consultas operativas y las escrituras del Worker incluyen el `tenant_id` obtenido de la sesión.
- Las migraciones agregan claves foráneas compuestas y triggers para impedir asociaciones entre comercios, ventas sin membresía y ventas/retiros en cajas cerradas.
- Hay una restricción para una sola caja abierta por comercio y una clave única de idempotencia por comercio.
- La API vuelve a consultar productos y precios en el servidor al confirmar una venta.
- Las contraseñas se derivan con PBKDF2-SHA-256 y salt aleatorio.
- La prueba de API comprueba sesión ausente, origen no autorizado, secreto de alta incorrecto, alta inicial concurrente/repetida y credenciales incorrectas.
- La integración de API crea dos comercios aislados y comprueba que una sesión no pueda listar datos ajenos, consultar ni anular ventas ajenas o modificar productos de otro comercio.
- El alta inicial reclama un bloqueo singleton dentro de la misma transacción que crea el primer comercio, evitando que solicitudes concurrentes creen más de un comercio inicial.

## Riesgos y trabajo pendiente antes de datos reales

### Bloqueantes de producción

1. **Sin limitación de intentos de login.** Agregar rate limiting en el borde y/o persistente, con límites diferenciados por IP y cuenta, respuestas genéricas y monitoreo. Evitar bloqueos permanentes que permitan denegación de servicio contra una cuenta.
2. **Sin recuperación de contraseña.** Diseñar tokens de un solo uso, expiración corta, almacenamiento de hash, invalidación de sesiones y envío de correo. No habilitar hasta tener un proveedor de correo y verificación de dominio.
3. **Sin administración completa de usuarios y membresías.** No existe flujo de invitación, alta, baja, cambio de rol ni revocación de todas las sesiones de un usuario desde una pantalla administrativa.
4. **Sin política de backups remotos comprobada.** Configurar exportaciones automáticas cifradas a un destino independiente, retención, alertas y ejercicios documentados de restauración.
5. **Sin observabilidad operativa suficiente.** Incorporar alertas por errores 5xx, fallas de login, indisponibilidad y fallas de backups; evitar registrar contraseñas, tokens o datos sensibles.
6. **Cobertura de aislamiento todavía parcial.** La integración ya crea dos comercios y verifica listados, consulta/anulación de ventas y modificación de productos entre sesiones. Falta extender los casos al resto de endpoints y a asociaciones inválidas en operaciones más complejas.
7. **Sin prueba de carga/concurrencia.** Probar ventas simultáneas, dos aperturas de caja, cierre concurrente con ventas y reintentos HTTP.
8. **Sin despliegue productivo verificado.** Crear staging separado de producción, configurar dominios HTTPS, secretos, D1 remoto, CORS y cookies; ejecutar migraciones y pruebas de humo antes de liberar.

### Antes de la prueba operativa en el comercio

- Probar impresora física y formato de papel.
- Probar una jornada completa en paralelo con el sistema actual.
- Verificar cierres, retiros, anulaciones, reportes y conciliación de medios de pago.
- Verificar importes y catálogo cargado contra la fuente del comercio.
- Mantener el sistema actual como respaldo hasta completar varios días de conciliación satisfactoria.
- Documentar qué ocurre ante caída de internet: actualmente no hay modo offline y no se debe prometer continuidad de ventas sin conexión.
- La comanda generada es interna; no es factura fiscal ni integra ARCA.

## Matriz de permisos observada

| Operación | Owner | Admin | Manager | Cashier |
|---|---:|---:|---:|---:|
| Consultar catálogo | Sí | Sí | Sí | Sí |
| Administrar catálogo | Sí | Sí | Sí | No |
| Operar caja / registrar ventas | Sí | Sí | Sí | Sí |
| Cerrar caja | Sí | Sí | Sí | No |
| Modificar datos del comercio | Sí | Sí | No | No |
| Anular ventas | Sí | Sí | Sí | No |

La matriz refleja las funciones de autorización observadas en el Worker. Falta una prueba automatizada de cada combinación y una interfaz de administración de usuarios.

## Criterio de salida

No habilitar registro público ni migrar la caja diaria a Mostrador hasta resolver los bloqueantes de producción, completar pruebas multi-comercio y restauración, y pasar una prueba piloto controlada con conciliación diaria. No cargar datos reales en una instancia sin backups y monitoreo verificados.
