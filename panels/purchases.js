'use strict';

function purchaseProductOptions() {
  return '<option value="">Choose product</option>' + state.products.map(p =>
    `<option value="${esc(p.sku)}">${esc(p.name)} · ${esc(p.unit)} · ${esc(p.sku)}</option>`).join('');
}

function supplierOptions() {
  return '<option value="">Choose supplier</option>' + (state.suppliers ?? []).map(supplier =>
    `<option value="${esc(supplier.id)}">${esc(supplier.name)}</option>`).join('');
}

function addPurchaseLine() {
  const row = document.createElement('fieldset');
  row.className = 'form-grid';
  row.innerHTML = `<label class="field"><span>Product</span><select name="sku" required>${purchaseProductOptions()}</select></label>
    <label class="field"><span>Quantity (sale units)</span><input name="quantity" type="number" min=".001" step=".001" required></label>
    <label class="field"><span>Cost per unit (₹)</span><input name="cost" type="number" min="0" step=".01" required></label>
    <label class="field"><span>Batch number (optional)</span><input name="batch" maxlength="60"></label>
    <label class="field"><span>Expiry date (optional)</span><input name="expiry" type="date"></label>
    <button class="btn compact" type="button">Remove line</button>`;
  row.querySelector('button').onclick = () => row.remove();
  $('purchase-lines').append(row);
}

function openPurchase() {
  if (!state.suppliers?.length) {
    openSuppliers();
    toast('Add a supplier before recording a purchase.');
    return;
  }
  const form = $('purchase-form');
  form.reset();
  form.elements.supplier.innerHTML = supplierOptions();
  $('purchase-lines').replaceChildren();
  addPurchaseLine();
  message('purchase-error','');
  $('purchase-dialog').showModal();
}

function createPurchase(store, input) {
  const next = clone(store);
  const id = uid(), createdAtISO = now();
  const lines = input.lines.map(line => {
    const p = next.products.find(product => product.sku === line.sku);
    assert(p, 'Choose a product on each line.');
    const quantityBase = baseQty(line.quantity, p.unit);
    const costPaise = paise(line.cost, true);
    const movementId = uid();
    p.stockBase += quantityBase;
    p.buyPaise = costPaise;
    next.movements.push({id:movementId,sku:p.sku,type:'restock',deltaBase:quantityBase,
      unitSnapshot:p.unit,createdAtISO,purchaseId:id,reason:'Supplier purchase'});
    return {movementId,sku:p.sku,name:p.name,unit:p.unit,quantityBase,costPaise,
      amountPaise:lineAmount(costPaise,quantityBase,p.unit),batch:line.batch,expiryDay:line.expiry};
  });
  const paidPaise = paise(input.paid,true);
  const totalPaise = sum(lines,line=>line.amountPaise);
  (next.purchases ??= []).push({id,createdAtISO,supplierId:input.supplierId,reference:input.reference,lines,totalPaise,paidPaise});
  return next;
}

async function savePurchase(event) {
  event.preventDefault();
  const fields = event.currentTarget.elements;
  try {
    const lines = qa('#purchase-lines fieldset').map(row=> {
      const values = Object.fromEntries([...row.querySelectorAll('input,select')].map(field=>[field.name,field.value.trim()]));
      return values;
    });
    const next = createPurchase(state,{lines,supplierId:fields.supplier.value,reference:fields.reference.value.trim(),paid:fields.paid.value});
    await commit(next);
    $('purchase-dialog').close();
    renderAll();
    toast('Purchase saved and stock updated.');
  } catch (error) { message('purchase-error',error.message); }
}

function supplierEntries(store, supplierId) {
  const purchases = (store.purchases ?? []).filter(entry=>entry.supplierId===supplierId);
  const payments = (store.supplierPayments ?? []).filter(entry=>entry.supplierId===supplierId);
  return [...purchases.flatMap(entry=>[
    {date:entry.createdAtISO,label:'Purchase '+entry.reference,amount:entry.totalPaise},
    ...(entry.paidPaise ? [{date:entry.createdAtISO,label:'Paid on '+entry.reference,amount:-entry.paidPaise}] : []),
  ]), ...payments.map(entry=>({date:entry.createdAtISO,label:'Payment'+(entry.reference?' · '+entry.reference:''),amount:-entry.amountPaise}))]
    .sort((a,b)=>a.date.localeCompare(b.date));
}

function renderSupplierLedger() {
  const id = $('supplier-ledger-picker').value;
  const entries = supplierEntries(state,id);
  const balance = sum(entries,entry=>entry.amount);
  $('supplier-payment-form').hidden = !id || balance <= 0;
  $('supplier-ledger').innerHTML = id ? `<p><strong>Amount due ${money(balance)}</strong></p>` +
    entries.map(entry=>`<div class="itemrow"><div>${esc(entry.label)}<small>${esc(displayDate(entry.date))}</small></div><strong>${money(entry.amount)}</strong></div>`).join('') : '';
}

