# API inicial

Base local del Worker: `http://localhost:8787`. El frontend conectado se abre con `?api=1` y usa `http://localhost:8787` por defecto. Todas las rutas privadas obtienen el comercio desde la sesión; el cliente no envía `tenant_id`.

## Estado del servicio

- `GET /api/health`: comprueba que el Worker responde y que puede ejecutar una consulta en D1. Devuelve `200` cuando ambos están disponibles y `503` si la base no responde. No requiere autenticación.

## Autenticación

- `POST /api/setup/initial`: crea el primer comercio y su usuario owner. Requiere header `X-Setup-Secret`; solo funciona si todavía no existe ningún comercio.
- `POST /api/auth/login`: recibe `{ "tenantSlug": "...", "email": "...", "password": "..." }`. Devuelve cookie de sesión HttpOnly.
- `GET /api/auth/me`: devuelve usuario y comercio de la sesión.
- `POST /api/auth/logout`: invalida la sesión.

## Catálogo

- `GET /api/categories`: lista categorías del comercio.
- `POST /api/categories`: recibe `{ "name": "..." }`. Owner, admin y manager.
- `GET /api/products`: lista productos del comercio.
- `POST /api/products`: recibe `name`, `categoryId` opcional, `description` opcional, `priceArs` entero y `stockQuantity` entero o `null`.
- `PATCH /api/products?id=...`: modifica los campos enviados.
- `DELETE /api/products?id=...`: desactiva el producto sin borrar ventas históricas.

## Caja

- `GET /api/cash/current`: devuelve la caja abierta y el efectivo esperado, o `cashSession: null`.
- `GET /api/cash/history`: devuelve las últimas 100 cajas, con ventas, anulaciones y retiros.
- `POST /api/cash/open`: recibe `{ "shift": "day", "openingAmountArs": 10000 }`. Solo permite una caja abierta por comercio.
- `POST /api/cash/close`: recibe `{ "closingAmountArs": 45000 }`. Owner, admin o manager. Devuelve esperado, contado y diferencia.
- `POST /api/cash/movements`: recibe `{ "type": "withdrawal", "amountArs": 5000, "reason": "..." }`. El motivo es obligatorio.

## Ventas

- `GET /api/sales?limit=50`: lista las últimas ventas (máximo 100).
- `GET /api/sales?cashSessionId=...`: lista las ventas de una caja.
- `GET /api/sales?id=...`: devuelve una venta con el detalle de sus productos.
- `POST /api/sales/void`: recibe `{ "saleId": "...", "reason": "..." }`. Solo owner, admin o manager. Anula una venta confirmada, restituye el stock controlado y registra auditoría.
- `POST /api/sales`: recibe, por ejemplo:

```json
{
  "requestId": "sale_01JEXAMPLE0001",
  "items": [
    { "productId": "ID_DEL_PRODUCTO", "quantity": 2 }
  ],
  "discountArs": 0,
  "extraArs": 0,
  "paymentMethod": "cash",
  "receivedArs": 20000
}
```

El servidor vuelve a consultar los productos y sus precios, calcula subtotal, total y vuelto, guarda snapshots de nombre/precio y registra auditoría. Si el producto tiene stock controlado, lo descuenta dentro de la misma operación. `requestId` debe ser único por venta y se conserva al reintentar la misma operación: así no se duplica una venta si se pierde la respuesta HTTP.

Medios de pago admitidos: `cash`, `debit`, `credit`, `transfer`. Para pagos no efectivo, el importe recibido se calcula como el total.

## Reglas para desarrollo local

- Las solicitudes que modifican datos (`POST`, `PATCH`, `DELETE`) deben enviar un header `Origin` exactamente igual a `APP_ORIGIN`.
- Para que la cookie funcione, el navegador debe enviar credenciales en las solicitudes cross-origin (`credentials: "include"`).
- Los importes se expresan como enteros de pesos argentinos, nunca como decimales ni strings formateados.
- El frontend conectado está disponible en modo opt-in mediante `?api=1`; permite iniciar sesión, administrar el catálogo, operar caja, confirmar ventas, consultar historial y anular ventas con motivo; el modo de demostración original sigue siendo el predeterminado. Estas rutas son una primera versión; antes de producción requieren pruebas de integración, controles adicionales y pruebas completas del flujo.
