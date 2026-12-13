'use strict';

function checkoutDetails(total = 0) {
  const paymentMode = $('payment-mode').value;
  const customer = customerById($('billing-customer-id').value);
  const legacyName = !customer && paymentMode!=='udhaar' ? $('customer-name').value.trim() : '';
  const legacyPhone = legacyName ? normalizeCustomerPhone($('customer-phone').value) : null;
  const today = dayKey();
  let error = !Object.hasOwn(paymentLabels,paymentMode) ? 'Choose a payment mode.' : '';
  let creditDue;
  if (paymentMode === 'udhaar') {
    creditDue = $('udhaar-due-day').value || shiftDay(today,7);
    if (!customer) error = 'Choose or add a saved customer for this Udhaar bill.';
    else if (!validStoreDay(creditDue) || creditDue < today) error = 'Choose today or a later due date.';
    else if (customer.creditLimitPaise!==undefined && customerBalance(customer.id)+total>customer.creditLimitPaise) {
      error = `This bill would exceed ${customer.name}’s credit limit of ${money(customer.creditLimitPaise)}.`;
    }
  }
  if (paymentMode === 'cash' && cashDay(state,today)?.closed) error = 'Cash is closed for today.';
  return {paymentMode,customer,creditDue,error,legacyName,legacyPhone};
}

let reviewedSaleKey = null;
function saleReviewKey(summary,checkout) {
  return JSON.stringify([draftId,revision,summary,checkout]);
}

function reviewSale() {
  if ($('confirm-sale').disabled || saving || billingSpeech) return;
  const summary = summarizeCart();
  const checkout = checkoutDetails(summary.total);
  if (!checkout.customer && !checkout.legacyName && (!walkInSelected || checkout.paymentMode==='udhaar')) {
    openCustomers('billing',true);
    return;
  }
  if (checkout.error) return;
  const readBack = billReadBack(summary,checkout);
  reviewedSaleKey = saleReviewKey(summary,checkout);
  const text = $('sale-review-text');
  text.textContent = readBack.text;
  text.lang = readBack.language;
  $('sale-review-dialog').showModal();
  speakBillReadBack(readBack,'sale-review-audio');
}

async function confirmSale() {
  const dialog = $('sale-review-dialog');
  if (saving || billingSpeech || !dialog.open || reviewedSaleKey===null) return;
  const reviewed = reviewedSaleKey;
  reviewedSaleKey = null;
  dialog.close();
  window.kiranaStopSpeaking();
  const summary = summarizeCart();
  const checkout = checkoutDetails(summary.total);
  if (reviewed!==saleReviewKey(summary,checkout) || $('confirm-sale').disabled || pendingAddition || checkout.error) {
    renderCart();
    toast('Review the current bill before confirming.',true);
    return;
  }
  const {paymentMode,customer,creditDue,legacyName,legacyPhone} = checkout;
  const id = draftId;
  if (state.sales.some(sale=>sale.id===id)) {
    toast('This sale was already recorded.',true);
    return;
  }
  saving = true;
  $('confirm-sale').disabled = true;
  try {
    const timestamp = now(), next = clone(state);
    if (paymentMode === 'cash') requireOpenCashDay(dayKey(timestamp));
    const sale = {
      id, billNo:next.sales.length+1, createdAtISO:timestamp, status:'confirmed', storeName:state.settings.storeName,
      paymentMode, ...(customer ? {customerId:customer.id,customerName:customer.name} : legacyName ? {customerName:legacyName} : {}),
      ...(customer?.phone || legacyPhone ? {customerPhone:customer?.phone ?? legacyPhone} : {}),
      ...(creditDue ? {dueDay:creditDue} : {}),
      ...(summary.discountPaise ? {discountPaise:summary.discountPaise} : {}),
      ...(summary.roundOffPaise ? {roundOffPaise:summary.roundOffPaise} : {}),
      items:summary.items,
      totalPaise:summary.total, costPaise:summary.cost, grossProfitPaise:summary.profit,
    };
    const invoice = prepareGstInvoice(sale);
    if (invoice) sale.gstInvoice = invoice;
    for (const item of sale.items) {
      if (item.custom) continue;
      const p = next.products.find(p=>p.sku===item.sku);
      assert(p?.active, 'Product changed. Review the bill.');
      assert(p.stockBase >= item.quantityBase || item.oversellApproved, 'Stock changed. Review the stock warning.');
      p.stockBase -= item.quantityBase;
      next.movements.push({id:uid(),sku:p.sku,type:'sale',deltaBase:-item.quantityBase,saleId:id,
        unitSnapshot:item.unitSnapshot,createdAtISO:timestamp,reason:item.oversellApproved?'Confirmed sale with stock override':'Confirmed sale'});
    }
    next.sales.push(sale);
    await commit(next);
    clearDraft(true);
    renderAll();
    showReceipt(sale,true);
    toast('Sale recorded. Stock and reports updated.');
  } catch (error) {
    toast(error.message,true);
  } finally {
    saving = false;
    renderCart();
  }
}

