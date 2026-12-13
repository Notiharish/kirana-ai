'use strict';
const $=id=>document.getElementById(id), q=s=>document.querySelector(s), qa=s=>[...document.querySelectorAll(s)];

let state;
let revision = null;
let storageOK = false;
let storageMessage = '';
let currentPage = 'dashboard';
let toastTimer;
function setStorage(ok,message=''){storageOK=ok;storageMessage=message;$('storage-dot').classList.toggle('bad',!ok);$('storage-status').textContent=ok?'SQLite database ready':'Storage unavailable / changed';$('global-error').hidden=ok;$('global-error').textContent=message;}
async function apiRequest(url, options) {
  const response = await fetch(url, options);
  const type = response.headers.get('content-type') || '';
  if (!type.startsWith('application/json')) {
    throw Error('Start Kirana AI with npm start and open the URL it prints.');
  }
  const result = await response.json();
  if (!response.ok) {
    const error = Error(result.error || 'Server request failed.');
    error.status = response.status;
    throw error;
  }
  return result;
}

async function databaseRequest(options) {
  try {
    return await apiRequest('/api/state', options);
  } catch (error) {
    if (error.status === 401) location.reload();
    throw error;
  }
}

async function load({demo = false} = {}) {
  try {
    let result = demo ? await apiRequest('/api/counter') : await databaseRequest();
    if (result.state === null) {
      let initial = seed();
      let legacy;
      try { legacy = localStorage.getItem(KEY); } catch {}
      if (legacy !== null && legacy !== undefined) {
        initial = JSON.parse(legacy);
        validateState(initial);
      }
      try {
        await commit(initial);
      } catch (error) {
        result = await databaseRequest();
        if (result.state === null) throw error;
      }
      if (state) return;
    }
    revision = result.revision;
    validateState(result.state);
    state = result.state;
    setStorage(true);
  } catch (error) {
    state = seed();
    setStorage(false, 'Could not load the SQLite database. Check that the server is running, then reload. ' + error.message);
  }
}

