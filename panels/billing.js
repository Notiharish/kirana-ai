'use strict';

let cart = [];
let draftId = uid();
let parseIssues = [];
let parsedText = '';
let receiptSale = null;
let saving = false;

function renderParse() {
  const el = $('parse-feedback');
  const changed = $('order-input').value.trim();
  el.className = 'billing-parse';
  el.hidden = false;
  if (billingSpeech) {
    el.hidden = true;
  } else if (changed && changed !== parsedText.trim()) {
    el.classList.add('notice','warn');
    el.textContent = 'Build the bill again to apply transcript edits.';
  } else if (parseIssues.length) {
    el.classList.add('notice','warn');
    el.innerHTML = `<strong>Check the order</strong><ul class="parse-issues">${parseIssues.map((issue,i)=>{
      const suggestions = (issue.suggestions ?? []).map(product).filter(p=>p?.active);
      return `<li><div>${esc(issue.message)}</div>
        ${suggestions.length?`<div class="actions"><span>Did you mean</span>${suggestions.map(p=>`<button class="btn compact" type="button" data-repair-index="${i}" data-repair-sku="${esc(p.sku)}">${esc(p.name)}</button>`).join('')}</div>`:''}
        ${issue.canRegister?`<button class="link-btn" type="button" data-register-issue="${i}">Add as new product</button>`:''}</li>`;
    }).join('')}</ul><button class="link-btn" id="discard-issues" type="button">Discard unresolved phrases</button>`;
  } else {
    el.hidden = true;
    el.textContent = '';
  }
}

function useOrderRepair(index, sku) {
  const issue = parseIssues[index];
  const p = product(sku);
  assert(issue && p?.active,'This correction is no longer available.');
  assert($('order-input').value.trim()===parsedText.trim(),'Rebuild the bill before applying a correction.');
  const amount = toBase(issue.quantity,issue.unit,p);
  mergeCart(p.sku,amount);
  parseIssues.splice(index,1);
  renderCart();
}

let pendingDraftProduct = null;
function registerUnknownProduct(index) {
  const issue = parseIssues[index];
  if (!issue?.canRegister) return;
  openProduct();
  pendingDraftProduct = {id:draftId,index};
  $('p-name').value = issue.name;
  $('p-unit').value = {g:'kg',ml:'L'}[issue.unit] ?? issue.unit ?? 'pcs';
  setQtyFields($('p-unit').value);
  renderProductAliases();
}

function approvedShortage(row, p) {
  const approval = row.stockApproval;
  return !!approval && approval.quantityBase === row.quantityBase && approval.stockBase === p.stockBase;
}

function draftProduct(row) {
  return row.custom ? {sku:row.sku,name:row.name,unit:'pcs',buyPaise:row.costPaise,sellPaise:row.pricePaise,active:true}
    : product(row.sku);
}

