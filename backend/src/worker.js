const SESSION_COOKIE = "gestion_session";
const SESSION_DAYS = 7;
const PASSWORD_ITERATIONS = 310000;

function json(data, status = 200, headers = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
    });
}

function corsHeaders(request, env) {
    const origin = request.headers.get("Origin");
    const allowed = env.APP_ORIGIN;
    if (!origin || !allowed || origin !== allowed) return {};
    return {
        "Access-Control-Allow-Origin": allowed,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type, X-Setup-Secret",
        "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
        "Vary": "Origin"
    };
}

function trustedOrigin(request, env) { return Boolean(env.APP_ORIGIN && request.headers.get('Origin') === env.APP_ORIGIN); }

function withCors(response, headers) {
    const merged = new Headers(response.headers);
    for (const [key, value] of Object.entries(headers)) merged.set(key, value);
    return new Response(response.body, { status: response.status, headers: merged });
}

function randomId() {
    return crypto.randomUUID();
}

function randomToken() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(value) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function toBase64(bytes) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
}

async function hashPassword(password, salt, iterations = PASSWORD_ITERATIONS) {
    const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
        { name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations, hash: "SHA-256" },
        material,
        256
    );
    return toBase64(new Uint8Array(bits));
}

function cookie(value, maxAge) {
    return `${SESSION_COOKIE}=${value}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=${maxAge}`;
}

