'use strict';

function udhaarBalance(sale) {
  if (sale.paymentMode !== 'udhaar' || sale.reversal) return 0;
  return Math.max(0,saleRevenue(sale)-sum(sale.udhaarPayments ?? [],payment=>payment.amountPaise));
}

function normalizeCustomerPhone(value) {
  return loginPhoneNumber(value,compactPhone(value).startsWith('+') ? '' : 'IN');
}

function dueDay(sale) {
  return sale.dueDay ?? shiftDay(dayKey(sale.createdAtISO),7);
}

function customerById(id, store = state) {
  return store.customers?.find(customer=>customer.id===id);
}

function openingDue(customer) {
  return customer.openingPaise-sum(customer.openingPayments,payment=>payment.amountPaise);
}

function customerBalance(id, store = state) {
  const customer = customerById(id,store);
  return customer ? openingDue(customer)+sum(store.sales,sale=>sale.customerId===id ? udhaarBalance(sale) : 0) : 0;
}

function applyCustomerPayment(store, id, amountPaise, mode, createdAtISO, paymentId) {
  const customer = customerById(id,store);
  assert(customer && int(amountPaise,1,customerBalance(id,store)), 'Enter an amount up to this customer’s balance.');
  assert(['cash','upi'].includes(mode),'Choose Cash or UPI.');
  let remaining = amountPaise;
  const apply = (limit, payments)=>{
    const amount = Math.min(remaining,limit);
    if (!amount) return;
    payments.push({amountPaise:amount,mode,createdAtISO,paymentId});
    remaining -= amount;
  };
  apply(openingDue(customer),customer.openingPayments);
  const bills = store.sales.filter(sale=>sale.customerId===id && udhaarBalance(sale)>0)
    .sort((a,b)=>Date.parse(a.createdAtISO)-Date.parse(b.createdAtISO));
  for (const sale of bills) {
    if (!remaining) break;
    apply(udhaarBalance(sale),sale.udhaarPayments ??= []);
  }
  assert(remaining===0,'Could not allocate the full payment.');
}

function linkLegacyCustomer(store, customer) {
  const aliases = new Set((customer.aliases ?? []).map(customerNameKey));
  const nameKey = customerNameKey(customer.name);
  const other = (store.customers ?? []).filter(entry=>entry.id!==customer.id);
  const otherNames = new Set(other.flatMap(entry=>[entry.name,...(entry.aliases ?? [])]).map(customerNameKey));
  const otherPhones = new Set(other.map(entry=>entry.phone).filter(Boolean));
  let linked = 0;
  for (const sale of store.sales) {
    if (sale.customerId || !sale.customerName) continue;
    const name = customerNameKey(sale.customerName);
    const phoneMatch = !!customer.phone && sale.customerPhone===customer.phone;
    const nameMatch = !otherNames.has(name) && !otherPhones.has(sale.customerPhone) &&
      (aliases.has(name) || (!sale.customerPhone && name===nameKey));
    if (phoneMatch || nameMatch) {
      sale.customerId = customer.id;
      linked++;
    }
  }
  return linked;
}

function debtorKey(sale) {
  return sale.customerId ?? sale.customerPhone ?? 'name:' + sale.customerName.trim().toLocaleLowerCase('en-IN');
}

function openCreditBills() {
  return state.sales.filter(sale=>udhaarBalance(sale)>0)
    .sort((a,b)=>dueDay(a).localeCompare(dueDay(b)) || a.createdAtISO.localeCompare(b.createdAtISO));
}

function debtors() {
  const balances = new Map();
  for (const customer of state.customers ?? []) {
    const totalPaise = openingDue(customer);
    if (totalPaise) balances.set(customer.id,{key:customer.id,name:customer.name,phone:customer.phone,
      oldestDue:dayKey(customer.createdAtISO),totalPaise});
  }
  for (const sale of openCreditBills()) {
    const key = debtorKey(sale);
    const customer = customerById(sale.customerId);
    const entry = balances.get(key) ?? {
      key, name:customer?.name ?? sale.customerName, phone:customer?.phone ?? sale.customerPhone, oldestDue:dueDay(sale), totalPaise:0,
    };
    if (dueDay(sale)<entry.oldestDue) entry.oldestDue = dueDay(sale);
    entry.totalPaise += udhaarBalance(sale);
    balances.set(key,entry);
  }
  return [...balances.values()].sort((a,b)=>b.totalPaise-a.totalPaise || a.oldestDue.localeCompare(b.oldestDue));
}