function summarizeCart(lines = cart) {
  const errors = [], items = [];
  for (const row of lines) {
    const p = draftProduct(row);
    if (!p?.active) {
      errors.push('Remove or replace the inactive product in this bill.');
      continue;
    }
    if (!int(row.quantityBase,1,MAX_Q)) {
      errors.push(`Enter a valid quantity for ${p.name}.`);
      continue;
    }
    const sellPaise = row.unitPricePaise ?? p.sellPaise;
    if (!int(sellPaise,1,MAX_P)) {
      errors.push(`Enter a valid price for ${p.name}.`);
      continue;
    }
    const shortage = !row.custom && row.quantityBase > p.stockBase;
    if (shortage && p.stockBase-row.quantityBase < -MAX_Q) errors.push(`${p.name} would exceed the supported stock deficit.`);
    else if (shortage && !approvedShortage(row,p)) errors.push(`Review the stock warning for ${p.name}.`);
    items.push({
      sku:p.sku, nameSnapshot:p.name, quantityBase:row.quantityBase, unitSnapshot:p.unit,
      buyPaiseSnapshot:p.buyPaise, sellPaiseSnapshot:sellPaise,
      amountPaise:lineAmount(sellPaise,row.quantityBase,p.unit),
      costPaise:lineAmount(p.buyPaise,row.quantityBase,p.unit),
      ...(row.custom ? {custom:true} : {}),
      ...(sellPaise!==p.sellPaise ? {listPaiseSnapshot:p.sellPaise} : {}),
      ...(shortage && approvedShortage(row,p) ? {oversellApproved:true} : {}),
    });
  }
  let subtotal = 0, discountPaise = 0, roundOffPaise = 0, total = 0, cost = 0;
  try {
    subtotal = sum(items,i=>i.amountPaise);
    cost = sum(items,i=>i.costPaise);
    total = subtotal;
    if (lines===cart && items.length) {
      discountPaise = paise($('bill-discount').value || '0',true);
      const round = $('bill-round').value.trim();
      roundOffPaise = round.startsWith('-') ? -paise(round.slice(1),true) : paise(round || '0',true);
      const adjusted = subtotal-discountPaise+roundOffPaise;
      assert(discountPaise<=subtotal && int(adjusted) && (subtotal>0 || adjusted===0),
        'The discount cannot exceed the subtotal and the final total must be zero or more.');
      total = adjusted;
    }
  } catch (error) {
    errors.push(error.message);
  }
  return {items,subtotal,discountPaise,roundOffPaise,total,cost,profit:total-cost,errors};
}

let billingProfitVisible = false;
let billingSpeech = null;
const looseChips = [[250,'¼'],[500,'½'],[1000,'1']];
const quantityIncrement = p => p.unit === 'pcs' ? 1 : 250;

function renderCartLine(row) {
  const p = draftProduct(row);
  const remove = `<button class="remove" type="button" data-remove="${esc(row.sku)}" aria-label="Remove ${esc(p?.name ?? row.sku)}"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button>`;
  if (!p?.active) {
    return `<div class="cart-line unavailable-cart-line"><div><strong>${esc(p?.name ?? row.sku)}</strong><small>Product unavailable</small></div>${remove}</div>`;
  }
  const step = quantityIncrement(p);
  const limitReached = p.stockBase-row.quantityBase < -MAX_Q;
  const shortage = !row.custom && row.quantityBase > p.stockBase;
  const approved = shortage && approvedShortage(row,p);
  const sku = esc(row.sku);
  const unitPrice = row.unitPricePaise ?? p.sellPaise;
  const price = lineAmount(unitPrice,row.quantityBase,p.unit);
  return `<div class="cart-line">
    <div class="cart-product"><strong>${esc(p.name)}</strong><small>${row.custom?'One-off item':esc(showQty(p.stockBase,p.unit))+' in stock'}</small></div>
    <strong class="cart-line-total mono">${esc(money(price))}</strong>
    ${remove}
    <div class="cart-quantity-controls" role="group" aria-label="Quantity controls for ${esc(p.name)}">
      <button class="quantity-button" type="button" data-qty-sku="${sku}" data-qty-change="${-step}" aria-label="Decrease ${esc(p.name)} quantity" ${row.quantityBase<=step?'disabled':''}>−</button>
      <input type="number" min="${p.unit==='pcs'?1:.001}" step="${p.unit==='pcs'?1:.001}" value="${esc(qty(row.quantityBase,p.unit))}" data-cart-qty="${sku}" aria-label="Quantity of ${esc(p.name)}">
      <button class="quantity-button" type="button" data-qty-sku="${sku}" data-qty-change="${step}" aria-label="Increase ${esc(p.name)} quantity" ${row.quantityBase+step>MAX_Q?'disabled':''}>+</button>
      ${p.unit==='pcs'?'':`<div class="quantity-chips">${looseChips.map(([amount,label])=>
        `<button class="example" type="button" data-qty-sku="${sku}" data-set-qty="${amount}" aria-pressed="${row.quantityBase===amount}">${label} ${esc(p.unit)}</button>`).join('')}</div>`}
    </div>
    <label class="field cart-price"><span>Price / ${esc(p.unit)} (₹)${unitPrice!==p.sellPaise?` · was ${esc(money(p.sellPaise))}`:''}</span>
      <input type="number" min="0.01" step="0.01" data-cart-price="${sku}" value="${esc(unitPrice/100)}"></label>
    ${shortage?`<div class="notice warn stock-shortage"><span>${approved?'Stock override approved.':`Short by ${esc(showQty(row.quantityBase-Math.max(0,p.stockBase),p.unit))}.`}</span>
      <button class="link-btn" type="button" data-approve-stock="${sku}" aria-pressed="${approved}" ${limitReached?'disabled':''}>${approved?'Remove approval':'Sell anyway'}</button></div>`:''}
  </div>`;
}

