'use strict';

function validatePurchases(store, checks) {
  const {assert,int,str,dateOK,validStoreDay,units,MAX_P,MAX_Q,lineAmount} = checks;
  const suppliers = new Map();
  const records = new Set();
  const references = new Set();
  const movements = new Map(store.movements.map(move=>[move.id,move]));
  const booked = new Set();
  const stockCounts = new Map();
  for (const key of ['suppliers','purchases','supplierPayments','stocktakes']) {
    assert(store[key] === undefined || Array.isArray(store[key]), 'Invalid '+key+' history.');
  }
  for (const entry of store.suppliers ?? []) {
    assert(entry && str(entry.id,100) && str(entry.name,80) && !suppliers.has(entry.id) &&
      typeof entry.phone==='string' && entry.phone.length<=32, 'Invalid supplier.');
    suppliers.set(entry.id,0);
  }
  for (const entry of store.purchases ?? []) {
    assert(entry && str(entry.id,100) && !records.has(entry.id) && suppliers.has(entry.supplierId) &&
      str(entry.reference,80) && dateOK(entry.createdAtISO) && Array.isArray(entry.lines) &&
      entry.lines.length>0 && entry.lines.length<=100, 'Enter supplier, invoice number and 1–100 purchase lines.');
    records.add(entry.id);
    const ref = JSON.stringify([entry.supplierId,entry.reference.toLowerCase()]);
    assert(!references.has(ref), 'This supplier invoice has already been entered.');
    references.add(ref);
    let total = 0;
    for (const line of entry.lines) {
      const move = line && movements.get(line.movementId);
      assert(move && !booked.has(move.id) && move.purchaseId===entry.id && move.type==='restock' &&
        move.deltaBase===line.quantityBase && move.unitSnapshot===line.unit && move.createdAtISO===entry.createdAtISO &&
        str(line.sku,40) && str(line.name,100) && units.includes(line.unit) && int(line.quantityBase,1,MAX_Q) &&
        int(line.costPaise,0,MAX_P) && line.amountPaise===lineAmount(line.costPaise,line.quantityBase,line.unit) &&
        typeof line.batch==='string' && line.batch.length<=60 && (line.expiryDay==='' || validStoreDay(line.expiryDay)),
        'Invalid purchase line, stock movement, or batch.');
      booked.add(move.id);
      total += line.amountPaise;
    }
    assert(int(total) && entry.totalPaise===total && int(entry.paidPaise,0,total), 'Purchase payment exceeds the invoice total.');
    suppliers.set(entry.supplierId,suppliers.get(entry.supplierId)+total-entry.paidPaise);
  }
  for (const entry of store.supplierPayments ?? []) {
    assert(entry && str(entry.id,100) && !records.has(entry.id) && suppliers.has(entry.supplierId) &&
      int(entry.amountPaise,1,MAX_P) && dateOK(entry.createdAtISO) && typeof entry.reference==='string' &&
      entry.reference.length<=80,'Invalid supplier payment.');
    records.add(entry.id);
    suppliers.set(entry.supplierId,suppliers.get(entry.supplierId)-entry.amountPaise);
  }
  for (const due of suppliers.values()) assert(int(due), 'Supplier payment exceeds the amount due.');
  for (const entry of store.stocktakes ?? []) {
    assert(entry && str(entry.id,100) && !records.has(entry.id) && str(entry.sku,40) && str(entry.name,100) &&
      units.includes(entry.unit) && dateOK(entry.createdAtISO) && int(entry.expectedBase,-MAX_Q,MAX_Q) &&
      int(entry.countedBase,0,MAX_Q), 'Invalid stocktake.');
    records.add(entry.id);
    const delta = entry.countedBase-entry.expectedBase;
    if (!delta) {
      assert(entry.movementId===undefined,'An unchanged count cannot move stock.');
      continue;
    }
    const move = movements.get(entry.movementId);
    assert(move && !stockCounts.has(move.id) && move.type==='adjustment' && move.createdAtISO===entry.createdAtISO &&
      move.unitSnapshot===entry.unit && move.deltaBase===delta, 'Stocktake movement does not reconcile.');
    stockCounts.set(move.id,entry);
  }
  for (const move of store.movements) assert(move.purchaseId===undefined || booked.has(move.id), 'Purchase movement has no invoice.');
  return stockCounts;
}

function remainingPurchaseBatches(store) {
  const incoming = new Map((store.purchases ?? []).flatMap(purchase=>
    purchase.lines.map(line=>[line.movementId,line])));
  if (!incoming.size) return [];
  const products = new Map();
  for (const move of store.movements) {
    const tracking = products.get(move.sku) ?? {lots:[],head:0,deficit:0};
    products.set(move.sku,tracking);
    if (move.type==='unit change') {
      tracking.lots = [{remaining:move.stockBase}];
      tracking.head = 0;
      tracking.deficit = 0;
    } else if (move.deltaBase>0) {
      const received = move.deltaBase - Math.min(move.deltaBase,tracking.deficit);
      tracking.deficit -= move.deltaBase-received;
      if (received) tracking.lots.push({...incoming.get(move.id),remaining:received});
    } else {
      let used = -move.deltaBase;
      while (used && tracking.head<tracking.lots.length) {
        const head = tracking.lots[tracking.head];
        const consumed = Math.min(used,head.remaining);
        head.remaining -= consumed;
        used -= consumed;
        if (!head.remaining) tracking.head++;
      }
      tracking.deficit += used;
    }
  }
  return [...products.entries()].flatMap(([sku,value])=>value.lots.slice(value.head)
    .filter(lot=>lot.batch || lot.expiryDay).map(lot=>({...lot,currentSku:sku})));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {validatePurchases,remainingPurchaseBatches};
}
