const $ = (id) => document.getElementById(id),
    money = (n) =>
        new Intl.NumberFormat("es-AR", {
            style: "currency",
            currency: "ARS",
            maximumFractionDigits: 0,
        }).format(n);
let products = [
    ["Pollo al spiedo", "Principales", 12500],
    ["Medio pollo", "Principales", 7000],
    ["Milanesa con guarnición", "Principales", 9500],
    ["Empanada de carne", "Empanadas", 1800],
    ["Empanada de jamón y queso", "Empanadas", 1800],
    ["Papas fritas", "Guarniciones", 3500],
    ["Ensalada mixta", "Guarniciones", 3200],
    ["Coca-Cola 1.5 L", "Bebidas", 3200],
    ["Coca-Cola 500 ml", "Bebidas", 1800],
    ["Agua mineral", "Bebidas", 1500],
    ["Tarta individual", "Principales", 4200],
    ["Porción de tortilla", "Guarniciones", 2800],
].map((p, i) => ({ id: i + 1, name: p[0], cat: p[1], price: p[2] }));
let cart = [],
    sales = [],
    cat = "Todos",
    editing = null,
    cashOpen = true,
    nextId = 13;
const pm = new bootstrap.Modal($("productModal")),
    paym = new bootstrap.Modal($("payModal")),
    toast = new bootstrap.Toast($("toast"));
const esc = (s) =>
    String(s).replace(
        /[&<>"']/g,
        (c) =>
            ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
            c
            ],
    );