let reversingSaleId = null;

function openReversal(saleId) {
  const sale = state.sales.find(sale=>sale.id===saleId);
  if (!sale || !saleIsActive(sale)) return;
  reversingSaleId = saleId;
  $('reverse-title').textContent = `Void or return bill ${currentBillNumber(sale)}`;
  $('reverse-kind').value = sale.returns?.length ? 'partial' : 'void';
  $('reverse-kind').querySelector('[value="void"]').disabled = !!sale.returns?.length;
  $('reverse-reason').value = '';
  renderPartialReturn(sale);
  message('reverse-error','');
  $('reverse-dialog').showModal();
}

function renderPartialReturn(sale) {
  const box = $('partial-return-items');
  box.hidden = $('reverse-kind').value!=='partial';
  box.innerHTML = !box.hidden && sale ? netSaleItems(sale).map(item=>`<label class="field">
    <span>${esc(item.nameSnapshot)} · up to ${esc(showQty(item.quantityBase,item.unitSnapshot))}</span>
    <input type="number" min="0" max="${item.quantityBase/unitScale(item.unitSnapshot)}" step="${1/unitScale(item.unitSnapshot)}"
      data-return-sku="${esc(item.sku)}" placeholder="0"></label>`).join('') : '';
}

function restoreReturnStock(next,sale,item,quantityBase,fields) {
  if (item.custom) return;
  const p = next.products.find(p=>p.sku===item.sku);
  assert(p?.unit === item.unitSnapshot,`Cannot restore ${item.nameSnapshot}: its current sale unit differs from this bill.`);
  assert(p.stockBase+quantityBase <= MAX_Q,`Restoring ${p.name} would exceed the stock limit.`);
  p.stockBase += quantityBase;
  next.movements.push({id:uid(),sku:p.sku,deltaBase:quantityBase,saleId:sale.id,unitSnapshot:item.unitSnapshot,...fields});
}