function renderDebtors() {
  const list = $('home-debtors');
  const expanded = list.querySelector('details')?.open;
  const today = dayKey();
  const rows = debtors().map(entry=>{
    const days = daysBetween(entry.oldestDue,today);
    const due = days > 0 ? `${days} day${days===1?'':'s'} overdue`
      : days === 0 ? 'Due today' : `Due in ${-days} day${days===-1?'':'s'}`;
    return `<div class="operation-row">
      <div><strong>${esc(entry.name)}</strong><small>${esc(due)}</small></div>
      <strong class="mono">${esc(money(entry.totalPaise))}</strong>
      <div class="actions">
        <button class="btn compact" type="button" data-remind="${esc(entry.key)}">Remind on WhatsApp</button>
        <button class="btn compact" type="button" data-debtor-payment="${esc(entry.key)}">Mark received</button>
      </div>
    </div>`;
  });
  list.innerHTML = rows.length ? rows.slice(0,5).join('') : '<div class="empty">No outstanding Udhaar.</div>';
  $('sample-debtors').hidden = rows.length>0 || storeRole!=='owner';
  if (rows.length>5) {
    list.insertAdjacentHTML('beforeend',`<details ${expanded?'open':''}><summary>Show all ${rows.length} debtors</summary>${rows.slice(5).join('')}</details>`);
  }
}

let sampleDebtorsLoaded = false;
async function showSampleDebtors() {
  if (!$('sample-debtors').open || sampleDebtorsLoaded) return;
  sampleDebtorsLoaded = true;
  const list = $('sample-debtors-list');
  list.textContent = 'Loading sample debtors…';
  try {
    const {debtors} = await apiRequest('/api/counter/sample-debtors');
    list.innerHTML = debtors.map(customer=>`<div class="operation-row"><strong>${esc(customer.name)}</strong>
      <span class="mono">${esc(money(customer.balance))}</span></div>`).join('');
  } catch (error) {
    sampleDebtorsLoaded = false;
    list.textContent = error.message;
  }
}

function openReminder(key) {
  const entry = debtors().find(entry=>entry.key===key);
  if (!entry) return;
  $('remind-phone').value = entry.phone ?? '';
  $('remind-text').value = `Hello ${entry.name}, this is a reminder from ${state.settings.storeName} about your Udhaar balance of ${money(entry.totalPaise)}. Please let us know when you can pay. Thank you.`;
  message('remind-error','');
  $('remind-dialog').showModal();
}

function sendReminder(event) {
  event.preventDefault();
  const phone = normalizeCustomerPhone($('remind-phone').value);
  if (!phone) {
    message('remind-error','Enter a valid 10-digit Indian mobile number or include the international calling code.');
    return;
  }
  const messageText = encodeURIComponent($('remind-text').value);
  window.open(`https://wa.me/${phone.slice(1)}?text=${messageText}`,'_blank','noopener,noreferrer');
  $('remind-dialog').close();
}

function updateUdhaarPayment() {
  const sale = state.sales.find(sale=>sale.id===$('udhaar-bill').value);
  if (!sale) return;
  const due = udhaarBalance(sale);
  $('udhaar-balance').textContent = `${sale.customerName} · ${money(due)} due`;
  $('udhaar-amount').value = (due / 100).toFixed(2);
  $('udhaar-amount').max = (due / 100).toFixed(2);
  message('udhaar-error','');
}

