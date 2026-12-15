import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import assert from "node:assert/strict";

const portProbe = createServer();
await new Promise((resolve, reject) => {
  portProbe.once("error", reject);
  portProbe.listen(0, "127.0.0.1", resolve);
});
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
const base = `http://127.0.0.1:${port}`;
const origin = "http://localhost:8790";
const setupSecret = "integration-test-secret";
const isWindows = process.platform === "win32";
const child = spawn(process.execPath, [
  "node_modules/wrangler/bin/wrangler.js", "dev",
  "--config", "backend/wrangler.api-test.toml", "--port", String(port),
  "--var", "SETUP_SECRET:integration-test-secret",
  "--var", "APP_ORIGIN:http://localhost:8790"
], { stdio: "ignore", detached: !isWindows });

let cookie = "";
async function request(path, { method = "GET", body, auth = true, setup = false, requestOrigin = origin, sessionCookie = cookie } = {}) {
  const headers = { Origin: requestOrigin };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && sessionCookie) headers.Cookie = sessionCookie;
  if (setup) headers["X-Setup-Secret"] = setupSecret;
  const response = await fetch(base + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(base + "/api/health");
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error("La API local no inició a tiempo.");
}

try {
  await waitForServer();
  const health = await request("/api/health", { auth: false });
  assert.equal(health.status, 200);
  assert.equal(health.data.database, "ok", "La API solo debe declararse saludable si D1 responde.");

  const unauthenticated = await request("/api/auth/me", { auth: false });
  assert.equal(unauthenticated.status, 401, "Una sesión ausente no debe acceder a datos privados.");

  const rejectedOrigin = await request("/api/categories", {
    method: "POST", auth: false, requestOrigin: "https://sitio-no-autorizado.example",
    body: { name: "No debe crearse" }
  });
  assert.equal(rejectedOrigin.status, 403, "Un origen no autorizado no debe poder modificar datos.");

  const rejectedSetup = await request("/api/setup/initial", {
    method: "POST", auth: false,
    body: {
      tenantName: "No autorizado", slug: "no-autorizado",
      email: "attacker@example.test", fullName: "Attacker",
      password: "ClaveSeguraIntegracion123!"
    }
  });
  assert.equal(rejectedSetup.status, 401, "El alta inicial debe exigir el secreto de configuración.");

  const setupBody = {
    tenantName: "Comercio integración", slug: "integracion",
    email: "owner@example.test", fullName: "Owner Test",
    password: "ClaveSeguraIntegracion123!"
  };
  const setupResults = await Promise.all([
    request("/api/setup/initial", { method: "POST", auth: false, setup: true, body: setupBody }),
    request("/api/setup/initial", { method: "POST", auth: false, setup: true, body: setupBody })
  ]);
  const setup = setupResults.find(result => result.status === 201);
  assert.ok(setup, "Una sola solicitud concurrente debe crear el comercio inicial.");
  assert.deepEqual(setupResults.map(result => result.status).sort(), [201, 409]);
  assert.ok(cookie, "El alta inicial debe crear una cookie de sesión.");
  const primaryCookie = cookie;

  const repeatedSetup = await request("/api/setup/initial", {
    method: "POST", auth: false, setup: true,
    body: {
      tenantName: "Segundo comercio", slug: "segundo",
      email: "second@example.test", fullName: "Second Owner",
      password: "ClaveSeguraIntegracion123!"
    }
  });
  assert.equal(repeatedSetup.status, 409, "El alta inicial no debe poder repetirse.");

  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute",
    "gestion-comercios-api-test", "--local", "--config", "backend/wrangler.api-test.toml",
    "--file", "backend/tests/seed_second_tenant.sql"
  ], { stdio: "pipe" });

  const invalidLogin = await request("/api/auth/login", {
    method: "POST", auth: false,
    body: { tenantSlug: "integracion", email: "owner@example.test", password: "incorrecta" }
  });
  assert.equal(invalidLogin.status, 401, "Las credenciales incorrectas deben rechazarse.");

  const me = await request("/api/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.data.user.role, "owner");
  assert.equal(me.data.tenant.slug, "integracion");

  const profileSaved = await request("/api/business-profile", {
    method: "PATCH",
    body: {
      commercialName: "Rotisería de prueba", legalName: "Prueba SRL",
      cuit: "20-12345678-9", address: "Calle 123, Buenos Aires",
      ivaCondition: "Responsable inscripto", phone: "1112345678",
      email: "contacto@example.test"
    }
  });
  assert.equal(profileSaved.status, 200, JSON.stringify(profileSaved.data));
  const profile = await request("/api/business-profile");
  assert.equal(profile.data.profile.commercialName, "Rotisería de prueba");
  assert.equal(profile.data.profile.cuit, "20-12345678-9");

  const category = await request("/api/categories", {
    method: "POST", body: { name: "Empanadas" }
  });
  assert.equal(category.status, 201, JSON.stringify(category.data));
  const categoryId = category.data.category.id;

  const product = await request("/api/products", {
    method: "POST",
    body: { name: "Empanada de carne", categoryId, priceArs: 1500, stockQuantity: 10 }
  });
  assert.equal(product.status, 201, JSON.stringify(product.data));
  const productId = product.data.product.id;

  const opened = await request("/api/cash/open", {
    method: "POST", body: { shift: "day", openingAmountArs: 10000 }
  });
  assert.equal(opened.status, 201, JSON.stringify(opened.data));

  const saleBody = {
    requestId: "sale_integration_001",
    items: [{ productId, quantity: 2 }],
    discountArs: 500, extraArs: 200, paymentMethod: "cash", receivedArs: 3000, notes: "Sin cebolla"
  };
  const sale = await request("/api/sales", { method: "POST", body: saleBody });
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  assert.equal(sale.data.sale.totalArs, 2700);
  assert.equal(sale.data.sale.changeArs, 300);

  const retry = await request("/api/sales", { method: "POST", body: saleBody });
  assert.equal(retry.status, 200, JSON.stringify(retry.data));
  assert.equal(retry.data.duplicate, true);
  assert.equal(retry.data.sale.id, sale.data.sale.id);

  let catalog = await request("/api/products");
  assert.equal(catalog.data.products.find(p => p.id === productId).stockQuantity, 8);

  const insufficientStock = await request("/api/sales", {
    method: "POST",
    body: {
      ...saleBody, requestId: "sale_insufficient_001",
      items: [{ productId, quantity: 100 }], discountArs: 0, extraArs: 0,
      receivedArs: 200000
    }
  });
  assert.equal(insufficientStock.status, 409);

  const duplicateOpen = await request("/api/cash/open", {
    method: "POST", body: { shift: "night", openingAmountArs: 5000 }
  });
  assert.equal(duplicateOpen.status, 409);

  const detail = await request("/api/sales?id=" + encodeURIComponent(sale.data.sale.id));
  assert.equal(detail.status, 200);
  assert.equal(detail.data.sale.items.length, 1);
  assert.equal(detail.data.sale.notes, "Sin cebolla");

  const voided = await request("/api/sales/void", {
    method: "POST", body: { saleId: sale.data.sale.id, reason: "Prueba de anulación" }
  });
  assert.equal(voided.status, 200, JSON.stringify(voided.data));

  catalog = await request("/api/products");
  assert.equal(catalog.data.products.find(p => p.id === productId).stockQuantity, 10);

  const confirmedSale = await request("/api/sales", {
    method: "POST",
    body: {
      requestId: "sale_confirmed_002",
      items: [{ productId, quantity: 1 }],
      discountArs: 0, extraArs: 0, paymentMethod: "cash", receivedArs: 1500
    }
  });
  assert.equal(confirmedSale.status, 201, JSON.stringify(confirmedSale.data));

  const history = await request("/api/cash/history");
  assert.equal(history.status, 200);
  assert.equal(history.data.cashSessions[0].voidCount, 1);
  assert.equal(history.data.cashSessions[0].salesCount, 1);

  const closed = await request("/api/cash/close", {
    method: "POST", body: { closingAmountArs: 11500 }
  });
  assert.equal(closed.status, 200, JSON.stringify(closed.data));
  assert.equal(closed.data.summary.expectedAmountArs, 11500);

  const saleAfterClose = await request("/api/sales", {
    method: "POST", body: { ...saleBody, requestId: "sale_after_close_001" }
  });
  assert.equal(saleAfterClose.status, 409);

  const secondLogin = await request("/api/auth/login", {
    method: "POST", auth: false,
    body: { tenantSlug: "segundo-comercio", email: "owner@segundo.example.test", password: "SecondTenantPassword123!" }
  });
  assert.equal(secondLogin.status, 200, JSON.stringify(secondLogin.data));
  const secondCookie = cookie;
  const secondCatalog = await request("/api/products", { sessionCookie: secondCookie });
  assert.equal(secondCatalog.status, 200);
  assert.deepEqual(secondCatalog.data.products.map(item => item.id), ["product-second"]);

  const firstCatalogFromSecond = await request("/api/products", { sessionCookie: secondCookie });
  assert.equal(firstCatalogFromSecond.data.products.some(item => item.id === productId), false,
    "El catálogo del segundo comercio no debe incluir productos del primero.");
  const foreignSale = await request("/api/sales?id=" + encodeURIComponent(confirmedSale.data.sale.id), {
    sessionCookie: secondCookie
  });
  assert.equal(foreignSale.status, 404, "Una sesión no debe poder consultar ventas de otro comercio.");
  const foreignVoid = await request("/api/sales/void", {
    method: "POST", sessionCookie: secondCookie,
    body: { saleId: confirmedSale.data.sale.id, reason: "Intento entre comercios" }
  });
  assert.equal(foreignVoid.status, 404, "Una sesión no debe poder anular ventas de otro comercio.");
  const foreignProductUpdate = await request("/api/products?id=product-second", {
    method: "PATCH", sessionCookie: primaryCookie,
    body: { name: "Producto manipulado", priceArs: 1 }
  });
  assert.equal(foreignProductUpdate.status, 404, "Una sesión no debe poder modificar productos de otro comercio.");
  const secondProductAfterAttempt = await request("/api/products", { sessionCookie: secondCookie });
  assert.equal(secondProductAfterAttempt.data.products[0].name, "Producto del segundo comercio");

  cookie = primaryCookie;

  const logout = await request("/api/auth/logout", { method: "POST", body: {} });
  assert.equal(logout.status, 200);
  const afterLogout = await request("/api/auth/me");
  assert.equal(afterLogout.status, 401);

  const login = await request("/api/auth/login", {
    method: "POST", auth: false,
    body: { tenantSlug: "integracion", email: "owner@example.test", password: "ClaveSeguraIntegracion123!" }
  });
  assert.equal(login.status, 200, JSON.stringify(login.data));
  const afterLogin = await request("/api/auth/me");
  assert.equal(afterLogin.status, 200);

  await request("/api/auth/logout", { method: "POST", body: {} });
  console.log("API integration: setup, login, sesión, aislamiento entre comercios, catálogo, caja, venta, idempotencia, stock, anulación, cierre y logout: OK.");
} finally {
  if (child.pid && !isWindows) {
    try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); }
  } else child.kill("SIGTERM");
}
