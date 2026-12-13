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
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Vary": "Origin"
    };
}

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
    await env.DB.batch([
        env.DB.prepare("INSERT INTO tenants (id, name, slug) VALUES (?, ?, ?)").bind(tenantId, tenantName, slug),
        env.DB.prepare("INSERT INTO users (id, email, full_name, password_hash, password_salt, password_iterations) VALUES (?, ?, ?, ?, ?, ?)")
            .bind(userId, email, fullName, passwordHash, salt, PASSWORD_ITERATIONS),
        env.DB.prepare("INSERT INTO memberships (id, tenant_id, user_id, role) VALUES (?, ?, ?, 'owner')")
            .bind(randomId(), tenantId, userId)
    ]);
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

export default {
    async fetch(request, env) {
        const headers = corsHeaders(request, env);
        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers });
        }
        const url = new URL(request.url);
        let response;
        try {
            if (url.pathname === "/api/health" && request.method === "GET") {
                response = json({ ok: true, service: "gestion-api" });
            } else if (url.pathname === "/api/setup/initial" && request.method === "POST") {
                response = await handleSetup(request, env);
            } else if (url.pathname === "/api/auth/login" && request.method === "POST") {
                response = await handleLogin(request, env);
            } else if (url.pathname === "/api/auth/me" && request.method === "GET") {
                response = await handleMe(request, env);
            } else if (url.pathname === "/api/auth/logout" && request.method === "POST") {
                response = await handleLogout(request, env);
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