function openUdhaarPayment(saleId = null, customerKey = null, legacyOnly = false) {
  const open = openCreditBills().filter(sale=>(!legacyOnly || !sale.customerId) && (customerKey === null || debtorKey(sale) === customerKey));
  if (!open.length) {
    toast('No outstanding Udhaar bills.');
    return;
  }
  const numbers = new Map(state.sales.map((sale,index)=>[sale.id,billNumber(index)]));
  const select = $('udhaar-bill');
  select.innerHTML = open.map(sale=>
    `<option value="${esc(sale.id)}">${numbers.get(sale.id)} · ${esc(sale.customerName)} · ${esc(money(udhaarBalance(sale)))} due</option>`).join('');
  select.value = open.some(sale=>sale.id===saleId) ? saleId : open[0].id;
  $('udhaar-title').textContent = 'Record Udhaar payment';
  $('udhaar-method').value = cashDay(state,dayKey())?.closed ? 'upi' : 'cash';
  updateUdhaarPayment();
  $('udhaar-dialog').showModal();
}

async function saveUdhaarPayment(event) {
  event.preventDefault();
  try {
    const next = clone(state);
    const sale = next.sales.find(sale=>sale.id===$('udhaar-bill').value);
    const due = sale ? udhaarBalance(sale) : 0;
    const value = Number($('udhaar-amount').value);
    const amountPaise = Math.round(value * 100);
    const mode = $('udhaar-method').value;
    assert(int(amountPaise,1,due) && Math.abs(value * 100 - amountPaise) < 0.00001,
      'Enter a valid payment amount up to the outstanding balance.');
    assert(['cash','upi'].includes(mode), 'Choose Cash or UPI.');
    const timestamp = now();
    if (mode === 'cash') requireOpenCashDay(dayKey(timestamp));
    (sale.udhaarPayments ??= []).push({mode,amountPaise,createdAtISO:timestamp});
    await commit(next);
    $('udhaar-dialog').close();
    renderAll();
    toast('Payment recorded. Udhaar balance updated.');
  } catch (error) {
    message('udhaar-error',error.message);
  }
}

let customerPickerMode = 'manage';
let reviewAfterCustomer = false;
let editingCustomerId = null;
let receivingCustomerId = null;
let statementCustomerId = null;

function renderCustomerPicker() {
  const query = customerNameKey($('customer-search').value);
  const phoneQuery = compactPhone(query);
  const accounts = new Map(debtors().map(entry=>[entry.key,entry.totalPaise]));
  const manage = storeRole==='owner' && !reviewAfterCustomer;
  const showBalance = manage || (storeRole==='owner' && customerPickerMode==='billing' && $('payment-mode').value==='udhaar');
  const customers = (state.customers ?? []).filter(c=>
    (customerPickerMode!=='pay' || accounts.has(c.id)) &&
    (!query || (/\d/.test(phoneQuery) && c.phone?.includes(phoneQuery)) || [c.name,...(c.aliases ?? [])].some(value=>customerNameKey(value).includes(query))))
    .sort((a,b)=>a.name.localeCompare(b.name));
  $('customer-results').innerHTML = customers.length ? customers.map(c=>`<div class="operation-row">
    <div>${customerPickerMode==='billing'
      ? `<button class="btn compact" type="button" data-choose-customer="${esc(c.id)}">${esc(c.name)}</button>`
      : `<strong>${esc(c.name)}</strong>`}
    <small>${esc(c.phone ?? 'No phone saved')}${storeRole==='owner' && c.address?' · '+esc(c.address):''}</small></div>
    ${showBalance?`<strong>${esc(money(accounts.get(c.id) ?? 0))} due</strong>`:''}<div class="actions">
      ${manage && accounts.has(c.id)?`<button class="btn compact" type="button" data-pay-customer="${esc(c.id)}">Payment received</button>`:''}
      ${manage?`<button class="btn compact" type="button" data-statement-customer="${esc(c.id)}">Statement</button>
      <button class="btn compact" type="button" data-edit-customer="${esc(c.id)}">Edit</button>`:''}</div></div>`).join('')
    : '<div class="empty">No matching saved customers.</div>';
  $('legacy-payments').hidden = customerPickerMode!=='pay' || !openCreditBills().some(s=>!s.customerId);
}

