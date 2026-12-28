(function(){
"use strict";

/* ============================================================
   1. STATE
   ============================================================ */
var DEFAULTS = {
  name:"nestify", tagline:"where your home gets a brain.", phone:"", email:"", website:"", address:"",
  vatPct:0, validityDays:14, overdueDays:14, staleDays:21, varianceFlag:15, warrantyMonths:36,
  termsQuotation:"All prices in USD. This quotation is valid for {validity} days from the date above. A down payment confirms the order and reserves the stock listed.",
  termsAgreement:"This agreement confirms the scope and prices listed above. The balance falls due on delivery unless a date is stated. Nestify remains the owner of the goods until payment is received in full.",
  termsInvoice:"Payment due on receipt. Please quote the reference number above with your transfer.",
  termsWarranty:""
};

var state = {
  view:"today", tab:{inventory:"stock", money:"payments"},
  filters:{sales:"open", contacts:"all", ledger:"all", projects:"all"},
  clients:[], products:[], bases:[], covers:[], transactions:[], expenses:[], deliveries:[], trash:[], services:[], sets:[], tiers:[], currencies:[], coverTypes:[],
  employees:[], payroll:[], suppliers:[], orders:[], users:[], user:null,
  settings:Object.assign({}, DEFAULTS),
  offer:{lines:[]}, ready:false, q:""
};

/* ============================================================
   2. SMALL HELPERS
   ============================================================ */
function $(id){ return document.getElementById(id); }
function el(tag, cls, html){ var n=document.createElement(tag); if(cls) n.className=cls; if(html!=null) n.innerHTML=html; return n; }
function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
function num(v){ var n=Number(v); return isFinite(n)?n:0; }
/* The books are in US dollars. A deal written in another currency is shown in it
   while CUR names that currency (see withCur); totals across deals are converted back. */
var CUR=null;
function curSym(code){
  if(!code || code==="USD") return "$";
  var c=(state.currencies||[]).filter(function(x){ return x.code===code; })[0];
  return c && c.symbol ? c.symbol : code+" ";
}
function money(v, dp, code){
  var n=num(v); var d=dp==null?2:dp;
  return (n<0?"−":"") + curSym(code||CUR) + Math.abs(n).toLocaleString("en-US",{minimumFractionDigits:d, maximumFractionDigits:d});
}
function usd(v, dp){ return money(v, dp, "USD"); }
function withCur(code, fn){ var prev=CUR; CUR=code||null; try{ return fn(); } finally{ CUR=prev; } }
function money0(v){ return money(v,0); }
function txCur(tx){ return (tx && tx.currency) || "USD"; }
function txRate(tx){ return (tx && num(tx.fxRate)) || 1; }
function inCur(tx, v, dp){ return money(v, dp, txCur(tx)); }
/* A deal's figure in dollars, at the rate it was written at. */
function toBase(tx, v){ return num(v)/txRate(tx); }
function baseOf(fn){ return function(tx){ return toBase(tx, fn(tx)); }; }
function pct(v, dp){ return (num(v)*100).toFixed(dp==null?1:dp) + "%"; }
function todayISO(){ var d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10); }
function parseISO(s){ if(!s) return null; var p=String(s).slice(0,10).split("-"); if(p.length!==3) return null; var d=new Date(Number(p[0]),Number(p[1])-1,Number(p[2])); return isNaN(d)?null:d; }
function daysSince(iso){ var d=parseISO(iso); if(!d) return null; return Math.floor((new Date(todayISO()) - d)/864e5); }
function fmtDate(iso){ var d=parseISO(iso); if(!d) return "—";
  var m=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return d.getDate()+" "+m[d.getMonth()]+" "+d.getFullYear(); }
function monthKey(iso){ return iso ? String(iso).slice(0,7) : ""; }
function monthLabel(key){
  if(!key) return "—";
  var m=["January","February","March","April","May","June","July","August","September","October","November","December"];
  var p=key.split("-"); return m[Number(p[1])-1]+" "+p[0];
}
function monthShort(key){
  var m=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  var p=key.split("-"); return m[Number(p[1])-1]+" ’"+p[0].slice(2);
}
function addMonths(key, n){
  var p=key.split("-"), d=new Date(Number(p[0]), Number(p[1])-1+n, 1);
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
}
function thisMonth(){ return todayISO().slice(0,7); }
function sortBy(arr, fn, desc){
  return arr.slice().sort(function(a,b){ var x=fn(a), y=fn(b); if(x===y) return 0; return (x<y ? -1 : 1) * (desc?-1:1); });
}
function sum(arr, fn){ return arr.reduce(function(s,x){ return s + num(fn(x)); },0); }

function toast(msg, bad, undoToken){
  var t=$("toast"); t.className = bad?"bad":""; t.innerHTML="";
  var span=document.createElement("span"); span.textContent=msg; t.appendChild(span);
  /* An action that can be taken back carries an Undo button for a while. */
  if(undoToken){
    var b=document.createElement("button"); b.type="button"; b.textContent="Undo";
    b.addEventListener("click", function(){
      t.hidden=true; clearTimeout(t._h);
      api("POST", "undo/"+undoToken).then(function(res){ return reload().then(function(){ closeDrawer(); toast(res.message||"Undone"); }); })
        .catch(function(e){ toast(e.message, true); });
    });
    t.appendChild(b);
  }
  t.hidden=false;
  clearTimeout(t._h); t._h=setTimeout(function(){ t.hidden=true; }, undoToken ? 14000 : 3000);
}

/* Tooltip used by the chart */
function showTip(html, x, y){
  var t=$("tip"); t.innerHTML=html; t.hidden=false;
  var r=t.getBoundingClientRect();
  t.style.left = Math.max(8, Math.min(window.innerWidth-r.width-8, x - r.width/2)) + "px";
  t.style.top  = Math.max(8, y - r.height - 12) + "px";
}
function hideTip(){ $("tip").hidden=true; }

/* ============================================================
   3. REFERENCE NUMBERS  (YYMM + region + type + counter)
   ============================================================ */
function yymmOf(iso){ var d=parseISO(iso)||new Date(); return String(d.getFullYear()%100).padStart(2,"0") + String(d.getMonth()+1).padStart(2,"0"); }
function regionCode(r){ return r==="48 Region" ? "L" : "W"; }   /* L: the 48 region (inside); W: the West Bank */
function typeCode(t){ return t==="Partner" ? "P" : "D"; }
/* Contact types: End User, Dealer, Partner and the company's own; each prices from one column. */
function contactTypes(){ return (state.settings && state.settings.contactTypes) || [{name:"End User", basis:"End user", fixed:true},{name:"Dealer", basis:"Dealer", fixed:true},{name:"Partner", basis:"End user", fixed:true}]; }
function priceClassOf(type){ var t=contactTypes().filter(function(x){ return x.name===type; })[0]; return t && t.basis==="Dealer" ? "Dealer" : "End User"; }
function buildRef(yymm, rc, tc, seq){ return yymm + rc + tc + String(seq).padStart(2,"0"); }
function agreementRef(ref){ return ref.slice(0,6) + "A" + ref.slice(6); }
function invoiceRef(ref){ return ref.slice(0,6) + "I" + ref.slice(6); }
function nextSeq(yymm){
  var used = state.transactions.filter(function(t){ return t.yymm===yymm; }).map(function(t){ return num(t.seq); });
  return (used.length ? Math.max.apply(null, used) : 0) + 1;
}
function nextPoRef(){
  var ym = yymmOf(todayISO());
  var used = state.orders.filter(function(o){ return (o.refNo||"").indexOf("PO"+ym)===0; })
    .map(function(o){ return num(String(o.refNo).slice(-2)); });
  return "PO" + ym + String((used.length?Math.max.apply(null,used):0)+1).padStart(2,"0");
}

/* ============================================================
   4. LOOKUPS, PRICING, COST
   ============================================================ */
function byId(list,id){ for(var i=0;i<list.length;i++){ if(list[i].id===id) return list[i]; } return null; }
function clientById(id){ return byId(state.clients,id); }
function productById(id){ return byId(state.products,id); }
function baseById(id){ return byId(state.bases,id); }
function coverById(id){ return byId(state.covers,id); }
function supplierById(id){ return byId(state.suppliers,id); }

/* Price book: dealer vs end user, per region. (Programming is stated on the offer, it adds nothing.) */
function standardUnitPrice(item, clientType, region, service){
  if(!item) return 0;
  var dealer = clientType==="Dealer";  /* a tier priced from the dealer column passes "Dealer" */
  var base = region==="West Bank"
    ? (dealer ? item.dealerPriceWB : item.endUserPriceWB)
    : (dealer ? item.dealerPrice48 : item.endUserPrice48);
  return num(base);
}
function itemCost(item){ return item ? num(item.cost!=null ? item.cost : item.baseCost) : 0; }

function serviceById(id){ return byId(state.services||[], id); }
function lineStandard(line, ctx){
  if(line.kind==="service"){ var sv=serviceById(line.serviceId); return sv ? num(sv.rate) : num(line.unitPrice); }
  if(line.kind==="combo"){
    var b=baseById(line.baseId), c=coverById(line.coverId), ct=coverTypeOf(line);
    if(!b) return 0;
    /* The base plus its cover type's add-on for this client's price column (a cover belongs to the
       type named by its line). Only a cover whose line is no type falls back to its own add-on. */
    var add = ct ? num(ctx.clientType==="Dealer" ? ct.addOnDealer : ct.addOnEndUser) : (c ? num(c.priceAddOn) : 0);
    /* Two bases under one cover: both bases' prices, the cover's add-on once. */
    var b2=baseById(line.base2Id);
    return standardUnitPrice(b, ctx.clientType, ctx.region, ctx.service) + (b2 ? standardUnitPrice(b2, ctx.clientType, ctx.region, ctx.service) : 0) + add;
  }
  return standardUnitPrice(productById(line.productId), ctx.clientType, ctx.region, ctx.service);
}
/* Frame sizes (120, 147…): a cover fits the bases of its size; either one without a size fits all. */
function coverSizes(){ var seen={}; (state.covers||[]).forEach(function(c){ if(c.size) seen[c.size]=1; }); return Object.keys(seen).sort(); }
function baseSizeOf(b){
  if(!b) return "";
  var text=" "+(b.line||"")+" "+(b.name||"")+" ", sizes=coverSizes();
  for(var i=0;i<sizes.length;i++){ if(new RegExp("(^|[^0-9])"+sizes[i].replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"([^0-9]|$)").test(text)) return sizes[i]; }
  return "";
}
function coverFits(c, b){ var bs=baseSizeOf(b); return !c.size || !bs || c.size===bs; }
function coverLabel(c){ return c.name+(c.size ? " · "+c.size : ""); }
var COVER_SIZES=["120","147"];
/* One colour = its records per size (same name, type and printed design). */
function coverKey(c){ return [(c.name||"").trim().toLowerCase(), c.line||"", (c.design||"").trim().toLowerCase()].join("|"); }
function coverSiblings(c){ var k=coverKey(c); return state.covers.filter(function(x){ return coverKey(x)===k; }); }
function coverGroups(list){
  var map={}, out=[];
  list.forEach(function(c){ var k=coverKey(c); if(!map[k]){ map[k]={key:k, items:[]}; out.push(map[k]); } map[k].items.push(c); });
  out.forEach(function(g){ g.items.sort(function(a,b){ return String(a.size||"").localeCompare(String(b.size||"")); }); g.first=g.items[0]; });
  return out;
}
function lineCost(line){
  if(line.kind==="service") return 0; /* labour: no stock, no cost of goods */
  if(line.kind==="combo"){
    var cv=coverById(line.coverId), bases=itemCost(baseById(line.baseId)) + itemCost(baseById(line.base2Id));
    if(cv) return bases + itemCost(cv);
    /* Colour not chosen yet: the average cost of that type's covers. */
    var same=state.covers.filter(function(x){ return x.line===line.coverType; });
    return bases + (same.length ? sum(same, itemCost)/same.length : 0);
  }
  return itemCost(productById(line.productId));
}
function lineName(line){
  if(line.kind==="service") return line.name || "Service";
  if(line.kind==="combo"){
    /* The client sees the base's name; type and colour are for the team. */
    var b=baseById(line.baseId), b2=baseById(line.base2Id);
    return b ? (b2 ? pairName(b.name, b2.name) : b.name) : "";
  }
  var p=productById(line.productId);
  return p ? p.name : "";
}
/* "1 gang lighting +" and "3 gang curtain +" read "1 gang lighting + 3 gang curtain" (as the server names it). */
function pairName(a, b){ var t=function(n){ return String(n||"").trim().replace(/[\s+]+$/, ""); }; return t(a)+" + "+t(b); }
function lineReady(line){
  if(line.kind==="service") return !!(line.name||"").trim();
  return line.kind==="combo" ? !!(line.baseId && (line.coverType || line.coverId)) : !!line.productId;
}
function coverTypeByCode(code){ return code ? (state.coverTypes||[]).filter(function(t){ return t.code===code; })[0] || null : null; }
function coverTypeOf(line){ var c=coverById(line.coverId); return coverTypeByCode(line.coverType || (c && c.line)); }
/* A base sold with a cover type, whose colours are still to be chosen. */
/* A base line still without its colour (an optional line at 0 needs none). */
function needsColour(li){ return li.kind==="combo" && !li.coverId && num(li.qty)>0; }
/* For the team only: "Q · Black Glossy" or "Q · colours to choose". */
function comboDetail(li){
  if(li.kind!=="combo") return "";
  var c=coverById(li.coverId), type=li.coverType || (c && c.line) || "";
  return [type, c ? c.name : "colours to choose"].filter(Boolean).join(" · ");
}

/* ============================================================
   5. TRANSACTION MATHS
   ============================================================ */
function txSubtotal(tx){ return sum(tx.lineItems||[], function(li){ return num(li.qty)*num(li.unitPrice); }); }
/* The discount on the total applies to goods; labour keeps its rate. */
function txDiscount(tx){
  return sum((tx.lineItems||[]).filter(function(li){ return li.kind!=="service"; }), function(li){ return num(li.qty)*num(li.unitPrice); }) * num(tx.discountPct);
}
function txNet(tx){ return txSubtotal(tx) - txDiscount(tx); }
function txVat(tx){ return txNet(tx) * (num(tx.vatPct)/100); }
function txTotal(tx){ return txNet(tx) + txVat(tx); }
/* What one unit of a line really sells for, after the discount on the total. */
function netUnit(tx, li){ return num(li.unitPrice) * (li.kind==="service" ? 1 : 1-num(tx.discountPct)); }
/* Money actually received: a bounced cheque is left out (the client owes it again). */
function normalizedPayments(tx){
  if(tx.payments && tx.payments.length) return tx.payments.filter(function(p){ return p.chequeStatus!=="bounced"; });
  var out=[];
  if(num(tx.downPayment)>0) out.push({date:tx.quotationDate||todayISO(), amount:num(tx.downPayment), method:"Cash", type:"Down Payment"});
  if(num(tx.otherPayments)>0) out.push({date:tx.agreementDate||tx.invoiceDate||tx.quotationDate||todayISO(), amount:num(tx.otherPayments), method:"Cash", type:"Balance Payment"});
  return out;
}
function txPaid(tx){ return sum(normalizedPayments(tx), function(p){ return p.amount; }); }
function txBalance(tx){ return txTotal(tx) - txPaid(tx); }
function txCOGS(tx){
  return sum(tx.lineItems||[], function(li){
    var unit = (li.costSnapshot!=null) ? num(li.costSnapshot) : lineCost(li);
    return num(li.qty) * unit;
  });
}
function txSubtotalBase(tx){ return toBase(tx, txNet(tx)); }
/* Cost of goods is in dollars, so the margin is too. */
function txMargin(tx){ return txSubtotalBase(tx) - txCOGS(tx); }
function txHasCost(tx){ return txCOGS(tx) > 0; }
function payState(tx){
  var paid=txPaid(tx), bal=txBalance(tx);
  if(paid<=0) return "Unpaid";
  if(bal<=0.004) return "Paid";
  return "Partial";
}
function isLive(tx){ return tx.status!=="Cancelled"; }
/* Versions: a revised quotation keeps its reference and gains -V2, -V3… */
function rootRefOf(t){ return t.rootRef || t.refNo; }
function versionsOf(t){
  var r=rootRefOf(t);
  return sortBy(state.transactions.filter(function(x){ return rootRefOf(x)===r; }), function(x){ return num(x.version)||1; });
}
function isSuperseded(t){
  var v=num(t.version)||1;
  return versionsOf(t).some(function(x){ return (num(x.version)||1)>v; });
}
function versionLabel(t){ return (num(t.version)||1)>1 ? "V"+num(t.version) : ""; }
/* Money to hand back: all of it on a cancelled deal, the overpaid part on a live one. */
function refundDue(tx){ return tx.status==="Cancelled" ? Math.max(0, txPaid(tx)) : Math.max(0, -txBalance(tx)); }
function isBilled(tx){ return tx.status==="Invoiced" || tx.status==="Delivered"; }
function txRecognisedDate(tx){ return tx.invoiceDate || tx.deliveredDate || tx.agreementDate || tx.quotationDate; }
function txAge(tx){ return daysSince(txRecognisedDate(tx)); }
function txDocDate(tx){ return tx.quotationDate || (tx.createdAt||"").slice(0,10); }

/* ============================================================
   6. STOCK
   ============================================================ */
/* Covers a line still needs from the shelf: its quantity less those already printed for it
   (and less those that left with the bases, on deliveries from before covers went through printing). */
function coverNeedLeft(li){
  if(li.kind!=="combo" || !li.coverId) return 0;
  var old=sum((state.deliveries||[]).filter(function(d){ return d.lineId===li.id && d.type==="out" && (d.coverQty==null || num(d.coverQty)>0); }),
    function(d){ return d.coverQty==null ? num(d.qty) : num(d.coverQty); });
  return Math.max(0, num(li.qty)-num(li.coverPrepared)-old);
}
function reservedFor(kind, id){
  var total=0;
  state.transactions.forEach(function(t){
    var agreed=t.status==="Agreement" || t.status==="Invoiced";
    (t.lineItems||[]).forEach(function(li){
      var left=lineLeft(li);
      if(agreed && kind==="product" && li.kind!=="combo" && li.productId===id) total+=left;
      if(agreed && kind==="base" && li.kind==="combo" && li.baseId===id) total+=left;
      if(agreed && kind==="base" && li.kind==="combo" && li.base2Id===id) total+=left;
      /* A colour, once chosen, is held for the deal until it is printed (they leave the shelf then),
         also after the bases went out. */
      if(kind==="cover" && li.kind==="combo" && li.coverId===id && isLive(t) && t.status!=="Quotation") total+=coverNeedLeft(li);
    });
  });
  return total;
}
function incomingFor(kind, id){
  var total=0;
  state.orders.forEach(function(o){
    if(o.status!=="Ordered") return;
    (o.lines||[]).forEach(function(l){ if(l.kind===kind && l.itemId===id) total+=num(l.qty); });
  });
  return total;
}
function availableOf(kind, item){ return num(item.stockOnHand) - reservedFor(kind, item.id); }
/* Covers printed for a line (or taken from the printed stock) that have not gone out yet. */
function coverPreparedLeft(li){ return Math.max(0, num(li.coverPrepared)-num(li.coverPreparedUsed)); }
function lineLeft(li){ return li.kind==="service" ? 0 : Math.max(0, num(li.qty)-num(li.deliveredQty)); }
/* Covers of the deal not yet with the client: [to print (not yet printed), printed but not handed over]. */
function coversPending(t){
  var need=sum((t.lineItems||[]).filter(function(li){ return li.kind==="combo" && li.coverId; }), function(li){ return num(li.qty); });
  var jobs=(state.printJobs||[]).filter(function(j){ return j.transactionId===t.id && j.status!=="wasted"; });
  var withClient=sum(jobs.filter(function(j){ return j.status==="delivered"; }), function(j){ return num(j.qty); });
  /* Deliveries from before covers went through printing took the covers with the bases. */
  var lineIds=(t.lineItems||[]).filter(function(li){ return li.kind==="combo"; }).map(function(li){ return li.id; });
  withClient+=sum((state.deliveries||[]).filter(function(d){ return d.type==="out" && lineIds.indexOf(d.lineId)>=0 && (d.coverQty==null || num(d.coverQty)>0); }),
    function(d){ return d.coverQty==null ? num(d.qty) : num(d.coverQty); });
  var printed=sum(jobs.filter(function(j){ return j.status==="printed"; }), function(j){ return num(j.qty); });
  var atPrinter=sum(jobs.filter(function(j){ return j.status==="to_print"; }), function(j){ return num(j.qty); });
  var toPrint=Math.max(0, need-withClient-printed);
  var notSent=Math.max(0, toPrint-atPrinter);
  return {toPrint:toPrint, notSent:notSent, atPrinter:Math.min(atPrinter, toPrint), printed:printed, any:toPrint+printed>0};
}
function coversPendingText(t){
  var p=coversPending(t); if(!p.any) return "";
  return [p.notSent ? p.notSent+" cover"+(p.notSent>1?"s":"")+" not sent to print yet" : "", p.atPrinter ? p.atPrinter+" at the printer" : "",
    p.printed ? p.printed+" printed, to hand to the client" : ""].filter(Boolean).join(" · ");
}
/* Hand over whatever is on the shelf for a deal, in one click. */
function deliverReady(t, done){
  send("POST", "transactions/"+t.id+"/deliver", {}, function(res){
    var fresh=byId(state.transactions, t.id)||t, covers=coversPendingText(fresh);
    toast((res && res.complete ? t.refNo+" is fully delivered" : t.refNo+" delivered what is in stock"+((res&&res.waiting&&res.waiting.length) ? " — still to come: "+listQty(res.waiting) : ""))+
      (covers ? ". Covers: "+covers : ""), false, res && res.undo);
    if(done) done(res);
  });
}
/* Shipments: the days something went out to the client on this deal. */
function shipmentDates(t){
  var days={};
  (state.deliveries||[]).forEach(function(d){ if(d.transactionId===t.id && d.type!=="return" && d.date) days[d.date]=1; });
  (state.printJobs||[]).forEach(function(j){ if(j.transactionId===t.id && j.status==="delivered" && j.deliveredOn) days[j.deliveredOn]=1; });
  return Object.keys(days).sort();
}
function shipmentRef(t, day){ var i=shipmentDates(t).indexOf(day); return invoiceRef(t.refNo)+"-S"+(i<0 ? 1 : i+1); }
/* What went out that day: each line with the quantity handed over, and the covers given with it. */
function shipmentLines(t, day){
  var out=[], byLine={};
  (state.deliveries||[]).forEach(function(d){
    if(d.transactionId!==t.id || d.type==="return" || d.date!==day) return;
    var li=byId(t.lineItems||[], d.lineId); if(!li) return;
    if(!byLine[li.id]){ byLine[li.id]=Object.assign({}, li, {qty:0, ordered:num(li.qty), left:lineLeft(li)}); out.push(byLine[li.id]); }
    byLine[li.id].qty+=num(d.qty);
  });
  out.forEach(function(x){ if(x.kind==="combo" && coverById(x.coverId)) x.name=x.name+" · "+coverById(x.coverId).name; });
  (state.printJobs||[]).forEach(function(j){
    if(j.transactionId!==t.id || j.status!=="delivered" || j.deliveredOn!==day) return;
    var cv=coverById(j.readyCoverId || j.coverId);
    out.push({id:"pj"+j.id, kind:"service", name:"Printed covers · "+(j.itemName||"")+(cv ? " · "+cv.name : "")+(j.room ? " · "+j.room : ""), qty:num(j.qty), unitPrice:0, serviceId:"pj", ordered:null, left:null});
  });
  return out;
}
/* On the delivery note: everything not delivered yet, and whether it is on the shelf. */
function stillDueHtml(t){
  var plan=deliveryPlan(t), rows=[];
  (t.lineItems||[]).forEach(function(li){
    var left=lineLeft(li); if(!left) return;
    var ready=sum(plan.now.filter(function(x){ return x.li===li; }), function(x){ return x.qty; });
    var name=li.name+(li.kind==="combo" && coverById(li.coverId) ? " · "+coverById(li.coverId).name : "");
    var status = needsColour(li) ? "Colour to choose" : (ready>=left ? "In stock" : (ready>0 ? ready+" in stock, "+(left-ready)+" waiting" : "Waiting for stock"));
    rows.push('<tr><td class="c">'+(rows.length+1)+'</td><td>'+esc(name)+'</td><td class="c">'+left+'</td><td class="c">'+esc(status)+'</td></tr>');
  });
  if(!rows.length) return '';
  return '<table class="d-items" style="margin-top:22px"><thead><tr class="d-ttl"><th colspan="4">Still to deliver</th></tr>'+
    '<tr><th class="c">Item</th><th>Description</th><th class="c">Still to come</th><th class="c">Status</th></tr></thead><tbody>'+rows.join("")+'</tbody></table>';
}
/* On the delivery note: where each base line's covers are, from the print list to the client. */
function coversNoteHtml(t){
  var STEP={list:"on the print list", to_print:"at the printer", printed:"printed, not handed over", delivered:"with the client"};
  var rows=[];
  (t.lineItems||[]).forEach(function(li){
    if(li.kind!=="combo" || !num(li.qty)) return;
    var jobs=(state.printJobs||[]).filter(function(j){ return j.lineId===li.id && j.status!=="wasted"; });
    var count={list:0, to_print:0, printed:0, delivered:0};
    jobs.forEach(function(j){ if(j.status in count) count[j.status]+=num(j.qty); });
    /* Deliveries from before covers went through printing took the covers with the bases. */
    count.delivered+=sum((state.deliveries||[]).filter(function(d){ return d.lineId===li.id && d.type==="out" && (d.coverQty==null || num(d.coverQty)>0); }),
      function(d){ return d.coverQty==null ? num(d.qty) : num(d.coverQty); });
    var listed=count.list+count.to_print+count.printed+count.delivered;
    var notListed=Math.max(0, num(li.qty)-listed);
    var parts=["delivered","printed","to_print","list"].filter(function(k){ return count[k]>0; }).map(function(k){ return count[k]+" "+STEP[k]; });
    if(notListed) parts.push(notListed+(li.coverId ? " not sent to print yet" : " colour to choose"));
    var done=count.delivered>=num(li.qty);
    var cv=coverById(li.coverId);
    rows.push('<tr><td class="c">'+(rows.length+1)+'</td><td>'+esc(li.name)+(cv ? ' · '+esc(cv.name) : '')+'</td><td class="c">'+num(li.qty)+'</td>'+
      '<td class="c">'+esc(parts.join(" · "))+'</td><td class="c">'+(done ? "Yes" : "No")+'</td></tr>');
  });
  if(!rows.length) return '';
  return '<table class="d-items" style="margin-top:22px"><thead><tr class="d-ttl"><th colspan="5">Covers</th></tr>'+
    '<tr><th class="c">Item</th><th>Base · cover</th><th class="c">Covers</th><th class="c">Where they are</th><th class="c">With the client</th></tr></thead><tbody>'+rows.join("")+'</tbody></table>';
}
/* What a delivery would hand over, to check and adjust before it goes out. */
function deliverPreview(t){
  var plan=deliveryPlan(t);
  if(!plan.now.length){ toast("Nothing to deliver yet: none of the remaining items are in stock", true); return; }
  var rows=plan.now.map(function(r){ return {li:r.li, name:r.name, max:r.qty, qty:r.qty, on:true}; });
  function draw(){
    var any=rows.some(function(r){ return r.on && num(r.qty)>0; });
    $("dp-box").innerHTML='<div class="mrow" style="grid-template-columns:1fr 90px 70px 36px; margin-bottom:4px"><span class="tiny muted">Item</span><span class="tiny muted">Deliver</span><span class="tiny muted">Ready</span><span></span></div>'+
      rows.map(function(r, i){
        return '<div class="mrow" style="grid-template-columns:1fr 90px 70px 36px; margin-bottom:6px'+(r.on?'':'; opacity:.45')+'" data-i="'+i+'">'+
          '<span>'+esc(r.name)+'</span>'+
          '<input data-f="qty" type="number" min="0" max="'+r.max+'" step="1" class="mono" value="'+(r.on?num(r.qty):0)+'"'+(r.on?'':' disabled')+'>'+
          '<span class="tiny muted mono">'+r.max+'</span>'+
          (r.on ? '<button class="btn quiet sm" type="button" data-f="off" aria-label="Do not deliver this" title="Not now">×</button>'
                : '<button class="btn quiet sm" type="button" data-f="on" aria-label="Deliver this" title="Put back">↺</button>')+'</div>';
      }).join("")+
      (plan.later.length ? '<p class="tiny" style="color:var(--warn); margin:8px 0 0">Not in stock, keeps waiting: '+esc(listQty(plan.later))+'</p>' : '')+
      (any ? '' : '<p class="tiny" style="color:var(--warn); margin:8px 0 0">Nothing chosen to deliver.</p>');
    $("dp-box").querySelectorAll(".mrow[data-i]").forEach(function(row){
      var r=rows[Number(row.dataset.i)];
      row.querySelectorAll("[data-f]").forEach(function(el){
        var f=el.dataset.f;
        if(f==="off"){ el.addEventListener("click", function(){ r.on=false; draw(); }); return; }
        if(f==="on"){ el.addEventListener("click", function(){ r.on=true; if(!num(r.qty)) r.qty=r.max; draw(); }); return; }
        el.addEventListener("input", function(){ r.qty=Math.max(0, Math.min(r.max, Math.round(num(el.value)))); });
      });
    });
  }
  openForm("Deliver — "+t.refNo, [
    {html:'<div id="dp-box"></div>'},
    {note:"Lower a quantity or take an item off with ×: whatever is not delivered now stays on the To deliver list. Covers are not taken with the bases; they go through the print list."}
  ], function(){
    var lines=rows.filter(function(r){ return r.on && num(r.qty)>0; }).map(function(r){ return {lineId:Number(r.li.id), qty:Math.min(r.max, num(r.qty))}; });
    if(!lines.length){ toast("Choose at least one item to deliver", true); return false; }
    send("POST", "transactions/"+t.id+"/deliver", {deliverLines:lines}, function(res){
      closeForm(); closeDrawer();
      var fresh=byId(state.transactions, t.id)||t, covers=coversPendingText(fresh);
      toast((res && res.complete ? t.refNo+" is fully delivered" : t.refNo+" delivered — still to come: "+listQty((res&&res.waiting)||[]))+
        (covers ? ". Covers: "+covers : ""), false, res && res.undo);
    });
    return false;
  });
  $("form-save").textContent="Deliver";
  draw();
}
/* Invoiced deals with something on the shelf ready to hand over. */
function readyToDeliver(){
  return state.transactions.filter(function(t){ return t.status==="Invoiced" && isLive(t); })
    .map(function(t){ return {t:t, plan:deliveryPlan(t)}; }).filter(function(x){ return x.plan.now.length; });
}
function deliveredSome(t){ return (t.lineItems||[]).some(function(li){ return num(li.deliveredQty)>0; }); }
/* What a delivery would hand over now and what would still wait for stock.
   Same rule as the server: each line takes what the shelf has, a base + cover
   pair as many as the scarcer half allows. */
function deliveryPlan(t){
  var shelf={}, now=[], later=[];
  function onShelf(kind, id){
    var k=kind+":"+id;
    if(!(k in shelf)){ var it=byId(kind==="product"?state.products:(kind==="base"?state.bases:state.covers), id); shelf[k]=it ? Math.max(0,num(it.stockOnHand)) : 0; }
    return k;
  }
  (t.lineItems||[]).forEach(function(li){
    var left=lineLeft(li); if(!left) return;
    if(needsColour(li)){ later.push({name:li.name+" (choose the cover colours)", qty:left, li:li}); return; }
    var keys = li.kind==="combo" ? [onShelf("base",li.baseId)].concat(li.base2Id ? [onShelf("base",li.base2Id)] : []) : [onShelf("product",li.productId)];
    /* Only the bases go out with a delivery; the covers come through the print list. */
    var take=Math.min.apply(null, [left].concat(keys.map(function(k){ return shelf[k]; })));
    keys.forEach(function(k){ shelf[k]-=take; });
    if(take>0) now.push({name:li.name+(li.kind==="combo" && coverById(li.coverId) ? " · "+coverById(li.coverId).name : ""), qty:take, li:li});
    if(left-take>0) later.push({name:li.name, qty:left-take, li:li});
  });
  return {now:now, later:later};
}
function listQty(rows){ return rows.map(function(r){ return r.qty+" × "+r.name; }).join(", "); }
function availCell(kind, item){
  var a=availableOf(kind,item);
  return a<0 ? '<span style="color:var(--bad)">'+a+'</span>' : String(a);
}
function isLow(kind, item){ return availableOf(kind,item) <= num(item.reorderThreshold); }
function stockValue(){
  return sum(state.products,function(p){ return num(p.stockOnHand)*itemCost(p); })
       + sum(state.bases,function(b){ return num(b.stockOnHand)*itemCost(b); })
       + sum(state.covers,function(c){ return num(c.stockOnHand)*itemCost(c); });
}
function allStockRows(){
  return state.products.map(function(p){ return {kind:"product", item:p, label:p.name}; })
    .concat(state.bases.map(function(b){ return {kind:"base", item:b, label:b.name+" · base"}; }))
    .concat(state.covers.map(function(c){ return {kind:"cover", item:c, label:coverLabel(c)+" · cover"}; }));
}

/* ============================================================
   7. CONTACT ROLL-UPS
   ============================================================ */
function txForClient(id){ return state.transactions.filter(function(t){ return t.clientId===id && isLive(t); }); }
/* Owed money starts once the client agrees: a quotation is not owed yet. */
function isAgreed(t){ return isLive(t) && (t.status==="Agreement" || isBilled(t)); }
function clientStats(c){
  var rows=txForClient(c.id), agreed=rows.filter(isAgreed);
  return {
    deals: rows.length,
    billed: sum(agreed, baseOf(txTotal)),
    paid: sum(agreed, baseOf(txPaid)),
    outstanding: sum(agreed, function(t){ return Math.max(0, toBase(t, txBalance(t))); }),
    last: rows.length ? sortBy(rows, function(t){ return txRecognisedDate(t)||""; }, true)[0] : null
  };
}
function supplierStats(s){
  var rows=state.orders.filter(function(o){ return o.supplierId===s.id && o.status!=="Cancelled"; });
  return { orders: rows.length, spent: sum(rows, poTotal) };
}
function poTotal(o){ return sum(o.lines||[], function(l){ return num(l.qty)*num(l.unitCost); }) + num(o.shipping); }
function poUnits(o){ return sum(o.lines||[], function(l){ return num(l.qty); }); }

/* ============================================================
   8. MONEY
   ============================================================ */
function operatingExpenses(list){ /* stock purchases reach the P&L as cost of goods instead */
  return list.filter(function(e){ return e.category!=="Inventory Purchase"; });
}
function ledgerRows(){
  var rows=[];
  /* Cancelled deals included: money received stays received until it is refunded. */
  state.transactions.forEach(function(t){
    normalizedPayments(t).forEach(function(p){
      var a=num(p.amount), base=toBase(t,a);
      rows.push({date:p.date, dir:a<0?"out":"in", kind:a<0?"Refund":"Client payment", label:(p.type||"Payment")+" — "+(t.clientName||""), ref:t.refNo, method:p.method||"", amount:Math.abs(base),
        orig: txCur(t)!=="USD" ? inCur(t, Math.abs(a)) : ""});
    });
  });
  state.expenses.forEach(function(e){
    rows.push({date:e.date, dir:"out", kind:"Expense", label:(e.description||e.category||"Expense")+(e.vendor?" — "+e.vendor:""), ref:e.poRef||e.category||"", method:e.paymentMethod||"", amount:num(e.amount)});
  });
  state.payroll.forEach(function(p){
    rows.push({date:p.paidDate||(p.month?p.month+"-01":""), dir:"out", kind:"Salary", label:"Salary — "+(p.employeeName||""), ref:p.month||"", method:p.method||"", amount:num(p.amount)});
  });
  return sortBy(rows, function(r){ return r.date||""; }, true);
}
function monthKeys(n){
  var keys=[], k=thisMonth();
  for(var i=n-1;i>=0;i--) keys.push(addMonths(k,-i));
  return keys;
}
function payrollMonthKey(p){
  var m=String(p.month||"");
  if(m.length===4) return "20"+m.slice(0,2)+"-"+m.slice(2);
  return monthKey(p.paidDate);
}
function collectedInMonth(key){
  var total=0;
  state.transactions.forEach(function(t){
    normalizedPayments(t).forEach(function(p){ if(monthKey(p.date)===key) total+=toBase(t, p.amount); });
  });
  return total;
}
function plForMonth(key){
  var billed = state.transactions.filter(function(t){ return isLive(t) && isBilled(t) && monthKey(txRecognisedDate(t))===key; });
  var sales = sum(billed, baseOf(txTotal));
  var cogs = sum(billed, txCOGS);
  var exp = sum(operatingExpenses(state.expenses).filter(function(e){ return monthKey(e.date)===key; }), function(e){ return e.amount; });
  var pay = sum(state.payroll.filter(function(p){ return payrollMonthKey(p)===key; }), function(p){ return p.amount; });
  return { key:key, sales:sales, cogs:cogs, gross:sales-cogs, expenses:exp, payroll:pay,
           net:sales-cogs-exp-pay, collected:collectedInMonth(key), deals:billed.length };
}
function outstandingTotal(){
  return sum(state.transactions.filter(isAgreed), function(t){ return Math.max(0, toBase(t, txBalance(t))); });
}

/* ============================================================
   9. SERVER (Laravel JSON API, session cookie + CSRF token)
   ============================================================ */
var BASE = (document.querySelector('meta[name="base-url"]')||{}).content || "";
BASE = BASE.replace(/\/$/, "");
var CSRF = (document.querySelector('meta[name="csrf-token"]')||{}).content || "";
var loading = null;

function setSync(ok, label){
  $("sync-dot").className = ok ? "" : "off";
  $("sync-label").textContent = label || (ok ? "Saved live" : "Offline — changes are not saved");
}
function api(method, path, body){
  return fetch(BASE + "/api/" + path, {
    method:method, credentials:"same-origin",
    headers:{"Accept":"application/json", "Content-Type":"application/json", "X-CSRF-TOKEN":CSRF, "X-Requested-With":"XMLHttpRequest"},
    body: body==null ? undefined : JSON.stringify(body)
  }).then(function(r){
    if(r.status===401 || r.status===419){ location.href = BASE + "/login"; throw new Error("Signed out"); }
    return r.json().catch(function(){ return {}; }).then(function(j){
      if(!r.ok){
        var msg = j.message || "Could not save";
        if(j.errors){ var k=Object.keys(j.errors)[0]; if(k && j.errors[k][0]) msg=j.errors[k][0]; }
        var err = new Error(msg); err.status = r.status; throw err;
      }
      return j;
    });
  });
}
/* Pull every record from the server and redraw. */
function reload(){
  if(loading) return loading;
  loading = api("GET", "bootstrap").then(function(d){
    ["clients","products","bases","covers","transactions","expenses","employees","payroll","suppliers","orders","users","deliveries","trash","services","sets","tiers","currencies","coverTypes","projects","categories","serviceRequests","printJobs","advances"].forEach(function(k){
      state[k] = d[k] || [];
    });
    state.user = d.user;
    state.history = d.history || {};
    state.permissionAreas = d.permissionAreas || null;
    showHistory();
    applyRole();
    autoDownloadBackup(d.autoBackup);
    sendPendingBackupMail(d.backupMailPending);
    state.settings = Object.assign({}, DEFAULTS, d.settings || {});
    prepareWhiteLogo();
    state.ready = true;
    setSync(true);
    applyBrand(); render();
  }).catch(function(e){
    if(e.message!=="Signed out") setSync(false, "Offline — retrying");
  }).then(function(){ loading = null; });
  return loading;
}
/* Undo / Redo at the top: steps back or forward through this person's own changes. */
function showHistory(){
  var h=state.history||{};
  [["hist-undo","undo","Undo"],["hist-redo","redo","Redo"]].forEach(function(x){
    var b=$(x[0]); if(!b) return;
    b.disabled=!h[x[1]];
    b.title = h[x[1]] ? x[2]+": "+h[x[1]]+(x[1]==="undo"?"  (Ctrl+Z)":"  (Ctrl+Y)") : "Nothing to "+x[1];
  });
}
var stepping=false;
function historyStep(which){
  if(stepping || !(state.history||{})[which]) return;
  stepping=true;
  api("POST", "history/"+which).then(function(res){
    state.history = res.history || {}; showHistory();
    return reload().then(function(){ closeDrawer(); toast(res.message || "Done"); });
  }).catch(function(e){ toast(e.message, true); reload(); })
    .then(function(){ stepping=false; });
}
$("hist-undo").addEventListener("click", function(){ historyStep("undo"); });
$("hist-redo").addEventListener("click", function(){ historyStep("redo"); });
document.addEventListener("keydown", function(e){
  if(!(e.ctrlKey||e.metaKey) || e.altKey) return;
  var k=e.key.toLowerCase(), which = (k==="z" && !e.shiftKey) ? "undo" : (k==="y" || (k==="z" && e.shiftKey)) ? "redo" : null;
  if(!which) return;
  /* Inside a text box, Ctrl+Z belongs to the typing; with a window open, it waits. */
  var a=document.activeElement, tag=a && a.tagName;
  if(tag==="INPUT" || tag==="TEXTAREA" || tag==="SELECT" || (a && a.isContentEditable)) return;
  if(!$("form-overlay").hidden || !$("composer").hidden) return;
  e.preventDefault(); historyStep(which);
});
function startDb(){
  reload();
  /* Other people's changes appear within half a minute. */
  setInterval(function(){ if(!document.hidden && $("form-overlay").hidden && $("composer").hidden) reload(); }, 30000);
  document.addEventListener("visibilitychange", function(){ if(!document.hidden) reload(); });
}
/* Run a write, refresh the data, then continue. */
var sending=false;
/* ============================================================
   THE LAST RECORD YOU ADDED OR CHANGED stays marked in its list
   (offers and sales orders, projects, contacts, products, bases, covers).
   Kept per person on this computer.
   ============================================================ */
var RECENT_ROWS={transactions:'#sales-body tr[data-tx="ID"]', projects:'#projects-body tr[data-pj="ID"]', clients:'#contacts-body tr[data-c="ID"]',
  products:'tr[data-edit="product:ID"]', bases:'tr[data-edit="base:ID"]', covers:'tr[data-edit="cover:ID"]'};
function recentKey(){ return "nestify.recent."+((state.user && state.user.id) || ""); }
function recentAll(){ try{ return JSON.parse(localStorage.getItem(recentKey())||"{}") || {}; }catch(e){ return {}; } }
function markRecent(kind, id){
  if(!RECENT_ROWS[kind] || !id) return;
  var all=recentAll(); all[kind]=String(id);
  try{ localStorage.setItem(recentKey(), JSON.stringify(all)); }catch(e){}
  showRecent();
}
/* What a change was about, from its address: "clients/5", "transactions/12/advance", "projects" + the new id. */
function noteRecent(method, path, res){
  if(method==="DELETE" || method==="GET") return;
  var m=/^(transactions|projects|clients|products|bases|covers)(?:\/(\d+))?(?:\/|$)/.exec(path||"");
  if(m) markRecent(m[1], m[2] || (res && res.id));
}
var recentQueued=false;
function showRecent(){
  if(recentQueued) return; recentQueued=true;
  requestAnimationFrame(function(){
    recentQueued=false;
    var all=recentAll();
    document.querySelectorAll("tr.recent").forEach(function(r){
      var keep=Object.keys(all).some(function(k){ return r.matches(RECENT_ROWS[k].replace("ID", all[k])); });
      if(!keep) r.classList.remove("recent");
    });
    Object.keys(all).forEach(function(k){
      if(!RECENT_ROWS[k]) return;
      document.querySelectorAll(RECENT_ROWS[k].replace("ID", all[k])).forEach(function(r){ if(!r.classList.contains("recent")){ r.classList.add("recent"); r.title=r.title||"The last one you added or changed"; } });
    });
  });
}
/* Lists are redrawn often: mark the row again whenever they are. */
new MutationObserver(function(){ showRecent(); }).observe(document.body, {childList:true, subtree:true});

function send(method, path, body, done, okMsg){
  /* Ignore a second click while the first is still on its way. */
  if(sending) return Promise.resolve();
  sending=true; document.body.style.cursor="progress";
  document.querySelectorAll("#drawer-body button, #form-overlay .sheet-foot button").forEach(function(b){ b.disabled=true; });
  return api(method, path, body).then(function(res){
    noteRecent(method, path, res);
    return reload().then(function(){ if(okMsg) toast(okMsg, false, res && res.undo); if(done) done(res); });
  }).catch(function(e){
    if(e.message!=="Signed out") toast(e.message || "Could not save", true);
  }).then(function(){
    sending=false; document.body.style.cursor="";
    document.querySelectorAll("#drawer-body button, #form-overlay .sheet-foot button").forEach(function(b){ b.disabled=false; });
  });
}
function save(collection, id, data, done){
  send(id ? "PUT" : "POST", collection + (id ? "/" + id : ""), data, done);
}
function remove(collection, id, what, done){
  if(!window.confirm("Delete " + (what || "this record") + "? The owner can restore it from Recently deleted.")) return;
  send("DELETE", collection + "/" + id, null, function(){ closeForm(); if(done) done(); },
    "Deleted");
}
function isOwner(){ return !!(state.user && state.user.role==="owner"); }
/* What this account may do, area by area: 0 hidden, 1 can see, 2 can see and change (set per account by the owner). */
function access(area){ return state.user && state.user.access ? num(state.user.access[area]) : 0; }
function can(area, level){ return access(area) >= (level||1); }
function costsVisible(){ return can("costs"); }
/* The one region an account is kept to in an area ("" when it has them all). */
function regionOnly(area){ return (state.user && state.user.regions && state.user.regions[area]) || ""; }
function regionChoices(area, all){
  var only=regionOnly(area);
  return all.filter(function(o){ return !only || (o.value||o)===only; });
}
var ROLE_LABEL={owner:"Owner", admin:"Admin", staff:"Sales"};
/* data-need="owner", or "area" / "area:2" (2 = may change it). */
function allowed(need){
  if(!need) return true;
  if(need==="owner") return isOwner();
  var p=need.split(":"); return can(p[0], Number(p[1]||1));
}
/* Show each part of the page only to the roles that may use it; the server refuses the rest anyway. */
function applyRole(){
  if(!state.user) return;
  document.documentElement.setAttribute("data-role", state.user.role);
  document.querySelectorAll("[data-need]").forEach(function(el){ el.hidden = !allowed(el.dataset.need); });
  $("settings-link").textContent = can("settings",2) ? "Company settings" : "My account";
  if(!can("purchasing") && (state.tab.inventory==="orders" || state.tab.inventory==="suppliers")){
    state.tab.inventory="stock";
    ["stock","orders","suppliers","deliver","services","sets","printing"].forEach(function(k){ $("inv-pane-"+k).hidden = k!=="stock"; });
    $("inv-tabs").querySelectorAll("button").forEach(function(b){ b.setAttribute("aria-pressed", String(b.dataset.t==="stock")); });
  }
  if(state.view && !viewAllowed(state.view)) setView(homeView()); else syncPrimary();
}
function viewAllowed(name){ return !!VIEWS[name] && allowed(VIEWS[name].need); }
/* Where the system opens: the first page this account may see. */
function homeView(){
  var order=["today","sales","projects","inventory","contacts","warranty","money","reports","team"];
  for(var i=0;i<order.length;i++){ if(!state.user || viewAllowed(order[i])) return order[i]; }
  return "settings";
}

/* ============================================================
   10. NAVIGATION
   ============================================================ */
/* need: who may open the page; action.need: who may use its main button. */
var VIEWS = {
  today:{title:"Today", action:{label:"New offer", need:"sales:2", fn:openComposer}},
  sales:{title:"Sales", need:"sales", action:{label:"New offer", need:"sales:2", fn:openComposer}},
  inventory:{title:"Inventory", need:"inventory", action:{label:"Add product", fn:function(){ editStock("product", null); }}},
  projects:{title:"Projects", need:"projects", action:{label:"Add project", need:"projects:2", fn:function(){ editProject(null); }}},
  warranty:{title:"Warranty", need:"service", action:{label:"New service request", need:"service:2", fn:function(){ editServiceRequest(null); }}},
  contacts:{title:"Contacts", need:"contacts", action:{label:"Add contact", need:"contacts:2", fn:function(){ editClient(null); }}},
  money:{title:"Money", need:"money", action:{label:"Add expense", need:"money:2", fn:function(){ editExpense(null); }}},
  team:{title:"Team", need:"team", action:{label:"Add person", need:"team:2", fn:function(){ editEmployee(null); }}},
  reports:{title:"Monthly report", need:"reports", action:null},
  settings:{title:"Company settings", action:null}
};
function setView(name){
  if(state.user && !viewAllowed(name)) name=homeView();
  state.view = name;
  document.querySelectorAll(".view").forEach(function(v){ v.hidden = (v.id !== "view-"+name); });
  document.querySelectorAll(".nav-btn").forEach(function(b){ b.setAttribute("aria-current", String(b.dataset.view===name)); });
  var cfg = VIEWS[name] || VIEWS.today;
  $("view-title").textContent = cfg.title;
  syncPrimary();
  if(name==="settings") $("view-title").textContent = can("settings",2) ? "Company settings" : "My account";
  if(name==="settings") backupsLoaded=false; /* the list is fetched fresh each time the page is opened */
  window.scrollTo(0,0);
  render();
}
/* The page's main button, shown only to accounts that may use it. */
function syncPrimary(){
  var cfg = VIEWS[state.view] || VIEWS.today, pa = $("primary-action");
  if(cfg.action && (!state.user || allowed(cfg.action.need))){ pa.hidden=false; pa.textContent=cfg.action.label; pa.onclick=cfg.action.fn; } else { pa.hidden=true; }
  if(state.view==="inventory") syncInventoryAction();
  /* Money keeps both buttons in view: a client payment beside an expense. */
  $("second-action").hidden = !(state.view==="money" && (!state.user || allowed("money:2")));
}
function syncInventoryAction(){
  var pa=$("primary-action");
  if(state.tab.inventory==="orders"){ pa.textContent="New purchase order"; pa.onclick=function(){ editOrder(null); }; }
  else if(state.tab.inventory==="suppliers"){ pa.textContent="Add supplier"; pa.onclick=function(){ editSupplier(null); }; }
  else if(state.tab.inventory==="services"){ pa.textContent="Add service"; pa.onclick=function(){ editService(null); }; }
  else if(state.tab.inventory==="sets"){ pa.textContent="New offer"; pa.onclick=function(){ openComposer(); }; }
  else { pa.textContent="Add product"; pa.onclick=function(){ editStock("product", null); }; }
  /* The catalogue is kept by owners and admins. */
  if(state.user && !can(state.tab.inventory==="sets" ? "sales" : (state.tab.inventory==="orders" ? "purchasing" : "inventory"), 2)) pa.hidden=true;
  else if(state.view==="inventory") pa.hidden=false;
}
document.querySelectorAll(".nav-btn").forEach(function(b){
  b.addEventListener("click", function(){ setView(b.dataset.view); });
});
$("settings-link").addEventListener("click", function(){ setView("settings"); });

$("theme-toggle").addEventListener("click", function(){
  var root=document.documentElement;
  var now = root.getAttribute("data-theme");
  var next = now==="dark" ? "light" : (now==="light" ? "dark" : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "light" : "dark"));
  root.setAttribute("data-theme", next);
});

/* Segmented controls */
function wireSegmented(id, onPick){
  var wrap=$(id); if(!wrap) return;
  wrap.addEventListener("click", function(e){
    var b=e.target.closest("button"); if(!b) return;
    wrap.querySelectorAll("button").forEach(function(x){ x.setAttribute("aria-pressed", String(x===b)); });
    onPick(b.dataset.f || b.dataset.t);
  });
}
wireSegmented("sales-filter", function(v){ state.filters.sales=v; renderSales(); });
$("so-new").addEventListener("click", function(){ openSalesOrder(null); });
/* Paid now by cheque: its details go in the cheque book. */
function syncOfferCheque(){
  var on=val("of-method")==="Cheque" && !$("of-method-wrap").hidden && valNum("of-paid")>0;
  document.querySelectorAll(".of-cq").forEach(function(f){ f.hidden=!on; });
}
$("of-method").addEventListener("change", syncOfferCheque);
$("of-paid").addEventListener("input", syncOfferCheque);
wireSegmented("contacts-filter", function(v){ state.filters.contacts=v; renderContacts(); });
wireSegmented("projects-filter", function(v){ state.filters.projects=v; renderProjects(); });
wireSegmented("ledger-filter", function(v){ state.filters.ledger=v; renderLedger(); });
wireSegmented("inv-tabs", function(v){
  state.tab.inventory=v;
  $("inv-pane-stock").hidden = v!=="stock";
  $("inv-pane-orders").hidden = v!=="orders";
  $("inv-pane-suppliers").hidden = v!=="suppliers";
  $("inv-pane-deliver").hidden = v!=="deliver";
  $("inv-pane-printing").hidden = v!=="printing";
  $("inv-pane-services").hidden = v!=="services";
  $("inv-pane-sets").hidden = v!=="sets";
  syncInventoryAction(); renderInventory();
});
function openMoneyTab(v){ var b=$("money-tabs").querySelector('[data-t="'+v+'"]'); if(b) b.click(); }
wireSegmented("money-tabs", function(v){
  state.tab.money=v;
  $("money-pane-pl").hidden = v!=="pl";
  $("money-pane-expenses").hidden = v!=="expenses";
  $("money-pane-ledger").hidden = v!=="ledger";
  $("money-pane-cheques").hidden = v!=="cheques";
  $("money-pane-payments").hidden = v!=="payments";
  renderMoney();
});

/* ============================================================
   11. GENERIC FORM SHEET
   ============================================================ */
var formSave=null;
function fieldHtml(f){
  var v = f.value==null ? "" : f.value;
  var inner;
  if(f.type==="select"){
    inner = '<select id="'+f.id+'">' + (f.options||[]).map(function(o){
      var val = typeof o==="string" ? o : o.value, lab = typeof o==="string" ? o : o.label;
      return '<option value="'+esc(val)+'"'+(String(val)===String(v)?" selected":"")+'>'+esc(lab)+'</option>';
    }).join("") + '</select>';
  } else if(f.type==="textarea"){
    inner = '<textarea id="'+f.id+'">'+esc(v)+'</textarea>';
  } else {
    inner = '<input id="'+f.id+'" type="'+(f.type||"text")+'"'+(f.step?' step="'+f.step+'"':'')+(f.min!=null?' min="'+f.min+'"':'')+
            (f.type==="number"?' class="mono"':'')+' value="'+esc(v)+'"'+(f.placeholder?' placeholder="'+esc(f.placeholder)+'"':'')+'>';
  }
  return '<div class="field">' + (f.label?'<label for="'+f.id+'">'+esc(f.label)+'</label>':'') + inner + '</div>';
}
var formDelete=null;
function openForm(title, groups, onSave, onDelete){
  $("form-title").textContent = title;
  $("form-body").innerHTML = groups.map(function(g){
    if(g.heading) return '<p class="eyebrow" style="margin-top:4px">'+esc(g.heading)+'</p>';
    if(g.note) return '<p class="tiny muted">'+esc(g.note)+'</p>';
    if(g.html) return g.html;
    var fields=g.fields.filter(Boolean); /* a field can be left out for a role */
    var cols = fields.length>=3 ? "g3" : (fields.length===2 ? "g2" : "");
    return '<div class="grid '+cols+'">' + fields.map(fieldHtml).join("") + '</div>';
  }).join("");
  formSave = onSave;
  setFormDelete(onDelete);
  $("form-save").hidden = false; $("form-save").textContent = "Save";
  $("form-overlay").hidden = false;
  var first = $("form-body").querySelector("input,select,textarea"); if(first) first.focus();
}
/* An account that may only look: the same form, nothing to change or save. */
function formReadOnly(){
  $("form-body").querySelectorAll("input,select,textarea,button").forEach(function(el){ el.disabled=true; });
  $("form-save").hidden = true; setFormDelete(null);
  $("form-title").textContent += " · view only";
}
function viewOnlyUnless(area, fn){
  return function(){ var r=fn.apply(this, arguments); if(!can(area,2)) formReadOnly(); return r; };
}
/* Take out of a panel the buttons this account may not use. */
function dropEls(root, selector){ (typeof root==="string" ? $(root) : root).querySelectorAll(selector).forEach(function(el){ el.remove(); }); }
function closeForm(){ $("form-overlay").hidden = true; formSave = null; setFormDelete(null); }
function setFormDelete(fn){ formDelete = fn || null; $("form-delete").hidden = !formDelete; }
$("form-delete").addEventListener("click", function(){ if(formDelete) formDelete(); });
function val(id){ var n=$(id); return n ? n.value.trim() : ""; }
function valNum(id){ return num(val(id)); }
$("form-close").addEventListener("click", closeForm);
$("form-cancel").addEventListener("click", closeForm);
$("form-save").addEventListener("click", function(){ if(formSave && formSave()!==false) closeForm(); });

/* Drawer */
function openDrawer(title, html){
  $("drawer-title").textContent = title;
  $("drawer-body").innerHTML = html;
  $("drawer-overlay").hidden = false;
}
function closeDrawer(){ $("drawer-overlay").hidden = true; }
$("drawer-close").addEventListener("click", closeDrawer);
/* Width of the side panel: dragged by its left edge, remembered in this browser. */
(function(){
  var KEY="nestify.drawer.width", min=420;
  function maxW(){ return Math.max(min, window.innerWidth-40); }
  function setW(w, keep){
    w=Math.round(Math.min(maxW(), Math.max(min, w)));
    document.documentElement.style.setProperty("--drawer-w", w+"px");
    $("drawer-wide").textContent = w>=maxW()-2 ? "Narrow" : "Expand";
    if(keep) try{ localStorage.setItem(KEY, String(w)); }catch(e){}
  }
  var saved=0; try{ saved=Number(localStorage.getItem(KEY))||0; }catch(e){}
  if(saved) setW(saved, false);
  var dragging=false;
  $("drawer-grip").addEventListener("pointerdown", function(e){
    dragging=true; document.body.classList.add("resizing"); this.setPointerCapture(e.pointerId); e.preventDefault();
  });
  $("drawer-grip").addEventListener("pointermove", function(e){ if(dragging) setW(window.innerWidth-e.clientX, false); });
  $("drawer-grip").addEventListener("pointerup", function(){
    if(!dragging) return; dragging=false; document.body.classList.remove("resizing");
    setW(parseInt(getComputedStyle(document.documentElement).getPropertyValue("--drawer-w"))||560, true);
  });
  $("drawer-wide").addEventListener("click", function(){
    var now=$("drawer").getBoundingClientRect().width;
    setW(now>=maxW()-2 ? 560 : maxW(), true);
  });
  window.addEventListener("resize", function(){ var w=parseInt(getComputedStyle(document.documentElement).getPropertyValue("--drawer-w")); if(w) setW(w, false); });
})();

/* Windows close only from their own Close / Cancel buttons (or Esc): a click outside
   them does nothing, so a stray click never loses what was typed. The search palette
   is not a form, so it still closes on an outside click. */
$("palette").addEventListener("click", function(e){ if(e.target===$("palette")) closePalette(); });
document.addEventListener("keydown", function(e){
  if(e.key==="Escape"){
    if(!$("palette").hidden) return closePalette();
    if(!$("doc-overlay").hidden){
      if($("doc-overlay").classList.contains("doc-full")) return leaveDocFull(); /* Esc steps out of full screen first */
      return ($("doc-overlay").hidden=true);
    }
    if(!$("form-overlay").hidden) return closeForm();
    if(!$("drawer-overlay").hidden) return closeDrawer();
    /* Esc only leaves an empty offer; one with something in it waits for Save or Discard. */
    if(!$("composer").hidden){
      if(!offerHasContent()) return closeComposer();
      return toast("Your offer is still here — Save it when it is ready, or Discard to leave it");
    }
  }
  if((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==="k"){ e.preventDefault(); openPalette(); }
});

/* ============================================================
   12. SEARCH / COMMAND PALETTE
   ============================================================ */
function searchIndex(){
  var out=[];
  state.transactions.forEach(function(t){
    out.push({label:t.clientName||"—", meta:t.refNo+(t.site ? " · "+t.site : "")+(t.soldBy ? " · "+t.soldBy : ""), type:t.status, go:function(){ setView("sales"); openTx(t.id); }});
  });
  state.clients.forEach(function(c){
    out.push({label:c.name, meta:c.type+" · "+c.region, type:"Contact", go:function(){ setView("contacts"); openContact(c.id); }});
  });
  (state.projects||[]).forEach(function(p){
    out.push({label:p.name, meta:[projectNumber(p), p.type, projectPlace(p)].filter(Boolean).join(" · "), type:"Project", go:function(){ setView("projects"); openProject(p.id); }});
  });
  allStockRows().forEach(function(r){
    out.push({label:r.label, meta:money(itemCost(r.item))+" cost", type:"Stock", go:function(){ setView("inventory"); openStockItem(r.kind, r.item); }});
  });
  state.orders.forEach(function(o){
    out.push({label:o.supplierName||"Purchase order", meta:o.refNo, type:"Order", go:function(){ setView("inventory"); state.tab.inventory="orders"; editOrder(o); }});
  });
  state.suppliers.forEach(function(s){
    out.push({label:s.name, meta:"Supplier", type:"Supplier", go:function(){ setView("inventory"); editSupplier(s); }});
  });
  return out;
}
function runSearch(q){
  q = q.trim().toLowerCase();
  if(!q) return [];
  return searchIndex().filter(function(r){
    return (r.label+" "+r.meta+" "+r.type).toLowerCase().indexOf(q) >= 0;
  }).slice(0,40);
}
var paletteRows=[], paletteSel=0;
function openPalette(prefill){
  $("palette").hidden=false;
  var input=$("p-input");
  input.value = prefill || "";
  renderPalette(runSearch(input.value));
  input.focus(); input.select();
}
function closePalette(){ $("palette").hidden=true; }
function renderPalette(rows){
  paletteRows=rows; paletteSel=0;
  var box=$("p-results");
  if(!rows.length){
    box.innerHTML = '<div class="empty-block">'+($("p-input").value.trim() ? "Nothing matches that." : "Type to search clients, references, stock and orders.")+'</div>';
    return;
  }
  box.innerHTML = rows.map(function(r,i){
    return '<button class="p-item'+(i===0?" sel":"")+'" data-i="'+i+'" type="button"><span>'+esc(r.label)+'</span>'+
      '<span class="mono">'+esc(r.meta||"")+'</span><span class="type">'+esc(r.type||"")+'</span></button>';
  }).join("");
  box.querySelectorAll(".p-item").forEach(function(b){
    b.addEventListener("click", function(){ closePalette(); paletteRows[Number(b.dataset.i)].go(); });
  });
}
$("p-input").addEventListener("input", function(){ renderPalette(runSearch(this.value)); });
$("p-input").addEventListener("keydown", function(e){
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){
    e.preventDefault();
    if(!paletteRows.length) return;
    paletteSel = (paletteSel + (e.key==="ArrowDown"?1:-1) + paletteRows.length) % paletteRows.length;
    $("p-results").querySelectorAll(".p-item").forEach(function(b,i){ b.classList.toggle("sel", i===paletteSel); });
    var sel=$("p-results").querySelector(".p-item.sel"); if(sel) sel.scrollIntoView({block:"nearest"});
  }
  if(e.key==="Enter" && paletteRows[paletteSel]){ closePalette(); paletteRows[paletteSel].go(); }
});
$("search").addEventListener("focus", function(){ openPalette(this.value); this.blur(); });

/* ============================================================
   13. BRAND
   ============================================================ */
function applyBrand(){
  var s=state.settings;
  $("brand-mark").textContent = s.name || "nestify";
  $("brand-sub").textContent = "Operations";
  $("ref-hint").textContent = buildRef(yymmOf(todayISO()),"W","D", nextSeq(yymmOf(todayISO())));
  if(state.user) $("who").textContent = state.user.name + " · " + (ROLE_LABEL[state.user.role]||state.user.role);
}

/* ============================================================
   14. RENDER DISPATCH
   ============================================================ */
function figure(name, value, small){
  return '<div class="figure"><div class="v'+(small?" small":"")+'">'+value+'</div><div class="n">'+esc(name)+'</div></div>';
}
function dealStage(t){
  return t.status==="Invoiced" && deliveredSome(t) ? '<span class="pill info">Part delivered</span>' : stagePill(t.status);
}
function stagePill(s){
  var m={Quotation:"neutral", Agreement:"accent", Invoiced:"info", Delivered:"good", Cancelled:"bad",
    Installation:"warn", Programming:"accent", Support:"info", Handover:"good"};
  return '<span class="pill '+(m[s]||"neutral")+'">'+esc(s||"—")+'</span>';
}
function payPill(tx){
  if(refundDue(tx)>0.004) return '<span class="pill bad">Refund due</span>';
  if(!isLive(tx)) return '<span class="pill neutral">Closed</span>';
  var s=payState(tx), m={Paid:"good", Partial:"warn", Unpaid:"bad"};
  return '<span class="pill '+m[s]+'">'+s+'</span>';
}
function emptyRow(cols, msg){ return '<tr class="empty"><td colspan="'+cols+'">'+esc(msg)+'</td></tr>'; }

function render(){
  applyBrand();
  renderNavCounts();
  if(state.view==="today") renderHome();
  if(state.view==="sales") renderSales();
  if(state.view==="inventory") renderInventory();
  if(state.view==="contacts") renderContacts();
  if(state.view==="projects") renderProjects();
  if(state.view==="warranty") renderWarranty();
  if(state.view==="money") renderMoney();
  if(state.view==="team") renderTeam();
  if(state.view==="reports") renderReports();
  renderBell(); renderAttention();
  if(state.view==="settings"){ renderSettings(); renderAccounts(); renderData(); }
  if(!$("composer").hidden) renderComposer();
}
function renderNavCounts(){
  var q = buildQueue();
  var by = function(pred){ return q.filter(pred).length || ""; };
  $("nav-count-sales").textContent = by(function(i){ return i.area==="sales" && i.sev==="bad"; });
  $("nav-count-inventory").textContent = by(function(i){ return i.area==="inventory" && i.sev!=="info"; });
  $("nav-count-money").textContent = "";
  $("nav-count-contacts").textContent = "";
  $("nav-count-team").textContent = by(function(i){ return i.area==="team"; });
}

/* ============================================================
   15. TODAY
   ============================================================ */
function buildQueue(){
  var s=state.settings, items=[];

  state.transactions.filter(function(t){ return isLive(t) && isBilled(t) && txBalance(t) > 0.004; }).forEach(function(t){
    var age = txAge(t);
    if(age!=null && age > num(s.overdueDays)){
      items.push({sev:"bad", area:"sales", title:t.clientName+" owes "+inCur(t,txBalance(t)),
        detail:"Invoice "+invoiceRef(t.refNo)+" · "+age+" days old", value:inCur(t,txBalance(t)),
        go:function(){ setView("sales"); openTx(t.id); }});
    }
  });
  /* Everything still to deliver on a deal is now on the shelf: it can all go out. */
  if(can("sales")) state.transactions.filter(function(t){ return isLive(t) && t.status==="Invoiced"; }).forEach(function(t){
    var plan=deliveryPlan(t);
    if(!plan.now.length || plan.later.length) return;
    items.push({sev:"warn", area:"sales", title:"Everything for "+t.clientName+" is in stock — ready to deliver",
      detail:t.refNo+" · "+listQty(plan.now), value:"",
      go:function(){ setView("sales"); openTx(t.id); }});
  });
  state.transactions.filter(isLive).forEach(function(t){
    (t.milestones||[]).forEach(function(m){
      if(m.paid || !m.dueDate) return;
      var late=daysSince(m.dueDate);
      if(late==null || late<=0) return;
      items.push({sev:"bad", area:"sales", title:t.clientName+" — "+m.label+" is overdue",
        detail:t.refNo+" · due "+fmtDate(m.dueDate)+" · "+late+" day"+(late>1?"s":"")+" late", value:inCur(t,m.amount),
        go:function(){ setView("sales"); openTx(t.id); }});
    });
  });
  /* Covers to print: deals agreed whose covers are not printed yet. */
  if(can("sales")) state.transactions.filter(function(t){ return isLive(t) && (t.status==="Agreement" || t.status==="Invoiced"); }).forEach(function(t){
    var waiting=sum(dealJobs(t).filter(function(j){ return j.status==="list"; }), function(j){ return num(j.qty); }) + unlistedCovers(t);
    if(waiting>0) items.push({sev:"info", area:"inventory", title:waiting+" cover"+(waiting>1?"s":"")+" to print for "+t.clientName,
      detail:rootRefOf(t)+(unlistedCovers(t) ? " · not on the print list yet" : " · on the print list, not sent to print"), go:function(){ setView("sales"); openTx(t.id); }});
  });
  /* Bases delivered, covers not yet with the client. */
  if(can("sales")) state.transactions.filter(function(t){ return isLive(t) && deliveredSome(t); }).forEach(function(t){
    var txt=coversPendingText(t);
    if(txt) items.push({sev:"warn", area:"inventory", title:"Covers for "+t.clientName+" — bases already delivered",
      detail:rootRefOf(t)+" · "+txt, go:function(){ setView("sales"); openTx(t.id); }});
  });
  /* Service requests left waiting. */
  if(can("service")) (state.serviceRequests||[]).forEach(function(r){
    var age=daysSince(r.openedOn);
    if(r.status==="done" || age==null || age<2) return;
    var c=clientById(r.clientId);
    items.push({sev:"warn", area:"service", title:"Service request for "+(c ? c.name : "a client")+(r.status==="open" ? " is waiting" : " is still in progress"),
      detail:(r.itemName ? r.itemName+" · " : "")+"opened "+age+" days ago"+(r.technician ? " · "+r.technician : ""),
      go:function(){ setView("warranty"); editServiceRequest(r); }});
  });
  /* Cheques: to deposit when their day comes, and any that bounced while the money is still owed. */
  if(can("money")) allCheques().forEach(function(c){
    var p=c.p, t=c.t, s=p.chequeStatus||"received";
    if(s==="received" && p.chequeDue && daysSince(p.chequeDue)>=-2){
      var d=daysSince(p.chequeDue);
      items.push({sev:"warn", area:"money", title:"Deposit the cheque from "+t.clientName,
        detail:(p.chequeNo ? "No. "+p.chequeNo+" · " : "")+(p.chequeBank ? p.chequeBank+" · " : "")+(d>0 ? "could be cashed "+d+" day"+(d>1?"s":"")+" ago" : (d===0 ? "can be cashed today" : "can be cashed on "+fmtDate(p.chequeDue))),
        value:inCur(t,p.amount), go:function(){ setView("money"); openMoneyTab("cheques"); }});
    }
    if(s==="bounced" && isLive(t) && txBalance(t)>0.004){
      items.push({sev:"bad", area:"money", title:"Bounced cheque — "+t.clientName+" owes "+inCur(t,txBalance(t)),
        detail:t.refNo+(p.chequeNo ? " · cheque No. "+p.chequeNo : "")+" bounced "+fmtDate(p.chequeStatusDate||p.date),
        value:inCur(t,p.amount), go:function(){ setView("sales"); openTx(t.id); }});
    }
  });
  state.transactions.filter(function(t){ return refundDue(t)>0.004; }).forEach(function(t){
    items.push({sev:"bad", area:"sales", title:"Refund "+money(refundDue(t))+" to "+t.clientName,
      detail:t.refNo+(t.status==="Cancelled" ? " · cancelled after payment" : " · paid more than the total"), value:money(refundDue(t)),
      go:function(){ setView("sales"); openTx(t.id); }});
  });
  state.transactions.filter(function(t){ return t.status==="Agreement" && txBalance(t)>0.004; }).forEach(function(t){
    var age = daysSince(t.agreementDate);
    if(age!=null && age > num(s.overdueDays)){
      items.push({sev:"warn", area:"sales", title:t.clientName+" — agreement not yet invoiced",
        detail:"Signed "+age+" days ago · "+inCur(t,txBalance(t))+" outstanding", value:inCur(t,txBalance(t)),
        go:function(){ setView("sales"); openTx(t.id); }});
    }
  });
  state.transactions.filter(function(t){ return t.status==="Quotation" && !isSuperseded(t); }).forEach(function(t){
    var age = daysSince(txDocDate(t));
    if(age!=null && age > num(s.staleDays)){
      items.push({sev:"warn", area:"sales", title:"Quotation for "+t.clientName+" has gone quiet",
        detail:t.refNo+" · sent "+age+" days ago", value:inCur(t,txTotal(t)),
        go:function(){ setView("sales"); openTx(t.id); }});
    }
  });
  allStockRows().forEach(function(r){
    if(isLow(r.kind, r.item)){
      var inc = incomingFor(r.kind, r.item.id);
      items.push({sev: inc>0 ? "info" : "warn", area:"inventory",
        title:r.label+" is down to "+availableOf(r.kind,r.item),
        detail: inc>0 ? inc+" on the way" : "Reorder point is "+num(r.item.reorderThreshold),
        value:"", go:function(){ setView("inventory"); openStockItem(r.kind, r.item); }});
    }
  });
  state.transactions.filter(function(t){ return (t.status==="Agreement" || t.status==="Invoiced") && (t.lineItems||[]).some(needsColour); }).forEach(function(t){
    var n=sum((t.lineItems||[]).filter(needsColour), function(li){ return num(li.qty); });
    items.push({sev:"warn", area:"sales", title:"Choose the cover colours for "+t.clientName,
      detail:t.refNo+" · "+n+" base"+(n>1?"s":"")+" waiting for their colours", value:"", go:function(){ setView("sales"); openTx(t.id); }});
  });
  state.transactions.filter(function(t){ return t.status==="Invoiced" && deliveredSome(t); }).forEach(function(t){
    var plan=deliveryPlan(t);
    if(!plan.now.length) return;
    items.push({sev:"warn", area:"inventory", title:"Stock is in — deliver the rest to "+t.clientName,
      detail:t.refNo+" · "+listQty(plan.now), value:"", go:function(){ setView("sales"); openTx(t.id); }});
  });
  state.orders.filter(function(o){ return o.status==="Ordered"; }).forEach(function(o){
    var late = o.expectedDate && daysSince(o.expectedDate) > 0;
    items.push({sev: late ? "warn" : "info", area:"inventory",
      title:(late?"Late from ":"On order from ")+(o.supplierName||"supplier"),
      detail:o.refNo+" · "+poUnits(o)+" units"+(o.expectedDate ? " · due "+fmtDate(o.expectedDate) : ""),
      value:money(poTotal(o)), go:function(){ setView("inventory"); state.tab.inventory="orders"; editOrder(o); }});
  });
  var mk = thisMonth().replace("-","").slice(2);
  state.employees.filter(function(e){ return e.active!==false; }).forEach(function(e){
    var paid = state.payroll.some(function(p){ return p.employeeId===e.id && p.month===mk; });
    if(!paid && new Date().getDate() >= 25){
      items.push({sev:"info", area:"team", title:"Salary due — "+e.name, detail:monthLabel(thisMonth()),
        value:money(e.monthlySalary), go:function(){ setView("team"); }});
    }
  });
  var noCost = costsVisible() ? allStockRows().filter(function(r){ return itemCost(r.item)<=0; }) : [];
  if(noCost.length){
    items.push({sev:"info", area:"inventory", title:noCost.length+" item"+(noCost.length>1?"s have":" has")+" no cost recorded",
      detail:"Margin stays blank until you add what you pay for them", value:"",
      go:function(){ setView("inventory"); }});
  }
  var order={bad:0, warn:1, info:2};
  return items.sort(function(a,b){ return order[a.sev]-order[b.sev]; });
}

/* ---------- Today: the nestify mark, and a tile for every page this account may open ---------- */
var HOME_TILES=[
  {view:"sales", title:"Sales", sub:"Offers, deals and sales orders"},
  {view:"projects", title:"Projects", sub:"The homes and buildings you fit"},
  {view:"inventory", title:"Inventory", sub:"Stock, purchase orders and suppliers"},
  {view:"contacts", title:"Contacts", sub:"Clients, dealers and partners"},
  {view:"warranty", title:"Warranty", sub:"What is covered, and service requests"},
  {view:"money", title:"Money", sub:"Expenses, payments and profit"},
  {view:"reports", title:"Reports", sub:"The month at a glance"},
  {view:"team", title:"Team", sub:"People and salaries"},
  {view:"settings", title:"Settings", sub:"Company, accounts and backups"}
];
/* One line of what is going on in each page, when there is something to say. */
function homeHint(view){
  var q=buildQueue();
  if(view==="sales"){ var open=state.transactions.filter(function(t){ return isLive(t) && t.status!=="Delivered" && !isSuperseded(t); }).length; return open ? open+" open" : ""; }
  if(view==="projects"){ var going=(state.projects||[]).filter(function(p){ var s=projectStageName(p); return s && s!=="Handover" && s!=="Cancelled"; }).length; return going ? going+" in progress" : ""; }
  if(view==="inventory"){ var low=q.filter(function(i){ return i.area==="inventory" && i.sev!=="info"; }).length; return low ? low+" to look at" : ""; }
  if(view==="contacts"){ var owing=state.clients.filter(function(c){ return clientStats(c).outstanding>0.004; }).length; return owing ? owing+" owe you" : ""; }
  if(view==="money"){ return "Collected in "+monthShort(thisMonth())+": "+money0(plForMonth(thisMonth()).collected); }
  if(view==="warranty"){ var openSr=(state.serviceRequests||[]).filter(function(r){ return r.status!=="done"; }).length; return openSr ? openSr+" open request"+(openSr>1?"s":"") : ""; }
  if(view==="team"){ var n=(state.employees||[]).filter(function(e){ return e.active!==false; }).length; return n ? n+(n===1 ? " person" : " people") : ""; }
  return "";
}
function renderHome(){
  var h=new Date().getHours(), first=state.user ? String(state.user.name||"").split(" ")[0] : "";
  $("home-greet").textContent=(h<12 ? "Good morning" : (h<18 ? "Good afternoon" : "Good evening"))+(first ? ", "+first : "")+" · "+fmtDate(todayISO());
  $("home-grid").innerHTML=HOME_TILES.filter(function(t){ return viewAllowed(t.view); }).map(function(t){
    var nav=document.querySelector('.nav-btn[data-view="'+t.view+'"] svg') || document.querySelector('#settings-link svg');
    var icon=nav ? nav.outerHTML : '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="3"/><path d="M10 2.5v2.2M10 15.3v2.2M2.5 10h2.2M15.3 10h2.2M4.7 4.7l1.6 1.6M13.7 13.7l1.6 1.6M4.7 15.3l1.6-1.6M13.7 6.3l1.6-1.6"/></svg>';
    var hint=homeHint(t.view);
    var title = t.view==="settings" && !can("settings",2) ? "My account" : t.title;
    return '<button type="button" class="home-tile" data-go="'+t.view+'">'+
      '<span class="home-icon">'+icon+'</span>'+
      '<span class="home-title">'+esc(title)+'</span>'+
      '<span class="home-sub">'+esc(t.view==="settings" && !can("settings",2) ? "Your password" : t.sub)+'</span>'+
      (hint ? '<span class="home-hint">'+esc(hint)+'</span>' : '')+
    '</button>';
  }).join("");
  $("home-grid").querySelectorAll("[data-go]").forEach(function(b){
    b.addEventListener("click", function(){ setView(b.dataset.go); });
  });
}

/* "Needs your attention": the button beside the bell, and the list it opens. */
function renderAttention(){
  var q=buildQueue(), bad=q.filter(function(i){ return i.sev==="bad"; }).length;
  var c=$("attn-count"); c.hidden=!q.length; c.textContent=q.length>99 ? "99+" : String(q.length);
  c.style.background = bad ? "" : "#B7791F"; /* red when money is late, amber otherwise */
  $("attn").title = q.length ? "Needs your attention · "+q.length : "Nothing needs your attention";
}
function openAttention(){
  var q=buildQueue();
  var html='<p class="tiny muted" style="margin:0">Ranked by what costs you money first: unpaid balances, then stock, then admin.</p>'+
    '<div class="panel"><div class="queue">'+(q.length ? q.map(function(it,i){
      return '<button class="q-item" type="button" data-q="'+i+'">'+
        '<span class="q-sev '+it.sev+'"></span>'+
        '<span class="q-main"><span class="t">'+esc(it.title)+'</span><span class="d">'+esc(it.detail)+'</span></span>'+
        '<span class="q-val">'+esc(it.value||"")+'</span></button>';
    }).join("") : '<div class="empty-block">Nothing needs you right now. Every invoice is paid, stock is above its reorder points and no orders are outstanding.</div>')+
    '</div></div>';
  openDrawer("Needs your attention"+(q.length ? " · "+q.length : ""), html);
  $("drawer-body").querySelectorAll("[data-q]").forEach(function(b){
    b.addEventListener("click", function(){ closeDrawer(); q[Number(b.dataset.q)].go(); });
  });
}
$("attn").addEventListener("click", openAttention);

/* ============================================================
   16. SALES
   ============================================================ */
function myName(){ return state.user ? String(state.user.name||"").trim().toLowerCase() : ""; }
function salesRows(){
  var f=state.filters.sales, rows=state.transactions;
  if(f==="orders") return rows.filter(function(t){ return t.kind==="order"; });
  if(f==="open") return rows.filter(function(t){ return isLive(t) && t.status!=="Delivered"; });
  if(f==="all") return rows;
  /* The deals of projects handed over: delivered, paid in full, done. */
  if(f==="Handover") return rows.filter(function(t){ var p=t.projectId && projectById(t.projectId); return isLive(t) && p && p.workStage==="Handover"; });
  return rows.filter(function(t){ return t.status===f; });
}
/* Search and filters on top of the stage buttons. */
var salesF={q:"", client:"", ctype:"", region:"", seller:"", month:"", who:""};
function salesFilterOn(){ return Object.keys(salesF).some(function(k){ return !!salesF[k]; }); }
function salesFiltered(rows){
  var f=salesF, me=myName();
  return rows.filter(function(t){
    /* Mine: sold by me, or written from my account. From sales: written by a staff account. */
    /* Office: written from the owner's or an admin's account. Sales person: from a sales account. */
    if(f.who==="office" && t.fromSales) return false;
    if(f.who==="fromsales" && !t.fromSales) return false;
    if(f.client && t.clientId!==f.client) return false;
    if(f.ctype && t.clientType!==f.ctype) return false;
    if(f.region && t.region!==f.region) return false;
    if(f.seller && (t.soldBy||"").trim()!==f.seller) return false;
    if(f.month && monthKey(txDocDate(t))!==f.month) return false;
    return matchesQ(f.q, [t.refNo, t.rootRef, t.clientName, t.site, t.engineer, t.soldBy, t.notes, t.tableTitle, t.status, t.createdByName]
      .concat((t.lineItems||[]).map(function(li){ return li.name; })));
  });
}
function fillSalesFilters(){
  var opt=function(sel, label, list){
    var el=document.querySelector('[data-sf="'+sel+'"]'); if(!el) return;
    el.innerHTML='<option value="">'+esc(label)+'</option>'+list.map(function(o){ return '<option value="'+esc(o.v)+'">'+esc(o.l)+'</option>'; }).join("");
    el.value=salesF[sel];
  };
  var clients={}, sellers={}, months={};
  state.transactions.forEach(function(t){
    if(t.clientId) clients[t.clientId]=t.clientName||"—";
    if((t.soldBy||"").trim()) sellers[t.soldBy.trim()]=1;
    var m=monthKey(txDocDate(t)); if(m) months[m]=1;
  });
  opt("client", "All clients", sortBy(Object.keys(clients).map(function(id){ return {v:id, l:clients[id]}; }), function(o){ return o.l.toLowerCase(); }));
  /* Every contact type, the company's own included. */
  opt("ctype", "All client types", contactTypes().map(function(x){ return {v:x.name, l:x.name}; }));
  opt("seller", "Anyone selling", Object.keys(sellers).sort().map(function(n){ return {v:n, l:n}; }));
  opt("month", "Any month", Object.keys(months).sort().reverse().map(function(m){ return {v:m, l:monthLabel(m)}; }));
  document.querySelectorAll("[data-who]").forEach(function(b){
    var on=salesF.who===b.dataset.who; b.setAttribute("aria-pressed", String(on)); b.classList.toggle("primary", on);
  });
  $("sf-clear").hidden=!salesFilterOn();
}
document.querySelectorAll("[data-who]").forEach(function(b){
  b.addEventListener("click", function(){ salesF.who = salesF.who===b.dataset.who ? "" : b.dataset.who; renderSales(); });
});
document.querySelectorAll("[data-sf]").forEach(function(inp){
  inp.addEventListener("input", function(){ salesF[inp.dataset.sf]=inp.value; renderSales(); });
});
$("sf-clear").addEventListener("click", function(){
  Object.keys(salesF).forEach(function(k){ salesF[k]=""; });
  document.querySelector('[data-sf="q"]').value="";
  document.querySelector('[data-sf="ctype"]').value=""; document.querySelector('[data-sf="region"]').value="";
  renderSales();
});
function renderSales(){
  fillSalesFilters();
  var stageRows=salesRows(), rows=salesFiltered(stageRows);
  $("sales-count").textContent = rows.length + (rows.length===1?" deal":" deals") +
    (salesFilterOn() && rows.length!==stageRows.length ? " of "+stageRows.length : "") +
    (salesF.who==="office" ? " written from the office" : "") +
    (salesF.who==="fromsales" ? " written by a sales person" : "");
  $("sales-body").innerHTML = rows.length ? rows.map(function(t){
    var bal=txBalance(t), age=txAge(t), overdue = bal>0.004 && isBilled(t) && age!=null && age>num(state.settings.overdueDays);
    var m = txHasCost(t) ? pct(txMargin(t)/(txSubtotalBase(t)||1),0) : '<span class="faint">—</span>';
    return '<tr class="clickable" data-tx="'+t.id+'">'+
      '<td class="mono">'+esc(t.refNo)+(versionLabel(t) || isSuperseded(t) ? ' <span class="pill '+(isSuperseded(t)?"neutral":"info")+'">'+(versionLabel(t)||"V1")+'</span>' : '')+
        '<div class="tiny faint">'+fmtDate(txDocDate(t))+(isSuperseded(t) ? ' · superseded' : '')+'</div></td>'+
      '<td class="strong">'+esc(t.clientName||"—")+'<div class="tiny faint">'+esc(t.region||"")+' · '+esc(t.clientType||"")+
        (t.soldBy ? ' · '+esc(t.soldBy) : '')+'</div>'+(t.site ? '<div class="tiny muted">'+esc(t.site)+'</div>' : '')+'</td>'+
      '<td>'+dealStage(t)+(t.status==="Cancelled" && t.cancelReason ? '<div class="tiny faint" title="'+esc(t.cancelReason)+'" style="max-width:220px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis">'+esc(t.cancelReason)+'</div>' : '')+'</td>'+
      '<td class="num">'+inCur(t,txTotal(t))+'</td>'+
      '<td class="num">'+balanceCell(t)+'</td>'+
      '<td>'+(isLive(t) && bal>0.004 && age!=null ? '<span class="pill '+(overdue?"bad":"neutral")+'">'+age+'d</span>' : '<span class="faint tiny">—</span>')+'</td>'+
      '<td class="num c-cost">'+m+'</td>'+
    '</tr>';
  }).join("") : emptyRow(7, salesFilterOn() ? "No deals match the search — clear the filters to see them all." : "No deals in this view.");
  $("sales-body").querySelectorAll("[data-tx]").forEach(function(r){
    r.addEventListener("click", function(){ openTx(r.dataset.tx); });
  });
}

function balanceCell(t){ return withCur(txCur(t), function(){ return balanceCellIn(t); }); }
function balanceCellIn(t){
  var due=refundDue(t), bal=txBalance(t);
  if(due>0.004) return '<span class="pill warn">refund '+money(due)+'</span>';
  if(!isLive(t)) return '<span class="faint">—</span>';
  return bal>0.004 ? money(bal) : '<span class="faint">settled</span>';
}

/* ---------- Transaction drawer ---------- */
function openTx(id){
  var tx=byId(state.transactions, id);
  return withCur(txCur(tx), function(){ return openTxIn(id); });
}
function openTxIn(id){
  var t=byId(state.transactions,id); if(!t) return;
  var pays=(t.payments && t.payments.length) ? t.payments.slice() : normalizedPayments(t);
  var live=isLive(t), due=refundDue(t), owed=live ? Math.max(0, txBalance(t)) : 0;
  var plan=t.status==="Invoiced" ? deliveryPlan(t) : {now:[], later:[]};
  var showDelivered=t.status==="Invoiced" || t.status==="Delivered";
  var next={Quotation:["Agreement","Cancelled"], Agreement:["Invoiced","Cancelled"], Invoiced:["Delivered","Cancelled"], Delivered:[], Cancelled:[]}[t.status]||[];
  var lines=(t.lineItems||[]).map(function(li){
    var left=lineLeft(li);
    return '<tr><td>'+esc(li.name)+(li.kind==="service" ? '<div class="tiny faint">labour · no stock</div>' : '')+
      (li.kind==="combo" ? '<div class="tiny'+(needsColour(li) ? '" style="color:var(--warn)"' : ' faint"')+'>'+esc(comboDetail(li))+'</div>' : '')+'</td><td class="num">'+(li.kind==="service" && !li.serviceId ? '' : num(li.qty))+(li.unit && !(li.kind==="service" && !li.serviceId) ? ' <span class="tiny faint">'+esc(li.unit)+'</span>' : '')+'</td>'+
      (showDelivered ? '<td class="num">'+(li.kind==="service" ? '<span class="faint">—</span>' : (left>0 ? '<span style="color:var(--warn)">'+num(li.deliveredQty)+'</span>' : num(li.deliveredQty)))+'</td>' : '')+
      '<td class="num">'+money(li.unitPrice)+'</td>'+
      '<td class="num">'+money(num(li.qty)*num(li.unitPrice))+'</td></tr>';
  }).join("");

  var html =
    '<div class="grid g3">'+
      '<div class="kv"><span class="k">Stage</span><span class="v">'+dealStage(t)+'</span></div>'+
      '<div class="kv"><span class="k">Payment</span><span class="v">'+payPill(t)+'</span></div>'+
      '<div class="kv"><span class="k">Programming</span><span class="v">'+esc(t.serviceType==="With Programming"?"Included":"Supply only")+'</span></div>'+
      '<div class="kv"><span class="k">Client</span><span class="v">'+esc(t.clientName||"")+'</span></div>'+
      '<div class="kv"><span class="k">Region</span><span class="v">'+esc(t.region||"")+'</span></div>'+
      (t.site ? '<div class="kv"><span class="k">Site</span><span class="v">'+esc(t.site)+'</span></div>' : '')+
      (t.engineer ? '<div class="kv"><span class="k">Responsible engineer</span><span class="v">'+esc(t.engineer)+'</span></div>' : '')+
      (t.soldBy ? '<div class="kv"><span class="k">Sold by</span><span class="v">'+esc(t.soldBy)+'</span></div>' : '')+
      (t.createdByName && t.createdByName!==t.soldBy ? '<div class="kv"><span class="k">Written by</span><span class="v">'+esc(t.createdByName)+'</span></div>' : '')+
      '<div class="kv"><span class="k">Dated</span><span class="v">'+fmtDate(txDocDate(t))+'</span></div>'+
    '</div>'+
    (t.status==="Cancelled" ? cancelNote(t) : '')+
    offerProjectHtml(t)+
    offerWarrantyHtml(t)+
    '<div class="panel"><div class="table-wrap"><table>'+
      '<thead><tr><th>Item</th><th class="num">Qty</th>'+(showDelivered?'<th class="num">Delivered</th>':'')+'<th class="num">Price</th><th class="num">Total</th></tr></thead>'+
      '<tbody>'+(lines||emptyRow(5,"No items"))+'</tbody></table></div></div>'+
    '<div class="totals">'+
      '<div class="r"><span class="l">Subtotal</span><span class="mono">'+money(txSubtotal(t))+'</span></div>'+
      (txDiscount(t)>0.004 ? '<div class="r"><span class="l">Discount '+r2(num(t.discountPct)*100)+'%</span><span class="mono">−'+money(txDiscount(t))+'</span></div>'+
        '<div class="r"><span class="l">After discount</span><span class="mono">'+money(txNet(t))+'</span></div>' : '')+
      (num(t.vatPct)>0 ? '<div class="r"><span class="l">VAT '+num(t.vatPct)+'%</span><span class="mono">'+money(txVat(t))+'</span></div>' : '')+
      '<div class="r"><span class="l">Paid</span><span class="mono">'+money(txPaid(t))+'</span></div>'+
      (due>0.004 ? '<div class="r grand"><span class="l">Refund due to client</span><span class="v">'+money(due)+'</span></div>'
        : (live ? '<div class="r grand"><span class="l">Balance</span><span class="v">'+money(Math.max(0,txBalance(t)))+'</span></div>' : ''))+
    '</div>'+
    ((t.milestones||[]).length ? '<div class="section"><p class="eyebrow">Payment schedule</p><div class="panel"><div class="table-wrap"><table><tbody>'+
      t.milestones.map(function(m){
        var overdue = live && !m.paid && m.dueDate && daysSince(m.dueDate)>0;
        return '<tr><td>'+esc(m.label)+'</td><td class="tiny muted">'+(m.dueDate ? fmtDate(m.dueDate) : "no date")+'</td>'+
          '<td>'+(m.paid ? '<span class="pill good">Paid '+fmtDate(m.paidDate)+'</span>' : (overdue ? '<span class="pill bad">Overdue</span>' : '<span class="pill neutral">Due</span>'))+'</td>'+
          '<td class="num">'+money(m.amount)+'</td>'+
          '<td style="text-align:right">'+(!m.paid && live ? '<button class="btn sm" type="button" data-ms="'+m.id+'">Record</button>' : '')+'</td></tr>';
      }).join("")+'</tbody></table></div></div></div>' : '')+
    (owed>0.004 && t.status!=="Cancelled" && can("sales",2) && openAdvances(t.clientId).length ?
      '<div class="section" id="tx-adv" style="padding:10px 12px; border:1px solid var(--champagne); border-radius:8px">'+
      '<strong>The client already paid '+money(sum(openAdvances(t.clientId),function(a){ return a.amount; }),2)+' in advance</strong>'+
      openAdvances(t.clientId).map(function(a){ return '<div style="display:flex; gap:8px; align-items:center; justify-content:space-between; margin-top:6px"><span class="tiny">'+esc(advanceLabel(a))+'</span>'+
        '<button class="btn sm" style="white-space:nowrap; flex:none" type="button" data-adv-on="'+a.id+'">Put on this deal</button></div>'; }).join("")+'</div>' : '')+
    '<div class="section"><p class="eyebrow">Payments</p><div class="panel"><div class="table-wrap"><table><tbody>'+
      (pays.length ? pays.map(function(p){
        var bounced=p.chequeStatus==="bounced";
        return '<tr'+(p.method==="Cheque" && p.id ? ' class="clickable" data-cheque="'+p.id+'" title="Cheque details"' : '')+'><td>'+fmtDate(p.date)+'</td><td>'+esc(p.type||"Payment")+'</td>'+
          '<td>'+esc(p.method||"")+(p.method==="Cheque" ? '<div class="tiny faint">'+esc(chequeLine(p))+'</div>' : '')+'</td>'+
          '<td class="num"'+(bounced?' style="text-decoration:line-through; color:var(--text-3)"':'')+'>'+money(p.amount)+(p.method==="Cheque" ? '<div>'+chequePill(p)+'</div>' : '')+'</td>'+
          (can("money",2) && p.id ? '<td style="width:1%"><button class="btn quiet sm" type="button" data-delpay="'+p.id+'" aria-label="Delete payment">×</button></td>' : '')+'</tr>';
      }).join("") : emptyRow(4,"Nothing received yet."))+
    '</tbody></table></div></div></div>'+
    (due>0.004 || owed>0.004 ?
    '<div class="grid g3">'+
      '<div class="field"><label for="tx-amt">'+(due>0.004 ? "Refund to client" : "Log a payment")+'</label><input id="tx-amt" type="number" min="0" step="0.01" value="'+(due>0.004 ? due : owed).toFixed(2)+'" class="mono"></div>'+
      '<div class="field"><label for="tx-meth">Method</label><select id="tx-meth"><option>Cash</option><option>Bank Transfer</option><option>Cheque</option></select></div>'+
      '<div class="field"><label>&nbsp;</label><button class="btn" type="button" id="tx-pay">'+(due>0.004 ? "Record refund" : "Record")+'</button></div>'+
    '</div>'+
    /* A cheque: its number, bank and the date it can be cashed, kept in the cheque book. */
    '<div class="grid g3" id="tx-cheque" hidden>'+
      '<div class="field"><label for="tx-cq-no">Cheque number</label><input id="tx-cq-no" type="text" class="mono"></div>'+
      '<div class="field"><label for="tx-cq-bank">Bank</label><input id="tx-cq-bank" type="text" list="cq-banks"></div>'+
      '<div class="field"><label for="tx-cq-due">Can be cashed on</label><input id="tx-cq-due" type="date" class="mono"></div>'+
    '</div>'+bankList() : '')+
    /* Two tidy rows: the deal's papers, then what can be done with the deal. */
    '<div class="tx-acts">'+
    '<div class="tx-acts-row"><span class="tx-acts-k">Documents</span>'+
      /* A sales order never had a quotation or an agreement: its papers start at the invoice. */
      (t.kind==="order" ? '' : '<button class="btn sm" type="button" data-doc="Quotation">Quotation'+(t.originalLines ? ' (original)' : '')+'</button>'+
      (t.originalLines ? '<button class="btn sm" type="button" data-doc="Updated Quotation">Updated quotation</button>' : '')+
      (t.agreementDate||isBilled(t) ? '<button class="btn sm" type="button" data-doc="Agreement">Agreement</button>' : ''))+
      (isBilled(t) ? '<button class="btn sm" type="button" data-doc="Invoice">Invoice</button>' : '')+
      (deliveredSome(t) || deliveryLog(t).length ? '<button class="btn sm" type="button" data-doc="Delivery Note">Delivery note</button>' : '')+
      (shipmentDates(t).length ? '<button class="btn sm" type="button" data-doc="Shipment Note" title="What went out to the client on one day, to be signed">Shipment note</button>' : '')+
      (txPaid(t)>0 ? '<button class="btn sm" type="button" data-doc="Receipt">Receipt</button>' : '')+
      (isAgreed(t) && txWarranty(t).start && txWarranty(t).months ? '<button class="btn sm" type="button" data-doc="Warranty Certificate">Warranty certificate</button>' : '')+
      '<button class="btn sm" type="button" id="tx-wa" title="Send the client a ready message on WhatsApp">WhatsApp</button>'+
    '</div>'+
    '<div class="tx-acts-row"><span class="tx-acts-k">Deal</span>'+
      (t.status==="Quotation" ? '<button class="btn sm" type="button" id="tx-edit">Edit</button>' : '')+
      (t.status==="Quotation" ? '<button class="btn sm" type="button" id="tx-revise">Revise for the client</button>' : '')+
      (t.status!=="Quotation" && t.status!=="Cancelled" ? '<button class="btn sm" type="button" id="tx-schedule">Payment schedule</button>' : '')+
      (t.status==="Agreement" && !deliveredSome(t) ? '<button class="btn sm" type="button" id="tx-reopen" title="The client wants changes: make it a quotation again">Back to quotation</button>' : '')+
      (t.status==="Invoiced" && !deliveredSome(t) ? '<button class="btn sm" type="button" id="tx-unbill" title="Take the invoice back: the deal is an agreement again">Back to agreement</button>' : '')+
    '</div>'+
    '<div class="tx-acts-row"><span class="tx-acts-k">Next step</span>'+
      next.filter(function(a){ return !(a==="Cancelled" && deliveredSome(t)); }).sort(function(a,b){ return (a==="Cancelled"?1:0)-(b==="Cancelled"?1:0); }).map(function(a){
        var label = a==="Cancelled" ? "Cancel deal" : (a!=="Delivered" ? "Move to "+a : (plan.later.length ? "Deliver what is in stock" : "Deliver"));
        var blocked = a==="Delivered" && !plan.now.length;
        return (a==="Cancelled" ? '<span class="tx-acts-grow"></span>' : '')+'<button class="btn sm '+(a==="Cancelled"?"danger":"primary")+'" data-adv="'+a+'" type="button"'+(blocked?' data-blocked="1"':'')+'>'+label+'</button>'; }).join("")+
    '</div></div>'+
    /* Bases went out: the covers still have to be printed and handed to the client. */
    (deliveredSome(t) && coversPending(t).any ?
      '<div class="panel" style="padding:12px 14px; border-color:var(--warn)"><div class="tiny" style="color:var(--warn)"><b>Covers:</b> '+esc(coversPendingText(t))+
        '. They are not taken from the shelf with the bases: print them, then mark them With the client.</div></div>' : '')+
    deliveryLogHtml(t, false)+
    dealPrintHtml(t)+
    ((t.status==="Agreement" || t.status==="Invoiced") && (t.lineItems||[]).some(needsColour) ?
      '<div class="panel" style="padding:12px 14px; display:flex; gap:12px; align-items:center; justify-content:space-between">'+
        '<div class="tiny">The client agreed: choose the cover colours and how many of each, so the covers are reserved and can be delivered.</div>'+
        '<button class="btn sm primary" type="button" id="tx-colours" style="white-space:nowrap">Choose cover colours</button></div>' : '')+
    ((t.status==="Agreement" || t.status==="Invoiced") && recolourable(t).length ?
      '<div class="panel" style="padding:12px 14px; display:flex; gap:12px; align-items:center; justify-content:space-between">'+
        '<div class="tiny">The client changed their mind about a colour? Change it until the line goes out or its covers are sent to print.</div>'+
        '<button class="btn sm" type="button" id="tx-recolour" style="white-space:nowrap">Change colours</button></div>' : '')+
    (isBilled(t) ? '<div style="display:flex; gap:8px; flex-wrap:wrap">'+
      (deliveredSome(t) ? '<button class="btn sm" type="button" id="tx-return">Return items</button>' : '')+
      '<button class="btn sm" type="button" id="tx-extra">Deliver extra items</button></div>' : '')+
    (plan.later.length ?
      '<p class="tiny" style="color:var(--warn)">'+(plan.now.length ? 'Delivering now: '+esc(listQty(plan.now))+'.<br>' : 'Nothing in stock to deliver yet.<br>')+
      'Still to come: '+esc(listQty(plan.later))+'. It stays on the To deliver list until the stock arrives.</p>' : '')+
    (t.notes ? '<p class="tiny muted">'+esc(t.notes)+'</p>' : '')+
    (versionsOf(t).length>1 ? '<p class="tiny muted">Versions: '+versionsOf(t).map(function(x){
      return x.id===t.id ? '<b>'+esc(x.refNo)+'</b>' : '<a href="#" data-ver="'+x.id+'">'+esc(x.refNo)+'</a>'+(x.status==="Cancelled" ? ' (cancelled)' : '');
    }).join(" · ")+(isSuperseded(t) ? ' — a newer version exists' : '')+'</p>' : '');

  openDrawer((t.kind==="order" ? "Sales order " : "")+t.refNo + " · " + (t.clientName||""), html);
  wireOfferProject(t);
  if($("tx-warranty")) $("tx-warranty").addEventListener("click", function(){ warrantyForm(t); });
  if($("tx-wa")) $("tx-wa").addEventListener("click", function(){ whatsappForm(clientById(t.clientId), t); });
  if($("tx-schedule")) $("tx-schedule").addEventListener("click", function(){ scheduleForm(t); });
  if($("tx-unbill")) $("tx-unbill").addEventListener("click", function(){
    if(!window.confirm("Take the invoice back? "+t.refNo+" becomes an agreement again.")) return;
    send("POST", "transactions/"+t.id+"/reopen", {}, function(){ openTx(t.id); }, t.refNo+" is an agreement again");
  });
  if($("tx-reopen")) $("tx-reopen").addEventListener("click", function(){
    if(!window.confirm("Make "+t.refNo+" a quotation again? It can then be edited or revised, and agreed again later."+
      ((state.printJobs||[]).some(function(j){ return j.transactionId===t.id; }) ? "\nIts print list is cleared." : ""))) return;
    send("POST", "transactions/"+t.id+"/reopen", {}, function(){ openTx(t.id); }, t.refNo+" is a quotation again");
  });
  wireDealPrint(t);
  if(!can("sales",2)){
    var amt=$("tx-amt"); if(amt) amt.closest(".grid").remove();
    dropEls("drawer-body", 'button:not([data-doc]):not([id^="tx-proj-"]):not(#tx-wa)');
  }
  if(!can("projects",2)) dropEls("drawer-body", "#tx-proj-link, #tx-proj-new");
  document.querySelectorAll("#drawer-body .tx-acts-row").forEach(function(r){ if(!r.querySelector("button")) r.remove(); });
  $("drawer-body").querySelectorAll("[data-adv]").forEach(function(b){
    b.addEventListener("click", function(){
      if(b.dataset.blocked){ toast("Nothing to deliver yet: none of the remaining items are in stock", true); return; }
      advance(t, b.dataset.adv);
    });
  });
  $("drawer-body").querySelectorAll("[data-doc]").forEach(function(b){
    b.addEventListener("click", function(){ openDoc(t, b.dataset.doc); });
  });
  if($("tx-pay")) $("tx-pay").addEventListener("click", function(){
    var amt=valNum("tx-amt");
    if(amt<=0){ toast("Enter an amount first", true); return; }
    if(due>0.004){
      if(amt>due+0.004){ toast("Only "+inCur(t,due)+" is owed back to the client", true); return; }
      send("POST", "transactions/"+t.id+"/refunds", {amount:amt, method:val("tx-meth"), date:todayISO()},
        function(){ closeDrawer(); }, "Refund recorded");
      return;
    }
    if(amt>owed+0.004){ toast("That is more than the "+inCur(t,owed)+" still owed", true); return; }
    send("POST", "transactions/"+t.id+"/payments", Object.assign({amount:amt, method:val("tx-meth"), date:todayISO()}, chequeInputs("tx")),
      function(){ closeDrawer(); }, "Payment recorded");
  });
  $("drawer-body").querySelectorAll("[data-adv-on]").forEach(function(b){ b.addEventListener("click", function(){
    send("POST", "advances/"+b.dataset.advOn+"/apply", {transactionId:t.id}, function(){ openTx(t.id); }, "Payment put on "+t.refNo);
  }); });
  if($("tx-meth")) $("tx-meth").addEventListener("change", function(){ $("tx-cheque").hidden = val("tx-meth")!=="Cheque"; });
  $("drawer-body").querySelectorAll("[data-cheque]").forEach(function(r){
    r.addEventListener("click", function(e){ if(e.target.closest("[data-delpay]")) return; chequeForm(byId(t.payments, r.dataset.cheque), t); });
  });
  $("drawer-body").querySelectorAll("[data-delpay]").forEach(function(b){
    b.addEventListener("click", function(){
      if(!window.confirm("Delete this payment? Use this only for a payment recorded by mistake.")) return;
      send("DELETE", "payments/"+b.dataset.delpay, null, function(){ openTx(t.id); }, "Payment deleted");
    });
  });
  if($("tx-edit")) $("tx-edit").addEventListener("click", function(){ closeDrawer(); openComposer(t, "edit"); });
  if($("tx-return")) $("tx-return").addEventListener("click", function(){ returnItemForm(t); });
  if($("tx-colours")) $("tx-colours").addEventListener("click", function(){ coloursForm(t); });
  if($("tx-recolour")) $("tx-recolour").addEventListener("click", function(){ recolourForm(t); });
  if($("tx-extra")) $("tx-extra").addEventListener("click", function(){ extraItemForm(t); });
  if($("tx-revise")) $("tx-revise").addEventListener("click", function(){ closeDrawer(); openComposer(t, "revise"); });
  $("drawer-body").querySelectorAll("[data-ver]").forEach(function(a){
    a.addEventListener("click", function(e){ e.preventDefault(); openTx(a.dataset.ver); });
  });
  $("drawer-body").querySelectorAll("[data-ms]").forEach(function(b){
    b.addEventListener("click", function(){
      var m=byId(t.milestones||[], b.dataset.ms); if(!m) return;
      /* The method chosen in the payment box below applies to the stage too. */
      send("POST", "transactions/"+t.id+"/milestones/"+m.id+"/pay", Object.assign({method:$("tx-meth") ? val("tx-meth") : "Bank Transfer", date:todayISO()}, $("tx-meth") ? chequeInputs("tx") : {}),
        function(){ openTx(t.id); }, inCur(t,m.amount)+" recorded for "+m.label);
    });
  });
}
/* Who cancelled, when and why, as shown on a cancelled deal. */
function cancelNote(t){
  return '<div class="panel" style="padding:12px 14px; border-color:var(--bad); background:var(--bad-wash)">'+
    '<div class="strong" style="color:var(--bad)">Cancelled'+(t.cancelledByName ? ' by '+esc(t.cancelledByName) : '')+
      (t.cancelledAt ? ' on '+fmtDate(t.cancelledAt.slice(0,10))+' at '+esc(t.cancelledAt.slice(11,16)) : '')+'</div>'+
    '<div style="margin-top:4px">'+(t.cancelReason ? esc(t.cancelReason) : '<span class="faint">No reason was recorded (cancelled before reasons were asked for).</span>')+'</div></div>';
}
/* Cancelling always asks why; the reason is kept on the deal with who did it and when. */
function cancelDeal(t){
  openForm("Cancel "+t.refNo, [
    {fields:[{id:"cx-reason", label:"Why is it cancelled? (required)", type:"textarea", value:"", placeholder:"Client went with another company, budget cut, duplicate offer…"}]},
    {note:"The deal stays on record as cancelled, with your name, the time and this reason."+
      (txPaid(t)>0.004 ? " The client has paid "+inCur(t,txPaid(t))+": it stays in the cash ledger until you record the refund from this deal." : "")}
  ], function(){
    var reason=val("cx-reason");
    if(reason.length<3){ toast("Write why it is cancelled", true); return false; }
    send("POST", "transactions/"+t.id+"/advance", {status:"Cancelled", reason:reason}, function(res){
      closeForm(); closeDrawer();
      toast(t.refNo+" is cancelled", false, res && res.undo);
    });
    return false;
  });
}
function advance(t, next){
  if(next==="Cancelled") return cancelDeal(t);
  if(next==="Delivered"){
    /* First shows what would go out: quantities can be lowered and items taken off. */
    deliverPreview(t);
    return;
  }
  if(next==="Agreement"){
    var others=versionsOf(t).filter(function(x){ return x.id!==t.id && x.status==="Quotation"; });
    if(others.length && !window.confirm("Confirm "+t.refNo+"?\n\nOnly one version can become the deal, so "+
      others.map(function(x){ return x.refNo; }).join(", ")+(others.length===1 ? " will be cancelled." : " will be cancelled."))) return;
  }
  send("POST", "transactions/"+t.id+"/advance", {status:next}, function(res){
    closeDrawer();
    var n=res && res.closedVersions;
    toast(t.refNo+" is now "+next.toLowerCase()+(n ? " — "+n+(n===1 ? " other version" : " other versions")+" cancelled" : ""), false, res && res.undo);
  });
}

/* ============================================================
   17. OFFER COMPOSER
   ============================================================ */
/* With a quotation, the composer edits it; without, it starts a new offer. */
function blankLine(){ return {kind:"product", productId:"", baseId:"", base2Id:"", coverId:"", coverType:"", serviceId:"", name:"", unit:"", qty:1, unitPrice:0, touched:false}; }
function linesFrom(t){
  return (t.lineItems||[]).map(function(li){
    return {kind:li.kind, productId:li.productId||"", baseId:li.baseId||"", base2Id:li.base2Id||"", coverId:li.coverId||"", coverType:li.coverType||"", serviceId:li.serviceId||"",
      name:li.kind==="service" ? li.name : "", unit:li.unit||"", qty:num(li.qty), unitPrice:num(li.unitPrice), touched:true};
  });
}
/* mode: "new", "edit" (fix the quotation itself) or "revise" (save a new version for the client). */
function openComposer(tx, mode){
  var src = tx && tx.id ? tx : null;
  /* "order": a sales order, sold and delivered straight away with no quotation. */
  mode = src ? (mode || "edit") : (mode==="order" ? "order" : "new");
  if(mode==="revise") src = versionsOf(src).slice(-1)[0] || src;
  var nextVersion = mode==="revise" ? Math.max.apply(null, versionsOf(src).map(function(x){ return num(x.version)||1; }))+1 : 0;
  state.offer={mode:mode, editId: mode==="edit" ? src.id : null, ref: src ? src.refNo : "", setId: src ? (src.setId||"") : "",
    reviseOf: mode==="revise" ? {id:src.id, root:rootRefOf(src), version:nextVersion} : null,
    paidStages: src ? (src.milestones||[]).filter(function(m){ return m.paid; }) : [],
    milestones: src ? (src.milestones||[]).filter(function(m){ return !m.paid; }).map(function(m){ return {label:m.label, amount:num(m.amount), dueDate:m.dueDate||""}; }) : [],
    currency: src ? txCur(src) : "USD", fxRate: src ? txRate(src) : 1,
    lines: src ? linesFrom(src) : [blankLine()]};
  fillCurrencySelect();
  $("of-title").textContent = mode==="edit" ? "Edit quotation "+src.refNo
    : (mode==="revise" ? "Revise "+src.refNo+" for the client — saves as "+state.offer.reviseOf.root+"-V"+nextVersion
    : (mode==="order" ? "New sales order — delivered straight away" : "New price offer"));
  $("of-save").textContent = mode==="edit" ? "Save changes" : (mode==="revise" ? "Save as V"+nextVersion : (mode==="order" ? "Save and deliver" : "Save quotation"));
  /* A sales order has no payment schedule and no quotation heading. */
  $("of-milestones").closest(".panel").hidden = mode==="order";
  $("of-table-title").closest(".field").hidden = mode==="order";
  $("of-paid-wrap").hidden = $("of-method-wrap").hidden = !!src;
  $("of-date").value = mode==="edit" ? txDocDate(src) : todayISO();
  $("of-paid").value=0;
  /* Empty: the company's usual warranty, counted from delivery. */
  $("of-warranty").value = src && src.warrantyMonths!=null ? src.warrantyMonths : "";
  $("of-warranty").placeholder = String(num(state.settings.warrantyMonths));
  ["of-cq-no","of-cq-bank","of-cq-due"].forEach(function(id){ $(id).value=""; }); syncOfferCheque();
  $("of-notes").value = src ? (src.notes||"") : "";
  $("of-site").value = src ? (src.site||"") : "";
  $("of-table-title").value = src ? (src.tableTitle||"") : "";
  $("of-sal").value = src ? txSalutation(src) : "";
  $("of-engineer").value = src ? (src.engineer||"") : "";
  setDiscount(src && num(src.discountPct)>0 ? "custom" : "none", src ? num(src.discountPct) : 0);
  /* New offers are stamped with whoever writes them; anyone can be named instead. */
  $("of-seller").value = src ? (src.soldBy||"") : (state.user ? state.user.name : "");
  var names={};
  state.transactions.forEach(function(t){ if(t.soldBy) names[t.soldBy]=1; });
  (state.users||[]).forEach(function(u){ names[u.name]=1; });
  if(state.user) names[state.user.name]=1;
  $("seller-list").innerHTML = Object.keys(names).sort().map(function(n){ return '<option value="'+esc(n)+'">'; }).join("");
  $("of-due").value = src ? (src.dueDate||"") : "";
  $("composer").hidden=false;
  renderComposer();
  renderMilestones();
  if(src){
    $("of-client").value=src.clientId||"";
    $("of-region").value=src.region||"West Bank";
    setRadio("oftype", src.typeCode==="P" ? "Partner" : "Direct");
    setRadio("ofservice", src.serviceType||"With Programming");
    renderComposer();
  }
  if(mode==="revise") toast("Revising "+src.refNo+" — it will be saved as V"+nextVersion+"; the earlier version stays");
  /* A new offer left unsaved last time can be picked up again. */
  if(mode==="new"){
    var kept=readDraft();
    if(kept && window.confirm("You have an offer that was never saved (from "+fmtDate(String(kept.savedAt).slice(0,10))+").\n\nOK to carry on with it, Cancel to start this one fresh.")) restoreDraft(kept);
    else if(kept) clearDraft();
  }
  /* No client yet: the client box opens with its list, ready to type. */
  if(!src) setTimeout(function(){ if(!$("composer").hidden && !$("of-client").value) $("of-client-q").focus(); }, 60);
}
function setRadio(name, value){
  document.querySelectorAll('input[name="'+name+'"]').forEach(function(r){ r.checked = r.value===value; });
}
function radioVal(name){ var el=document.querySelector('input[name="'+name+'"]:checked'); return el ? el.value : ""; }

/* ---------- Not losing a half-written offer ----------
   Whatever is on screen is kept as a draft in this browser, so a closed tab or a stray
   click can be picked up again. It is a safety net, never a second copy: saving clears it. */
function draftKey(){ return "nestify.offer.draft."+(state.user ? state.user.id : "anon"); }
function offerHasContent(){
  var o=state.offer||{};
  if((o.lines||[]).some(function(l){ return l.productId || l.baseId || l.serviceId || (l.name||"").trim(); })) return true;
  if((o.milestones||[]).length) return true;
  return !!(val("of-client") || val("of-site") || val("of-notes") || valNum("of-paid")>0);
}
function saveDraft(){
  if($("composer").hidden || !state.offer || state.offer.mode==="edit" || state.offer.mode==="order") return;
  try{
    if(!offerHasContent()){ window.localStorage.removeItem(draftKey()); return; }
    window.localStorage.setItem(draftKey(), JSON.stringify({savedAt:new Date().toISOString(),
      offer:{mode:state.offer.mode, reviseOf:state.offer.reviseOf, setId:state.offer.setId||"", lines:state.offer.lines, milestones:state.offer.milestones||[],
        paidStages:state.offer.paidStages||[], ref:state.offer.ref||"", currency:state.offer.currency||"USD", fxRate:state.offer.fxRate||1},
      fields:{client:val("of-client"), region:val("of-region"), date:val("of-date"), site:val("of-site"), tableTitle:val("of-table-title"), sal:val("of-sal"), engineer:val("of-engineer"), disc:val("of-disc"), discPick:val("of-disc-pick"), seller:val("of-seller"),
        paid:val("of-paid"), method:val("of-method"), due:val("of-due"), notes:val("of-notes"), type:radioVal("oftype"), service:radioVal("ofservice")}}));
  }catch(e){}
}
var draftTimer=null;
function scheduleDraftSave(){ clearTimeout(draftTimer); draftTimer=setTimeout(saveDraft, 400); }
function clearDraft(){ try{ window.localStorage.removeItem(draftKey()); }catch(e){} }
function readDraft(){
  try{ var d=JSON.parse(window.localStorage.getItem(draftKey())||"null"); return d && d.offer && (d.offer.lines||[]).length ? d : null; }catch(e){ return null; }
}
function restoreDraft(d){
  var o=d.offer, f=d.fields||{};
  /* A draft revision only comes back while its quotation can still be revised. */
  var rv=o.reviseOf && byId(state.transactions, o.reviseOf.id);
  var asRevision = !!(rv && rv.status==="Quotation");
  state.offer={mode: asRevision ? "revise" : "new", editId:null, reviseOf: asRevision ? o.reviseOf : null, setId:o.setId||"", ref:o.ref||"",
    lines:o.lines||[blankLine()], milestones:o.milestones||[], paidStages: asRevision ? (o.paidStages||[]) : [],
    currency:o.currency||"USD", fxRate:num(o.fxRate)||1};
  fillCurrencySelect();
  $("of-client").value=f.client||""; $("of-region").value=f.region||"West Bank"; $("of-date").value=f.date||todayISO();
  $("of-site").value=f.site||""; $("of-table-title").value=f.tableTitle||""; $("of-sal").value=f.sal||""; $("of-engineer").value=f.engineer||""; setDiscount(f.discPick||"custom", num(f.disc)/100); $("of-seller").value=f.seller||""; $("of-paid").value=f.paid||0; $("of-method").value=f.method||"Cash";
  $("of-due").value=f.due||""; $("of-notes").value=f.notes||"";
  setRadio("oftype", f.type||"Direct"); setRadio("ofservice", f.service||"With Programming");
  $("of-paid-wrap").hidden = $("of-method-wrap").hidden = asRevision;
  $("of-title").textContent = asRevision ? "Revise "+state.offer.ref+" for the client — saves as "+o.reviseOf.root+"-V"+o.reviseOf.version : "New price offer";
  $("of-save").textContent = asRevision ? "Save as V"+o.reviseOf.version : "Save quotation";
  renderComposer(); renderMilestones();
  toast("Picked up where you left off");
}
$("composer").addEventListener("input", scheduleDraftSave);
$("composer").addEventListener("change", scheduleDraftSave);
/* Leaving on purpose asks first when something has been written; a stray click does not leave at all. */
function requestCloseComposer(){
  if(offerHasContent() && state.offer.mode!=="edit" && !window.confirm("Discard this offer? What you have written here will be lost.")) return;
  clearDraft(); closeComposer();
}

/* ---------- After delivery: returns and extra items ---------- */
function deliveryLog(t){
  return sortBy(state.deliveries.filter(function(d){ return d.transactionId===t.id; }), function(d){ return (d.date||"")+String(d.id).padStart(10,"0"); });
}
/* Every movement on the deal, oldest first: what went out, what came back, what went out again. */
function deliveryLogHtml(t, printed){
  var log=deliveryLog(t); if(!log.length) return "";
  var rows=log.map(function(d){
    var back=d.type==="return";
    return '<tr><td>'+fmtDate(d.date)+'</td><td>'+(printed ? (back?"Returned":"Delivered") : '<span class="pill '+(back?"warn":"good")+'">'+(back?"Returned":"Delivered")+'</span>')+'</td>'+
      '<td>'+esc(d.name)+(d.note ? '<div class="tiny faint">'+esc(d.note)+'</div>' : '')+'</td>'+
      '<td class="'+(printed?"c":"num")+'">'+num(d.qty)+'</td>'+(printed ? '' : '<td class="tiny muted">'+esc(d.by||"")+'</td>')+'</tr>';
  }).join("");
  if(printed) return '<table class="d-items" style="margin-top:22px"><thead><tr class="d-ttl"><th colspan="4">Delivery log</th></tr>'+
    '<tr><th>Date</th><th>Movement</th><th>Item</th><th class="c">Qty</th></tr></thead><tbody>'+rows+'</tbody></table>';
  return '<div class="section"><p class="eyebrow">Delivery log</p><div class="panel"><div class="table-wrap"><table>'+
    '<thead><tr><th>Date</th><th>Movement</th><th>Item</th><th class="num">Qty</th><th>By</th></tr></thead><tbody>'+rows+'</tbody></table></div></div></div>';
}
/* The payment schedule of an agreed deal, changed without touching the offer. Paid stages stay. */
function scheduleForm(t){
  var paid=(t.milestones||[]).filter(function(m){ return m.paid; });
  var rows=(t.milestones||[]).filter(function(m){ return !m.paid; }).map(function(m){ return {label:m.label, amount:num(m.amount), dueDate:m.dueDate||""}; });
  var left=function(){ return Math.round((txTotal(t)-sum(paid, function(m){ return num(m.amount); }))*100)/100; };
  function draw(){
    var planned=sum(rows, function(r){ return num(r.amount); });
    $("sch-box").innerHTML=
      (paid.length ? '<p class="tiny muted" style="margin:0 0 8px">Paid and kept: '+paid.map(function(m){ return esc(m.label)+' '+money(m.amount); }).join(" · ")+'</p>' : '')+
      (rows.length ? rows.map(function(r, i){
        return '<div class="mrow" style="grid-template-columns:1.4fr 80px 110px 140px 36px; margin-bottom:6px" data-i="'+i+'">'+
          '<input data-f="label" type="text" value="'+esc(r.label)+'" placeholder="Stage">'+
          '<div style="position:relative"><input data-f="pct" type="number" min="0" max="100" step="0.01" class="mono" style="width:100%; padding-right:22px" value="'+pctOf(r.amount, txTotal(t))+'" title="Share of the deal total"><span class="tiny faint" style="position:absolute; right:8px; top:50%; transform:translateY(-50%)">%</span></div>'+
          '<input data-f="amount" type="number" min="0" step="0.01" class="mono" value="'+num(r.amount)+'">'+
          '<input data-f="dueDate" type="date" class="mono" value="'+esc(r.dueDate)+'">'+
          '<button class="btn quiet sm" type="button" data-f="rm" aria-label="Remove stage">×</button></div>';
      }).join("") : '<p class="tiny muted">No open stages: the balance is one payment.</p>')+
      '<p class="tiny" id="sch-sum" style="margin:6px 0 0; color:'+(Math.abs(planned-left())<0.01 || !rows.length ? 'var(--good)' : 'var(--warn)')+'">Stages '+money(planned)+' of '+money(left())+' still to plan</p>';
    $("sch-box").querySelectorAll(".mrow[data-i]").forEach(function(row){
      var r=rows[Number(row.dataset.i)];
      row.querySelectorAll("[data-f]").forEach(function(inp){
        var f=inp.dataset.f;
        if(f==="rm"){ inp.addEventListener("click", function(){ rows.splice(Number(row.dataset.i),1); draw(); }); return; }
        inp.addEventListener("input", function(){
          if(f==="pct"){ r.amount=amountOfPct(inp.value, txTotal(t)); row.querySelector('[data-f="amount"]').value=r.amount; }
          else r[f] = f==="amount" ? num(inp.value) : inp.value;
          if(f==="amount") row.querySelector('[data-f="pct"]').value=pctOf(r.amount, txTotal(t));
          if(f==="amount" || f==="pct"){ var p=sum(rows, function(x){ return num(x.amount); }), el=$("sch-sum");
            el.textContent="Stages "+money(p)+" of "+money(left())+" still to plan"; el.style.color = Math.abs(p-left())<0.01 ? "var(--good)" : "var(--warn)"; }
        });
      });
    });
  }
  openForm("Payment schedule — "+t.refNo, [
    {html:'<div style="display:flex; gap:8px; margin-bottom:10px"><button class="btn sm" type="button" id="sch-std">Standard 40 / 50 / 10</button>'+
      '<button class="btn sm" type="button" id="sch-add">Add stage</button></div><div id="sch-box"></div>'},
    {note:"Only the payment stages change; the offer, its items and prices stay as they are."}
  ], function(){
    var out=rows.filter(function(r){ return num(r.amount)>0; }).map(function(r){ return {label:r.label, amount:num(r.amount), dueDate:r.dueDate||null}; });
    send("PUT", "transactions/"+t.id+"/schedule", {milestones:out}, function(){ closeForm(); openTx(t.id); }, "Payment schedule saved");
    return false;
  });
  $("sch-add").addEventListener("click", function(){
    var rest=Math.max(0, Math.round((left()-sum(rows, function(r){ return num(r.amount); }))*100)/100);
    rows.push({label:"Stage "+(paid.length+rows.length+1), amount:rest, dueDate:""}); draw();
  });
  $("sch-std").addEventListener("click", function(){
    var total=left(); if(total<=0){ toast("Nothing is left to plan on this deal", true); return; }
    var dep=Math.round(total*0.4*100)/100, mid=Math.round(total*0.5*100)/100;
    rows=[{label:"Deposit on order", amount:dep, dueDate:todayISO()}, {label:"On delivery of equipment", amount:mid, dueDate:""},
      {label:"On commissioning and handover", amount:Math.round((total-dep-mid)*100)/100, dueDate:""}];
    draw();
  });
  draw();
}

/* Lines whose colour can still change: chosen, nothing gone out, covers not sent to print. */
function recolourable(t){
  return (t.lineItems||[]).filter(function(li){
    return li.kind==="combo" && li.coverId && !num(li.deliveredQty) && num(li.qty)>0 &&
      !(state.printJobs||[]).some(function(j){ return j.lineId===li.id && j.status!=="list" && j.status!=="wasted"; });
  });
}
function recolourForm(t){
  var lines=recolourable(t);
  if(!lines.length){ toast("No colour can change any more on this deal", true); return; }
  var pick={}; lines.forEach(function(li){ pick[li.id]=li.coverId; });
  var fits=function(li){ var b=baseById(li.baseId); return state.covers.filter(function(c){ return (!li.coverType || !c.line || c.line===li.coverType) && coverFits(c, b) && !c.design; }); };
  var names={}; lines.forEach(function(li){ fits(li).forEach(function(c){ names[(c.name||"").trim().toLowerCase()]=(c.name||"").trim(); }); });
  function draw(){
    $("rc-box").innerHTML=lines.map(function(li){
      return '<div class="field" style="margin-bottom:8px"><label for="rc-'+li.id+'">'+esc(li.name)+' · '+num(li.qty)+'</label>'+
        '<select id="rc-'+li.id+'" data-l="'+li.id+'">'+fits(li).map(function(c){
          return '<option value="'+c.id+'"'+(c.id===pick[li.id]?" selected":"")+'>'+esc(coverLabel(c))+' · '+availableOf("cover",c)+' available</option>'; }).join("")+'</select></div>';
    }).join("");
    $("rc-box").querySelectorAll("select[data-l]").forEach(function(s){ s.addEventListener("change", function(){ pick[s.dataset.l]=s.value; }); });
  }
  openForm("Change colours — "+t.refNo, [
    {html:'<div class="field" style="margin-bottom:10px"><label for="rc-all">One colour for all</label><select id="rc-all"><option value="">Choose a colour for every line…</option>'+
      Object.keys(names).sort().map(function(k){ return '<option>'+esc(names[k])+'</option>'; }).join("")+'</select></div><div id="rc-box"></div>'},
    {note:"Each line keeps its quantity and price; only the cover colour changes. Lines already delivered or sent to print are not listed."}
  ], function(){
    var out=lines.filter(function(li){ return pick[li.id]!==li.coverId; }).map(function(li){ return {lineId:Number(li.id), coverId:Number(pick[li.id])}; });
    if(!out.length){ closeForm(); return false; }
    send("POST", "transactions/"+t.id+"/recolour", {lines:out}, function(){ closeForm(); openTx(t.id); }, "Colours changed");
    return false;
  });
  $("rc-all").addEventListener("change", function(){
    var want=this.value.trim().toLowerCase(); if(!want) return;
    var missing=[];
    lines.forEach(function(li){ var c=fits(li).filter(function(x){ return (x.name||"").trim().toLowerCase()===want; })[0]; if(c) pick[li.id]=c.id; else missing.push(li.name); });
    draw();
    if(missing.length) toast("Not made for: "+missing.join(", "), true);
  });
  draw();
}

/* After agreement: each base line sold by cover type gets its colours and how many of each. */
function coloursForm(t){
  var lines=(t.lineItems||[]).filter(function(li){ return needsColour(li) && !num(li.deliveredQty); });
  if(!lines.length){ toast("Every line already has its colours", true); return; }
  var picks={};
  lines.forEach(function(li){ picks[li.id]=[{coverId:"", qty:num(li.qty)}]; });
  function sumLine(id){
    var li=byId(lines, id), total=sum(picks[id], function(r){ return num(r.qty); }), el=$("cl-box").querySelector('[data-sum="'+id+'"]');
    if(el){ el.textContent=total+" of "+num(li.qty)+" chosen"; el.style.color = total===num(li.qty) ? "var(--good)" : "var(--warn)"; }
  }
  function coversFor(li){ var b=baseById(li.baseId); return state.covers.filter(function(c){ return (!li.coverType || !c.line || c.line===li.coverType) && coverFits(c, b); }); }
  function draw(){
    $("cl-box").innerHTML = lines.map(function(li){
      var rows=picks[li.id], total=sum(rows, function(r){ return num(r.qty); }), ok=total===num(li.qty);
      return '<div class="panel" style="padding:12px 14px; margin-bottom:10px">'+
        '<div style="display:flex; justify-content:space-between; gap:10px; margin-bottom:8px"><div class="strong">'+esc(li.name)+
          ' <span class="tiny faint">· '+esc(li.coverType||"")+' · '+num(li.qty)+' in all</span></div>'+
          '<div class="tiny" data-sum="'+li.id+'" style="color:'+(ok?"var(--good)":"var(--warn)")+'">'+total+' of '+num(li.qty)+' chosen</div></div>'+
        rows.map(function(r, k){
          var cv=coverById(r.coverId);
          return '<div class="mrow mrow-c" data-l="'+li.id+'" data-k="'+k+'">'+
            '<select data-f="coverId"><option value="">Colour…</option>'+coversFor(li).map(function(c){
              return '<option value="'+c.id+'"'+(c.id===r.coverId?" selected":"")+'>'+esc(coverLabel(c))+' · '+availableOf("cover",c)+' available</option>'; }).join("")+'</select>'+
            '<input data-f="qty" type="number" min="1" step="1" class="mono" value="'+num(r.qty)+'">'+
            '<button class="btn quiet sm" type="button" data-f="rm"'+(rows.length===1?" disabled":"")+' aria-label="Remove colour">×</button></div>'+
            (cv && num(r.qty)>availableOf("cover",cv) ? '<div class="tiny" style="color:var(--warn); margin:-2px 0 6px">only '+availableOf("cover",cv)+' '+esc(cv.name)+' available — the rest waits for stock</div>' : '');
        }).join("")+
        '<button class="btn sm" type="button" data-add="'+li.id+'" style="margin-top:6px">Add another colour</button></div>';
    }).join("");
    $("cl-box").querySelectorAll(".mrow[data-l]").forEach(function(row){
      var r=picks[row.dataset.l][Number(row.dataset.k)];
      row.querySelectorAll("[data-f]").forEach(function(inp){
        var f=inp.dataset.f;
        if(f==="rm"){ inp.addEventListener("click", function(){ picks[row.dataset.l].splice(Number(row.dataset.k),1); draw(); }); return; }
        /* Typing a quantity only updates the count, so the box keeps its focus. */
        if(f==="qty"){ inp.addEventListener("input", function(){ r.qty=num(inp.value); sumLine(row.dataset.l); }); return; }
        inp.addEventListener("change", function(){ r[f]=inp.value; draw(); });
      });
    });
    $("cl-box").querySelectorAll("[data-add]").forEach(function(b){
      b.addEventListener("click", function(){
        var li=byId(lines, b.dataset.add), rows=picks[li.id];
        var left=num(li.qty)-sum(rows, function(r){ return num(r.qty); });
        rows.push({coverId:"", qty:Math.max(1,left)}); draw();
      });
    });
  }
  /* One colour for every line: each line takes the cover of that colour in its own type (Q, S…). */
  var allNames={};
  lines.forEach(function(li){ coversFor(li).forEach(function(c){ allNames[(c.name||"").trim().toLowerCase()]=(c.name||"").trim(); }); });
  var nameList=Object.keys(allNames).sort().map(function(k){ return allNames[k]; });
  openForm("Cover colours — "+t.refNo, [
    {html: nameList.length>1 ? '<div class="field" style="margin-bottom:4px"><label for="cl-all">One colour for all</label>'+
      '<select id="cl-all"><option value="">Choose a colour for every line…</option>'+nameList.map(function(n){ return '<option>'+esc(n)+'</option>'; }).join("")+'</select></div>' : '<span></span>'},
    {html:'<div id="cl-box"></div>'},
    {note:"Each colour becomes its own line at the same price; the client's papers still print one row per base. The covers are reserved now and taken from stock at delivery."}
  ], function(){
    var out=[];
    for(var i=0;i<lines.length;i++){
      var li=lines[i], rows=picks[li.id];
      if(rows.some(function(r){ return !r.coverId; })){ toast("Choose a colour on every row of "+li.name, true); return false; }
      if(rows.some(function(r){ return num(r.qty)<1 || num(r.qty)!==Math.round(num(r.qty)); })){ toast("Enter how many of each colour for "+li.name, true); return false; }
      var total=sum(rows, function(r){ return num(r.qty); });
      if(total!==num(li.qty)){ toast("The colours for "+li.name+" add up to "+total+", not "+num(li.qty), true); return false; }
      out.push({lineId:Number(li.id), covers:rows.map(function(r){ return {coverId:Number(r.coverId), qty:num(r.qty)}; })});
    }
    send("POST", "transactions/"+t.id+"/colours", {lines:out}, function(){ closeForm(); openTx(t.id); }, "Cover colours saved");
    return false;
  });
  if($("cl-all")) $("cl-all").addEventListener("change", function(){
    var want=this.value.trim().toLowerCase(); if(!want) return;
    var set=0, missing=[];
    lines.forEach(function(li){
      var cv=coversFor(li).filter(function(c){ return (c.name||"").trim().toLowerCase()===want; })[0];
      if(cv){ picks[li.id]=[{coverId:cv.id, qty:num(li.qty)}]; set++; } else missing.push(li.name);
    });
    draw();
    toast(missing.length ? this.value+" on "+set+" line"+(set===1?"":"s")+" — not made for: "+missing.join(", ") : this.value+" on every line", !!missing.length);
  });
  draw();
}

/* Both forms below hold several rows; each row is redrawn from its little state array. */
function rowsBox(id, addLabel){
  return '<div id="'+id+'" class="mrows"></div><button class="btn sm" type="button" id="'+id+'-add" style="margin-top:8px">'+addLabel+'</button>';
}
function returnItemForm(t){
  var lines=(t.lineItems||[]).filter(function(li){ return li.kind!=="service" && num(li.deliveredQty)>0; });
  if(!lines.length){ toast("Nothing has gone out on this deal yet", true); return; }
  var rows=[{lineId:lines[0].id, qty:1, outcome:"replace"}];
  function draw(){
    $("r-rows").innerHTML = '<div class="mrow mrow-r mrow-head"><span>Item</span><span>Qty back</span><span>What happens now</span><span></span></div>'+
      rows.map(function(r, i){
        return '<div class="mrow mrow-r" data-i="'+i+'">'+
          '<select data-f="lineId">'+lines.map(function(li){
            return '<option value="'+li.id+'"'+(li.id===r.lineId?" selected":"")+'>'+esc(li.name)+' · '+num(li.deliveredQty)+' delivered</option>'; }).join("")+'</select>'+
          '<input data-f="qty" type="number" min="1" step="1" class="mono" value="'+r.qty+'">'+
          '<select data-f="outcome"><option value="replace"'+(r.outcome==="replace"?" selected":"")+'>Replace — deliver again</option>'+
            '<option value="remove"'+(r.outcome==="remove"?" selected":"")+'>Not kept — off the invoice</option></select>'+
          '<button class="btn quiet sm" type="button" data-f="rm" aria-label="Remove row"'+(rows.length===1?" disabled":"")+'>×</button></div>';
      }).join("");
    $("r-rows").querySelectorAll(".mrow[data-i]").forEach(function(row){
      var r=rows[Number(row.dataset.i)];
      row.querySelectorAll("[data-f]").forEach(function(inp){
        var f=inp.dataset.f;
        if(f==="rm") inp.addEventListener("click", function(){ rows.splice(Number(row.dataset.i),1); draw(); });
        else inp.addEventListener("input", function(){ r[f] = f==="qty" ? num(inp.value) : inp.value; });
      });
    });
  }
  openForm("Return items — "+t.refNo, [
    {html: rowsBox("r-rows", "Add another item")},
    {fields:[{id:"r-note", label:"Why (shows in the log)", placeholder:"Faulty unit, wrong colour…"}]},
    {note:"Everything listed goes back into stock in one go. A replacement waits on the To deliver list until you press Deliver; an item the client does not keep comes off the invoice, and if they already paid more, the deal shows the refund due."}
  ], function(){
    var used={};
    for(var i=0;i<rows.length;i++){
      var r=rows[i], li=byId(lines, r.lineId);
      if(!li){ toast("Choose the item on row "+(i+1), true); return false; }
      if(r.qty<1 || r.qty!==Math.round(r.qty)){ toast("Enter how many came back on row "+(i+1), true); return false; }
      used[li.id]=(used[li.id]||0)+r.qty;
      if(used[li.id]>num(li.deliveredQty)){ toast("Only "+num(li.deliveredQty)+" of "+li.name+" went out", true); return false; }
    }
    send("POST", "transactions/"+t.id+"/returns", {note:val("r-note"),
      items:rows.map(function(r){ return {lineId:Number(r.lineId), qty:r.qty, outcome:r.outcome}; })},
      function(){ closeForm(); openTx(t.id); }, rows.length>1 ? rows.length+" returns recorded" : "Return recorded");
    return false;
  });
  draw();
  $("r-rows-add").addEventListener("click", function(){
    var taken={}; rows.forEach(function(r){ taken[r.lineId]=1; });
    var next=lines.filter(function(li){ return !taken[li.id]; })[0] || lines[0];
    rows.push({lineId:next.id, qty:1, outcome:"replace"}); draw();
  });
}
function extraItemForm(t){
  var c=clientById(t.clientId), tier=c ? tierById(c.tierId) : null;
  var ctx={clientType: tier ? (tier.basis==="Dealer" ? "Dealer" : "End User") : priceClassOf(t.clientType), region:t.region, service:t.serviceType};
  var rows=[{item:"", cover:"", qty:1, price:0}];
  /* The price starts at the client's book price and can be changed (0 for a free item). */
  function suggest(r){
    var line = r.item.indexOf("p:")===0 ? {kind:"product", productId:r.item.slice(2)}
      : (r.item.indexOf("b:")===0 ? {kind:"combo", baseId:r.item.slice(2), coverId:r.cover} : null);
    /* An item already on the deal starts at that row's price, so it is added to the same row. */
    var same = line && (t.lineItems||[]).filter(function(li){
      return li.kind===line.kind && (line.kind==="product" ? li.productId===line.productId : (li.baseId===line.baseId && li.coverId===line.coverId));
    })[0];
    r.onDeal = !!same;
    r.price = same ? num(same.unitPrice) : (line ? r2(lineStandard(line, ctx)*txRate(t)) : 0);
  }
  function draw(){
    $("x-rows").innerHTML = '<div class="mrow mrow-x mrow-head"><span>Item</span><span>Cover (for a base)</span><span>Qty</span><span>Unit price ('+esc(txCur(t))+')</span><span></span></div>'+
      rows.map(function(r, i){
        var isBase=r.item.indexOf("b:")===0, b=isBase ? baseById(r.item.slice(2)) : null;
        var covers=isBase ? state.covers.filter(function(cv){ return (!b || !b.line || !cv.line || cv.line===b.line || !coverTypeByCode(b.line)) && coverFits(cv, b); }) : [];
        return '<div class="mrow mrow-x" data-i="'+i+'">'+
          '<select data-f="item"><option value="">Choose…</option>'+
            (state.products.length ? '<optgroup label="Products">'+state.products.map(function(p){
              return '<option value="p:'+p.id+'"'+(r.item==="p:"+p.id?" selected":"")+'>'+esc(p.name)+'</option>'; }).join("")+'</optgroup>' : '')+
            (state.bases.length ? '<optgroup label="Bases — choose a cover">'+state.bases.map(function(bb){
              return '<option value="b:'+bb.id+'"'+(r.item==="b:"+bb.id?" selected":"")+'>'+esc(bb.name)+'</option>'; }).join("")+'</optgroup>' : '')+
          '</select>'+
          (isBase ? '<select data-f="cover"><option value="">Choose…</option>'+covers.map(function(cv){
              return '<option value="'+cv.id+'"'+(r.cover===cv.id?" selected":"")+'>'+esc(cv.name)+'</option>'; }).join("")+'</select>'
            : '<span class="tiny faint" style="align-self:center">—</span>')+
          '<input data-f="qty" type="number" min="1" step="1" class="mono" value="'+r.qty+'">'+
          '<input data-f="price" type="number" min="0" step="0.01" class="mono" value="'+r.price+'" title="'+(r.onDeal ? "Already on this deal: at this price it joins the same row" : "")+'">'+
          '<button class="btn quiet sm" type="button" data-f="rm" aria-label="Remove row"'+(rows.length===1?" disabled":"")+'>×</button></div>';
      }).join("");
    $("x-rows").querySelectorAll(".mrow[data-i]").forEach(function(row){
      var r=rows[Number(row.dataset.i)];
      row.querySelectorAll("[data-f]").forEach(function(inp){
        var f=inp.dataset.f;
        if(f==="rm"){ inp.addEventListener("click", function(){ rows.splice(Number(row.dataset.i),1); draw(); }); return; }
        if(f==="item" || f==="cover"){
          inp.addEventListener("change", function(){ r[f]=inp.value; if(f==="item") r.cover=""; suggest(r); draw(); });
          return;
        }
        inp.addEventListener("input", function(){ r[f]=num(inp.value); });
      });
    });
  }
  openForm("Deliver extra items — "+t.refNo, [
    {html: rowsBox("x-rows", "Add another item")},
    {fields:[{id:"x-note", label:"Note (shows in the log)", placeholder:"Added on site, swapped model…"}]},
    {note:"Each item is handed over from stock now. One already on the deal at the same price is added to its row; anything else becomes a new line (put 0 as the price for anything given free). What is not in stock waits on the To deliver list."+
      (num(t.discountPct)>0 ? " The deal's "+r2(num(t.discountPct)*100)+"% discount applies to them too." : "")}
  ], function(){
    var items=[];
    for(var i=0;i<rows.length;i++){
      var r=rows[i], n=" on row "+(i+1);
      if(!r.item){ toast("Choose the item"+n, true); return false; }
      if(r.qty<1 || r.qty!==Math.round(r.qty)){ toast("Enter how many"+n, true); return false; }
      if(r.price<0){ toast("The price cannot be below zero"+n, true); return false; }
      var it={qty:r.qty, unitPrice:r.price};
      if(r.item.indexOf("p:")===0){ it.kind="product"; it.productId=Number(r.item.slice(2)); }
      else {
        if(!r.cover){ toast("Choose the cover for the base"+n, true); return false; }
        it.kind="combo"; it.baseId=Number(r.item.slice(2)); it.coverId=Number(r.cover);
      }
      items.push(it);
    }
    send("POST", "transactions/"+t.id+"/extra", {note:val("x-note"), items:items}, function(res){
      closeForm(); openTx(t.id);
      toast(res && res.waiting ? res.delivered+" delivered now, "+res.waiting+" waiting for stock" : "Delivered and added to the deal");
    });
    return false;
  });
  draw();
  $("x-rows-add").addEventListener("click", function(){ rows.push({item:"", cover:"", qty:1, price:0}); draw(); });
}

/* ---------- Offer sets ---------- */
function setContents(st){ return (st.lines||[]).map(function(l){ return lineName(l) || l.name || "—"; }); }
function renderSetPicker(){
  var sel=$("of-set"); if(!sel) return;
  var sets=sortBy(state.sets, function(x){ return x.name||""; });
  sel.innerHTML='<option value="">Start from a set…</option>'+sets.map(function(x){
    return '<option value="'+x.id+'">'+esc(x.name)+' · '+(x.lines||[]).length+' rows</option>'; }).join("")+
    (sets.length ? '' : '<option value="" disabled>— none saved yet —</option>');
  sel.value="";
}
/* Applying a set adds its rows at quantity 0, so only the quantities are left to type; it never takes away what is written. */
function applySet(id){
  var st=byId(state.sets, id); if(!st) return;
  var rows=(st.lines||[]).map(function(l){
    var sv=l.kind==="service" && l.serviceId ? serviceById(l.serviceId) : null;
    return {kind:l.kind||"product", productId:l.productId||"", baseId:l.baseId||"", base2Id:l.base2Id||"", coverId:l.coverId||"", coverType:l.coverType||"", serviceId:l.serviceId||"",
      name:l.kind==="service" ? (l.name || (sv && sv.name) || "") : "", unit:l.unit||(sv && sv.unit)||"", qty:0,
      unitPrice: sv ? num(sv.rate) : 0, touched: l.kind==="service"};
  });
  var kept=state.offer.lines.filter(lineReady);
  state.offer.lines=kept.concat(rows);
  state.offer.setId=st.id;
  renderComposer(); scheduleDraftSave();
  var first=$("of-lines").querySelector('.li[data-i="'+kept.length+'"] [data-f="qty"]'); if(first) first.focus();
  toast(rows.length+" rows added — type the quantities; rows left at 0 print as options");
}
$("of-set").addEventListener("change", function(){ var v=this.value; this.value=""; if(v) applySet(v); });
$("of-set-save").addEventListener("click", function(){
  var rows=state.offer.lines.filter(lineReady);
  if(!rows.length){ toast("Put some rows in the offer first", true); return; }
  openForm("Save these rows as a set", [
    {fields:[{id:"ls-name", label:"Name it", placeholder:"3-bedroom flat — the usual rows", value:""}]},
    {note:rows.length+" rows will be saved: "+rows.map(lineName).join(", ")+". Quantities and prices are not saved — a set is the list, not the order."}
  ], function(){
    if(!val("ls-name")){ toast("Give it a name first", true); return false; }
    save("offer_sets", null, {name:val("ls-name"), lines:rows.map(function(l){
      return {kind:l.kind, productId:l.productId||null, baseId:l.baseId||null, base2Id:l.base2Id||null, coverId:l.coverId||null, coverType:l.coverType||null, serviceId:l.serviceId||null,
        name:l.kind==="service" ? (l.name||"") : null, unit:l.unit||null};
    })}, function(){ renderSetPicker(); toast("Saved as a set — it is on the list next time"); });
  });
});
$("of-clear-empty").addEventListener("click", function(){
  var before=state.offer.lines.length;
  var kept=state.offer.lines.filter(function(l){ return lineReady(l) && num(l.qty)>0; });
  if(!kept.length) kept=[blankLine()];
  var gone=before-kept.length;
  if(!gone){ toast("Every row has a quantity already"); return; }
  state.offer.lines=kept; renderComposer(); scheduleDraftSave();
  toast(gone+(gone===1 ? " empty row removed" : " empty rows removed"));
});
function renderSets(){
  var used={};
  state.transactions.forEach(function(t){ if(t.setId) used[t.setId]=(used[t.setId]||0)+1; });
  $("sets-body").innerHTML = state.sets.length ? sortBy(state.sets, function(x){ return x.name||""; }).map(function(x){
    var what=setContents(x);
    return '<tr class="clickable" data-set="'+x.id+'"><td class="strong">'+esc(x.name)+'</td><td class="num">'+what.length+'</td>'+
      '<td class="tiny muted">'+esc(what.slice(0,4).join(", ")+(what.length>4 ? " +"+(what.length-4)+" more" : ""))+'</td>'+
      '<td class="num">'+(used[x.id]||'<span class="faint">—</span>')+'</td></tr>';
  }).join("") : emptyRow(4,"No sets yet — write an offer the way you like it, then Save as a set.");
  $("sets-body").querySelectorAll("[data-set]").forEach(function(r){
    r.addEventListener("click", function(){ editSet(byId(state.sets, r.dataset.set)); });
  });
}
function editSet(st){
  openForm("Offer set", [
    {fields:[{id:"ls-name", label:"Name", value:st.name}]},
    {note:"Rows: "+setContents(st).join(", ")+". To change the rows, start an offer from this set, change it, and save it as a new set."}
  ], function(){
    if(!val("ls-name")){ toast("Give it a name first", true); return false; }
    save("offer_sets", st.id, {name:val("ls-name")}, function(){ toast("Set renamed"); });
  }, function(){ remove("offer_sets", st.id, "the set “"+st.name+"”"); });
}
function closeComposer(){ $("composer").hidden=true; }
$("of-cancel").addEventListener("click", requestCloseComposer);
/* One click sets the cover type (Q, S…) on every base line of the offer. */
$("of-ctype-all").addEventListener("change", function(){
  var code=this.value; if(!code) return;
  state.offer.lines.forEach(function(L){
    if(L.kind!=="combo") return;
    if(L.coverType!==code){ L.coverType=code; L.coverId=""; L.touched=false; }
  });
  renderComposer();
  toast("Cover type "+code+" on every base");
});
/* The client box: a list under it that narrows to names holding what is typed; picking one sets the hidden select. */
(function(){
  var q=$("of-client-q"), box=$("of-client-list"), sel=$("of-client"), hi=0;
  function items(){
    var t=q.value.trim().toLowerCase();
    return state.clients.slice().sort(function(a,b){ return a.name.localeCompare(b.name); })
      .filter(function(c){ return !t || c.name.toLowerCase().indexOf(t)>=0; })
      .filter(function(c){ return sel.querySelector('option[value="'+c.id+'"]'); });
  }
  function show(){
    var hits=items(), mayAdd=!!sel.querySelector('option[value="__new"]');
    var rows=hits.map(function(c){ return {id:c.id, html:esc(c.name)+' <span class="tiny faint">'+esc(c.type||"")+'</span>'}; });
    if(mayAdd) rows.push({id:"__new", html:'<strong>+ New contact…</strong>'});
    if(hi>=rows.length) hi=0;
    box.innerHTML=(hits.length ? '' : '<div class="pick-item muted">No contact by that name'+(mayAdd ? ' — use + New' : '')+'</div>')+
      rows.map(function(r,i){ return '<div class="pick-item'+(i===hi?' on':'')+'" data-pick="'+r.id+'">'+r.html+'</div>'; }).join("");
    box.hidden=false;
    box.querySelectorAll("[data-pick]").forEach(function(d){ d.addEventListener("mousedown", function(e){ e.preventDefault(); pick(d.dataset.pick); }); });
  }
  function pick(id){
    box.hidden=true;
    if(id!=="__new"){ var c=clientById(id); q.value=c ? c.name : ""; }
    sel.value=id; sel.dispatchEvent(new Event("change"));
    if(id!=="__new") q.blur();
  }
  q.addEventListener("focus", function(){ q.select(); show(); });
  q.addEventListener("click", show);
  q.addEventListener("input", function(){ hi=0; show(); });
  q.addEventListener("blur", function(){ setTimeout(function(){
    box.hidden=true;
    var c=clientById(sel.value); q.value = c ? c.name : "";   /* typed but not picked: back to the chosen client */
  }, 150); });
  q.addEventListener("keydown", function(e){
    var its=box.querySelectorAll("[data-pick]");
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); if(box.hidden){ show(); return; } if(!its.length) return;
      hi=(hi+(e.key==="ArrowDown"?1:-1)+its.length)%its.length; show(); var on=box.querySelector(".on"); if(on) on.scrollIntoView({block:"nearest"}); }
    else if(e.key==="Enter"){ e.preventDefault(); if(its[hi]) pick(its[hi].dataset.pick); }
    else if(e.key==="Escape"){ box.hidden=true; }
  });
})();
$("of-add").addEventListener("click", function(){
  state.offer.lines.push(blankLine());
  renderComposer();
});
["of-client","of-region","of-date"].forEach(function(id){ $(id).addEventListener("change", function(){
  /* Not in the list yet: add the contact here, and the offer takes it. */
  if(id==="of-client" && $("of-client").value==="__new"){
    $("of-client").value=$("of-client").dataset.was||"";
    editClient(null, function(newId){
      renderComposer();
      var c=clientById(newId); if(!c) return;
      $("of-client").value=c.id; if(c.region) $("of-region").value=c.region; $("of-sal").value=c.salutation||""; applyClientDiscount(); renderComposer();
    }, {region:$("of-region").value});
    return;
  }
  if(id==="of-client"){
    var c=clientById($("of-client").value);
    if(c && c.region) $("of-region").value=c.region;
    $("of-sal").value=(c && c.salutation) || "";
    applyClientDiscount();
  }
  renderComposer();
}); });
$("of-type").addEventListener("change", renderComposer);
$("of-service").addEventListener("change", renderComposer);
$("of-paid").addEventListener("input", renderComposer);

function offerCtx(){
  var c=clientById($("of-client").value);
  var typeEl=document.querySelector('input[name="oftype"]:checked');
  var svcEl=document.querySelector('input[name="ofservice"]:checked');
  var ctx = {
    client:c, region:$("of-region").value, date:$("of-date").value||todayISO(),
    type: typeEl?typeEl.value:"Direct", service: svcEl?svcEl.value:"With Programming",
    clientType: c?priceClassOf(c.type):"End User", discount: c?num(c.discountPct):0,
    tier: c?tierById(c.tierId):null,
    currency: (state.offer && state.offer.currency) || "USD", rate: (state.offer && num(state.offer.fxRate)) || 1
  };
  /* A tier decides the price column; its discount stacks with the contact's own extra discount. */
  if(ctx.tier) ctx.clientType = ctx.tier.basis==="Dealer" ? "Dealer" : "End User";
  /* Lines are priced from the book; the discount is taken off the total and printed under it. */
  ctx.discount = Math.min(0.95, Math.max(0, valNum("of-disc")/100));
  return ctx;
}
/* ---------- Quoting in another currency ---------- */
function currencyByCode(code){ return (state.currencies||[]).filter(function(c){ return c.code===code; })[0] || null; }
function offerLockedCurrency(){
  /* Money already taken on this deal was taken in its currency, so the currency stays. */
  var o=state.offer||{}, id=o.editId || (o.reviseOf && o.reviseOf.id);
  var t=id ? byId(state.transactions, id) : null;
  return t && txPaid(t)>0.004 ? txCur(t) : null;
}
function fillCurrencySelect(){
  var cur=state.offer.currency||"USD", locked=offerLockedCurrency();
  var list=(state.currencies||[]).filter(function(c){ return c.active || c.code===cur; });
  $("of-cur").innerHTML='<option value="USD">USD · $</option>'+list.map(function(c){
    return '<option value="'+esc(c.code)+'">'+esc(c.code)+(c.symbol?' · '+esc(c.symbol):'')+'</option>'; }).join("");
  $("of-cur").value=cur; $("of-cur").disabled=!!locked;
  var other=cur!=="USD";
  $("of-rate").hidden=!other; $("of-rate").value=other ? num(state.offer.fxRate) : 1;
  $("of-rate-note").hidden=!other && !locked;
  $("of-rate-note").textContent = locked ? "Payments were taken in "+locked+", so it stays in "+locked+"."
    : (other ? num(state.offer.fxRate)+" "+cur+" = $1 on this offer" : "");
}
/* Prices already typed in follow the new currency or rate, so nothing changes in real terms. */
function setOfferCurrency(code, rate){
  var o=state.offer, ratio=rate/(num(o.fxRate)||1);
  if(Math.abs(ratio-1)>1e-9){
    o.lines.forEach(function(l){ if(l.touched) l.unitPrice=Math.round(num(l.unitPrice)*ratio*100)/100; });
    (o.milestones||[]).forEach(function(m){ m.amount=Math.round(num(m.amount)*ratio*100)/100; });
  }
  o.currency=code; o.fxRate=rate;
  fillCurrencySelect(); renderComposer(); renderMilestones(); scheduleDraftSave();
}
$("of-cur").addEventListener("change", function(){
  var code=$("of-cur").value, c=currencyByCode(code);
  setOfferCurrency(code, code==="USD" ? 1 : (c ? num(c.rate) : 1));
});
$("of-rate").addEventListener("change", function(){
  var r=num($("of-rate").value);
  if(r<=0){ toast("The rate must be more than zero", true); fillCurrencySelect(); return; }
  setOfferCurrency(state.offer.currency, r);
});
/* What the price book says for a line, in the offer's currency. */
function offerStandard(l, ctx){
  var std=lineStandard(l, ctx);
  return (l.kind==="service" && !l.serviceId) ? std : std*ctx.rate;
}
/* Full view: the offer builder takes the full height of the screen, same width (remembered on this computer). */
function setComposerFull(on){
  $("composer").classList.toggle("full", on);
  $("of-full").textContent = on ? "Normal view" : "Full view";
  try{ localStorage.setItem("nestify.composerFull", on ? "1" : ""); }catch(e){}
}
$("of-full").addEventListener("click", function(){ setComposerFull(!$("composer").classList.contains("full")); });
try{ if(localStorage.getItem("nestify.composerFull")) setComposerFull(true); }catch(e){}

/* Redrawing the offer must not take the cursor out of the box being typed in. */
/* The client paid before the deal was written: offer to put it on this one. */
function renderOfferAdvances(){
  var box=$("of-advances"), ctx=offerCtx();
  var list = ctx.client && !state.offer.editId && !state.offer.reviseOf ? openAdvances(ctx.client.id) : [];
  state.offer.advances=(state.offer.advances||[]).filter(function(id){ return list.some(function(a){ return String(a.id)===String(id); }); });
  box.hidden=!list.length;
  if(!list.length){ box.innerHTML=""; return; }
  box.innerHTML='<div class="note-box" style="margin:0 0 12px; padding:10px 12px; border:1px solid var(--champagne); border-radius:8px">'+
    '<strong>'+esc(ctx.client.name)+' already paid '+money(sum(list,function(a){ return a.amount; }),2)+' in advance.</strong>'+
    '<div class="tiny muted" style="margin:2px 0 6px">Tick what to put on this '+(state.offer.mode==="order" ? "sales order" : "offer")+' — it is recorded as paid.</div>'+
    list.map(function(a){ return '<label style="display:flex; gap:8px; align-items:center; margin:3px 0"><input type="checkbox" data-adv="'+a.id+'"'+
      (state.offer.advances.indexOf(String(a.id))>=0?' checked':'')+'> <span style="text-transform:none; letter-spacing:0; font-size:13px; color:var(--ink)">'+esc(advanceLabel(a))+'</span></label>'; }).join("")+'</div>';
  box.querySelectorAll("[data-adv]").forEach(function(c){ c.addEventListener("change", function(){
    var id=String(c.dataset.adv), l=state.offer.advances;
    state.offer.advances = c.checked ? l.concat([id]) : l.filter(function(x){ return x!==id; });
  }); });
}
function renderComposer(){
  var a=document.activeElement, spot=null;
  if(a && $("composer").contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)){
    var row=a.closest(".li");
    var caret=null; try{ caret=a.selectionStart; }catch(e){}
    spot={id:a.id, i:row ? row.dataset.i : null, f:a.dataset.f, value:a.value, typed:a.tagName!=="SELECT", start:caret, end:caret===null ? null : a.selectionEnd};
  }
  var out=withCur(state.offer.currency, renderComposerIn);
  renderOfferAdvances();
  if(spot){
    var el = spot.id ? $(spot.id) : (spot.i!==null && spot.f ? $("of-lines").querySelector('.li[data-i="'+spot.i+'"] [data-f="'+spot.f+'"]') : null);
    if(el && el!==document.activeElement){
      /* Keep what is being typed as typed (no "12.00" while writing 12.5). */
      if(spot.typed && el.tagName!=="SELECT") el.value=spot.value;
      el.focus({preventScroll:true});
      try{ if(spot.start!=null && el.setSelectionRange) el.setSelectionRange(spot.start, spot.end); }catch(e){}
    }
  }
  return out;
}
function renderComposerIn(){
  /* An account kept to one region writes offers for that region only. */
  var ro=regionOnly("sales"); $("of-region").disabled=!!ro; if(ro) $("of-region").value=ro;
  var ctx=offerCtx();
  var sel=$("of-client"), keep=sel.value;
  sel.innerHTML='<option value="">Choose a client</option>'+state.clients.map(function(c){
    return '<option value="'+c.id+'">'+esc(c.name)+' · '+esc(c.type)+'</option>';
  }).join("")+(can("contacts",2) ? '<option value="__new">+ New contact…</option>' : '');
  if(keep && keep!=="__new") sel.value=keep;
  sel.dataset.was=sel.value;
  if(document.activeElement!==$("of-client-q")){ var cc=clientById(sel.value); $("of-client-q").value = cc ? cc.name : ""; }

  var ym=yymmOf(ctx.date);
  /* An edited quotation keeps its month and counter; only the region/type letters can change. */
  $("of-ref").textContent = state.offer.reviseOf ? state.offer.reviseOf.root+"-V"+state.offer.reviseOf.version
    : (state.offer.editId ? (/-V\d+$/.test(state.offer.ref) ? state.offer.ref : state.offer.ref.slice(0,4) + regionCode(ctx.region) + typeCode(ctx.type) + state.offer.ref.slice(6))
    : buildRef(ym, regionCode(ctx.region), typeCode(ctx.type), nextSeq(ym)));
  renderSetPicker();
  /* A partner deal can name the partner's engineer in charge. */
  $("of-engineer-wrap").hidden = ctx.type!=="Partner";
  var cta=$("of-ctype-all");
  if(cta){
    var hasCombo=state.offer.lines.some(function(l){ return l.kind==="combo"; });
    cta.hidden=!hasCombo || !(state.coverTypes||[]).length;
    cta.innerHTML='<option value="">Cover type for all…</option>'+(state.coverTypes||[]).map(function(ct){
      return '<option value="'+esc(ct.code)+'">All covers: '+esc(ct.code)+(ct.name && ct.name!==ct.code ? ' — '+esc(ct.name) : '')+'</option>'; }).join("");
  }

  var groups={};
  state.bases.forEach(function(b){ var k=b.line||"Other"; (groups[k]=groups[k]||[]).push(b); });

  $("of-lines").innerHTML = state.offer.lines.map(function(ln,i){
    /* The client's standing discount applies to the price book, not to labour rates. */
    var std=offerStandard(ln,ctx), suggested = std;
    if(!ln.touched) ln.unitPrice=Math.round(suggested*100)/100;
    var cost=lineCost(ln), lineTotal=num(ln.qty)*num(ln.unitPrice);
    var off=num(ln.unitPrice)-suggested;

    var marginTxt = ""; /* margins are not shown while writing an offer */
    var flagged = Math.abs(off)/ctx.rate > num(state.settings.varianceFlag);
    var itemVal = ln.kind==="service" ? (ln.serviceId ? "s:"+ln.serviceId : "s:custom")
      : (ln.kind==="combo" ? (ln.baseId?"b:"+ln.baseId:"") : (ln.productId?"p:"+ln.productId:""));
    var activeServices=(state.services||[]).filter(function(sv){ return sv.active!==false; });
    var avail = null;
    if(ln.kind==="combo"){ var bb=baseById(ln.baseId), cc=coverById(ln.coverId);
      if(bb) avail=availableOf("base",bb); if(cc) avail=Math.min(avail==null?Infinity:avail, availableOf("cover",cc));
      var b2=baseById(ln.base2Id); if(b2) avail=Math.min(avail==null?Infinity:avail, availableOf("base",b2)); }
    else if(ln.kind!=="service"){ var pp=productById(ln.productId); if(pp) avail=availableOf("product",pp); }
    var types=state.coverTypes||[];
    return '<div class="li" data-i="'+i+'">'+
      '<div><div class="lbl">Item</div>'+
        '<select data-f="item">'+
          '<option value="">Choose…</option>'+
          (state.products.length ? '<optgroup label="Products">'+state.products.map(function(p){
            return '<option value="p:'+p.id+'"'+(itemVal==="p:"+p.id?" selected":"")+'>'+esc(p.name)+'</option>'; }).join("")+'</optgroup>' : '')+
          Object.keys(groups).sort().map(function(k){
            return '<optgroup label="'+esc(k)+' line — base + cover">'+groups[k].map(function(b){
              return '<option value="b:'+b.id+'"'+(itemVal==="b:"+b.id?" selected":"")+'>'+esc(b.name)+'</option>'; }).join("")+'</optgroup>';
          }).join("")+
          '<optgroup label="Labour and services">'+activeServices.map(function(sv){
            return '<option value="s:'+sv.id+'"'+(itemVal==="s:"+sv.id?" selected":"")+'>'+esc(sv.name)+(sv.unit?' — per '+esc(sv.unit):'')+'</option>'; }).join("")+
            '<option value="s:custom"'+(itemVal==="s:custom"?" selected":"")+'>Something else — type it in</option></optgroup>'+
        '</select>'+
        (ln.kind==="service" ? '<input data-f="svcname" type="text" style="margin-top:6px" placeholder="What the work is" value="'+esc(ln.name||"")+'">'+
          '<div class="tiny faint" style="margin-top:4px">labour · no stock'+(ln.unit ? ' · per '+esc(ln.unit) : '')+'</div>' : '')+
        /* A second base can join the first under one cover: one line, "first + second", both prices. */
        (ln.kind==="combo" && ln.baseId ? (ln.base2Id || ln.pairing
          ? '<div style="display:flex; gap:6px; margin-top:6px; align-items:center"><span class="tiny faint">+</span><select data-f="base2"><option value="">Second base…</option>'+
              state.bases.filter(function(b){ var first=baseById(ln.baseId); return !first || !first.line || b.line===first.line; }).map(function(b){
                return '<option value="'+b.id+'"'+(String(ln.base2Id)===b.id?" selected":"")+'>'+esc(b.name)+'</option>'; }).join("")+'</select>'+
              '<button class="btn quiet sm" data-f="unpair" type="button" aria-label="Remove the second base">×</button></div>'+
              (ln.base2Id ? '<div class="tiny faint" style="margin-top:4px">prints as: '+esc(lineName(ln))+' · one cover</div>' : '')
          : '<button class="btn quiet sm" data-f="pair" type="button" style="margin-top:4px; padding-left:0">+ Join a second base</button>') : '')+
        /* A base is offered with a cover type only (Q, S…); the colours come after the client agrees. */
        (ln.kind==="combo" ? '<select data-f="ctype"><option value="">Cover type…</option>'+types.map(function(ct){
            return '<option value="'+esc(ct.code)+'"'+(ct.code===(ln.coverType || (coverById(ln.coverId)||{}).line)?" selected":"")+'>'+esc(ct.code)+(ct.name && ct.name!==ct.code ? ' — '+esc(ct.name) : '')+'</option>'; }).join("")+'</select>'+
          (state.offer.mode==="order"
            /* Sold and delivered now, so the colour is chosen here. */
            ? '<select data-f="colour" style="margin-top:6px"><option value="">Colour…</option>'+state.covers.filter(function(cv){ return cv.line===ln.coverType && coverFits(cv, baseById(ln.baseId)); }).map(function(cv){
                return '<option value="'+cv.id+'"'+(cv.id===String(ln.coverId)?" selected":"")+'>'+esc(cv.name)+' · '+num(cv.stockOnHand)+' in stock</option>'; }).join("")+'</select>'
            : '<div class="tiny faint" style="margin-top:4px">'+(coverById(ln.coverId) ? 'colour: '+esc(coverById(ln.coverId).name) : 'not shown to the client · colours after approval')+'</div>') : '')+
      '</div>'+
      (ln.kind==="service" && !ln.serviceId
        /* "Something else" is one charge: no quantity. */
        ? '<div><div class="lbl">&nbsp;</div></div>'
        : '<div><div class="lbl">'+(ln.kind==="service" ? "Units" : "Qty")+'</div><input data-f="qty" type="text" inputmode="decimal" autocomplete="off" value="'+num(ln.qty)+'">'+
        (num(ln.qty)===0 && lineReady(ln) ? '<div class="tiny faint" style="margin-top:4px">optional</div>' : '')+
        (avail!=null && num(ln.qty)>avail ? '<div class="tiny" style="color:var(--warn); margin-top:4px">'+(avail>0 ? 'only '+avail+' available' : 'none available')+'</div>' : '')+'</div>')+
      '<div><div class="lbl">Book price</div><div class="fixed">'+money(suggested)+'</div></div>'+
      '<div><div class="lbl">You charge</div><input data-f="price" type="text" inputmode="decimal" autocomplete="off" value="'+num(ln.unitPrice).toFixed(2)+'"></div>'+
      '<div><div class="lbl">Line</div><div class="fixed">'+money(lineTotal)+
        '<div class="tiny '+(flagged?"":"faint")+'" style="'+(flagged?"color:var(--warn)":"")+'">'+
          marginTxt+(flagged ? (marginTxt?" · ":"")+(off>0?"+":"")+money0(off)+" off book" : "")+'</div></div></div>'+
      '<div class="li-acts"><div class="lbl">&nbsp;</div>'+
        '<button class="btn quiet sm" data-f="remove" type="button" aria-label="Remove line" title="Remove">×</button>'+
        (i>0 ? '<button class="btn quiet sm" data-f="up" type="button" aria-label="Move up" title="Move up">↑</button>' : '')+
        (i<state.offer.lines.length-1 ? '<button class="btn quiet sm" data-f="down" type="button" aria-label="Move down" title="Move down">↓</button>' : '')+'</div>'+
    '</div>';
  }).join("") || '<p class="tiny muted">No items yet — add the first line.</p>';

  $("of-lines").querySelectorAll(".li").forEach(function(row){
    var i=Number(row.dataset.i);
    row.querySelectorAll("[data-f]").forEach(function(inp){
      var f=inp.dataset.f;
      if(f==="remove"){ inp.addEventListener("click", function(){ state.offer.lines.splice(i,1); renderComposer(); }); return; }
      if(f==="up" || f==="down"){ inp.addEventListener("click", function(){
        var j = f==="up" ? i-1 : i+1, L=state.offer.lines;
        if(j<0 || j>=L.length) return;
        var x=L[i]; L[i]=L[j]; L[j]=x; renderComposer();
      }); return; }
      if(f==="pair"){ inp.addEventListener("click", function(){ state.offer.lines[i].pairing=true; renderComposer(); }); return; }
      if(f==="unpair"){ inp.addEventListener("click", function(){ var L=state.offer.lines[i]; L.pairing=false; L.base2Id=""; L.touched=false; renderComposer(); }); return; }
      /* Typing the name of a service must not redraw the row under the cursor. */
      if(f==="svcname"){ inp.addEventListener("input", function(){ state.offer.lines[i].name=inp.value; }); return; }
      inp.addEventListener("input", function(){
        var L=state.offer.lines[i];
        if(f==="item"){
          var v=inp.value;
          L.serviceId=""; L.touched=false;
          if(v.indexOf("p:")===0){ L.kind="product"; L.productId=v.slice(2); L.baseId=""; L.coverId=""; }
          else if(v.indexOf("b:")===0){
            L.kind="combo"; L.baseId=v.slice(2); L.productId=""; L.coverId=""; L.base2Id=""; L.pairing=false;
            /* Start from the base's own line when it is a type, otherwise the only type there is. */
            var bb2=baseById(L.baseId), ts=state.coverTypes||[];
            L.coverType = (bb2 && coverTypeByCode(bb2.line)) ? bb2.line : (ts.length===1 ? ts[0].code : "");
          }
          else if(v.indexOf("s:")===0){
            /* A service is charged at its rate, not discounted like the price book. */
            L.kind="service"; L.productId=""; L.baseId=""; L.coverId="";
            var sv = v==="s:custom" ? null : serviceById(v.slice(2));
            if(!sv) L.qty=1;   // "something else" is one charge
            L.serviceId = sv ? sv.id : ""; L.name = sv ? sv.name : ""; L.unit = sv ? sv.unit : "";
            L.unitPrice = sv ? Math.round(num(sv.rate)*(num(state.offer.fxRate)||1)*100)/100 : 0; L.touched=true;
          }
          else { L.kind="product"; L.productId=""; L.baseId=""; L.coverId=""; }
        } else if(f==="ctype"){ L.coverType=inp.value; L.coverId=""; L.touched=false; }
        else if(f==="colour"){ L.coverId=inp.value; }
        else if(f==="base2"){ L.base2Id=inp.value; L.touched=false; }
        else if(f==="price"){ L.touched=true; L.unitPrice=num(inp.value); }
        else if(f==="qty"){ L.qty=num(inp.value); }
        renderComposer();
      });
    });
  });

  var done=state.offer.lines.filter(lineReady);
  var gross=sum(done,function(l){ return num(l.qty)*num(l.unitPrice); });
  var disc=offerDiscountAmount(done, ctx.discount);
  var subtotal=gross-disc;
  var cogs=sum(done,function(l){ return num(l.qty)*lineCost(l); });
  var vat=subtotal*(num(state.settings.vatPct)/100);
  var paid=state.offer.editId ? 0 : valNum("of-paid");
  $("of-totals").innerHTML =
    '<div class="r"><span class="l">Subtotal</span><span class="mono">'+money(gross)+'</span></div>'+
    (disc>0 ? '<div class="r"><span class="l">Discount '+r2(ctx.discount*100)+'%</span><span class="mono">−'+money(disc)+'</span></div>'+
      '<div class="r"><span class="l">After discount</span><span class="mono">'+money(subtotal)+'</span></div>' : '')+
    (vat>0 ? '<div class="r"><span class="l">VAT '+num(state.settings.vatPct)+'%</span><span class="mono">'+money(vat)+'</span></div>' : '')+
    '<div class="r grand"><span class="l">Total</span><span class="v">'+money(subtotal+vat)+'</span></div>'+
    (state.offer.editId ? '' : '<div class="r"><span class="l">Balance after payment now</span><span class="mono">'+money(subtotal+vat-paid)+'</span></div>');
  refreshMilestoneSum();
}
/* ---------- Payment schedule on the offer ---------- */
function offerDiscountAmount(lines, pctOff){
  return sum(lines.filter(function(l){ return l.kind!=="service"; }), function(l){ return num(l.qty)*num(l.unitPrice); }) * pctOff;
}
function offerTotal(){
  var done=state.offer.lines.filter(lineReady), d=Math.min(0.95, Math.max(0, valNum("of-disc")/100));
  return (sum(done,function(l){ return num(l.qty)*num(l.unitPrice); }) - offerDiscountAmount(done, d))*(1+num(state.settings.vatPct)/100);
}
/* Choosing a client brings in their tier and extra discount; it can still be changed by hand. */
function applyClientDiscount(){
  var c=clientById($("of-client").value);
  setDiscount(c && effectiveDiscount(c)>0 ? "client" : "none");
}
/* The discount picker: none, the client's own, any active price tier, or a figure typed in. */
function discountChoices(){
  var c=clientById($("of-client").value), mine=c ? effectiveDiscount(c) : 0, t=c ? tierById(c.tierId) : null;
  var out=[{key:"none", label:"No discount", pct:0}];
  if(mine>0) out.push({key:"client", label:"This client's discount"+(t ? " · "+t.name+(num(c.discountPct)>0?" + extra":"") : ""), pct:mine});
  (state.tiers||[]).filter(function(x){ return x.active && num(x.discountPct)>0; }).forEach(function(x){
    out.push({key:"t:"+x.id, label:x.name+(x.code?" ("+x.code+")":""), pct:num(x.discountPct)});
  });
  out.push({key:"custom", label:"Custom — type the %", pct:null});
  return out;
}
function setDiscount(key, pctValue){
  var list=discountChoices(), hit=list.filter(function(o){ return o.key===key; })[0] || list[list.length-1];
  $("of-disc-pick").innerHTML=list.map(function(o){
    return '<option value="'+esc(o.key)+'">'+esc(o.label)+(o.pct!=null ? ' — '+r2(o.pct*100)+'%' : '')+'</option>'; }).join("");
  $("of-disc-pick").value=hit.key;
  var p = hit.pct!=null ? hit.pct : num(pctValue);
  $("of-disc").value = r2(p*100);
  $("of-disc").readOnly = hit.key!=="custom";
  $("of-disc-note").textContent = hit.key==="custom" ? "" : (p>0 ? "comes off the goods, not the labour" : "");
}
$("of-disc-pick").addEventListener("change", function(){
  setDiscount($("of-disc-pick").value, valNum("of-disc")/100);
  if($("of-disc-pick").value==="custom") $("of-disc").focus();
  renderComposer(); refreshMilestoneSum(); scheduleDraftSave();
});
$("of-disc").addEventListener("input", function(){ renderComposer(); refreshMilestoneSum(); });
/* A stage as a share of the total, and back: 40 → 40% of the total; the amount shows the share. */
function pctOf(amount, total){ return total>0 ? String(Math.round(num(amount)/total*10000)/100) : ""; }
function amountOfPct(p, total){ return Math.round(total*num(p))/100; }
function renderMilestones(){ return withCur(state.offer.currency, renderMilestonesIn); }
function renderMilestonesIn(){
  var box=$("of-milestones"); if(!box) return;
  var ms=state.offer.milestones||[], locked=state.offer.paidStages||[];
  var lockedHtml = locked.map(function(m){
    return '<div class="li" style="grid-template-columns:minmax(0,2fr) 80px 120px 150px 30px">'+
      '<div><div class="lbl">Stage</div><div class="fixed" style="font-family:inherit">'+esc(m.label)+'</div></div>'+
      '<div><div class="lbl">%</div><div class="fixed">'+pctOf(m.amount, offerTotal())+'%</div></div>'+
      '<div><div class="lbl">Amount</div><div class="fixed">'+money(m.amount)+'</div></div>'+
      '<div><div class="lbl">Status</div><div style="padding-top:5px"><span class="pill good">Paid '+fmtDate(m.paidDate)+'</span></div></div><div></div></div>';
  }).join("");
  if(!ms.length && !locked.length){
    box.innerHTML='<p class="tiny muted">No stages — the whole amount is treated as one payment. On a project, set the stages and Today will chase each one as it falls due.</p>';
    return;
  }
  var total=offerTotal(), scheduled=sum(locked,function(m){ return m.amount; })+sum(ms,function(m){ return m.amount; });
  var off=Math.abs(scheduled-total)>0.5;
  box.innerHTML = lockedHtml + ms.map(function(m,i){
    return '<div class="li" data-m="'+i+'" style="grid-template-columns:minmax(0,2fr) 80px 120px 150px 30px">'+
      '<div><div class="lbl">Stage</div><input data-g="label" type="text" value="'+esc(m.label||"")+'" placeholder="Deposit on order"></div>'+
      '<div><div class="lbl">%</div><input data-g="pct" type="number" step="0.01" min="0" max="100" class="mono" value="'+pctOf(m.amount, total)+'"></div>'+
      '<div><div class="lbl">Amount</div><input data-g="amount" type="number" step="0.01" min="0" class="mono" value="'+num(m.amount)+'"></div>'+
      '<div><div class="lbl">Due</div><input data-g="date" type="date" class="mono" value="'+esc(m.dueDate||"")+'"></div>'+
      '<div><div class="lbl">&nbsp;</div><button class="btn quiet sm" data-g="del" type="button" aria-label="Remove stage">×</button></div>'+
    '</div>';
  }).join("") +
  '<p class="tiny" id="of-ms-sum" style="margin-top:10px; color:'+(off?"var(--warn)":"var(--text-3)")+'">'+
    'Scheduled '+money(scheduled)+' of '+money(total)+(off ? ' · '+money(total-scheduled)+' unscheduled' : ' · balanced')+'</p>';

  box.querySelectorAll("[data-m]").forEach(function(row){
    var i=Number(row.dataset.m);
    row.querySelectorAll("[data-g]").forEach(function(inp){
      var g=inp.dataset.g;
      if(g==="del"){ inp.addEventListener("click", function(){ state.offer.milestones.splice(i,1); renderMilestones(); }); return; }
      inp.addEventListener("input", function(){
        var M=state.offer.milestones[i];
        if(g==="label") M.label=inp.value;
        if(g==="amount"){ M.amount=num(inp.value); row.querySelector('[data-g="pct"]').value=pctOf(M.amount, offerTotal()); refreshMilestoneSum(); }
        if(g==="pct"){ M.amount=amountOfPct(inp.value, offerTotal()); row.querySelector('[data-g="amount"]').value=M.amount; refreshMilestoneSum(); }
        if(g==="date") M.dueDate=inp.value;
      });
    });
  });
}
/* Update the "scheduled of total" line without redrawing the inputs being typed in. */
function refreshMilestoneSum(){ return withCur(state.offer.currency, refreshMilestoneSumIn); }
function refreshMilestoneSumIn(){
  var el=$("of-ms-sum"); if(!el) return;
  var total=offerTotal(), scheduled=sum(state.offer.paidStages||[],function(m){ return m.amount; })+sum(state.offer.milestones||[],function(m){ return m.amount; });
  var off=Math.abs(scheduled-total)>0.5;
  el.style.color = off ? "var(--warn)" : "var(--text-3)";
  el.textContent = 'Scheduled '+money(scheduled)+' of '+money(total)+(off ? ' · '+money(total-scheduled)+' unscheduled' : ' · balanced');
}
$("of-ms-standard").addEventListener("click", function(){
  var total=offerTotal()-sum(state.offer.paidStages||[],function(m){ return m.amount; });
  if(total<=0){ toast("Add the items first, then the stages follow the total", true); return; }
  var dep=Math.round(total*0.4*100)/100, mid=Math.round(total*0.5*100)/100;
  state.offer.milestones=[
    {label:"Deposit on order", amount:dep, dueDate:$("of-date").value||todayISO()},
    {label:"On delivery of equipment", amount:mid, dueDate:""},
    {label:"On commissioning and handover", amount:Math.round((total-dep-mid)*100)/100, dueDate:""}
  ];
  renderMilestones();
});
$("of-ms-add").addEventListener("click", function(){
  state.offer.milestones=(state.offer.milestones||[]).concat([{label:"", amount:0, dueDate:""}]);
  renderMilestones();
});

$("of-save").addEventListener("click", function(){
  var ctx=offerCtx();
  if(!ctx.client){ toast("Choose a client first", true); return; }
  /* Rows at 0 stay on purpose: they print as options the client could add. */
  var done=state.offer.lines.filter(lineReady);
  if(!done.some(function(l){ return num(l.qty)>0; })){ toast("Give at least one row a quantity", true); return; }
  var editId=state.offer.editId, rev=state.offer.reviseOf, isOrder=state.offer.mode==="order";
  if(isOrder){
    var noColour=done.filter(function(l){ return l.kind==="combo" && num(l.qty)>0 && !l.coverId; })[0];
    if(noColour){ toast("Choose the cover colour for "+((baseById(noColour.baseId)||{}).name||"each base")+" — a sales order is delivered straight away", true); return; }
  }
  var paid=(editId || rev) ? 0 : valNum("of-paid");
  var total=offerTotal();
  if(paid>total+0.004){ toast("Paid now is more than the offer total of "+money(total,2,ctx.currency), true); return; }
  var data={
    clientId:ctx.client.id, region:ctx.region, dealType:ctx.type, serviceType:ctx.service,
    date:ctx.date, dueDate:val("of-due") || null, notes:val("of-notes"),
    site:val("of-site"), tableTitle:val("of-table-title"), soldBy:val("of-seller"), salutation:val("of-sal")||"none",
    engineer:ctx.type==="Partner" ? (val("of-engineer").trim()||null) : null,
    salesOrder:isOrder, warrantyMonths:val("of-warranty")==="" ? null : valNum("of-warranty"),
    paid:paid, method:val("of-method"), chequeNo:val("of-cq-no")||null, chequeBank:val("of-cq-bank")||null, chequeDue:val("of-cq-due")||null, setId:state.offer.setId||null, projectId:(!editId && !rev && state.offer.projectId) ? Number(state.offer.projectId) : null,
    currency:ctx.currency, fxRate:ctx.rate, discountPct:ctx.discount,
    milestones:(state.offer.milestones||[]).filter(function(m){ return num(m.amount)>0; })
      .map(function(m){ return {label:m.label, amount:num(m.amount), dueDate:m.dueDate||null}; }),
    applyAdvances:(editId || rev) ? [] : (state.offer.advances||[]).map(Number),
    lines:done.map(function(l){
      var base={kind:l.kind, qty:num(l.qty), standardPrice:Math.round(offerStandard(l,ctx)*100)/100, unitPrice:num(l.unitPrice)};
      if(l.kind==="service"){ base.serviceId=l.serviceId||null; base.name=(l.name||"").trim(); base.unit=l.unit||""; }
      else if(l.kind==="combo"){ base.baseId=l.baseId; base.base2Id=l.base2Id||null; base.coverId=l.coverId||null; base.coverType=l.coverType || (coverById(l.coverId)||{}).line || null; } else { base.productId=l.productId; }
      return base;
    })
  };
  var btn=$("of-save"); btn.disabled=true;
  /* The server hands out the reference number, so two people saving at once never collide. */
  api(editId ? "PUT" : "POST", "transactions"+(editId ? "/"+editId : (rev ? "/"+rev.id+"/revise" : "")), data).then(function(res){
    clearDraft();
    markRecent("transactions", res.id || editId);
    return reload().then(function(){
      toast(editId ? "Updated "+res.refNo : (rev ? "Saved as "+res.refNo+" — the earlier version stays until one is confirmed"
        : (isOrder ? (res.complete ? res.refNo+" saved and delivered" : res.refNo+" saved — "+(res.delivered && res.delivered.length ? "delivered what is in stock; " : "")+"the rest waits on To deliver")
        : "Saved as "+res.refNo)));
      closeComposer(); setView("sales");
    });
  }).catch(function(e){ toast(e.message || "Could not save", true); })
    .then(function(){ btn.disabled=false; });
});

/* ============================================================
   18. DOCUMENTS
   ============================================================ */
var docState={t:null, kind:"Quotation", style:"brand"};
/* The cover is dark, so it carries a white copy of the logo, made once in the browser. */
var whiteLogo={src:"", url:""};
function prepareWhiteLogo(){
  var src=state.settings.logo||"";
  if(src===whiteLogo.src) return;
  whiteLogo={src:src, url:""};
  if(!src) return;
  var img=new Image();
  img.onload=function(){
    if(whiteLogo.src!==src) return;
    var c=document.createElement("canvas"); c.width=img.naturalWidth; c.height=img.naturalHeight;
    var g=c.getContext("2d"); g.drawImage(img,0,0); g.globalCompositeOperation="source-in"; g.fillStyle="#FFFFFF"; g.fillRect(0,0,c.width,c.height);
    whiteLogo.url=c.toDataURL("image/png");
  };
  img.src=src;
}
function docPage(inner, cls){ return '<div class="d-page'+(cls?" "+cls:"")+'">'+inner+'</div>'; }
/* Where the items table sits in a document while its pages are worked out. */
var DOC_ITEMS="\u0000ITEMS\u0000";
/* Splits the item rows over A4 pages. build(first, rows, last) gives one page's inside; each page is
   measured at print size (794 × 1123 px) and takes as many rows as fit, the last one the totals too. */
function docPaginate(rows, build, cls){
  var stage=document.createElement("div");
  stage.id="doc"; stage.className="paged"; stage.style.cssText="position:fixed; left:-12000px; top:0; width:794px; visibility:hidden";
  var live=$("doc"); if(live) live.id="doc-measuring";
  document.body.appendChild(stage);
  var fits=function(html){
    stage.innerHTML=docPage(html, cls);
    var pg=stage.firstChild;
    return Math.max(pg.scrollHeight, pg.offsetHeight) <= 1124;
  };
  var pages=[], start=0;
  try{
    while(true){
      var first=pages.length===0, rest=rows.slice(start);
      if(fits(build(first, rest, true)) || (!rest.length)){ pages.push(build(first, rest, true)); break; }
      /* As many rows as fit without the totals; at least one, so a page always moves on. */
      var k=1;
      while(k<rest.length && fits(build(first, rest.slice(0, k+1), false))) k++;
      if(k===rest.length){
        /* Every row fits, but not with the totals: the last rows go over with the totals,
           so the totals never stand on a page alone. */
        var m=rest.length-1;
        if(m<1 || !fits(build(false, rest.slice(m), true))) m=rest.length;
        pages.push(build(first, rest.slice(0, m), false));
        pages.push(build(false, rest.slice(m), true)); break;
      }
      pages.push(build(first, rest.slice(0, k), false)); start+=k;
    }
  } finally {
    document.body.removeChild(stage);
    if(live) live.id="doc";
  }
  return pages;
}
function docBrandBar(s){
  /* The nestify wordmark (without the ®) at the top left of the inside pages. */
  return '<div class="d-bar"><img class="d-word-mark" src="'+BASE+'/assets/img/nestify-logo.svg" alt="nestify">'+
    '<span class="d-bar-r">'+esc(s.tagline||"")+'</span></div>';
}
function docFootBar(s, page, of){
  return '<div class="d-footbar"><span>'+[s.address,s.email,s.phone].filter(Boolean).map(esc).join("  |  ")+'</span><span>Page '+page+' of '+of+'</span></div>';
}
/* Document wording written for dollars ("All prices in USD") follows the deal's currency. */
function curWording(t, text){
  var cur=txCur(t); if(cur==="USD") return text;
  var c=currencyByCode(cur), name=c ? c.name : cur;
  return text.replace(/\bUSD\b/g, cur).replace(/\bUS dollars\b/gi, name);
}
/* "Quotation" always prints the offer as the client agreed it; once returns or extra items have
   changed the deal, "Updated Quotation" prints the lines as they are now (reference with -R). */
function openDoc(t, kind){
  var updated = kind==="Updated Quotation";
  var src = kind==="Quotation" && t.originalLines ? Object.assign({}, t, {lineItems:t.originalLines}) : t;
  var r = withCur(txCur(t), function(){ return openDocIn(src, updated ? "Quotation" : kind, updated); });
  docState.t=t; docState.kind=kind;
  return r;
}
/* Whole amounts print without cents ($90), others with them ($90.50). */
function docMoney(v){ var n=num(v); return money(n, Math.abs(n-Math.round(n))<0.005 ? 0 : 2); }
/* A line's picture: the product's, or for a base + cover the cover's (its colour), else the base's. */
function lineImage(li){ return lineImages(li)[0] || ""; }
/* A base sold with a cover type shows that type's pictures of the base (up to four, side by side). */
function lineImages(li){
  if(li.kind==="service") return [];
  if(li.kind==="combo"){
    var c=coverById(li.coverId), b=baseById(li.baseId), type=li.coverType || (c && c.line);
    var set = b && b.typeImages && type ? (b.typeImages[type]||[]) : [];
    /* Two bases: a picture of each. */
    var b2=baseById(li.base2Id), set2 = b2 && b2.typeImages && type ? (b2.typeImages[type]||[]) : [];
    if(b2 && (set.length || set2.length)) return set.slice(0,2).concat(set2.slice(0,2));
    if(set.length) return set;
    var one=(c&&c.image) || (b&&b.image); return one ? [one] : [];
  }
  var p=productById(li.productId); return p && p.image ? [p.image] : [];
}
function openDocIn(t, kind, updated){
  docState.t=t; docState.kind=kind;
  var s=state.settings;
  var isWarranty = kind==="Warranty Certificate", w = isWarranty ? txWarranty(t) : null;
  var isShip = kind==="Shipment Note";
  var shipDays = isShip ? shipmentDates(t) : [];
  if(isShip && shipDays.indexOf(docState.shipDate)<0) docState.shipDate = shipDays[shipDays.length-1] || todayISO();
  var refMap={"Quotation":t.refNo, "Agreement":agreementRef(t.refNo), "Invoice":invoiceRef(t.refNo),
              "Delivery Note":invoiceRef(t.refNo), "Receipt":invoiceRef(t.refNo), "Warranty Certificate":warrantyRef(t),
              "Shipment Note":shipmentRef(t, docState.shipDate)};
  var dateMap={"Quotation":txDocDate(t), "Agreement":t.agreementDate, "Invoice":t.invoiceDate,
               "Delivery Note":t.deliveredDate||todayISO(), "Receipt":todayISO(), "Warranty Certificate":(w && w.start)||todayISO(),
               "Shipment Note":docState.shipDate};
  if(updated){ refMap.Quotation=t.refNo+"-R"; dateMap.Quotation=todayISO(); }
  var client=clientById(t.clientId)||{};
  var showMoney = kind!=="Delivery Note" && !isWarranty && !isShip;
  var terms = isShip ? "The items listed above were handed over to the client in good order on the date shown."
    : (kind==="Quotation" ? s.termsQuotation : (kind==="Agreement" ? s.termsAgreement : (isWarranty ? s.termsWarranty : s.termsInvoice)));
  terms = curWording(t, String(terms||"").replace("{validity}", num(s.validityDays)));

  var isNote = kind==="Delivery Note";
  /* After the quotation, a line taken off the deal (nothing left, nothing with the client) is not printed. */
  var lines=(t.lineItems||[]).filter(function(li){
    if((isNote || isWarranty) && li.kind==="service") return false;
    /* The certificate covers what the client has received. */
    if(isWarranty) return num(li.deliveredQty)>0;
    /* On the updated quotation a row at 0 is one taken off the deal, unless it was an option on the original. */
    if(updated && num(li.qty)===0){
      var was=(t.originalLines||[]).filter(function(o){ return o.id===li.id; })[0];
      return !!was && num(was.qty)===0;
    }
    return kind==="Quotation" || num(li.qty)>0 || num(li.deliveredQty)>0;
  });
  /* A shipment: only what went out to the client that day (and the covers handed over with it). */
  if(isShip) lines=shipmentLines(t, docState.shipDate);
  /* The same item at the same price prints as one row, however many times it was added. */
  var merged=[], seen={};
  lines.forEach(function(li){
    /* Colours split a base line for the warehouse; the client's papers print it as one row. */
    var key = li.kind==="service" || isShip ? null : (isWarranty ? [li.kind, li.productId||"", li.baseId||"", li.base2Id||""].join("|")
      : [li.kind, li.productId||"", li.baseId||"", li.base2Id||"", isNote ? (li.coverId||"") : (li.coverType || (coverById(li.coverId)||{}).line || li.coverId || ""), r2(li.unitPrice)].join("|"));
    if(key && seen[key]){ seen[key].qty=num(seen[key].qty)+num(li.qty); seen[key].deliveredQty=num(seen[key].deliveredQty)+num(li.deliveredQty); return; }
    var copy=Object.assign({}, li); merged.push(copy); if(key) seen[key]=copy;
  });
  lines=merged;
  /* The Image column only appears when at least one line has a picture. */
  var withPics = lines.some(function(li){ return !!lineImage(li); });
  var code=txCur(t);
  var cols = (isShip ? 5 : (isWarranty ? 4 : 5))+(withPics?1:0);
  var title = t.tableTitle ? '<tr class="d-ttl"><th colspan="'+cols+'">'+esc(t.tableTitle)+'</th></tr>' : '';
  var head = '<tr><th class="c">Item</th><th>Description</th>'+(withPics?'<th class="c">Image</th>':'')+
    (isShip ? '<th class="c">Ordered</th><th class="c">Delivered</th><th class="c">Still to come</th>' : isNote ? '<th class="c">Ordered</th><th class="c">Delivered</th><th class="c">Still to come</th>'
      : (isWarranty ? '<th class="c">Quantity</th><th class="c">Covered until</th>'
      : '<th class="c">Quantity</th><th class="c">Unit Price ('+esc(code)+')</th><th class="c">Amount ('+esc(code)+')</th>'))+'</tr>';
  var rowList=lines.map(function(li, i){
    var pic = withPics ? '<td class="c pic">'+lineImages(li).map(function(u){ return '<img src="'+esc(u)+'" alt="">'; }).join("")+'</td>' : '';
    /* The warehouse needs the colour on the delivery note; the client's papers show the base's name. */
    var shown = li.name + (isNote && li.kind==="combo" && coverById(li.coverId) ? " · "+coverById(li.coverId).name : "");
    var start = '<td class="c">'+(i+1)+'</td><td>'+esc(shown)+'</td>'+pic;
    /* This shipment: how many were ordered, how many went out now, and what is still to come. */
    if(isShip) return '<tr>'+start+'<td class="c">'+(li.ordered==null ? '—' : li.ordered)+'</td><td class="c">'+num(li.qty)+'</td><td class="c">'+(li.left==null ? '—' : (li.left||'—'))+'</td></tr>';
    if(isNote) return '<tr>'+start+'<td class="c">'+num(li.qty)+'</td><td class="c">'+num(li.deliveredQty)+'</td><td class="c">'+(lineLeft(li)||"—")+'</td></tr>';
    if(isWarranty) return '<tr>'+start+'<td class="c">'+num(li.deliveredQty)+'</td><td class="c">'+(w.until ? fmtDate(w.until) : "—")+'</td></tr>';
    if(num(li.qty)===0) return '<tr class="opt">'+start+'<td class="c">optional</td><td class="c">'+docMoney(li.unitPrice)+'</td><td class="c">—</td></tr>';
    /* "Something else" (a service typed in) is one charge: no quantity printed. */
    var oneCharge = li.kind==="service" && !li.serviceId;
    return '<tr>'+start+'<td class="c">'+(oneCharge ? '' : num(li.qty)+(li.unit ? ' '+esc(li.unit) : ''))+'</td>'+
      '<td class="c">'+docMoney(li.unitPrice)+'</td><td class="c">'+docMoney(num(li.qty)*num(li.unitPrice))+'</td></tr>';
  });

  var pays=normalizedPayments(t);
  var vat=num(t.vatPct)>0, disc=txDiscount(t)>0.004;
  var totRow=function(label, value, strong){ return '<tr'+(strong?' class="g"':'')+'><td>'+label+'</td><td class="c">'+value+'</td></tr>'; };
  var totals = showMoney ?
    '<table class="d-tot2"><tbody>'+
      totRow("Total Qtys", sum(lines.filter(function(li){ return li.kind!=="service"; }), function(li){ return li.qty; }))+
      /* Total Price is the lines as listed; a discount is shown under it with what is left to pay. */
      totRow("Total Price ("+esc(code)+") (Excl. VAT)", docMoney(txSubtotal(t)), !disc && !vat)+
      (disc ? totRow("Total price discount "+r2(num(t.discountPct)*100)+" %", docMoney(txNet(t)), !vat) : '')+
      (vat ? totRow("VAT "+num(t.vatPct)+"%", docMoney(txVat(t)))+
          totRow((kind==="Receipt"?"Invoice total":"Total Price")+" ("+esc(code)+") (Incl. VAT)", docMoney(txTotal(t)), true) : '')+
      (kind!=="Quotation" ? totRow("Paid to date", docMoney(txPaid(t)))+totRow("Balance due", docMoney(txBalance(t)), true) : '')+
    '</tbody></table>' : '';

  var sheet =
    '<div class="d-top">'+
      /* The certificate carries the registered nestify wordmark. */
      '<div class="d-mark">'+(isWarranty ? '<img class="d-cert-mark" src="'+BASE+'/assets/img/nestify-mark.svg" alt="nestify">'
        : (s.logo ? '<img class="d-logo-big" src="'+esc(s.logo)+'" alt="'+esc(s.name||"")+'">' : '<img class="d-main-logo" src="'+BASE+'/assets/img/nestify-logo.svg" alt="nestify">'))+
        '<span>'+esc(s.tagline||"")+'</span></div>'+
      '<div class="d-kind"><div class="k">'+esc(updated ? "Updated quotation" : kind)+'</div><div class="r">'+esc(refMap[kind])+'</div>'+
        '<div class="dt">'+fmtDate(dateMap[kind]||todayISO())+'</div></div>'+
    '</div>'+
    (isWarranty ?
    /* The certificate: who it is for, which offer, and the period it covers. */
    '<div class="d-meta">'+
      '<div><div class="k">Issued to</div><div class="v">'+esc(clientAddress(t))+(client.phone?'<br>'+esc(client.phone):"")+'</div></div>'+
      '<div><div class="k">'+(t.site ? "Site" : "Region")+'</div><div class="v">'+esc(t.site||t.region||"")+'</div></div>'+
      '<div><div class="k">Offer</div><div class="v">'+esc(rootRefOf(t))+'</div></div>'+
      '<div><div class="k">Warranty period</div><div class="v">'+(w.months ? w.months+' months' : 'None')+'</div></div>'+
    '</div>'+
    '<div class="d-warranty"><div><span>Covered from</span><b>'+(w.start ? fmtDate(w.start) : "—")+'</b></div>'+
      '<div><span>Covered until</span><b>'+(w.until ? fmtDate(w.until) : "—")+'</b></div></div>' :
    '<div class="d-meta">'+
      '<div><div class="k">Prepared for</div><div class="v">'+esc(clientAddress(t))+(t.engineer ? '<br>Responsible engineer: '+esc(t.engineer) : '')+(client.phone?'<br>'+esc(client.phone):"")+'</div></div>'+
      '<div><div class="k">'+(t.site ? "Site" : "Region")+'</div><div class="v">'+esc(t.site||t.region||"")+'</div></div>'+
      '<div><div class="k">Scope</div><div class="v">'+esc(t.serviceType==="With Programming"?"Supply and programming":"Supply only")+'</div></div>'+
      '<div><div class="k">'+(kind==="Quotation"?"Valid until":"Reference")+'</div><div class="v">'+
        (kind==="Quotation" ? fmtDate(addDays(txDocDate(t), num(s.validityDays))) : esc(t.refNo))+'</div></div>'+
    '</div>')+
    DOC_ITEMS+
    (isNote ? stillDueHtml(t) : '')+
    (isNote ? coversNoteHtml(t) : '')+
    (isNote ? deliveryLogHtml(t, true) : '')+
    totals+
    ((kind==="Agreement" || kind==="Invoice") && (t.milestones||[]).length ?
      '<table style="margin-top:24px"><thead><tr><th>Payment stage</th><th>Due</th><th class="num">Amount</th></tr></thead><tbody>'+
      t.milestones.map(function(m){
        return '<tr><td>'+esc(m.label)+(m.paid ? ' — received' : '')+'</td><td>'+(m.dueDate ? fmtDate(m.dueDate) : "on agreement")+'</td><td class="num">'+money(m.amount)+'</td></tr>';
      }).join("")+'</tbody></table>' : '')+
    (kind==="Receipt" && pays.length ?
      '<table style="margin-top:22px"><thead><tr><th>Received on</th><th>Method</th><th class="num">Amount</th></tr></thead><tbody>'+
      pays.map(function(p){ return '<tr><td>'+fmtDate(p.date)+'</td><td>'+esc(p.method||"")+'</td><td class="num">'+money(p.amount)+'</td></tr>'; }).join("")+
      '</tbody></table>' : '')+
    /* The spacer takes whatever room the page has left, so the terms sit low on the page. */
    '<div class="d-spacer"></div>'+
    (terms ? '<div class="d-note">'+esc(terms)+'</div>' : '')+
    (kind==="Agreement" || kind==="Delivery Note" || isWarranty || isShip ?
      '<div class="d-sign"><div>Client signature</div><div>For '+esc(s.name||"nestify")+'</div></div>' : '')+
    '<div class="d-foot"><span>'+[s.phone,s.email,s.website].filter(Boolean).map(esc).join("  ·  ")+'</span><span>'+esc(s.address||"")+'</span></div>';

  /* The items table, with the rows given; a page that carries no rows has no table. */
  var itemsTable=function(list){ return list.length ? '<table class="d-items"><thead>'+title+head+'</thead><tbody>'+list.join("")+'</tbody></table>' : ''; };
  var sheetParts=sheet.split(DOC_ITEMS), sheetTop=sheetParts[0], sheetAfter=sheetParts[1];

  /* Full quotation: cover, opening page, the offer, back page. Every other document is one sheet. */
  var brand = docState.style==="brand" && kind==="Quotation";
  if(!brand){
    /* A long list runs onto more sheets: the heading on the first, the table header on each, the totals on the last. */
    var plain=docPaginate(rowList, function(first, list, last){
      return (first ? sheetTop : '<div class="d-cont">'+esc(kind)+' '+esc(refMap[kind])+' · continued</div>')+itemsTable(list)+(last ? sheetAfter : '');
    }, "");
    $("doc").innerHTML = plain.map(function(h){ return docPage(h); }).join("");
  } else {
    var bullets=curWording(t, String(s.offerNotes||"")).split("\n").map(function(x){ return x.trim(); }).filter(Boolean);
    /* The first and last pages carry the registered nestify wordmark, at the size the name had there. */
    var logoOrName = function(){ return '<img class="d-wordmark" src="'+BASE+'/assets/img/nestify-mark.svg" alt="nestify">'; };
    /* A white cover: who it is for at the top, the logo in the middle, the welcome line at the foot. */
    var cover =
      '<div class="d-cover">'+
        '<div class="d-cover-top"><div><div>Subject: Price Offer</div><div>To: '+esc(clientAddress(t))+'</div>'+
          (t.engineer ? '<div>Responsible engineer: '+esc(t.engineer)+'</div>' : '')+(t.site ? '<div>Project: '+esc(t.site)+'</div>' : '')+'<div>Date Issued: '+fmtDate(dateMap[kind]||todayISO())+'</div></div>'+
          '<div class="r">Offer No.: '+esc(refMap[kind])+'</div></div>'+
        '<div class="d-cover-mid">'+logoOrName(true)+'<div class="d-cover-tag">Price Offer</div></div>'+
        '<div class="d-cover-foot">'+esc(s.coverNote||"")+'</div>'+
      '</div>';
    var notes = docBrandBar(s)+'<div class="d-body d-opening">'+
        (s.introText ? '<p class="d-intro">'+esc(s.introText)+'</p>' : '')+
        (bullets.length ? '<ul class="d-bullets">'+bullets.map(function(b){ return '<li>'+esc(b)+'</li>'; }).join("")+'</ul>' : '')+
        /* The company's own picture, or the smart-home protocols picture that ships with the app. */
        '<div class="d-opening-pic"><img src="'+esc(s.hero || (BASE+"/assets/img/opening.png"))+'" alt=""></div>'+
      '</div>'+docFootBar(s, 2, 4);
    var back = '<div class="d-back">'+logoOrName(true)+'<div class="d-back-tag">'+esc(s.tagline||"")+'</div></div>';
    /* The offer runs onto as many pages as its items need, each with the same header and footer. */
    var offerPages=docPaginate(rowList, function(first, list, last){
      return docBrandBar(s)+'<div class="d-body">'+(first ? sheetTop : '')+itemsTable(list)+(last ? sheetAfter : '')+'</div>'+docFootBar(s, "{P}", "{N}");
    }, "d-page-bar");
    var of=offerPages.length+3;
    $("doc").innerHTML = docPage(cover, "d-page-full") + docPage(notes.replace("Page 2 of 4", "Page 2 of "+of), "d-page-bar") +
      offerPages.map(function(h, i){ return docPage(h.replace("Page {P} of {N}", "Page "+(i+3)+" of "+of), "d-page-bar"); }).join("") +
      docPage(back, "d-page-full");
  }

  $("doc-title").textContent = (updated ? "Updated quotation" : kind) + " · " + refMap[kind];
  $("doc-style").hidden = kind!=="Quotation";
  /* A shipment note is for one day: choose which. */
  $("doc-ship").hidden = !isShip || shipDays.length<2;
  if(isShip) $("doc-ship").innerHTML = shipDays.map(function(d, i){ return '<option value="'+d+'"'+(d===docState.shipDate?" selected":"")+'>Shipment '+(i+1)+' · '+fmtDate(d)+'</option>'; }).join("");
  $("doc-style").querySelectorAll("button").forEach(function(b){ b.setAttribute("aria-pressed", String(b.dataset.t===docState.style)); });
  $("doc-overlay").hidden=false;
  if(typeof refreshLocalBtn==="function") refreshLocalBtn();
}
wireSegmented("doc-style", function(v){ docState.style=v; if(docState.t) openDoc(docState.t, docState.kind); });
$("doc-ship").addEventListener("change", function(){ docState.shipDate=this.value; if(docState.t) openDoc(byId(state.transactions, docState.t.id)||docState.t, "Shipment Note"); });
function addDays(iso, n){
  var d=parseISO(iso)||new Date();
  d.setDate(d.getDate()+n);
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
$("doc-close").addEventListener("click", function(){ leaveDocFull(); $("doc-overlay").hidden=true; });
/* Full-screen preview: the browser's own full screen where it allows it, the whole window otherwise. */
function leaveDocFull(){
  $("doc-overlay").classList.remove("doc-full"); $("doc-full").textContent="Full screen";
  if(document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function(){});
}
$("doc-full").addEventListener("click", function(){
  if($("doc-overlay").classList.contains("doc-full")) return leaveDocFull();
  $("doc-overlay").classList.add("doc-full"); $("doc-full").textContent="Exit full screen";
  var el=$("doc-overlay");
  if(el.requestFullscreen) el.requestFullscreen().catch(function(){});
});
/* Leaving the browser's full screen (Esc) leaves the preview too. */
document.addEventListener("fullscreenchange", function(){
  if(!document.fullscreenElement && $("doc-overlay").classList.contains("doc-full")) leaveDocFull();
});
/* The browser names a printed PDF after the page title, so the title takes the file name while printing. */
/* Print sends the very PDF that Download PDF saves, so the paper matches the file exactly and
   the browser adds nothing of its own (no date, title, address or page numbers). */
$("doc-print").addEventListener("click", function(){
  var btn=this; if(btn.disabled) return;
  var label=btn.textContent; btn.disabled=true; btn.textContent="Preparing…";
  var done=function(){ btn.disabled=false; btn.textContent=label; };
  ensurePdfLibs().then(docToPdf).then(function(pdf){
    var url=URL.createObjectURL(pdf.output("blob"));
    var old=$("print-frame"); if(old) old.remove();
    var f=document.createElement("iframe");
    f.id="print-frame"; f.title=docBaseName();
    f.style.cssText="position:fixed; right:0; bottom:0; width:1px; height:1px; border:0; opacity:0";
    var started=false;
    f.onload=function(){
      setTimeout(function(){
        started=true;
        try{ f.contentWindow.focus(); f.contentWindow.print(); }
        catch(e){ window.open(url, "_blank"); } /* a browser that will not print from a frame opens the PDF instead */
        done();
      }, 300);
    };
    /* A browser that cannot show a PDF inside the page never loads the frame: open the PDF to print from there. */
    setTimeout(function(){ if(!started){ started=true; done(); window.open(url, "_blank"); } }, 5000);
    f.src=url; document.body.appendChild(f);
  }).catch(function(){
    /* Without the PDF tool, the page itself is printed (with no browser margins, so no headers either). */
    var keep=document.title; document.title=docBaseName();
    window.print(); setTimeout(function(){ document.title=keep; }, 1000); done();
  });
});

/* ---------- Download PDF: the document drawn at A4 width and saved as a file ----------
   html2canvas + jsPDF (both MIT) ship with the app, so this works offline too. */
var pdfLibs=null;
function loadVendor(file){
  return new Promise(function(ok, fail){
    var sc=document.createElement("script");
    sc.src=BASE+"/assets/vendor/"+file;
    sc.onload=function(){ ok(); }; sc.onerror=function(){ fail(new Error("Could not load the PDF tool")); };
    document.head.appendChild(sc);
  });
}
function ensurePdfLibs(){
  if(window.html2canvas && window.jspdf) return Promise.resolve();
  if(!pdfLibs) pdfLibs=loadVendor("html2canvas.min.js").then(function(){ return loadVendor("jspdf.umd.min.js"); })
    .catch(function(e){ pdfLibs=null; throw e; });
  return pdfLibs;
}
function docToPdf(){
  /* Drawn off-screen at A4 width (794px) so the PDF never picks up the panel's
     scrollbar or cropped height; a long document runs onto further pages. */
  var stage=document.createElement("div");
  stage.id="doc"; stage.className="paged"; stage.style.cssText="position:fixed; left:-12000px; top:0; width:794px; background:#FFFFFF";
  stage.innerHTML=$("doc").innerHTML;
  $("doc").id="doc-live";
  document.body.appendChild(stage);
  var cleanup=function(){ if(stage.parentNode) stage.parentNode.removeChild(stage); var live=$("doc-live"); if(live) live.id="doc"; };
  var pages=[].slice.call(stage.querySelectorAll(".d-page"));
  var pdf=new window.jspdf.jsPDF({unit:"pt", format:"a4", orientation:"portrait"});
  var pw=pdf.internal.pageSize.getWidth(), ph=pdf.internal.pageSize.getHeight(), first=true;
  /* Each page of the document becomes a PDF page; only one that really runs long is split. */
  var shoot=function(i){
    if(i>=pages.length) return Promise.resolve(pdf);
    return window.html2canvas(pages[i], {scale:2, backgroundColor:"#FFFFFF", width:794, windowWidth:794, logging:false, useCORS:true}).then(function(canvas){
      if(!first) pdf.addPage(); first=false;
      var img=canvas.toDataURL("image/jpeg", 0.94), ih=canvas.height*pw/canvas.width, y=0;
      pdf.addImage(img, "JPEG", 0, 0, pw, ih);
      for(var left=ih-ph; left>1; left-=ph){ y-=ph; pdf.addPage(); pdf.addImage(img, "JPEG", 0, y, pw, ih); }
      return shoot(i+1);
    });
  };
  return shoot(0).then(function(r){ cleanup(); return r; }, function(e){ cleanup(); throw e; });
}
/* "Mr. Ahmad Luhaidi -NEST-2611WD04": how the client is addressed, then the document's number. */
function docBaseName(){
  var t=docState.t, kind=docState.kind;
  if(!t) return "Document";
  var ref={"Quotation":t.refNo, "Updated Quotation":t.refNo+"-R", "Agreement":agreementRef(t.refNo), "Invoice":invoiceRef(t.refNo),
           "Delivery Note":invoiceRef(t.refNo), "Receipt":invoiceRef(t.refNo), "Warranty Certificate":warrantyRef(t),
           "Shipment Note":shipmentRef(t, docState.shipDate)}[kind] || t.refNo;
  var name=clientAddress(t)+" -NEST-"+ref+(kind && kind!=="Quotation" && kind!=="Updated Quotation" ? " "+kind : "");
  /* Arabic names stay; only characters a file name cannot hold are dropped. */
  return name.replace(/[\\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "Document";
}
function docFileName(){ return docBaseName()+".pdf"; }
/* How a deal addresses its client: the title chosen on the offer, else the client's own. */
function txSalutation(t){
  if(t && t.salutation) return t.salutation==="none" ? "" : t.salutation;
  var c=t ? clientById(t.clientId) : null;
  return (c && c.salutation) || "";
}
function clientAddress(t){
  var c=clientById(t.clientId)||{}, sal=txSalutation(t);
  return ((sal ? sal+" " : "")+(t.clientName||c.name||"")).trim();
}
/* ============================================================
   WHATSAPP: a ready message to the client, opened in WhatsApp with one click
   ============================================================ */
/* The client's number as WhatsApp wants it: 0599… becomes 970599… (972 for the 48 region). */
function waNumber(c, t){
  var d=String((c && c.phone)||"").replace(/[^\d+]/g,"").replace(/^\+/,"").replace(/^00/,"");
  if(!d) return "";
  if(/^(970|972)/.test(d)) return d;
  var region=(t && t.region) || (c && c.region);
  if(d.charAt(0)==="0") return (region==="48 Region" ? "972" : "970")+d.slice(1);
  return d;
}
/* How the message speaks to the client: a man, a woman, or a company. */
function waVoice(c){
  var sal=(c && c.salutation)||"", name=(c && c.name)||"";
  if(sal==="Mrs." || sal==="Ms.") return {hi:"مرحبا أستاذة "+name, be:"تكوني", look:"ألقي", you:"يعطيكي", remind:"نذكّرك", yours:"بضاعتك", tell:"خبّرينا", suits:"بناسبك"};
  if(sal==="Mr.") return {hi:"مرحبا أستاذ "+name, be:"تكون", look:"ألقِ", you:"يعطيك", remind:"نذكّرك", yours:"بضاعتك", tell:"خبّرنا", suits:"بناسبك"};
  return {hi:"مرحبا "+name, be:"تكونوا", look:"ألقوا", you:"يعطيكم", remind:"نذكّركم", yours:"بضاعتكم", tell:"خبّرونا", suits:"بناسبكم"};
}
/* The next payment the client owes on a deal: the first open stage, else the balance. */
function nextDue(t){
  var ms=(t.milestones||[]).filter(function(m){ return !m.paid; });
  if(ms.length) return {label:ms[0].label, amount:num(ms[0].amount), due:ms[0].dueDate};
  var bal=txBalance(t);
  return bal>0.004 ? {label:"", amount:bal, due:t.dueDate} : null;
}
function waMessage(kind, c, t){
  var v=waVoice(t ? Object.assign({}, c, {salutation:txSalutation(t)}) : c), co=(state.settings.name||"nestify"), intro=v.hi+"،\nمعك شركة "+co+" للأنظمة الذكية.. إن شاء الله "+v.be+" بخير.";
  var thanks="\n"+v.you.replace("يعطي","ويعطي")+" ألف عافية يا رب";
  if(kind==="quote") return intro+"\nهاد عرض السعر برقم "+rootRefOf(t)+(t.site ? " ("+t.site+")" : "")+".\n"+v.look+" نظرة عليه، وأي استفسار إحنا جاهزين."+thanks;
  if(kind==="reminder"){
    var n=nextDue(t);
    return intro+"\nحابين "+v.remind+" بدفعة"+(n && n.label ? " "+n.label : "")+" بقيمة "+(n ? inCur(t, n.amount) : "")+
      " على عرض رقم "+rootRefOf(t)+(n && n.due ? "، المستحقة بتاريخ "+fmtDate(n.due) : "")+".\nوأي استفسار إحنا جاهزين."+thanks;
  }
  if(kind==="ready") return intro+"\n"+v.yours+" من عرض رقم "+rootRefOf(t)+" جاهزة للتسليم.\n"+v.tell+" أي وقت "+v.suits+" نوصلها."+thanks;
  return intro+thanks;
}
/* Choose the message, read it (and change it), then open WhatsApp; a quotation's PDF is saved too, to drop into the chat. */
function whatsappForm(c, t, kind){
  if(!c){ toast("This deal has no contact", true); return; }
  var num0=waNumber(c, t);
  var deals=sortBy(state.transactions.filter(function(x){ return x.clientId===c.id && isLive(x) && !isSuperseded(x); }), function(x){ return x.createdAt||""; }, true);
  t = t || deals[0] || null;
  kind = kind || (t ? (t.status==="Quotation" ? "quote" : (txBalance(t)>0.004 && isAgreed(t) ? "reminder" : (t.status==="Invoiced" ? "ready" : "hello"))) : "hello");
  openForm("WhatsApp · "+c.name, [
    {fields:[{id:"wa-phone", label:"WhatsApp number", value:num0, placeholder:"970599123456"},
             deals.length ? {id:"wa-deal", label:"About", type:"select", value:t ? t.id : "", options:deals.map(function(x){ return {value:x.id, label:rootRefOf(x)+" · "+x.status+(x.site ? " · "+x.site : "")}; })} : null]},
    {fields:[{id:"wa-kind", label:"Message", type:"select", value:kind, options:[
      {value:"quote", label:"The price offer"}, {value:"reminder", label:"Payment reminder"}, {value:"ready", label:"Ready for delivery"}, {value:"hello", label:"Just a greeting"}]}]},
    {html:'<div class="field"><label for="wa-text">The message (you can change it)</label><textarea id="wa-text" dir="rtl" style="min-height:170px; font-size:14.5px; line-height:1.7"></textarea></div>'},
    {html:'<label id="wa-pdf-wrap" style="display:flex; gap:8px; align-items:center; text-transform:none; letter-spacing:0"><input type="checkbox" id="wa-pdf" style="width:auto" checked> Save the quotation PDF too, to drop into the chat</label>'},
    {note:"WhatsApp opens with the message ready; press send there. A file cannot travel inside a WhatsApp link, so the PDF is saved on this computer for you to attach."}
  ].filter(Boolean), function(){
    var phone=val("wa-phone").replace(/[^\d]/g,"");
    if(!phone){ toast("Add the client's WhatsApp number", true); return false; }
    var text=$("wa-text").value.trim();
    window.open("https://wa.me/"+phone+"?text="+encodeURIComponent(text), "_blank", "noopener");
    var deal=byId(state.transactions, val("wa-deal"));
    if(val("wa-kind")==="quote" && $("wa-pdf").checked && deal){
      openDoc(deal, "Quotation");
      setTimeout(function(){
        ensurePdfLibs().then(docToPdf).then(function(pdf){ pdf.save(docFileName()); keepDocCopy(pdf); toast("PDF saved — drop it into the WhatsApp chat"); })
          .catch(function(e){ toast(e.message || "Could not build the PDF", true); });
      }, 700);
    }
  });
  $("form-save").textContent="Open WhatsApp";
  var fill=function(){
    var deal=byId(state.transactions, val("wa-deal")), k=val("wa-kind");
    $("wa-text").value = waMessage(deal ? k : "hello", c, deal);
    $("wa-pdf-wrap").hidden = !(k==="quote" && deal);
  };
  ["wa-deal","wa-kind"].forEach(function(id){ if($(id)) $(id).addEventListener("change", fill); });
  fill();
  if(!num0) toast("No phone number on "+c.name+" — type it in", true);
}

/* ------------------------------------------------------------
   Folders on THIS computer: once a folder is chosen here (Chrome or Edge),
   each PDF goes into <that folder>/<client>/<file>.pdf instead of Downloads.
   The browser allows it on the main computer (127.0.0.1) and, on the other
   computers, once the system's address is marked as secure in the browser.
   ------------------------------------------------------------ */
var localDocs={ok: typeof window.showDirectoryPicker==="function"};
function localDb(){
  return new Promise(function(res, rej){
    var rq=indexedDB.open("nestify-local", 1);
    rq.onupgradeneeded=function(){ rq.result.createObjectStore("handles"); };
    rq.onsuccess=function(){ res(rq.result); }; rq.onerror=function(){ rej(rq.error); };
  });
}
function localDirGet(){
  if(!localDocs.ok) return Promise.resolve(null);
  return localDb().then(function(db){ return new Promise(function(res){
    var rq=db.transaction("handles").objectStore("handles").get("docs");
    rq.onsuccess=function(){ res(rq.result||null); }; rq.onerror=function(){ res(null); };
  }); }).catch(function(){ return null; });
}
function localDirSet(h){
  return localDb().then(function(db){ return new Promise(function(res){
    var tx=db.transaction("handles", "readwrite"); if(h) tx.objectStore("handles").put(h, "docs"); else tx.objectStore("handles").delete("docs");
    tx.oncomplete=function(){ res(); }; tx.onerror=function(){ res(); };
  }); }).catch(function(){});
}
/* Called straight from the click, so the browser may ask for permission. */
function localDirReady(){
  return localDirGet().then(function(h){
    if(!h) return null;
    return h.queryPermission({mode:"readwrite"}).then(function(p){
      return p==="granted" ? p : h.requestPermission({mode:"readwrite"});
    }).then(function(p){ return p==="granted" ? h : null; }).catch(function(){ return null; });
  });
}
function localDirWrite(h, pdf){
  var t=docState.t, folder=String((t && t.clientName)||"Client").replace(/[\\\/:*?"<>|\x00-\x1F]+/g, " ").replace(/\s+/g," ").trim().replace(/^[. ]+|[. ]+$/g, "") || "Client";
  return h.getDirectoryHandle(folder, {create:true}).then(function(d){ return d.getFileHandle(docFileName(), {create:true}); })
    .then(function(f){ return f.createWritable(); })
    .then(function(w){ return w.write(pdf.output("blob")).then(function(){ return w.close(); }); })
    .then(function(){ return h.name+" › "+folder; });
}
function refreshLocalBtn(){
  var b=$("doc-local"); if(!b) return;
  b.hidden=!localDocs.ok;
  if(localDocs.ok) localDirGet().then(function(h){ b.textContent = h ? "This computer: "+h.name : "Folder on this computer…"; });
}
$("doc-local").addEventListener("click", function(){
  localDirGet().then(function(h){
    if(h && !window.confirm("PDFs from this computer go into \""+h.name+"\", a folder per client.\n\nOK: choose another folder. Cancel: keep this one.")) return;
    return window.showDirectoryPicker({id:"nestify-docs", mode:"readwrite", startIn:"documents"}).then(function(dir){
      return localDirSet(dir).then(function(){ refreshLocalBtn(); toast("PDFs from this computer will go into "+dir.name+", a folder per client"); });
    }).catch(function(e){ if(e && e.name!=="AbortError") toast(e.message||"Could not use that folder", true); });
  });
});
refreshLocalBtn();

/* A downloaded document is also kept on the main computer: Price offers › the client › the file. */
function keepDocCopy(pdf){
  var t=docState.t; if(!t) return Promise.resolve(null);
  return api("POST", "documents", {transactionId:Number(t.id), fileName:docFileName(), pdf:pdf.output("datauristring")})
    .then(function(res){ return res; }, function(e){ toast("Downloaded, but not kept in the client's folder: "+(e.message||"error"), true); return null; });
}
function keptMsg(res){
  if(!res || !res.folder) return "PDF saved";
  var parts=String(res.folder).split(/[\\\/]/).filter(Boolean);
  return "PDF saved, and kept in "+parts.slice(-2).join(" › ");
}
$("doc-pdf").addEventListener("click", function(){
  var btn=this; if(btn.disabled) return;
  var label=btn.textContent; btn.disabled=true; btn.textContent="Preparing…";
  var local=localDirReady();   // asked now, while the click still counts
  ensurePdfLibs().then(docToPdf).then(function(pdf){
    return local.then(function(h){
      /* A folder chosen on this computer takes the file; otherwise it downloads as usual. */
      var here = h ? localDirWrite(h, pdf).catch(function(e){ toast("Could not write in the folder on this computer — downloading instead", true); pdf.save(docFileName()); return null; })
        : Promise.resolve(pdf.save(docFileName())).then(function(){ return null; });
      return here.then(function(where){
        return keepDocCopy(pdf).then(function(res){ toast(where ? "PDF saved in "+where : keptMsg(res)); });
      });
    });
  })
    .catch(function(e){ toast(e.message || "Could not build the PDF — please try again", true); })
    .then(function(){ btn.disabled=false; btn.textContent=label; });
});

/* ============================================================
   19. INVENTORY
   ============================================================ */
function stockPill(kind, item){
  var avail=availableOf(kind,item), inc=incomingFor(kind,item.id);
  if(avail<0) return '<span class="pill bad">Short '+(-avail)+(inc>0 ? ' · '+inc+' coming' : '')+'</span>';
  if(avail<=0) return '<span class="pill bad">Out</span>';
  if(isLow(kind,item)) return inc>0 ? '<span class="pill info">Restocking</span>' : '<span class="pill warn">Reorder</span>';
  return '<span class="pill good">Healthy</span>';
}
function renderCoverTypes(){
  var all=state.coverTypes||[], rows=all.filter(function(ct){ return matchesQ(invF.ctypes.q,[ct.code,ct.name]); });
  filterCount("ctypes", rows.length, all.length);
  $("inv-ctypes").innerHTML = rows.length ? rows.map(function(ct){
    var n=state.covers.filter(function(c){ return c.line===ct.code; }).length;
    return '<tr class="'+(can("inventory",2)?"clickable":"")+'" data-ct="'+ct.id+'"><td class="mono strong">'+esc(ct.code)+'</td><td>'+esc(ct.name||"")+'</td>'+
      '<td class="num">+'+usd(ct.addOnEndUser)+'</td><td class="num">+'+usd(ct.addOnDealer)+'</td><td class="num">'+n+'</td></tr>';
  }).join("") : emptyRow(5, all.length ? "Nothing matches the search." : "No cover types yet — add Q, S… to offer a base by type.");
  if(can("inventory",2)) $("inv-ctypes").querySelectorAll("[data-ct]").forEach(function(r){
    r.addEventListener("click", function(){ editCoverType(byId(state.coverTypes, r.dataset.ct)); });
  });
}
function editCoverType(ct){
  var isNew=!ct, d=ct||{code:"", name:"", addOnEndUser:0, addOnDealer:0};
  openForm((isNew?"Add":"Edit")+" cover type", [
    {fields:[{id:"ct-code", label:"Type (as on the covers' line)", value:d.code, placeholder:"Q"},
             {id:"ct-name", label:"Name (for the team)", value:d.name, placeholder:"Curved tempered glass"}]},
    {fields:[{id:"ct-eu", label:"Added to the base for an end user ($)", type:"number", step:"0.01", min:0, value:num(d.addOnEndUser)},
             {id:"ct-dl", label:"Added to the base for a dealer ($)", type:"number", step:"0.01", min:0, value:num(d.addOnDealer)}]},
    {note:"Covers belong to a type through their Line (a cover on line Q is a Q cover). The client never sees the type: the offer shows the base's name and its price."}
  ], function(){
    var code=val("ct-code").toUpperCase();
    if(!code){ toast("Give the type a short code, like Q", true); return false; }
    save("cover_types", isNew?null:ct.id, {code:code, name:val("ct-name"), addOnEndUser:valNum("ct-eu"), addOnDealer:valNum("ct-dl")},
      function(){ toast("Cover type saved"); });
  }, isNew ? null : function(){ remove("cover_types", ct.id, ct.code); });
}
/* ---------- Search and filters on the stock tables ---------- */
var invF={products:{q:"",g:"",s:""}, bases:{q:"",g:"",s:""}, covers:{q:"",g:"",s:"",z:""}, ctypes:{q:"",g:"",s:""}};
function matchesQ(q, parts){
  q=String(q||"").trim().toLowerCase(); if(!q) return true;
  var hay=parts.filter(Boolean).join(" ").toLowerCase();
  return q.split(/\s+/).every(function(w){ return hay.indexOf(w)>=0; });
}
function stockMatch(s, kind, item){
  if(s==="low") return isLow(kind, item);
  if(s==="out") return availableOf(kind, item)<=0;
  return true;
}
/* Fills a group filter with the values in use, keeping the current choice. */
function fillGroup(key, allLabel, values){
  var sel=document.querySelector('select[data-ff="'+key+'"][data-k="g"]'); if(!sel) return;
  var vals=values.filter(function(v, i){ return v && values.indexOf(v)===i; }).sort();
  if(invF[key].g && vals.indexOf(invF[key].g)<0) vals.push(invF[key].g);
  sel.innerHTML='<option value="">'+esc(allLabel)+'</option>'+vals.map(function(v){ return '<option value="'+esc(v)+'">'+esc(v)+'</option>'; }).join("");
  sel.value=invF[key].g;
}
function filterCount(key, shown, total){
  var el=document.querySelector('[data-fcount="'+key+'"]');
  if(el) el.textContent = shown===total ? "" : shown+" of "+total;
}
document.querySelectorAll("[data-ff]").forEach(function(inp){
  inp.addEventListener("input", function(){ invF[inp.dataset.ff][inp.dataset.k]=inp.value; invPage[inp.dataset.ff]=1; renderInventory(); });
});

/* ---------- Product categories: kept in the Categories window ---------- */
function categoryNames(keep){
  var names=(state.categories||[]).map(function(c){ return c.name; });
  if(keep && names.indexOf(keep)<0) names.push(keep); /* a product keeps a category even if it left the list */
  return names.length ? names : ["Other"];
}
function editCategories(){
  var cats=state.categories||[];
  openForm("Product categories", [
    {html:'<div class="panel"><div class="table-wrap"><table><tbody>'+
      (cats.length ? cats.map(function(c){
        return '<tr><td><input type="text" data-cat="'+c.id+'" value="'+esc(c.name)+'" maxlength="40" aria-label="Category name"></td>'+
          '<td class="tiny muted" style="white-space:nowrap">'+c.products+' product'+(c.products===1?'':'s')+'</td>'+
          '<td style="width:1%"><button class="btn quiet sm" type="button" data-cat-del="'+c.id+'" aria-label="Delete '+esc(c.name)+'"'+
            (c.products ? ' title="Move its products to another category first" disabled' : '')+'>×</button></td></tr>';
      }).join("") : emptyRow(3, "No categories yet."))+
    '</tbody></table></div></div>'},
    {fields:[{id:"cat-new", label:"Add a category", value:"", placeholder:"e.g. Sensors"}]},
    {note:"Change a name and press Save: the products in it move with it. A category can be deleted once no product is in it."}
  ], function(){
    var jobs=[];
    document.querySelectorAll("[data-cat]").forEach(function(inp){
      var c=byId(cats, inp.dataset.cat), name=inp.value.trim();
      if(c && name && name!==c.name) jobs.push(["PUT", "product_categories/"+c.id, {name:name}]);
      if(c && !name){ toast("A category needs a name", true); jobs=null; }
    });
    if(!jobs) return false;
    if(val("cat-new")) jobs.push(["POST", "product_categories", {name:val("cat-new")}]);
    if(!jobs.length) return;
    /* One change after another, then the list is read again. */
    jobs.reduce(function(p, j){ return p.then(function(){ return api(j[0], j[1], j[2]); }); }, Promise.resolve())
      .then(function(){ return reload().then(function(){ toast("Categories saved"); }); })
      .catch(function(e){ reload(); toast(e.message, true); });
  });
  $("form-body").querySelectorAll("[data-cat-del]").forEach(function(b){
    b.addEventListener("click", function(){
      var c=byId(cats, b.dataset.catDel);
      if(!c || !window.confirm('Delete the category "'+c.name+'"?')) return;
      api("DELETE", "product_categories/"+c.id).then(function(){ return reload(); })
        .then(function(){ toast("Category deleted"); editCategories(); })
        .catch(function(e){ toast(e.message, true); });
    });
  });
}

/* ---------- Stock lists: ten to a page, in the order the owner arranges them ---------- */
var PER_PAGE=10;
var invPage={products:1, bases:1, covers:1, warranty:1};
var STOCK_LIST={products:"product", bases:"base", covers:"cover"};
/* The rows of the page being shown; the page buttons go under the table. */
function pageOf(key, rows){
  var pages=Math.max(1, Math.ceil(rows.length/PER_PAGE));
  if(invPage[key]>pages) invPage[key]=pages;
  var at=invPage[key], from=(at-1)*PER_PAGE;
  var el=document.querySelector('[data-pager="'+key+'"]');
  if(el){
    el.hidden = pages<2;
    el.innerHTML = pages<2 ? "" :
      '<button type="button" class="btn quiet sm" data-pg="'+(at-1)+'"'+(at<=1?" disabled":"")+' aria-label="Previous page">‹</button>'+
      Array.apply(null, {length:pages}).map(function(_, i){
        return '<button type="button" class="btn sm'+(i+1===at?" primary":" quiet")+'" data-pg="'+(i+1)+'">'+(i+1)+'</button>';
      }).join("")+
      '<button type="button" class="btn quiet sm" data-pg="'+(at+1)+'"'+(at>=pages?" disabled":"")+' aria-label="Next page">›</button>'+
      '<span class="tiny faint">'+(from+1)+'–'+Math.min(rows.length, from+PER_PAGE)+' of '+rows.length+'</span>';
    el.querySelectorAll("[data-pg]").forEach(function(b){
      b.addEventListener("click", function(){ invPage[key]=Number(b.dataset.pg); renderInventory(); });
      /* Dropping a row on a page number moves it to the top of that page. */
      b.addEventListener("dragover", function(e){ if(dragRow && dragRow.key===key){ e.preventDefault(); b.classList.add("drop-on"); } });
      b.addEventListener("dragleave", function(){ b.classList.remove("drop-on"); });
      b.addEventListener("drop", function(e){
        e.preventDefault(); b.classList.remove("drop-on");
        if(!dragRow || dragRow.key!==key) return;
        var target=rows[(Number(b.dataset.pg)-1)*PER_PAGE];
        if(target) moveStock(key, dragRow.id, target.id, false);
      });
    });
  }
  return rows.slice(from, from+PER_PAGE);
}
/* Drag a row by its handle to change the order (for accounts that may edit stock). */
var dragRow=null;
function dragHandle(){ return can("inventory",2) ? '<span class="drag" title="Drag to change the order">⋮⋮</span>' : ''; }
function wireDrag(key, tbody){
  if(!can("inventory",2)) return;
  tbody.querySelectorAll("tr[data-edit]").forEach(function(tr){
    var id=tr.dataset.edit.split(":")[1];
    tr.draggable=true;
    tr.addEventListener("dragstart", function(e){ dragRow={key:key, id:id}; tr.classList.add("dragging"); e.dataTransfer.effectAllowed="move"; try{ e.dataTransfer.setData("text/plain", id); }catch(x){} });
    tr.addEventListener("dragend", function(){ tr.classList.remove("dragging"); dragRow=null; clearDropMarks(); });
    tr.addEventListener("dragover", function(e){
      if(!dragRow || dragRow.key!==key || dragRow.id===id) return;
      e.preventDefault(); clearDropMarks();
      var r=tr.getBoundingClientRect(), after=e.clientY > r.top + r.height/2;
      tr.classList.add(after ? "drop-after" : "drop-before");
    });
    tr.addEventListener("drop", function(e){
      e.preventDefault();
      if(!dragRow || dragRow.key!==key || dragRow.id===id) return;
      var after=tr.classList.contains("drop-after"); clearDropMarks();
      moveStock(key, dragRow.id, id, after);
    });
  });
}
function clearDropMarks(){ document.querySelectorAll(".drop-before,.drop-after").forEach(function(x){ x.classList.remove("drop-before","drop-after"); }); }
/* Put one item before (or after) another in the whole list, and save the new order. */
function moveStock(key, id, targetId, after){
  /* A cover colour moves with all its sizes, and lands next to the whole of the other colour. */
  var moving=[id], target=[targetId];
  if(key==="covers"){
    var mc=coverById(id), tc=coverById(targetId);
    if(mc) moving=coverSiblings(mc).map(function(x){ return x.id; });
    if(tc) target=coverSiblings(tc).map(function(x){ return x.id; });
  }
  var list=state[key].map(function(x){ return x.id; }).filter(function(x){ return moving.indexOf(x)<0; });
  var spots=target.map(function(t){ return list.indexOf(t); }).filter(function(i){ return i>=0; });
  if(!spots.length) return;
  var at = after ? Math.max.apply(null, spots)+1 : Math.min.apply(null, spots);
  Array.prototype.splice.apply(list, [at, 0].concat(moving));
  /* Show it straight away; the server's order follows on the reload. */
  state[key]=list.map(function(x){ return byId(state[key], x); });
  renderInventory();
  send("POST", "stock_order", {kind:STOCK_LIST[key], ids:list.map(Number)}, null, "Order saved");
}
function renderInventory(){
  renderCoverTypes();
  fillGroup("products", "All categories", state.products.map(function(p){ return p.category; }));
  fillGroup("bases", "All lines", state.bases.map(function(b){ return b.line; }));
  fillGroup("covers", "All types", state.covers.map(function(c){ return c.line; }));
  var fP=invF.products, fB=invF.bases, fC=invF.covers;
  var products=state.products.filter(function(p){ return matchesQ(fP.q,[p.name,p.category]) && (!fP.g || p.category===fP.g) && stockMatch(fP.s,"product",p); });
  var bases=state.bases.filter(function(b){ return matchesQ(fB.q,[b.name,b.line]) && (!fB.g || b.line===fB.g) && stockMatch(fB.s,"base",b); });
  var covers=state.covers.filter(function(c){ return matchesQ(fC.q,[c.name,c.line,c.color,c.finish,c.size]) && (!fC.g || c.line===fC.g) && (!fC.z || (c.size||"")===fC.z) && stockMatch(fC.s,"cover",c); });
  filterCount("products", products.length, state.products.length);
  filterCount("bases", bases.length, state.bases.length);
  filterCount("covers", covers.length, state.covers.length);
  var units = sum(state.products,function(p){ return num(p.stockOnHand); })
            + sum(state.bases,function(b){ return num(b.stockOnHand); })
            + sum(state.covers,function(c){ return num(c.stockOnHand); });
  var lowCount = allStockRows().filter(function(r){ return isLow(r.kind,r.item); }).length;
  $("inv-figs").innerHTML =
    figure("Units on hand", String(units)) +
    figure("Below reorder point", String(lowCount));

  $("inv-products").innerHTML = products.length ? pageOf("products", products).map(function(p){
    return '<tr class="clickable" data-edit="product:'+p.id+'">'+
      '<td class="strong">'+dragHandle()+esc(p.name)+'</td><td class="tiny muted">'+esc(p.category||"")+'</td>'+
      '<td class="num c-cost">'+(itemCost(p)>0?money(itemCost(p)):'<span class="faint">—</span>')+'</td>'+
      '<td class="num">'+num(p.stockOnHand)+'</td><td class="num">'+reservedFor("product",p.id)+'</td>'+
      '<td class="num">'+(incomingFor("product",p.id)||'<span class="faint">—</span>')+'</td>'+
      '<td class="num strong">'+availCell("product",p)+'</td><td>'+stockPill("product",p)+'</td></tr>';
  }).join("") : emptyRow(8, state.products.length ? "Nothing matches the search." : "No products yet.");

  $("inv-bases").innerHTML = bases.length ? pageOf("bases", bases).map(function(b){
    return '<tr class="clickable" data-edit="base:'+b.id+'">'+
      '<td class="strong">'+dragHandle()+esc(b.name)+'</td><td class="tiny muted">'+esc(b.line||"")+'</td>'+
      '<td class="num c-cost">'+(itemCost(b)>0?money(itemCost(b)):'<span class="faint">—</span>')+'</td>'+
      '<td class="num">'+num(b.stockOnHand)+'</td><td class="num">'+reservedFor("base",b.id)+'</td>'+
      '<td class="num">'+(incomingFor("base",b.id)||'<span class="faint">—</span>')+'</td>'+
      '<td class="num strong">'+availCell("base",b)+'</td><td>'+stockPill("base",b)+'</td></tr>';
  }).join("") : emptyRow(8, state.bases.length ? "Nothing matches the search." : "No bases yet.");

  /* One row per colour, with a count for each size (120, 147). */
  var perSize=function(g, fn){
    if(g.items.length===1 && !g.first.size) return fn(g.first);
    return g.items.map(function(c){ return '<div><span class="tiny faint">'+esc(c.size||"—")+'</span> '+fn(c)+'</div>'; }).join("");
  };
  var groupsC=coverGroups(covers);
  $("inv-covers").innerHTML = groupsC.length ? pageOf("covers", groupsC).map(function(g){
    var c=g.first, worst=g.items.slice().sort(function(a,b){ return availableOf("cover",a)-availableOf("cover",b); })[0];
    return '<tr class="clickable" data-edit="cover:'+c.id+'">'+
      '<td class="strong">'+dragHandle()+esc(c.name)+(c.design ? '<div class="tiny faint" style="font-weight:400">printed · '+esc(c.design)+'</div>' : '')+'</td><td class="tiny muted">'+esc(c.line||"")+'</td>'+
      '<td class="tiny muted">'+g.items.map(function(x){ return x.size ? esc(x.size) : '<span class="faint">no size</span>'; }).join(" · ")+'</td>'+
      '<td class="tiny muted">'+esc(c.finish||"")+'</td>'+
      '<td class="num c-cost">'+(itemCost(c)>0?money(itemCost(c)):'<span class="faint">—</span>')+'</td>'+
      '<td class="num">'+perSize(g, function(x){ return String(num(x.stockOnHand)); })+'</td>'+
      '<td class="num">'+perSize(g, function(x){ return String(reservedFor("cover",x.id)); })+'</td>'+
      '<td class="num strong">'+perSize(g, function(x){ return availCell("cover",x); })+'</td><td>'+stockPill("cover",worst)+'</td></tr>';
  }).join("") : emptyRow(9, state.covers.length ? "Nothing matches the search." : "No covers yet.");
  var zSel=document.querySelector('select[data-ff="covers"][data-k="z"]');
  if(zSel){ var zs=coverSizes(); zSel.innerHTML='<option value="">All sizes</option>'+zs.map(function(z){ return '<option>'+esc(z)+'</option>'; }).join(""); zSel.value=fC.z||""; zSel.hidden=!zs.length; }
  if(!products.length) pageOf("products", []);
  if(!bases.length) pageOf("bases", []);
  if(!covers.length) pageOf("covers", []);
  wireDrag("products", $("inv-products")); wireDrag("bases", $("inv-bases")); wireDrag("covers", $("inv-covers"));

  document.querySelectorAll("#inv-pane-stock [data-edit]").forEach(function(r){
    r.addEventListener("click", function(){
      var p=r.dataset.edit.split(":");
      var list = p[0]==="product" ? state.products : (p[0]==="base" ? state.bases : state.covers);
      openStockItem(p[0], byId(list, p[1]));
    });
  });
  renderOrders(); renderSuppliers(); renderToDeliver(); renderServices(); renderSets(); renderPrinting();
}
function wireAddButtons(){
  document.querySelectorAll("[data-add]").forEach(function(b){
    b.addEventListener("click", function(){
      var k=b.dataset.add;
      if(k==="product"||k==="base"||k==="cover") editStock(k,null);
      if(k==="supplier") editSupplier(null);
      if(k==="service") editService(null);
      if(k==="client") editClient(null);
      if(k==="tier") editTier(null);
      if(k==="ctype") editCoverType(null);
      if(k==="categories") editCategories();
      if(k==="expense") editExpense(null);
      if(k==="employee") editEmployee(null);
    });
  });
}

/* ---------- Stock item card: who it is reserved for, what is coming, where it went ---------- */
function lineUses(li, kind, id){
  if(kind==="product") return li.kind!=="combo" && li.productId===id;
  if(kind==="base") return li.kind==="combo" && (li.baseId===id || li.base2Id===id);
  return li.kind==="combo" && li.coverId===id;
}
function reservationsFor(kind, id){
  var rows=[];
  state.transactions.forEach(function(t){
    if(kind==="cover"){
      if(!isLive(t) || t.status==="Quotation") return;
      var qc=sum((t.lineItems||[]).filter(function(li){ return li.kind==="combo" && li.coverId===id; }), coverNeedLeft);
      if(qc>0) rows.push({t:t, qty:qc});
      return;
    }
    if(t.status!=="Agreement" && t.status!=="Invoiced") return;
    var q=sum((t.lineItems||[]).filter(function(li){ return lineUses(li,kind,id); }), lineLeft);
    if(q>0) rows.push({t:t, qty:q});
  });
  return sortBy(rows, function(r){ return r.t.agreementDate||r.t.quotationDate||""; });
}
function stockHistory(kind, id){
  var rows=[];
  state.deliveries.forEach(function(d){
    if(!lineUses(d, kind, id)) return;
    var t=byId(state.transactions, d.transactionId)||{};
    var back=d.type==="return";
    rows.push({date:d.date, what:(back ? "Returned by " : "Delivered to ")+(t.clientName||"—")+(d.note ? " — "+d.note : ""), ref:t.refNo||"",
      qty:back ? num(d.qty) : -num(d.qty), by:d.by, go:t.id ? function(){ openTx(t.id); } : null});
  });
  state.orders.forEach(function(o){
    if(o.status!=="Received") return;
    (o.lines||[]).forEach(function(l){
      if(l.kind===kind && l.itemId===id) rows.push({date:o.receivedDate, what:"Received from "+(o.supplierName||"supplier"), ref:o.refNo, qty:num(l.qty)});
    });
  });
  if(kind==="product") state.expenses.forEach(function(e){
    if(e.linkedProductId===id && num(e.qtyPurchased)>0) rows.push({date:e.date, what:"Restocked — "+(e.description||"expense"), ref:e.vendor||"", qty:num(e.qtyPurchased)});
  });
  return sortBy(rows, function(r){ return r.date||""; }, true);
}
function openStockItem(kind, item){
  if(!item) return;
  var res=reservationsFor(kind, item.id), hist=stockHistory(kind, item.id), go=[];
  var incoming=[];
  state.orders.forEach(function(o){
    if(o.status!=="Ordered") return;
    var q=sum((o.lines||[]).filter(function(l){ return l.kind===kind && l.itemId===item.id; }), function(l){ return l.qty; });
    if(q>0) incoming.push({o:o, qty:q});
  });
  var link=function(fn){ go.push(fn); return ' class="clickable" data-go="'+(go.length-1)+'"'; };
  var html=
    '<div class="figures" style="border-radius:var(--radius)">'+
      figure("On hand", String(num(item.stockOnHand)))+figure("Reserved", String(reservedFor(kind,item.id)))+
      figure("Available", availCell(kind,item))+figure("Incoming", String(incomingFor(kind,item.id)))+
    '</div>'+
    '<div class="section"><p class="eyebrow">Reserved for</p><div class="panel"><div class="table-wrap"><table>'+
      '<thead><tr><th>Deal</th><th>Client</th><th>Stage</th><th class="num">Reserved</th></tr></thead><tbody>'+
      (res.length ? res.map(function(r){
        return '<tr'+link(function(){ openTx(r.t.id); })+'><td class="mono">'+esc(r.t.refNo)+'</td><td class="strong">'+esc(r.t.clientName||"")+'</td>'+
          '<td>'+dealStage(r.t)+'</td><td class="num strong">'+r.qty+'</td></tr>';
      }).join("") : emptyRow(4,"Nothing reserved — no agreement or invoice is waiting for this item."))+
    '</tbody></table></div></div></div>'+
    (incoming.length ? '<div class="section"><p class="eyebrow">On order</p><div class="panel"><div class="table-wrap"><table><tbody>'+
      incoming.map(function(r){
        return '<tr'+link(function(){ closeDrawer(); setView("inventory"); editOrder(r.o); })+'><td class="mono">'+esc(r.o.refNo)+'</td><td>'+esc(r.o.supplierName||"")+'</td>'+
          '<td class="tiny muted">'+(r.o.expectedDate ? "due "+fmtDate(r.o.expectedDate) : "")+'</td><td class="num">+'+r.qty+'</td></tr>';
      }).join("")+'</tbody></table></div></div></div>' : '')+
    '<div class="section"><p class="eyebrow">History</p><div class="panel"><div class="table-wrap"><table>'+
      '<thead><tr><th>Date</th><th>Movement</th><th>Reference</th><th class="num">Qty</th></tr></thead><tbody>'+
      (hist.length ? hist.map(function(r){
        return '<tr'+(r.go ? link(r.go) : '')+'><td>'+fmtDate(r.date)+'</td><td>'+esc(r.what)+(r.by ? '<div class="tiny faint">by '+esc(r.by)+'</div>' : '')+'</td>'+
          '<td class="mono tiny">'+esc(r.ref)+'</td><td class="num strong" style="color:'+(r.qty<0?"var(--bad)":"var(--good)")+'">'+(r.qty>0?"+":"")+r.qty+'</td></tr>';
      }).join("") : emptyRow(4,"No movements recorded yet."))+
    '</tbody></table></div></div></div>'+
    (can("inventory",2) ? '<div style="display:flex; gap:8px"><button class="btn sm" type="button" id="si-edit">Edit item</button></div>' : '');
  openDrawer(item.name, html);
  $("drawer-body").querySelectorAll("[data-go]").forEach(function(r){
    r.addEventListener("click", function(){ go[Number(r.dataset.go)](); });
  });
  if($("si-edit")) $("si-edit").addEventListener("click", function(){ closeDrawer(); editStock(kind, item); });
}

function editStock(kind, item){
  var isNew=!item;
  var d=item||{name:"", line:"", category:"Accessory", color:"", finish:"Glossy", priceAddOn:0,
    dealerPriceWB:0, endUserPriceWB:0, dealerPrice48:0, endUserPrice48:0, programmingFee:0,
    cost:0, stockOnHand:0, reorderThreshold:5, notes:""};
  var titleMap={product:"product", base:"base", cover:"cover"};
  var groups=[];
  if(kind==="cover"){
    groups.push({fields:[
      {id:"f-name", label:"Cover name", value:d.name, placeholder:"Champagne Matte"},
      /* The cover's type ties it to its price and to the colours offered for that type. */
      (state.coverTypes||[]).length
        ? {id:"f-line", label:"Cover type", type:"select", value:d.line || ((state.coverTypes||[])[0]||{}).code,
           options:(state.coverTypes||[]).map(function(ct){ return {value:ct.code, label:ct.code+(ct.name && ct.name!==ct.code ? " — "+ct.name : "")}; })
             .concat(d.line && !coverTypeByCode(d.line) ? [{value:d.line, label:d.line+" (not in the type list)"}] : [])}
        : {id:"f-line", label:"Cover type", value:d.line, placeholder:"Q"}]});
    groups.push({fields:[
      {id:"f-color", label:"Colour", value:d.color},
      {id:"f-finish", label:"Finish", type:"select", options:["Glossy","Matte"], value:d.finish}]});
    groups.push({fields:[{id:"f-design", label:"Printed design — leave empty for a blank cover", value:d.design||"", placeholder:"e.g. 2 gang · light, light"}]});
    groups.push({note:"The price a cover adds comes from its type (Inventory → Cover types), taken when Q or S is chosen in the offer."});
  } else {
    groups.push({fields:[
      {id:"f-name", label:kind==="base"?"Base name":"Product name", value:d.name,
       placeholder: kind==="base" ? "1-gang Zigbee switch" : "Smart door lock"},
      kind==="base"
        ? {id:"f-line", label:"Line", value:d.line, placeholder:"Q"}
        : {id:"f-category", label:"Category", type:"select", options:categoryNames(d.category), value:d.category || categoryNames()[0]}]});
    groups.push({heading:"Price book — West Bank"});
    groups.push({fields:[
      {id:"f-dwb", label:"Dealer", type:"number", step:"0.01", value:num(d.dealerPriceWB)},
      {id:"f-ewb", label:"End user", type:"number", step:"0.01", value:num(d.endUserPriceWB)}]});
    groups.push({heading:"Price book — 48 Region"});
    groups.push({fields:[
      {id:"f-d48", label:"Dealer", type:"number", step:"0.01", value:num(d.dealerPrice48)},
      {id:"f-e48", label:"End user", type:"number", step:"0.01", value:num(d.endUserPrice48)}]});
  }
  groups.push({heading:"Stock"});
  groups.push({fields:[
    costsVisible() ? {id:"f-cost", label:"What it costs you", type:"number", step:"0.01", value:itemCost(d)} : null,
    kind==="cover" ? null : {id:"f-stock", label:"On hand", type:"number", step:"1", value:num(d.stockOnHand)},
    {id:"f-reorder", label:"Reorder at", type:"number", step:"1", value:num(d.reorderThreshold)}]});
  /* A cover colour: how many of each size (120 for the 120 bases, 147 for the 147 bases). */
  var sibs = kind==="cover" && item ? coverSiblings(item) : [];
  if(kind==="cover"){
    var bySize=function(z){ var x=sibs.filter(function(c){ return c.size===z; })[0];
      if(x) return num(x.stockOnHand);
      /* A colour kept without a size counts as its 147 stock until told otherwise. */
      var loose=sibs.filter(function(c){ return COVER_SIZES.indexOf(c.size)<0; })[0];
      return z==="147" && loose ? num(loose.stockOnHand) : ""; };
    groups.push({fields:COVER_SIZES.map(function(z){ return {id:"f-stock-"+z, label:"On hand — "+z, type:"number", step:"1", value:bySize(z), placeholder:"none"}; })});
    groups.push({note:"Each size is counted on its own: 120 bases take the 120 covers, 147 bases the 147 covers. Leave a size empty if this colour does not come in it."});
  }

  if(costsVisible()) groups.push({note:"Cost drives every margin figure in the system. Leave it at zero and margins stay blank."});
  groups.push({heading:"Picture — printed in the Image column of offers"});
  groups.push({html:'<div class="brand-box" id="f-pic-box"></div><input type="file" id="f-pic-file" accept="image/png,image/jpeg,image/webp" hidden>'});
  var picture; /* undefined: keep what is stored; "": remove it; a data URL: the new one */
  function drawPicture(){
    var src = picture!==undefined ? picture : (d.image||"");
    $("f-pic-box").innerHTML = (src ? '<img src="'+esc(src)+'" alt="">' : '<span class="tiny faint">No picture</span>')+
      '<button class="btn sm" type="button" id="f-pic-pick">'+(src?"Change":"Choose a picture")+'</button>'+
      (src ? '<button class="btn quiet sm" type="button" id="f-pic-rm">Remove</button>' : '');
    $("f-pic-pick").addEventListener("click", function(){ $("f-pic-file").value=""; $("f-pic-file").click(); });
    if($("f-pic-rm")) $("f-pic-rm").addEventListener("click", function(){ picture=""; drawPicture(); });
  }

  /* A base keeps up to four pictures for each cover type; they print side by side in the offer. */
  var typePics=null;
  if(kind==="base" && (state.coverTypes||[]).length){
    typePics={};
    (state.coverTypes||[]).forEach(function(ct){ typePics[ct.code]=((d.typeImages||{})[ct.code]||[]).slice(); });
    groups.push({heading:"This base's pictures in the offer — one set for each cover type (up to 4 each)"});
    groups.push({html:'<div id="f-tpics"></div><input type="file" id="f-tpic-file" accept="image/png,image/jpeg,image/webp" multiple hidden>'});
  }
  var picsChanged=false, picFor=null;
  function drawTypePics(){
    if(!typePics) return;
    $("f-tpics").innerHTML=Object.keys(typePics).map(function(code){
      var list=typePics[code];
      return '<div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:8px"><span class="mono strong" style="width:34px">'+esc(code)+'</span>'+
        list.map(function(u, i){ return '<span class="brand-box" style="min-height:0"><img src="'+esc(u)+'" alt="" style="max-height:38px"><button class="btn quiet sm" type="button" data-tp-rm="'+esc(code)+'" data-i="'+i+'" aria-label="Remove">×</button></span>'; }).join("")+
        (list.length<4 ? '<button class="btn sm" type="button" data-tp-add="'+esc(code)+'">Add picture</button>' : '')+'</div>';
    }).join("");
    $("f-tpics").querySelectorAll("[data-tp-add]").forEach(function(b){
      b.addEventListener("click", function(){ picFor=b.dataset.tpAdd; $("f-tpic-file").value=""; $("f-tpic-file").click(); });
    });
    $("f-tpics").querySelectorAll("[data-tp-rm]").forEach(function(b){
      b.addEventListener("click", function(){ typePics[b.dataset.tpRm].splice(Number(b.dataset.i),1); picsChanged=true; drawTypePics(); });
    });
  }
  /* Pictures already saved are addresses; saving the list again needs the pictures themselves. */
  function picsAsData(){
    var jobs=[], out={};
    Object.keys(typePics).forEach(function(code){
      out[code]=[];
      typePics[code].forEach(function(u, i){
        if(String(u).indexOf("data:")===0){ out[code][i]=u; return; }
        jobs.push(fetch(u, {credentials:"same-origin"}).then(function(r){ return r.blob(); }).then(function(b){
          return new Promise(function(ok){ var fr=new FileReader(); fr.onload=function(){ out[code][i]=fr.result; ok(); }; fr.readAsDataURL(b); });
        }));
      });
    });
    return Promise.all(jobs).then(function(){ return out; });
  }

  openForm((isNew?"Add ":"Edit ")+titleMap[kind], groups, function(){
    if(!val("f-name")){ toast("Give it a name first", true); return false; }
    if(kind==="cover" && !val("f-line")){ toast("Choose the cover's type (Q, S…)", true); return false; }
    if(kind==="cover"){
      var stock={}; COVER_SIZES.forEach(function(z){ var v=val("f-stock-"+z); stock[z] = v==="" ? null : Math.max(0, Math.round(num(v))); });
      if(!COVER_SIZES.some(function(z){ return stock[z]!==null; })){ toast("Enter how many there are of at least one size", true); return false; }
      var cdata={id:item ? Number(item.id) : null, name:val("f-name"), line:val("f-line"), color:val("f-color"), finish:val("f-finish"),
        design:val("f-design")||null, cost:costsVisible() ? valNum("f-cost") : null, reorderThreshold:valNum("f-reorder"), stock:stock};
      if(picture!==undefined) cdata.imageData = picture || null;
      send("POST", "cover_sizes", cdata, function(res){ closeForm(); if(res && res.id) markRecent("covers", res.id); }, "Saved");
      return false;
    }
    var data={
      name:val("f-name"),
      cost:costsVisible() ? valNum("f-cost") : undefined,
      stockOnHand:valNum("f-stock"), reorderThreshold:valNum("f-reorder")
    };

    if(kind==="cover"){
      data.line=val("f-line"); data.color=val("f-color"); data.finish=val("f-finish"); data.design=val("f-design")||null; data.size=val("f-size")||null;
    } else {
      if(kind==="base") data.line=val("f-line"); else data.category=val("f-category");
      data.dealerPriceWB=valNum("f-dwb"); data.endUserPriceWB=valNum("f-ewb");
      data.dealerPrice48=valNum("f-d48"); data.endUserPrice48=valNum("f-e48");
    }
    if(picture!==undefined) data.imageData = picture || null;
    var col = kind==="product" ? "products" : (kind==="base" ? "bases" : "covers");
    if(typePics && picsChanged){
      picsAsData().then(function(pics){ data.typeImages=pics; save(col, isNew?null:item.id, data, function(){ closeForm(); toast("Saved"); }); })
        .catch(function(){ toast("Could not read the pictures — try again", true); });
      return false;
    }
    save(col, isNew?null:item.id, data, function(){ toast("Saved"); });
  }, isNew ? null : function(){
    if(kind==="cover" && sibs.length>1){
      /* The colour goes with all its sizes. */
      if(!window.confirm("Delete "+item.name+" in every size ("+sibs.map(function(c){ return c.size||"no size"; }).join(", ")+")? The owner can restore them from Recently deleted.")) return;
      var ids=sibs.map(function(c){ return c.id; });
      var next=function(){
        if(!ids.length){ reload().then(function(){ closeForm(); toast("Deleted"); }); return; }
        api("DELETE", "covers/"+ids.shift()).then(next).catch(function(e){ toast(e.message||"Could not delete", true); reload(); });
      };
      next(); return;
    }
    remove(kind==="product" ? "products" : (kind==="base" ? "bases" : "covers"), item.id, item.name);
  });
  drawPicture();
  if(typePics){
    drawTypePics();
    $("f-tpic-file").addEventListener("change", function(){
      var files=[].slice.call(this.files||[]), code=picFor; if(!files.length || !code) return;
      files=files.slice(0, 4-typePics[code].length);
      Promise.all(files.map(function(f){ return shrinkPicture(f, 400); })).then(function(urls){
        typePics[code]=typePics[code].concat(urls); picsChanged=true; drawTypePics();
      }).catch(function(){ toast("Could not read that picture", true); });
    });
  }
  $("f-pic-file").addEventListener("change", function(){
    var f=this.files && this.files[0]; if(!f) return;
    shrinkPicture(f, 400).then(function(url){ picture=url; drawPicture(); })
      .catch(function(){ toast("Could not read that picture", true); });
  });
}

/* Pictures are scaled down in the browser before they are saved, so offers stay light. */
function shrinkPicture(file, max){
  return new Promise(function(ok, fail){
    var r=new FileReader();
    r.onerror=fail;
    r.onload=function(){
      var img=new Image();
      img.onerror=fail;
      img.onload=function(){
        var k=Math.min(1, max/Math.max(img.width, img.height));
        var c=document.createElement("canvas");
        c.width=Math.max(1, Math.round(img.width*k)); c.height=Math.max(1, Math.round(img.height*k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        /* WebP keeps transparency at a fraction of a PNG's size; browsers without it give PNG. */
        var out=c.toDataURL("image/webp", 0.86);
        if(out.indexOf("data:image/webp")!==0) out=c.toDataURL("image/png");
        ok(out);
      };
      img.src=r.result;
    };
    r.readAsDataURL(file);
  });
}

/* ---------- Purchase orders ---------- */
function poStagePill(s){
  var m={Draft:"neutral", Ordered:"info", Received:"good", Cancelled:"bad"};
  return '<span class="pill '+(m[s]||"neutral")+'">'+esc(s)+'</span>';
}
function renderOrders(){
  var rows=sortBy(state.orders, function(o){ return o.orderedDate||""; }, true);
  $("po-body").innerHTML = rows.length ? rows.map(function(o){
    var late = o.status==="Ordered" && o.expectedDate && daysSince(o.expectedDate)>0;
    return '<tr class="clickable" data-po="'+o.id+'">'+
      '<td class="mono">'+esc(o.refNo||"")+'</td>'+
      '<td class="strong">'+esc(o.supplierName||"—")+'</td>'+
      '<td>'+poStagePill(o.status)+(late?' <span class="pill bad">late</span>':'')+'</td>'+
      '<td>'+fmtDate(o.orderedDate)+'</td><td>'+(o.expectedDate?fmtDate(o.expectedDate):'<span class="faint">—</span>')+'</td>'+
      '<td class="num">'+poUnits(o)+'</td><td class="num">'+money(poTotal(o))+'</td></tr>';
  }).join("") : emptyRow(7,"No purchase orders yet. Create one when you order stock from a supplier.");
  $("po-body").querySelectorAll("[data-po]").forEach(function(r){
    r.addEventListener("click", function(){ editOrder(byId(state.orders, r.dataset.po)); });
  });
}
var poNew=$("po-new"); if(poNew) poNew.addEventListener("click", function(){ editOrder(null); });

var poDraft=null;
function stockOptions(sel){
  var opts='<option value="">Choose an item…</option>';
  if(state.products.length) opts+='<optgroup label="Products">'+state.products.map(function(p){
    return '<option value="product:'+p.id+'"'+(sel==="product:"+p.id?" selected":"")+'>'+esc(p.name)+'</option>'; }).join("")+'</optgroup>';
  if(state.bases.length) opts+='<optgroup label="Bases">'+state.bases.map(function(b){
    return '<option value="base:'+b.id+'"'+(sel==="base:"+b.id?" selected":"")+'>'+esc(b.name)+'</option>'; }).join("")+'</optgroup>';
  if(state.covers.length) opts+='<optgroup label="Covers">'+state.covers.map(function(c){
    return '<option value="cover:'+c.id+'"'+(sel==="cover:"+c.id?" selected":"")+'>'+esc(coverLabel(c))+'</option>'; }).join("")+'</optgroup>';
  return opts;
}
function editOrder(o){
  poDraft = o ? JSON.parse(JSON.stringify(o)) : {refNo:nextPoRef(), supplierId:"", supplierName:"", status:"Draft",
    lines:[], orderedDate:todayISO(), expectedDate:"", receivedDate:null, shipping:0, notes:""};
  if(!poDraft.lines || !poDraft.lines.length) poDraft.lines=[{kind:"product", itemId:"", name:"", qty:1, unitCost:0}];
  poDraft._id = o ? o.id : null;
  renderPoForm();
  $("form-overlay").hidden=false;
  formSave=savePo;
  setFormDelete(o && o.status!=="Received" ? function(){ remove("purchase_orders", o.id, "purchase order "+o.refNo); } : null);
}
function renderPoForm(){
  var received = poDraft.status==="Received";
  $("form-title").textContent = (poDraft._id ? "Purchase order " : "New purchase order ") + poDraft.refNo;
  $("form-body").innerHTML =
    '<div class="grid g3">'+
      '<div class="field"><label for="po-sup">Supplier</label><select id="po-sup"'+(received?" disabled":"")+'>'+
        '<option value="">Choose…</option>'+state.suppliers.map(function(s){
          return '<option value="'+s.id+'"'+(s.id===poDraft.supplierId?" selected":"")+'>'+esc(s.name)+'</option>'; }).join("")+
      '</select></div>'+
      '<div class="field"><label for="po-ordered">Ordered on</label><input id="po-ordered" type="date" class="mono" value="'+esc(poDraft.orderedDate||"")+'"'+(received?" disabled":"")+'></div>'+
      '<div class="field"><label for="po-expected">Expected</label><input id="po-expected" type="date" class="mono" value="'+esc(poDraft.expectedDate||"")+'"'+(received?" disabled":"")+'></div>'+
    '</div>'+
    '<div class="panel"><div class="panel-head"><h3>Items ordered</h3>'+
      (received?'<span class="tiny faint">Received — stock already added</span>':'<button class="btn sm" type="button" id="po-add">Add line</button>')+'</div>'+
      '<div class="panel-pad" id="po-lines"></div></div>'+
    '<div class="grid g3">'+
      '<div class="field"><label for="po-ship">Shipping and customs</label><input id="po-ship" type="number" step="0.01" class="mono" value="'+num(poDraft.shipping)+'"'+(received?" disabled":"")+'></div>'+
      '<div class="field"><label>Order total</label><div class="mono" id="po-total" style="padding-top:8px; font-size:16px">'+money(poTotal(poDraft))+'</div></div>'+
      '<div class="field"><label for="po-notes">Notes</label><input id="po-notes" type="text" value="'+esc(poDraft.notes||"")+'"'+(received?" disabled":"")+'></div>'+
    '</div>'+
    (poDraft._id && poDraft.status!=="Received" ?
      '<div style="display:flex; gap:8px; flex-wrap:wrap; border-top:1px solid var(--line); padding-top:14px">'+
        (poDraft.status==="Draft" ? '<button class="btn sm" type="button" id="po-order">Mark as ordered</button>' : '')+
        '<button class="btn sm primary" type="button" id="po-receive">Receive into stock</button>'+
        '<span class="tiny muted" style="align-self:center">Receiving adds every line to stock and books the cost as an expense.</span>'+
      '</div>' : '')+
    (received ? '<p class="tiny muted">Received '+fmtDate(poDraft.receivedDate)+'. Stock and costs are already recorded.</p>' : '');

  var wrap=$("po-lines");
  wrap.innerHTML = poDraft.lines.map(function(l,i){
    return '<div class="li" data-i="'+i+'" style="grid-template-columns:minmax(0,2.4fr) 70px 110px 110px 30px">'+
      '<div><div class="lbl">Item</div><select data-f="item"'+(received?" disabled":"")+'>'+stockOptions(l.itemId?l.kind+":"+l.itemId:"")+'</select></div>'+
      '<div><div class="lbl">Qty</div><input data-f="qty" type="number" min="1" step="1" value="'+num(l.qty)+'"'+(received?" disabled":"")+'></div>'+
      '<div><div class="lbl">Unit cost</div><input data-f="cost" type="number" step="0.01" value="'+num(l.unitCost)+'"'+(received?" disabled":"")+'></div>'+
      '<div><div class="lbl">Line</div><div class="fixed">'+money(num(l.qty)*num(l.unitCost))+'</div></div>'+
      '<div><div class="lbl">&nbsp;</div>'+(received?'':'<button class="btn quiet sm" data-f="del" type="button" aria-label="Remove">×</button>')+'</div>'+
    '</div>';
  }).join("");

  wrap.querySelectorAll(".li").forEach(function(row){
    var i=Number(row.dataset.i);
    row.querySelectorAll("[data-f]").forEach(function(inp){
      var f=inp.dataset.f;
      if(f==="del"){ inp.addEventListener("click", function(){ poDraft.lines.splice(i,1); if(!poDraft.lines.length) poDraft.lines.push({kind:"product",itemId:"",qty:1,unitCost:0}); syncPo(); renderPoForm(); }); return; }
      inp.addEventListener("input", function(){
        var L=poDraft.lines[i];
        if(f==="item"){
          var parts=inp.value.split(":");
          L.kind=parts[0]||"product"; L.itemId=parts[1]||"";
          var list = L.kind==="product"?state.products:(L.kind==="base"?state.bases:state.covers);
          var it=byId(list, L.itemId);
          L.name = it ? it.name : "";
          if(it && !num(L.unitCost)) L.unitCost = itemCost(it);
        }
        if(f==="qty") L.qty=num(inp.value);
        if(f==="cost") L.unitCost=num(inp.value);
        syncPo(); renderPoForm();
      });
    });
  });
  var addBtn=$("po-add"); if(addBtn) addBtn.addEventListener("click", function(){
    syncPo(); poDraft.lines.push({kind:"product", itemId:"", name:"", qty:1, unitCost:0}); renderPoForm();
  });
  var ordBtn=$("po-order"); if(ordBtn) ordBtn.addEventListener("click", function(){
    syncPo(); poDraft.status="Ordered"; savePo(); closeForm();
  });
  var recBtn=$("po-receive"); if(recBtn) recBtn.addEventListener("click", receiveOrder);
}
function syncPo(){
  if($("po-sup")){
    poDraft.supplierId=val("po-sup");
    var s=supplierById(poDraft.supplierId);
    poDraft.supplierName = s ? s.name : "";
    poDraft.orderedDate=val("po-ordered"); poDraft.expectedDate=val("po-expected");
    poDraft.shipping=valNum("po-ship"); poDraft.notes=val("po-notes");
  }
}
function savePo(){
  syncPo();
  var lines=poDraft.lines.filter(function(l){ return l.itemId && num(l.qty)>0; });
  if(!lines.length){ toast("Add at least one item", true); return false; }
  var data={refNo:poDraft.refNo, supplierId:poDraft.supplierId, supplierName:poDraft.supplierName,
    status:poDraft.status||"Draft", lines:lines, orderedDate:poDraft.orderedDate, expectedDate:poDraft.expectedDate||null,
    receivedDate:poDraft.receivedDate||null, shipping:num(poDraft.shipping), notes:poDraft.notes||""};
  save("purchase_orders", poDraft._id, data, function(){ toast("Purchase order saved"); });
}
function receiveOrder(){
  syncPo();
  if(!poDraft._id){ toast("Save the order first", true); return; }
  var lines=poDraft.lines.filter(function(l){ return l.itemId && num(l.qty)>0; });
  if(!lines.length){ toast("Add at least one item", true); return; }
  /* Stock, item cost and the expense are booked together on the server. */
  send("POST", "purchase_orders/"+poDraft._id+"/receive", {
    supplierId:poDraft.supplierId, status:poDraft.status==="Draft" ? "Ordered" : poDraft.status, lines:lines,
    orderedDate:poDraft.orderedDate, expectedDate:poDraft.expectedDate||null, shipping:num(poDraft.shipping), notes:poDraft.notes||""
  }, function(){ closeForm(); }, "Stock received and cost recorded");
}

/* ---------- To deliver: invoiced lines not yet handed over ---------- */
function toDeliverRows(){
  var rows=[];
  state.transactions.filter(function(t){ return t.status==="Invoiced"; }).forEach(function(t){
    var plan=deliveryPlan(t);
    (t.lineItems||[]).forEach(function(li){
      var left=lineLeft(li); if(!left) return;
      var r=sum(plan.now.filter(function(x){ return x.li===li; }), function(x){ return x.qty; });
      /* The deal's button sits on its first row that has something ready. */
      var first=r>0 && !rows.some(function(x){ return x.t===t && x.ready>0; });
      rows.push({t:t, li:li, left:left, ready:r, first:first});
    });
  });
  return rows;
}
/* Every invoiced deal with something on the shelf, one after the other. */
$("deliver-all").addEventListener("click", function(){
  var list=readyToDeliver(); if(!list.length) return;
  if(!window.confirm("Deliver what is on the shelf for "+list.length+" deal"+(list.length>1?"s":"")+"? Anything short keeps waiting here.")) return;
  var btn=this; btn.disabled=true; var done=0;
  (function next(){
    if(!list.length){ reload().then(function(){ btn.disabled=false; toast(done+" deal"+(done===1?"":"s")+" delivered — covers still go through the print list"); }); return; }
    var x=list.shift();
    api("POST", "transactions/"+x.t.id+"/deliver", {}).then(function(){ done++; next(); }, function(e){ toast(x.t.refNo+": "+(e.message||"could not deliver"), true); next(); });
  })();
});
function renderToDeliver(){
  var rows=toDeliverRows();
  $("deliver-body").innerHTML = rows.length ? rows.map(function(r){
    var st = needsColour(r.li) ? '<span class="pill warn">Choose colours</span>' : r.ready>=r.left ? '<span class="pill good">Ready</span>'
      : (r.ready>0 ? '<span class="pill warn">'+r.ready+' ready</span>' : '<span class="pill bad">Waiting for stock</span>');
    return '<tr class="clickable" data-dt="'+r.t.id+'"><td class="mono">'+esc(r.t.refNo)+'<div class="tiny faint">'+fmtDate(r.t.invoiceDate)+'</div></td>'+
      '<td class="strong">'+esc(r.t.clientName||"")+'</td><td>'+esc(r.li.name)+(r.li.kind==="combo" ? '<div class="tiny faint">'+esc(comboDetail(r.li))+'</div>' : '')+'</td>'+
      '<td class="num">'+num(r.li.qty)+'</td><td class="num">'+num(r.li.deliveredQty)+'</td><td class="num strong">'+r.left+'</td><td>'+st+'</td>'+
      '<td style="text-align:right">'+(r.ready>0 && can("sales",2) && r.first ? '<button class="btn sm primary" type="button" data-dnow="'+r.t.id+'" style="white-space:nowrap">Deliver what is ready</button>' : '')+'</td></tr>';
  }).join("") : emptyRow(8,"Everything invoiced has been delivered.");
  var ready=readyToDeliver();
  $("deliver-all").hidden=!ready.length || !can("sales",2);
  $("deliver-all").textContent="Deliver everything ready ("+ready.length+" deal"+(ready.length===1?"":"s")+")";
  $("deliver-body").querySelectorAll("[data-dnow]").forEach(function(b){
    b.addEventListener("click", function(e){ e.stopPropagation(); var t=byId(state.transactions, b.dataset.dnow); if(t){ b.disabled=true; deliverReady(t); } });
  });
  $("deliver-body").querySelectorAll("[data-dt]").forEach(function(r){
    r.addEventListener("click", function(){ setView("sales"); openTx(r.dataset.dt); });
  });
}

/* ---------- Labour and services ---------- */
function renderServices(){
  var used={};
  state.transactions.forEach(function(t){ (t.lineItems||[]).forEach(function(li){ if(li.serviceId) used[li.serviceId]=(used[li.serviceId]||0)+1; }); });
  $("svc-body").innerHTML = state.services.length ? state.services.map(function(sv){
    return '<tr class="'+(can("inventory",2)?"clickable":"")+'" data-svc="'+sv.id+'"><td class="strong">'+esc(sv.name)+'</td><td class="tiny muted">'+esc(sv.unit||"")+'</td>'+
      '<td class="num">'+money(sv.rate)+'</td><td class="num">'+(used[sv.id]||'<span class="faint">—</span>')+'</td>'+
      '<td>'+(sv.active!==false ? '<span class="pill good">Offered</span>' : '<span class="pill neutral">Retired</span>')+'</td></tr>';
  }).join("") : emptyRow(5, can("inventory",2) ? "No services yet — add installation, programming, site visits…" : "No services listed yet.");
  if(can("inventory",2)) $("svc-body").querySelectorAll("[data-svc]").forEach(function(r){
    r.addEventListener("click", function(){ editService(byId(state.services, r.dataset.svc)); });
  });
}
function editService(sv){
  var isNew=!sv; var d=sv||{name:"", unit:"hour", rate:0, active:true};
  openForm((isNew?"Add":"Edit")+" service", [
    {fields:[{id:"sv-name", label:"Service", value:d.name, placeholder:"Installation"},
             {id:"sv-unit", label:"Charged per", value:d.unit, placeholder:"hour, day, visit, point…"},
             {id:"sv-rate", label:"Rate", type:"number", step:"0.01", value:num(d.rate)}]},
    {fields:[{id:"sv-active", label:"Status", type:"select", options:[{value:"1", label:"Offered on new offers"},{value:"0", label:"Retired"}], value:d.active!==false?"1":"0"}]},
    {note:"Labour lines carry no stock and no cost of goods, so they lift the margin on a project rather than distorting it."}
  ], function(){
    if(!val("sv-name")){ toast("Name the service", true); return false; }
    save("services", isNew?null:sv.id, {name:val("sv-name"), unit:val("sv-unit")||"hour", rate:valNum("sv-rate"), active:val("sv-active")==="1"},
      function(){ toast("Service saved"); });
  }, isNew ? null : function(){ remove("services", sv.id, sv.name); });
}

/* ---------- Suppliers ---------- */
function renderSuppliers(){
  $("sup-body").innerHTML = state.suppliers.length ? state.suppliers.map(function(s){
    var st=supplierStats(s);
    return '<tr class="clickable" data-sup="'+s.id+'">'+
      '<td class="strong">'+esc(s.name)+'</td><td>'+esc(s.contact||"")+'</td><td class="mono tiny">'+esc(s.phone||"")+'</td>'+
      '<td class="num">'+st.orders+'</td><td class="num">'+money(st.spent)+'</td></tr>';
  }).join("") : emptyRow(5,"No suppliers yet.");
  $("sup-body").querySelectorAll("[data-sup]").forEach(function(r){
    r.addEventListener("click", function(){ editSupplier(byId(state.suppliers, r.dataset.sup)); });
  });
}
function editSupplier(s){
  var isNew=!s; var d=s||{name:"", contact:"", phone:"", email:"", country:"", notes:""};
  openForm((isNew?"Add":"Edit")+" supplier", [
    {fields:[{id:"su-name", label:"Supplier", value:d.name}, {id:"su-contact", label:"Contact person", value:d.contact}]},
    {fields:[{id:"su-phone", label:"Phone", value:d.phone}, {id:"su-email", label:"Email", value:d.email}]},
    {fields:[{id:"su-country", label:"Country", value:d.country}]},
    {fields:[{id:"su-notes", label:"Notes", type:"textarea", value:d.notes}]}
  ], function(){
    if(!val("su-name")){ toast("Name is required", true); return false; }
    save("suppliers", isNew?null:s.id, {name:val("su-name"), contact:val("su-contact"), phone:val("su-phone"),
      email:val("su-email"), country:val("su-country"), notes:val("su-notes")}, function(){ toast("Supplier saved"); });
  }, isNew ? null : function(){ remove("suppliers", s.id, s.name); });
}

/* ============================================================
   20. CONTACTS
   ============================================================ */
function tierById(id){ return id ? byId(state.tiers||[], id) : null; }
function tierLabel(c){ var t=tierById(c.tierId); return t ? (t.code||t.name) : ""; }
function effectiveDiscount(c){ var t=tierById(c.tierId); return 1-(1-(t?num(t.discountPct):0))*(1-num(c.discountPct)); }
function tierYearBilled(tierId){
  var yr=todayISO().slice(0,4);
  var ids=state.clients.filter(function(c){ return c.tierId===tierId; }).map(function(c){ return c.id; });
  return sum(state.transactions.filter(function(t){
    return ids.indexOf(t.clientId)>=0 && isLive(t) && isBilled(t) && String(txRecognisedDate(t)||"").slice(0,4)===yr;
  }), baseOf(txTotal));
}
function renderTiers(){
  var rows=state.tiers||[];
  $("tiers-body").innerHTML = rows.length ? rows.map(function(t){
    var n=state.clients.filter(function(c){ return c.tierId===t.id; }).length, billed=tierYearBilled(t.id);
    var tgt=num(t.targetYear);
    return '<tr class="clickable" data-tier="'+t.id+'"><td class="strong">'+esc(t.name)+(t.code?' <span class="pill neutral">'+esc(t.code)+'</span>':'')+
      (t.active?'':' <span class="pill neutral">inactive</span>')+'</td>'+
      '<td class="tiny muted">'+esc(t.basis==="Dealer"?"Dealer prices":"End-user prices")+'</td>'+
      '<td class="num">'+(num(t.discountPct)>0?pct(t.discountPct,1):'<span class="faint">—</span>')+'</td>'+
      '<td class="num">'+n+'</td><td class="num">'+money0(billed)+'</td>'+
      '<td class="num">'+(tgt>0?money0(tgt)+' <span class="tiny faint">('+Math.round(billed/tgt*100)+'%)</span>':'<span class="faint">—</span>')+'</td></tr>';
  }).join("") : emptyRow(6,"No tiers yet. Without one, a contact is priced by its type.");
  $("tiers-body").querySelectorAll("[data-tier]").forEach(function(r){
    r.addEventListener("click", function(){ if(can("settings",2)) editTier(tierById(r.dataset.tier)); });
  });
}
function editTier(t){
  var isNew=!t; var d=t||{name:"", code:"", basis:"Dealer", discountPct:0, targetYear:0, active:true};
  openForm((isNew?"Add":"Edit")+" price tier", [
    {fields:[{id:"tr-name", label:"Tier name", value:d.name, placeholder:"Dealer Gold"},
             {id:"tr-code", label:"Short code", value:d.code, placeholder:"DG"}]},
    {fields:[{id:"tr-basis", label:"Priced from", type:"select", options:[{value:"End user",label:"End-user prices"},{value:"Dealer",label:"Dealer prices"}], value:d.basis},
             {id:"tr-disc", label:"Channel discount (%)", type:"number", step:"0.1", min:0, value:r2(num(d.discountPct)*100)}]},
    {fields:[{id:"tr-target", label:"Yearly turnover target ($)", type:"number", step:"1", min:0, value:num(d.targetYear)},
             {id:"tr-active", label:"Status", type:"select", options:[{value:"1",label:"Active"},{value:"0",label:"Inactive (hidden on contacts)"}], value:d.active?"1":"0"}]},
    {note:"Contacts in this tier are quoted from the chosen price column, less the channel discount. A contact's own extra discount stacks on top."}
  ], function(){
    if(!val("tr-name")){ toast("Tier name is required", true); return false; }
    var disc=valNum("tr-disc"); if(disc<0||disc>100){ toast("Discount must be between 0 and 100%", true); return false; }
    save("price_tiers", isNew?null:t.id, {name:val("tr-name"), code:val("tr-code"), basis:val("tr-basis"),
      discountPct:disc/100, targetYear:valNum("tr-target"), active:val("tr-active")==="1"},
      function(){ toast("Tier saved"); });
  }, isNew ? null : function(){ remove("price_tiers", t.id, t.name); });
}
/* ============================================================
   PROJECTS: the place being fitted, linked to its price offers.
   Its number is its offer's number; its stage is where that offer is.
   ============================================================ */
var PROJECT_TYPES=["Apartment","Villa","Building","Office","Shop"];
function projectById(id){ return byId(state.projects||[], id); }
/* The offers of a project: the newest version of each. */
function projectOffers(p){
  var seen={};
  return sortBy((state.transactions||[]).filter(function(t){ return t.projectId===p.id && !isSuperseded(t); }), function(t){ return t.createdAt||""; })
    .filter(function(t){ var r=rootRefOf(t); if(seen[r]) return false; seen[r]=true; return true; });
}
/* The offer the project is numbered and staged by: the first one still going, else the first one. */
function projectMain(p){
  var offers=projectOffers(p);
  return offers.filter(isLive)[0] || offers[0] || null;
}
function projectNumber(p){ var m=projectMain(p); return m ? rootRefOf(m) : ""; }
/* After the offer is delivered the project goes on: installation, programming, support, handover. */
var WORK_STAGES=["Installation","Programming","Support","Handover"];
var PROJECT_PATH=["Quotation","Agreement","Invoiced","Delivered"].concat(WORK_STAGES);
function projectDelivered(p){ var m=projectMain(p); return !!(m && m.status==="Delivered"); }
function projectStageName(p){
  var m=projectMain(p); if(!m) return "";
  return m.status==="Delivered" && p.workStage ? p.workStage : m.status;
}
function projectStage(p){
  var m=projectMain(p); if(!m) return '<span class="pill neutral">No offer yet</span>';
  return m.status==="Delivered" && p.workStage ? stagePill(p.workStage) : dealStage(m);
}
function projectNextStage(p){
  if(!projectDelivered(p)) return null;
  var i=WORK_STAGES.indexOf(p.workStage||"");
  return i<WORK_STAGES.length-1 ? WORK_STAGES[i+1] : null;
}
function setProjectStage(p, stage, msg){
  send("PUT", "projects/"+p.id, {workStage:stage}, function(){ openProject(p.id); }, msg);
}
/* The whole way from quotation to handover, with the project's place on it. */
function projectPathHtml(p){
  var now=projectStageName(p), at=PROJECT_PATH.indexOf(now), cancelled=now==="Cancelled";
  return '<div style="display:flex; flex-wrap:wrap; gap:4px; align-items:center">'+PROJECT_PATH.map(function(s, i){
    var done=!cancelled && at>=0 && i<at, here=i===at;
    return '<span class="tiny" style="padding:3px 8px; border-radius:999px; '+
      (here ? 'background:var(--text); color:var(--bg); font-weight:600' : (done ? 'background:var(--line)' : 'color:var(--text-3); border:1px dashed var(--line-strong)'))+'">'+
      (done ? '✓ ' : '')+esc(s)+'</span>'+(i<PROJECT_PATH.length-1 ? '<span class="tiny faint">›</span>' : '');
  }).join("")+'</div>';
}
function projectPlace(p){ return (p.city ? p.city+" · " : "")+(p.region==="48 Region" ? "48 (Inside)" : "West Bank"); }

var projectF={q:"", region:"", city:"", stage:""};
function projectFilterOn(){ return Object.keys(projectF).some(function(k){ return !!projectF[k]; }); }
document.querySelectorAll("[data-pf]").forEach(function(inp){
  inp.addEventListener("input", function(){ projectF[inp.dataset.pf]=inp.value; renderProjects(); });
});
$("pf-clear").addEventListener("click", function(){
  Object.keys(projectF).forEach(function(k){ projectF[k]=""; });
  document.querySelectorAll("[data-pf]").forEach(function(inp){ inp.value=""; });
  renderProjects();
});
function projectCities(){
  var seen={}, out=[];
  (state.projects||[]).forEach(function(p){ var c=(p.city||"").trim(); if(c && !seen[c.toLowerCase()]){ seen[c.toLowerCase()]=1; out.push(c); } });
  return out.sort(function(a,b){ return a.localeCompare(b); });
}
function renderProjects(){
  var all=state.projects||[];
  var citySel=document.querySelector('[data-pf="city"]');
  citySel.innerHTML='<option value="">All cities</option>'+projectCities().map(function(c){ return '<option>'+esc(c)+'</option>'; }).join("");
  citySel.value=projectF.city;
  $("pf-clear").hidden=!projectFilterOn();
  var going=all.filter(function(p){ var s=projectStageName(p); return s && s!=="Handover" && s!=="Cancelled"; });
  $("projects-figs").innerHTML =
    figure("Projects", String(all.length)) +
    figure("In progress", String(going.length)) +
    figure("Without an offer", String(all.filter(function(p){ return !projectMain(p); }).length));

  var f=state.filters.projects, pf=projectF;
  var rows=all.filter(function(p){ return f==="all" || p.type===f; });
  var before=rows.length;
  rows=rows.filter(function(p){
    if(pf.region && p.region!==pf.region) return false;
    if(pf.city && (p.city||"").trim().toLowerCase()!==pf.city.toLowerCase()) return false;
    var st=projectStageName(p);
    if(pf.stage==="none" ? !!st : (pf.stage && st!==pf.stage)) return false;
    var c=clientById(p.clientId);
    return matchesQ(pf.q, [p.name, p.city, p.region, p.type, p.notes, c && c.name, projectNumber(p)].concat(projectOffers(p).map(function(t){ return t.refNo+" "+(t.clientName||"")+" "+(t.site||""); })));
  });
  $("pf-count").textContent = projectFilterOn() ? rows.length+" of "+before : "";
  $("projects-body").innerHTML = rows.length ? rows.map(function(p){
    var c=clientById(p.clientId), m=projectMain(p), n=projectOffers(p).length;
    return '<tr class="clickable" data-pj="'+p.id+'">'+
      '<td class="mono">'+(m ? esc(rootRefOf(m)) : '<span class="faint">—</span>')+(n>1 ? '<div class="tiny faint">+'+(n-1)+' more offer'+(n>2?'s':'')+'</div>' : '')+'</td>'+
      '<td class="strong">'+esc(p.name)+'</td>'+
      '<td><span class="pill neutral">'+esc(p.type)+'</span></td>'+
      '<td class="tiny muted">'+esc(projectPlace(p))+'</td>'+
      '<td class="tiny">'+esc(c ? c.name : (m ? m.clientName||"" : ""))+'</td>'+
      '<td>'+projectStage(p)+'</td>'+
      '<td class="tiny muted" style="max-width:260px">'+(p.notes ? esc(p.notes.length>90 ? p.notes.slice(0,90)+"…" : p.notes) : '<span class="faint">—</span>')+'</td></tr>';
  }).join("") : emptyRow(7, projectFilterOn()||f!=="all" ? "No project matches." : "No projects yet. Add one, or make one from a price offer.");
  $("projects-body").querySelectorAll("[data-pj]").forEach(function(r){
    r.addEventListener("click", function(){ openProject(r.dataset.pj); });
  });
}
function openProject(id){
  var p=projectById(id); if(!p) return;
  var c=clientById(p.clientId), offers=projectOffers(p);
  var html=
    '<div class="grid g3">'+
      '<div class="kv"><span class="k">Number</span><span class="v mono">'+esc(projectNumber(p)||"—")+'</span></div>'+
      '<div class="kv"><span class="k">Stage</span><span class="v">'+projectStage(p)+'</span></div>'+
      '<div class="kv"><span class="k">Type</span><span class="v">'+esc(p.type)+'</span></div>'+
      '<div class="kv"><span class="k">Region</span><span class="v">'+esc(p.region==="48 Region" ? "48 (Inside)" : "West Bank")+'</span></div>'+
      '<div class="kv"><span class="k">City</span><span class="v">'+esc(p.city||"—")+'</span></div>'+
      '<div class="kv"><span class="k">Client</span><span class="v">'+esc(c ? c.name : "—")+'</span></div>'+
    '</div>'+
    '<div class="section"><p class="eyebrow">Progress</p>'+projectPathHtml(p)+
      (projectDelivered(p) ? '<div style="display:flex; gap:8px; margin-top:10px; align-items:center; flex-wrap:wrap">'+
        (projectNextStage(p) ? '<button class="btn sm primary" type="button" id="pj-next">Move to '+esc(projectNextStage(p))+'</button>' : '<span class="tiny">Handed over'+(p.workStageDate ? ' on '+fmtDate(p.workStageDate) : '')+'.</span>')+
        (p.workStage ? '<button class="btn quiet sm" type="button" id="pj-back">Step back</button>' : '')+
        (p.workStage && p.workStageDate && p.workStage!=="Handover" ? '<span class="tiny faint">'+esc(p.workStage)+' since '+fmtDate(p.workStageDate)+'</span>' : '')+
      '</div>' : '<p class="tiny faint" style="margin-top:8px">Installation, programming, support and handover follow once the offer is delivered.</p>')+
    '</div>'+
    '<div class="section"><p class="eyebrow">Notes</p><p class="tiny" style="white-space:pre-wrap">'+(p.notes ? esc(p.notes) : '<span class="faint">No notes.</span>')+'</p></div>'+
    '<div class="section"><p class="eyebrow">Price offers</p><div class="panel"><div class="table-wrap"><table>'+
      '<thead><tr><th>Reference</th><th>Client</th><th>Stage</th><th class="num">Total</th><th></th></tr></thead><tbody>'+
      (offers.length ? offers.map(function(t){
        return '<tr class="clickable" data-t="'+t.id+'"><td class="mono">'+esc(t.refNo)+'</td><td class="tiny">'+esc(t.clientName||"")+'</td><td>'+dealStage(t)+'</td>'+
          '<td class="num">'+inCur(t,txTotal(t))+'</td>'+
          '<td style="width:1%"><button class="btn quiet sm" type="button" data-unlink="'+t.id+'" title="Unlink this offer from the project">Unlink</button></td></tr>';
      }).join("") : emptyRow(5, "No offer linked yet."))+
    '</tbody></table></div></div></div>'+
    '<div style="display:flex; gap:8px; flex-wrap:wrap">'+
      '<button class="btn sm" type="button" id="pj-edit">Edit project</button>'+
      '<button class="btn sm" type="button" id="pj-link">Link an existing offer</button>'+
      '<button class="btn sm primary" type="button" id="pj-offer">New offer for this project</button>'+
    '</div>';
  openDrawer(p.name, html);
  if(!can("projects",2)) dropEls("drawer-body", "#pj-edit, #pj-link, #pj-next, #pj-back, [data-unlink]");
  if(!can("sales",2)) dropEls("drawer-body", "#pj-offer");
  $("drawer-body").querySelectorAll("[data-t]").forEach(function(r){
    r.addEventListener("click", function(e){
      if(e.target.closest("[data-unlink]") || !can("sales")) return;
      closeDrawer(); setView("sales"); openTx(r.dataset.t);
    });
  });
  $("drawer-body").querySelectorAll("[data-unlink]").forEach(function(b){
    b.addEventListener("click", function(){
      var t=byId(state.transactions, b.dataset.unlink);
      send("POST", "transactions/"+t.id+"/project", {projectId:null}, function(){ openProject(p.id); }, rootRefOf(t)+" unlinked from the project");
    });
  });
  if($("pj-edit")) $("pj-edit").addEventListener("click", function(){ closeDrawer(); editProject(p); });
  if($("pj-next")) $("pj-next").addEventListener("click", function(){
    var s=projectNextStage(p); setProjectStage(p, s, p.name+" moved to "+s);
  });
  if($("pj-back")) $("pj-back").addEventListener("click", function(){
    var i=WORK_STAGES.indexOf(p.workStage), s=i>0 ? WORK_STAGES[i-1] : null;
    setProjectStage(p, s, p.name+" is back at "+(s||"Delivered"));
  });
  if($("pj-link")) $("pj-link").addEventListener("click", function(){ linkOfferToProject(p); });
  if($("pj-offer")) $("pj-offer").addEventListener("click", function(){ closeDrawer(); newOfferForProject(p); });
}
/* Offers to choose from: the newest version of each, not already in another project. */
function linkableOffers(p){
  var seen={};
  return sortBy(state.transactions.filter(function(t){ return !isSuperseded(t) && t.projectId!==p.id; }), function(t){ return t.createdAt||""; }, true)
    .filter(function(t){ var r=rootRefOf(t); if(seen[r]) return false; seen[r]=true; return true; });
}
function linkOfferToProject(p){
  var list=linkableOffers(p);
  if(!list.length){ toast("There is no other offer to link", true); return; }
  openForm("Link an offer to "+p.name, [
    {fields:[{id:"pj-pick", label:"Price offer", type:"select", value:list[0].id, options:list.map(function(t){
      var other=t.projectId && projectById(t.projectId);
      return {value:t.id, label:rootRefOf(t)+" · "+(t.clientName||"")+(t.site ? " · "+t.site : "")+" · "+t.status+(other ? "  (now in "+other.name+")" : "")};
    })}]},
    {note:"An offer belongs to one project. Choosing one that is in another project moves it here."}
  ], function(){
    var t=byId(state.transactions, val("pj-pick")); if(!t) return false;
    send("POST", "transactions/"+t.id+"/project", {projectId:Number(p.id)}, function(){ openProject(p.id); }, rootRefOf(t)+" linked to "+p.name);
  });
}
function newOfferForProject(p){
  setView("sales"); openComposer();
  state.offer.projectId=p.id;
  if(p.clientId && clientById(p.clientId)){ $("of-client").value=p.clientId; $("of-sal").value=clientById(p.clientId).salutation||""; applyClientDiscount(); }
  if(p.region) $("of-region").value=p.region;
  if($("of-site") && !$("of-site").value) $("of-site").value=p.name+(p.city ? ", "+p.city : "");
  $("of-title").textContent="New price offer · project "+p.name;
  renderComposer();
}
/* offer: when the project is made from a price offer, it is filled from it and linked to it. */
function editProject(p, offer){
  var isNew=!p;
  var d=p || {name: offer ? (offer.site || offer.clientName || "") : "", type:"Apartment", region: offer ? offer.region : "West Bank", city:"",
    clientId: offer ? (offer.clientId||"") : "", notes:""};
  var clients=[{value:"", label:"—"}].concat(sortBy(state.clients, function(c){ return (c.name||"").toLowerCase(); }).map(function(c){ return {value:c.id, label:c.name}; }));
  openForm(isNew ? (offer ? "New project from "+rootRefOf(offer) : "Add project") : "Edit project", [
    {fields:[{id:"pj-name", label:"Project name", value:d.name},
             {id:"pj-type", label:"Type", type:"select", options:PROJECT_TYPES, value:d.type}]},
    {fields:[{id:"pj-region", label:"Region", type:"select", options:regionChoices("projects", [{value:"West Bank",label:"West Bank (الضفة)"},{value:"48 Region",label:"48 (الداخل)"}]), value:regionOnly("projects")||d.region},
             {id:"pj-city", label:"City (optional)", value:d.city||""}]},
    {fields:[{id:"pj-client", label:"Client (optional)", type:"select", options:clients, value:d.clientId||""}]},
    {fields:[{id:"pj-notes", label:"Notes", type:"textarea", value:d.notes||""}]},
    {note: offer ? "The project takes the number "+rootRefOf(offer)+" and follows that offer's stage." : "The number and the stage come from the price offer linked to the project."}
  ], function(){
    if(!val("pj-name")){ toast("Give the project a name", true); return false; }
    var data={name:val("pj-name"), type:val("pj-type"), region:val("pj-region"), city:val("pj-city")||null,
      clientId:val("pj-client") ? Number(val("pj-client")) : null, notes:val("pj-notes")||null};
    if(offer) data.offerId=Number(offer.id);
    send(isNew ? "POST" : "PUT", "projects"+(isNew ? "" : "/"+p.id), data, function(res){
      if(offer){ openTx(offer.id); return; }
      if(state.view!=="projects") setView("projects");
      openProject(isNew ? res.id : p.id);
    }, isNew ? "Project saved" : "Project updated");
  }, isNew ? null : function(){ remove("projects", p.id, p.name); });
  /* City: the ones already used, offered as you type. */
  var dl=document.createElement("datalist"); dl.id="pj-cities";
  dl.innerHTML=projectCities().map(function(c){ return '<option value="'+esc(c)+'">'; }).join("");
  $("form-body").appendChild(dl); $("pj-city").setAttribute("list","pj-cities");
}
/* From the deal: which project the offer is for, or a new one made from it. */
function offerProjectHtml(t){
  if(!can("projects")) return "";
  var p=t.projectId && projectById(t.projectId);
  // Linked to a project this account cannot see (someone else's): say so, change nothing.
  if(t.projectId && !p) return '<div class="panel" style="padding:10px 14px"><div class="tiny"><span class="muted">Project:</span> <span class="faint">linked to a project made by someone else</span></div></div>';
  return '<div class="panel" style="padding:10px 14px; display:flex; gap:10px; align-items:center; justify-content:space-between; flex-wrap:wrap">'+
    '<div class="tiny"><span class="muted">Project:</span> '+(p ? '<a href="#" id="tx-proj-open" class="strong">'+esc(p.name)+'</a> <span class="faint">· '+esc(p.type)+' · '+esc(projectPlace(p))+'</span>' : '<span class="faint">not linked</span>')+'</div>'+
    '<div style="display:flex; gap:6px">'+
      '<button class="btn sm" type="button" id="tx-proj-link">'+(p ? "Change" : "Link to a project")+'</button>'+
      (p ? '' : '<button class="btn sm" type="button" id="tx-proj-new">Create project</button>')+
    '</div></div>';
}
function wireOfferProject(t){
  var p=t.projectId && projectById(t.projectId);
  if($("tx-proj-open")) $("tx-proj-open").addEventListener("click", function(e){ e.preventDefault(); closeDrawer(); setView("projects"); openProject(p.id); });
  if($("tx-proj-new")) $("tx-proj-new").addEventListener("click", function(){ editProject(null, t); });
  if($("tx-proj-link")) $("tx-proj-link").addEventListener("click", function(){
    var list=sortBy(state.projects||[], function(x){ return (x.name||"").toLowerCase(); });
    openForm("Project for "+rootRefOf(t), [
      {fields:[{id:"tx-proj-pick", label:"Project", type:"select", value:t.projectId||"",
        options:[{value:"", label:"— none —"}].concat(list.map(function(x){ return {value:x.id, label:x.name+" · "+x.type+" · "+projectPlace(x)}; }))}]},
      {html:'<p class="tiny muted">Not in the list? <a href="#" id="tx-proj-make">Create a new project from this offer</a>.</p>'}
    ], function(){
      var v=val("tx-proj-pick");
      if((v||null)===(t.projectId||null)) return;
      send("POST", "transactions/"+t.id+"/project", {projectId:v ? Number(v) : null}, function(){ openTx(t.id); }, v ? "Linked to "+projectById(v).name : "Unlinked from the project");
    });
    $("tx-proj-make").addEventListener("click", function(e){ e.preventDefault(); closeForm(); editProject(null, t); });
  });
}
/* Search and filters on top of the Everyone / Dealers / … buttons. */
var contactF={q:"", region:"", tier:"", title:""};
function contactFilterOn(){ return Object.keys(contactF).some(function(k){ return !!contactF[k]; }); }
document.querySelectorAll("[data-cf]").forEach(function(inp){
  inp.addEventListener("input", function(){ contactF[inp.dataset.cf]=inp.value; renderContacts(); });
});
$("cf-clear").addEventListener("click", function(){
  Object.keys(contactF).forEach(function(k){ contactF[k]=""; });
  document.querySelectorAll("[data-cf]").forEach(function(inp){ inp.value=""; });
  renderContacts();
});
/* Contact types: the fixed three, and the company's own with the price column each uses. */
function contactTypesForm(){
  var rows=contactTypes().filter(function(x){ return !x.fixed; }).map(function(x){ return {name:x.name, basis:x.basis, was:x.name}; });
  var used=function(n){ return state.clients.filter(function(c){ return c.type===n; }).length; };
  function draw(){
    $("ct-box").innerHTML='<p class="tiny muted" style="margin:0 0 8px">Always there: End User (end-user prices), Dealer (dealer prices), Partner (end-user prices).</p>'+
      (rows.length ? rows.map(function(r, i){
        var n=r.was ? used(r.was) : 0;
        return '<div class="mrow" style="grid-template-columns:1fr 170px 70px 36px; margin-bottom:6px" data-i="'+i+'">'+
          '<input data-f="name" type="text" value="'+esc(r.name)+'" placeholder="e.g. Contractor">'+
          '<select data-f="basis"><option value="End user"'+(r.basis!=="Dealer"?" selected":"")+'>End-user prices</option><option value="Dealer"'+(r.basis==="Dealer"?" selected":"")+'>Dealer prices</option></select>'+
          '<span class="tiny muted">'+n+' contact'+(n===1?"":"s")+'</span>'+
          '<button class="btn quiet sm" type="button" data-f="rm" aria-label="Remove type"'+(n?' disabled title="Give these contacts another type first"':'')+'>×</button></div>';
      }).join("") : '<p class="tiny muted">No types of your own yet.</p>')+
      '<button class="btn sm" type="button" id="ct-add" style="margin-top:6px">Add a type</button>';
    $("ct-box").querySelectorAll(".mrow[data-i]").forEach(function(row){
      var r=rows[Number(row.dataset.i)];
      row.querySelectorAll("[data-f]").forEach(function(el){
        var f=el.dataset.f;
        if(f==="rm"){ el.addEventListener("click", function(){ rows.splice(Number(row.dataset.i),1); draw(); }); return; }
        el.addEventListener("input", function(){ r[f]=el.value; });
        el.addEventListener("change", function(){ r[f]=el.value; });
      });
    });
    $("ct-add").addEventListener("click", function(){ rows.push({name:"", basis:"End user", was:null}); draw(); var ins=$("ct-box").querySelectorAll('input[data-f="name"]'); if(ins.length) ins[ins.length-1].focus(); });
  }
  openForm("Contact types", [{html:'<div id="ct-box"></div>'},
    {note:"A type decides which price column the offer builder starts from (a price tier on the contact still comes first). Renaming a type renames it on its contacts."}], function(){
    var out=rows.filter(function(r){ return (r.name||"").trim(); }).map(function(r){ return {name:r.name.trim(), basis:r.basis, was:r.was||null}; });
    send("PUT", "contact_types", {types:out}, function(){ closeForm(); }, "Contact types saved");
    return false;
  });
  draw();
}
$("ct-open").addEventListener("click", contactTypesForm);
function renderContacts(){
  renderTiers();
  /* The company's own contact types get a filter button too. */
  var seg=$("contacts-filter");
  seg.querySelectorAll("[data-custom]").forEach(function(b){ b.remove(); });
  contactTypes().filter(function(x){ return !x.fixed; }).forEach(function(x){
    var b=document.createElement("button"); b.type="button"; b.dataset.f=x.name; b.dataset.custom="1"; b.textContent=x.name;
    b.setAttribute("aria-pressed", String(state.filters.contacts===x.name)); seg.appendChild(b);
  });
  if(state.filters.contacts!=="all" && !contactTypes().some(function(x){ return x.name===state.filters.contacts; })){
    state.filters.contacts="all"; seg.querySelectorAll("button").forEach(function(b){ b.setAttribute("aria-pressed", String(b.dataset.f==="all")); });
  }
  var tierSel=document.querySelector('[data-cf="tier"]');
  tierSel.innerHTML='<option value="">All price tiers</option><option value="none">No tier</option>'+(state.tiers||[]).map(function(t){
    return '<option value="'+t.id+'">'+esc(t.name)+'</option>'; }).join("");
  tierSel.value=contactF.tier;
  $("cf-clear").hidden=!contactFilterOn();
  var dealers=state.clients.filter(function(c){ return c.type==="Dealer"; });
  $("contacts-figs").innerHTML =
    figure("Contacts", String(state.clients.length)) +
    figure("Dealers", String(dealers.length));

  var f=state.filters.contacts;
  var rows=state.clients.filter(function(c){
    if(f==="all") return true;
    return c.type===f;
  });
  var before=rows.length, cf=contactF;
  rows=rows.filter(function(c){
    if(cf.region && c.region!==cf.region) return false;
    if(cf.tier==="none" ? !!c.tierId : (cf.tier && c.tierId!==cf.tier)) return false;
    if(cf.title==="none" ? !!c.salutation : (cf.title && c.salutation!==cf.title)) return false;
    return matchesQ(cf.q, [c.name, c.salutation, c.phone, c.email, c.notes, c.region, c.type, tierLabel(c)]);
  });
  $("cf-count").textContent = contactFilterOn() ? rows.length+" of "+before : "";
  rows=sortBy(rows, function(c){ return clientStats(c).outstanding; }, true);

  $("contacts-body").innerHTML = rows.length ? rows.map(function(c){
    var st=clientStats(c);
    return '<tr class="clickable" data-c="'+c.id+'">'+
      '<td class="strong">'+esc(c.name)+(c.phone?'<div class="tiny faint mono">'+esc(c.phone)+'</div>':'')+'</td>'+
      '<td><span class="pill '+(c.type==="Dealer"?"accent":(c.type==="Partner"?"info":"neutral"))+'">'+esc(c.type||"")+'</span></td>'+
      '<td class="tiny muted">'+esc(c.region||"")+'</td>'+
      '<td class="num">'+(tierLabel(c)?'<span class="pill info">'+esc(tierLabel(c))+'</span> ':'')+(effectiveDiscount(c)>0.00001?pct(effectiveDiscount(c),1):'<span class="faint">—</span>')+'</td>'+
      '<td class="num">'+st.deals+'</td><td class="num">'+money0(st.billed)+'</td>'+
      '<td class="num '+(st.outstanding>0.004?"strong":"")+'">'+(st.outstanding>0.004?money(st.outstanding):'<span class="faint">—</span>')+'</td>'+
      '<td class="tiny muted">'+(st.last?fmtDate(txRecognisedDate(st.last)):"—")+'</td></tr>';
  }).join("") : emptyRow(8, contactFilterOn() ? "Nobody matches the search." : "Nobody here yet.");
  $("contacts-body").querySelectorAll("[data-c]").forEach(function(r){
    r.addEventListener("click", function(){ openContact(r.dataset.c); });
  });
}
/* On an agreed offer: its warranty, and a way to change its length or start. */
function offerWarrantyHtml(t){
  if(!isAgreed(t)) return "";
  var w=txWarranty(t);
  return '<div class="panel" style="padding:10px 14px; display:flex; gap:10px; align-items:center; justify-content:space-between; flex-wrap:wrap">'+
    '<div class="tiny"><span class="muted">Warranty:</span> '+(!w.months ? '<b>none</b> ' : (w.start ? '<b>'+w.months+' months</b> from '+fmtDate(w.start)+' to '+fmtDate(w.until)+' ' : '<b>'+w.months+' months</b> '))+warrantyPill(w)+'</div>'+
    (can("sales",2) ? '<button class="btn sm" type="button" id="tx-warranty">Change</button>' : '')+'</div>';
}
function warrantyForm(t){
  var w=txWarranty(t);
  openForm("Warranty · "+rootRefOf(t), [
    {fields:[{id:"wf-months", label:"Months (empty: the usual "+num(state.settings.warrantyMonths)+"; 0: none)", type:"number", step:"1", value:t.warrantyMonths==null ? "" : t.warrantyMonths},
             {id:"wf-start", label:"Starts on (empty: the day it is delivered)", type:"date", value:t.warrantyStart||""}]},
    {note:"Now: "+(!w.months ? "no warranty" : (w.start ? w.months+" months from "+fmtDate(w.start)+", until "+fmtDate(w.until) : w.months+" months, starting when it is delivered"))+"."}
  ], function(){
    send("PUT", "transactions/"+t.id+"/warranty", {months:val("wf-months")==="" ? null : valNum("wf-months"), start:val("wf-start")||null},
      function(){ openTx(t.id); }, "Warranty saved");
  });
}
/* On a contact: what they have under warranty, and their service requests. */
function contactWarrantyHtml(c){
  if(!can("service")) return "";
  var rows=warrantyRows().filter(function(r){ return r.t.clientId===c.id; });
  var reqs=(state.serviceRequests||[]).filter(function(r){ return r.clientId===c.id; });
  if(!rows.length && !reqs.length) return "";
  return '<div class="section"><p class="eyebrow">Warranty</p><div class="panel"><div class="table-wrap"><table><tbody>'+
    rows.map(function(r){
      return '<tr><td><span class="mono">'+esc(r.t.refNo)+'</span><div class="tiny faint">'+esc(itemsSummary(r.t))+' · from '+fmtDate(r.start)+'</div></td>'+
        '<td style="text-align:right">'+(r.until ? '<span class="tiny mono muted">'+fmtDate(r.until)+'</span> ' : '')+warrantyPill(r)+'</td></tr>';
    }).join("")+
    (reqs.length ? '<tr><td colspan="2" class="tiny muted">'+reqs.length+' service request'+(reqs.length>1?'s':'')+(reqs.filter(function(r){ return r.status!=="done"; }).length ? ', '+reqs.filter(function(r){ return r.status!=="done"; }).length+' open' : '')+'</td></tr>' : '')+
  '</tbody></table></div></div></div>';
}
function dealTable(title, rows, none){
  return '<div class="section"><p class="eyebrow">'+esc(title)+' <span class="faint">· '+rows.length+'</span></p><div class="panel"><div class="table-wrap"><table>'+
    '<thead><tr><th>Reference</th><th>Stage</th><th>Date</th><th class="num">Total</th><th class="num">Balance</th></tr></thead><tbody>'+
    (rows.length ? rows.map(function(t){
      return '<tr class="clickable" data-t="'+t.id+'"><td class="mono">'+esc(t.refNo)+'</td><td>'+dealStage(t)+'</td>'+
        '<td class="tiny muted">'+fmtDate(txRecognisedDate(t))+'</td><td class="num">'+inCur(t,txTotal(t))+'</td>'+
        '<td class="num">'+(!isAgreed(t) ? '<span class="tiny faint" title="Not agreed yet, so nothing is owed">not agreed</span>'
          : (txBalance(t)>0.004?inCur(t,txBalance(t)):'<span class="faint">—</span>'))+'</td></tr>';
    }).join("") : emptyRow(5, none))+
    '</tbody>'+
    /* The list's own total and what is still owed on it, in dollars (as the figures above). */
    (rows.length ? '<tfoot><tr class="strong"><td colspan="3">Total agreed · '+esc(title.toLowerCase())+'</td>'+
      '<td class="num">'+money(dealsBilled(rows))+'</td><td class="num">'+money(dealsOwed(rows))+'</td></tr></tfoot>' : '')+
  '</table></div></div></div>';
}
/* Only what the client agreed to (Agreement, invoiced, delivered) counts toward these totals. */
function dealsBilled(rows){ return sum(rows.filter(isAgreed), baseOf(txTotal)); }
function dealsOwed(rows){ return sum(rows.filter(isAgreed), function(t){ return Math.max(0, toBase(t, txBalance(t))); }); }
/* A sales order: the client, the items, and out of the door the same day. */
function openSalesOrder(client){
  openComposer(null, "order");
  if(client){ $("of-client").value=client.id; if(client.region) $("of-region").value=client.region; $("of-sal").value=client.salutation||""; applyClientDiscount(); }
  renderComposer();
}
function openContact(id){
  var c=clientById(id); if(!c) return;
  var st=clientStats(c), rows=sortBy(txForClient(id), function(t){ return txRecognisedDate(t)||""; }, true);
  var offers=rows.filter(function(t){ return t.kind!=="order"; }), orders=rows.filter(function(t){ return t.kind==="order"; });
  var html=
    '<div class="figures three" style="border-radius:var(--radius)">'+
      figure("Agreed", money0(st.billed))+figure("Paid", money0(st.paid))+figure("Outstanding", money0(st.outstanding))+
    '</div>'+
    '<div class="grid g3">'+
      '<div class="kv"><span class="k">Type</span><span class="v">'+esc(c.type||"")+'</span></div>'+
      '<div class="kv"><span class="k">Region</span><span class="v">'+esc(c.region||"")+'</span></div>'+
      '<div class="kv"><span class="k">Price tier</span><span class="v">'+(tierById(c.tierId)?esc(tierById(c.tierId).name)+' · '+(tierById(c.tierId).basis==="Dealer"?"dealer prices":"end-user prices"):"— (priced by type)")+'</span></div>'+
      '<div class="kv"><span class="k">Discount</span><span class="v">'+pct(effectiveDiscount(c),1)+
        (tierById(c.tierId)&&num(c.discountPct)>0?' <span class="tiny faint">('+pct(tierById(c.tierId).discountPct,1)+' tier + '+pct(c.discountPct,1)+' extra)</span>':'')+'</span></div>'+
      '<div class="kv"><span class="k">Phone</span><span class="v">'+esc(c.phone||"—")+'</span></div>'+
      '<div class="kv"><span class="k">Deals</span><span class="v">'+st.deals+'</span></div>'+
      '<div class="kv"><span class="k">Last activity</span><span class="v">'+(st.last?fmtDate(txRecognisedDate(st.last)):"—")+'</span></div>'+
    '</div>'+
    (c.notes?'<p class="tiny muted">'+esc(c.notes)+'</p>':'')+
    /* Price offers and sales orders, each in its own list. */
    dealTable("Price offers", offers, "No price offers for this contact yet.")+
    dealTable("Sales orders", orders, "No sales orders for this contact yet.")+
    /* What the contact still owes, from each list and altogether. */
    '<div class="totals" style="margin-left:auto; width:min(100%, 380px)">'+
      '<div class="r"><span class="l">Still owed on price offers</span><span class="mono">'+money(dealsOwed(offers))+'</span></div>'+
      '<div class="r"><span class="l">Still owed on sales orders</span><span class="mono">'+money(dealsOwed(orders))+'</span></div>'+
      '<div class="r grand"><span class="l">Still owed altogether</span><span class="v" style="margin-left:16px">'+money(dealsOwed(offers)+dealsOwed(orders))+'</span></div>'+
    '</div>'+
    '<div style="display:flex; gap:8px; flex-wrap:wrap"><button class="btn sm" type="button" id="c-edit">Edit contact</button>'+
      '<button class="btn sm primary" type="button" id="c-offer">New offer for '+esc(c.name)+'</button>'+
      '<button class="btn sm" type="button" id="c-order">New sales order</button>'+
      '<button class="btn sm" type="button" id="c-service">New service request</button>'+
      '<button class="btn sm" type="button" id="c-wa">WhatsApp</button></div>'+
    contactWarrantyHtml(c);
  openDrawer(c.name, html);
  if(!can("contacts",2)) dropEls("drawer-body", "#c-edit");
  if(!can("sales",2)) dropEls("drawer-body", "#c-offer, #c-order");
  if(!can("service",2)) dropEls("drawer-body", "#c-service");
  if($("c-wa")) $("c-wa").addEventListener("click", function(){ closeDrawer(); whatsappForm(c, null); });
  if($("c-service")) $("c-service").addEventListener("click", function(){ closeDrawer(); editServiceRequest(null, {clientId:c.id}); });
  if($("c-order")) $("c-order").addEventListener("click", function(){ closeDrawer(); setView("sales"); openSalesOrder(c); });
  $("drawer-body").querySelectorAll("[data-t]").forEach(function(r){
    r.addEventListener("click", function(){ if(!can("sales")) return; closeDrawer(); setView("sales"); openTx(r.dataset.t); });
  });
  if($("c-edit")) $("c-edit").addEventListener("click", function(){ closeDrawer(); editClient(c); });
  if($("c-offer")) $("c-offer").addEventListener("click", function(){
    closeDrawer(); openComposer();
    $("of-client").value=c.id; if(c.region) $("of-region").value=c.region; $("of-sal").value=c.salutation||""; applyClientDiscount(); renderComposer();
  });
}
function editClient(c, onAdded, preset){
  var isNew=!c; var d=c||Object.assign({name:"", salutation:"", type:"End User", region:"West Bank", discountPct:0, phone:"", email:"", notes:"", tierId:""}, preset||{});
  var tiers=[{value:"",label:"None — priced by type"}].concat((state.tiers||[]).filter(function(t){ return t.active || t.id===d.tierId; })
    .map(function(t){ return {value:t.id, label:t.name+" · "+(t.basis==="Dealer"?"dealer":"end-user")+" prices"+(num(t.discountPct)>0?" − "+pct(t.discountPct,1):"")}; }));
  openForm((isNew?"Add":"Edit")+" contact", [
    {fields:[{id:"c-sal", label:"Title", type:"select", value:d.salutation||"",
              options:[{value:"",label:"— (a company)"},{value:"Mr.",label:"Mr."},{value:"Mrs.",label:"Mrs."},{value:"Ms.",label:"Ms."}]},
             {id:"c-name", label:"Name", value:d.name}]},
    {fields:[
             {id:"c-type", label:"Type", type:"select", options:contactTypes().map(function(x){ return x.name; }).concat(d.type && !contactTypes().some(function(x){ return x.name===d.type; }) ? [d.type] : []), value:d.type},
             {id:"c-region", label:"Region", type:"select", options:regionChoices("contacts", ["West Bank","48 Region"]), value:regionOnly("contacts")||d.region}]},
    {fields:[{id:"c-tier", label:"Price tier", type:"select", options:tiers, value:d.tierId||""},
             {id:"c-disc", label:"Extra discount on top (%)", type:"number", step:"0.1", value:r2(num(d.discountPct)*100)}]},
    {fields:[{id:"c-phone", label:"Phone", value:d.phone},
             {id:"c-email", label:"Email", value:d.email}]},
    {fields:[{id:"c-notes", label:"Notes", type:"textarea", value:d.notes}]},
    {note:"Region and the tier (or the type, without a tier) decide which price column the offer builder uses."}
  ], function(){
    if(!val("c-name")){ toast("Name is required", true); return false; }
    save("clients", isNew?null:c.id, {name:val("c-name"), salutation:val("c-sal")||null, type:val("c-type"), region:val("c-region"),
      tierId:val("c-tier")?Number(val("c-tier")):null, discountPct:valNum("c-disc")/100, phone:val("c-phone"), email:val("c-email"), notes:val("c-notes")},
      function(res){ toast("Contact saved"); if(onAdded && res && res.id) onAdded(res.id); });
  }, isNew ? null : function(){ remove("clients", c.id, c.name); });
}

/* ============================================================
   COVER PRINTING: blank covers printed with each client's icons,
   from the deal's list to the printer and to the client
   ============================================================ */
var PJ_STEP={list:["Print list","neutral"], to_print:["To print","warn"], printed:["Printed","good"], delivered:["With the client","neutral"], wasted:["Reprinted","bad"]};
function pjPill(j){ var s=PJ_STEP[j.status]||[j.status,"neutral"]; return '<span class="pill '+s[1]+'">'+s[0]+'</span>'; }
function pjCover(j){
  var c=coverById(j.coverId), r=coverById(j.readyCoverId);
  return (c ? c.name : "—")+(r ? " · from printed stock: "+r.name : "");
}
function dealJobs(t){ return (state.printJobs||[]).filter(function(j){ return j.transactionId===t.id; }); }
/* Base lines with their colour chosen whose covers are not all on the print list yet. */
function unlistedCovers(t){
  var listed={};
  dealJobs(t).forEach(function(j){ if(j.status!=="wasted") listed[j.lineId]=(listed[j.lineId]||0)+num(j.qty); });
  return sum((t.lineItems||[]).filter(function(li){ return li.kind==="combo" && li.coverId; }), function(li){ return Math.max(0, num(li.qty)-(listed[li.id]||0)); });
}
/* On a deal: its covers to print. */
function dealPrintHtml(t){
  if(!isAgreed(t) || !(t.lineItems||[]).some(function(li){ return li.kind==="combo"; })) return "";
  var jobs=dealJobs(t).filter(function(j){ return j.status!=="wasted"; }), more=unlistedCovers(t);
  return '<div class="section"><p class="eyebrow">Covers to print</p>'+
    (jobs.length ? '<div class="panel"><div class="table-wrap"><table><tbody>'+jobs.map(function(j){
      return '<tr class="clickable" data-pj="'+j.id+'"><td>'+esc(j.itemName)+'<div class="tiny faint">'+esc(pjCover(j))+'</div></td>'+
        '<td class="num">'+num(j.qty)+'</td><td class="tiny">'+esc([j.room, j.note].filter(Boolean).join(" · ") || "—")+'</td><td>'+pjPill(j)+'</td></tr>';
    }).join("")+'</tbody></table></div></div>' : '')+
    (can("sales",2) && more ? '<div style="margin-top:8px"><button class="btn sm" type="button" id="tx-print">'+(jobs.length ? "Add the "+more+" more to the print list" : "Make the print list ("+more+" covers)")+'</button></div>' : '')+
    (!jobs.length && !more ? '<p class="tiny muted">Choose the cover colours first: the print list is made from them.</p>' : '')+
  '</div>';
}
function wireDealPrint(t){
  if($("tx-print")) $("tx-print").addEventListener("click", function(){
    send("POST", "transactions/"+t.id+"/print_jobs", null, function(){ openTx(t.id); }, "Added to the print list");
  });
  $("drawer-body").querySelectorAll("[data-pj]").forEach(function(r){
    r.addEventListener("click", function(){ printJobForm(byId(state.printJobs, r.dataset.pj)); });
  });
}
function pjMove(ids, action, extra, msg, done){
  send("POST", "print_jobs/move", Object.assign({ids:ids.map(Number), action:action}, extra||{}), done||null, msg);
}
/* One line of the print list: its room and icons, and what happens to it next. */
function printJobForm(j){
  if(!j) return;
  var t=byId(state.transactions, j.transactionId), blank=coverById(j.coverId);
  var ready=state.covers.filter(function(c){ return c.design && (!blank || (c.line===blank.line && (!blank.size || !c.size || c.size===blank.size))); });
  var groups=[
    {html:'<p class="tiny" style="margin:0">'+esc((t ? rootRefOf(t)+" · "+(t.clientName||"") : ""))+' · '+esc(j.itemName)+' · '+esc(pjCover(j))+' · '+pjPill(j)+
      (j.reprintReason ? '<br><span class="muted">Reprint: '+esc(j.reprintReason)+'</span>' : '')+'</p>'},
    {fields:[{id:"pj-room", label:"Room", value:j.room||""},
             j.status==="list" ? {id:"pj-qty", label:"How many (split: the rest stays on the list)", type:"number", step:"1", value:num(j.qty)} : null]},
    {fields:[{id:"pj-note", label:"Icons on each cover, and any difference from the base", type:"textarea", value:j.note||""}]}
  ];
  if(j.status==="list" && ready.length) groups.push({fields:[{id:"pj-ready", label:"Or take ready printed covers instead", type:"select", value:"",
    options:[{value:"", label:"— print them —"}].concat(ready.map(function(c){ return {value:c.id, label:c.name+" · "+c.design+" · "+num(c.stockOnHand)+" in stock"}; }))}]});
  var next={list:["send","Send to print"], to_print:["printed","Printed"], printed:["delivered","With the client"]}[j.status];
  groups.push({html:'<div style="display:flex; gap:8px; flex-wrap:wrap">'+
    (next ? '<button class="btn sm primary" type="button" id="pj-next">'+next[1]+'</button>' : '')+
    (j.status==="to_print" || j.status==="printed" || j.status==="delivered" ? '<button class="btn sm" type="button" id="pj-reprint">Reprint…</button>' : '')+
    '</div>'});
  openForm("Cover to print", groups, function(){
    var data={room:val("pj-room")||null, note:val("pj-note")||null};
    if($("pj-qty")) data.qty=valNum("pj-qty")||num(j.qty);
    var pick=$("pj-ready") ? val("pj-ready") : "";
    send("PUT", "print_jobs/"+j.id, data, function(){
      /* After the save has fully finished, so the next step is not refused as a double click. */
      if(pick) setTimeout(function(){ pjMove([j.id], "stock", {readyCoverId:Number(pick)}, "Taken from the printed stock", refreshAfterPrint(j)); }, 0);
      else refreshAfterPrint(j)();
    }, pick ? null : "Saved");
  }, j.status==="list" ? function(){
    if(!window.confirm("Take this line off the print list?")) return;
    send("DELETE", "print_jobs/"+j.id, null, function(){ closeForm(); refreshAfterPrint(j)(); }, "Taken off the list");
  } : null);
  if($("pj-next")) $("pj-next").addEventListener("click", function(){ closeForm(); pjMove([j.id], next[0], null, next[1], refreshAfterPrint(j)); });
  if($("pj-reprint")) $("pj-reprint").addEventListener("click", function(){ reprintForm(j); });
}
function reprintForm(j){
  openForm("Reprint · "+j.itemName, [
    {fields:[{id:"rp-reason", label:"Why (the client changed it, printed wrong…)", value:""}]},
    {fields:[{id:"rp-note", label:"Icons for the new print", type:"textarea", value:j.note||""}]},
    {note:"The "+num(j.qty)+" covers printed are counted as lost, and a new line goes on the list to print."}
  ], function(){
    pjMove([j.id], "reprint", {reason:val("rp-reason")||null, note:val("rp-note")||null}, "Back on the list to print", refreshAfterPrint(j));
  });
}
function refreshAfterPrint(j){ return function(){ if(!$("drawer-overlay").hidden && j.transactionId) openTx(j.transactionId); }; }
/* Inventory → Printing: every deal's covers, step by step; several can be moved at once. */
var pjF="list", pjPicked={}, pjOpen={};
function renderPrinting(){
  var all=state.printJobs||[], live=function(t){ return t && isLive(t); };
  var count=function(s){ return sum(all.filter(function(j){ return j.status===s && live(byId(state.transactions,j.transactionId)); }), function(j){ return num(j.qty); }); };
  var wasted=sum(all.filter(function(j){ return j.status==="wasted"; }), function(j){ return num(j.qty); });
  $("pj-figs").innerHTML=figure("On the print list", String(count("list")))+figure("To print", String(count("to_print")))+
    figure("Printed, not delivered", String(count("printed")))+figure("Lost to reprints", String(wasted));
  var rows=sortBy(all.filter(function(j){ return j.status===pjF; }), function(j){ return (coverById(j.coverId)||{}).name||""; });
  Object.keys(pjPicked).forEach(function(id){ if(!rows.some(function(j){ return j.id===id; })) delete pjPicked[id]; });
  /* One row per deal; click it to see what has to be printed for that client. */
  var groups=[], byDeal={};
  rows.forEach(function(j){
    if(!byDeal[j.transactionId]){ byDeal[j.transactionId]={t:byId(state.transactions, j.transactionId), jobs:[]}; groups.push(byDeal[j.transactionId]); }
    byDeal[j.transactionId].jobs.push(j);
  });
  groups=sortBy(groups, function(g){ return g.t ? (g.t.agreementDate||g.t.createdAt||"") : ""; });
  var pickable = pjF!=="delivered" && pjF!=="wasted" && can("sales",2);
  $("pj-body").innerHTML = groups.length ? groups.map(function(g){
    var t=g.t, open=!!pjOpen[t ? t.id : ""], ids=g.jobs.map(function(j){ return j.id; });
    var allPicked=ids.every(function(id){ return pjPicked[id]; }), somePicked=ids.some(function(id){ return pjPicked[id]; });
    var covers=sum(g.jobs, function(j){ return num(j.qty); });
    var head='<tr class="clickable pj-deal" data-deal="'+(t ? t.id : "")+'">'+
      '<td><input type="checkbox" data-pickdeal="'+ids.join(",")+'" style="width:auto"'+(allPicked?" checked":"")+(pickable?"":" disabled")+(somePicked && !allPicked ? ' data-some="1"' : '')+'></td>'+
      '<td colspan="2"><span class="pj-caret">'+(open ? "▾" : "▸")+'</span> <span class="strong">'+esc(t ? t.clientName||"" : "")+'</span> <span class="mono tiny faint">'+esc(t ? rootRefOf(t) : "")+'</span>'+
        (t && t.site ? '<span class="tiny faint"> · '+esc(t.site)+'</span>' : '')+'</td>'+
      '<td class="tiny muted">'+g.jobs.length+' line'+(g.jobs.length>1?'s':'')+'</td>'+
      '<td class="num strong">'+covers+'</td>'+
      '<td class="tiny muted">'+(g.jobs.some(function(j){ return !j.note; }) ? '<span style="color:var(--warn)">icons not written for '+g.jobs.filter(function(j){ return !j.note; }).length+'</span>' : 'icons written')+'</td>'+
      '<td>'+pjPill(g.jobs[0])+'</td></tr>';
    if(!open) return head;
    return head+g.jobs.map(function(j){
      return '<tr class="clickable pj-line" data-pj="'+j.id+'"><td><input type="checkbox" data-pick="'+j.id+'" style="width:auto"'+(pjPicked[j.id]?" checked":"")+(pickable?"":" disabled")+'></td>'+
        '<td></td><td>'+esc(j.itemName)+'</td><td class="tiny">'+esc(pjCover(j))+'</td><td class="num">'+num(j.qty)+'</td>'+
        '<td class="tiny">'+esc([j.room, j.note].filter(Boolean).join(" · ") || "—")+(j.reprintReason ? '<div class="faint">reprint: '+esc(j.reprintReason)+'</div>' : '')+'</td>'+
        '<td>'+pjPill(j)+(j.printedOn && j.status==="printed" ? '<div class="tiny faint">'+fmtDate(j.printedOn)+'</div>' : '')+'</td></tr>';
    }).join("");
  }).join("") : emptyRow(7, pjF==="list" ? "Nothing on the print list." : (pjF==="to_print" ? "Nothing waiting to be printed." : "Nothing here."));
  $("pj-body").querySelectorAll("[data-some]").forEach(function(b){ b.indeterminate=true; });
  $("pj-body").querySelectorAll("[data-deal]").forEach(function(r){
    r.addEventListener("click", function(e){
      var box=e.target.closest("[data-pickdeal]");
      if(box){ box.dataset.pickdeal.split(",").forEach(function(id){ if(box.checked) pjPicked[id]=true; else delete pjPicked[id]; }); renderPrinting(); return; }
      var id=r.dataset.deal; if(pjOpen[id]) delete pjOpen[id]; else pjOpen[id]=true; renderPrinting();
    });
  });
  $("pj-body").querySelectorAll("[data-pj]").forEach(function(r){
    r.addEventListener("click", function(e){
      var box=e.target.closest("[data-pick]");
      if(box){ if(box.checked) pjPicked[box.dataset.pick]=true; else delete pjPicked[box.dataset.pick]; renderPrinting(); return; }
      printJobForm(byId(state.printJobs, r.dataset.pj));
    });
  });
  var bulk={list:["send","Send to print"], to_print:["printed","Mark printed"], printed:["delivered","With the client"]}[pjF];
  var picked=Object.keys(pjPicked);
  $("pj-bulk").hidden = !bulk || !picked.length; if(bulk) $("pj-bulk").textContent = bulk[1]+" ("+picked.length+")";
  $("pj-picked").textContent = picked.length ? picked.length+" chosen" : "";
  $("pj-all").checked = rows.length>0 && picked.length===rows.length; $("pj-all").disabled = !bulk || !can("sales",2);
}
wireSegmented("pj-filter", function(v){ pjF=v; pjPicked={}; renderPrinting(); });
$("pj-all").addEventListener("change", function(){
  pjPicked={}; if(this.checked) (state.printJobs||[]).filter(function(j){ return j.status===pjF; }).forEach(function(j){ pjPicked[j.id]=true; });
  renderPrinting();
});
$("pj-bulk").addEventListener("click", function(){
  var bulk={list:["send","Sent to print"], to_print:["printed","Printed"], printed:["delivered","With the client"]}[pjF];
  var ids=Object.keys(pjPicked); if(!bulk || !ids.length) return;
  pjMove(ids, bulk[0], null, bulk[1], function(){ pjPicked={}; });
});
/* A sheet for the printer: what to print, grouped by cover (type and colour). */
$("pj-sheet").addEventListener("click", function(){
  var step = pjF==="list" || pjF==="to_print" ? pjF : "to_print";
  var jobs=(state.printJobs||[]).filter(function(j){ return j.status===step && isLive(byId(state.transactions,j.transactionId)||{}); });
  if(!jobs.length){ toast("Nothing to print right now"); return; }
  var groups={};
  jobs.forEach(function(j){ var k=(coverById(j.coverId)||{}).name||"—"; (groups[k]=groups[k]||[]).push(j); });
  var html='<!doctype html><html><head><meta charset="utf-8"><title>Covers to print · '+esc(fmtDate(todayISO()))+'</title>'+
    '<style>body{font:13px/1.45 system-ui,sans-serif;color:#1E1F20;margin:28px} h1{font-size:18px;margin:0 0 2px} .sub{color:#6C6D6F;margin:0 0 18px}'+
    'h2{font-size:14px;margin:20px 0 6px} table{width:100%;border-collapse:collapse} th,td{border-bottom:1px solid #DDD;padding:6px 8px;text-align:left;vertical-align:top}'+
    'th{font-size:11px;color:#6C6D6F;text-transform:uppercase;letter-spacing:.06em} td.n{text-align:center;width:50px} .tot{color:#6C6D6F;font-weight:400}</style></head><body>'+
    '<h1>'+esc(state.settings.name||"nestify")+' · covers to print</h1><p class="sub">'+esc(fmtDate(todayISO()))+' · '+sum(jobs,function(j){ return num(j.qty); })+' covers</p>'+
    Object.keys(groups).sort().map(function(k){
      var g=groups[k];
      return '<h2>'+esc(k)+' <span class="tot">· '+sum(g,function(j){ return num(j.qty); })+'</span></h2><table><thead><tr><th>Deal</th><th>Client</th><th>Item</th><th>Room</th><th>Icons</th><th class="n">Qty</th></tr></thead><tbody>'+
        g.map(function(j){ var t=byId(state.transactions,j.transactionId)||{};
          return '<tr><td>'+esc(rootRefOf(t))+'</td><td>'+esc(t.clientName||"")+'</td><td>'+esc(j.itemName)+'</td><td>'+esc(j.room||"")+'</td><td>'+esc(j.note||"")+'</td><td class="n">'+num(j.qty)+'</td></tr>'; }).join("")+
        '</tbody></table>';
    }).join("")+'</body></html>';
  var w=window.open("", "_blank");
  if(!w){ toast("Allow pop-ups for this site to print the list", true); return; }
  w.document.write(html); w.document.close(); w.focus(); setTimeout(function(){ w.print(); }, 300);
});

/* ============================================================
   WARRANTY: what each client received, until when it is covered,
   and the service requests they open
   ============================================================ */
function addMonthsToDate(iso, months){
  var d=parseISO(iso); if(!d) return null;
  var day=d.getDate(); d.setDate(1); d.setMonth(d.getMonth()+months);
  var last=new Date(d.getFullYear(), d.getMonth()+1, 0).getDate(); d.setDate(Math.min(day, last));
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
/* The warranty belongs to the offer: its own months (or the company's), counted from
   delivery — the day it was all delivered, or its first delivery while part is still
   to come — unless a start date is set on the offer. Nothing delivered: not started. */
/* The certificate's number: the offer's, marked W (2611WD03-W). */
function warrantyRef(t){ return rootRefOf(t)+"-W"; }
function firstDelivery(t){
  var first=null;
  (state.deliveries||[]).forEach(function(d){ if(d.transactionId===t.id && d.type!=="return" && d.date && (!first || d.date<first)) first=d.date; });
  return first;
}
function txWarranty(t){
  var months = t.warrantyMonths!=null && t.warrantyMonths!=="" ? num(t.warrantyMonths) : num(state.settings.warrantyMonths);
  var start = t.warrantyStart || t.deliveredDate || firstDelivery(t);
  var until = months && start ? addMonthsToDate(start, months) : null;
  var left = until ? -daysSince(until) : null;
  return {t:t, months:months, start:start, until:until, left:left, own:t.warrantyMonths!=null || !!t.warrantyStart,
    state: !months ? "none" : (!start ? "waiting" : (left<0 ? "out" : (left<=92 ? "soon" : "in")))};
}
/* Every agreed offer and sales order that has been delivered (the newest version of each), newest first. */
function warrantyRows(){
  return sortBy(state.transactions.filter(function(t){ return isAgreed(t) && !isSuperseded(t); }).map(txWarranty)
    .filter(function(r){ return r.state!=="waiting"; }), function(r){ return r.start||""; }, true);
}
function itemsSummary(t){
  /* One entry per item, however many colour lines it was split into. */
  var by={}, lines=[];
  (t.lineItems||[]).forEach(function(li){
    if(li.kind==="service" || num(li.qty)<=0) return;
    if(!by[li.name]){ by[li.name]={name:li.name, qty:0}; lines.push(by[li.name]); }
    by[li.name].qty+=num(li.qty);
  });
  var txt=lines.slice(0,3).map(function(li){ return li.qty+" × "+li.name; }).join(", ");
  return txt+(lines.length>3 ? " and "+(lines.length-3)+" more" : "");
}
function warrantyPill(r){
  if(r.state==="none") return '<span class="pill neutral">No warranty</span>';
  if(r.state==="waiting") return '<span class="pill neutral">Starts on delivery</span>';
  if(r.state==="out") return '<span class="pill bad">Ended</span>';
  var m=Math.floor(r.left/30.4);
  return '<span class="pill '+(r.state==="soon"?"warn":"good")+'">'+(m>=1 ? m+" month"+(m>1?"s":"")+" left" : r.left+" day"+(r.left===1?"":"s")+" left")+'</span>';
}
var srF="active";
function renderWarranty(){
  var reqs=state.serviceRequests||[], rows=warrantyRows();
  var open=reqs.filter(function(r){ return r.status!=="done"; });
  $("wr-figs").innerHTML=
    figure("Open service requests", String(open.length))+
    figure("Offers under warranty", String(rows.filter(function(r){ return r.state==="in" || r.state==="soon"; }).length)) +
    figure("Warranty ends within 3 months", String(rows.filter(function(r){ return r.state==="soon"; }).length));
  /* Requests */
  var list=reqs.filter(function(r){ return srF==="all" || (srF==="active" ? r.status!=="done" : r.status===srF); });
  var SR={open:["New","warn"], in_progress:["In progress","info"], done:["Done","good"]};
  $("sr-body").innerHTML = list.length ? list.map(function(r){
    var c=clientById(r.clientId), t=byId(state.transactions, r.transactionId);
    var age=daysSince(r.openedOn);
    return '<tr class="clickable" data-sr="'+r.id+'"><td class="mono">'+fmtDate(r.openedOn)+(r.status!=="done" && age>0 ? '<div class="tiny faint">'+age+' day'+(age>1?'s':'')+' ago</div>' : '')+'</td>'+
      '<td class="strong">'+esc(c ? c.name : "—")+(t ? '<div class="tiny faint mono">'+esc(t.refNo)+'</div>' : '')+'</td>'+
      '<td>'+esc(r.itemName||"—")+'</td>'+
      '<td class="tiny" style="max-width:300px">'+esc(r.issue.length>110 ? r.issue.slice(0,110)+"…" : r.issue)+(r.technician ? '<div class="faint">'+esc(r.technician)+'</div>' : '')+'</td>'+
      '<td>'+(r.inWarranty===true ? '<span class="pill good">Covered</span>' : (r.inWarranty===false ? '<span class="pill neutral">Not covered</span>' : '<span class="faint">—</span>'))+'</td>'+
      '<td><span class="pill '+SR[r.status][1]+'">'+SR[r.status][0]+'</span>'+(r.closedOn ? '<div class="tiny faint">'+fmtDate(r.closedOn)+'</div>' : '')+'</td></tr>';
  }).join("") : emptyRow(6, srF==="active" ? "No open service requests." : "Nothing here.");
  $("sr-body").querySelectorAll("[data-sr]").forEach(function(tr){
    tr.addEventListener("click", function(){ editServiceRequest(byId(reqs, tr.dataset.sr)); });
  });
  /* Warranty check */
  var q=val("wr-q"), st=$("wr-state").value;
  var shown=rows.filter(function(r){
    if(st==="in" ? !(r.state==="in" || r.state==="soon") : (st && r.state!==st)) return false;
    var c=clientById(r.t.clientId);
    return matchesQ(q, [r.t.clientName, c && c.phone, c && c.email, r.t.refNo, r.t.site, itemsSummary(r.t)].concat((r.t.lineItems||[]).map(function(li){ return li.name; })));
  });
  $("wr-count").textContent = q || st ? shown.length+" of "+rows.length : "";
  var page=pageOf("warranty", shown);
  $("wr-body").innerHTML = page.length ? page.map(function(r){
    var c=clientById(r.t.clientId);
    return '<tr class="clickable" data-wt="'+r.t.id+'"><td class="strong">'+esc(r.t.clientName||"")+(c && c.phone ? '<div class="tiny faint mono">'+esc(c.phone)+'</div>' : '')+'</td>'+
      '<td><span class="mono">'+esc(r.t.refNo)+'</span>'+(r.t.site ? ' <span class="tiny faint">· '+esc(r.t.site)+'</span>' : '')+'<div class="tiny muted">'+esc(itemsSummary(r.t))+'</div></td>'+
      '<td class="mono tiny">'+fmtDate(r.start)+'<div class="faint">'+(r.months ? r.months+' months' : 'no warranty')+'</div></td>'+
      '<td>'+(r.until ? '<span class="mono tiny">'+fmtDate(r.until)+'</span> ' : '')+warrantyPill(r)+'</td>'+
      '<td style="text-align:right; white-space:nowrap">'+(r.months ? '<button class="btn quiet sm" type="button" data-cert="'+r.t.id+'">Certificate</button> ' : '')+
        (can("service",2) ? '<button class="btn sm" type="button" data-wr="'+r.t.id+'">Service request</button>' : '')+'</td></tr>';
  }).join("") : emptyRow(5, rows.length ? "Nothing matches the search." : "No agreed offers yet.");
  $("wr-body").querySelectorAll("[data-wt]").forEach(function(tr){
    tr.addEventListener("click", function(e){
      var t=byId(state.transactions, tr.dataset.wt);
      if(e.target.closest("[data-wr]")) return editServiceRequest(null, {clientId:t.clientId, transactionId:t.id});
      if(e.target.closest("[data-cert]")) return openDoc(t, "Warranty Certificate");
      if(can("sales")){ setView("sales"); openTx(t.id); }
    });
  });
}
$("wr-q").addEventListener("input", function(){ invPage.warranty=1; renderWarranty(); });
$("wr-state").addEventListener("change", function(){ invPage.warranty=1; renderWarranty(); });
wireSegmented("sr-filter", function(v){ srF=v; renderWarranty(); });
/* A service request: the client, the delivered item (which says if it is covered), the problem and how it ended. */
function editServiceRequest(r, preset){
  var isNew=!r, d=r || Object.assign({clientId:"", transactionId:"", itemName:"", issue:"", status:"open", inWarranty:null, technician:"", resolution:"", openedOn:todayISO()}, preset||{});
  var clients=[{value:"", label:"Choose the client"}].concat(sortBy(state.clients, function(c){ return (c.name||"").toLowerCase(); }).map(function(c){ return {value:c.id, label:c.name}; }));
  var offersFor=function(cid){
    return [{value:"", label:"Not linked to an offer"}].concat(warrantyRows().filter(function(x){ return x.t.clientId===cid; }).map(function(x){
      return {value:x.t.id, label:x.t.refNo+(x.t.site ? " · "+x.t.site : "")+" · "+(x.state==="none" ? "no warranty" : (x.state==="out" ? "warranty ended "+fmtDate(x.until) : "covered until "+fmtDate(x.until)))};
    }));
  };
  /* The offer's items, offered as you type the item. */
  var itemList=function(){
    var t=byId(state.transactions, val("sr-offer")), seen={};
    return '<datalist id="sr-items">'+(t ? (t.lineItems||[]).filter(function(li){ if(li.kind==="service" || seen[li.name]) return false; seen[li.name]=1; return true; })
      .map(function(li){ return '<option value="'+esc(li.name)+'">'; }).join("") : "")+'</datalist>';
  };
  openForm(isNew ? "New service request" : "Service request", [
    {fields:[{id:"sr-client", label:"Client", type:"select", options:clients, value:d.clientId||""},
             {id:"sr-opened", label:"Opened", type:"date", value:d.openedOn||todayISO()}]},
    {fields:[{id:"sr-offer", label:"Which offer", type:"select", options:offersFor(d.clientId), value:d.transactionId||""}]},
    {html:'<p class="tiny" id="sr-cover" style="margin:-4px 0 4px"></p>'},
    {fields:[{id:"sr-name", label:"Which item", value:d.itemName||"", placeholder:"e.g. 2 gang lighting switch"}]},
    {html:'<div id="sr-items-wrap"></div>'},
    {fields:[{id:"sr-issue", label:"The problem", type:"textarea", value:d.issue||""}]},
    {fields:[{id:"sr-status", label:"Status", type:"select", value:d.status, options:[{value:"open",label:"New"},{value:"in_progress",label:"In progress"},{value:"done",label:"Done"}]},
             {id:"sr-warranty", label:"Under warranty", type:"select", value:d.inWarranty===true ? "1" : (d.inWarranty===false ? "0" : ""), options:[{value:"",label:"—"},{value:"1",label:"Yes — covered"},{value:"0",label:"No — the client pays"}]},
             {id:"sr-tech", label:"Technician", value:d.technician||""}]},
    {fields:[{id:"sr-resolution", label:"What was done", type:"textarea", value:d.resolution||""}]}
  ], function(){
    if(!val("sr-client")){ toast("Choose the client", true); return false; }
    if(!val("sr-issue")){ toast("Say what the problem is", true); return false; }
    var data={clientId:Number(val("sr-client")), transactionId:val("sr-offer") ? Number(val("sr-offer")) : null, deliveryId:null, itemName:val("sr-name")||null,
      issue:val("sr-issue"), status:val("sr-status"), inWarranty:val("sr-warranty")==="" ? null : val("sr-warranty")==="1",
      technician:val("sr-tech")||null, resolution:val("sr-resolution")||null, openedOn:val("sr-opened")||todayISO()};
    send(isNew ? "POST" : "PUT", "service_requests"+(isNew ? "" : "/"+r.id), data, function(){
      if(state.view!=="warranty") setView("warranty");
    }, isNew ? "Service request opened" : (data.status==="done" ? "Service request done" : "Service request saved"));
  }, isNew ? null : function(){ remove("service_requests", r.id, "this service request"); });
  /* Choosing the offer says whether it is covered, and fills in Under warranty. */
  var showCover=function(fill){
    var t=byId(state.transactions, val("sr-offer")), row=t ? txWarranty(t) : null;
    $("sr-cover").innerHTML = row ? warrantyPill(row)+' <span class="muted">'+(row.state==="none" ? "This offer has no warranty." : (row.state==="out" ? "Warranty ended on "+fmtDate(row.until)+"." : "Covered until "+fmtDate(row.until)+"."))+'</span>' : "";
    if(fill && row) $("sr-warranty").value = (row.state==="in" || row.state==="soon") ? "1" : "0";
    $("sr-items-wrap").innerHTML=itemList(); $("sr-name").setAttribute("list","sr-items");
  };
  $("sr-client").addEventListener("change", function(){
    $("sr-offer").innerHTML=offersFor(val("sr-client")).map(function(o){ return '<option value="'+esc(o.value)+'">'+esc(o.label)+'</option>'; }).join("");
    showCover(true);
  });
  $("sr-offer").addEventListener("change", function(){ showCover(true); });
  showCover(isNew);
}

/* ============================================================
   CHEQUE BOOK: every cheque a client gave, until it is cleared or bounces
   ============================================================ */
var CHEQUE_LABEL={received:"In hand", deposited:"Deposited", cleared:"Cleared", bounced:"Bounced"};
function chequePill(p){
  var s=p.chequeStatus||"received", m={received:"warn", deposited:"info", cleared:"good", bounced:"bad"};
  return '<span class="pill '+m[s]+'">'+CHEQUE_LABEL[s]+'</span>';
}
function chequeLine(p){
  return [p.chequeNo ? "No. "+p.chequeNo : "", p.chequeBank||"", p.chequeDue ? "cash on "+fmtDate(p.chequeDue) : ""].filter(Boolean).join(" · ") || "details not filled in";
}
/* The banks already used, offered as you type. */
function bankList(){
  var seen={}, out=[];
  allCheques().forEach(function(c){ var b=(c.p.chequeBank||"").trim(); if(b && !seen[b.toLowerCase()]){ seen[b.toLowerCase()]=1; out.push(b); } });
  return '<datalist id="cq-banks">'+out.map(function(b){ return '<option value="'+esc(b)+'">'; }).join("")+'</datalist>';
}
function chequeInputs(prefix){
  var meth=$(prefix==="of" ? "of-method" : "tx-meth");
  if(!meth || meth.value!=="Cheque") return {};
  return {chequeNo:val(prefix+"-cq-no")||null, chequeBank:val(prefix+"-cq-bank")||null, chequeDue:val(prefix+"-cq-due")||null};
}
/* Every cheque payment, with its deal. */
function allCheques(){
  var out=[];
  state.transactions.forEach(function(t){
    (t.payments||[]).forEach(function(p){ if(p.method==="Cheque" && p.amount>0) out.push({p:p, t:t}); });
  });
  /* Cheques kept on a client's account, before their deal is written. */
  openAdvances().forEach(function(a){
    if(a.method!=="Cheque") return;
    var c=clientById(a.clientId)||{};
    out.push({adv:a, p:{id:a.id, amount:a.amount, date:a.date, chequeNo:a.chequeNo, chequeBank:a.chequeBank, chequeDue:a.chequeDue, chequeStatus:a.chequeStatus||"received"},
      t:{id:null, clientName:c.name||"", refNo:"On the client's account", currency:"USD"}});
  });
  return out;
}
/* Fill in a cheque's details, or move it on: deposited, cleared, bounced. */
function chequeForm(p, t){
  if(!p) return;
  var canMove=can("money",2), editable=can("sales",2) || canMove;
  openForm("Cheque · "+(t.clientName||"")+" · "+inCur(t, p.amount), [
    {fields:[{id:"cq-no", label:"Cheque number", value:p.chequeNo||""},
             {id:"cq-bank", label:"Bank", value:p.chequeBank||""},
             {id:"cq-due", label:"Can be cashed on", type:"date", value:p.chequeDue||""}]},
    canMove ? {fields:[{id:"cq-status", label:"Where it stands", type:"select", value:p.chequeStatus||"received",
      options:[{value:"received",label:"In hand"},{value:"deposited",label:"Deposited at the bank"}]
        .concat(p.chequeStatus==="cleared" ? [{value:"cleared",label:"Cleared"}] : []).concat(p.chequeStatus==="bounced" ? [{value:"bounced",label:"Bounced"}] : [])}]} : null,
    {html:bankList()},
    {note:"Received "+fmtDate(p.date)+" for "+t.refNo+(p.chequeStatusDate && p.chequeStatus && p.chequeStatus!=="received" ? " · "+CHEQUE_LABEL[p.chequeStatus].toLowerCase()+" on "+fmtDate(p.chequeStatusDate) : "")+
      "."}
  ].filter(Boolean), function(){
    var data={chequeNo:val("cq-no")||null, chequeBank:val("cq-bank")||null, chequeDue:val("cq-due")||null};
    if(canMove) data.status=val("cq-status");
    if(canMove && data.status==="bounced" && p.chequeStatus!=="bounced" && !window.confirm("Mark this cheque as bounced? "+inCur(t,p.amount)+" goes back on what "+t.clientName+" owes.")) return false;
    send("PUT", "payments/"+p.id+"/cheque", data, function(){ if(state.view==="money") renderMoney(); }, data.status==="bounced" && p.chequeStatus!=="bounced" ? "Marked as bounced" : "Cheque saved");
  });
  $("cq-bank").setAttribute("list","cq-banks");
  if(!editable) formReadOnly();
}
var chequeF="received";
function renderCheques(){
  var all=sortBy(allCheques(), function(c){ return c.p.chequeDue || c.p.date || ""; });
  var rows=all.filter(function(c){
    var s=c.p.chequeStatus||"received";
    return chequeF==="all" || s===chequeF;
  });
  if(chequeF!=="received") rows=rows.reverse();
  $("cheque-body").innerHTML = rows.length ? rows.map(function(c){
    var p=c.p, t=c.t, s=p.chequeStatus||"received", late=p.chequeDue ? daysSince(p.chequeDue) : null;
    var when = p.chequeDue ? fmtDate(p.chequeDue)+(s==="received" && late!=null ? '<div class="tiny '+(late>=0?'':'faint')+'" style="'+(late>=0?'color:var(--warn)':'')+'">'+(late>0 ? late+' day'+(late>1?'s':'')+' ago' : (late===0 ? 'today' : 'in '+(-late)+' day'+(late<-1?'s':'')))+'</div>' : '') : '<span class="faint">—</span>';
    return '<tr class="clickable" '+(c.adv ? 'data-cqa="'+c.adv.id+'"' : 'data-cq="'+p.id+'" data-tx="'+t.id+'"')+'><td class="mono">'+when+'</td>'+
      '<td class="strong">'+esc(t.clientName||"")+'<div class="tiny faint mono">'+esc(t.refNo)+'</div></td>'+
      '<td class="mono">'+esc(p.chequeNo||"—")+'<div class="tiny faint">'+esc(p.chequeBank||"")+'</div></td>'+
      '<td class="num">'+inCur(t, p.amount)+'</td><td>'+chequePill(p)+'</td>'+
      '<td style="text-align:right; white-space:nowrap">'+(can("money",2) ?
        (s==="received" ? '<button class="btn sm" type="button" data-mv="deposited">Deposited</button>' : '')+
        (s==="deposited" ? '<button class="btn quiet sm" type="button" data-mv="received">Back in hand</button>' : '') : '')+
      '</td></tr>';
  }).join("") : emptyRow(6, chequeF==="received" ? "No cheques in hand." : "No cheques here.");
  $("cheque-body").querySelectorAll("[data-cqa]").forEach(function(r){
    r.addEventListener("click", function(e){
      var mv=e.target.closest("[data-mv]");
      if(!mv){ openMoneyTab("payments"); return; }
      send("PUT", "advances/"+r.dataset.cqa+"/cheque", {status:mv.dataset.mv}, null, "Cheque "+CHEQUE_LABEL[mv.dataset.mv].toLowerCase());
    });
  });
  $("cheque-body").querySelectorAll("[data-cq]").forEach(function(r){
    var t=byId(state.transactions, r.dataset.tx), p=t && byId(t.payments||[], r.dataset.cq);
    r.addEventListener("click", function(e){
      var mv=e.target.closest("[data-mv]");
      if(!mv) return chequeForm(p, t);
      if(mv.dataset.mv==="bounced" && !window.confirm("Mark this cheque as bounced? "+inCur(t,p.amount)+" goes back on what "+t.clientName+" owes.")) return;
      send("PUT", "payments/"+p.id+"/cheque", {status:mv.dataset.mv}, null, "Cheque "+CHEQUE_LABEL[mv.dataset.mv].toLowerCase());
    });
  });
}
wireSegmented("cheque-filter", function(v){ chequeF=v; renderCheques(); });

/* ============================================================
   21. MONEY
   ============================================================ */
function renderMoney(){
  if(state.tab.money==="pl"){ renderNetChart(); renderCostSplit(); renderPL(); }
  if(state.tab.money==="expenses") renderExpenses();
  if(state.tab.money==="ledger") renderLedger();
  if(state.tab.money==="cheques") renderCheques();
  if(state.tab.money==="payments") renderClientPayments();
}

/* ---------- Client payments: onto a deal, or kept on the client's account ---------- */
function dealKindName(t){ return t.kind==="order" ? "Sales order" : (t.status==="Quotation" ? "Price offer" : t.status); }
function openAdvances(clientId){ return (state.advances||[]).filter(function(a){ return !a.transactionId && (clientId==null || String(a.clientId)===String(clientId)); }); }
function advanceLabel(a){
  return money(a.amount,2)+" · "+(a.method||"")+(a.purpose ? " · for the "+a.purpose.toLowerCase() : "")+" · "+fmtDate(a.date)+(a.note ? " — "+a.note : "");
}
function renderClientPayments(){
  var mayEdit=can("money",2);
  var adv=(state.advances||[]).slice();
  $("adv-body").innerHTML = adv.length ? adv.map(function(a){
    var c=clientById(a.clientId)||{}, t=a.transactionId ? byId(state.transactions, a.transactionId) : null;
    var cq = a.method==="Cheque" ? '<div class="tiny faint">'+esc([a.chequeNo ? "No. "+a.chequeNo : "", a.chequeBank||"", a.chequeDue ? "due "+fmtDate(a.chequeDue) : "", t ? "" : CHEQUE_LABEL[a.chequeStatus||"received"]].filter(Boolean).join(" · "))+'</div>' : '';
    return '<tr><td>'+fmtDate(a.date)+'</td><td>'+esc(c.name||"—")+'</td><td>'+esc(a.purpose||"—")+'</td><td>'+esc(a.method)+cq+'</td><td>'+esc(a.note||"")+'</td>'+
      '<td class="num mono">'+money(a.amount,2)+'</td>'+
      '<td>'+(t ? '<a href="#" data-adv-tx="'+t.id+'">On '+esc(t.refNo)+'</a>' : '<span class="tag warn">On the account</span>')+'</td>'+
      '<td style="white-space:nowrap">'+(!t && mayEdit ? '<button class="btn sm" type="button" data-adv-apply="'+a.id+'">Put on a deal</button> <button class="btn sm quiet" type="button" data-adv-del="'+a.id+'" title="Delete">×</button>' : '')+'</td></tr>';
  }).join("") : '<tr><td colspan="8" class="muted">Nothing kept on a client\'s account.</td></tr>';
  var pays=[];
  state.transactions.forEach(function(t){ (t.payments||[]).forEach(function(p){ if(p.amount>0) pays.push({p:p, t:t}); }); });
  pays.sort(function(a,b){ return String(b.p.date).localeCompare(String(a.p.date)) || (b.p.id-a.p.id); });
  $("cpay-body").innerHTML = pays.slice(0,50).map(function(x){
    var c=clientById(x.t.clientId)||{};
    return '<tr class="clickable" data-cpay-tx="'+x.t.id+'"><td>'+fmtDate(x.p.date)+'</td><td>'+esc(c.name||"—")+'</td><td>'+esc(x.t.refNo)+' <span class="tiny faint">'+esc(dealKindName(x.t))+'</span></td><td>'+esc(x.p.method||"")+'</td><td>'+esc(x.p.note||x.p.type||"")+'</td><td class="num mono">'+money(x.p.amount,2)+'</td></tr>';
  }).join("") || '<tr><td colspan="6" class="muted">No payments yet.</td></tr>';
  $("adv-body").querySelectorAll("[data-adv-tx]").forEach(function(a){ a.addEventListener("click", function(e){ e.preventDefault(); openTx(Number(a.dataset.advTx)); }); });
  $("cpay-body").querySelectorAll("[data-cpay-tx]").forEach(function(r){ r.addEventListener("click", function(){ openTx(Number(r.dataset.cpayTx)); }); });
  $("adv-body").querySelectorAll("[data-adv-del]").forEach(function(b){ b.addEventListener("click", function(){
    if(!window.confirm("Delete this payment from the client's account? Use this only for one recorded by mistake.")) return;
    send("DELETE", "advances/"+b.dataset.advDel, null, null, "Payment deleted");
  }); });
  $("adv-body").querySelectorAll("[data-adv-apply]").forEach(function(b){ b.addEventListener("click", function(){
    var a=byId(state.advances, b.dataset.advApply); if(a) recordPayment(a.clientId, a);
  }); });
}
/* One form for every client payment. With "advance" given, the form only puts that kept payment on a deal. */
function recordPayment(clientId, advance, keep){
  var clients=state.clients.slice().sort(function(a,b){ return a.name.localeCompare(b.name); });
  var start=clientById(clientId);
  var methods=["Cash","Bank Transfer","Cheque"];
  openForm(advance ? "Put a kept payment on a deal" : "Record a client payment", [
    {html:
      '<div class="grid g2">'+
        '<div class="field"><label for="rp-client">Client</label><div style="display:flex; gap:6px">'+
          '<div style="position:relative; flex:1; min-width:0"><input id="rp-client" autocomplete="off" placeholder="Type to search…" style="width:100%" value="'+esc(start ? start.name : "")+'"'+(advance?' disabled':'')+'>'+
          '<div id="rp-client-list" class="pick-list" hidden></div></div>'+
          (!advance && can("contacts",2) ? '<button class="btn sm" type="button" id="rp-new-client" style="flex:none; white-space:nowrap">+ New</button>' : '')+'</div></div>'+
        '<div class="field"><label for="rp-deal">For</label><select id="rp-deal"></select></div>'+
      '</div>'+
      '<div class="grid g2" id="rp-purpose-row"><div class="field"><label for="rp-purpose">What it is for</label><select id="rp-purpose">'+
        '<option>Price offer</option><option>Agreement</option><option>Sales order</option></select></div>'+
        '<div class="field"><label>&nbsp;</label><p class="tiny muted" style="margin:6px 0 0">Kept on the client\'s account. When you write their offer or sales order it shows as already paid, and you choose whether to put it on.</p></div></div>'+
      (advance ? '<p class="tiny muted">'+esc(advanceLabel(advance))+'</p>' :
      '<div class="grid g3">'+
        '<div class="field"><label for="rp-amount">Amount</label><input id="rp-amount" type="number" min="0" step="1" class="mono"></div>'+
        '<div class="field"><label for="rp-date">Date</label><input id="rp-date" type="date" class="mono" value="'+todayISO()+'"></div>'+
        '<div class="field"><label for="rp-method">Method</label><select id="rp-method">'+methods.map(function(m){ return '<option>'+m+'</option>'; }).join("")+'</select></div>'+
      '</div>'+
      '<div class="grid g3" id="rp-cheque" hidden>'+
        '<div class="field"><label for="rp-cq-no">Cheque number</label><input id="rp-cq-no" type="text" class="mono"></div>'+
        '<div class="field"><label for="rp-cq-bank">Bank</label><input id="rp-cq-bank" type="text"></div>'+
        '<div class="field"><label for="rp-cq-due">Cheque date</label><input id="rp-cq-due" type="date" class="mono"></div>'+
      '</div>'+
      '<div class="field"><label for="rp-note">Note</label><input id="rp-note" type="text" maxlength="255" placeholder="Optional"></div>')+
      '<p class="tiny" id="rp-owed" style="margin:4px 0 0"></p>'}
  ], function(){
    var cid=pickedId(), deal=val("rp-deal");
    if(!cid){ toast("Choose the client", true); return false; }
    if(advance){
      if(!deal){ toast("Choose the deal to put it on", true); return false; }
      send("POST", "advances/"+advance.id+"/apply", {transactionId:Number(deal)}, null, "Payment put on the deal");
      return;
    }
    var amt=valNum("rp-amount");
    if(!(amt>0)){ toast("Enter the amount", true); return false; }
    var body={amount:amt, method:val("rp-method"), date:val("rp-date")||todayISO(), note:val("rp-note")||null};
    if(body.method==="Cheque"){ body.chequeNo=val("rp-cq-no")||null; body.chequeBank=val("rp-cq-bank")||null; body.chequeDue=val("rp-cq-due")||null; }
    if(deal){
      var t=byId(state.transactions, deal), owed=txBalance(t);
      if(amt>owed+0.004){ toast("That is more than the "+money(owed,2)+" still owed on "+t.refNo, true); return false; }
      send("POST", "transactions/"+deal+"/payments", body, null, "Payment recorded on "+t.refNo);
    } else {
      body.clientId=Number(cid); body.purpose=val("rp-purpose");
      send("POST", "advances", body, null, "Payment kept on the client's account");
    }
  });
  function pickedId(){
    var typed=val("rp-client").toLowerCase();
    var c=clients.filter(function(x){ return x.name.trim().toLowerCase()===typed; })[0];
    return c ? c.id : "";
  }
  function fillDeals(){
    var cid=pickedId();
    var deals=state.transactions.filter(function(t){ return String(t.clientId)===String(cid) && isLive(t) && t.status!=="Cancelled" && txBalance(t)>0.004; })
      .sort(function(a,b){ return b.id-a.id; });
    $("rp-deal").innerHTML = (advance ? '' : '<option value="">Not in the system yet — keep on the client\'s account</option>')+
      deals.map(function(t){ return '<option value="'+t.id+'">'+esc(dealKindName(t)+" "+t.refNo+" — owes "+money(txBalance(t),2))+'</option>'; }).join("");
    if(advance && !deals.length) $("rp-deal").innerHTML='<option value="">This client has no deal with money owed yet</option>';
    sync();
  }
  function sync(){
    var deal=val("rp-deal");
    $("rp-purpose-row").hidden = !!deal || !!advance;
    if($("rp-cheque")) $("rp-cheque").hidden = val("rp-method")!=="Cheque";
    $("rp-owed").textContent = deal ? "Still owed on this deal: "+money(txBalance(byId(state.transactions, deal)),2) : "";
  }
  /* The client list opens under the box and narrows to names holding what is typed. */
  var hi=0;
  function showList(){
    var q=val("rp-client").toLowerCase();
    var hits=clients.filter(function(c){ return !q || c.name.toLowerCase().indexOf(q)>=0; });
    var box=$("rp-client-list");
    if(hi>=hits.length) hi=0;
    box.innerHTML = hits.length ? hits.map(function(c,i){
      return '<div class="pick-item'+(i===hi?' on':'')+'" data-pick="'+c.id+'">'+esc(c.name)+' <span class="tiny faint">'+esc(c.type||"")+'</span></div>'; }).join("")
      : '<div class="pick-item muted">No contact by that name'+(can("contacts",2) ? ' — use + New' : '')+'</div>';
    box.hidden=false;
    box.querySelectorAll("[data-pick]").forEach(function(d){ d.addEventListener("mousedown", function(e){ e.preventDefault(); pick(d.dataset.pick); }); });
  }
  function pick(id){ var c=clientById(id); if(c) $("rp-client").value=c.name; $("rp-client-list").hidden=true; fillDeals(); }
  $("rp-client").addEventListener("focus", showList);
  $("rp-client").addEventListener("click", showList);
  $("rp-client").addEventListener("input", function(){ hi=0; showList(); fillDeals(); });
  $("rp-client").addEventListener("blur", function(){ setTimeout(function(){ if($("rp-client-list")) $("rp-client-list").hidden=true; }, 120); });
  $("rp-client").addEventListener("keydown", function(e){
    var items=$("rp-client-list").querySelectorAll("[data-pick]");
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); if(!items.length) return; hi=(hi+(e.key==="ArrowDown"?1:-1)+items.length)%items.length; showList(); var on=$("rp-client-list").querySelector(".on"); if(on) on.scrollIntoView({block:"nearest"}); }
    else if(e.key==="Enter"){ e.preventDefault(); if(items[hi]) pick(items[hi].dataset.pick); }
    else if(e.key==="Escape"){ $("rp-client-list").hidden=true; }
  });
  $("rp-deal").addEventListener("change", sync);
  if($("rp-method")) $("rp-method").addEventListener("change", sync);
  if(advance && advance.purpose) $("rp-purpose").value=advance.purpose;
  /* Not a contact yet: add one, then come back with what was typed kept. */
  if($("rp-new-client")) $("rp-new-client").addEventListener("click", function(){
    var kept={};
    ["rp-purpose","rp-amount","rp-date","rp-method","rp-cq-no","rp-cq-bank","rp-cq-due","rp-note"].forEach(function(id){ if($(id)) kept[id]=$(id).value; });
    var typed=pickedId() ? "" : val("rp-client");
    editClient(null, function(newId){ recordPayment(newId, null, kept); }, typed ? {name:typed} : {});
  });
  if(keep) Object.keys(keep).forEach(function(id){ if($(id)) $(id).value=keep[id]; });
  fillDeals();
  if(!start && !advance){ $("rp-client").focus(); showList(); }
}
$("second-action").addEventListener("click", function(){ recordPayment(null); });
/* Some browsers fill the search box with a saved e-mail address; take it out unless someone typed it. */
[400, 1500, 3500].forEach(function(ms){ setTimeout(function(){ var s=$("search"); if(s && document.activeElement!==s && /@/.test(s.value)) s.value=""; }, ms); });
function niceCeil(v){
  if(v<=0) return 0;
  var mag=Math.pow(10, Math.floor(Math.log(v)/Math.LN10));
  var n=v/mag;
  return (n<=1?1:n<=2?2:n<=5?5:10)*mag;
}
function renderNetChart(){
  var keys=monthKeys(6), data=keys.map(plForMonth);
  var active=data.some(function(d){ return d.sales||d.expenses||d.payroll; });
  if(!active){
    $("net-chart").innerHTML='<div class="empty-block">Once you invoice a deal or log an expense, the months appear here.</div>';
    $("net-legend").innerHTML=""; return;
  }
  var W=470, H=208, padL=52, padR=12, padT=22, padB=32;
  var iW=W-padL-padR, iH=H-padT-padB;
  var vals=data.map(function(d){ return d.net; });
  var dmax=niceCeil(Math.max(0, Math.max.apply(null,vals)));
  var dmin=-niceCeil(Math.max(0, -Math.min.apply(null,vals)));
  if(dmax===0 && dmin===0) dmax=100;
  var span=(dmax-dmin)||1;
  var y=function(v){ return padT + iH*(dmax-v)/span; };
  var colW=iW/data.length, barW=Math.min(38, colW*0.46);
  var zeroY=y(0);

  var parts=[];
  parts.push('<line class="grid-line" x1="'+padL+'" y1="'+y(dmax)+'" x2="'+(W-padR)+'" y2="'+y(dmax)+'"/>');
  parts.push('<text x="'+(padL-8)+'" y="'+(y(dmax)+3)+'" text-anchor="end">'+money0(dmax)+'</text>');
  if(dmin<0){
    parts.push('<line class="grid-line" x1="'+padL+'" y1="'+y(dmin)+'" x2="'+(W-padR)+'" y2="'+y(dmin)+'"/>');
    parts.push('<text x="'+(padL-8)+'" y="'+(y(dmin)+3)+'" text-anchor="end">'+money0(dmin)+'</text>');
  }
  parts.push('<line class="zero-line" x1="'+padL+'" y1="'+zeroY+'" x2="'+(W-padR)+'" y2="'+zeroY+'"/>');
  parts.push('<text x="'+(padL-8)+'" y="'+(zeroY+3)+'" text-anchor="end">0</text>');

  data.forEach(function(d,i){
    var quiet = !d.sales && !d.cogs && !d.expenses && !d.payroll;
    var cx=padL+colW*i+colW/2, up=d.net>=0;
    var top=up?y(d.net):zeroY, h=Math.max(1.5, Math.abs(y(d.net)-zeroY));
    var r=Math.min(4, barW/2, h);
    var x=cx-barW/2;
    var path = up
      ? 'M'+x+' '+(top+h)+' V'+(top+r)+' Q'+x+' '+top+' '+(x+r)+' '+top+' H'+(x+barW-r)+' Q'+(x+barW)+' '+top+' '+(x+barW)+' '+(top+r)+' V'+(top+h)+' Z'
      : 'M'+x+' '+top+' V'+(top+h-r)+' Q'+x+' '+(top+h)+' '+(x+r)+' '+(top+h)+' H'+(x+barW-r)+' Q'+(x+barW)+' '+(top+h)+' '+(x+barW)+' '+(top+h-r)+' V'+top+' Z';
    var fill = up ? 'var(--good)' : 'var(--bad)';
    var labelY = up ? top-7 : top+h+13;
    parts.push('<g class="col" data-i="'+i+'">'+
      '<rect class="hit" x="'+(padL+colW*i)+'" y="'+padT+'" width="'+colW+'" height="'+iH+'"/>'+
      (quiet ? '' : '<path class="bar" d="'+path+'" fill="'+fill+'"/>')+
      (quiet ? '' : '<text class="val" x="'+cx+'" y="'+labelY+'" text-anchor="middle">'+money0(d.net)+'</text>')+
      '<text x="'+cx+'" y="'+(H-10)+'" text-anchor="middle">'+monthShort(d.key)+'</text>'+
    '</g>');
  });

  $("net-chart").innerHTML='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Net result for the last six months">'+parts.join("")+'</svg>';
  $("net-legend").innerHTML =
    '<span><i style="background:var(--good)"></i>Month in profit</span>'+
    '<span><i style="background:var(--bad)"></i>Month at a loss</span>'+
    '<span class="faint">Bars show sales less cost of goods, expenses and salaries.</span>';

  $("net-chart").querySelectorAll("g.col").forEach(function(g){
    var d=data[Number(g.dataset.i)];
    g.addEventListener("mousemove", function(e){
      showTip('<b>'+monthLabel(d.key)+'</b><br>Sales <b>'+money0(d.sales)+'</b><br>Cost of goods <b>'+money0(-d.cogs)+
        '</b><br>Expenses <b>'+money0(-d.expenses)+'</b><br>Salaries <b>'+money0(-d.payroll)+
        '</b><br>Net <b>'+money0(d.net)+'</b>', e.clientX, e.clientY);
    });
    g.addEventListener("mouseleave", hideTip);
  });
}
function renderCostSplit(){
  var months=monthKeys(12), set={};
  months.forEach(function(m){ set[m]=true; });
  var cogs=sum(state.transactions.filter(function(t){ return isLive(t)&&isBilled(t)&&set[monthKey(txRecognisedDate(t))]; }), txCOGS);
  var pay=sum(state.payroll.filter(function(p){ return set[payrollMonthKey(p)]; }), function(p){ return p.amount; });
  var byCat={};
  operatingExpenses(state.expenses).filter(function(e){ return set[monthKey(e.date)]; }).forEach(function(e){
    byCat[e.category||"Other"]=(byCat[e.category||"Other"]||0)+num(e.amount);
  });
  var rows=[{k:"Cost of goods sold", v:cogs},{k:"Salaries", v:pay}].concat(
    Object.keys(byCat).map(function(k){ return {k:k, v:byCat[k]}; }));
  rows=sortBy(rows.filter(function(r){ return r.v>0; }), function(r){ return r.v; }, true);
  var top=Math.max.apply(null, rows.map(function(r){ return r.v; }).concat([1]));
  $("cost-split").innerHTML = rows.length ? rows.map(function(r){
    return '<tr><td style="width:62%"><div>'+esc(r.k)+'</div>'+
      '<div style="height:3px; background:var(--surface-3); border-radius:2px; margin-top:6px">'+
        '<div style="height:3px; width:'+Math.max(2,(r.v/top)*100)+'%; background:var(--accent); border-radius:2px"></div></div></td>'+
      '<td class="num">'+money0(r.v)+'</td></tr>';
  }).join("") : emptyRow(2,"No costs recorded in the last twelve months.");
}
function renderPL(){
  var rows=monthKeys(12).map(plForMonth).reverse().filter(function(m){
    return m.sales||m.cogs||m.expenses||m.payroll||m.collected;
  });
  $("pl-body").innerHTML = rows.length ? rows.map(function(m){
    return '<tr><td class="strong">'+monthLabel(m.key)+'<div class="tiny faint">'+m.deals+' invoiced</div></td>'+
      '<td class="num">'+money0(m.sales)+'</td><td class="num">'+(m.cogs?money0(-m.cogs):'<span class="faint">—</span>')+'</td>'+
      '<td class="num">'+money0(m.gross)+(m.sales>0?'<div class="tiny faint">'+pct(m.gross/m.sales,0)+'</div>':'')+'</td>'+
      '<td class="num">'+(m.expenses?money0(-m.expenses):'<span class="faint">—</span>')+'</td>'+
      '<td class="num">'+(m.payroll?money0(-m.payroll):'<span class="faint">—</span>')+'</td>'+
      '<td class="num strong" style="color:'+(m.net<0?"var(--bad)":"inherit")+'">'+money0(m.net)+'</td>'+
      '<td class="num">'+money0(m.collected)+'</td></tr>';
  }).join("") : emptyRow(8,"No activity to report yet.");
}
/* Search and filters on the Expenses and Cash ledger tabs. */
var moneyF={exp:{q:"",cat:"",method:"",month:""}, led:{q:"",kind:"",method:"",month:""}};
document.querySelectorAll("[data-mf]").forEach(function(inp){
  inp.addEventListener("input", function(){ moneyF[inp.dataset.mf][inp.dataset.k]=inp.value; renderMoney(); });
});
function fillMoneySelect(key, k, label, values, labeller){
  var el=document.querySelector('[data-mf="'+key+'"][data-k="'+k+'"]'); if(!el) return;
  var vals=values.filter(function(v, i){ return v && values.indexOf(v)===i; });
  el.innerHTML='<option value="">'+esc(label)+'</option>'+vals.map(function(v){ return '<option value="'+esc(v)+'">'+esc(labeller ? labeller(v) : v)+'</option>'; }).join("");
  el.value=moneyF[key][k];
}
function moneyCount(key, shown, total, extra){
  var on=Object.keys(moneyF[key]).some(function(k){ return !!moneyF[key][k]; });
  var el=document.querySelector('[data-mcount="'+key+'"]'); if(el) el.textContent = on ? shown+" of "+total+(extra?" · "+extra:"") : "";
}
function renderExpenses(){
  var f=moneyF.exp, all=state.expenses;
  fillMoneySelect("exp", "cat", "All categories", all.map(function(e){ return e.category; }).sort());
  fillMoneySelect("exp", "month", "Any month", all.map(function(e){ return monthKey(e.date); }).sort().reverse(), monthLabel);
  var rows=sortBy(all.filter(function(e){
    return (!f.cat || e.category===f.cat) && (!f.method || e.paymentMethod===f.method) && (!f.month || monthKey(e.date)===f.month) &&
      matchesQ(f.q, [e.description, e.vendor, e.notes, e.category, e.poRef]);
  }), function(e){ return e.date||""; }, true);
  moneyCount("exp", rows.length, all.length, money(sum(rows, function(e){ return e.amount; })));
  $("exp-body").innerHTML = rows.length ? rows.map(function(e){
    return '<tr class="clickable" data-e="'+e.id+'"><td>'+fmtDate(e.date)+'</td>'+
      '<td><span class="pill neutral">'+esc(e.category||"Other")+'</span></td>'+
      '<td>'+esc(e.description||"")+(e.poRef?'<div class="tiny faint mono">'+esc(e.poRef)+'</div>':'')+'</td>'+
      '<td>'+esc(e.vendor||"")+'</td><td class="tiny muted">'+esc(e.paymentMethod||"")+'</td>'+
      '<td class="num">'+money(e.amount)+'</td></tr>';
  }).join("") : emptyRow(6, all.length ? "Nothing matches the search." : "Nothing logged yet.");
  $("exp-body").querySelectorAll("[data-e]").forEach(function(r){
    r.addEventListener("click", function(){ editExpense(byId(state.expenses, r.dataset.e)); });
  });
}
var EXPENSE_CATEGORIES=["Inventory Purchase","Rent","Utilities","Transport","Marketing","Tools & Equipment","Shipping","Fees","Other"];
function editExpense(e){
  var isNew=!e;
  var d=e||{date:todayISO(), category:"Other", description:"", vendor:"", amount:0, paymentMethod:"Cash", linkedProductId:"", qtyPurchased:0, notes:""};
  openForm((isNew?"Add":"Edit")+" expense", [
    {fields:[{id:"e-date", label:"Date", type:"date", value:d.date},
             {id:"e-cat", label:"Category", type:"select", options:EXPENSE_CATEGORIES, value:d.category},
             {id:"e-amount", label:"Amount", type:"number", step:"0.01", value:num(d.amount)}]},
    {fields:[{id:"e-desc", label:"What was it for", value:d.description},
             {id:"e-vendor", label:"Paid to", value:d.vendor},
             {id:"e-method", label:"Method", type:"select", options:["Cash","Bank Transfer","Cheque"], value:d.paymentMethod}]},
    {heading:"Restock (optional)"},
    {fields:[{id:"e-prod", label:"Product this refills", type:"select",
              options:[{value:"", label:"— none —"}].concat(state.products.map(function(p){ return {value:p.id, label:p.name}; })), value:d.linkedProductId},
             {id:"e-qty", label:"Units bought", type:"number", step:"1", value:num(d.qtyPurchased)}]},
    {note:"For a real supplier order with several items, use a purchase order instead — it handles the stock and the cost together."}
  ], function(){
    if(!val("e-desc")){ toast("Say what the expense was for", true); return false; }
    var data={date:val("e-date")||todayISO(), category:val("e-cat"), description:val("e-desc"), vendor:val("e-vendor"),
      amount:valNum("e-amount"), paymentMethod:val("e-method"), linkedProductId:val("e-prod"), qtyPurchased:valNum("e-qty"),
      poRef:(e&&e.poRef)||"", poId:(e&&e.poId)||"", notes:(e&&e.notes)||""};
    /* A linked product is restocked (or corrected) on the server. */
    save("expenses", isNew?null:e.id, data, function(){ toast("Expense saved"); });
  }, (isNew || e.poId) ? null : function(){ remove("expenses", e.id, "this expense"); });
}
function renderLedger(){
  var f=state.filters.ledger;
  var mf=moneyF.led, every=ledgerRows();
  fillMoneySelect("led", "month", "Any month", every.map(function(r){ return monthKey(r.date); }), monthLabel);
  var picked=every.filter(function(r){
    return (f==="all" || r.dir===f) && (!mf.kind || r.kind===mf.kind) && (!mf.method || r.method===mf.method) &&
      (!mf.month || monthKey(r.date)===mf.month) && matchesQ(mf.q, [r.label, r.ref, r.method, r.kind, r.orig]);
  });
  var inSum=sum(picked.filter(function(r){ return r.dir==="in"; }), function(r){ return r.amount; });
  var outSum=sum(picked.filter(function(r){ return r.dir==="out"; }), function(r){ return r.amount; });
  moneyCount("led", picked.length, every.length, "in "+usd(inSum)+" · out "+usd(outSum));
  /* A search reaches the whole history; the plain list shows the latest movements. */
  var rows=Object.keys(mf).some(function(k){ return !!mf[k]; }) ? picked : picked.slice(0,180);
  $("ledger-body").innerHTML = rows.length ? rows.map(function(r){
    return '<tr><td>'+fmtDate(r.date)+'</td><td>'+esc(r.label)+(r.orig?' <span class="tiny faint">('+esc(r.orig)+')</span>':'')+'</td>'+
      '<td class="mono tiny">'+esc(r.ref||"")+'</td><td class="tiny muted">'+esc(r.method||"")+'</td>'+
      '<td class="num">'+(r.dir==="in"?money(r.amount):'')+'</td>'+
      '<td class="num">'+(r.dir==="out"?money(r.amount):'')+'</td></tr>';
  }).join("") : emptyRow(6, every.length ? "Nothing matches the search." : "No movements recorded yet.");
}

/* ============================================================
   22. TEAM
   ============================================================ */
/* Search and filters on the Team page. */
var teamF={emp:{q:"",role:"",status:""}, hist:{q:"",month:"",method:""}};
document.querySelectorAll("[data-tf]").forEach(function(inp){
  inp.addEventListener("input", function(){ teamF[inp.dataset.tf][inp.dataset.k]=inp.value; renderTeam(); });
});
function teamOn(key){ return Object.keys(teamF[key]).some(function(k){ return !!teamF[key][k]; }); }
function teamSelect(key, k, label, values, labeller){
  var el=document.querySelector('[data-tf="'+key+'"][data-k="'+k+'"]'); if(!el) return;
  var vals=values.filter(function(v, i){ return v && values.indexOf(v)===i; });
  el.innerHTML='<option value="">'+esc(label)+'</option>'+vals.map(function(v){ return '<option value="'+esc(v)+'">'+esc(labeller ? labeller(v) : v)+'</option>'; }).join("");
  el.value=teamF[key][k];
}
function renderTeam(){
  var mk=thisMonth().replace("-","").slice(2);
  var active=state.employees.filter(function(e){ return e.active!==false; });
  var paidThis=state.payroll.filter(function(p){ return p.month===mk; });
  $("payroll-title").textContent="Payroll · "+monthLabel(thisMonth());

  var ef=teamF.emp;
  teamSelect("emp", "role", "All roles", state.employees.map(function(e){ return e.role; }).sort());
  var people=state.employees.filter(function(e){
    var paid=paidThis.some(function(p){ return p.employeeId===e.id; }), inactive=e.active===false;
    if(ef.role && e.role!==ef.role) return false;
    if(ef.status==="due" && (paid || inactive)) return false;
    if(ef.status==="paid" && !paid) return false;
    if(ef.status==="inactive" && !inactive) return false;
    return matchesQ(ef.q, [e.name, e.role, e.notes]);
  });
  var tc=document.querySelector('[data-tcount="emp"]');
  if(tc) tc.textContent = teamOn("emp") ? people.length+" of "+state.employees.length+" · "+money(sum(people,function(e){ return e.monthlySalary; }))+" a month" : "";
  $("payroll-body").innerHTML = people.length ? people.map(function(e){
    var rec=paidThis.filter(function(p){ return p.employeeId===e.id; })[0];
    return '<tr><td class="strong">'+esc(e.name)+'</td><td class="tiny muted">'+esc(e.role||"")+'</td>'+
      '<td class="num">'+money(e.monthlySalary)+'</td>'+
      '<td>'+(rec?'<span class="pill good">Paid '+fmtDate(rec.paidDate)+'</span>':(e.active===false?'<span class="pill neutral">Inactive</span>':'<span class="pill warn">Due</span>'))+'</td>'+
      '<td style="text-align:right">'+
        (rec||e.active===false ? '<button class="btn quiet sm" data-emp="'+e.id+'">Edit</button>'
          : '<button class="btn sm primary" data-pay="'+e.id+'">Mark paid</button> <button class="btn quiet sm" data-emp="'+e.id+'">Edit</button>')+
      '</td></tr>';
  }).join("") : emptyRow(5, state.employees.length ? "Nobody matches the search." : "Nobody added yet. If you are staff rather than the owner, this page stays empty by design.");
  if(!can("team",2)) dropEls("payroll-body", "[data-pay]");
  $("payroll-body").querySelectorAll("[data-pay]").forEach(function(b){
    b.addEventListener("click", function(){ payEmployee(b.dataset.pay); });
  });
  $("payroll-body").querySelectorAll("[data-emp]").forEach(function(b){
    b.addEventListener("click", function(){ editEmployee(byId(state.employees, b.dataset.emp)); });
  });

  var hf=teamF.hist;
  teamSelect("hist", "month", "Any month", sortBy(state.payroll, function(p){ return payrollMonthKey(p); }, true).map(payrollMonthKey), monthLabel);
  var matched=sortBy(state.payroll.filter(function(p){
    return (!hf.month || payrollMonthKey(p)===hf.month) && (!hf.method || p.method===hf.method) && matchesQ(hf.q, [p.employeeName]);
  }), function(p){ return p.paidDate||p.month||""; }, true);
  var hc=document.querySelector('[data-tcount="hist"]');
  if(hc) hc.textContent = teamOn("hist") ? matched.length+" payments · "+money(sum(matched,function(p){ return p.amount; })) : "";
  /* Unfiltered, the latest twelve; a search reaches the whole history. */
  var hist = teamOn("hist") ? matched : matched.slice(0,12);
  $("payhist-body").innerHTML = hist.length ? hist.map(function(p){
    return '<tr><td class="mono">'+esc(p.month||"")+'</td><td>'+esc(p.employeeName||"")+'</td>'+
      '<td class="tiny muted">'+fmtDate(p.paidDate)+'</td><td class="num">'+money(p.amount)+'</td></tr>';
  }).join("") : emptyRow(4, state.payroll.length ? "No payment matches the search." : "No salary payments recorded.");
}
function payEmployee(id){
  var e=byId(state.employees,id); if(!e) return;
  var mk=thisMonth().replace("-","").slice(2);
  save("payroll_payments", null, {employeeId:e.id, method:"Cash"}, function(res){ toast(e.name+" marked paid", false, res && res.undo); });
}
function editEmployee(e){
  var isNew=!e; var d=e||{name:"", role:"", monthlySalary:0, active:true, notes:""};
  openForm((isNew?"Add":"Edit")+" person", [
    {fields:[{id:"emp-name", label:"Name", value:d.name}, {id:"emp-role", label:"Role", value:d.role}]},
    {fields:[{id:"emp-salary", label:"Monthly salary", type:"number", step:"0.01", value:num(d.monthlySalary)},
             {id:"emp-active", label:"Status", type:"select", options:["Active","Inactive"], value:(d.active===false?"Inactive":"Active")}]},
    {fields:[{id:"emp-notes", label:"Notes", type:"textarea", value:d.notes}]}
  ], function(){
    if(!val("emp-name")){ toast("Name is required", true); return false; }
    save("employees", isNew?null:e.id, {name:val("emp-name"), role:val("emp-role"), monthlySalary:valNum("emp-salary"),
      active:val("emp-active")==="Active", notes:val("emp-notes")}, function(){ toast("Saved"); });
  }, isNew ? null : function(){ remove("employees", e.id, e.name); });
}

/* ============================================================
   23. SETTINGS
   ============================================================ */
var settingsDirty=false;
/* Logo and cover photo: scaled down in the browser before upload so they stay light. */
var brandTarget=null;
function renderBrandImages(){
  [["logo","s-logo-box","Logo"],["hero","s-hero-box","Picture"]].forEach(function(x){
    var url=state.settings[x[0]], box=$(x[1]); if(!box) return;
    box.innerHTML=(url ? '<img src="'+esc(url)+'" alt="'+x[2]+'">' : '<span class="tiny faint">None yet</span>')+
      (can("settings",2) ? '<button class="btn sm" type="button" data-up="'+x[0]+'">'+(url?"Replace":"Upload")+'</button>'+
        (url ? '<button class="btn quiet sm" type="button" data-rm="'+x[0]+'">Remove</button>' : '') : '');
  });
  document.querySelectorAll("[data-up]").forEach(function(b){ b.onclick=function(){ brandTarget=b.dataset.up; $("s-image-file").value=""; $("s-image-file").click(); }; });
  document.querySelectorAll("[data-rm]").forEach(function(b){ b.onclick=function(){
    api("DELETE", "brand/"+b.dataset.rm).then(function(saved){ state.settings=Object.assign({}, state.settings, saved); renderBrandImages(); toast("Removed"); })
      .catch(function(e){ toast(e.message, true); });
  }; });
}
function shrinkImage(file, maxW, keepPng){
  return new Promise(function(ok, fail){
    var r=new FileReader();
    r.onerror=function(){ fail(new Error("Could not read that file")); };
    r.onload=function(){
      var img=new Image();
      img.onerror=function(){ fail(new Error("That file is not an image")); };
      img.onload=function(){
        var w=Math.min(maxW, img.naturalWidth), h=Math.round(img.naturalHeight*w/img.naturalWidth);
        var c=document.createElement("canvas"); c.width=w; c.height=h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        var webp = keepPng ? c.toDataURL("image/webp", 0.9) : "";
        ok(keepPng ? (webp.indexOf("data:image/webp")===0 ? webp : c.toDataURL("image/png")) : c.toDataURL("image/jpeg", 0.85));
      };
      img.src=r.result;
    };
    r.readAsDataURL(file);
  });
}
$("s-image-file").addEventListener("change", function(){
  var f=this.files[0], which=brandTarget; if(!f || !which) return;
  /* A logo keeps its transparency; a cover photo becomes a compact JPEG. */
  shrinkImage(f, which==="logo" ? 800 : 1600, which==="logo").then(function(data){
    return api("PUT", "brand/"+which, {data:data});
  }).then(function(saved){ state.settings=Object.assign({}, state.settings, saved); prepareWhiteLogo(); renderBrandImages(); toast(which==="logo" ? "Logo saved" : "Cover photo saved"); })
    .catch(function(e){ toast(e.message, true); });
});
function renderCurrencies(){
  var rows=state.currencies||[];
  $("cur-body").innerHTML = rows.length ? rows.map(function(c){
    var n=state.transactions.filter(function(t){ return txCur(t)===c.code; }).length;
    return '<tr class="clickable" data-cur="'+c.id+'"><td class="mono strong">'+esc(c.code)+(c.active?'':' <span class="pill neutral">hidden</span>')+'</td>'+
      '<td>'+esc(c.name)+'</td><td>'+esc(c.symbol||"—")+'</td><td class="num mono">'+num(c.rate)+'</td><td class="num">'+n+'</td></tr>';
  }).join("") : emptyRow(5,"Only US dollars so far.");
  $("cur-body").querySelectorAll("[data-cur]").forEach(function(r){
    r.addEventListener("click", function(){ editCurrency(byId(state.currencies, r.dataset.cur)); });
  });
}
function editCurrency(c){
  var isNew=!c; var d=c||{code:"", name:"", symbol:"", rate:1, active:true};
  openForm((isNew?"Add":"Edit")+" currency", [
    {fields:[{id:"cu-code", label:"Code", value:d.code, placeholder:"ILS"},
             {id:"cu-name", label:"Name", value:d.name, placeholder:"Israeli shekel"},
             {id:"cu-symbol", label:"Symbol", value:d.symbol, placeholder:"₪"}]},
    {fields:[{id:"cu-rate", label:"Units per $1 today", type:"number", step:"0.0001", min:0, value:num(d.rate)},
             {id:"cu-active", label:"Show on new offers", type:"select", options:[{value:"1",label:"Yes"},{value:"0",label:"No"}], value:d.active?"1":"0"}]},
    {note:"Changing the rate only affects offers written from now on. Each saved deal keeps the rate it was written at."}
  ], function(){
    var code=val("cu-code").toUpperCase();
    if(!/^[A-Z]{3}$/.test(code)){ toast("The code is three letters, like ILS or JOD", true); return false; }
    if(code==="USD"){ toast("US dollars are the base currency and are always there", true); return false; }
    if(!val("cu-name")){ toast("Name is required", true); return false; }
    if(valNum("cu-rate")<=0){ toast("The rate must be more than zero", true); return false; }
    save("currencies", isNew?null:c.id, {code:code, name:val("cu-name"), symbol:val("cu-symbol"), rate:valNum("cu-rate"), active:val("cu-active")==="1"},
      function(){ toast("Currency saved"); });
  }, isNew ? null : function(){ remove("currencies", c.id, c.code); });
}
$("cur-add").addEventListener("click", function(){ editCurrency(null); });
function renderSettings(){
  renderBrandImages();
  if(can("settings",2)) renderCurrencies();
  if(settingsDirty) return;
  var s=state.settings;
  var map={"s-name":s.name,"s-tagline":s.tagline,"s-phone":s.phone,"s-email":s.email,"s-website":s.website,
    "s-address":s.address,"s-vat":num(s.vatPct),"s-validity":num(s.validityDays),
    "s-terms-q":s.termsQuotation,"s-terms-a":s.termsAgreement,"s-terms-i":s.termsInvoice,"s-terms-w":s.termsWarranty,
    "s-intro":s.introText,"s-bullets":s.offerNotes,"s-cover-note":s.coverNote,
    "s-overdue":num(s.overdueDays),"s-stale":num(s.staleDays),"s-variance":num(s.varianceFlag),"s-warranty":num(s.warrantyMonths)};
  Object.keys(map).forEach(function(id){ var n=$(id); if(n) n.value = map[id]==null?"":map[id]; });
}
["s-name","s-tagline","s-phone","s-email","s-website","s-address","s-vat","s-validity",
 "s-terms-q","s-terms-a","s-terms-i","s-terms-w","s-intro","s-bullets","s-cover-note","s-overdue","s-stale","s-variance","s-warranty"].forEach(function(id){
  var n=$(id); if(n) n.addEventListener("input", function(){ settingsDirty=true; $("s-saved").textContent=""; });
});
$("s-save").addEventListener("click", function(){
  var data={
    name:val("s-name")||"nestify", tagline:val("s-tagline"), phone:val("s-phone"), email:val("s-email"),
    website:val("s-website"), address:val("s-address"), vatPct:valNum("s-vat"), validityDays:valNum("s-validity")||14,
    termsQuotation:val("s-terms-q"), termsAgreement:val("s-terms-a"), termsInvoice:val("s-terms-i"), termsWarranty:val("s-terms-w"),
    introText:$("s-intro").value.trim(), offerNotes:$("s-bullets").value.trim(), coverNote:val("s-cover-note"),
    overdueDays:valNum("s-overdue")||14, staleDays:valNum("s-stale")||21, varianceFlag:valNum("s-variance")||15,
    warrantyMonths:val("s-warranty")==="" ? 36 : valNum("s-warranty")
  };
  api("PUT", "settings", data).then(function(saved){
    settingsDirty=false; state.settings=Object.assign({}, DEFAULTS, saved);
    $("s-saved").textContent="Saved"; applyBrand(); render(); toast("Company settings saved");
  }).catch(function(e){ toast(e.message || "Could not save settings", true); });
});

/* ---------- Accounts (owner) and own password ---------- */
/* ---------- Your data: backup, restore, spreadsheet; Recently deleted ---------- */
var KIND_LABEL={service_request:"Service request", project:"Project", client:"Contact", product:"Product", base:"Base", cover:"Cover", supplier:"Supplier", employee:"Person",
  expense:"Expense", purchase_order:"Purchase order", service:"Service", offer_set:"Offer set", payment:"Payment", payroll_payment:"Salary payment", user:"Account"};
var backupsLoaded=false;
function renderData(){
  $("data-section").hidden = $("trash-section").hidden = !isOwner();
  if(!isOwner()) return;
  if(!backupsLoaded){ backupsLoaded=true; loadBackups(); }
  $("trash-empty").disabled = !state.trash.length;
  $("trash-body").innerHTML = state.trash.length ? state.trash.map(function(r){
    return '<tr><td class="strong">'+esc(r.label)+'</td><td><span class="pill neutral">'+esc(KIND_LABEL[r.kind]||r.kind)+'</span></td>'+
      '<td class="tiny muted">'+fmtDate((r.removed||"").slice(0,10))+(r.by ? ' · '+esc(r.by) : '')+'</td>'+
      '<td style="text-align:right; white-space:nowrap"><button class="btn sm" type="button" data-restore="'+r.id+'">Restore</button> '+
      '<button class="btn quiet sm" type="button" data-forget="'+r.id+'">Delete forever</button></td></tr>';
  }).join("") : emptyRow(4,"Nothing has been deleted.");
  $("trash-body").querySelectorAll("[data-restore]").forEach(function(b){
    b.addEventListener("click", function(){
      api("POST", "deleted/"+b.dataset.restore+"/restore").then(function(res){ return reload().then(function(){ toast(res.message||"Restored"); }); })
        .catch(function(e){ toast(e.message, true); });
    });
  });
  $("trash-body").querySelectorAll("[data-forget]").forEach(function(b){
    b.addEventListener("click", function(){
      if(!window.confirm("Delete this for good? It cannot be brought back after this.")) return;
      api("DELETE", "deleted/"+b.dataset.forget).then(reload).catch(function(e){ toast(e.message, true); });
    });
  });
}
$("trash-empty").addEventListener("click", function(){
  if(!window.confirm("Clear everything in Recently deleted? None of it can be brought back after this.")) return;
  api("DELETE", "deleted").then(function(){ return reload().then(function(){ toast("Recently deleted cleared"); }); }).catch(function(e){ toast(e.message, true); });
});
/* ---------- Backups ---------- */
function downloadBackupFile(name){
  var a=document.createElement("a"); a.href=BASE+"/api/backups/"+encodeURIComponent(name); a.download=name;
  document.body.appendChild(a); a.click(); a.remove();
}
$("data-backup").addEventListener("click", function(){
  var btn=this; btn.disabled=true;
  api("POST", "backups").then(function(res){ downloadBackupFile(res.name); toast("Backed up — the file is downloading"); loadBackups(); })
    .catch(function(e){ toast(e.message||"Could not make the backup", true); }).then(function(){ btn.disabled=false; });
});
function abKey(){ return "nestify.backup."+(state.user ? state.user.id : "anon"); }
function abDownloadOn(){ try{ return localStorage.getItem(abKey()+".auto")!=="0"; }catch(e){ return true; } }
function loadBackups(){
  if(!isOwner()) return;
  if(document.activeElement!==$("docs-folder")) $("docs-folder").value = state.settings.documentsFolderSet || state.settings.documentsFolder || "";
  api("GET", "backups").then(function(r){
    $("ab-days").value=String(r.days);
    $("ab-download").checked=abDownloadOn(); $("ab-download").disabled=!r.days;
    var last=r.list.filter(function(b){ return b.kind==="auto"; })[0];
    $("ab-status").textContent = !r.days ? "Automatic backups are off." :
      (last ? "Last automatic backup: "+fmtDate(last.createdAt.slice(0,10))+". Next one when the system is opened on or after "+fmtDate(r.nextDue)+"." :
              "The first automatic backup is made the next time the system is opened.");
    var kindName={auto:"Automatic", manual:"Back up now", "before-restore":"Before a restore"};
    $("ab-list").innerHTML = r.list.length ? r.list.slice(0,15).map(function(b){
      return '<tr><td>'+esc(kindName[b.kind]||b.kind)+'<div class="tiny faint mono">'+esc(b.name)+'</div></td><td class="tiny muted">'+fmtDate(b.createdAt.slice(0,10))+' '+esc(b.createdAt.slice(11,16))+'</td>'+
        '<td class="num tiny">'+(b.size>1048576 ? (b.size/1048576).toFixed(1)+" MB" : Math.max(1,Math.round(b.size/1024))+" KB")+'</td>'+
        '<td style="text-align:right"><button class="btn sm" type="button" data-bk="'+esc(b.name)+'">Download</button></td></tr>';
    }).join("") : emptyRow(4,"No copies on the server yet.");
    $("ab-list").querySelectorAll("[data-bk]").forEach(function(b){ b.addEventListener("click", function(){ downloadBackupFile(b.dataset.bk); }); });
    showBackupMail(r.mail||{});
  }).catch(function(){});
}
/* ---------- Backups by email ---------- */
function showBackupMail(m){
  $("bm-enabled").checked = m.enabled!==false;
  $("bm-to").value = m.recipient || "support@nestify.ps";
  $("bm-host").value = m.host || "";
  $("bm-security").value = m.security || "ssl";
  $("bm-port").value = m.port || (m.security==="tls" ? 587 : 465);
  $("bm-user").value = m.username || "";
  $("bm-pass").value = ""; $("bm-pass").placeholder = m.hasPassword ? "Saved — type to change" : "";
  $("bm-status").textContent = m.lastError ? "Last try failed: "+m.lastError
    : (m.lastSentAt ? "Last emailed "+fmtDate(m.lastSentAt.slice(0,10))+" "+m.lastSentAt.slice(11,16)+" to "+(m.recipient||"") : (m.host ? "Nothing emailed yet." : "Fill in the mail server to start."));
  $("bm-status").style.color = m.lastError ? "var(--bad)" : "";
}
function backupMailForm(){
  return {enabled:$("bm-enabled").checked, recipient:val("bm-to"), host:val("bm-host")||null, port:Number(val("bm-port"))||465,
    security:val("bm-security"), username:val("bm-user")||null, password:$("bm-pass").value, fromAddress:null};
}
$("bm-security").addEventListener("change", function(){ $("bm-port").value = val("bm-security")==="tls" ? 587 : 465; });
$("bm-save").addEventListener("click", function(){
  api("PUT", "backups/mail", backupMailForm()).then(function(r){ showBackupMail(r.mail||{}); toast("Saved"); })
    .catch(function(e){ toast(e.message, true); });
});
$("bm-send").addEventListener("click", function(){
  var b=this; b.disabled=true; toast("Sending a backup to "+val("bm-to")+"…");
  /* Saved first, so what is on screen is what is used. */
  api("PUT", "backups/mail", backupMailForm()).then(function(){ return api("POST", "backups/mail/send"); })
    .then(function(r){ toast(r.message||"Sent"); loadBackups(); })
    .catch(function(e){ toast(e.message, true); loadBackups(); })
    .then(function(){ b.disabled=false; });
});
/* After the system loads: a new automatic backup that has not been emailed yet goes now, quietly. */
function sendPendingBackupMail(pending){
  if(!pending || !isOwner() || sendPendingBackupMail.busy) return;
  sendPendingBackupMail.busy=true;
  api("POST", "backups/mail/pending").then(function(r){ if(r.sent) toast("Backup emailed"); })
    .catch(function(){}).then(function(){ sendPendingBackupMail.busy=false; });
}
$("docs-folder-save").addEventListener("click", function(){
  var dir=$("docs-folder").value.trim();
  api("PUT", "documents/folder", {folder:dir}).then(function(res){
    return reload().then(function(){ $("docs-folder").value=res.folder; toast("Documents will be kept in "+res.folder); });
  }).catch(function(e){ toast(e.message||"Could not save the folder", true); });
});
$("ab-days").addEventListener("change", function(){
  api("PUT", "backups/settings", {days:Number($("ab-days").value)}).then(function(){
    toast(Number($("ab-days").value) ? "Automatic backup saved" : "Automatic backups are off"); loadBackups();
  }).catch(function(e){ toast(e.message||"Could not save", true); });
});
$("ab-download").addEventListener("change", function(){
  try{ localStorage.setItem(abKey()+".auto", $("ab-download").checked ? "1" : "0"); }catch(e){}
  toast($("ab-download").checked ? "New automatic backups will download to this computer" : "Automatic backups stay on the server only");
});
/* A new automatic copy downloads by itself, once, on each computer that wants it. */
function autoDownloadBackup(info){
  if(!isOwner() || !info || !info.name || !abDownloadOn()) return;
  var seen=null; try{ seen=localStorage.getItem(abKey()+".last"); }catch(e){}
  if(seen===info.name) return;
  try{ localStorage.setItem(abKey()+".last", info.name); }catch(e){}
  downloadBackupFile(info.name);
  toast("Automatic backup downloaded — "+info.name);
}
$("data-clear-sales").addEventListener("click", function(){
  var n=(state.transactions||[]).length, p=(state.projects||[]).length;
  var typed=window.prompt("Start sales from scratch?\n\nThis deletes "+n+" offers / sales orders and "+p+" projects, with all their payments, payment schedules, deliveries, cover printing, warranties and support requests, and money kept on clients' accounts. The history (Undo) list is cleared too.\n\nClients, stock quantities, products, suppliers, expenses, team and settings stay as they are.\nA full backup is made first (Restore from a backup brings everything back).\n\nType DELETE to go ahead:");
  if(typed===null) return;
  if(String(typed).trim()!=="DELETE"){ toast("Nothing was deleted (DELETE was not typed)", true); return; }
  send("POST", "sales/clear", {confirm:"DELETE"}, function(res){
    toast("Sales start from scratch: "+((res&&res.offers)||0)+" offers and "+((res&&res.projects)||0)+" projects deleted. Backup kept: "+((res&&res.backup)||""));
  });
});
$("data-restore").addEventListener("click", function(){ $("data-file").value=""; $("data-file").click(); });
$("data-file").addEventListener("change", function(){
  var f=this.files[0]; if(!f) return;
  if(!window.confirm("Restore from “"+f.name+"”?\n\nEverything in the system now will be replaced by what is in this file. Accounts and passwords stay as they are.")) return;
  toast("Restoring…");
  /* The file goes up in pieces of about half a megabyte, so no host limit on uploads gets in the way. */
  var upload=(Date.now().toString(36)+Math.random().toString(36).slice(2)+"xxxxxxxxxxxxxxxx").replace(/[^a-z0-9]/gi,"").slice(0,24);
  f.arrayBuffer().then(function(buf){
    var bytes=new Uint8Array(buf), size=375000, pieces=Math.max(1, Math.ceil(bytes.length/size)), i=0;
    function b64(u8){ var s=""; for(var k=0;k<u8.length;k+=8192) s+=String.fromCharCode.apply(null, u8.subarray(k, k+8192)); return btoa(s); }
    function next(){
      if(i>=pieces) return api("POST", "restore/finish", {upload:upload});
      var n=i; i++;
      if(pieces>2) toast("Restoring… "+Math.round(n/pieces*100)+"%");
      return api("POST", "restore/piece", {upload:upload, index:n, data:b64(bytes.subarray(n*size, (n+1)*size))}).then(next);
    }
    return next();
  })
    .then(function(j){ return reload().then(function(){ toast("Restored: "+j.deals+" deals and "+j.contacts+" contacts"+(j.from ? " from "+fmtDate(j.from.slice(0,10)) : "")+
      (j.skipped ? ". "+j.skipped+" picture"+(j.skipped>1?"s were":" was")+" too large to bring back — add "+(j.skipped>1?"them":"it")+" again from the item." : "")); }); })
    .catch(function(e){ toast(e.message, true); });
});

/* ============================================================
   NOTIFICATIONS: stock that ran low or out, payments that fell due
   ============================================================ */
function alertsNow(){
  var out=[], today=todayISO();
  allStockRows().forEach(function(r){
    if(!isLow(r.kind, r.item)) return;
    var a=availableOf(r.kind, r.item), gone=a<=0;
    out.push({key:"stock:"+r.kind+":"+r.item.id+":"+(gone?"out":"low"), sev:gone?"bad":"warn",
      title: gone ? r.label+" has run out" : r.label+" is down to "+a,
      detail: (gone && a<0 ? (-a)+" more promised than in stock · " : "")+"Reorder point is "+num(r.item.reorderThreshold)+
        (incomingFor(r.kind, r.item.id)>0 ? " · "+incomingFor(r.kind, r.item.id)+" on the way" : ""),
      go:function(){ setView("inventory"); openStockItem(r.kind, r.item); }});
  });
  /* Payments falling due: for whoever sees money, and admins. */
  if(can("money") || (state.user && state.user.role==="admin")) state.transactions.forEach(function(t){
    if(!isLive(t) || t.status==="Quotation" || isSuperseded(t)) return;
    var ms=t.milestones||[];
    var push=function(key, due, label, amount){
      var late=daysSince(due);
      out.push({key:key, sev: late>0 ? "bad" : "warn",
        title:(late>0 ? "Payment overdue: " : "Payment due today: ")+(t.clientName||"")+" — "+label,
        detail:t.refNo+" · "+inCur(t, amount)+(late>0 ? " · "+late+" day"+(late>1?"s":"")+" late" : " · due "+fmtDate(due)),
        go:function(){ setView("sales"); openTx(t.id); }});
    };
    ms.forEach(function(m){ if(!m.paid && m.dueDate && m.dueDate<=today) push("pay:"+t.id+":"+m.id, m.dueDate, m.label||"payment stage", m.amount); });
    if(!ms.length && t.dueDate && t.dueDate<=today && txBalance(t)>0.004) push("due:"+t.id+":"+t.dueDate, t.dueDate, "balance", txBalance(t));
  });
  /* Items that were waiting are now on the shelf: one click delivers them. */
  if(can("sales",2)) readyToDeliver().forEach(function(x){
    var t=x.t;
    out.push({key:"deliver:"+t.id+":"+x.plan.now.map(function(r){ return r.li.id+"x"+r.qty; }).join(","), sev:"warn", kind:"Deliver",
      title:"Ready to deliver: "+(t.clientName||"")+" — "+t.refNo,
      detail:listQty(x.plan.now)+(x.plan.later.length ? " · still waiting: "+listQty(x.plan.later) : ""),
      act:{label:"Deliver now", fn:function(){ deliverReady(t, function(){ openAlerts(); }); }},
      go:function(){ setView("sales"); openTx(t.id); }});
  });
  /* Bases went out, but their covers were not sent to print yet. */
  if(can("sales")) state.transactions.filter(function(t){ return isLive(t) && deliveredSome(t); }).forEach(function(t){
    var p=coversPending(t); if(!p.notSent) return;
    out.push({key:"covers:"+t.id+":"+p.notSent, sev:"warn", kind:"Covers",
      title:"Covers not sent to print: "+(t.clientName||"")+" — "+t.refNo,
      detail:"The bases were delivered; "+p.notSent+" cover"+(p.notSent>1?"s are":" is")+" not sent to the printer yet",
      go:function(){ setView("sales"); openTx(t.id); }});
  });
  return sortBy(out, function(a){ return (a.sev==="bad"?"0":"1")+a.title; });
}
function renderBell(){
  if(!state.ready) return;
  var list=alertsNow();
  $("bell-count").hidden=!list.length; $("bell-count").textContent=list.length>99 ? "99+" : String(list.length);
  desktopAlerts(list);
}
function desktopKey(){ return "nestify.alerts."+(state.user ? state.user.id : "anon"); }
function desktopOn(){ try{ return window.Notification && Notification.permission==="granted" && localStorage.getItem(desktopKey()+".on")==="1"; }catch(e){ return false; } }
/* Each alert pops up on the desktop once. One that clears and comes back later pops up again. */
function desktopAlerts(list){
  if(!desktopOn()) return;
  var seen=null; try{ seen=JSON.parse(localStorage.getItem(desktopKey())||"null"); }catch(e){}
  var now={}; list.forEach(function(a){ now[a.key]=1; });
  var fresh=seen ? list.filter(function(a){ return !seen[a.key]; }) : [];
  if(!seen && list.length) show("nestify — "+list.length+" thing"+(list.length>1?"s":"")+" need your attention", list.slice(0,3).map(function(a){ return a.title; }).join("\n"), null);
  fresh.slice(0,5).forEach(function(a){ show(a.title, a.detail, a.go, a.key); });
  if(fresh.length>5) show("nestify — "+(fresh.length-5)+" more alerts", "Open the bell to see them all", null);
  try{ localStorage.setItem(desktopKey(), JSON.stringify(now)); }catch(e){}
  function show(title, body, go, tag){
    try{
      var n=new Notification(title, {body:body, tag:tag||undefined, icon:(state.settings && state.settings.logo) || undefined});
      n.onclick=function(){ window.focus(); if(go) go(); else openAlerts(); n.close(); };
    }catch(e){}
  }
}
function openAlerts(){
  var list=alertsNow();
  var supported=!!window.Notification, on=desktopOn(), blocked=supported && Notification.permission==="denied";
  var html=
    '<div class="panel" style="padding:12px 14px; display:flex; gap:12px; align-items:center; justify-content:space-between">'+
      '<div class="tiny">'+(!supported ? "This browser cannot show desktop notifications." :
        (blocked ? "Desktop notifications are blocked for this site. Allow them from the lock icon next to the address, then come back here." :
        (on ? "Desktop notifications are on: each new alert pops up on this computer while the system is open in a tab." :
              "Turn on desktop notifications to get a pop-up for each new alert while the system is open in a tab.")))+'</div>'+
      (supported && !blocked ? '<button class="btn sm'+(on?"":" primary")+'" type="button" id="al-toggle" style="white-space:nowrap">'+(on?"Turn off":"Turn on")+'</button>' : '')+
    '</div>'+
    '<div class="panel"><div class="table-wrap"><table><tbody>'+
      (list.length ? list.map(function(a, i){
        return '<tr class="clickable" data-al="'+i+'"><td style="width:1%"><span class="pill '+a.sev+'">'+(a.kind || (a.key.indexOf("stock")===0?"Stock":"Payment"))+'</span></td>'+
          '<td><div class="strong">'+esc(a.title)+'</div><div class="tiny muted">'+esc(a.detail)+'</div></td>'+
          '<td style="width:1%; text-align:right">'+(a.act ? '<button class="btn sm primary" type="button" data-act="'+i+'" style="white-space:nowrap">'+esc(a.act.label)+'</button>' : '')+'</td></tr>';
      }).join("") : emptyRow(2, "All clear — nothing needs you right now."))+
    '</tbody></table></div></div>';
  openDrawer("Notifications"+(list.length ? " · "+list.length : ""), html);
  $("drawer-body").querySelectorAll("[data-al]").forEach(function(r){
    r.addEventListener("click", function(e){ if(e.target.closest("[data-act]")) return; closeDrawer(); list[Number(r.dataset.al)].go(); });
  });
  $("drawer-body").querySelectorAll("[data-act]").forEach(function(b){
    b.addEventListener("click", function(){ b.disabled=true; list[Number(b.dataset.act)].act.fn(); });
  });
  if($("al-toggle")) $("al-toggle").addEventListener("click", function(){
    if(on){ try{ localStorage.setItem(desktopKey()+".on","0"); }catch(e){} openAlerts(); return; }
    Notification.requestPermission().then(function(p){
      if(p==="granted"){
        try{ localStorage.setItem(desktopKey()+".on","1"); localStorage.removeItem(desktopKey()); }catch(e){}
        toast("Desktop notifications are on"); renderBell();
      } else toast("The browser did not allow notifications", true);
      openAlerts();
    });
  });
}
$("bell").addEventListener("click", openAlerts);

/* ============================================================
   MONTHLY REPORT
   ============================================================ */
state.repMonth = thisMonth();
/* Everything for one month, in US dollars: cash in and out, approved offers, what is owed, stock moves. */
function monthReport(mk){
  var inRows=[], outRows=[];
  state.transactions.forEach(function(t){
    normalizedPayments(t).forEach(function(p){
      if(monthKey(p.date)!==mk) return;
      var a=toBase(t, p.amount);
      if(a>=0) inRows.push({date:p.date, who:t.clientName||"", clientId:t.clientId, ref:t.refNo, how:p.method||"", amount:a, orig:txCur(t)!=="USD" ? inCur(t,p.amount) : ""});
      else outRows.push({date:p.date, what:"Refund — "+(t.clientName||""), clientId:t.clientId, ref:t.refNo, kind:"Refund", amount:-a});
    });
  });
  state.expenses.forEach(function(e){
    if(monthKey(e.date)===mk) outRows.push({date:e.date, what:(e.description||e.category||"Expense")+(e.vendor?" — "+e.vendor:""), kind:e.category||"Expense", amount:num(e.amount)});
  });
  state.payroll.forEach(function(p){
    var d=p.paidDate || (payrollMonthKey(p)+"-01");
    if(monthKey(d)===mk) outRows.push({date:d, what:"Salary — "+(p.employeeName||""), kind:"Salary", amount:num(p.amount)});
  });
  var approved=state.transactions.filter(function(t){ return t.status!=="Cancelled" && monthKey(t.agreementDate)===mk; });
  /* What falls due in the month: each payment stage with its date, or the balance of a deal without stages. */
  var due=[], today=todayISO();
  state.transactions.forEach(function(t){
    if(!isLive(t) || t.status==="Quotation" || isSuperseded(t)) return;
    var ms=t.milestones||[];
    ms.forEach(function(m){
      if(monthKey(m.dueDate)!==mk) return;
      due.push({date:m.dueDate, t:t, what:m.label||"Payment stage", amount:toBase(t,m.amount), orig:inCur(t,m.amount),
        status: m.paid ? "Received" : (m.dueDate<today ? "Overdue" : "Due")});
    });
    if(!ms.length && monthKey(t.dueDate)===mk){
      var bal=txBalance(t);
      due.push({date:t.dueDate, t:t, what:"Balance of the deal", amount:toBase(t,Math.max(0,bal)), orig:inCur(t,Math.max(0,bal)),
        status: bal<=0.004 ? "Received" : (t.dueDate<today ? "Overdue" : "Due")});
    }
  });
  due=sortBy(due, function(d){ return d.date; });
  var owed=state.transactions.filter(function(t){ return isLive(t) && txBalance(t)>0.004 && t.status!=="Quotation"; });

  var stock=[];
  allStockRows().forEach(function(r){
    var it=r.item, rec=0, back=0, out=0;
    state.deliveries.forEach(function(d){
      if(monthKey(d.date)!==mk || !lineUses(d, r.kind, it.id)) return;
      if(d.type==="return") back+=num(d.qty); else out+=num(d.qty);
    });
    state.orders.forEach(function(o){
      if(o.status!=="Received" || monthKey(o.receivedDate)!==mk) return;
      (o.lines||[]).forEach(function(l){ if(l.kind===r.kind && l.itemId===it.id) rec+=num(l.qty); });
    });
    if(r.kind==="product") state.expenses.forEach(function(e){
      if(e.linkedProductId===it.id && monthKey(e.date)===mk) rec+=num(e.qtyPurchased);
    });
    stock.push({kind:r.kind, name:it.name, received:rec, returned:back, delivered:out, net:rec+back-out, onHand:num(it.stockOnHand)});
  });
  stock=sortBy(stock, function(s){ return (s.received+s.returned+s.delivered ? "0" : "1")+s.name.toLowerCase(); });

  var cashIn=sum(inRows, function(r){ return r.amount; }), cashOut=sum(outRows, function(r){ return r.amount; });
  return {
    inRows:sortBy(inRows, function(r){ return r.date; }), outRows:sortBy(outRows, function(r){ return r.date; }),
    cashIn:cashIn, cashOut:cashOut, net:cashIn-cashOut,
    approved:sortBy(approved, function(t){ return t.agreementDate; }), approvedTotal:sum(approved, baseOf(txTotal)),
    owed:sortBy(owed, function(t){ return -toBase(t, txBalance(t)); }), owedTotal:sum(owed, function(t){ return toBase(t, txBalance(t)); }),
    stock:stock, pl:plForMonth(mk),
    due:due, dueOpen:sum(due.filter(function(d){ return d.status!=="Received"; }), function(d){ return d.amount; }),
    dueAll:sum(due, function(d){ return d.amount; })
  };
}
/* Search and filters on the report: every table follows them, and so do the figures. */
var repF={q:"", client:"", kind:"", moved:""};
document.querySelectorAll("[data-rf]").forEach(function(inp){
  inp.addEventListener("input", function(){ repF[inp.dataset.rf]=inp.value; renderReports(); });
});
$("rf-clear").addEventListener("click", function(){
  Object.keys(repF).forEach(function(k){ repF[k]=""; });
  document.querySelectorAll("[data-rf]").forEach(function(inp){ inp.value=""; });
  renderReports();
});
function repFilterOn(){ return Object.keys(repF).some(function(k){ return !!repF[k]; }); }
function filteredReport(R){
  var f=repF, byClient=function(id){ return !f.client || id===f.client; };
  var dealQ=function(t, extra){ return matchesQ(f.q, [t.refNo, t.clientName, t.site, t.soldBy].concat(extra||[]).concat((t.lineItems||[]).map(function(li){ return li.name; }))); };
  var out=Object.assign({}, R);
  out.inRows=R.inRows.filter(function(r){ return byClient(r.clientId) && matchesQ(f.q, [r.who, r.ref, r.how]); });
  /* Expenses and salaries belong to no client: a client filter keeps only that client's refunds. */
  out.outRows=R.outRows.filter(function(r){ return (!f.client || r.clientId===f.client) && matchesQ(f.q, [r.what, r.kind, r.ref]); });
  out.approved=R.approved.filter(function(t){ return byClient(t.clientId) && dealQ(t); });
  out.owed=R.owed.filter(function(t){ return byClient(t.clientId) && dealQ(t); });
  out.due=R.due.filter(function(d){ return byClient(d.t.clientId) && dealQ(d.t, [d.what, d.status]); });
  out.stock=R.stock.filter(function(s){
    return (!f.kind || s.kind===f.kind) && (!f.moved || s.received+s.returned+s.delivered>0) && matchesQ(f.q, [s.name, s.kind]);
  });
  out.cashIn=sum(out.inRows, function(r){ return r.amount; }); out.cashOut=sum(out.outRows, function(r){ return r.amount; });
  out.net=out.cashIn-out.cashOut;
  out.approvedTotal=sum(out.approved, baseOf(txTotal));
  out.owedTotal=sum(out.owed, function(t){ return toBase(t, txBalance(t)); });
  out.dueOpen=sum(out.due.filter(function(d){ return d.status!=="Received"; }), function(d){ return d.amount; });
  return out;
}
function renderReports(){
  var cs=document.querySelector('[data-rf="client"]'), clients={};
  state.transactions.forEach(function(t){ if(t.clientId) clients[t.clientId]=t.clientName||"—"; });
  cs.innerHTML='<option value="">All clients</option>'+sortBy(Object.keys(clients), function(id){ return clients[id].toLowerCase(); })
    .map(function(id){ return '<option value="'+id+'">'+esc(clients[id])+'</option>'; }).join("");
  cs.value=repF.client;
  $("rf-clear").hidden=!repFilterOn();
  $("rf-note").textContent = repF.client||repF.q ? "The figures and every table below follow the filters." : "";
  var sel=$("rep-month");
  /* The coming year is there too, to see what falls due ahead. */
  var months=[]; for(var i=12;i>=-23;i--) months.push(addMonths(thisMonth(), i));
  sel.innerHTML=months.map(function(k){ return '<option value="'+k+'"'+(k===state.repMonth?" selected":"")+'>'+esc(monthLabel(k))+'</option>'; }).join("");
  var R=filteredReport(monthReport(state.repMonth));
  $("rep-figs").innerHTML =
    figure("Received", usd(R.cashIn,0)) +
    figure("Paid out", usd(R.cashOut,0)) +
    figure("Net cash (in − out)", usd(R.net,0)) +
    figure("Approved offers · "+R.approved.length, usd(R.approvedTotal,0)) +
    figure("Still to collect", usd(R.owedTotal,0));
  /* Team figures, for the month chosen; only for accounts that may see the team. */
  $("rep-team-sec").hidden=!can("team");
  if(can("team")){
    var staff=(state.employees||[]).filter(function(e){ return e.active!==false; });
    var pk=state.repMonth.replace("-","").slice(2);
    $("rep-team").innerHTML =
      figure("People on payroll", String(staff.length)) +
      figure("Monthly cost", money0(sum(staff,function(e){ return e.monthlySalary; }))) +
      figure("Paid in "+monthShort(state.repMonth), money0(sum((state.payroll||[]).filter(function(p){ return p.month===pk; }),function(p){ return p.amount; })));
  }
  $("rep-in-sum").textContent=R.inRows.length+" payments · "+usd(R.cashIn);
  $("rep-out-sum").textContent=R.outRows.length+" payments · "+usd(R.cashOut);
  $("rep-in").innerHTML = R.inRows.length ? R.inRows.map(function(r){
    return '<tr><td>'+fmtDate(r.date)+'</td><td>'+esc(r.who)+'<div class="tiny faint">'+esc(r.how)+(r.orig?' · '+esc(r.orig):'')+'</div></td><td class="mono tiny">'+esc(r.ref)+'</td><td class="num">'+usd(r.amount)+'</td></tr>';
  }).join("") : emptyRow(4,repFilterOn() ? "Nothing matches the filters." : "Nothing received this month.");
  $("rep-out").innerHTML = R.outRows.length ? R.outRows.map(function(r){
    return '<tr><td>'+fmtDate(r.date)+'</td><td>'+esc(r.what)+'</td><td class="tiny muted">'+esc(r.kind)+'</td><td class="num">'+usd(r.amount)+'</td></tr>';
  }).join("") : emptyRow(4,repFilterOn() ? "Nothing matches the filters." : "Nothing paid out this month.");
  var open=R.due.filter(function(d){ return d.status!=="Received"; }).length;
  $("rep-due-sum").textContent=R.due.length+" due · "+open+" not paid yet · "+usd(R.dueOpen)+" to collect";
  $("rep-due").innerHTML = R.due.length ? R.due.map(function(d){
    var pill={Received:"good", Due:"info", Overdue:"bad"}[d.status];
    return '<tr class="clickable" data-t="'+d.t.id+'"><td>'+fmtDate(d.date)+'</td><td>'+esc(d.t.clientName||"")+'</td><td class="mono tiny">'+esc(d.t.refNo)+'</td>'+
      '<td>'+esc(d.what)+'</td><td><span class="pill '+pill+'">'+d.status+'</span></td>'+
      '<td class="num'+(d.status==="Received"?" faint":" strong")+'">'+d.orig+(txCur(d.t)!=="USD" ? '<div class="tiny faint">'+usd(d.amount)+'</div>' : '')+'</td></tr>';
  }).join("") : emptyRow(6,repFilterOn() ? "Nothing matches the filters." : "Nothing falls due this month.");
  $("rep-approved-sum").textContent=R.approved.length+" offers · "+usd(R.approvedTotal);
  $("rep-approved").innerHTML = R.approved.length ? R.approved.map(function(t){
    return '<tr class="clickable" data-t="'+t.id+'"><td class="mono">'+esc(t.refNo)+'</td><td>'+esc(t.clientName||"")+'</td><td>'+fmtDate(t.agreementDate)+'</td><td>'+dealStage(t)+'</td>'+
      '<td class="num">'+inCur(t,txTotal(t))+'</td><td class="num">'+(txBalance(t)>0.004?inCur(t,txBalance(t)):'<span class="faint">—</span>')+'</td></tr>';
  }).join("") : emptyRow(6,repFilterOn() ? "Nothing matches the filters." : "No offer was approved this month.");
  $("rep-owed-sum").textContent=R.owed.length+" deals · "+usd(R.owedTotal);
  $("rep-owed").innerHTML = R.owed.length ? R.owed.map(function(t){
    return '<tr class="clickable" data-t="'+t.id+'"><td class="mono">'+esc(t.refNo)+'</td><td>'+esc(t.clientName||"")+'</td><td>'+dealStage(t)+'</td>'+
      '<td class="num">'+inCur(t,txTotal(t))+'</td><td class="num">'+inCur(t,txPaid(t))+'</td><td class="num strong">'+inCur(t,txBalance(t))+'</td></tr>';
  }).join("") : emptyRow(6,repFilterOn() ? "Nothing matches the filters." : "Nobody owes anything.");
  $("rep-stock").innerHTML = R.stock.length ? R.stock.map(function(s){
    var z=function(v){ return v ? String(v) : '<span class="faint">—</span>'; };
    return '<tr><td class="strong">'+esc(s.name)+'</td><td class="tiny muted">'+esc(s.kind)+'</td><td class="num">'+z(s.received)+'</td><td class="num">'+z(s.returned)+'</td>'+
      '<td class="num">'+z(s.delivered)+'</td><td class="num">'+(s.net ? (s.net>0?"+":"−")+Math.abs(s.net) : '<span class="faint">—</span>')+'</td><td class="num strong">'+s.onHand+'</td></tr>';
  }).join("") : emptyRow(7,repFilterOn() ? "Nothing matches the filters." : "No stock items yet.");
  $("view-reports").querySelectorAll("[data-t]").forEach(function(r){
    r.addEventListener("click", function(){ setView("sales"); openTx(r.dataset.t); });
  });
}
$("rep-month").addEventListener("change", function(){ state.repMonth=$("rep-month").value; renderReports(); });
$("rep-xlsx").addEventListener("click", function(){
  var btn=this, mk=state.repMonth, R=filteredReport(monthReport(mk)); btn.disabled=true;
  loadSheetLib().then(function(X){
    var wb=X.utils.book_new();
    var sheets=[
      ["Summary", [
        {"Line":"Received from clients ($)", "Value":r2(R.cashIn)},
        {"Line":"Paid out ($)", "Value":r2(R.cashOut)},
        {"Line":"Net cash, in − out ($)", "Value":r2(R.net)},
        {"Line":"Due this month, not paid yet ($)", "Value":r2(R.dueOpen)},
        {"Line":"Approved offers (count)", "Value":R.approved.length},
        {"Line":"Approved offers ($)", "Value":r2(R.approvedTotal)},
        {"Line":"Still to collect today ($)", "Value":r2(R.owedTotal)},
        {"Line":"Sales invoiced ($)", "Value":r2(R.pl.sales)},
        {"Line":"Profit after costs, expenses and salaries ($)", "Value":r2(R.pl.net)}]],
      ["Received", R.inRows.map(function(r){ return {"Date":r.date, "From":r.who, "Reference":r.ref, "Method":r.how, "Amount ($)":r2(r.amount), "Original":r.orig}; })],
      ["Paid out", R.outRows.map(function(r){ return {"Date":r.date, "What":r.what, "Kind":r.kind, "Amount ($)":r2(r.amount)}; })],
      ["Due this month", R.due.map(function(d){ return {"Due on":d.date, "Client":d.t.clientName, "Reference":d.t.refNo, "For":d.what,
        "Status":d.status, "Currency":txCur(d.t), "Amount":r2(d.amount*txRate(d.t)), "Amount ($)":r2(d.amount)}; })],
      ["Approved offers", R.approved.map(function(t){ return {"Reference":t.refNo, "Client":t.clientName, "Approved on":t.agreementDate, "Stage":t.status,
        "Currency":txCur(t), "Total":r2(txTotal(t)), "Total ($)":r2(toBase(t,txTotal(t))), "Still owed":r2(Math.max(0,txBalance(t)))}; })],
      ["Still to collect", R.owed.map(function(t){ return {"Reference":t.refNo, "Client":t.clientName, "Stage":t.status, "Currency":txCur(t),
        "Total":r2(txTotal(t)), "Paid":r2(txPaid(t)), "Owed":r2(txBalance(t)), "Owed ($)":r2(toBase(t,txBalance(t)))}; })],
      ["Stock", R.stock.map(function(s){ return {"Item":s.name, "Kind":s.kind, "Received":s.received, "Returned":s.returned, "Delivered":s.delivered, "Net change":s.net, "On hand now":s.onHand}; })]
    ];
    sheets.forEach(function(sh){
      X.utils.book_append_sheet(wb, sh[1].length ? X.utils.json_to_sheet(sh[1]) : X.utils.aoa_to_sheet([["Nothing this month"]]), sh[0]);
    });
    X.writeFile(wb, "nestify-report-"+mk+".xlsx");
  }).catch(function(e){ toast(e.message, true); }).then(function(){ btn.disabled=false; });
});

/* Spreadsheet: built in the browser from what the page already holds. */
function loadSheetLib(){
  if(window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise(function(ok, fail){
    var sc=document.createElement("script");
    /* Shipped with the app (SheetJS, Apache-2.0) so it works without internet. */
    sc.src=BASE+"/assets/vendor/xlsx.full.min.js";
    sc.onload=function(){ ok(window.XLSX); }; sc.onerror=function(){ fail(new Error("Could not load the spreadsheet tool")); };
    document.head.appendChild(sc);
  });
}
function r2(v){ return Math.round(num(v)*100)/100; }
function workbookSheets(){
  var stockRows=allStockRows().map(function(r){ var it=r.item;
    return {"Kind":r.kind, "Item":it.name, "Category / line":it.category||it.line||"", "Cost":r2(itemCost(it)), "On hand":num(it.stockOnHand),
      "Reserved":reservedFor(r.kind,it.id), "Incoming":incomingFor(r.kind,it.id), "Available":availableOf(r.kind,it), "Reorder at":num(it.reorderThreshold),
      "Dealer WB":r2(it.dealerPriceWB), "End user WB":r2(it.endUserPriceWB), "Dealer 48":r2(it.dealerPrice48), "End user 48":r2(it.endUserPrice48),
      "Programming fee":r2(it.programmingFee), "Cover add-on":r2(it.priceAddOn)}; });
  var sheets=[
    ["Deals", state.transactions.map(function(t){ return {"Reference":t.refNo, "Date":txDocDate(t), "Client":t.clientName, "Client type":t.clientType,
      "Region":t.region, "Site":t.site||"", "Responsible engineer":t.engineer||"", "Sold by":t.soldBy||"", "Stage":t.status, "Currency":txCur(t), "Rate per $1":txRate(t), "Subtotal":r2(txSubtotal(t)), "Discount %":r2(num(t.discountPct)*100), "Discount":r2(txDiscount(t)), "VAT":r2(txVat(t)), "Total":r2(txTotal(t)),
      "Paid":r2(txPaid(t)), "Balance":r2(txBalance(t)), "Total ($)":r2(toBase(t,txTotal(t))), "Cost of goods ($)":r2(txCOGS(t)), "Margin ($)":r2(txMargin(t)), "Invoiced on":t.invoiceDate||"", "Delivered on":t.deliveredDate||"",
      "Cancelled by":t.cancelledByName||"", "Cancelled on":(t.cancelledAt||"").slice(0,10), "Why cancelled":t.cancelReason||""}; })],
    ["Deal lines", [].concat.apply([], state.transactions.map(function(t){ return (t.lineItems||[]).map(function(li){
      return {"Reference":t.refNo, "Client":t.clientName, "Stage":t.status, "Item":li.name, "Qty":num(li.qty), "Delivered":num(li.deliveredQty),
        "Unit price":r2(li.unitPrice), "Line total":r2(num(li.qty)*num(li.unitPrice)), "Unit cost":r2(li.costSnapshot)}; }); }))],
    ["Payments", [].concat.apply([], state.transactions.map(function(t){ return normalizedPayments(t).map(function(p){
      return {"Date":p.date, "Reference":t.refNo, "Client":t.clientName, "Type":p.type, "Method":p.method, "Currency":txCur(t), "Amount":r2(p.amount), "Amount ($)":r2(toBase(t,p.amount))}; }); }))],
    ["Payment schedule", [].concat.apply([], state.transactions.map(function(t){ return (t.milestones||[]).map(function(m){
      return {"Reference":t.refNo, "Client":t.clientName, "Stage":m.label, "Due":m.dueDate||"", "Amount":r2(m.amount), "Paid":m.paid ? (m.paidDate||"yes") : ""}; }); }))],
    ["Contacts", state.clients.map(function(c){ var st=clientStats(c);
      return {"Name":c.name, "Type":c.type, "Region":c.region, "Tier":tierLabel(c), "Extra discount %":r2(num(c.discountPct)*100), "Phone":c.phone, "Email":c.email,
        "Deals":st.deals, "Billed":r2(st.billed), "Paid":r2(st.paid), "Outstanding":r2(st.outstanding)}; })],
    ["Stock", stockRows],
    ["Deliveries", state.deliveries.map(function(d){ var t=byId(state.transactions,d.transactionId)||{};
      return {"Date":d.date, "Reference":t.refNo||"", "Client":t.clientName||"", "Movement":d.type==="return" ? "Returned" : "Delivered",
        "Item":d.name, "Qty":num(d.qty), "Note":d.note||"", "By":d.by||""}; })],
    ["Purchase orders", state.orders.map(function(o){ return {"Order":o.refNo, "Supplier":o.supplierName, "Stage":o.status, "Ordered":o.orderedDate||"",
      "Expected":o.expectedDate||"", "Received":o.receivedDate||"", "Units":poUnits(o), "Cost":r2(poTotal(o))}; })],
    ["Suppliers", state.suppliers.map(function(sp){ var st=supplierStats(sp);
      return {"Supplier":sp.name, "Contact":sp.contact, "Phone":sp.phone, "Email":sp.email, "Country":sp.country, "Orders":st.orders, "Spent":r2(st.spent)}; })],
    ["Expenses", state.expenses.map(function(e){ return {"Date":e.date, "Category":e.category, "Description":e.description, "Paid to":e.vendor,
      "Method":e.paymentMethod, "Amount":r2(e.amount), "Purchase order":e.poRef||""}; })],
    ["Cash ledger", ledgerRows().map(function(r){ return {"Date":r.date, "Movement":r.label, "Reference":r.ref, "Method":r.method,
      "In":r.dir==="in" ? r2(r.amount) : "", "Out":r.dir==="out" ? r2(r.amount) : ""}; })],
    ["Profit and loss", monthKeys(12).map(plForMonth).map(function(m){ return {"Month":monthLabel(m.key), "Sales":r2(m.sales), "Cost of goods":r2(m.cogs),
      "Gross margin":r2(m.gross), "Expenses":r2(m.expenses), "Salaries":r2(m.payroll), "Net":r2(m.net), "Collected":r2(m.collected)}; })]
  ];
  if(can("team")){
    sheets.push(["Payroll", state.payroll.map(function(p){ return {"Month":p.month, "Person":p.employeeName, "Paid on":p.paidDate||"", "Method":p.method, "Amount":r2(p.amount)}; })]);
    sheets.push(["Team", state.employees.map(function(e){ return {"Name":e.name, "Role":e.role, "Monthly salary":r2(e.monthlySalary), "Active":e.active!==false ? "yes" : "no"}; })]);
  }
  return sheets;
}
$("data-xlsx").addEventListener("click", function(){
  var btn=this; btn.disabled=true;
  loadSheetLib().then(function(X){
    var wb=X.utils.book_new();
    workbookSheets().forEach(function(sh){
      var ws = sh[1].length ? X.utils.json_to_sheet(sh[1]) : X.utils.aoa_to_sheet([["Nothing recorded yet"]]);
      X.utils.book_append_sheet(wb, ws, sh[0]);
    });
    X.writeFile(wb, "nestify-"+todayISO()+".xlsx");
  }).catch(function(e){ toast(e.message, true); }).then(function(){ btn.disabled=false; });
});

function renderAccounts(){
  $("accounts-section").hidden = !isOwner();
  if(!isOwner()) return;
  $("acc-body").innerHTML = state.users.length ? state.users.map(function(u){
    return '<tr class="clickable" data-u="'+u.id+'"><td class="strong">'+esc(u.name)+'</td><td class="mono tiny">'+esc(u.email)+'</td>'+
      '<td><span class="pill '+(u.role==="owner"?"accent":(u.role==="admin"?"info":"neutral"))+'">'+esc(ROLE_LABEL[u.role]||u.role)+'</span>'+
        (u.role!=="owner" && u.permissions ? ' <span class="pill warn" title="Access adjusted for this person">custom</span>' : '')+
        (u.role!=="owner" && u.regions && Object.keys(u.regions).length ? ' <span class="pill info">'+esc(Object.keys(u.regions).map(function(k){ return k+": "+(u.regions[k]==="48 Region" ? "48" : "West Bank"); }).join(", "))+'</span>' : '')+
        (u.role!=="owner" && u.own && u.own.length ? ' <span class="pill info">'+esc(u.own.map(function(k){ return ({sales:"offers", projects:"projects", contacts:"contacts"}[k]||k)+": own only"; }).join(", "))+'</span>' : '')+'</td></tr>';
  }).join("") : emptyRow(3,"No accounts.");
  $("acc-body").querySelectorAll("[data-u]").forEach(function(r){
    r.addEventListener("click", function(){ editAccount(byId(state.users, r.dataset.u)); });
  });
}
var LEVEL_LABEL={0:"Hidden", 1:"View", 2:"Edit"};
/* The access table: one row per area, Hidden / View / View and change. */
function permsTableHtml(){
  var pa=state.permissionAreas; if(!pa) return "";
  return '<p class="eyebrow" style="margin-top:6px">What this account can see and change</p>'+
    '<div class="panel"><div class="table-wrap"><table id="u-perms"><tbody>'+
    pa.areas.map(function(a){
      var regional=(pa.regional||[]).indexOf(a.key)>=0, ownable=(pa.ownable||[]).indexOf(a.key)>=0;
      return '<tr><td>'+esc(a.label)+'</td><td style="text-align:right; white-space:nowrap">'+
        (ownable ? '<select data-own="'+a.key+'" aria-label="Whose '+esc(a.label)+'" style="width:auto; margin-right:8px; padding:4px 8px">'+
          '<option value="">Everyone\'s</option><option value="1">Only their own</option></select>' : '')+
        (regional ? '<select data-region="'+a.key+'" aria-label="Region for '+esc(a.label)+'" style="width:auto; margin-right:8px; padding:4px 8px">'+
          '<option value="">All regions</option><option value="West Bank">West Bank only</option><option value="48 Region">48 only</option></select>' : '')+
        '<div class="segmented" data-area="'+a.key+'" style="display:inline-flex; flex-wrap:nowrap">'+
        a.levels.map(function(l){ return '<button type="button" data-l="'+l+'">'+esc(a.key==="costs" && l===1 ? "Show" : LEVEL_LABEL[l])+'</button>'; }).join("")+
        '</div></td></tr>';
    }).join("")+'</tbody></table></div></div>'+
    '<p class="tiny muted" id="u-perms-note"></p>';
}
function setPerms(levels, regions, own){
  document.querySelectorAll("#u-perms [data-area]").forEach(function(seg){
    var v=num(levels[seg.dataset.area]);
    seg.querySelectorAll("button").forEach(function(b){ b.setAttribute("aria-pressed", String(num(b.dataset.l)===v)); });
  });
  if(regions) document.querySelectorAll("#u-perms [data-region]").forEach(function(s){ s.value=regions[s.dataset.region]||""; });
  document.querySelectorAll("#u-perms [data-own]").forEach(function(s){ s.value=(own||[]).indexOf(s.dataset.own)>=0 ? "1" : ""; });
  syncRegionSelects();
}
/* A region limit only means something where the area is not hidden. */
function syncRegionSelects(){
  var owner=$("u-role") && val("u-role")==="owner";
  document.querySelectorAll("#u-perms [data-region], #u-perms [data-own]").forEach(function(s){
    var on=document.querySelector('#u-perms [data-area="'+(s.dataset.region||s.dataset.own)+'"] [aria-pressed="true"]');
    s.disabled = owner || !on || num(on.dataset.l)===0;
  });
}
function readPerms(){
  var out={}, regions={};
  document.querySelectorAll("#u-perms [data-area]").forEach(function(seg){
    var on=seg.querySelector('[aria-pressed="true"]'); out[seg.dataset.area]=on ? num(on.dataset.l) : 0;
  });
  document.querySelectorAll("#u-perms [data-region]").forEach(function(s){ if(s.value && out[s.dataset.region]>0) regions[s.dataset.region]=s.value; });
  if(Object.keys(regions).length) out.regions=regions;
  var own=[];
  document.querySelectorAll("#u-perms [data-own]").forEach(function(s){ if(s.value && out[s.dataset.own]>0) own.push(s.dataset.own); });
  if(own.length) out.own=own;
  return out;
}
function presetFor(role){
  var pa=state.permissionAreas||{areas:[], presets:{}};
  if(role==="owner"){ var all={}; pa.areas.forEach(function(a){ all[a.key]=Math.max.apply(null, a.levels); }); return all; }
  return Object.assign({}, pa.presets[role] || pa.presets.staff || {});
}
function samePerms(a, b){ return !a.regions && !a.own && Object.keys(a).every(function(k){ return num(a[k])===num(b[k]); }); }
function editAccount(u){
  var isNew=!u; var d=u||{name:"", email:"", role:"staff"};
  openForm((isNew?"Add":"Edit")+" account", [
    {fields:[{id:"u-name", label:"Name", value:d.name}, {id:"u-email", label:"Email", type:"email", value:d.email}]},
    {fields:[{id:"u-role", label:"Starting point", type:"select", options:[{value:"staff", label:"Sales"},{value:"admin", label:"Admin"},{value:"owner", label:"Owner (everything)"}], value:d.role},
             {id:"u-pass", label:isNew?"Password":"New password (leave empty to keep)", type:"password", value:""}]},
    {html: permsTableHtml()}
  ], function(){
    if(!val("u-name") || !val("u-email")){ toast("Name and email are required", true); return false; }
    if(isNew && val("u-pass").length<8){ toast("Password needs at least 8 characters", true); return false; }
    var data={name:val("u-name"), email:val("u-email"), role:val("u-role")};
    /* Left as the starting point gives, the account follows it; changed, it keeps its own. */
    var perms=readPerms();
    data.permissions = (data.role==="owner" || samePerms(perms, presetFor(data.role))) ? null : perms;
    if(val("u-pass")) data.password=$("u-pass").value;
    save("users", isNew?null:u.id, data, function(){ toast("Account saved"); });
  }, (isNew || (state.user && u.id===state.user.id)) ? null : function(){ remove("users", u.id, "the account for "+u.name); });
  if(!$("u-perms")) return;
  var syncOwner=function(){
    var owner=val("u-role")==="owner";
    $("u-perms").querySelectorAll("button").forEach(function(b){ b.disabled=owner; });
    syncRegionSelects();
    $("u-perms-note").textContent = owner ? "An owner sees and changes everything, and alone manages accounts, backups and the bin."
      : "Hidden: the page is not shown at all. View: can look, cannot change. Edit: can look and change. A region (West Bank only, 48 only) keeps offers, projects or contacts to that region. Only their own: the account sees and changes only the offers it wrote, the projects it made or the contacts it added. Sales and Admin are starting points: change any row for this person. Accounts, backups and the bin stay with the owner.";
  };
  setPerms(u && u.role!=="owner" ? (u.access || presetFor(u.role)) : presetFor(d.role), (u && u.regions) || {}, (u && u.own) || []);
  syncOwner();
  $("u-role").addEventListener("change", function(){ setPerms(presetFor(val("u-role")), {}); syncOwner(); });
  $("u-perms").addEventListener("click", function(e){
    var b=e.target.closest("button[data-l]"); if(!b || b.disabled) return;
    b.parentNode.querySelectorAll("button").forEach(function(x){ x.setAttribute("aria-pressed", String(x===b)); });
    syncRegionSelects();
  });
}
$("acc-add").addEventListener("click", function(){ editAccount(null); });
$("pw-save").addEventListener("click", function(){
  var cur=$("pw-current").value, next=$("pw-new").value;
  if(next.length<8){ toast("New password needs at least 8 characters", true); return; }
  api("POST", "account/password", {current:cur, password:next}).then(function(){
    $("pw-current").value=""; $("pw-new").value=""; toast("Password changed");
  }).catch(function(e){ toast(e.message, true); });
});

/* ============================================================
   24. BOOT
   ============================================================ */
/* Editors open read-only for an account that may only look at that area. */
editClient = viewOnlyUnless("contacts", editClient);
editProject = viewOnlyUnless("projects", editProject);
editStock = viewOnlyUnless("inventory", editStock);
editCoverType = viewOnlyUnless("inventory", editCoverType);
editCategories = viewOnlyUnless("inventory", editCategories);
editService = viewOnlyUnless("inventory", editService);
editSet = viewOnlyUnless("sales", editSet);
editOrder = viewOnlyUnless("purchasing", editOrder);
editSupplier = viewOnlyUnless("purchasing", editSupplier);
editTier = viewOnlyUnless("settings", editTier);
editCurrency = viewOnlyUnless("settings", editCurrency);
editExpense = viewOnlyUnless("money", editExpense);
editEmployee = viewOnlyUnless("team", editEmployee);
editServiceRequest = viewOnlyUnless("service", editServiceRequest);
setSync(false, "Connecting");
wireAddButtons();
applyBrand();
setView("today");
startDb();
})();
