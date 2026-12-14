# Lista de verificación para el primer comercio piloto

Esta lista sirve para probar Mostrador en paralelo con el sistema actual del comercio (Datalive en el primer piloto). No reemplazar Datalive ni usar el sistema nuevo como única caja hasta completar las pruebas y revisar los resultados.

## Antes de ir al comercio

- [ ] Actualizar la rama `foundation/multi-tenant-backend`.
- [ ] Ejecutar `npm run check`.
- [ ] Ejecutar `npm run test:api`.
- [ ] Instalar Chromium una vez con `npx playwright install chromium`.
- [ ] Ejecutar `npm run test:browser`.
- [ ] Ejecutar `npm run db:backup:local` y verificar que se creó un archivo SQL en `backups/`.
- [ ] Cargar los datos comerciales reales en Datos del comercio.
- [ ] Importar o cargar un conjunto inicial de productos y revisar precios.
- [ ] Identificar modelo de impresora y ancho del papel (58 mm u 80 mm).

## Pruebas funcionales en el local

### Catálogo
- [ ] Crear una categoría.
- [ ] Crear un producto con precio y stock.
- [ ] Editar nombre, precio, categoría y stock.
- [ ] Desactivar un producto y comprobar que no aparece para vender.
- [ ] Confirmar que las ventas anteriores conservan el nombre y precio originales.

### Ventas
- [ ] Venta en efectivo con importe exacto.
- [ ] Venta en efectivo con vuelto.
- [ ] Venta con débito.
- [ ] Venta con crédito.
- [ ] Venta por transferencia.
- [ ] Venta con descuento.
- [ ] Venta con adicional.
- [ ] Venta con nota para la comanda.
- [ ] Intentar cobrar sin caja abierta.
- [ ] Confirmar que un doble clic o reintento no duplica la venta.

### Caja e historial
- [ ] Abrir caja con el efectivo inicial correcto.
- [ ] Registrar un retiro con motivo.
- [ ] Verificar el efectivo esperado.
- [ ] Comparar el detalle de ventas por medio de pago.
- [ ] Anular una venta de prueba y verificar el motivo y la restitución del stock.
- [ ] Cerrar caja y comparar efectivo esperado contra efectivo contado.
- [ ] Consultar el historial y volver a imprimir una comanda.

### Impresión y dispositivos
- [ ] Revisar la vista previa de la comanda.
- [ ] Imprimir en papel real y comprobar ancho, cortes y legibilidad.
- [ ] Probar desde la computadora del comercio.
- [ ] Abrir el sistema desde el acceso directo del celular y comprobar la adaptación visual.
- [ ] Comprobar qué ocurre si se pierde internet; no registrar ventas reales sin conexión porque todavía no hay modo offline.

## Comparación y cierre de la prueba

- [ ] Mantener Datalive como sistema principal durante la prueba.
- [ ] Comparar las ventas del sistema nuevo con Datalive y con los comprobantes.
- [ ] Comparar caja inicial, retiros, efectivo esperado y efectivo contado.
- [ ] Registrar cada error con los pasos para reproducirlo.
- [ ] Generar otra copia de seguridad al terminar.

## Condiciones para pasar a uso diario

No pasar a uso diario hasta que ventas, caja, historial, permisos, impresión y recuperación de datos hayan sido comprobados. La aplicación todavía no cuenta con facturación fiscal/ARCA ni funcionamiento offline. La comanda es un documento interno, no una factura.