function openCustomers(mode = 'manage',checkout = false) {
  customerPickerMode = mode;
  reviewAfterCustomer = checkout;
  $('customer-title').textContent = checkout?'Who is this bill for?':mode==='pay'?'Choose an account to record payment':mode==='billing'?'Kirana customer':'Customers';
  $('new-customer').textContent = mode==='billing'?'New customer':'Add customer';
  $('new-customer').hidden = storeRole!=='owner';
  $('customer-checkout-walk-in').hidden = !checkout || $('payment-mode').value==='udhaar';
  $('customer-search').value = '';
  renderCustomerPicker();
  $('customer-dialog').showModal();
  $('customer-search').focus();
}

function chooseBillingCustomer(id) {
  const customer = customerById(id);
  const resumeReview = reviewAfterCustomer && $('customer-dialog').open;
  reviewAfterCustomer = false;
  walkInSelected = !customer;
  $('billing-customer-id').value = customer?.id ?? '';
  $('customer-name').value = customer?.name ?? '';
  $('customer-phone').value = customer?.phone ?? '';
  if ($('customer-dialog').open) $('customer-dialog').close();
  renderCart();
  if (resumeReview) reviewSale();
}

function renderBillingCustomer(customer, legacyName) {
  $('selected-billing-customer').textContent = customer?.name ?? (legacyName || 'Walk-in');
  $('billing-walk-in').hidden = !customer && !legacyName;
  $('billing-credit-context').textContent = customer ?
    `${money(customerBalance(customer.id))} due${customer.creditLimitPaise===undefined?'':` · Limit ${money(customer.creditLimitPaise)}`}` : '';
}

function openCustomerForm(id = null) {
  const c = customerById(id);
  const newForBill = customerPickerMode==='billing' && !c;
  editingCustomerId = c?.id ?? null;
  $('customer-edit-title').textContent = c?'Edit customer':newForBill?'New Kirana customer':'Add customer';
  $('save-customer-record').textContent = newForBill?'Save and use in bill':'Save customer';
  $('customer-record-phone').required = newForBill;
  $('customer-record-address').required = newForBill;
  $('customer-record-name').value = c?.name ?? '';
  $('customer-record-phone').value = c?.phone ?? '';
  $('customer-record-address').value = c?.address ?? '';
  $('customer-record-opening').disabled = !!c?.openingPayments.length;
  $('customer-record-opening').value = c ? (c.openingPaise/100).toFixed(2) : '';
  $('customer-record-limit').value = c?.creditLimitPaise===undefined ? '' : (c.creditLimitPaise/100).toFixed(2);
  $('customer-record-aliases').value = c?.aliases?.join(', ') ?? '';
  message('customer-record-error','');
  $('customer-edit-dialog').showModal();
}

async function saveCustomerForm(event) {
  event.preventDefault();
  const submit = $('save-customer-record');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const next = clone(state);
    const old = customerById(editingCustomerId,next);
    const name = $('customer-record-name').value.trim();
    const phoneInput = $('customer-record-phone').value.trim();
    const phone = phoneInput ? normalizeCustomerPhone(phoneInput) : null;
    const address = $('customer-record-address').value.trim();
    const limit = $('customer-record-limit').value.trim();
    const aliases = [...new Set($('customer-record-aliases').value.split(',').map(value=>value.trim()).filter(Boolean))];
    assert(str(name,80),'Enter a customer name.');
    assert(!phoneInput || phone,'Enter a valid phone number.');
    if (customerPickerMode==='billing' && !old) assert(phone && address,'Enter a valid phone number and an address.');
    assert(!phone || !next.customers?.some(customer=>customer.id!==old?.id && customer.phone===phone),
      'A customer with this phone number already exists. Choose the existing customer.');
    const c = {
      id:old?.id ?? uid(),name,createdAtISO:old?.createdAtISO ?? now(),openingPayments:old?.openingPayments ?? [],
      openingPaise:old?.openingPayments.length ? old.openingPaise : paise($('customer-record-opening').value || '0',true),
      ...(phone?{phone}:{}), ...(address?{address}:{}), ...(aliases.length?{aliases}:{}),
      ...(limit?{creditLimitPaise:paise(limit,true)}:{}),
    };
    if (old) next.customers[next.customers.indexOf(old)] = c;
    else (next.customers ??= []).push(c);
    const linked = linkLegacyCustomer(next,c);
    await commit(next);
    $('customer-edit-dialog').close();
    renderAll();
    if (customerPickerMode==='billing') chooseBillingCustomer(c.id);
    else renderCustomerPicker();
    toast(linked?`Customer saved. Linked ${linked} older bill${linked===1?'':'s'}.`:'Customer saved.');
  } catch (error) {
    message('customer-record-error',error.message);
  } finally {
    submit.disabled = false;
  }
}