let writing = false;
async function commit(next, {replacement} = {}) {
  assert(!writing, 'A database save is already in progress.');
  assert(replacement || storageOK || state === undefined, 'Reload before saving.');
  if (next) validateState(next);
  writing = true;
  const dialog = document.activeElement?.closest('dialog[open]') ?? q('dialog[open]');
  document.body.inert = true;
  if (dialog) dialog.inert = true;
  try {
    const options = {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({revision, state:next, ...replacement}),
    };
    const result = replacement ? await apiRequest('/api/state/replace',options) : await databaseRequest(options);
    revision = result.revision;
    state = replacement ? result.state : next;
    setStorage(true);
  } catch (error) {
    if (!replacement || ![400,403,422,429].includes(error.status)) {
      setStorage(false, 'Could not verify the save. Reload to check the database before trying again. ' + error.message);
    }
    throw error;
  } finally {
    writing = false;
    document.body.inert = false;
    if (dialog) dialog.inert = false;
  }
}
function toast(msg,error=false){clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').classList.toggle('error',error);$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,4300);}
function message(id,msg){const el=$(id);el.hidden=!msg;el.textContent=msg||'';}
function product(sku){return state.products.find(p=>p.sku===sku);}
function isLow(p){return p.active&&p.stockBase<=p.lowStockBase;}

function displayDate(x){return new Intl.DateTimeFormat('en-IN',{timeZone:ZONE,dateStyle:'medium',timeStyle:'short'}).format(new Date(x));}

function metric(label,value,note='',accent=false) {
  return `<div class="card metric"><span class="label">${esc(label)}</span><span class="number mono ${accent?'accent':''}">${esc(value)}</span><small>${esc(note)}</small></div>`;
}

const eyeIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12c2.6-4 6-6 10-6s7.4 2 10 6c-2.6 4-6 6-10 6s-7.4-2-10-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>';

function nav(page) {
  if (storeRole === 'staff' && page !== 'billing') return;
  if (page !== 'reports' && currentPage === 'reports' && reportPrivate) {
    reportPrivate = false;
    renderReports();
  }
  if (page !== 'billing') {
    cancelBillingDictation();
    if (currentPage === 'billing') window.speechSynthesis?.cancel();
    billingProfitVisible = false;
  }
  if (page !== 'dashboard') {
    homeProfitVisible = false;
    if (homeRecognition) {
      const recognition = homeRecognition;
      finishHomeListening('Choose a language and use the mic to start a bill.');
      recognition.abort();
    }
  }
  currentPage = page;
  qa('.page').forEach(x=>x.hidden=x.id!==`page-${page}`);
  qa('.nav button').forEach(b=>{
    b.classList.toggle('active',b.dataset.page===page);
    if(b.dataset.page===page)b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
  $('top-page').textContent={dashboard:'Home',billing:'Billing',inventory:'Inventory',reports:'Reports',settings:'Settings'}[page];
  window.scrollTo(0,0);
  renderAll();
  if (page === 'settings') {
    refreshSettingsAccount();
    refreshStaffAccounts();
  }
}

function billNumber(index, sale = state.sales[index]) {
  return '#' + String(sale?.billNo ?? index+1).padStart(6,'0');
}

function currentBillNumber(sale) {
  return billNumber(state.sales.findIndex(entry=>entry.id===sale.id));
}

function renderSalesTable(sales, detail = true, expandable = false, billNumbers) {
  if (!sales.length) return '<div class="empty">No transactions for this period.</div>';
  const bills = billNumbers ?? new Map(state.sales.map((sale,index)=>[sale.id,billNumber(index)]));
  return `<div class="table-wrap"><table aria-label="Sales transactions">
    <thead><tr><th scope="col">Bill</th><th scope="col">Customer</th><th scope="col">Date / time</th>
    <th scope="col">Payment</th><th scope="col" class="table-num">Total</th>
    ${detail?'<th scope="col" class="table-num">Cost</th><th scope="col" class="table-num">Gross profit</th>':''}
    <th scope="col">Actions</th></tr></thead>
    <tbody>${sales.map(sale=>{
      const number = bills.get(sale.id);
      const reversal = sale.reversal;
      const active = saleIsActive(sale);
      const returnStatus = reversal ? reversalLabels[reversal.kind] : sale.returns?.length ? (active?'Partial return':'Returned') : '';
      const due = udhaarBalance(sale);
      const expanded = expandable && reportExpanded.has(sale.id);
      const detailsId = 'report-bill-' + number.slice(1);
      return `<tr><td><strong>${number}</strong>${returnStatus?`<div class="sku">${esc(returnStatus)}</div>`:''}</td>
        <td class="transaction-customer">${esc(sale.customerName ?? (sale.paymentMode ? 'Walk-in' : '—'))}</td>
        <td>${esc(displayDate(sale.createdAtISO))}</td>
        <td><span class="tag ${sale.paymentMode==='udhaar'?'warn':sale.paymentMode?'':'gray'}">${esc(paymentLabels[sale.paymentMode] ?? 'Unrecorded')}</span>
        ${sale.paymentMode==='udhaar'&&!reversal?`<div class="sku">${due?esc(money(due))+' due':'Paid'}</div>`:''}</td>
        <td class="table-num${reversal?' reversed-total':''}">${esc(money(reversal?sale.totalPaise:saleRevenue(sale)))}</td>
        ${detail?`<td class="table-num">${reversal?'—':esc(money(saleCost(sale)))}</td><td class="table-num">${reversal?'—':esc(money(saleRevenue(sale)-saleCost(sale)))}</td>`:''}
        <td><div class="actions transaction-actions">
          ${expandable?`<button class="btn compact" type="button" data-report-expand="${esc(sale.id)}" aria-controls="${detailsId}" aria-expanded="${expanded}">${expanded?'Hide items':'Show items'}</button>`:''}
          <button class="btn compact" data-receipt="${esc(sale.id)}" aria-label="Receipt for bill ${number}">Receipt</button>
          ${due?`<button class="btn compact" data-collect="${esc(sale.id)}" aria-label="Record payment for bill ${number}">Record payment</button>`:''}
          ${!active?'':`<button class="btn compact" data-reverse="${esc(sale.id)}" aria-label="Void or return bill ${number}">Void / Return</button>`}
        </div></td></tr>
        ${expandable?`<tr class="report-item-detail" id="${detailsId}" ${expanded?'':'hidden'}>
          <td colspan="${detail?8:6}"><div class="report-detail-items">${sale.items.map(item=>
            `<div><span><strong>${esc(item.nameSnapshot)}</strong> <small>${esc(showQty(item.quantityBase,item.unitSnapshot))} × ${esc(money(item.sellPaiseSnapshot))}</small></span>
              <span class="mono">${esc(money(item.amountPaise))}</span></div>`).join('')}</div></td></tr>`:''}`;
    }).join('')}</tbody></table></div>`;
}

function renderAll() {
  renderHome();
  renderInventory();
  if (currentPage === 'reports') renderReports();
  renderManual();
  renderCart();
  if (currentPage === 'settings') renderSettings();
}

function download(content,filename,type){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function csvCell(v){let s=String(v??'');if(/^[=+@-]/.test(s)&&typeof v==='string')s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function csv(rows){return '\uFEFF'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n');}

function bind() {
  bindHome();
  bindBilling();
  bindInventory();
  bindCustomers();
  bindReports();
  bindSettings();
  bindSecurity();

  const actions = new Map([
    ['toggle-sidebar', () => {
      const collapsed = $('workspace').classList.toggle('sidebar-collapsed');
      const toggle = $('toggle-sidebar');
      const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
      toggle.setAttribute('aria-expanded', String(!collapsed));
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
    }],
    ['start-bill', startNewBill],
    ['scan-barcode', openBarcode],
    ['customers', () => openCustomers(currentPage === 'billing' ? 'billing' : 'manage')],
    ['payment-received', () => openCustomers('pay')],
    ['add-expense', () => openCashOperation('expense')],
    ['opening-cash', () => openCashOperation('opening')],
    ['close-day', () => openCashOperation('close')],
    ['low-stock', showLowStock],
    ['expiry-stock', showExpiringStock],
    ['quick-restock', () => openRestock()],
    ['add-product', () => openProduct()],
    ['settings-csv', () => { nav('inventory'); openCatalogImport(); }],
    ['export-backup', exportBackup],
  ]);
  const rowActions = {
    remind: openReminder,
    debtorPayment: openDebtorPayment,
    collect: openBillPayment,
    reverse: openReversal,
    receipt: openReceiptById,
    edit: openProduct,
    restock: openRestock,
    duplicateProduct,
  };

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    const page = data.page || data.go;
    if (page) return nav(page);
    if (data.close) return $(data.close).close();
    if (actions.has(data.action)) return actions.get(data.action)();
    for (const [name, run] of Object.entries(rowActions)) {
      if (data[name]) return run(data[name]);
    }
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = require('./store-model.js');
} else {
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
  start();
}
