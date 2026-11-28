'use strict';

const gstValidation = typeof module !== 'undefined' && module.exports
  ? require('./gst-model.js').validateGstInvoice : validateGstInvoice;

const purchaseValidation = typeof module !== 'undefined' && module.exports
  ? require('./purchase-model.js').validatePurchases : validatePurchases;

const KEY='kirana-ai-v1-state', VERSION=1, MAX_Q=10000000, MAX_P=100000000, ZONE='Asia/Kolkata';
const seedRows=[['Rice','Staples','rice, chawal, akki, ಅಕ್ಕಿ','kg',45,60,50,5],['Sunflower oil','Oil','sunflower oil, oil, ಎಣ್ಣೆ','L',110,130,20,3],['Parle-G','Snacks','parle g, parle-g, parle biscuit','pcs',4,5,100,10],['Sugar','Staples','sugar, cheeni, sakkare, ಸಕ್ಕರೆ','kg',38,45,30,5],['Milk','Dairy','milk, doodh, haalu, ಹಾಲು','L',48,55,25,5],['Wheat flour','Staples','atta, wheat flour, godhi hittu','kg',36,45,40,5],['Toor dal','Staples','toor dal, arhar dal, togari bele','kg',120,145,20,3],['Moong dal','Staples','moong dal, hesaru bele','kg',105,130,15,3],['Salt','Staples','salt, namak, uppu, ಉಪ್ಪು','kg',18,24,25,4],['Groundnut oil','Oil','groundnut oil, oil, kadalekayi enne','L',145,170,12,3],['Curd','Dairy','curd, dahi, mosaru','kg',50,65,10,2],['Maggi 70g','Snacks','maggi, noodles','pcs',12,14,40,8],['Marie biscuits 100g','Snacks','marie, marie biscuit','pcs',20,25,30,5],['Tea powder 250g','Beverages','tea powder, chai patti, tea','pcs',85,100,15,3],['Coffee powder 100g','Beverages','coffee powder, coffee','pcs',75,90,12,3],['Bath soap 100g','Personal care','bath soap, soap, sabun','pcs',28,35,35,5],['Detergent 1kg packet','Household','detergent, washing powder','pcs',85,105,20,4],['Toothpaste 100g','Personal care','toothpaste, paste','pcs',55,70,20,4],['Turmeric powder 100g','Spices','turmeric, haldi, arishina','pcs',22,30,15,3],['Chilli powder 100g','Spices','chilli powder, mirchi powder, khara pudi','pcs',32,40,15,3]];
const unitScale=u=>u==='pcs'?1:1000, clone=x=>JSON.parse(JSON.stringify(x)), uid=()=>globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`, now=()=>new Date().toISOString();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=p=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:p%100===0?0:2,maximumFractionDigits:2}).format(p/100);
const qty=(b,u)=>new Intl.NumberFormat('en-IN',{maximumFractionDigits:3,useGrouping:false}).format(b/unitScale(u));
const showQty=(b,u)=>`${qty(b,u)} ${u}`;
const asNumber=x=>typeof x==='number'?x:(typeof x==='string'&&x.trim()!==''?Number(x):NaN);
function baseQty(value,unit,allowZero=false){const v=asNumber(value), raw=v*unitScale(unit), n=Math.round(raw);if(!Number.isFinite(raw)||Math.abs(raw-n)>1e-6||n<(allowZero?0:1)||n>MAX_Q)throw Error(unit==='pcs'?'Enter a valid whole number of pieces.':'Enter a valid quantity with up to three decimal places.');return n;}
function paise(value,allowZero=false){const v=asNumber(value), raw=v*100,n=Math.round(raw);if(!Number.isFinite(raw)||Math.abs(raw-n)>1e-5||n<(allowZero?0:1)||n>MAX_P)throw Error('Enter a valid price with up to two decimal places.');return n;}
function lineAmount(price,b,u){return Math.round(price*b/unitScale(u));}
function seed(){const t=now();const products=seedRows.map(([name,category,a,unit,buy,sell,stock,low],i)=>({sku:`KAI-${String(i+1).padStart(3,'0')}`,name,category,aliases:a.split(',').map(s=>s.trim()),unit,buyPaise:buy*100,sellPaise:sell*100,stockBase:stock*unitScale(unit),lowStockBase:low*unitScale(unit),active:true}));return {schemaVersion:VERSION,products,sales:[],movements:products.map(p=>({id:uid(),sku:p.sku,type:'opening',deltaBase:p.stockBase,createdAtISO:t,reason:'Sample opening stock'})),settings:{storeName:'Kirana AI'}};}
function assert(ok,message){if(!ok)throw Error(message);}
const int=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max, str=(v,max=200)=>typeof v==='string'&&v.trim().length>0&&v.length<=max, dateOK=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const sum=(arr,fn)=>{const n=arr.reduce((t,v)=>t+fn(v),0);assert(Number.isSafeInteger(n),'Amount exceeds supported limit.');return n;};
const paymentLabels = {cash:'Cash', upi:'UPI', udhaar:'Udhaar'};
const reversalLabels = {void:'Voided', return:'Returned'};
const saleMovementKey = (saleId, sku, type, returnId = null) => JSON.stringify([saleId,sku,type,returnId]);
const validPhone = phone => typeof phone === 'string' && /^\+[1-9]\d{7,14}$/.test(phone);
const validBarcode = code => typeof code === 'string' && /^[!-~]{1,64}$/.test(code);
const profileTextLimits = {ownerName:80,storeAddress:300,receiptHeader:300,receiptFooter:300};
const validStoreLogo = logo => typeof logo === 'string' && logo.length <= 349552 &&
  /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(logo);

function canResetDemo(store) {
  return !!store && Array.isArray(store.sales) && !store.sales.length &&
    !store.cashDays?.length && !store.stocktakes?.length && !(store.purchases?.length) && !(store.customers ?? []).some(c=>c.openingPaise>0) && Array.isArray(store.movements) && store.movements.every(m=>m.type==='opening');
}

function validStoreDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === day;
}

function validateCashDays(days, sales, customers) {
  assert(Array.isArray(days), 'Invalid cash-day records.');
  const dates = new Set();
  const closings = new Map();
  for (const day of days) {
    assert(day && validStoreDay(day.day) && !dates.has(day.day) && Array.isArray(day.expenses) &&
      (day.openingPaise === undefined || int(day.openingPaise)), 'Invalid cash day.');
    dates.add(day.day);
    const expenseIds = new Set();
    for (const expense of day.expenses) {
      assert(expense && str(expense.id,100) && !expenseIds.has(expense.id) && str(expense.description,120) &&
        int(expense.amountPaise,1,MAX_P) && ['cash','upi'].includes(expense.mode) && dateOK(expense.createdAtISO) &&
        dayKey(expense.createdAtISO) === day.day, 'Invalid expense.');
      expenseIds.add(expense.id);
    }
    const closed = day.closed;
    if (closed === undefined) continue;
    assert(closed && dateOK(closed.createdAtISO) && dayKey(closed.createdAtISO) === day.day &&
      int(day.openingPaise) && int(closed.cashSalesPaise) && int(closed.collectionsPaise) &&
      int(closed.expensesPaise) && int(closed.countedPaise) &&
      closed.expensesPaise === sum(day.expenses,e=>e.mode==='cash'?e.amountPaise:0) &&
      Number.isSafeInteger(closed.expectedPaise) &&
      closed.expectedPaise === day.openingPaise + closed.cashSalesPaise + closed.collectionsPaise - closed.expensesPaise,
      'Invalid cash closing record.');
    closings.set(day.day,closed);
  }
  const receipts = cashReceipts(sales,closings.keys(),customers);
  for (const [date,closed] of closings) {
    const current = receipts.get(date);
    assert(closed.cashSalesPaise === current.cashSalesPaise && closed.collectionsPaise === current.collectionsPaise,
      'Cash entries do not reconcile with the closed day.');
  }
}

function proportional(total, portion, whole) {
  return Number(BigInt(total)*BigInt(portion)/BigInt(whole));
}

function billLineAmounts(items, total) {
  const subtotal = sum(items,item=>item.amountPaise);
  if (subtotal===total) return items.map(item=>item.amountPaise);
  let cumulative = 0, allocated = 0;
  return items.map(item=>{
    cumulative += item.amountPaise;
    const next = subtotal ? proportional(total,cumulative,subtotal) : 0;
    const amount = next-allocated;
    allocated = next;
    return amount;
  });
}

function returnAmounts(item, previous, amount, lineTotal) {
  const part = value=>proportional(value,previous+amount,item.quantityBase)-proportional(value,previous,item.quantityBase);
  return {amountPaise:part(lineTotal),costPaise:part(item.costPaise)};
}

function returnedQuantities(sale) {
  const quantities = new Map();
  for (const entry of sale.returns ?? []) for (const item of entry.items) {
    quantities.set(item.sku,(quantities.get(item.sku)??0)+item.quantityBase);
  }
  return quantities;
}

function saleIsActive(sale) {
  if (sale.reversal) return false;
  if (!sale.returns?.length) return true;
  const returned = returnedQuantities(sale);
  return sale.items.some(item=>item.quantityBase>(returned.get(item.sku)??0));
}

function saleRevenue(sale) {
  return sale.reversal ? 0 : sale.totalPaise-sum(sale.returns??[],entry=>sum(entry.items,item=>item.amountPaise));
}

function saleCost(sale) {
  return sale.reversal ? 0 : sale.costPaise-sum(sale.returns??[],entry=>sum(entry.items,item=>item.costPaise));
}

function netSaleItems(sale) {
  if (sale.reversal) return [];
  if (!sale.returns?.length && !sale.discountPaise && !sale.roundOffPaise) return sale.items;
  const lineAmounts = billLineAmounts(sale.items,sale.totalPaise);
  const quantities = returnedQuantities(sale);
  return sale.items.flatMap((item,index)=>{
    const returned = quantities.get(item.sku)??0;
    if (returned===item.quantityBase) return [];
    const amounts = returnAmounts(item,0,returned,lineAmounts[index]);
    return [{...item,quantityBase:item.quantityBase-returned,
      amountPaise:lineAmounts[index]-amounts.amountPaise,costPaise:item.costPaise-amounts.costPaise}];
  });
}

function validateReturns(sale,movements) {
  if (sale.returns === undefined) return;
  assert(!sale.reversal && Array.isArray(sale.returns),'Invalid partial returns.');
  const totals = billLineAmounts(sale.items,sale.totalPaise);
  const originals = new Map(sale.items.map((item,index)=>[item.sku,{item,total:totals[index]}]));
  const seen = new Set(), quantities = new Map();
  let earliest = Date.parse(sale.createdAtISO);
  for (const entry of sale.returns) {
    assert(entry && str(entry.id,100) && !seen.has(entry.id) && dateOK(entry.createdAtISO) &&
      Date.parse(entry.createdAtISO)>=earliest && typeof entry.reason==='string' && entry.reason.length<=160 &&
      Array.isArray(entry.items) && entry.items.length,'Invalid return entry.');
    seen.add(entry.id);
    earliest = Date.parse(entry.createdAtISO);
    const lines = new Set();
    for (const returned of entry.items) {
      const original = originals.get(returned?.sku);
      const before = quantities.get(returned?.sku)??0;
      assert(original && !lines.has(returned.sku) &&
        int(returned.quantityBase,1,original.item.quantityBase-before),'Return exceeds the quantity sold.');
      const amounts = returnAmounts(original.item,before,returned.quantityBase,original.total);
      assert(amounts.amountPaise===returned.amountPaise && amounts.costPaise===returned.costPaise,
        'Return amounts do not match this bill.');
      quantities.set(returned.sku,before+returned.quantityBase);
      lines.add(returned.sku);
      if (!original.item.custom) movements.set(saleMovementKey(sale.id,returned.sku,'partial return',entry.id),
        {deltaBase:returned.quantityBase,unitSnapshot:original.item.unitSnapshot,createdAtISO:entry.createdAtISO});
    }
  }
}

const customerNameKey = name => name.trim().normalize('NFKC').toLocaleLowerCase('en-IN');

function validateCustomers(customers) {
  assert(Array.isArray(customers),'Invalid customers.');
  const ids = new Set(), phones = new Set();
  for (const c of customers) {
    assert(c && str(c.id,100) && !ids.has(c.id) && str(c.name,80) &&
      (c.phone===undefined || validPhone(c.phone) && !phones.has(c.phone)) &&
      (c.address===undefined || str(c.address,300)) && int(c.openingPaise) && dateOK(c.createdAtISO) &&
      (c.creditLimitPaise===undefined || int(c.creditLimitPaise)) &&
      (c.aliases===undefined || Array.isArray(c.aliases) && c.aliases.length<=30 && c.aliases.every(a=>str(a,80))) &&
      Array.isArray(c.openingPayments),'Invalid customer record or duplicate phone.');
    ids.add(c.id);
    if (c.phone) phones.add(c.phone);
    for (const payment of c.openingPayments) {
      assert(payment && ['cash','upi'].includes(payment.mode) && int(payment.amountPaise,1,c.openingPaise) &&
        dateOK(payment.createdAtISO) && Date.parse(payment.createdAtISO)>=Date.parse(c.createdAtISO) &&
        (payment.paymentId===undefined || str(payment.paymentId,100)),'Invalid opening balance payment.');
    }
    assert(sum(c.openingPayments,p=>p.amountPaise)<=c.openingPaise,'Payments exceed the opening balance.');
  }
  return ids;
}

function validateState(s) {
  assert(s && s.schemaVersion === VERSION && Array.isArray(s.products) && Array.isArray(s.sales) &&
    Array.isArray(s.movements) && s.settings && str(s.settings.storeName,80), 'Invalid or unsupported backup format.');
  assert(s.products.length <= 10000 && s.sales.length <= 100000 && s.movements.length <= 500000,
    'Dataset exceeds prototype limits.');
  assert(s.settings.lastBackupAtISO === undefined || dateOK(s.settings.lastBackupAtISO), 'Invalid backup date.');
  for (const [field,limit] of Object.entries(profileTextLimits)) {
    assert(s.settings[field] === undefined || str(s.settings[field],limit),'Invalid store profile text.');
  }
  assert(s.settings.storePhone === undefined || validPhone(s.settings.storePhone),'Invalid store phone number.');
  assert(s.settings.logo === undefined || validStoreLogo(s.settings.logo),'Invalid store logo.');
  assert(s.settings.gstRegistration === undefined || ['unregistered','composition','regular'].includes(s.settings.gstRegistration),'Invalid GST registration type.');
  assert(s.settings.gstin === undefined || (typeof s.settings.gstin === 'string' && /^[A-Z0-9]{15}$/.test(s.settings.gstin)),
    'GSTIN must contain 15 letters and digits.');
  assert(s.settings.upiId === undefined || (typeof s.settings.upiId === 'string' && /^[\w.-]{1,100}@[A-Za-z0-9.-]{2,31}$/.test(s.settings.upiId)),
    'Enter a UPI ID in name@provider format.');
  const units = ['kg','L','pcs'];
  const skus = new Set();
  const barcodes = new Set();
  for (const p of s.products) {
    assert(p && str(p.sku,40) && str(p.name,100) && str(p.category,50) && Array.isArray(p.aliases) &&
      p.aliases.length <= 100 && p.aliases.every(a => str(a,150)) && units.includes(p.unit) &&
      int(p.buyPaise,0,MAX_P) && int(p.sellPaise,1,MAX_P) &&
      int(p.lowStockBase,0,MAX_Q) && typeof p.active === 'boolean', 'Invalid product record.');
    assert(int(p.stockBase,-MAX_Q,MAX_Q), 'Product has invalid stock.');
    assert(p.expiryDay === undefined || validStoreDay(p.expiryDay), 'Invalid product expiry date.');
    if (p.gst!==undefined) {
      assert(p.gst && /^[0-9]{4}(?:[0-9]{2}){0,2}$/.test(p.gst.hsn) &&
        int(p.gst.rate,1,10000), 'Enter a 4, 6, or 8 digit HSN and a positive GST rate.');
    }
    if (p.barcode !== undefined) {
      assert(validBarcode(p.barcode) && !barcodes.has(p.barcode), 'Invalid or duplicate barcode.');
      barcodes.add(p.barcode);
    }
    const canonical = p.sku.toUpperCase();
    assert(!skus.has(canonical), 'Duplicate product SKU.');
    skus.add(canonical);
  }

  const customerIds = validateCustomers(s.customers === undefined ? [] : s.customers);
  const saleIds = new Set();
  const expectedMoves = new Map();
  for (const [index,sale] of s.sales.entries()) {
    assert(sale && str(sale.id,100) && !saleIds.has(sale.id) && sale.status === 'confirmed' &&
      dateOK(sale.createdAtISO) && str(sale.storeName,80) && Array.isArray(sale.items) &&
      sale.items.length > 0, 'Invalid sale record.');
    assert(sale.billNo === undefined || sale.billNo === index+1, 'Bill numbers must follow the original sale order.');
    assert(sale.paymentMode === undefined ||
      (typeof sale.paymentMode === 'string' && Object.hasOwn(paymentLabels,sale.paymentMode)), 'Invalid payment mode.');
    assert(sale.customerId===undefined || customerIds.has(sale.customerId),'Invalid customer reference.');
    assert(sale.customerName === undefined || str(sale.customerName,80), 'Invalid customer name.');
    assert(sale.customerPhone === undefined || validPhone(sale.customerPhone), 'Invalid customer phone.');
    assert(sale.dueDay === undefined || (sale.paymentMode === 'udhaar' && validStoreDay(sale.dueDay) &&
      sale.dueDay >= dayKey(sale.createdAtISO)), 'Invalid Udhaar due date.');
    if (sale.paymentMode === 'udhaar') assert(str(sale.customerName,80), 'Udhaar sales require a customer name.');
    const reversal = sale.reversal;
    if (reversal !== undefined) {
      assert(reversal && typeof reversal.kind === 'string' && Object.hasOwn(reversalLabels,reversal.kind) &&
        dateOK(reversal.createdAtISO) && Date.parse(reversal.createdAtISO) >= Date.parse(sale.createdAtISO) &&
        typeof reversal.reason === 'string' && reversal.reason.length <= 160, 'Invalid bill reversal.');
    }
    saleIds.add(sale.id);
    const itemSkus = new Set();
    for (const it of sale.items) {
      assert(it && typeof it.sku === 'string' && (it.custom===true ? it.sku.startsWith('CUSTOM-') && !skus.has(it.sku.toUpperCase()) : skus.has(it.sku.toUpperCase())) && !itemSkus.has(it.sku) &&
        str(it.nameSnapshot,100) && units.includes(it.unitSnapshot) && int(it.quantityBase,1,MAX_Q) &&
        int(it.buyPaiseSnapshot,0,MAX_P) && int(it.sellPaiseSnapshot,1,MAX_P) &&
        it.amountPaise === lineAmount(it.sellPaiseSnapshot,it.quantityBase,it.unitSnapshot) &&
        it.costPaise === lineAmount(it.buyPaiseSnapshot,it.quantityBase,it.unitSnapshot) &&
        (it.listPaiseSnapshot===undefined || int(it.listPaiseSnapshot,1,MAX_P)) &&
        (it.oversellApproved === undefined || it.oversellApproved === true), 'Invalid sale line or amount.');
      itemSkus.add(it.sku);
      if (it.custom===true) continue;
      expectedMoves.set(saleMovementKey(sale.id,it.sku,'sale'),
        {deltaBase:-it.quantityBase,oversellApproved:it.oversellApproved});
      if (reversal) {
        expectedMoves.set(saleMovementKey(sale.id,it.sku,'reversal'), {
          deltaBase:it.quantityBase, unitSnapshot:it.unitSnapshot, createdAtISO:reversal.createdAtISO,
        });
      }
    }
    const subtotal = sum(sale.items,i=>i.amountPaise);
    const discount = sale.discountPaise ?? 0, round = sale.roundOffPaise ?? 0;
    assert(int(discount,0,subtotal) && int(round,-MAX_P,MAX_P) &&
      int(sale.totalPaise) && sale.totalPaise === subtotal-discount+round && (subtotal>0 || sale.totalPaise===0) &&
      sale.costPaise === sum(sale.items,i=>i.costPaise) &&
      sale.grossProfitPaise === sale.totalPaise - sale.costPaise, 'Sale totals do not reconcile.');
    if (sale.gstInvoice!==undefined) gstValidation(sale.gstInvoice,sale,{assert,str,int,billLineAmounts});
    validateReturns(sale,expectedMoves);
    if (sale.udhaarPayments !== undefined) {
      assert(sale.paymentMode === 'udhaar' && Array.isArray(sale.udhaarPayments), 'Invalid Udhaar payment history.');
      for (const payment of sale.udhaarPayments) {
        assert(payment && ['cash','upi'].includes(payment.mode) && int(payment.amountPaise,1,sale.totalPaise) &&
          dateOK(payment.createdAtISO) && Date.parse(payment.createdAtISO) >= Date.parse(sale.createdAtISO) &&
          (payment.paymentId===undefined || str(payment.paymentId,100)) &&
          (!reversal || Date.parse(payment.createdAtISO) <= Date.parse(reversal.createdAtISO)), 'Invalid Udhaar payment.');
      }
      assert(sum(sale.udhaarPayments,p=>p.amountPaise) <= sale.totalPaise, 'Udhaar payments exceed the original bill.');
    }
  }

  validateCashDays(s.cashDays === undefined ? [] : s.cashDays,s.sales,s.customers);
  const stockCounts = purchaseValidation(s,{assert,int,str,dateOK,validStoreDay,units,MAX_P,MAX_Q,lineAmount});
  const movementIds = new Set();
  const balances = new Map(s.products.map(p => [p.sku,0]));
  const opened = new Set();
  for (const m of s.movements) {
    assert(m && str(m.id,100) && !movementIds.has(m.id) && balances.has(m.sku) &&
      ['opening','restock','sale','adjustment','unit change','reversal','partial return'].includes(m.type) &&
      int(m.deltaBase,-MAX_Q,m.type==='adjustment'?2*MAX_Q:MAX_Q) && dateOK(m.createdAtISO) && typeof m.reason === 'string' &&
      m.reason.length <= 200, 'Invalid stock movement.');
    assert(m.unitSnapshot === undefined || units.includes(m.unitSnapshot), 'Invalid stock movement unit.');
    movementIds.add(m.id);
    if (m.type === 'opening') {
      assert(!opened.has(m.sku), 'Duplicate opening stock movement.');
      opened.add(m.sku);
    } else {
      assert(opened.has(m.sku), 'Stock movement precedes opening stock.');
    }
    const previousBalance = balances.get(m.sku);
    const count = stockCounts.get(m.id);
    assert(!count || count.expectedBase===previousBalance, 'Stocktake expected balance does not reconcile.');
    if (m.type === 'unit change') {
      assert(m.deltaBase === 0 && int(m.stockBase,0,MAX_Q) && m.unitSnapshot !== undefined, 'Invalid sale unit change.');
    } else if (m.type === 'sale' || m.type === 'reversal' || m.type === 'partial return') {
      const key = saleMovementKey(m.saleId,m.sku,m.type,m.type==='partial return'?m.returnId:null);
      const expected = expectedMoves.get(key);
      assert(expected?.deltaBase === m.deltaBase, 'Sale or reversal movement does not reconcile.');
      if (m.type === 'sale') {
        assert(previousBalance + m.deltaBase >= 0 || expected.oversellApproved,
          'A sale would make stock negative without approval.');
      }
      if (m.type === 'reversal' || m.type === 'partial return') {
        assert(!expectedMoves.has(saleMovementKey(m.saleId,m.sku,'sale')) &&
          expected.unitSnapshot === m.unitSnapshot && expected.createdAtISO === m.createdAtISO,
          'Reversal movement does not match the original sale.');
      }
      expectedMoves.delete(key);
    } else if (m.type === 'adjustment') {
      assert(m.deltaBase !== 0 && previousBalance + m.deltaBase >= 0,
        'Stock adjustment must set a nonnegative balance.');
    } else {
      assert(m.deltaBase >= 0, 'Invalid movement direction.');
    }
    const balance = m.type === 'unit change' ? m.stockBase : previousBalance + m.deltaBase;
    assert(int(balance,-MAX_Q,MAX_Q), 'Stock movement creates invalid balance.');
    balances.set(m.sku,balance);
  }
  assert(expectedMoves.size === 0, 'Missing sale or reversal stock movement.');
  for (const p of s.products) {
    assert(opened.has(p.sku) && balances.get(p.sku) === p.stockBase, 'Product stock does not reconcile with movements.');
  }
  return true;
}

const storeDateKey = new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
function dayKey(x=new Date()){const parts=storeDateKey.formatToParts(new Date(x));return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');}
function prevDay(n){return dayKey(Date.now()-n*86400000);}

function shiftDay(day, offset) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0,10);
}

function daysBetween(from, to) {
  return (Date.parse(to) - Date.parse(from)) / 86400000;
}

function cashReceipts(sales, dates, customers = []) {
  const totals = new Map(Array.from(dates,date=>[date,{cashSalesPaise:0,collectionsPaise:0}]));
  if (!totals.size) return totals;
  for (const sale of sales) {
    if (sale.paymentMode === 'cash' && sale.reversal?.kind !== 'void') {
      const day = totals.get(dayKey(sale.createdAtISO));
      if (day) day.cashSalesPaise += sale.totalPaise;
    }
    for (const payment of sale.udhaarPayments ?? []) {
      if (payment.mode !== 'cash') continue;
      const day = totals.get(dayKey(payment.createdAtISO));
      if (day) day.collectionsPaise += payment.amountPaise;
    }
  }
  for (const c of customers) for (const payment of c.openingPayments) {
    const day = payment.mode==='cash' && totals.get(dayKey(payment.createdAtISO));
    if (day) day.collectionsPaise += payment.amountPaise;
  }
  return totals;
}

function upiPaymentUri(settings, amount) {
  if (!settings.upiId || !int(amount,1)) return null;
  const price = Math.floor(amount/100)+'.'+String(amount%100).padStart(2,'0');
  return 'upi://pay?' + [
    ['pa',settings.upiId],['pn',settings.storeName],['am',price],['cu','INR'],
  ].map(([key,value])=>key+'='+encodeURIComponent(value)).join('&');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {validateState,seed,canResetDemo,upiPaymentUri,dayKey};
}