function openAccountPayment(id) {
  const customer = customerById(id);
  const balance = customerBalance(id);
  if (!customer || balance<=0) return;
  receivingCustomerId = id;
  $('account-payment-balance').textContent = `${customer.name} · ${money(balance)} due`;
  $('account-payment-amount').value = '';
  $('account-payment-amount').max = (balance/100).toFixed(2);
  $('account-payment-mode').value = cashDay(state,dayKey())?.closed?'upi':'cash';
  message('account-payment-error','');
  $('account-payment-dialog').showModal();
}

async function saveAccountPayment(event) {
  event.preventDefault();
  try {
    const mode = $('account-payment-mode').value, timestamp = now();
    if (mode==='cash') requireOpenCashDay(dayKey(timestamp));
    const next = clone(state);
    applyCustomerPayment(next,receivingCustomerId,paise($('account-payment-amount').value),mode,timestamp,uid());
    await commit(next);
    $('account-payment-dialog').close();
    renderAll();
    if ($('customer-dialog').open) renderCustomerPicker();
    toast('Payment applied to the oldest balances.');
  } catch (error) {
    message('account-payment-error',error.message);
  }
}

function customerStatement(id) {
  const c = customerById(id);
  const rows = [], payments = new Map();
  if (c.openingPaise) rows.push({date:c.createdAtISO,description:'Opening khata balance',amount:c.openingPaise});
  const addPayment = (entry,key)=>{
    const id = entry.paymentId ?? key;
    const existing = payments.get(id);
    if (existing) existing.amount += entry.amountPaise;
    else payments.set(id,{date:entry.createdAtISO,description:`Payment received · ${paymentLabels[entry.mode]}`,amount:entry.amountPaise});
  };
  c.openingPayments.forEach((entry,i)=>addPayment(entry,'opening:'+i));
  for (const [index,sale] of state.sales.entries()) {
    if (sale.customerId!==id) continue;
    const bill = billNumber(index,sale);
    const items = sale.items.map(item=>`${item.nameSnapshot} (${showQty(item.quantityBase,item.unitSnapshot)})`).join(', ');
    rows.push({date:sale.createdAtISO,description:`Bill ${bill} · ${paymentLabels[sale.paymentMode] ?? 'Unrecorded'} · ${items}`,amount:sale.totalPaise});
    if (sale.reversal) rows.push({date:sale.reversal.createdAtISO,description:`${reversalLabels[sale.reversal.kind]} bill ${bill}`,amount:-sale.totalPaise});
    for (const entry of sale.returns ?? []) {
      const items = entry.items.map(line=>{
        const item = sale.items.find(item=>item.sku===line.sku);
        return `${item.nameSnapshot} (${showQty(line.quantityBase,item.unitSnapshot)})`;
      }).join(', ');
      rows.push({date:entry.createdAtISO,description:`Return on bill ${bill} · ${items}`,
        amount:-sum(entry.items,item=>item.amountPaise)});
    }
    (sale.udhaarPayments ?? []).forEach((entry,i)=>addPayment(entry,sale.id+':'+i));
  }
  return [...rows,...payments.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
}

function openCustomerStatement(id) {
  const c = customerById(id);
  if (!c) return;
  statementCustomerId = id;
  $('customer-statement-title').textContent = `${c.name} · Statement`;
  $('customer-statement-balance').textContent = `${money(customerBalance(id))} outstanding`;
  const rows = customerStatement(id);
  $('customer-statement-table').innerHTML = rows.length ? `<table><thead><tr><th>Date (IST)</th><th>Activity</th><th class="table-num">Amount</th></tr></thead>
    <tbody>${rows.map(row=>`<tr><td>${esc(displayDate(row.date))}</td><td class="statement-description">${esc(row.description)}</td><td class="table-num">${esc(money(row.amount))}</td></tr>`).join('')}</tbody></table>`
    : '<div class="empty">No activity for this customer.</div>';
  $('customer-statement-dialog').showModal();
}

function whatsAppDraft(text, phone) {
  const recipient = validPhone(phone) ? phone.slice(1) : '';
  window.open(`https://wa.me/${recipient}?text=${encodeURIComponent(text)}`,'_blank','noopener,noreferrer');
}

function openDebtorPayment(key) {
  if (customerById(key)) openAccountPayment(key);
  else openUdhaarPayment(null, key);
}

function openBillPayment(saleId) {
  const sale = state.sales.find(entry => entry.id === saleId);
  if (sale?.customerId) openAccountPayment(sale.customerId);
  else if (sale) openUdhaarPayment(saleId);
}

function bindCustomers() {
  $('sample-debtors').addEventListener('toggle',showSampleDebtors);
  $('remind-form').addEventListener('submit', sendReminder);
  $('udhaar-bill').addEventListener('change', updateUdhaarPayment);
  $('udhaar-form').addEventListener('submit', saveUdhaarPayment);
  $('customer-search').addEventListener('input',renderCustomerPicker);
  $('new-customer').addEventListener('click',()=>openCustomerForm());
  $('udhaar-existing-customer').addEventListener('click',()=>openCustomers('billing'));
  $('udhaar-add-customer').addEventListener('click',()=>{
    if (storeRole!=='owner' || $('payment-mode').value!=='udhaar') return;
    customerPickerMode = 'billing';
    reviewAfterCustomer = false;
    openCustomerForm();
  });
  $('customer-form').addEventListener('submit',saveCustomerForm);
  $('account-payment-form').addEventListener('submit',saveAccountPayment);
  $('billing-walk-in').addEventListener('click',()=>chooseBillingCustomer(''));
  $('customer-checkout-walk-in').addEventListener('click',()=>chooseBillingCustomer(''));
  $('legacy-payments').addEventListener('click',()=>openUdhaarPayment(null,null,true));
  $('customer-results').addEventListener('click',event=>{
    const button = event.target.closest('button');
    if (!button) return;
    const {chooseCustomer,payCustomer,statementCustomer,editCustomer} = button.dataset;
    if (chooseCustomer) chooseBillingCustomer(chooseCustomer);
    if (payCustomer) openAccountPayment(payCustomer);
    if (statementCustomer) openCustomerStatement(statementCustomer);
    if (editCustomer) openCustomerForm(editCustomer);
  });
  $('customer-statement-download').addEventListener('click',()=>{
    const rows = customerStatement(statementCustomerId).map(row=>[displayDate(row.date),row.description,row.amount/100]);
    download(csv([['Date (IST)','Activity','Amount INR'],...rows,['','Outstanding',customerBalance(statementCustomerId)/100]]),
      `kirana-customer-statement-${dayKey()}.csv`,'text/csv;charset=utf-8');
  });
  $('customer-statement-share').addEventListener('click',()=>{
    const c = customerById(statementCustomerId);
    const lines = customerStatement(c.id).map(row=>`${displayDate(row.date)} · ${row.description} · ${money(row.amount)}`);
    whatsAppDraft([`${state.settings.storeName} · Statement for ${c.name}`,...lines,
      `Outstanding: ${money(customerBalance(c.id))}`].join('\n'),c.phone);
  });
}
