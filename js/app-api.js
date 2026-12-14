/* Modo conectado: los datos se leen y escriben en la API, no en memoria local. */
const API_BASE = window.API_BASE_URL || "http://localhost:8787";
const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:0}).format(Number(n)||0);
const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let categories=[],products=[],cart=[],sales=[],cashSessions=[],cashSession=null,businessProfile={},cat="Todos",editing=null,user=null,tenant=null;
let pendingRequestId=null;
const pm=new bootstrap.Modal($("productModal"));
const paym=new bootstrap.Modal($("payModal"));
const categoryModal=new bootstrap.Modal($("categoryModal"));
const cashDetailModal=new bootstrap.Modal($("cashDetailModal"));
const toast=new bootstrap.Toast($("toast"));
function note(message){$("toastText").textContent=message;toast.show();}
function api(path,options={}){
 const method=options.method||"GET";
 const headers={"Content-Type":"application/json",...(options.headers||{})};
 return fetch(API_BASE+path,{...options,method,headers,credentials:"include"}).then(async response=>{
  const data=await response.json().catch(()=>({error:"Respuesta inválida del servidor."}));
  if(!response.ok)throw new Error(data.error||"No se pudo completar la operación.");
  return data;
 });
}
function loginScreen(message=""){
 document.documentElement.classList.add("api-mode");
 $("loginScreen").hidden=false;
 $("loginError").textContent=message;
 $("loginError").hidden=!message;
}
function showApp(){
 $("loginScreen").hidden=true;
 document.documentElement.classList.remove("api-mode");
 $("crumb").textContent="Ventas / Nueva venta";
 $("cashTop").textContent=tenant?.name||"Comercio";
 const brandName=tenant?.name||"Comercio";
 const brandTitle=document.querySelector(".brand strong");
 const mobileBrand=document.querySelector(".mobile-brand b");
 if(brandTitle)brandTitle.textContent=brandName;
 if(mobileBrand)mobileBrand.textContent=brandName;
 document.title=brandName+" | Mostrador";
 $("loginUserLabel").textContent=user?.fullName||user?.email||"Usuario";
 document.body.classList.add("connected-session");
 const canManageCatalog=["owner","admin","manager"].includes(user?.role);
 const canManageBusiness=["owner","admin"].includes(user?.role);
 const businessNav=$("businessProfileNav");
 if(businessNav)businessNav.hidden=!canManageBusiness;
 const productsNav=document.querySelector('[data-view="productos"]');
 if(productsNav)productsNav.hidden=!canManageCatalog;
 $("newManageCategory").hidden=!canManageCatalog;
 $("appModeLabel").textContent="　　Sistema conectado";
 $("storageLabel").textContent="Guardado en la base del comercio";
 $("cashControlDescription").textContent="El cierre finaliza el turno actual. Podés abrir una nueva caja cuando lo necesites.";
}
async function loadSession(){
 try{
  const data=await api("/api/auth/me");
  if(!data.authenticated)throw new Error("Sesión no iniciada.");
  user=data.user;tenant=data.tenant;showApp();await refreshAll();
 }catch{loginScreen();}
}
$("loginForm").onsubmit=async e=>{
 e.preventDefault();$("loginSubmit").disabled=true;
 try{
  const data=await api("/api/auth/login",{method:"POST",body:JSON.stringify({tenantSlug:$("loginTenant").value.trim(),email:$("loginEmail").value.trim(),password:$("loginPassword").value})});
  user=data.user;tenant=data.tenant;showApp();await refreshAll();note("Sesión iniciada.");
 }catch(error){loginScreen(error.message);}
 finally{$("loginSubmit").disabled=false;}
};
async function logout(){
 try{await api("/api/auth/logout",{method:"POST",body:"{}"});}catch{}
 user=null;tenant=null;cart=[];document.body.classList.remove("connected-session");loginScreen();
}
$("logoutButton").onclick=logout;
function invalidatePendingSale(){pendingRequestId=null;}
function subtotal(){return cart.reduce((sum,p)=>sum+p.price*p.qty,0);}
function discountValue(){
 const rate=$("discount").value==="other"?Number($("discountOther").value)||0:Number($("discount").value);
 return Math.round(subtotal()*Math.min(100,Math.max(0,rate))/100);
}
function extraValue(){return $("extra").value==="other"?Math.max(0,Number($("extraOther").value)||0):Number($("extra").value);}
function total(){return Math.max(0,subtotal()-discountValue()+extraValue());}
function resetAdjustments(){
 $("discount").value="0";$("discountOther").value="";$("discountOther").hidden=true;
 $("extra").value="0";$("extraOther").value="";$("extraOther").hidden=true;
}
function productById(id){return products.find(p=>p.id===id);}
function activeCategories(){return categories.filter(c=>c.active!==0);}
function renderProducts(){
 const query=$("search").value.toLowerCase();
 const icons={Empanadas:"◉",Tartas:"◇",Platos:"♨",Guarniciones:"✣",Bebidas:"◌"};
 if(cat==="Todos"){
  const cards=activeCategories().map(c=>{
   const count=products.filter(p=>p.categoryId===c.id&&p.active!==0&&p.name.toLowerCase().includes(query)).length;
   return '<article class="category-card"><button class="category-open" data-category="'+esc(c.id)+'"><span class="symbol">'+(icons[c.name]||"◇")+'</span><span class="category-card-copy"><strong>'+esc(c.name)+'</strong><small>'+count+' productos</small></span><span class="category-arrow">→</span></button></article>';
  }).join("");
  $("catalogTitle").textContent="Categorías";$("count").textContent=activeCategories().length+" categorías";$("catalogActions").innerHTML="";
  $("productGrid").classList.add("category-grid");$("productGrid").innerHTML=cards||"<p>Todavía no hay categorías.</p>";return;
 }
 const category=categories.find(c=>c.id===cat);
 const list=products.filter(p=>p.categoryId===cat&&p.active!==0&&p.name.toLowerCase().includes(query)).sort((a,b)=>a.name.localeCompare(b.name,"es"));
 $("catalogTitle").textContent=category?.name||"Productos";$("count").textContent=list.length+" productos";
 $("catalogActions").innerHTML='<button class="btn-main" id="backCategories">← Categorías</button>';
 $("productGrid").classList.remove("category-grid");
 $("productGrid").innerHTML=list.map(p=>'<article class="product-card"><div><div class="product-top"><span class="symbol">'+(icons[category?.name]||"◇")+'</span><span class="category">'+esc(category?.name||"")+'</span></div><h3>'+esc(p.name)+'</h3><small class="stock-label">'+(p.stock===null?"Sin control de stock":p.stock+" disponibles")+'</small></div><div class="product-bottom"><b class="price">'+money(p.price)+'</b><button class="add" data-add="'+esc(p.id)+'" '+(p.stock!==null&&p.stock<1?"disabled":"")+'>+</button></div></article>').join("")||"<p>No encontramos productos.</p>";
}
function renderCart(){
 $("orderCount").textContent=cart.reduce((sum,p)=>sum+p.qty,0);
 $("orderItems").innerHTML=cart.length?cart.map(p=>'<div class="cart-row"><div><strong>'+esc(p.name)+'</strong><small>'+money(p.price)+' c/u</small></div><div class="qty"><button data-q="'+esc(p.id)+'" data-d="-1">−</button><b>'+p.qty+'</b><button data-q="'+esc(p.id)+'" data-d="1">+</button></div></div>').join(""):'<div class="empty"><div><b>El pedido está vacío</b>Agregá productos para comenzar.</div></div>';
 $("subtotal").textContent=money(subtotal());$("discountAmount").textContent="− "+money(discountValue());$("extraAmount").textContent=money(extraValue());$("total").textContent=money(total());
 $("checkout").disabled=!cart.length||!cashSession;
}
function renderManage(){
 const query=$("manageSearch").value.toLowerCase();
 $("manageSections").innerHTML=activeCategories().map(c=>{
  const rows=products.filter(p=>p.categoryId===c.id&&p.active!==0&&p.name.toLowerCase().includes(query));
  const productRows=rows.map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+money(p.price)+'</td><td>'+(p.stock===null?"—":p.stock)+'</td><td class="text-end"><button class="action" data-edit="'+esc(p.id)+'">Editar</button><button class="action del" data-del="'+esc(p.id)+'">Desactivar</button></td></tr>').join("")||'<tr><td colspan="4" class="text-secondary">Todavía no hay productos.</td></tr>';
  return '<section class="panel manage-section"><div class="manage-section-head"><h2>'+esc(c.name)+'</h2><button class="btn-main" data-new-product="'+esc(c.id)+'">＋ Nuevo producto</button></div><div class="table-responsive"><table class="table"><thead><tr><th>PRODUCTO</th><th>PRECIO</th><th>STOCK</th><th></th></tr></thead><tbody>'+productRows+'</tbody></table></div></section>';
 }).join("")||'<div class="panel table-panel text-secondary">Todavía no hay categorías.</div>';
}
function renderCash(){
 const open=Boolean(cashSession);
 $("cashHeading").textContent=open?"Caja abierta":"Caja cerrada";
 $("cashDesc").textContent=open?"La caja se encuentra abierta para registrar ventas.":"La caja está cerrada. Abrila para registrar ventas.";
 $("cashAction").textContent=open?"Cerrar caja":"Abrir caja";
 $("openingControls").hidden=open;$("withdrawControls").hidden=!open;
 $("cashTop").textContent=open?"● Caja abierta":"● Caja cerrada";
 $("cashSales").textContent=sales.filter(s=>s.status==="confirmed").length;
 $("cashTotal").textContent=money(sales.filter(s=>s.status==="confirmed").reduce((n,s)=>n+s.totalArs,0));
 $("cashExpected").textContent=money(cashSession?.expectedAmount||0);
 $("withdrawTotal").textContent=money(cashSession?.withdrawals||0);
 const methods=[["cash","Efectivo"],["debit","Débito"],["credit","Crédito"],["transfer","Transferencia"]];
 $("paymentBreakdown").innerHTML=methods.map(([key,label])=>'<p>'+label+'<b>'+money(sales.filter(s=>s.status==="confirmed"&&s.paymentMethod===key).reduce((n,s)=>n+s.totalArs,0))+'</b></p>').join("");
 $("turnLabel").textContent=cashSession?.shift==="night"?"Noche":"Día";
 $("cashAction").disabled=open&&!["owner","admin","manager"].includes(user?.role);$("withdrawAction").disabled=!open;
}
function renderHistory(){
 $("cashHistoryRows").innerHTML=cashSessions.map(c=>{
  const expected=c.openingAmountArs+c.cashSales-c.withdrawals;
  return '<tr><td>'+esc(c.shift==="night"?"Noche":"Día")+' <span class="chip">'+(c.status==="open"?"Abierta":"Cerrada")+'</span></td><td>'+esc(c.openedAt)+'</td><td>'+esc(c.closedAt||"—")+'</td><td>'+c.salesCount+'</td><td>'+c.voidCount+'</td><td>'+money(c.salesTotal)+'</td><td>'+money(c.closingAmountArs??expected)+'</td><td class="text-end"><button class="action" data-cash-details="'+esc(c.id)+'">Ver detalles</button></td></tr>';
 }).join("")||'<tr><td colspan="8" class="text-center text-secondary p-4">Todavía no hay cajas registradas.</td></tr>';
}
async function refreshAll(){
 const [cats,prods,cash,salesData,history,profileData]=await Promise.all([
  api("/api/categories"),api("/api/products"),api("/api/cash/current"),api("/api/sales?limit=100"),api("/api/cash/history"),api("/api/business-profile")
 ]);
 categories=cats.categories||[];
 businessProfile=profileData.profile||{};
 if(tenant&&businessProfile.commercialName)tenant.name=businessProfile.commercialName;
 renderBusinessProfile();
 products=(prods.products||[]).filter(p=>p.active!==0).map(p=>({id:p.id,name:p.name,categoryId:p.categoryId,cat:p.categoryName,subcat:p.description||"",price:p.priceArs,stock:p.stockQuantity}));
 cart=cart.map(row=>{const latest=products.find(p=>p.id===row.id);return latest?{...latest,qty:row.qty}:null;}).filter(Boolean);
 cashSession=cash.cashSession?{...cash.cashSession,shift:cash.cashSession.shift}:null;
 sales=salesData.sales||[];cashSessions=history.cashSessions||[];
 renderProducts();renderCart();renderManage();renderCash();renderHistory();
}
function renderBusinessProfile(){
 const p=businessProfile||{};
 $("businessCommercialName").value=p.commercialName||tenant?.name||"";
 $("businessLegalName").value=p.legalName||"";
 $("businessCuit").value=p.cuit||"";
 $("businessAddress").value=p.address||"";
 $("businessIva").value=p.ivaCondition||"";
 $("businessPhone").value=p.phone||"";
 $("businessEmail").value=p.email||"";
 const brand=document.querySelector(".brand strong");
 if(brand&&p.commercialName)brand.textContent=p.commercialName;
 const mobile=document.querySelector(".mobile-brand b");
 if(mobile&&p.commercialName)mobile.textContent=p.commercialName;
}
$("businessProfileForm").onsubmit=async e=>{
 e.preventDefault();
 const payload={
  commercialName:$("businessCommercialName").value.trim(),
  legalName:$("businessLegalName").value.trim(),
  cuit:$("businessCuit").value.trim(),
  address:$("businessAddress").value.trim(),
  ivaCondition:$("businessIva").value,
  phone:$("businessPhone").value.trim(),
  email:$("businessEmail").value.trim()
 };
 const button=$("saveBusinessProfile");button.disabled=true;
 try{
  const result=await api("/api/business-profile",{method:"PATCH",body:JSON.stringify(payload)});
  businessProfile=result.profile;tenant.name=result.profile.commercialName;renderBusinessProfile();
  note("Datos del comercio guardados.");
 }catch(error){note(error.message);}
 finally{button.disabled=false;}
};
async function refreshAfterMutation(message){
 note(message);
 try{await refreshAll();}
 catch{note(message+" La operación quedó guardada, pero no se pudo actualizar la pantalla. Recargá los datos.");}
}
function categoryOptions(selected){
 $("pCategory").innerHTML=activeCategories().map(c=>'<option value="'+esc(c.id)+'" '+(c.id===selected?"selected":"")+'>'+esc(c.name)+'</option>').join("");
}
function productModalOpen(product=null,categoryId=null){
 editing=product?.id||null;$("productForm").reset();
 $("modalTitle").textContent=product?"Editar producto":"Nuevo producto";
 $("pName").value=product?.name||"";categoryOptions(product?.categoryId||categoryId||activeCategories()[0]?.id);
 $("pSubcategory").value=product?.subcat||"";$("pPrice").value=product?.price??"";
 $("pStock").value=product?.stock??"";pm.show();
}
$("productForm").onsubmit=async e=>{
 e.preventDefault();
 const payload={name:$("pName").value.trim(),categoryId:$("pCategory").value||null,description:$("pSubcategory").value.trim(),priceArs:Number($("pPrice").value),stockQuantity:$("pStock").value.trim()===""?null:Number($("pStock").value)};
 if(!payload.name||!Number.isSafeInteger(payload.priceArs)||payload.priceArs<0||(payload.stockQuantity!==null&&(!Number.isSafeInteger(payload.stockQuantity)||payload.stockQuantity<0)))return note("Revisá nombre, precio y stock.");
 try{
  if(editing)await api("/api/products?id="+encodeURIComponent(editing),{method:"PATCH",body:JSON.stringify(payload)});
  else await api("/api/products",{method:"POST",body:JSON.stringify(payload)});
  pm.hide();editing=null;await refreshAfterMutation("Producto guardado correctamente.");
 }catch(error){note(error.message);}
};
$("manageSearch").oninput=renderManage;
$("newManageCategory").onclick=()=>{$("categoryForm").reset();categoryModal.show();};
$("categoryForm").onsubmit=async e=>{
 e.preventDefault();
 try{await api("/api/categories",{method:"POST",body:JSON.stringify({name:$("categoryName").value.trim()})});categoryModal.hide();await refreshAfterMutation("Categoría creada.");}
 catch(error){note(error.message);}
};
$("manageSections").onclick=async e=>{
 const add=e.target.closest("[data-new-product]"),edit=e.target.closest("[data-edit]"),del=e.target.closest("[data-del]");
 if(add){productModalOpen(null,add.dataset.newProduct);return;}
 if(edit){const p=productById(edit.dataset.edit);if(p)productModalOpen(p);return;}
 if(del){const p=productById(del.dataset.del);if(!p||!confirm("¿Desactivar "+p.name+"?"))return;try{await api("/api/products?id="+encodeURIComponent(p.id),{method:"DELETE"});await refreshAfterMutation("Producto desactivado.");}catch(error){note(error.message);}}
};
$("catalogActions").onclick=e=>{if(e.target.closest("#backCategories")){cat="Todos";renderProducts();}};
$("productGrid").onclick=e=>{
 const category=e.target.closest("[data-category]"),add=e.target.closest("[data-add]");
 if(category){cat=category.dataset.category;renderProducts();return;}
 if(add){const p=productById(add.dataset.add);if(!p)return;invalidatePendingSale();const row=cart.find(x=>x.id===p.id);if(p.stock!==null&&p.stock<1)return;if(row){if(p.stock!==null&&row.qty>=p.stock)return;row.qty++;}else cart.push({...p,qty:1});renderCart();}
};
$("search").oninput=renderProducts;
$("orderItems").onclick=e=>{
 const b=e.target.closest("[data-q]");if(!b)return;
 const p=cart.find(x=>x.id===b.dataset.q);if(!p)return;invalidatePendingSale();
 p.qty+=Number(b.dataset.d);if(p.qty<=0)cart=cart.filter(x=>x.id!==p.id);
 else if(p.stock!==null&&p.qty>p.stock)p.qty=p.stock;
 renderCart();
};
function updatePay(){
 $("payTotal").textContent=money(total());
 const received=Number($("received").value)||0;$("change").textContent=money(Math.max(0,received-total()));
}
$("checkout").onclick=()=>{
 if(!cashSession)return note("Primero tenés que abrir la caja.");
 if(!cart.length)return note("Agregá productos al pedido.");
 $("method").value="Efectivo";$("received").disabled=false;$("received").value=total();$("cashQuickAmounts").hidden=false;updatePay();paym.show();
};
$("discount").onchange=()=>{invalidatePendingSale();$("discountOther").hidden=$("discount").value!=="other";updatePay();renderCart();};
$("discountOther").oninput=()=>{invalidatePendingSale();updatePay();renderCart();};
$("extra").onchange=()=>{invalidatePendingSale();$("extraOther").hidden=$("extra").value!=="other";updatePay();renderCart();};
$("extraOther").oninput=()=>{invalidatePendingSale();updatePay();renderCart();};
$("received").oninput=()=>{invalidatePendingSale();updatePay();};
$("method").onchange=()=>{invalidatePendingSale();$("received").disabled=$("method").value!=="Efectivo";$("cashQuickAmounts").hidden=$("method").value!=="Efectivo";if($("received").disabled)$("received").value=total();updatePay();};
$("cashQuickAmounts").onclick=e=>{
 const b=e.target.closest("[data-received]");if(!b)return;
 invalidatePendingSale();$("received").value=b.dataset.received==="exact"?total():Number(b.dataset.received);updatePay();
};
$("payForm").onsubmit=async e=>{
 e.preventDefault();
 const methodMap={"Efectivo":"cash","Débito":"debit","Crédito":"credit","Transferencia":"transfer"};
 const paymentMethod=methodMap[$("method").value],receivedArs=paymentMethod==="cash"?Number($("received").value):total();
 if(paymentMethod==="cash"&&receivedArs<total())return note("El importe recibido no alcanza para cubrir el total.");
 const requestId=pendingRequestId||("sale_"+crypto.randomUUID());pendingRequestId=requestId;
 const notes=$("saleNotes").value.trim();
 const payload={requestId,items:cart.map(p=>({productId:p.id,quantity:p.qty})),discountArs:discountValue(),extraArs:extraValue(),paymentMethod,receivedArs,notes};
 const shouldPrint=$("print").checked;
 const printWindow=shouldPrint?window.open("","_blank","width=460,height=720"):null;
 const submit=e.submitter;if(submit)submit.disabled=true;
 try{
  const result=await api("/api/sales",{method:"POST",body:JSON.stringify(payload)});
  const completed=result.duplicate?(await api("/api/sales?id="+encodeURIComponent(result.sale.id))).sale:result.sale;
  cart=[];pendingRequestId=null;$("saleNotes").value="";resetAdjustments();paym.hide();note("Venta confirmada correctamente.");
  try{await refreshAll();}catch(error){note("La venta quedó confirmada, pero no se pudo actualizar la pantalla. Recargá los datos. "+error.message);}
  if(shouldPrint){if(printWindow)printSale(completed,printWindow);else note("La venta se confirmó, pero el navegador bloqueó la ventana de impresión. Podés reimprimirla desde el historial.");}
 }catch(error){if(printWindow)printWindow.close();note(error.message);}
 finally{if(submit)submit.disabled=false;}
};
function printSale(s,targetWindow){
 const p=businessProfile||{};
 const date=new Date(s.createdAt||Date.now()).toLocaleString("es-AR");
 const methodLabels={cash:"Efectivo",debit:"Débito",credit:"Crédito",transfer:"Transferencia"};
 const itemRows=(s.items||[]).map(item=>'<tr><td>'+esc(item.name)+'</td><td class="qty">'+item.quantity+'</td><td>'+money(item.unitPriceArs)+'</td><td>'+money(item.lineTotalArs)+'</td></tr>').join("");
 const businessLines=[
  p.legalName?'<p><b>Razón social:</b> '+esc(p.legalName)+'</p>':"",
  p.cuit?'<p><b>CUIT:</b> '+esc(p.cuit)+'</p>':"",
  p.address?'<p><b>Domicilio:</b> '+esc(p.address)+'</p>':"",
  p.ivaCondition?'<p><b>IVA:</b> '+esc(p.ivaCondition)+'</p>':"",
  p.phone?'<p><b>Tel.:</b> '+esc(p.phone)+'</p>':"",
  p.email?'<p><b>Email:</b> '+esc(p.email)+'</p>':""
 ].join("");
 const w=targetWindow===undefined?window.open("","_blank","width=460,height=720"):targetWindow;if(!w)return note("El navegador bloqueó la ventana de impresión.");
 w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Comanda interna</title><style>@page{margin:4mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#111;width:72mm;max-width:100%;margin:0 auto;padding:2mm}h1,h2,p{text-align:center;margin:4px 0}h1{font-size:20px}h2{font-size:15px;margin-top:12px}.business{text-align:left;border-bottom:1px dashed #333;padding:8px 0}.business p{text-align:left;font-size:11px;margin:3px 0}.notice{text-align:center;font-weight:bold;border:1px solid #111;padding:6px;margin:10px 0}.meta{font-size:11px;line-height:1.5;text-align:left}table{width:100%;border-collapse:collapse;margin:12px 0;font-size:11px}th,td{padding:5px 2px;border-bottom:1px dashed #999;text-align:right}th:first-child,td:first-child{text-align:left}th:nth-child(2),td:nth-child(2){text-align:center}.totals p{display:flex;justify-content:space-between;text-align:left;margin:5px 0}.total{font-size:17px;font-weight:bold;border-top:1px solid #111;padding-top:8px}.notes{border-top:1px dashed #333;padding-top:8px;margin-top:10px}.footer{text-align:center;font-size:10px;margin-top:16px}</style></head><body><h1>'+esc(p.commercialName||tenant?.name||"Comercio")+'</h1><div class="business">'+businessLines+'</div><div class="notice">'+(s.status==="voided"?"COMANDA ANULADA":"COMANDA INTERNA · NO ES FACTURA")+'</div><p class="meta"><b>N.º de pedido:</b> '+esc(String(s.id||"").slice(0,8).toUpperCase())+'<br><b>Fecha y hora:</b> '+esc(date)+'</p><h2>Detalle del pedido</h2><table><thead><tr><th>Producto</th><th>Cant.</th><th>Precio</th><th>Importe</th></tr></thead><tbody>'+itemRows+'</tbody></table><div class="totals"><p><span>Subtotal</span><b>'+money(s.subtotalArs)+'</b></p><p><span>Descuento</span><b>− '+money(s.discountArs)+'</b></p><p><span>Adicional</span><b>'+money(s.extraArs)+'</b></p><p class="total"><span>TOTAL</span><b>'+money(s.totalArs)+'</b></p></div><div class="meta"><p><b>Medio de pago:</b> '+esc(methodLabels[s.paymentMethod]||s.paymentMethod||"—")+'</p><p><b>Importe recibido:</b> '+money(s.receivedArs)+'</p><p><b>Vuelto:</b> '+money(s.changeArs)+'</p></div>'+(s.notes?'<div class="notes"><b>Notas:</b> '+esc(s.notes)+'</div>':"")+'<p class="footer">Documento interno de control. No válido como factura fiscal.</p></body></html>');
 w.document.close();w.focus();w.print();
}
$("cashAction").onclick=async()=>{
 if(cashSession){
  const amount=prompt("Ingresá el efectivo contado al cierre (pesos):",String(cashSession.expectedAmount||0));
  if(amount===null)return;const closingAmountArs=Number(amount);
  if(!Number.isSafeInteger(closingAmountArs)||closingAmountArs<0)return note("Ingresá un importe válido.");
  if(!confirm("¿Confirmás el cierre de caja?"))return;
  try{const result=await api("/api/cash/close",{method:"POST",body:JSON.stringify({closingAmountArs})});await refreshAfterMutation("Caja cerrada. Diferencia: "+money(result.summary.differenceArs));}
  catch(error){note(error.message);}
 }else{
  const openingAmountArs=Number($("openingCash").value);
  if($("openingCash").value.trim()===""||!Number.isSafeInteger(openingAmountArs)||openingAmountArs<0)return note("Ingresá cuánto efectivo hay en caja para abrir.");
  const shift=$("shift").value==="Noche"?"night":"day";
  try{await api("/api/cash/open",{method:"POST",body:JSON.stringify({shift,openingAmountArs})});await refreshAfterMutation("Caja abierta.");}
  catch(error){note(error.message);}
 }
};
$("withdrawAction").onclick=async()=>{
 const amountArs=Number($("withdrawAmount").value),reason=$("withdrawReason").value.trim();
 $("withdrawError").hidden=Boolean(reason);$("withdrawReason").classList.toggle("is-invalid",!reason);
 if(!reason){$("withdrawError").hidden=false;return;}
 if(!Number.isSafeInteger(amountArs)||amountArs<=0)return note("Ingresá un importe válido.");
 try{await api("/api/cash/movements",{method:"POST",body:JSON.stringify({type:"withdrawal",amountArs,reason})});$("withdrawAmount").value="";$("withdrawReason").value="";await refreshAfterMutation("Retiro registrado.");}
 catch(error){note(error.message);}
};
$("withdrawReason").oninput=()=>{if($("withdrawReason").value.trim()){$("withdrawError").hidden=true;$("withdrawReason").classList.remove("is-invalid");}};
async function showSaleDetails(saleId){
 const data=await api("/api/sales?id="+encodeURIComponent(saleId));
 const sale=data.sale;
 const lines=sale.items.map(item=>'<p><span>'+esc(item.name)+' × '+item.quantity+' <small>('+money(item.unitPriceArs)+' c/u)</small></span><b>'+money(item.lineTotalArs)+'</b></p>').join("");
 const methods={cash:"Efectivo",debit:"Débito",credit:"Crédito",transfer:"Transferencia"};
 const canVoid=["owner","admin","manager"].includes(user?.role);
 $("cashDetailTitle").textContent="Comanda · "+sale.id.slice(0,8);
 $("cashDetailContent").innerHTML='<article class="sale-detail"><div class="sale-detail-head"><strong>'+(sale.status==="confirmed"?"Confirmada":"Anulada")+'</strong><div><button class="action" data-print-sale="'+esc(sale.id)+'">Imprimir comanda</button>'+(sale.status==="confirmed"&&canVoid?'<button class="action del" data-void-sale="'+esc(sale.id)+'">Anular comanda</button>':"")+'</div></div><small class="text-secondary">'+esc(sale.createdAt)+'</small><div class="sale-lines">'+lines+'</div><p>Subtotal <b>'+money(sale.subtotalArs)+'</b></p><p>Descuento <b>− '+money(sale.discountArs)+'</b></p><p>Adicional <b>'+money(sale.extraArs)+'</b></p><p class="sale-total">Total <strong>'+money(sale.totalArs)+'</strong></p><p>Medio de pago <b>'+methods[sale.paymentMethod]+'</b></p><p>Importe recibido <b>'+money(sale.receivedArs)+'</b></p><p>Vuelto <b>'+money(sale.changeArs)+'</b></p>'+(sale.notes?'<p>Notas <b>'+esc(sale.notes)+'</b></p>':"")+(sale.status==="voided"?'<p>Motivo de anulación <b>'+esc(sale.voidReason||"—")+'</b></p>':"")+'</article><button class="action" data-back-to-cash>← Volver al detalle de caja</button>';
}
let selectedCashId=null;
$("cashHistoryRows").onclick=async e=>{
 const b=e.target.closest("[data-cash-details]");if(!b)return;
 const c=cashSessions.find(x=>x.id===b.dataset.cashDetails);if(!c)return;
 selectedCashId=c.id;
 try{
  const data=await api("/api/sales?cashSessionId="+encodeURIComponent(c.id));
  const sessionSales=data.sales||[];
  const saleRows=sessionSales.map(s=>'<div class="command-row"><div><strong>Comanda '+esc(s.id.slice(0,8))+'</strong><small>'+esc(s.createdAt)+' · '+(s.status==="confirmed"?"Confirmada":"Anulada")+'</small></div><div><b>'+money(s.totalArs)+'</b><button class="action" data-sale-details="'+esc(s.id)+'">Ver detalle</button></div></div>').join("")||'<p class="text-secondary">Esta caja todavía no tiene ventas.</p>';
  const methods=[["cash","Efectivo"],["debit","Débito"],["credit","Crédito"],["transfer","Transferencia"]];
  const paymentRows=methods.map(([key,label])=>{
   const amount=sessionSales.filter(s=>s.status==="confirmed"&&s.paymentMethod===key).reduce((sum,s)=>sum+s.totalArs,0);
   return '<p>'+label+' <b>'+money(amount)+'</b></p>';
  }).join("");
  const withdrawalRows=(c.withdrawalDetails||[]).map(m=>'<div class="command-row"><div><strong>'+esc(m.reason)+'</strong><small>'+esc(m.createdAt)+'</small></div><b>'+money(m.amountArs)+'</b></div>').join("")||'<p class="text-secondary">No hubo retiros en esta caja.</p>';
  $("cashDetailTitle").textContent="Caja "+(c.shift==="night"?"Noche":"Día");
  $("cashDetailContent").innerHTML='<div class="cash-detail-summary"><div><small>Apertura</small><b>'+esc(c.openedAt)+'</b></div><div><small>Cierre</small><b>'+esc(c.closedAt||"En curso")+'</b></div><div><small>Plata inicial</small><b>'+money(c.openingAmountArs)+'</b></div><div><small>Ventas</small><b>'+money(c.salesTotal)+'</b></div><div><small>Efectivo esperado/cierre</small><b>'+money(c.closingAmountArs??(c.openingAmountArs+c.cashSales-c.withdrawals))+'</b></div></div><p>Comandas: '+c.salesCount+' · Anuladas: '+c.voidCount+'</p><h3 class="detail-heading">Ventas por medio de pago</h3><div class="payment-breakdown">'+paymentRows+'</div><h3 class="detail-heading">Retiros de caja</h3><div class="command-list">'+withdrawalRows+'</div><h3 class="detail-heading">Comandas de esta caja</h3><div class="command-list">'+saleRows+'</div>';
  cashDetailModal.show();
 }catch(error){note(error.message);}
};
$("cashDetailContent").onclick=async e=>{
 const printButton=e.target.closest("[data-print-sale]");
 if(printButton){
  const printWindow=window.open("","_blank","width=460,height=720");
  if(!printWindow)return note("El navegador bloqueó la ventana de impresión.");
  try{const data=await api("/api/sales?id="+encodeURIComponent(printButton.dataset.printSale));printSale(data.sale,printWindow);}
  catch(error){printWindow.close();note(error.message);}
  return;
 }
 const detail=e.target.closest("[data-sale-details]");
 if(detail){try{await showSaleDetails(detail.dataset.saleDetails);}catch(error){note(error.message);}return;}
 if(e.target.closest("[data-back-to-cash]")){
  const button=document.querySelector('[data-cash-details="'+selectedCashId+'"]');
  if(button)button.click();return;
 }
 const voidButton=e.target.closest("[data-void-sale]");
 if(voidButton){
  const reason=prompt("Motivo de anulación (obligatorio):");if(reason===null)return;
  if(reason.trim().length<3)return note("Ingresá un motivo de al menos 3 caracteres.");
  if(!confirm("¿Confirmás la anulación de esta venta?"))return;
  try{await api("/api/sales/void",{method:"POST",body:JSON.stringify({saleId:voidButton.dataset.voidSale,reason:reason.trim()})});note("Venta anulada y stock restituido cuando corresponde.");try{await refreshAll();await showSaleDetails(voidButton.dataset.voidSale);}catch{note("La venta quedó anulada, pero no se pudo actualizar el detalle. Recargá los datos.");}}
  catch(error){note(error.message);}
 }
};
$("openingCash").oninput=()=>document.querySelectorAll("[data-opening]").forEach(b=>b.classList.remove("selected"));
document.querySelectorAll("[data-opening]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-opening]").forEach(x=>x.classList.toggle("selected",x===b));$("openingCash").hidden=b.dataset.opening!=="other";$("openingCash").value=b.dataset.opening==="other"?"":b.dataset.opening;if(b.dataset.opening==="other")$("openingCash").focus();});
document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>{
 document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+b.dataset.view));
 document.querySelectorAll(".nav-link").forEach(n=>n.classList.toggle("active",n===b));
 $("crumb").textContent=b.textContent.trim();
});
loadSession();
