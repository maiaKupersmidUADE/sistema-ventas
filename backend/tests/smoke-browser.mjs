import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const apiBase = "http://localhost:8791";
const webBase = "http://localhost:8792";
const origin = webBase;
const secret = "integration-test-secret";
const isWindows = process.platform === "win32";
const children = [];
let cookie = "";
let browser;

function start(args) {
  const child = spawn(process.execPath, args, { stdio: "ignore", detached: !isWindows });
  children.push(child);
  return child;
}
async function waitFor(url) {
  for (let i = 0; i < 60; i++) {
    try { const response = await fetch(url); if (response.ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error("No inició el servicio: " + url);
}
async function api(path, { method = "GET", body, auth = true, setup = false } = {}) {
  const headers = { Origin: origin };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && cookie) headers.Cookie = cookie;
  if (setup) headers["X-Setup-Secret"] = secret;
  const response = await fetch(apiBase + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

try {
  start(["node_modules/wrangler/bin/wrangler.js", "dev", "--config", "backend/wrangler.browser-test.toml", "--port", "8791", "--var", "SETUP_SECRET:integration-test-secret", "--var", "APP_ORIGIN:http://localhost:8792"]);
  start(["node_modules/http-server/bin/http-server", ".", "-p", "8792", "-c-1"]);
  await waitFor(apiBase + "/api/health");
  await waitFor(webBase);

  const setup = await api("/api/setup/initial", {
    method: "POST", auth: false, setup: true,
    body: {
      tenantName: "Pepinos Browser Test", slug: "pepinos-browser-test",
      email: "browser@example.test", fullName: "Browser Test",
      password: "ClaveSeguraBrowser123!"
    }
  });
  assert.equal(setup.status, 201, JSON.stringify(setup.data));

  const category = await api("/api/categories", { method: "POST", body: { name: "Empanadas" } });
  assert.equal(category.status, 201, JSON.stringify(category.data));
  const product = await api("/api/products", {
    method: "POST",
    body: { name: "Empanada de carne", categoryId: category.data.category.id, priceArs: 1500, stockQuantity: 5 }
  });
  assert.equal(product.status, 201, JSON.stringify(product.data));
  await api("/api/cash/open", { method: "POST", body: { shift: "day", openingAmountArs: 10000 } });

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.route("**/js/config.js", route => route.fulfill({
    status: 200,
    contentType: "application/javascript",
    body: `window.API_BASE_URL = "${apiBase}";`
  }));
  await page.goto(webBase + "/?api=1");
  await page.locator("#loginScreen:not([hidden])").waitFor();
  await page.locator("#loginTenant").fill("pepinos-browser-test");
  await page.locator("#loginEmail").fill("browser@example.test");
  await page.locator("#loginPassword").fill("ClaveSeguraBrowser123!");
  await page.locator("#loginSubmit").click();

  await page.locator("#loginScreen").waitFor({ state: "hidden" });
  await page.locator("#productGrid [data-category]").first().waitFor();
  await page.locator("#productGrid [data-category]").first().click();
  await page.locator("#productGrid [data-add]").first().click();
  assert.equal((await page.locator("#orderCount").textContent()).trim(), "1");
  assert.equal((await page.locator("#total").textContent()).includes("1.500"), true);

  await page.locator("#checkout").click();
  await page.locator("#payModal.show").waitFor();
  await page.locator("#print").uncheck();
  await page.locator("#payForm .modal-footer button.btn-main").click();
  await page.waitForFunction(() => document.getElementById("toastText")?.textContent.includes("Venta confirmada correctamente"));
  await page.locator("#payModal.show").waitFor({ state: "hidden" });

  const sales = await api("/api/sales?limit=10");
  assert.equal(sales.status, 200);
  assert.equal(sales.data.sales.length, 1);
  let catalog = await api("/api/products");
  assert.equal(catalog.data.products[0].stockQuantity, 4);

  await page.locator('[data-view="productos"]').click();
  await page.locator("#newManageCategory").click();
  await page.locator("#categoryModal.show").waitFor();
  await page.locator("#categoryName").fill("Pastas");
  await page.locator("#categoryForm button[type=submit]").click();
  await page.waitForFunction(() => document.getElementById("toastText")?.textContent.includes("Categoría creada"));
  await page.locator("#categoryModal.show").waitFor({ state: "hidden" });

  await page.locator('#manageSections [data-edit]').first().click();
  await page.locator("#productModal.show").waitFor();
  await page.locator("#pPrice").fill("1600");
  await page.locator("#productForm .modal-footer button.btn-main").click();
  await page.waitForFunction(() => document.getElementById("toastText")?.textContent.includes("Producto guardado correctamente"));
  await page.locator("#productModal.show").waitFor({ state: "hidden" });
  catalog = await api("/api/products");
  assert.equal(catalog.data.products.find(p => p.id === product.data.product.id).priceArs, 1600);

  await page.locator('[data-view="caja"]').click();
  await page.locator("#withdrawAmount").fill("200");
  await page.locator("#withdrawReason").fill("Compra de insumos");
  await page.locator("#withdrawAction").click();
  await page.waitForFunction(() => document.getElementById("toastText")?.textContent.includes("Retiro registrado"));
  const cashAfterWithdrawal = await api("/api/cash/current");
  assert.equal(cashAfterWithdrawal.data.cashSession.withdrawals, 200);

  page.on("dialog", async dialog => {
    if (dialog.type() === "prompt" && dialog.message().includes("Motivo")) await dialog.accept("Prueba de anulación desde navegador");
    else if (dialog.type() === "prompt") await dialog.accept("9800");
    else await dialog.accept();
  });
  await page.locator('[data-view="historial"]').click();
  await page.locator("#cashHistoryRows [data-cash-details]").first().click();
  await page.locator("#cashDetailModal.show").waitFor();
  await page.locator("#cashDetailContent [data-sale-details]").first().click();
  const printPopupPromise = page.waitForEvent("popup");
  await page.locator("#cashDetailContent [data-print-sale]").click();
  const printPage = await printPopupPromise;
  await printPage.waitForFunction(() => document.body?.innerText.includes("COMANDA INTERNA"));
  assert.match(await printPage.locator("body").innerText(), /COMANDA INTERNA/);
  await printPage.close();
  await page.locator("#cashDetailContent [data-void-sale]").waitFor();
  await page.locator("#cashDetailContent [data-void-sale]").click();
  await page.waitForFunction(() => document.getElementById("toastText")?.textContent.includes("Venta anulada"));
  catalog = await api("/api/products");
  assert.equal(catalog.data.products.find(p => p.id === product.data.product.id).stockQuantity, 5);
  await page.locator("#cashDetailModal .btn-close").click();
  await page.locator("#cashDetailModal.show").waitFor({ state: "hidden" });

  await page.locator('[data-view="caja"]').click();
  await page.locator("#cashAction").click();
  await page.waitForFunction(() => document.getElementById("toastText")?.textContent.includes("Caja cerrada"));
  const currentCash = await api("/api/cash/current");
  assert.equal(currentCash.data.cashSession, null);

  await page.locator("#logoutButton").click();
  await page.locator("#loginScreen:not([hidden])").waitFor();
  console.log("Browser integration: login, catálogo, carrito, pago, productos, categorías, retiros, historial, anulación, cierre y logout: OK.");
} finally {
  if (browser) await browser.close();
  for (const child of children) {
    if (child.pid && !isWindows) {
      try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); }
    } else child.kill("SIGTERM");
  }
}