function note(s) {
    $("toastText").textContent = s;
    toast.show();
}
function renderProducts() {
    let q = $("search").value.toLowerCase(),
        list = products.filter(
            (p) =>
                (cat === "Todos" || p.cat === cat) && p.name.toLowerCase().includes(q),
        );
    $("count").textContent = list.length + " productos";
    $("productGrid").innerHTML =
        list
            .map(
                (p) =>
                    `<article class="product-card"><div><div class="product-top"><span class="symbol">${{ Principales: "♨", Empanadas: "◉", Guarniciones: "✣", Bebidas: "◌" }[p.cat] || "◇"}</span><span class="category">${p.cat}</span></div><h3>${esc(p.name)}</h3></div><div class="product-bottom"><b class="price">${money(p.price)}</b><button class="add" data-add="${p.id}">+</button></div></article>`,
            )
            .join("") || "<p>No encontramos productos.</p>";
}
function total() {
    return cart.reduce((s, p) => s + p.price * p.qty, 0);
}
function renderCart() {
    $("orderCount").textContent = cart.reduce((s, p) => s + p.qty, 0);
    $("orderItems").innerHTML = cart.length
        ? cart
            .map(
                (p) =>
                    `<div class="cart-row"><div><strong>${esc(p.name)}</strong><small>${money(p.price)} c/u</small></div><div class="qty"><button data-q="${p.id}" data-d="-1">−</button><b>${p.qty}</b><button data-q="${p.id}" data-d="1">+</button></div></div>`,
            )
            .join("")
        : '<div class="empty"><div><b>Tu pedido está vacío</b>Agregá productos del catálogo para comenzar.</div></div>';
    $("subtotal").textContent = money(total());
    $("total").textContent = money(total());
    $("checkout").disabled = !cart.length || !cashOpen;
}
function renderManage() {
    let q = $("manageSearch").value.toLowerCase(),
        list = products.filter((p) => p.name.toLowerCase().includes(q));
    $("manageRows").innerHTML =
        list
            .map(
                (p) =>
                    `<tr><td>${esc(p.name)}</td><td><span class="chip">${p.cat}</span></td><td>${money(p.price)}</td><td class="text-end"><button class="action" data-edit="${p.id}">Editar</button><button class="action del" data-del="${p.id}">Eliminar</button></td></tr>`,
            )
            .join("") || '<tr><td colspan="4">No hay productos.</td></tr>';
}
function renderCash() {
    $("cashHeading").textContent = cashOpen ? "Caja abierta" : "Caja cerrada";
    $("cashDesc").textContent = cashOpen
        ? "La caja se encuentra abierta para registrar ventas."
        : "La caja está cerrada. Abrila para registrar ventas.";
    $("cashAction").textContent = cashOpen ? "Cerrar caja" : "Abrir caja";
    $("cashTop").textContent = cashOpen ? "● Caja abierta" : "● Caja cerrada";
    $("cashSales").textContent = sales.length;
    $("cashTotal").textContent = money(sales.reduce((s, x) => s + x.total, 0));
    $("turnLabel").textContent = $("shift").value;
    renderCart();
}
function renderHistory() {
    $("historyCount").textContent = sales.length;
    $("historyTotal").textContent = money(sales.reduce((s, x) => s + x.total, 0));
    $("historyRows").innerHTML =
        [...sales]
            .reverse()
            .map(
                (s) =>
                    `<tr><td>#${String(s.id).padStart(4, "0")}</td><td>${s.date}</td><td>${s.method}</td><td>${s.qty}</td><td class="text-end">${money(s.total)}</td></tr>`,
            )
            .join("") ||
        '<tr><td colspan="5" class="text-center text-secondary p-4">Todavía no hay ventas registradas.</td></tr>';
}
function all() {
    renderProducts();
    renderCart();
    renderManage();
    renderCash();
    renderHistory();
}
document.querySelectorAll("[data-view]").forEach(
    (b) =>
    (b.onclick = () => {
        document
            .querySelectorAll(".view")
            .forEach((v) =>
                v.classList.toggle("active", v.id === "view-" + b.dataset.view),
            );
        document
            .querySelectorAll(".nav-link")
            .forEach((n) => n.classList.toggle("active", n === b));
        $("crumb").textContent =
            b.textContent.trim() +
            " / " +
            (b.dataset.view === "ventas" ? "Nueva venta" : b.textContent.trim());
        renderHistory();
    }),
);
$("filters").onclick = (e) => {
    let b = e.target.closest("[data-cat]");
    if (!b) return;
    cat = b.dataset.cat;
    document
        .querySelectorAll("[data-cat]")
        .forEach((x) => x.classList.toggle("selected", x === b));
    renderProducts();
};
$("search").oninput = renderProducts;
$("productGrid").onclick = (e) => {
    let b = e.target.closest("[data-add]");
    if (!b) return;
    let p = products.find((x) => x.id == b.dataset.add),
        item = cart.find((x) => x.id === p.id);
    item ? item.qty++ : cart.push({ ...p, qty: 1 });
    renderCart();
};
$("orderItems").onclick = (e) => {
    let b = e.target.closest("[data-q]");
    if (!b) return;
    let p = cart.find((x) => x.id == b.dataset.q);
    p.qty += Number(b.dataset.d);
    if (p.qty < 1) cart = cart.filter((x) => x !== p);
    renderCart();
};
function productModalOpen(id = null) {
    editing = id;
    let p = products.find((x) => x.id === id);
    $("modalTitle").textContent = p ? "Editar producto" : "Nuevo producto";
    $("pName").value = p?.name || "";
    $("pCategory").value = p?.cat || "Principales";
    $("pPrice").value = p?.price ?? "";
    pm.show();
}
$("newProduct").onclick = () => productModalOpen();
$("manageRows").onclick = (e) => {
    let edit = e.target.closest("[data-edit]"),
        del = e.target.closest("[data-del]");
    if (edit) productModalOpen(Number(edit.dataset.edit));
    if (del) {
        let p = products.find((x) => x.id == del.dataset.del);
        if (confirm(`¿Eliminar "${p.name}" del catálogo?`)) {
            products = products.filter((x) => x !== p);
            cart = cart.filter((x) => x.id !== p.id);
            all();
            note("Producto eliminado.");
        }
    }
};
$("manageSearch").oninput = renderManage;
$("productForm").onsubmit = (e) => {
    e.preventDefault();
    let p = {
        name: $("pName").value.trim(),
        cat: $("pCategory").value,
        price: Number($("pPrice").value),
    };
    if (!p.name || p.price < 0) return;
    if (editing) {
        Object.assign(
            products.find((x) => x.id === editing),
            p,
        );
        cart.forEach((x) => {
            if (x.id === editing) Object.assign(x, p);
        });
        note("Producto actualizado.");
    } else {
        products.push({ id: nextId++, ...p });
        note("Producto agregado al catálogo.");
    }
    pm.hide();
    all();
};
$("checkout").onclick = () => {
    $("payTotal").textContent = money(total());
    $("received").value = "";
    $("method").value = "Efectivo";
    $("received").disabled = false;
    $("change").textContent = money(0);
    paym.show();
};
function change() {
    let n = Number($("received").value) || 0;
    $("change").textContent = money(Math.max(0, n - total()));
}
$("received").oninput = change;
$("method").onchange = () => {
    $("received").disabled = $("method").value !== "Efectivo";
    if ($("received").disabled) $("received").value = total();
    change();
};
$("payForm").onsubmit = (e) => {
    e.preventDefault();
    let method = $("method").value,
        amount = Number($("received").value) || 0;
    if (method === "Efectivo" && amount < total()) {
        note("El importe recibido no alcanza para cubrir el total.");
        return;
    }
    let sale = {
        id: sales.length + 1,
        date: new Date().toLocaleString("es-AR"),
        method,
        total: total(),
        qty: cart.reduce((s, p) => s + p.qty, 0),
        lines: cart.map((x) => ({ ...x })),
    };
    sales.push(sale);
    let print = $("print").checked;
    cart = [];
    paym.hide();
    all();
    note("Venta registrada correctamente.");
    if (print) printSale(sale);
};
function printSale(s) {
    let w = window.open("", "_blank", "width=420,height=650");
    if (!w) {
        note("El navegador bloqueó la ventana de impresión.");
        return;
    }
    w.document.write(
        `<html><head><title>Comanda</title><style>body{font:14px Arial;padding:24px}h2,p{text-align:center}table{width:100%;margin:25px 0}td{padding:8px 0;border-bottom:1px dashed #aaa}td:last-child{text-align:right}.total{text-align:right;font-size:18px;font-weight:bold}</style></head><body><h2>Pepinos Rotisería</h2><p>Comanda #${s.id}<br>${s.date}</p><table>${s.lines.map((x) => `<tr><td>${esc(x.name)} x${x.qty}</td><td>${money(x.price * x.qty)}</td></tr>`).join("")}</table><p class="total">TOTAL: ${money(s.total)}</p><p>Pago: ${s.method}</p></body></html>`,
    );
    w.document.close();
    w.focus();
    w.print();
}
$("cashAction").onclick = () => {
    cashOpen = !cashOpen;
    renderCash();
    note(cashOpen ? "Caja abierta." : "Caja cerrada.");
};
$("shift").onchange = renderCash;
$("today")?.textContent;
all();