function reverseSale(saleId, kind, reason, selections = new Map()) {
  const next = clone(state);
  const sale = next.sales.find(sale=>sale.id===saleId);
  assert(sale && saleIsActive(sale), 'This bill has already been reversed or is unavailable.');
  assert(Object.hasOwn(reversalLabels,kind) || kind==='partial','Choose Void or Return.');
  if (kind==='void') {
    assert(!sale.returns?.length,'A partially returned bill cannot be voided. Return the remaining items instead.');
    if (sale.paymentMode==='cash' && cashDay(state,dayKey(sale.createdAtISO))?.closed) {
      throw Error('The cash day for this bill is closed. Use Return if the items were returned.');
    }
  }
  const timestamp = now();
  if (kind==='partial' || sale.returns?.length) {
    const before = returnedQuantities(sale), totals = billLineAmounts(sale.items,sale.totalPaise);
    const entry = {id:uid(),createdAtISO:timestamp,reason,items:[]};
    for (const [index,item] of sale.items.entries()) {
      const previous = before.get(item.sku) ?? 0;
      const available = item.quantityBase-previous;
      const quantityBase = kind==='partial' ? selections.get(item.sku) ?? 0 : available;
      if (!quantityBase) continue;
      assert(int(quantityBase,1,available),`Return cannot exceed the remaining quantity of ${item.nameSnapshot}.`);
      entry.items.push({sku:item.sku,quantityBase,...returnAmounts(item,previous,quantityBase,totals[index])});
      restoreReturnStock(next,sale,item,quantityBase,{type:'partial return',returnId:entry.id,createdAtISO:timestamp,reason:'Bill items returned'});
    }
    assert(entry.items.length,'Enter at least one quantity to return.');
    (sale.returns ??= []).push(entry);
  } else {
    for (const item of sale.items) restoreReturnStock(next,sale,item,item.quantityBase,
      {type:'reversal',createdAtISO:timestamp,reason:kind==='void'?'Bill voided':'Bill returned'});
    sale.reversal = {kind,reason,createdAtISO:timestamp};
  }
  return next;
}

async function saveReversal(event) {
  event.preventDefault();
  try {
    const kind = $('reverse-kind').value;
    const original = state.sales.find(sale=>sale.id===reversingSaleId);
    const items = new Map(original.items.map(item=>[item.sku,item]));
    const selections = new Map();
    if (kind==='partial') for (const input of qa('[data-return-sku]')) {
      const sku = input.dataset.returnSku;
      if (input.value) selections.set(sku,baseQty(input.value,items.get(sku).unitSnapshot,true));
    }
    const next = reverseSale(reversingSaleId,kind,$('reverse-reason').value.trim(),selections);
    const updated = next.sales.find(sale=>sale.id===original.id);
    const credit = saleRevenue(original)-saleRevenue(updated);
    const refund = original.paymentMode==='udhaar' ? Math.max(0,credit-udhaarBalance(original)) : credit;
    await commit(next);
    $('reverse-dialog').close();
    renderAll();
    toast(kind==='void'?'Bill voided. Stock and reports updated.'
      : `Return saved · ${money(credit)}. ${refund>0?`Refund ${money(refund)} separately.`:'Udhaar balance reduced.'}`);
  } catch (error) {
    message('reverse-error',error.message);
  }
}

function upiPanel(amount) {
  const uri = upiPaymentUri(state.settings,amount);
  if (!uri) return '';
  return `<div class="upi-payment">
    <img src="/api/payment/qr?amount=${amount}" alt="UPI QR for ${esc(money(amount))}" width="224" height="224">
    <strong>${esc(money(amount))} · ${esc(state.settings.upiId)}</strong>
    <a class="btn" href="${esc(uri)}">Open UPI app</a></div>`;
}

function renderCheckoutUpi(paymentMode, amount, ready) {
  const section = $('checkout-upi');
  let view = '';
  let content = '';
  if (paymentMode === 'upi') {
    if (!state.settings.upiId) {
      view = 'setup';
      content = '<p class="muted">Save your UPI ID in Settings to display a payment QR.</p>';
    } else if (ready && amount > 0) {
      view = upiPaymentUri(state.settings,amount);
      content = upiPanel(amount);
    }
  }
  section.hidden = !content;
  if (section.dataset.view !== view) {
    section.dataset.view = view;
    section.innerHTML = content;
  }
}

function openBillUpi(amount) {
  const panel = upiPanel(amount);
  if (!panel) { toast('Save a UPI ID in Settings first.'); return; }
  $('upi-contents').innerHTML = panel;
  $('upi-dialog').showModal();
}