function openSuppliers() {
  $('supplier-ledger-picker').innerHTML = supplierOptions();
  message('supplier-error','');
  message('supplier-payment-error','');
  renderSupplierLedger();
  $('supplier-dialog').showModal();
}

async function saveSupplier(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const next = clone(state);
  const id = uid();
  (next.suppliers ??= []).push({id,name:form.elements.name.value.trim(),phone:form.elements.phone.value.trim()});
  try {
    await commit(next);
    form.reset();
    $('supplier-ledger-picker').innerHTML = supplierOptions();
    $('supplier-ledger-picker').value = id;
    message('supplier-error','');
    renderSupplierLedger();
  } catch (error) { message('supplier-error',error.message); }
}

async function saveSupplierPayment(event) {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const next = clone(state);
    (next.supplierPayments ??= []).push({id:uid(),supplierId:$('supplier-ledger-picker').value,
      amountPaise:paise(form.elements.amount.value),reference:form.elements.reference.value.trim(),createdAtISO:now()});
    await commit(next);
    form.reset();
    message('supplier-payment-error','');
    renderSupplierLedger();
  } catch (error) { message('supplier-payment-error',error.message); }
}

function openStocktake() {
  const form = $('stocktake-form');
  form.reset();
  form.elements.sku.innerHTML = purchaseProductOptions();
  message('stocktake-error','');
  renderStocktake();
  $('stocktake-dialog').showModal();
}

function renderStocktake() {
  const p = product($('stocktake-form').elements.sku.value);
  $('stocktake-expected').textContent = p ? 'Expected stock '+showQty(p.stockBase,p.unit) : '';
  $('stocktake-history').innerHTML = (state.stocktakes ?? []).slice(-10).reverse().map(count=>
    `<div class="itemrow"><div>${esc(count.name)}<small>${esc(displayDate(count.createdAtISO))}</small></div>
     ${esc(showQty(count.expectedBase,count.unit))} → ${esc(showQty(count.countedBase,count.unit))}</div>`).join('');
}

async function saveStocktake(event) {
  event.preventDefault();
  const {sku,counted} = event.currentTarget.elements;
  try {
    const next = clone(state);
    const p = next.products.find(p=>p.sku===sku.value);
    assert(p,'Choose a product.');
    const countedBase = baseQty(counted.value,p.unit,true);
    const createdAtISO = now();
    const deltaBase = countedBase - p.stockBase;
    const entry = {id:uid(),sku:p.sku,name:p.name,unit:p.unit,expectedBase:p.stockBase,countedBase,createdAtISO};
    if (deltaBase) {
      entry.movementId = uid();
      next.movements.push({id:entry.movementId,sku:p.sku,type:'adjustment',deltaBase,unitSnapshot:p.unit,createdAtISO,reason:'Stocktake'});
      p.stockBase = countedBase;
    }
    (next.stocktakes ??= []).push(entry);
    await commit(next);
    counted.value = '';
    message('stocktake-error','');
    renderAll();
    renderStocktake();
    toast('Stock count saved.');
  } catch (error) { message('stocktake-error',error.message); }
}

function renderPurchaseBatches() {
  const lots = remainingPurchaseBatches(state);
  $('purchase-batches').innerHTML = lots.length ? lots.map(lot=>
    `<div class="itemrow"><div><strong>${esc(lot.name)}</strong><small>${esc(lot.batch || 'Batch number unavailable')} · ${esc(lot.expiryDay || 'No expiry recorded')}</small></div>
    <span>${esc(showQty(lot.remaining,lot.unit))}</span></div>`).join('') : '<p class="muted">No tracked batches in stock.</p>';
}

function bindPurchases() {
  $('record-purchase').addEventListener('click',openPurchase);
  $('manage-suppliers').addEventListener('click',openSuppliers);
  $('open-stocktake').addEventListener('click',openStocktake);
  $('purchase-add-line').addEventListener('click',addPurchaseLine);
  $('purchase-form').addEventListener('submit',savePurchase);
  $('supplier-form').addEventListener('submit',saveSupplier);
  $('supplier-ledger-picker').addEventListener('change',()=> {
    message('supplier-payment-error','');
    renderSupplierLedger();
  });
  $('supplier-payment-form').addEventListener('submit',saveSupplierPayment);
  $('stocktake-form').elements.sku.addEventListener('change',renderStocktake);
  $('stocktake-form').addEventListener('submit',saveStocktake);
}