function renderBillingTotal(summary) {
  $('customer-total').textContent = money(summary.total);
  const breakdown = $('bill-adjustment-summary');
  breakdown.hidden = !summary.discountPaise && !summary.roundOffPaise;
  breakdown.textContent = breakdown.hidden ? '' : `Subtotal ${money(summary.subtotal)} · Discount ${money(summary.discountPaise)} · Round-off ${money(summary.roundOffPaise)}`;
  const toggle = $('toggle-billing-profit');
  toggle.setAttribute('aria-pressed',String(billingProfitVisible));
  toggle.innerHTML = `${eyeIcon} ${billingProfitVisible?'Hide':'Show'} owner totals`;
  const privateTotals = $('billing-private-totals');
  privateTotals.hidden = !billingProfitVisible;
  privateTotals.innerHTML = billingProfitVisible
    ? `<div><small>Cost of goods</small><span class="mono">${esc(money(summary.cost))}</span></div>
       <div><small>Gross profit</small><strong class="mono">${esc(money(summary.profit))}</strong></div>`
    : '';
}

function renderCart() {
  const gstAvailable = state.settings.gstRegistration==='regular';
  $('gst-invoice-field').hidden = !gstAvailable;
  if (!gstAvailable) $('gst-invoice-mode').value = '';
  const summary = summarizeCart();
  const transcript = $('order-input').value.trim();
  const dirty = !!transcript && transcript !== parsedText.trim();
  $('cart-caption').textContent = `${cart.length} product${cart.length===1?'':'s'}`;
  $('cart-items').innerHTML = cart.length ? cart.map(renderCartLine).join('')
    : '<div class="empty">Dictate an order, find a product, or scan a barcode to start.</div>';
  renderBillingTotal(summary);
  const payment = checkoutDetails(summary.total);
  renderBillingCustomer(payment.customer,payment.legacyName);
  const credit = payment.paymentMode === 'udhaar';
  $('credit-fields').hidden = !credit;
  $('udhaar-due-day').min = dayKey();
  const errors = [...summary.errors];
  if (cart.length && payment.error) errors.push(payment.error);
  if (cart.length && gstAvailable && $('gst-invoice-mode').value==='local' && !summary.errors.length) {
    try { prepareGstInvoice({items:summary.items,totalPaise:summary.total,roundOffPaise:summary.roundOffPaise}); }
    catch (error) { errors.push(error.message); }
  }
  if (dirty && !billingSpeech) errors.push('Build the bill again to apply transcript edits.');
  if (parseIssues.length && !billingSpeech) errors.push('Resolve or discard the unchecked phrases.');
  if (!storageOK) errors.push('The SQLite database is not ready.');
  renderCheckoutUpi(payment.paymentMode, summary.total, !errors.length && !dirty && !saving && !billingSpeech);
  message('cart-error',errors.join(' '));
  $('confirm-sale').disabled = !cart.length || !!errors.length || saving || !!billingSpeech;
  $('read-bill').disabled = !summary.items.length || !!summary.errors.length || dirty || !!parseIssues.length || !!billingSpeech;
  $('bill-confirm-preview').textContent = `On confirm, stock is reduced and ${credit?'the amount is added to the customer’s Udhaar balance.':'the sale is recorded with a receipt.'}`;
  renderParse();
  saveCurrentDraft();
}

let manualPickedSku = '';