function openCustomItem() {
  $('custom-item-name').value = '';
  $('custom-item-price').value = '';
  $('custom-item-cost').value = '';
  message('custom-item-error','');
  $('custom-item-dialog').showModal();
}

function saveCustomItem(event) {
  event.preventDefault();
  try {
    const name = $('custom-item-name').value.trim();
    assert(str(name,100),'Enter an item description.');
    const transcript = $('order-input').value.trim();
    assert(!transcript || transcript===parsedText.trim(),'Build the typed order before adding a one-off item.');
    cart.push({sku:'CUSTOM-'+uid().toUpperCase(),quantityBase:1,custom:true,name,
      pricePaise:paise($('custom-item-price').value),costPaise:paise($('custom-item-cost').value || '0',true)});
    $('custom-item-dialog').close();
    renderCart();
  } catch (error) {
    message('custom-item-error',error.message);
  }
}

function bindCounterExtras() {
  $('open-custom-item').addEventListener('click',openCustomItem);
  $('custom-item-form').addEventListener('submit',saveCustomItem);
  for (const id of ['bill-discount','bill-round']) $(id).addEventListener('input',renderCart);
  $('reverse-kind').addEventListener('change',()=>renderPartialReturn(state.sales.find(sale=>sale.id===reversingSaleId)));
  $('share-receipt').addEventListener('click',()=>{
    if (!receiptSale) return;
    const customer = customerById(receiptSale.customerId);
    whatsAppDraft(receiptText(receiptSale),customer?.phone ?? receiptSale.customerPhone);
  });
}

function receiptProfileLines() {
  const {storeAddress,storePhone,gstin,receiptHeader} = state.settings;
  return [storeAddress,storePhone, gstin ? 'GSTIN '+gstin : '',receiptHeader].filter(Boolean);
}

function receiptFooter() {
  return state.settings.receiptFooter ?? 'Thank you for shopping with us!';
}

function receiptAdjustments(sale) {
  const adjustments = [];
  if (sale.discountPaise) adjustments.push('Discount: '+money(sale.discountPaise));
  if (sale.roundOffPaise) adjustments.push('Round-off: '+money(sale.roundOffPaise));
  if (sale.returns?.length) {
    for (const entry of sale.returns) for (const line of entry.items) {
      const item = sale.items.find(item=>item.sku===line.sku);
      adjustments.push(`Returned ${showQty(line.quantityBase,item.unitSnapshot)} of ${item.nameSnapshot} · ${money(line.amountPaise)}`);
    }
    adjustments.push('Returned: '+money(sale.totalPaise-saleRevenue(sale)));
    adjustments.push('Total after returns: '+money(saleRevenue(sale)));
  }
  return adjustments;
}
function receiptHTML(s){return `<div class="receipt"><div class="receipt-head">${state.settings.logo?`<img class="receipt-logo" alt="" src="${esc(state.settings.logo)}">`:''}<h2>${esc(s.storeName)}</h2><p>${s.gstInvoice?'GST tax invoice':'Customer sales receipt'}</p>
  ${(s.gstInvoice?[]:receiptProfileLines()).map(line=>`<p class="receipt-profile-text">${esc(line)}</p>`).join('')}<small>Bill ${esc(currentBillNumber(s))}<br>${esc(displayDate(s.createdAtISO))}</small>
  ${s.customerName?`<p>${esc(s.customerName)}</p>`:''}
  ${s.paymentMode?`<p>Payment: ${esc(paymentLabels[s.paymentMode])}</p>`:''}
  ${s.reversal?`<p><strong>${esc(reversalLabels[s.reversal.kind])}</strong> · ${esc(displayDate(s.reversal.createdAtISO))}</p>`:''}</div><table><thead><tr><th>Product</th><th class="table-num">Qty</th><th class="table-num">Price / unit</th><th class="table-num">Amount</th></tr></thead><tbody>${s.items.map(it=>`<tr><td>${esc(it.nameSnapshot)}</td><td class="table-num">${esc(showQty(it.quantityBase,it.unitSnapshot))}</td><td class="table-num">${esc(money(it.sellPaiseSnapshot))}</td><td class="table-num">${esc(money(it.amountPaise))}</td></tr>`).join('')}</tbody></table>
  ${renderGstInvoice(s)}
  ${receiptAdjustments(s).map(line=>`<p>${esc(line)}</p>`).join('')}
  <div class="receipt-total"><span>${s.returns?.length?'Original total':'Total'}</span><span>${esc(money(s.totalPaise))}</span></div><div class="receipt-foot"><div class="receipt-profile-text">${esc(receiptFooter())}</div>${s.gstInvoice?'Original invoice amounts':'Prototype receipt · Not a GST tax invoice'}</div></div>`;}