function clearCookie() {
    return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0`;
}

function getCookie(request, name) {
    const cookies = request.headers.get("Cookie") || "";
    const entry = cookies.split(";").map(value => value.trim()).find(value => value.startsWith(name + "="));
    return entry ? entry.slice(name.length + 1) : null;
}

async function readJson(request) {
    try {
        return await request.json();
    } catch {
        return null;
    }
}

async function createSession(db, userId, tenantId) {
    const token = randomToken();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
    await db.prepare(
        "INSERT INTO sessions (id, user_id, tenant_id, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(randomId(), userId, tenantId, await sha256(token), expiresAt).run();
    return token;
}

async function currentUser(request, env) {
    const token = getCookie(request, SESSION_COOKIE);
    if (!token) return null;
    const tokenHash = await sha256(token);
    return env.DB.prepare(`
        SELECT users.id, users.email, users.full_name, memberships.tenant_id,
               tenants.name AS tenant_name, tenants.slug AS tenant_slug, memberships.role
        FROM sessions
        JOIN users ON users.id = sessions.user_id
        JOIN memberships ON memberships.user_id = users.id AND memberships.tenant_id = sessions.tenant_id
        JOIN tenants ON tenants.id = sessions.tenant_id
        WHERE sessions.token_hash = ?
          AND julianday(sessions.expires_at) > julianday('now')
          AND users.status = 'active'
          AND tenants.status = 'active'
        LIMIT 1
    `).bind(tokenHash).first();
}

async function handleSetup(request, env) {
    if (!env.SETUP_SECRET || request.headers.get("X-Setup-Secret") !== env.SETUP_SECRET) {
        return json({ error: "No autorizado." }, 401);
    }
    const body = await readJson(request);
    if (!body || typeof body.tenantName !== "string" || typeof body.slug !== "string" ||
        typeof body.email !== "string" || typeof body.fullName !== "string" ||
        typeof body.password !== "string") {
        return json({ error: "Faltan datos obligatorios." }, 400);
    }
    const tenantName = body.tenantName.trim();
    const slug = body.slug.trim().toLowerCase();
    const email = body.email.trim().toLowerCase();
    const fullName = body.fullName.trim();
    const password = body.password;
    if (tenantName.length < 2 || tenantName.length > 80 ||
        !/^[a-z0-9-]{3,40}$/.test(slug) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        fullName.length < 2 || password.length < 12 || password.length > 200) {
        return json({ error: "Revisá los datos. La contraseña debe tener al menos 12 caracteres." }, 400);
    }
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM tenants").first();
    if (count.total !== 0) return json({ error: "La configuración inicial ya fue realizada." }, 409);

    const tenantId = randomId();
    const userId = randomId();
    const salt = randomToken();
    const passwordHash = await hashPassword(password, salt);
    try {
        await env.DB.batch([
            env.DB.prepare("INSERT INTO bootstrap_state (id) VALUES (1)"),
            env.DB.prepare("INSERT INTO tenants (id, name, slug) VALUES (?, ?, ?)").bind(tenantId, tenantName, slug),
            env.DB.prepare("INSERT INTO users (id, email, full_name, password_hash, password_salt, password_iterations) VALUES (?, ?, ?, ?, ?, ?)")
                .bind(userId, email, fullName, passwordHash, salt, PASSWORD_ITERATIONS),
            env.DB.prepare("INSERT INTO memberships (id, tenant_id, user_id, role) VALUES (?, ?, ?, 'owner')")
                .bind(randomId(), tenantId, userId)
        ]);
    } catch (error) {
        const initialized = await env.DB.prepare("SELECT id FROM bootstrap_state WHERE id = 1").first();
        if (initialized) return json({ error: "La configuración inicial ya fue realizada." }, 409);
        throw error;
    }
    const token = await createSession(env.DB, userId, tenantId);
    return json({ ok: true, tenant: { id: tenantId, name: tenantName, slug }, user: { id: userId, email, fullName, role: "owner" } }, 201, {
        "Set-Cookie": cookie(token, SESSION_DAYS * 86400)
    });
}

async function handleLogin(request, env) {
    const body = await readJson(request);
    if (!body || typeof body.email !== "string" || typeof body.password !== "string" ||
        typeof body.tenantSlug !== "string") return json({ error: "Completá comercio, email y contraseña." }, 400);
    const email = body.email.trim().toLowerCase();
    const slug = body.tenantSlug.trim().toLowerCase();
    const row = await env.DB.prepare(`
        SELECT users.id, users.email, users.full_name, users.password_hash, users.password_salt,
               users.password_iterations, memberships.tenant_id, memberships.role,
               tenants.name AS tenant_name, tenants.slug AS tenant_slug
        FROM users
        JOIN memberships ON memberships.user_id = users.id
        JOIN tenants ON tenants.id = memberships.tenant_id
        WHERE users.email = ? AND tenants.slug = ?
          AND users.status = 'active' AND tenants.status = 'active'
        LIMIT 1
    `).bind(email, slug).first();
    if (!row) return json({ error: "Credenciales incorrectas." }, 401);
    const attempt = await hashPassword(body.password, row.password_salt, row.password_iterations);
    if (attempt !== row.password_hash) return json({ error: "Credenciales incorrectas." }, 401);
    const token = await createSession(env.DB, row.id, row.tenant_id);
    return json({
        ok: true,
        user: { id: row.id, email: row.email, fullName: row.full_name, role: row.role },
        tenant: { id: row.tenant_id, name: row.tenant_name, slug: row.tenant_slug }
    }, 200, { "Set-Cookie": cookie(token, SESSION_DAYS * 86400) });
}

async function handleMe(request, env) {
    const user = await currentUser(request, env);
    if (!user) return json({ authenticated: false }, 401);
    return json({
        authenticated: true,
        user: { id: user.id, email: user.email, fullName: user.full_name, role: user.role },
        tenant: { id: user.tenant_id, name: user.tenant_name, slug: user.tenant_slug }
    });
}

async function handleLogout(request, env) {
    const token = getCookie(request, SESSION_COOKIE);
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
}

function canManageBusiness(user) { return ['owner', 'admin'].includes(user.role); }

async function handleBusinessProfile(request, env, user) {
    if (request.method === 'GET') {
        const profile = await env.DB.prepare(`
            SELECT name AS commercialName, legal_name AS legalName, cuit,
                   business_address AS address, iva_condition AS ivaCondition,
                   phone, contact_email AS email
            FROM tenants WHERE id = ?
        `).bind(user.tenant_id).first();
        return json({ profile });
    }
    if (request.method !== 'PATCH') return json({ error: 'Método no permitido.' }, 405);
    if (!canManageBusiness(user)) return json({ error: 'Solo el titular o administrador puede modificar los datos del comercio.' }, 403);
    const body = await readJson(request);
    const fields = {
        commercialName: typeof body?.commercialName === 'string' ? body.commercialName.trim() : '',
        legalName: typeof body?.legalName === 'string' ? body.legalName.trim() : '',
        cuit: typeof body?.cuit === 'string' ? body.cuit.trim() : '',
        address: typeof body?.address === 'string' ? body.address.trim() : '',
        ivaCondition: typeof body?.ivaCondition === 'string' ? body.ivaCondition.trim() : '',
        phone: typeof body?.phone === 'string' ? body.phone.trim() : '',
        email: typeof body?.email === 'string' ? body.email.trim() : ''
    };
    if (fields.commercialName.length < 2 || fields.commercialName.length > 80 ||
        fields.legalName.length > 120 || fields.cuit.length > 20 ||
        fields.address.length > 180 || fields.ivaCondition.length > 60 ||
        fields.phone.length > 40 || fields.email.length > 120 ||
        (fields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) ||
        (fields.cuit && !/^\d{2}-?\d{8}-?\d$/.test(fields.cuit))) {
        return json({ error: 'Revisá los datos. El nombre comercial es obligatorio; el CUIT debe tener 11 dígitos y el email debe ser válido.' }, 400);
    }
    await env.DB.prepare(`
        UPDATE tenants
        SET name = ?, legal_name = ?, cuit = ?, business_address = ?,
            iva_condition = ?, phone = ?, contact_email = ?
        WHERE id = ?
    `).bind(fields.commercialName, fields.legalName || null, fields.cuit || null,
        fields.address || null, fields.ivaCondition || null, fields.phone || null,
        fields.email || null, user.tenant_id).run();
    return json({ profile: fields });
}

function canManageCatalog(user) { return ['owner', 'admin', 'manager'].includes(user.role); }
async function handleCategories(request, env, user) {
    if (request.method === 'GET') {
        const result = await env.DB.prepare('SELECT id, name, sort_order AS sortOrder, active FROM categories WHERE tenant_id = ? ORDER BY sort_order, name').bind(user.tenant_id).all();
        return json({ categories: result.results || [] });
    }
    if (!canManageCatalog(user)) return json({ error: 'No tenés permiso para administrar categorías.' }, 403);
    if (request.method === 'POST') {
        const body = await readJson(request);
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        if (name.length < 2 || name.length > 60) return json({ error: 'El nombre debe tener entre 2 y 60 caracteres.' }, 400);
        const id = randomId();
        try { await env.DB.prepare('INSERT INTO categories (id, tenant_id, name) VALUES (?, ?, ?)').bind(id, user.tenant_id, name).run(); }
        catch { return json({ error: 'Ya existe una categoría con ese nombre.' }, 409); }
        return json({ category: { id, name, active: 1, sortOrder: 0 } }, 201);
    }
    return json({ error: 'Método no permitido.' }, 405);
}
async function handleProducts(request, env, user) {
    if (request.method === 'GET') {
        const result = await env.DB.prepare('SELECT p.id, p.category_id AS categoryId, c.name AS categoryName, p.name, p.description, p.price_ars AS priceArs, p.stock_quantity AS stockQuantity, p.active FROM products p LEFT JOIN categories c ON c.id = p.category_id AND c.tenant_id = p.tenant_id WHERE p.tenant_id = ? ORDER BY p.name').bind(user.tenant_id).all();
        return json({ products: result.results || [] });
    }
    if (!canManageCatalog(user)) return json({ error: 'No tenés permiso para administrar productos.' }, 403);
    if (request.method === 'POST') {
        const body = await readJson(request);
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        const description = typeof body?.description === 'string' ? body.description.trim() : null;
        const categoryId = typeof body?.categoryId === 'string' && body.categoryId ? body.categoryId : null;
        const priceArs = body?.priceArs;
        const stockQuantity = body?.stockQuantity === null || body?.stockQuantity === undefined || body?.stockQuantity === '' ? null : Number(body.stockQuantity);
        if (name.length < 2 || name.length > 100 || !Number.isSafeInteger(priceArs) || priceArs < 0 || (stockQuantity !== null && (!Number.isSafeInteger(stockQuantity) || stockQuantity < 0))) return json({ error: 'Revisá nombre, precio y stock. Los importes se envían en pesos enteros.' }, 400);
        if (categoryId) { const category = await env.DB.prepare('SELECT id FROM categories WHERE id = ? AND tenant_id = ? AND active = 1').bind(categoryId, user.tenant_id).first(); if (!category) return json({ error: 'La categoría no existe o está inactiva.' }, 400); }
        const id = randomId();
        await env.DB.prepare('INSERT INTO products (id, tenant_id, category_id, name, description, price_ars, stock_quantity) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, user.tenant_id, categoryId, name, description, priceArs, stockQuantity).run();
        return json({ product: { id, categoryId, name, description, priceArs, stockQuantity, active: 1 } }, 201);
    }
    const id = new URL(request.url).searchParams.get('id');
    if (!id) return json({ error: 'Falta el identificador del producto.' }, 400);
    if (request.method === 'PATCH') {
        const body = await readJson(request);
        const current = await env.DB.prepare('SELECT * FROM products WHERE id = ? AND tenant_id = ?').bind(id, user.tenant_id).first();
        if (!current) return json({ error: 'Producto no encontrado.' }, 404);
        const name = body?.name === undefined ? current.name : (typeof body.name === 'string' ? body.name.trim() : '');
        const description = body?.description === undefined ? current.description : (typeof body.description === 'string' ? body.description.trim() : null);
        const categoryId = body?.categoryId === undefined ? current.category_id : (body.categoryId || null);
        const priceArs = body?.priceArs === undefined ? current.price_ars : body.priceArs;
        const stockQuantity = body?.stockQuantity === undefined ? current.stock_quantity : (body.stockQuantity === '' ? null : body.stockQuantity);
        const active = body?.active === undefined ? current.active : (body.active ? 1 : 0);
        if (name.length < 2 || name.length > 100 || !Number.isSafeInteger(priceArs) || priceArs < 0 || (stockQuantity !== null && (!Number.isSafeInteger(stockQuantity) || stockQuantity < 0))) return json({ error: 'Revisá nombre, precio y stock.' }, 400);
        if (categoryId) { const category = await env.DB.prepare('SELECT id FROM categories WHERE id = ? AND tenant_id = ? AND active = 1').bind(categoryId, user.tenant_id).first(); if (!category) return json({ error: 'La categoría no existe o está inactiva.' }, 400); }
        await env.DB.prepare('UPDATE products SET category_id = ?, name = ?, description = ?, price_ars = ?, stock_quantity = ?, active = ?, updated_at = datetime(\'now\') WHERE id = ? AND tenant_id = ?').bind(categoryId, name, description, priceArs, stockQuantity, active, id, user.tenant_id).run();
        return json({ ok: true });
    }
    if (request.method === 'DELETE') { await env.DB.prepare('UPDATE products SET active = 0, updated_at = datetime(\'now\') WHERE id = ? AND tenant_id = ?').bind(id, user.tenant_id).run(); return json({ ok: true }); }
    return json({ error: 'Método no permitido.' }, 405);
}


function canOperateCash(user) { return ['owner', 'admin', 'manager', 'cashier'].includes(user.role); }
function canCloseCash(user) { return ['owner', 'admin', 'manager'].includes(user.role); }
function validMoney(value) { return Number.isSafeInteger(value) && value >= 0; }

async function getOpenCash(env, tenantId) {
    return env.DB.prepare("SELECT * FROM cash_sessions WHERE tenant_id = ? AND status = 'open' ORDER BY opened_at DESC LIMIT 1").bind(tenantId).first();
}

async function handleCash(request, env, user, action) {
    if (!canOperateCash(user)) return json({ error: 'No tenés permiso para operar caja.' }, 403);
    if (action === 'history' && request.method === 'GET') {
        const rows = await env.DB.prepare(`
            SELECT c.id, c.shift, c.status, c.opened_at AS openedAt, c.closed_at AS closedAt,
                   c.opening_amount_ars AS openingAmountArs, c.closing_amount_ars AS closingAmountArs,
                   COALESCE(SUM(CASE WHEN s.status = 'confirmed' THEN s.total_ars ELSE 0 END), 0) AS salesTotal,
                   COUNT(CASE WHEN s.status = 'confirmed' THEN 1 END) AS salesCount,
                   COALESCE(SUM(CASE WHEN s.status = 'voided' THEN 1 ELSE 0 END), 0) AS voidCount,
                   COALESCE(SUM(CASE WHEN s.status = 'confirmed' AND s.payment_method = 'cash' THEN s.total_ars ELSE 0 END), 0) AS cashSales,
                   COALESCE((SELECT SUM(amount_ars) FROM cash_movements m WHERE m.tenant_id = c.tenant_id AND m.cash_session_id = c.id AND m.type = 'withdrawal'), 0) AS withdrawals
            FROM cash_sessions c
            LEFT JOIN sales s ON s.tenant_id = c.tenant_id AND s.cash_session_id = c.id
            WHERE c.tenant_id = ?
            GROUP BY c.id
            ORDER BY c.opened_at DESC
            LIMIT 100
        `).bind(user.tenant_id).all();
        const movements = await env.DB.prepare(`
            SELECT id, cash_session_id AS cashSessionId, amount_ars AS amountArs,
                   reason, created_at AS createdAt
            FROM cash_movements
            WHERE tenant_id = ? AND type = 'withdrawal'
            ORDER BY created_at DESC
        `).bind(user.tenant_id).all();
        const withdrawalsBySession = new Map();
        for (const movement of movements.results || []) {
            const list = withdrawalsBySession.get(movement.cashSessionId) || [];
            list.push(movement);
            withdrawalsBySession.set(movement.cashSessionId, list);
        }
        return json({ cashSessions: (rows.results || []).map(session => ({
            ...session,
            withdrawalDetails: withdrawalsBySession.get(session.id) || []
        })) });
    }
    if (action === 'current' && request.method === 'GET') {
        const session = await getOpenCash(env, user.tenant_id);
        if (!session) return json({ cashSession: null });
        const totals = await env.DB.prepare(`
            SELECT
                COALESCE(SUM(CASE WHEN s.payment_method = 'cash' AND s.status = 'confirmed' THEN s.total_ars ELSE 0 END), 0) AS cashSales,
                COALESCE(SUM(CASE WHEN s.status = 'confirmed' THEN s.total_ars ELSE 0 END), 0) AS salesTotal,
                COUNT(CASE WHEN s.status = 'confirmed' THEN 1 END) AS salesCount,
                COALESCE(SUM(CASE WHEN s.payment_method = 'debit' AND s.status = 'confirmed' THEN s.total_ars ELSE 0 END), 0) AS debitSales,
                COALESCE(SUM(CASE WHEN s.payment_method = 'credit' AND s.status = 'confirmed' THEN s.total_ars ELSE 0 END), 0) AS creditSales,
                COALESCE(SUM(CASE WHEN s.payment_method = 'transfer' AND s.status = 'confirmed' THEN s.total_ars ELSE 0 END), 0) AS transferSales,
                COALESCE((SELECT SUM(amount_ars) FROM cash_movements WHERE tenant_id = ? AND cash_session_id = ? AND type = 'withdrawal'), 0) AS withdrawals
            FROM sales s WHERE s.tenant_id = ? AND s.cash_session_id = ?
        `).bind(user.tenant_id, session.id, user.tenant_id, session.id).first();
        return json({ cashSession: {
            ...session,
            cashSales: totals.cashSales,
            salesTotal: totals.salesTotal,
            salesCount: totals.salesCount,
            debitSales: totals.debitSales,
            creditSales: totals.creditSales,
            transferSales: totals.transferSales,
            withdrawals: totals.withdrawals,
            expectedAmount: session.opening_amount_ars + totals.cashSales - totals.withdrawals
        } });
    }
    if (action === 'open' && request.method === 'POST') {
        const body = await readJson(request);
        if (!body || !['day', 'night'].includes(body.shift) || !validMoney(body.openingAmountArs)) return json({ error: 'Indicá turno y monto inicial válido.' }, 400);
        const existing = await getOpenCash(env, user.tenant_id);
        if (existing) return json({ error: 'Ya hay una caja abierta. Cerrala antes de abrir otra.', cashSessionId: existing.id }, 409);
        const id = randomId();
        try {
            await env.DB.batch([
                env.DB.prepare("INSERT INTO cash_sessions (id, tenant_id, opened_by, shift, opening_amount_ars) VALUES (?, ?, ?, ?, ?)")
                    .bind(id, user.tenant_id, user.id, body.shift, body.openingAmountArs),
                env.DB.prepare("INSERT INTO audit_log (id, tenant_id, user_id, action, entity_type, entity_id, details_json) VALUES (?, ?, ?, 'cash.opened', 'cash_session', ?, ?)")
                    .bind(randomId(), user.tenant_id, user.id, id, JSON.stringify({ shift: body.shift, openingAmountArs: body.openingAmountArs }))
            ]);
        } catch {
            return json({ error: 'No se pudo abrir la caja. Verificá si ya existe una caja abierta.' }, 409);
        }
        return json({ cashSession: { id, shift: body.shift, openingAmountArs: body.openingAmountArs, status: 'open' } }, 201);
    }
    if (action === 'close' && request.method === 'POST') {
        if (!canCloseCash(user)) return json({ error: 'Solo un responsable puede cerrar la caja.' }, 403);
        const body = await readJson(request);
        if (!body || !validMoney(body.closingAmountArs)) return json({ error: 'Indicá el efectivo contado al cierre.' }, 400);
        const session = await getOpenCash(env, user.tenant_id);
        if (!session) return json({ error: 'No hay una caja abierta.' }, 409);
        const closedAt = new Date().toISOString();
        const results = await env.DB.batch([
            env.DB.prepare("UPDATE cash_sessions SET closing_amount_ars = ?, closed_by = ?, status = 'closed', closed_at = ? WHERE id = ? AND tenant_id = ? AND status = 'open'")
                .bind(body.closingAmountArs, user.id, closedAt, session.id, user.tenant_id),
            env.DB.prepare(`
                SELECT
                    COALESCE((SELECT SUM(total_ars) FROM sales WHERE tenant_id = ? AND cash_session_id = ? AND payment_method = 'cash' AND status = 'confirmed'), 0) AS cashSales,
                    COALESCE((SELECT SUM(amount_ars) FROM cash_movements WHERE tenant_id = ? AND cash_session_id = ? AND type = 'withdrawal'), 0) AS withdrawals
            `).bind(user.tenant_id, session.id, user.tenant_id, session.id)
        ]);
        if (!results[0]?.meta?.changes) return json({ error: 'La caja ya fue cerrada.' }, 409);
        const totals = results[1]?.results?.[0] || { cashSales: 0, withdrawals: 0 };
        const expected = session.opening_amount_ars + totals.cashSales - totals.withdrawals;
        await env.DB.prepare("INSERT INTO audit_log (id, tenant_id, user_id, action, entity_type, entity_id, details_json) VALUES (?, ?, ?, 'cash.closed', 'cash_session', ?, ?)")
            .bind(randomId(), user.tenant_id, user.id, session.id, JSON.stringify({ expectedAmountArs: expected, closingAmountArs: body.closingAmountArs, differenceArs: body.closingAmountArs - expected })).run();
        return json({ ok: true, summary: { openingAmountArs: session.opening_amount_ars, cashSales: totals.cashSales, withdrawals: totals.withdrawals, expectedAmountArs: expected, closingAmountArs: body.closingAmountArs, differenceArs: body.closingAmountArs - expected } });
    }
    if (action === 'movement' && request.method === 'POST') {
        const body = await readJson(request);
        const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
        if (!validMoney(body?.amountArs) || body.amountArs === 0 || reason.length < 3 || reason.length > 200) return json({ error: 'El importe debe ser mayor a cero y el motivo es obligatorio.' }, 400);
        if (body.type !== 'withdrawal') return json({ error: 'Tipo de movimiento no válido.' }, 400);
        const session = await getOpenCash(env, user.tenant_id);
        if (!session) return json({ error: 'Necesitás una caja abierta.' }, 409);
        const id = randomId();
        try {
            await env.DB.batch([
                env.DB.prepare("INSERT INTO cash_movements (id, tenant_id, cash_session_id, created_by, type, amount_ars, reason) VALUES (?, ?, ?, ?, 'withdrawal', ?, ?)")
                    .bind(id, user.tenant_id, session.id, user.id, body.amountArs, reason),
                env.DB.prepare("INSERT INTO audit_log (id, tenant_id, user_id, action, entity_type, entity_id, details_json) VALUES (?, ?, ?, 'cash.withdrawal', 'cash_movement', ?, ?)")
                    .bind(randomId(), user.tenant_id, user.id, id, JSON.stringify({ cashSessionId: session.id, amountArs: body.amountArs, reason }))
            ]);
        } catch (error) {
            if (String(error?.message || '').toLowerCase().includes('cash session is not open')) return json({ error: 'La caja se cerró antes de registrar el retiro.' }, 409);
            throw error;
        }
        return json({ movement: { id, type: 'withdrawal', amountArs: body.amountArs, reason } }, 201);
    }
    return json({ error: 'Método no permitido.' }, 405);
}

async function handleSales(request, env, user) {
    const url = new URL(request.url);
    if (request.method === 'GET') {
        const saleId = url.searchParams.get('id');
        if (saleId) {
            const sale = await env.DB.prepare(`
                SELECT s.id, s.cash_session_id AS cashSessionId, s.status,
                       s.subtotal_ars AS subtotalArs, s.discount_ars AS discountArs,
                       s.extra_ars AS extraArs, s.total_ars AS totalArs,
                       s.payment_method AS paymentMethod, s.received_ars AS receivedArs,
                       s.change_ars AS changeArs, s.created_at AS createdAt,
                       s.voided_at AS voidedAt, s.void_reason AS voidReason, s.notes,
                       u.full_name AS createdBy
                FROM sales s JOIN users u ON u.id = s.created_by
                WHERE s.tenant_id = ? AND s.id = ?
            `).bind(user.tenant_id, saleId).first();
            if (!sale) return json({ error: 'Venta no encontrada.' }, 404);
            const items = await env.DB.prepare(`
                SELECT product_id AS productId, product_name_snapshot AS name,
                       unit_price_ars AS unitPriceArs, quantity, line_total_ars AS lineTotalArs
                FROM sale_items WHERE tenant_id = ? AND sale_id = ? ORDER BY rowid
            `).bind(user.tenant_id, saleId).all();
            return json({ sale: { ...sale, items: items.results || [] } });
        }
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));
        const cashSessionId = url.searchParams.get('cashSessionId');
        const query = cashSessionId ? `
            SELECT s.id, s.cash_session_id AS cashSessionId, s.status,
                   s.subtotal_ars AS subtotalArs, s.discount_ars AS discountArs,
                   s.extra_ars AS extraArs, s.total_ars AS totalArs,
                   s.payment_method AS paymentMethod, s.received_ars AS receivedArs,
                   s.change_ars AS changeArs, s.created_at AS createdAt,
                   u.full_name AS createdBy
            FROM sales s JOIN users u ON u.id = s.created_by
            WHERE s.tenant_id = ? AND s.cash_session_id = ?
            ORDER BY s.created_at DESC LIMIT ?
        ` : `
            SELECT s.id, s.cash_session_id AS cashSessionId, s.status,
                   s.subtotal_ars AS subtotalArs, s.discount_ars AS discountArs,
                   s.extra_ars AS extraArs, s.total_ars AS totalArs,
                   s.payment_method AS paymentMethod, s.received_ars AS receivedArs,
                   s.change_ars AS changeArs, s.created_at AS createdAt,
                   u.full_name AS createdBy
            FROM sales s JOIN users u ON u.id = s.created_by
            WHERE s.tenant_id = ? ORDER BY s.created_at DESC LIMIT ?
        `;
        const rows = cashSessionId
            ? await env.DB.prepare(query).bind(user.tenant_id, cashSessionId, limit).all()
            : await env.DB.prepare(query).bind(user.tenant_id, limit).all();
        return json({ sales: rows.results || [] });
    }
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
    const body = await readJson(request);
    if (url.pathname.endsWith('/void')) {
        if (!['owner', 'admin', 'manager'].includes(user.role)) return json({ error: 'No tenés permiso para anular ventas.' }, 403);
        const saleId = typeof body?.saleId === 'string' ? body.saleId : '';
        const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
        if (!saleId || reason.length < 3 || reason.length > 200) return json({ error: 'Indicá la venta y un motivo de anulación.' }, 400);
        const sale = await env.DB.prepare("SELECT id, status FROM sales WHERE id = ? AND tenant_id = ?").bind(saleId, user.tenant_id).first();
        if (!sale) return json({ error: 'Venta no encontrada.' }, 404);
        if (sale.status !== 'confirmed') return json({ error: 'La venta ya fue anulada o no se puede modificar.' }, 409);
        const items = await env.DB.prepare("SELECT product_id, quantity FROM sale_items WHERE tenant_id = ? AND sale_id = ?").bind(user.tenant_id, saleId).all();
        const voidedAt = new Date().toISOString();
        const statements = [
            env.DB.prepare("UPDATE sales SET status = 'voided', voided_by = ?, voided_at = ?, void_reason = ? WHERE id = ? AND tenant_id = ? AND status = 'confirmed'")
                .bind(user.id, voidedAt, reason, saleId, user.tenant_id)
        ];
        for (const item of (items.results || [])) {
            if (item.product_id) {
                statements.push(env.DB.prepare(`
                    UPDATE products SET stock_quantity = CASE WHEN stock_quantity IS NULL THEN NULL ELSE stock_quantity + ? END,
                        updated_at = datetime('now')
                    WHERE id = ? AND tenant_id = ?
                      AND EXISTS (SELECT 1 FROM sales WHERE id = ? AND tenant_id = ? AND status = 'voided' AND voided_by = ? AND voided_at = ?)
                `).bind(item.quantity, item.product_id, user.tenant_id, saleId, user.tenant_id, user.id, voidedAt));
            }
        }
        statements.push(env.DB.prepare(`
            INSERT INTO audit_log (id, tenant_id, user_id, action, entity_type, entity_id, details_json)
            SELECT ?, ?, ?, 'sale.voided', 'sale', ?, ?
            WHERE EXISTS (SELECT 1 FROM sales WHERE id = ? AND tenant_id = ? AND status = 'voided' AND voided_by = ? AND voided_at = ?)
        `).bind(randomId(), user.tenant_id, user.id, saleId, JSON.stringify({ reason }), saleId, user.tenant_id, user.id, voidedAt));
        const results = await env.DB.batch(statements);
        if (!results[0]?.meta?.changes) return json({ error: 'La venta ya fue anulada.' }, 409);
        return json({ ok: true, saleId, status: 'voided' });
    }
    if (!canOperateCash(user)) return json({ error: 'No tenés permiso para registrar ventas.' }, 403);
    const requestId = typeof body?.requestId === 'string' ? body.requestId.trim() : '';
    const items = body?.items;
    const discountArs = body?.discountArs ?? 0;
    const extraArs = body?.extraArs ?? 0;
    if (!/^[A-Za-z0-9_-]{12,80}$/.test(requestId)) return json({ error: 'Falta un identificador único de operación.' }, 400);
    if (!Array.isArray(items) || items.length < 1 || items.length > 100 || !validMoney(discountArs) || !validMoney(extraArs) || !['cash', 'debit', 'credit', 'transfer'].includes(body.paymentMethod) || (body.notes !== undefined && (typeof body.notes !== 'string' || body.notes.trim().length > 500))) return json({ error: 'Revisá los productos, descuentos, adicionales, notas y medio de pago.' }, 400);
    const duplicate = await env.DB.prepare('SELECT id, total_ars AS totalArs, status, created_at AS createdAt FROM sales WHERE tenant_id = ? AND request_id = ?').bind(user.tenant_id, requestId).first();
    if (duplicate) return json({ sale: duplicate, duplicate: true });
    const cashSession = await getOpenCash(env, user.tenant_id);
    if (!cashSession) return json({ error: 'Abrí una caja antes de registrar ventas.' }, 409);
    const productIds = [];
    const quantities = [];
    for (const item of items) {
        if (typeof item?.productId !== 'string' || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000) return json({ error: 'Hay un producto o una cantidad inválida.' }, 400);
        if (productIds.includes(item.productId)) return json({ error: 'No repitas productos en el detalle de la venta.' }, 400);
        productIds.push(item.productId);
        quantities.push(item.quantity);
    }
    const placeholders = productIds.map(() => '?').join(',');
    const productsResult = await env.DB.prepare(`SELECT id, name, price_ars, stock_quantity FROM products WHERE tenant_id = ? AND active = 1 AND id IN (${placeholders})`).bind(user.tenant_id, ...productIds).all();
    const products = productsResult.results || [];
    if (products.length !== productIds.length) return json({ error: 'Uno o más productos no existen o están inactivos.' }, 400);
    const byId = new Map(products.map(product => [product.id, product]));
    let subtotalArs = 0;
    const saleLines = [];
    for (let i = 0; i < productIds.length; i++) {
        const product = byId.get(productIds[i]);
        const lineTotalArs = product.price_ars * quantities[i];
        if (!Number.isSafeInteger(lineTotalArs)) return json({ error: 'El importe de la venta supera el límite permitido.' }, 400);
        subtotalArs += lineTotalArs;
        saleLines.push({ product, quantity: quantities[i], lineTotalArs });
    }
    const totalArs = subtotalArs - discountArs + extraArs;
    if (!Number.isSafeInteger(subtotalArs) || !Number.isSafeInteger(totalArs) || totalArs < 0) return json({ error: 'El total calculado no es válido.' }, 400);
    const receivedArs = body.paymentMethod === 'cash' ? body.receivedArs : totalArs;
    if (!validMoney(receivedArs) || receivedArs < totalArs) return json({ error: 'El importe recibido no alcanza para cubrir el total.' }, 400);
    const changeArs = body.paymentMethod === 'cash' ? receivedArs - totalArs : 0;
    const saleId = randomId();
    const statements = [
        env.DB.prepare(`INSERT INTO sales (id, tenant_id, cash_session_id, created_by, request_id, subtotal_ars, discount_ars, extra_ars, total_ars, payment_method, received_ars, change_ars, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(saleId, user.tenant_id, cashSession.id, user.id, requestId, subtotalArs, discountArs, extraArs, totalArs, body.paymentMethod, receivedArs, changeArs, (body.notes || '').trim() || null)
    ];
    for (const line of saleLines) {
        statements.push(env.DB.prepare('INSERT INTO sale_items (id, tenant_id, sale_id, product_id, product_name_snapshot, unit_price_ars, quantity, line_total_ars) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .bind(randomId(), user.tenant_id, saleId, line.product.id, line.product.name, line.product.price_ars, line.quantity, line.lineTotalArs));
        if (line.product.stock_quantity !== null) {
            statements.push(env.DB.prepare("UPDATE products SET stock_quantity = stock_quantity - ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
                .bind(line.quantity, line.product.id, user.tenant_id));
        }
    }
    statements.push(env.DB.prepare("INSERT INTO audit_log (id, tenant_id, user_id, action, entity_type, entity_id, details_json) VALUES (?, ?, ?, 'sale.confirmed', 'sale', ?, ?)")
        .bind(randomId(), user.tenant_id, user.id, saleId, JSON.stringify({ totalArs, paymentMethod: body.paymentMethod, requestId })));
    try {
        await env.DB.batch(statements);
    } catch (error) {
        const raced = await env.DB.prepare('SELECT id, total_ars AS totalArs, status, created_at AS createdAt FROM sales WHERE tenant_id = ? AND request_id = ?').bind(user.tenant_id, requestId).first();
        if (raced) return json({ sale: raced, duplicate: true });
        if (String(error?.message || '').toLowerCase().includes('cash session is not open')) return json({ error: 'La caja se cerró antes de confirmar la venta.' }, 409);
        if (String(error?.message || '').toLowerCase().includes('check constraint')) return json({ error: 'Stock insuficiente para completar la venta.' }, 409);
        throw error;
    }
    const created = await env.DB.prepare('SELECT created_at AS createdAt FROM sales WHERE id = ? AND tenant_id = ?').bind(saleId, user.tenant_id).first();
    return json({ sale: {
        id: saleId, totalArs, subtotalArs, discountArs, extraArs,
        paymentMethod: body.paymentMethod, receivedArs, changeArs,
        notes: (body.notes || '').trim() || null, createdAt: created?.createdAt,
        items: saleLines.map(line => ({
            name: line.product.name, unitPriceArs: line.product.price_ars,
            quantity: line.quantity, lineTotalArs: line.lineTotalArs
        })),
        status: 'confirmed'
    } }, 201);
}

export default {
    async fetch(request, env) {
        const headers = corsHeaders(request, env);
        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers });
        }
        const url = new URL(request.url);
        let response;
        try {
            if (['POST', 'PATCH', 'DELETE'].includes(request.method) && !trustedOrigin(request, env)) {
                response = json({ error: 'Origen no autorizado.' }, 403);
            } else if (url.pathname === "/api/health" && request.method === "GET") {
                try {
                    await env.DB.prepare("SELECT 1 AS ok").first();
                    response = json({ ok: true, service: "gestion-api", database: "ok" });
                } catch {
                    response = json({ ok: false, service: "gestion-api", database: "unavailable" }, 503);
                }
            } else if (url.pathname === "/api/setup/initial" && request.method === "POST") {
                response = await handleSetup(request, env);
            } else if (url.pathname === "/api/auth/login" && request.method === "POST") {
                response = await handleLogin(request, env);
            } else if (url.pathname === "/api/auth/me" && request.method === "GET") {
                response = await handleMe(request, env);
            } else if (url.pathname === "/api/auth/logout" && request.method === "POST") {
                response = await handleLogout(request, env);
            } else if (url.pathname === '/api/business-profile') {
                const user = await currentUser(request, env);
                response = user ? await handleBusinessProfile(request, env, user) : json({ error: 'Sesión requerida.' }, 401);
            } else if (url.pathname === '/api/categories') {
                const user = await currentUser(request, env);
                response = user ? await handleCategories(request, env, user) : json({ error: 'Sesión requerida.' }, 401);
            } else if (url.pathname === '/api/products') {
                const user = await currentUser(request, env);
                response = user ? await handleProducts(request, env, user) : json({ error: 'Sesión requerida.' }, 401);
            } else if (url.pathname === '/api/cash/current' || url.pathname === '/api/cash/history' || url.pathname === '/api/cash/open' || url.pathname === '/api/cash/close' || url.pathname === '/api/cash/movements') {
                const user = await currentUser(request, env);
                const action = url.pathname.split('/').pop() === 'current' ? 'current' : url.pathname.split('/').pop() === 'history' ? 'history' : url.pathname.split('/').pop() === 'open' ? 'open' : url.pathname.split('/').pop() === 'close' ? 'close' : 'movement';
                response = user ? await handleCash(request, env, user, action) : json({ error: 'Sesión requerida.' }, 401);
            } else if (url.pathname === '/api/sales' || url.pathname === '/api/sales/void') {
                const user = await currentUser(request, env);
                response = user ? await handleSales(request, env, user) : json({ error: 'Sesión requerida.' }, 401);
            } else {
                response = json({ error: "Ruta no encontrada." }, 404);
            }
        } catch (error) {
            console.error("API error:", error);
            response = json({ error: "Ocurrió un error interno." }, 500);
        }
        return withCors(response, headers);
    }
};