function manualMatches(query) {
  const search = query.normalize('NFKC').trim().toLowerCase();
  if (!search) return [];
  return state.products.filter(p=>p.active).flatMap(p=>{
    const terms = [...productAliases(p),p.sku].map(term=>term.normalize('NFKC').toLowerCase());
    const rank = terms.includes(search) ? 0 : terms.some(term=>term.startsWith(search)) ? 1 : 2;
    return terms.some(term=>term.includes(search)) ? [{p,rank}] : [];
  }).sort((a,b)=>a.rank-b.rank || a.p.name.localeCompare(b.p.name)).slice(0,8).map(result=>result.p);
}

function renderManual() {
  const p = product(manualPickedSku);
  if (!p?.active) manualPickedSku = '';
  const selected = manualPickedSku ? p : null;
  const query = $('manual-search').value.trim();
  const results = $('manual-results');
  const matches = selected ? [] : manualMatches(query);
  results.hidden = !!selected || !query;
  results.innerHTML = matches.length ? matches.map(candidate=>
    `<button class="manual-result" type="button" data-manual-sku="${esc(candidate.sku)}">
      <span><strong>${esc(candidate.name)}</strong><small>${esc(candidate.sku)}</small></span>
      <span class="mono">${esc(money(candidate.sellPaise))}/${esc(candidate.unit)}</span></button>`).join('')
    : '<p class="muted">No products found.</p>';
  $('manual-selection').textContent = selected
    ? `${selected.name} · ${showQty(selected.stockBase,selected.unit)} in stock`
    : 'Choose a product from the search results.';
  $('manual-qty-label').textContent = selected ? `Quantity (${selected.unit})` : 'Quantity';
  $('manual-qty').step = selected?.unit === 'pcs' ? '1' : '0.001';
  $('manual-qty').min = $('manual-qty').step;
  $('manual-qty').disabled = !selected;
  $('manual-add').disabled = !selected;
}

function chooseManualProduct(sku) {
  const p = product(sku);
  if (!p?.active) return;
  manualPickedSku = sku;
  $('manual-search').value = p.name;
  $('manual-qty').value = '1';
  message('manual-error','');
  renderManual();
  $('manual-qty').focus();
}

function submitManualItem(event) {
  event.preventDefault();
  try {
    const p = product(manualPickedSku);
    assert(p?.active,'Choose a product.');
    mergeCart(p.sku,baseQty($('manual-qty').value,p.unit));
    message('manual-error','');
    manualPickedSku = '';
    $('manual-search').value = '';
    renderManual();
    $('manual-search').focus();
    toast('Item added to draft.');
  } catch (error) {
    message('manual-error',error.message);
  }
}

function buildBill(preapproved = false) {
  const text = $('order-input').value.trim();
  if (!text || billingSpeech) {
    if (!billingSpeech) toast('Enter an order first.',true);
    return;
  }
  if (!preapproved && cart.length && parsedText !== text && !confirm('Replace the current items with this order?')) return;
  const result = parseOrder(text);
  cart = result.lines;
  parseIssues = result.repairs;
  parsedText = text;
  renderCart();
}

function setCartQuantity(row, quantityBase) {
  assert(int(quantityBase,1,MAX_Q),'Enter a supported quantity greater than zero.');
  if (row.quantityBase !== quantityBase) delete row.stockApproval;
  row.quantityBase = quantityBase;
}

function mergeCart(sku, quantityBase) {
  const row = cart.find(item=>item.sku===sku);
  const next = (row?.quantityBase ?? 0) + quantityBase;
  if (row) setCartQuantity(row,next);
  else {
    assert(int(next,1,MAX_Q),'Combined quantity exceeds the supported limit.');
    cart.push({sku,quantityBase:next});
  }
  renderCart();
}