function renderReceiptStoreUpdates(sale) {
  const movements = state.movements.filter(move=>move.type==='sale' && move.saleId===sale.id);
  const stock = movements.map(move=>{
    const item = sale.items.find(line=>line.sku===move.sku);
    const p = product(move.sku);
    const unit = move.unitSnapshot ?? item?.unitSnapshot ?? 'pcs';
    return `<li>${esc(item?.nameSnapshot ?? move.sku)} · −${esc(showQty(-move.deltaBase,unit))}
      ${p?.unit===unit ? ` · ${esc(showQty(p.stockBase,unit))} in stock` : ''}</li>`;
  }).join('');
  const balance = storeRole==='owner' && sale.customerId ? customerBalance(sale.customerId) : null;
  const credit = sale.paymentMode==='udhaar' ? `<h3>Udhaar entry recorded</h3>
    <p>${esc(money(sale.totalPaise))} added to ${esc(sale.customerName ?? 'the customer')}’s account.</p>
    ${balance!==null ? `<p>Current balance <strong>${esc(money(balance))}</strong></p>` : ''}
    ${sale.dueDay ? `<p>Due ${esc(sale.dueDay)}</p>` : ''}` : '';
  return (stock ? `<h3>Stock deducted</h3><ul>${stock}</ul>` : '') + credit;
}

function showReceipt(s,showUpdates=false){receiptSale=s;$('receipt-content').innerHTML=receiptHTML(s);$('receipt-print').innerHTML=receiptHTML(s);const amount = saleRevenue(s);
  const updates = $('receipt-store-updates');
  updates.innerHTML = showUpdates ? renderReceiptStoreUpdates(s) : '';
  updates.hidden = !updates.innerHTML;
  const qr = $('receipt-upi');
  qr.hidden = s.paymentMode!=='upi' || !upiPaymentUri(state.settings,amount);
  qr.onclick = ()=>openBillUpi(amount);
  if(!$('receipt-dialog').open)$('receipt-dialog').showModal();}

function receiptText(sale) {
  return [
    sale.storeName, sale.gstInvoice?'GST tax invoice':'Customer sales receipt', ...(sale.gstInvoice?[]:receiptProfileLines()), `Bill ${currentBillNumber(sale)}`,
    displayDate(sale.createdAtISO),
    ...(sale.customerName ? [`Customer: ${sale.customerName}`] : []),
    ...(sale.paymentMode ? [`Payment: ${paymentLabels[sale.paymentMode]}`] : []),
    ...(sale.reversal ? [`${reversalLabels[sale.reversal.kind]} · ${displayDate(sale.reversal.createdAtISO)}`] : []),
    '',
    ...sale.items.map(item => `${item.nameSnapshot} | ${showQty(item.quantityBase,item.unitSnapshot)} × ${money(item.sellPaiseSnapshot)} = ${money(item.amountPaise)}`),
    '', `Total: ${money(sale.totalPaise)}`, ...receiptAdjustments(sale), ...gstReceiptText(sale), receiptFooter(), sale.gstInvoice?'Original invoice amounts':'Prototype receipt — Not a GST tax invoice',
  ].join('\n');
}
