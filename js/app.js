const $ = (id) => document.getElementById(id);
const money = (n) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(n);
let products = [
    ["Pollo al spiedo","Platos","Pollo",12500],["Medio pollo","Platos","Pollo",7000],["Milanesa con guarnición","Platos","Milanesas",9500],
    ["Empanada de carne","Empanadas","Carne",1800],["Empanada de jamón y queso","Empanadas","Jamón y queso",1800],["Empanada de pollo","Empanadas","Pollo",1800],["Empanada de humita","Empanadas","Humita",1800],
    ["Tarta de verdura","Tartas","Verdura",4200],["Tarta de jamón y queso","Tartas","Jamón y queso",4200],
    ["Papas fritas","Guarniciones","Papas",3500],["Ensalada mixta","Guarniciones","Ensaladas",3200],["Porción de tortilla","Guarniciones","Tortillas",2800],
    ["Coca-Cola 1.5 L","Bebidas","Gaseosas",3200],["Coca-Cola 500 ml","Bebidas","Gaseosas",1800],["Agua mineral","Bebidas","Agua",1500]
].map((p,i)=>({id:i+1,name:p[0],cat:p[1],subcat:p[2],price:p[3],stock:Math.floor(Math.random()*26)+5}));
let categories=["Bebidas","Empanadas","Guarniciones","Platos","Tartas"],cart=[],sales=[],cashHistory=[],withdrawals=[],cat="Todos",subcat="Todos",editing=null,cashOpen=false,nextId=16,nextSaleId=1,openingCash=0;
let currentShift=null;
const pm = new bootstrap.Modal($("productModal")), paym = new bootstrap.Modal($("payModal")), categoryModal = new bootstrap.Modal($("categoryModal"));
const accessModal = new bootstrap.Modal($("productAccessModal")), cashDetailModal = new bootstrap.Modal($("cashDetailModal"));
const PRODUCT_PASSWORD = "lucasmaia";
let pendingProductAction=null,selectedCashForDetails=null;
const toast = new bootstrap.Toast($("toast"));
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function note(s) { $("toastText").textContent = s; toast.show(); }
function subtotal() { return cart.reduce((s, p) => s + p.price * p.qty, 0); }
function discountValue() {
    let rate = $("discount").value === "other" ? Number($("discountOther").value) || 0 : Number($("discount").value);
    return subtotal() * Math.min(100, Math.max(0, rate)) / 100;
}
function extraValue() {
    return $("extra").value === "other" ? Math.max(0, Number($("extraOther").value) || 0) : Number($("extra").value);
}
function total() { return Math.max(0, subtotal() - discountValue() + extraValue()); }
function resetAdjustments(){
 $("discount").value="0";$("discountOther").value="";$("discountOther").hidden=true;
 $("extra").value="0";$("extraOther").value="";$("extraOther").hidden=true;
 renderCart();
}
function renderProducts(){
 let q=$("search").value.toLowerCase();
 let icons={Empanadas:"◉",Tartas:"◇",Platos:"♨",Guarniciones:"✣",Bebidas:"◌"};
 if(cat==="Todos"){
  let cards=categories.map(category=>{let count=products.filter(p=>p.cat===category&&p.name.toLowerCase().includes(q)).length;return '<article class="category-card"><button class="category-open" data-category="'+category+'"><span class="symbol">'+icons[category]+'</span><span class="category-card-copy"><strong>'+category+'</strong><small>'+count+' productos</small></span><span class="category-arrow">→</span></button></article>';}).join("");
  $("catalogTitle").textContent="Categorías";$("count").textContent=categories.length+" categorías";$("catalogActions").innerHTML='<button class="btn-main" id="newSalesCategory">＋ Nueva categoría</button>';$("productGrid").classList.add("category-grid");$("productGrid").innerHTML=cards;return;
 }
 let list=products.filter(p=>p.cat===cat&&p.name.toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name,"es"));
 $("catalogTitle").textContent=cat;$("count").textContent=list.length+" productos";
 $("catalogActions").innerHTML='<button class="btn-main" id="backCategories">← Categorías</button><button class="btn-main" id="newSalesCategory">＋ Nueva categoría</button>';
 $("productGrid").classList.remove("category-grid");
 $("productGrid").innerHTML=list.map(p=>'<article class="product-card"><div><div class="product-top"><span class="symbol">'+(icons[p.cat]||"◇")+'</span><span class="category">'+esc(p.cat)+'</span></div><h3>'+esc(p.name)+'</h3><small class="stock-label">'+p.stock+' disponibles</small></div><div class="product-bottom"><b class="price">'+money(p.price)+'</b><button class="add" data-add="'+p.id+'" '+(p.stock<1?"disabled":"")+'>+</button></div></article>').join("")||"<p>No encontramos productos.</p>";
}
function renderCart() {
    $("orderCount").textContent = cart.reduce((s, p) => s + p.qty, 0);
    $("orderItems").innerHTML = cart.length ? cart.map(p => `<div class="cart-row"><div><strong>${esc(p.name)}</strong><small>${money(p.price)} c/u · Stock: ${products.find(x => x.id === p.id).stock}</small></div><div class="qty"><button data-q="${p.id}" data-d="-1">−</button><b>${p.qty}</b><button data-q="${p.id}" data-d="1" ${p.qty >= products.find(x => x.id === p.id).stock ? "disabled" : ""}>+</button></div></div>`).join("") : '<div class="empty"><div><b>Tu pedido está vacío</b>Agregá productos del catálogo para comenzar.</div></div>';
    $("subtotal").textContent = money(subtotal());
    $("discountAmount").textContent = "− " + money(discountValue());
    $("extraAmount").textContent = money(extraValue());
    $("total").textContent = money(total());
    $("payTotal").textContent = money(total());
    if (typeof change === "function") change();
    $("checkout").disabled = !cart.length || !cashOpen;
}
function renderManage(){
 $("pCategory").innerHTML=categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join("");
 let q=$("manageSearch").value.toLowerCase(),cats=categories;
 $("manageSections").innerHTML=cats.map(category=>{
  let list=products.filter(p=>p.cat===category&&p.name.toLowerCase().includes(q));if(!list.length&&q)return "";
  return '<section class="panel table-panel manage-section"><div class="manage-section-head"><h2>'+category+'</h2><button class="btn-main" data-new-product="'+category+'">＋ Nuevo producto</button></div><div class="table-responsive"><table class="table"><thead><tr><th>PRODUCTO</th><th>VARIEDAD</th><th>PRECIO</th><th>STOCK</th><th class="text-end">ACCIONES</th></tr></thead><tbody>'+ (list.map(p=>'<tr><td>'+esc(p.name)+'</td><td><span class="chip">'+esc(p.subcat||"—")+'</span></td><td>'+money(p.price)+'</td><td>'+p.stock+'</td><td class="text-end"><button class="action" data-edit="'+p.id+'">Editar</button><button class="action del" data-del="'+p.id+'">Eliminar</button></td></tr>').join("")||'<tr><td colspan="5" class="text-secondary">Todavía no hay productos en esta categoría.</td></tr>')+'</tbody></table></div></section>';
 }).join("")||'<div class="panel table-panel text-secondary">No se encontraron productos.</div>';
}
function currentSales() { return currentShift ? currentShift.sales : []; }
function activeSales() { return currentSales().filter(s => s.status !== "Anulada"); }
function cashInHand() {
    let cashSales = activeSales().filter(s => s.method === "Efectivo").reduce((sum, s) => sum + s.total, 0);
    let cashWithdrawals = currentShift ? currentShift.withdrawals.reduce((sum, w) => sum + w.amount, 0) : 0;
    return (currentShift ? currentShift.openingCash : 0) + cashSales - cashWithdrawals;
}
function renderCash() {
    $("cashHeading").textContent = cashOpen ? "Caja abierta" : "Caja cerrada";
    $("cashDesc").textContent = cashOpen ? "La caja se encuentra abierta para registrar ventas." : "La caja está cerrada. Abrila para registrar ventas.";
    $("cashAction").textContent = cashOpen ? "Cerrar caja" : "Abrir caja";
    $("openingControls").hidden=cashOpen; $("withdrawControls").hidden=!cashOpen;
    $("cashTop").textContent = cashOpen ? "● Caja abierta" : "● Caja cerrada";
    $("cashSales").textContent = activeSales().length;
    $("cashTotal").textContent = money(activeSales().reduce((s, x) => s + x.total, 0));
    $("cashExpected").textContent = money(cashInHand());
    $("withdrawTotal").textContent = money(currentShift ? currentShift.withdrawals.reduce((s, w) => s + w.amount, 0) : 0);
    const methods = ["Efectivo", "Débito", "Crédito", "Transferencia"];
    $("paymentBreakdown").innerHTML = methods.map(method => `<p>${method}<b>${money(activeSales().filter(s => s.method === method).reduce((sum, s) => sum + s.total, 0))}</b></p>`).join("");
    $("openingCash").value=currentShift?currentShift.openingCash:$("openingCash").value; $("openingCash").disabled=cashOpen;
    $("shift").value=currentShift?currentShift.shift:$("shift").value; $("shift").disabled=cashOpen;
    $("withdrawAction").disabled = !cashOpen;
    $("turnLabel").textContent = $("shift").value;
    renderCart();
}
function renderHistory() {
    let rows = [...cashHistory].reverse().map((c, index) => {
        let id = cashHistory.length - index;
        return `<tr><td>${esc(c.shift)}</td><td>${c.opened}</td><td>${c.closed}</td><td>${c.salesCount}</td><td>${c.voidCount}</td><td>${money(c.total)}</td><td>${money(c.finalCash)}</td><td class="text-end"><button class="action" data-cash-details="${id}">Ver detalles</button></td></tr>`;
    });
    if (currentShift && cashOpen) {
        rows.unshift(`<tr><td>${esc(currentShift.shift)} <span class="chip">Abierta</span></td><td>${currentShift.opened}</td><td>—</td><td>${currentShift.sales.length}</td><td>${currentShift.sales.filter(s => s.status === "Anulada").length}</td><td>${money(activeSales().reduce((sum, s) => sum + s.total, 0))}</td><td>${money(cashInHand())}</td><td class="text-end"><button class="action" data-cash-details="current">Ver detalles</button></td></tr>`);
    }
    $("cashHistoryRows").innerHTML = rows.join("") || '<tr><td colspan="8" class="text-center text-secondary p-4">Todavía no hay cajas registradas.</td></tr>';
}
function showCashDetails(c){
 if(!c)return;selectedCashForDetails=c;$("cashDetailTitle").textContent='Caja '+c.shift+' · '+(c.closed?"Cerrada":"Abierta");
 let list=c.sales||[],markup=list.length?list.map(s=>'<div class="command-row"><div><strong>Comanda #'+String(s.id).padStart(4,"0")+'</strong><small>'+esc(s.date)+'</small></div><div><b>'+money(s.total)+'</b><button class="action" data-sale-details="'+s.id+'">Ver detalle</button></div></div>').join(""):'<p class="text-secondary">Esta caja todavía no tiene ventas.</p>';
 let ws=c.withdrawals?.length?c.withdrawals.map(w=>'<p><span>'+esc(w.date)+' · '+esc(w.reason)+'</span><b>'+money(w.amount)+'</b></p>').join(""):'<p class="text-secondary">No hubo retiros de dinero.</p>';
 $("cashDetailContent").innerHTML='<div class="cash-detail-summary"><div><small>Apertura</small><b>'+esc(c.opened)+'</b></div><div><small>Cierre</small><b>'+(c.closed?esc(c.closed):"En curso")+'</b></div><div><small>Plata inicial</small><b>'+money(c.openingCash)+'</b></div><div><small>Ventas</small><b>'+money(c.total??0)+'</b></div><div><small>Efectivo final</small><b>'+money(c.finalCash??0)+'</b></div></div><h3 class="detail-heading">Comandas de esta caja</h3><div class="command-list">'+markup+'</div><h3 class="detail-heading">Retiros de efectivo</h3><div class="withdrawal-list">'+ws+'</div>';
 cashDetailModal.show();
}
function showSaleDetails(s){
 if(!s)return;$("cashDetailTitle").textContent='Comanda #'+String(s.id).padStart(4,"0");
 $("cashDetailContent").innerHTML='<button class="action mb-3" data-back-cash>← Volver a la caja</button><article class="sale-detail"><div class="sale-detail-head"><strong>'+esc(s.status)+'</strong>'+(s.status!=="Anulada"?'<button class="action del" data-void="'+s.id+'">Anular comanda</button>':"")+'</div><small class="text-secondary">'+esc(s.date)+'</small><div class="sale-lines">'+s.lines.map(line=>'<p><span>'+esc(line.name)+' × '+line.qty+' <small>('+money(line.price)+' c/u)</small></span><b>'+money(line.price*line.qty)+'</b></p>').join("")+'</div><p>Subtotal <b>'+money(s.subtotal)+'</b></p><p>Descuento <b>− '+money(s.discount)+'</b></p><p>Adicional <b>'+money(s.extra)+'</b></p><p class="sale-total">Total <strong>'+money(s.total)+'</strong></p><p>Medio de pago <b>'+esc(s.method)+'</b></p><p>Importe recibido <b>'+money(s.received||s.total)+'</b></p><p>Vuelto <b>'+money(s.change||0)+'</b></p></article>';
}
function all() { renderProducts(); renderCart(); renderManage(); renderCash(); renderHistory(); }
function navigateTo(viewName, button) {
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + viewName));
    document.querySelectorAll(".nav-link").forEach(n => n.classList.toggle("active", n === button));
    $("crumb").textContent = button.textContent.trim() + " / " + (viewName === "ventas" ? "Nueva venta" : button.textContent.trim());
    renderHistory();
}
document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>navigateTo(b.dataset.view,b));
function productModalOpen(product=null,category="Empanadas"){
 editing=product?product.id:null;
 $("productForm").reset();
 $("modalTitle").textContent=product?"Editar producto":"Nuevo producto";
 $("pName").value=product?product.name:"";
 $("pCategory").value=product?product.cat:category;
 $("pSubcategory").value=product?product.subcat||"":"";
 $("pPrice").value=product?product.price:"";
 $("pStock").value=product?product.stock:0;
 pm.show();
}
$("productForm").onsubmit=e=>{
 e.preventDefault();
 let name=$("pName").value.trim(),category=$("pCategory").value,subcat=$("pSubcategory").value.trim();
 let price=Number($("pPrice").value),stock=Number($("pStock").value);
 if(!name||!Number.isFinite(price)||price<0||!Number.isInteger(stock)||stock<0)return note("Revisá el nombre, el precio y el stock ingresados.");
 let duplicate=products.find(p=>p.name.toLowerCase()===name.toLowerCase()&&p.id!==editing);
 if(duplicate)return note("Ya existe un producto con ese nombre.");
 if(editing!==null){
  let product=products.find(p=>p.id===editing);if(!product)return note("No encontramos el producto que querés editar.");
  Object.assign(product,{name,cat:category,subcat,price,stock});
  cart.forEach(row=>{if(row.id===product.id)Object.assign(row,{name,cat:category,subcat,price});});
  note("Producto actualizado correctamente.");
 }else{
  products.push({id:nextId++,name,cat:category,subcat,price,stock});
  note("Producto creado correctamente.");
 }
 editing=null;pm.hide();all();
};
$("manageSearch").oninput=renderManage;
$("newManageCategory").onclick=openCategoryModal;
function openCategoryModal(){$("categoryForm").reset();$("categoryName").value="";categoryModal.show();}
$("categoryForm").onsubmit=e=>{e.preventDefault();let name=$("categoryName").value.trim();if(!name)return note("Ingresá el nombre de la categoría.");if(categories.some(c=>c.toLowerCase()===name.toLowerCase()))return note("Ya existe una categoría con ese nombre.");categories.push(name);categoryModal.hide();all();note("Categoría creada correctamente.");};
$("manageSections").onclick=e=>{
 let add=e.target.closest("[data-new-product]"),edit=e.target.closest("[data-edit]"),del=e.target.closest("[data-del]");
 if(add){let category=add.dataset.newProduct;requestProductPassword("Ingresá la contraseña para crear un producto.",()=>productModalOpen(null,category));return;}
 if(edit){let product=products.find(p=>p.id===Number(edit.dataset.edit));if(product)requestProductPassword("Ingresá la contraseña para editar este producto.",()=>productModalOpen(product));return;}
 if(del){let product=products.find(p=>p.id===Number(del.dataset.del));if(!product)return;requestProductPassword("Ingresá la contraseña para eliminar "+product.name+".",()=>{if(!confirm("¿Querés eliminar "+product.name+"?"))return;products=products.filter(p=>p.id!==product.id);cart=cart.filter(p=>p.id!==product.id);all();note("Producto eliminado.");});}
};
function requestProductPassword(message,action){pendingProductAction=action;$("productAccessMessage").textContent=message;$("productPassword").value="";$("productPasswordError").hidden=true;accessModal.show();}
$("productAccessForm").onsubmit=e=>{e.preventDefault();if($("productPassword").value!==PRODUCT_PASSWORD){$("productPasswordError").hidden=false;$("productPassword").focus();return;}accessModal.hide();let action=pendingProductAction;pendingProductAction=null;if(action)action();};
$("catalogActions").onclick=e=>{
 let back=e.target.closest("#backCategories"),addCategory=e.target.closest("#newSalesCategory");
 if(back){cat="Todos";renderProducts();return;}
 if(addCategory){openCategoryModal();return;}
};
$("productGrid").onclick=e=>{
 let category=e.target.closest("[data-category]"),button=e.target.closest("[data-add]");
 if(category){cat=category.dataset.category;renderProducts();return;}
 if(!button)return;
 let p=products.find(x=>x.id===Number(button.dataset.add));if(!p)return;
 let row=cart.find(x=>x.id===p.id);if(p.stock<1||(row&&row.qty>=p.stock))return;
 if(row)row.qty++;else cart.push({...p,qty:1});renderCart();
};
$("search").oninput=renderProducts;
function change(){
 const received=Number($("received").value)||0;
 $("change").textContent=money(Math.max(0,received-total()));
 $("payTotal").textContent=money(total());
}
$("checkout").onclick=()=>{
 if(!cart.length)return note("Agregá productos al pedido antes de continuar.");
 if(!cashOpen)return note("Primero tenés que abrir la caja.");
 $("payTotal").textContent=money(total());
 $("method").value="Efectivo";
 $("received").value=total();
 $("received").disabled=false;
 $("cashQuickAmounts").hidden=false;
 document.querySelectorAll("[data-received]").forEach(b=>b.classList.remove("selected"));
 change();paym.show();
};
$("orderItems").onclick=e=>{
 const button=e.target.closest("[data-q]");if(!button)return;
 const id=Number(button.dataset.q),delta=Number(button.dataset.d),row=cart.find(x=>x.id===id),product=products.find(x=>x.id===id);
 if(!row||!product)return;
 row.qty+=delta;
 if(row.qty<=0)cart=cart.filter(x=>x.id!==id);
 else if(row.qty>product.stock)row.qty=product.stock;
 renderCart();
};
$("received").oninput=()=>{change();document.querySelectorAll("[data-received]").forEach(b=>b.classList.remove("selected"));};
$("cashQuickAmounts").onclick=e=>{let b=e.target.closest("[data-received]");if(!b||$("method").value!=="Efectivo")return;$("received").value=b.dataset.received==="exact"?total():Number(b.dataset.received);document.querySelectorAll("[data-received]").forEach(x=>x.classList.toggle("selected",x===b));change();};
$("method").onchange=()=>{$("received").disabled=$("method").value!=="Efectivo";$("cashQuickAmounts").hidden=$("method").value!=="Efectivo";if($("received").disabled)$("received").value=total();else $("received").value="";document.querySelectorAll("[data-received]").forEach(b=>b.classList.remove("selected"));change();};
$("payForm").onsubmit = e => {
    e.preventDefault();
    let method = $("method").value, amount = Number($("received").value) || 0, finalTotal = total();
    if (method === "Efectivo" && amount < finalTotal) return note("El importe recibido no alcanza para cubrir el total.");
    if (cart.some(x => x.qty > products.find(p => p.id === x.id).stock)) return note("El stock cambió. Revisá el pedido.");
    let sale = { id: nextSaleId++, date: new Date().toLocaleString("es-AR"), method, received: method === "Efectivo" ? amount : finalTotal, change: method === "Efectivo" ? Math.max(0, amount - finalTotal) : 0, subtotal: subtotal(), discount: discountValue(), extra: extraValue(), total: finalTotal, qty: cart.reduce((s, p) => s + p.qty, 0), lines: cart.map(x => ({ ...x })), status: "Confirmada", shift: currentShift.shift };
    sale.lines.forEach(line => { products.find(p => p.id === line.id).stock -= line.qty; });
    sales.push(sale); currentShift.sales.push(sale);
    let shouldPrint = $("print").checked;
    cart = []; resetAdjustments(); paym.hide(); all(); note("¡Venta #"+String(sale.id).padStart(4,"0")+" confirmada correctamente!");
    if (shouldPrint) printSale(sale);
};
function printSale(s) {
    let w = window.open("", "_blank", "width=420,height=650");
    if (!w) return note("El navegador bloqueó la ventana de impresión.");
    w.document.write(`<html><head><title>Comanda</title><style>body{font:14px Arial;padding:24px}h2,p{text-align:center}table{width:100%;margin:25px 0}td{padding:8px 0;border-bottom:1px dashed #aaa}td:last-child{text-align:right}.total{text-align:right;font-size:18px;font-weight:bold}</style></head><body><h2>Pepinos Rotisería</h2><p>Comanda #${s.id}<br>${s.date}</p><table>${s.lines.map(x => `<tr><td>${esc(x.name)} x${x.qty}</td><td>${money(x.price * x.qty)}</td></tr>`).join("")}<tr><td>Subtotal</td><td>${money(s.subtotal)}</td></tr><tr><td>Descuento</td><td>− ${money(s.discount)}</td></tr><tr><td>Adicional</td><td>${money(s.extra)}</td></tr></table><p class="total">TOTAL: ${money(s.total)}</p><p>Pago: ${s.method}</p></body></html>`);
    w.document.close(); w.focus(); w.print();
}
$("openingCash").onchange = () => {
    if (!cashOpen || activeSales().length || currentShift.withdrawals.length) return;
    openingCash = Math.max(0, Number($("openingCash").value) || 0);
    currentShift.openingCash = openingCash; renderCash();
};
$("withdrawAction").onclick = () => {
    let amount = Number($("withdrawAmount").value), reason = $("withdrawReason").value.trim();
    $("withdrawError").hidden = true;
    $("withdrawReason").classList.remove("is-invalid");
    if (!amount || amount < 1) { note("Ingresá un importe válido para el retiro."); $("withdrawAmount").classList.add("is-invalid"); return; }
    $("withdrawAmount").classList.remove("is-invalid");
    if (!reason) { $("withdrawError").hidden = false; $("withdrawReason").classList.add("is-invalid"); $("withdrawReason").focus(); return; }
    if (amount > cashInHand()) return note("El retiro supera el efectivo disponible en caja.");
    let withdrawal = { amount, reason, date: new Date().toLocaleString("es-AR") };
    currentShift.withdrawals.push(withdrawal); withdrawals.push(withdrawal);
    $("withdrawAmount").value = ""; $("withdrawReason").value = ""; $("withdrawError").hidden = true; $("withdrawReason").classList.remove("is-invalid"); renderCash(); note("Retiro registrado.");
};
$("cashAction").onclick = () => {
    if(cashOpen){if(!confirm("¿Confirmás el cierre de caja?"))return;let closedAt=new Date().toLocaleString("es-AR"),done=activeSales();cashHistory.push({shift:currentShift.shift,opened:currentShift.opened,closed:closedAt,sales:currentShift.sales.map(s=>({...s,lines:s.lines.map(line=>({...line}))})),salesCount:currentShift.sales.length,voidCount:currentShift.sales.filter(s=>s.status==="Anulada").length,total:done.reduce((s,x)=>s+x.total,0),cashSales:done.filter(s=>s.method==="Efectivo").reduce((s,x)=>s+x.total,0),finalCash:cashInHand(),openingCash:currentShift.openingCash,withdrawals:currentShift.withdrawals.map(w=>({...w}))});cashOpen=false;currentShift=null;note("Caja cerrada correctamente.");}
    else{let amount=Number($("openingCash").value);if($("openingCash").value.trim()===""||!Number.isFinite(amount)||amount<0)return note("Ingresá cuánto efectivo hay en caja para abrir.");cashOpen=true;openingCash=amount;currentShift={shift:$("shift").value,opened:new Date().toLocaleString("es-AR"),openingCash,sales:[],withdrawals:[]};note("Nueva caja abierta.");}all();
};
$("cashDetailContent").onclick=e=>{
    if(e.target.closest("[data-back-cash]"))return showCashDetails(selectedCashForDetails);
    let detail=e.target.closest("[data-sale-details]");if(detail)return showSaleDetails((selectedCashForDetails?.sales||[]).find(s=>s.id===Number(detail.dataset.saleDetails)));
    let b=e.target.closest("[data-void]");
    if (!b) return;
    let saleId = Number(b.dataset.void);
    let sale = sales.find(s => s.id === saleId);
    let historicalSale = null, historicalCash = null;
    if (sale && currentShift && currentShift.sales.includes(sale)) {
        historicalSale = sale;
    } else {
        for (let c of cashHistory) {
            let found = c.sales.find(s => s.id === saleId);
            if (found) { historicalSale = found; historicalCash = c; break; }
        }
    }
    if (!historicalSale || historicalSale.status === "Anulada") return;
    if (!confirm(`¿Anular la comanda #${saleId}? Se devolverán los productos al stock.`)) return;
    historicalSale.status = "Anulada";
    let original = sales.find(s => s.id === saleId);
    if (original) original.status = "Anulada";
    historicalSale.lines.forEach(line => { let p = products.find(x => x.id === line.id); if (p) p.stock += line.qty; });
    if (historicalCash) {
        let valid = historicalCash.sales.filter(s => s.status !== "Anulada");
        historicalCash.voidCount = historicalCash.sales.filter(s => s.status === "Anulada").length;
        historicalCash.total = valid.reduce((sum, s) => sum + s.total, 0);
        historicalCash.cashSales = valid.filter(s => s.method === "Efectivo").reduce((sum, s) => sum + s.total, 0);
        historicalCash.finalCash = historicalCash.openingCash + historicalCash.cashSales - historicalCash.withdrawals.reduce((sum, w) => sum + w.amount, 0);
    }
    all();
    let box = historicalCash || currentShift;
    if(box){selectedCashForDetails=box;showSaleDetails(historicalSale);}
    note("Comanda anulada y stock restituido.");
};
$("cashHistoryRows").onclick = e => {
    let b = e.target.closest("[data-cash-details]");
    if (!b) return;
    if (b.dataset.cashDetails === "current") {
        showCashDetails({ ...currentShift, sales: currentShift.sales, total: activeSales().reduce((sum, s) => sum + s.total, 0), finalCash: cashInHand() });
    } else showCashDetails(cashHistory[Number(b.dataset.cashDetails) - 1]);
};
$("withdrawReason").oninput = () => { if ($("withdrawReason").value.trim()) { $("withdrawError").hidden = true; $("withdrawReason").classList.remove("is-invalid"); } };
$("shift").onchange=renderCash;
document.querySelectorAll("[data-opening]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-opening]").forEach(x=>x.classList.toggle("selected",x===b));if(b.dataset.opening==="other"){$("openingCash").hidden=false;$("openingCash").value="";$("openingCash").focus();}else{$("openingCash").hidden=true;$("openingCash").value=b.dataset.opening;}});
$("openingCash").oninput=()=>document.querySelectorAll("[data-opening]").forEach(b=>b.classList.remove("selected"));
all();