function readBillAloud() {
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance) {
    message('read-bill-status','Read-back is unavailable in this browser.');
    return;
  }
  const {items,total} = summarizeCart();
  if (!items.length || $('read-bill').disabled) return;
  const unitNames = {kg:'kilograms', L:'litres', pcs:'pieces'};
  const lines = items.map(item=>`${qty(item.quantityBase,item.unitSnapshot)} ${unitNames[item.unitSnapshot]} of ${item.nameSnapshot}`);
  const utterance = new window.SpeechSynthesisUtterance(`${lines.join('. ')}. Total, ${(total/100).toFixed(2)} rupees.`);
  utterance.lang = 'en-IN';
  utterance.onend = () => message('read-bill-status','');
  utterance.onerror = event => {
    if (event.error !== 'interrupted' && event.error !== 'canceled') message('read-bill-status','Could not read the bill aloud.');
  };
  synth.cancel();
  message('read-bill-status','Reading the bill aloud…');
  synth.speak(utterance);
}

function finishBillingDictation(session, status, transcript) {
  if (billingSpeech !== session) return;
  billingSpeech = null;
  const input = $('order-input');
  input.readOnly = false;
  input.value = transcript || session.original;
  $('parse-order').disabled = false;
  $('billing-mic').disabled = false;
  $('billing-mic').setAttribute('aria-pressed','false');
  $('billing-mic-label').textContent = 'Start listening';
  $('billing-voice-language').disabled = false;
  message('billing-voice-status',status);
  if (transcript) buildBill(true);
  else renderCart();
}

function cancelBillingDictation() {
  if (!billingSpeech) return;
  const session = billingSpeech;
  finishBillingDictation(session,'');
  session.recognition.abort();
}

function toggleBillingDictation() {
  if (billingSpeech) {
    $('billing-mic').disabled = true;
    message('billing-voice-status','Finishing the transcript…');
    billingSpeech.recognition.stop();
    return;
  }
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Recognition) {
    message('billing-voice-status','Microphone dictation is unavailable here. Type the order or use Wispr Flow.');
    $('order-input').focus();
    return;
  }
  const input = $('order-input');
  if ((cart.length || input.value.trim()) && !confirm('Replace the current items with the dictated order?')) return;
  const recognition = new Recognition();
  const session = {recognition,original:input.value,final:''};
  recognition.lang = $('billing-voice-language').value;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onresult = event => {
    if (billingSpeech !== session) return;
    const results = Array.from(event.results);
    session.final = results.filter(result=>result.isFinal).map(result=>result[0].transcript.trim()).join(' ');
    input.value = results.map(result=>result[0].transcript.trim()).join(' ');
  };
  recognition.onend = () => {
    finishBillingDictation(session,session.final?'Dictation added to the draft.':'No order captured. Try again or use Wispr Flow.',session.final);
  };
  recognition.onerror = event => {
    const explanation = event.error === 'not-allowed' || event.error === 'service-not-allowed'
      ? 'Microphone access is unavailable. Check browser permissions or use Wispr Flow.'
      : 'Dictation was interrupted. Try again or use Wispr Flow.';
    finishBillingDictation(session,explanation);
  };
  billingSpeech = session;
  input.value = '';
  input.readOnly = true;
  $('parse-order').disabled = true;
  $('billing-mic').setAttribute('aria-pressed','true');
  $('billing-mic-label').textContent = 'Stop listening';
  $('billing-voice-language').disabled = true;
  message('billing-voice-status','Listening… Stop when the order is complete.');
  renderCart();
  try {
    recognition.start();
  } catch {
    finishBillingDictation(session,'Could not start the microphone. Try again or use Wispr Flow.');
  }
}

let cameraScan = 0;

function stopBarcodeCamera() {
  cameraScan++;
  const video = $('barcode-camera');
  video.srcObject?.getTracks().forEach(track=>track.stop());
  video.srcObject = null;
  video.hidden = true;
  $('start-barcode-camera').disabled = false;
}

function openBarcode() {
  $('barcode-value').value = '';
  message('barcode-status','');
  message('barcode-error','');
  $('barcode-dialog').showModal();
  $('barcode-value').focus();
}

function addBarcode(code) {
  message('barcode-error','');
  message('barcode-status','');
  try {
    const clean = code.trim();
    assert(validBarcode(clean), 'Enter a valid barcode or SKU.');
    const p = state.products.find(p=>p.barcode===clean) ??
      state.products.find(p=>p.sku.toUpperCase()===clean.toUpperCase());
    assert(p?.active, p ? 'This product is inactive.' : 'No product matches this code. Assign the barcode in Inventory.');
    const transcript = $('order-input').value.trim();
    assert(!transcript || transcript===parsedText.trim(), 'Build the order already typed in Billing before adding a scanned item.');
    mergeCart(p.sku,unitScale(p.unit));
    if (currentPage !== 'billing') nav('billing');
    $('barcode-value').value = '';
    message('barcode-status',`Added ${showQty(unitScale(p.unit),p.unit)} of ${p.name} to the draft.`);
    $('barcode-value').focus();
  } catch (error) {
    message('barcode-error',error.message);
    $('barcode-value').select();
  }
}

async function startBarcodeCamera() {
  if (!window.BarcodeDetector || !navigator.mediaDevices?.getUserMedia) {
    message('barcode-error','Camera scanning is unavailable here. Use a USB barcode scanner or type the code.');
    return;
  }
  const scan = ++cameraScan;
  $('start-barcode-camera').disabled = true;
  message('barcode-error','');
  message('barcode-status','Opening camera…');
  try {
    const detector = new window.BarcodeDetector();
    const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if (cameraScan !== scan || !$('barcode-dialog').open) {
      stream.getTracks().forEach(track=>track.stop());
      return;
    }
    const video = $('barcode-camera');
    video.srcObject = stream;
    video.hidden = false;
    await video.play();
    if (cameraScan !== scan) return;
    message('barcode-status','Point the camera at a barcode.');
    while (cameraScan === scan && $('barcode-dialog').open) {
      const [barcode] = await detector.detect(video);
      if (cameraScan !== scan) return;
      if (barcode?.rawValue) {
        stopBarcodeCamera();
        $('barcode-value').value = barcode.rawValue;
        addBarcode(barcode.rawValue);
        return;
      }
      await new Promise(resolve=>setTimeout(resolve,150));
    }
  } catch {
    if (cameraScan !== scan) return;
    stopBarcodeCamera();
    message('barcode-status','');
    message('barcode-error','Could not use the camera. Check permissions or type the barcode.');
  }
}

function startNewBill() {
  nav('billing');
  holdCurrentDraft();
}

function openReceiptById(id) {
  const sale = state.sales.find(entry => entry.id === id);
  if (sale) showReceipt(sale);
}

function bindBilling() {
  $('export-drafts').addEventListener('click',transferBillingDrafts);
  $('import-drafts').addEventListener('change',importBillingDrafts);
  bindCounterExtras();
  $('payment-mode').addEventListener('change', renderCart);
  $('customer-name').addEventListener('input', renderCart);
  $('customer-phone').addEventListener('input', renderCart);
  $('udhaar-due-day').addEventListener('change', renderCart);
  $('reverse-form').addEventListener('submit', saveReversal);
  $('gst-invoice-mode').addEventListener('change',renderCart);
  $('confirm-sale').addEventListener('click', confirmSale);
  $('barcode-dialog').addEventListener('close', stopBarcodeCamera);
  $('start-barcode-camera').addEventListener('click', startBarcodeCamera);
  $('barcode-form').addEventListener('submit', event => {
    event.preventDefault();
    stopBarcodeCamera();
    addBarcode($('barcode-value').value);
  });
  $('print-receipt').addEventListener('click', () => {
    if (receiptSale) window.print();
  });
  $('download-receipt').addEventListener('click', () => {
    if (receiptSale) download(receiptText(receiptSale), `kirana-receipt-${currentBillNumber(receiptSale).slice(1)}.txt`, 'text/plain;charset=utf-8');
  });
  for (const button of qa('[data-example]')) {
    button.addEventListener('click', () => {
      if (billingSpeech) return;
      $('order-input').value = button.dataset.example;
      renderCart();
      $('order-input').focus();
    });
  }
  $('order-input').addEventListener('input',renderCart);
  $('parse-order').addEventListener('click',()=>buildBill());
  $('billing-mic').addEventListener('click',toggleBillingDictation);
  $('focus-order').addEventListener('click',()=>{
    cancelBillingDictation();
    $('order-input').focus();
    message('billing-voice-status','Use your Wispr Flow shortcut here, then select Build bill.');
  });
  $('read-bill').addEventListener('click',readBillAloud);
  $('toggle-billing-profit').addEventListener('click',()=>{
    billingProfitVisible = !billingProfitVisible;
    renderBillingTotal(summarizeCart());
  });
  $('hold-bill').addEventListener('click',holdCurrentDraft);
  $('clear-bill').addEventListener('click',()=>clearDraft());
  $('billing-drafts').addEventListener('click',event=>{
    const next = event.target.closest('[data-draft-id]');
    if (next) switchDraft(next.dataset.draftId);
  });
  $('manual-search').addEventListener('input',()=>{
    manualPickedSku = '';
    message('manual-error','');
    renderManual();
  });
  $('manual-search').addEventListener('keydown',event=>{
    if (event.key !== 'Enter' || manualPickedSku) return;
    event.preventDefault();
    const [match] = manualMatches($('manual-search').value);
    if (match) chooseManualProduct(match.sku);
  });
  $('manual-results').addEventListener('click',event=>{
    const choice = event.target.closest('[data-manual-sku]');
    if (choice) chooseManualProduct(choice.dataset.manualSku);
  });
  $('manual-form').addEventListener('submit',submitManualItem);
  $('parse-feedback').addEventListener('click',event=>{
    const button = event.target.closest('button');
    if (!button) return;
    try {
      if (button.id === 'discard-issues' && confirm('Discard the unresolved phrases?')) {
        parseIssues = [];
        parsedText = '';
        $('order-input').value = '';
        renderCart();
      }
      if (button.dataset.repairSku) useOrderRepair(Number(button.dataset.repairIndex),button.dataset.repairSku);
      if (button.dataset.registerIssue !== undefined) registerUnknownProduct(Number(button.dataset.registerIssue));
    } catch (error) {
      toast(error.message,true);
    }
  });
  $('cart-items').addEventListener('click',event=>{
    const button = event.target.closest('button');
    if (!button) return;
    const {qtySku, qtyChange, setQty, approveStock, remove} = button.dataset;
    if (remove) {
      cart = cart.filter(item => item.sku !== remove);
      renderCart();
      return;
    }
    const row = cart.find(item=>item.sku === (qtySku ?? approveStock));
    if (!row) return;
    try {
      if (qtySku) setCartQuantity(row,setQty===undefined ? row.quantityBase+Number(qtyChange) : Number(setQty));
      else {
        const p = product(row.sku);
        if (!p?.active || row.quantityBase <= p.stockBase) return;
        if (approvedShortage(row,p)) delete row.stockApproval;
        else row.stockApproval = {quantityBase:row.quantityBase,stockBase:p.stockBase};
      }
      renderCart();
      const similar = [...$('cart-items').querySelectorAll('button')].find(candidate=>
        candidate.dataset.qtySku===qtySku && candidate.dataset.qtyChange===qtyChange &&
        candidate.dataset.setQty===setQty && candidate.dataset.approveStock===approveStock);
      if (similar?.disabled && qtySku) {
        [...$('cart-items').querySelectorAll('[data-cart-qty]')].find(input=>input.dataset.cartQty===qtySku)?.focus();
      } else similar?.focus();
    } catch (error) {
      toast(error.message,true);
    }
  });
  $('cart-items').addEventListener('change',event=>{
    const sku = event.target.dataset.cartQty ?? event.target.dataset.cartPrice;
    const row = cart.find(item=>item.sku===sku);
    const p = row && draftProduct(row);
    if (!p?.active) return;
    try {
      if (event.target.dataset.cartPrice) {
        const price = paise(event.target.value);
        if (price===p.sellPaise) delete row.unitPricePaise;
        else row.unitPricePaise = price;
      } else setCartQuantity(row,baseQty(event.target.value,p.unit));
    } catch (error) {
      toast(error.message,true);
    }
    renderCart();
  });
}
