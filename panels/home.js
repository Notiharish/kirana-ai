'use strict';

function startOfThisWeek() {
  const weekday = new Date(dayKey() + 'T00:00:00Z').getUTCDay();
  return prevDay((weekday + 6) % 7);
}

function filterSales(period, includeReversed = false) {
  const today = dayKey(), yesterday = prevDay(1), recent = prevDay(6), monday = startOfThisWeek();
  return state.sales.filter(sale => {
    if (!includeReversed && !saleIsActive(sale)) return false;
    const date = dayKey(sale.createdAtISO);
    return period === 'all' || (period === 'today' && date === today) ||
      (period === 'yesterday' && date === yesterday) || (period === 'week' && date >= recent && date <= today) ||
      (period === 'this-week' && date >= monday && date <= today) ||
      (period === 'month' && date.slice(0,7) === today.slice(0,7) && date <= today);
  }).sort((a,b) => b.createdAtISO.localeCompare(a.createdAtISO));
}

function salesStats(sales) {
  const revenue = sum(sales,saleRevenue), cost = sum(sales,saleCost);
  return {revenue,cost,profit:revenue-cost,margin:revenue?((revenue-cost)/revenue*100).toFixed(1)+'%':'—',count:sales.length};
}

let homePeriod = 'today', homeProfitVisible = false, homeChartDay = '';
let homeRecognition = null;
const homePeriodLabels = {today:'Today', yesterday:'Yesterday', 'this-week':'This week'};

function cashDay(store, day) {
  return store.cashDays?.find(entry=>entry.day===day);
}

function requireOpenCashDay(day) {
  assert(!cashDay(state,day)?.closed, 'Cash is closed for that day.');
}

function cashSummary(day) {
  const record = cashDay(state,day);
  const openingPaise = record?.openingPaise ?? 0;
  const expenses = record?.expenses ?? [];
  if (record?.closed) return {openingPaise, expenses, ...record.closed};
  const {cashSalesPaise,collectionsPaise} = cashReceipts(state.sales,[day],state.customers).get(day);
  const expensesPaise = sum(expenses,expense=>expense.mode==='cash'?expense.amountPaise:0);
  const expectedPaise = openingPaise + cashSalesPaise + collectionsPaise - expensesPaise;
  return {openingPaise,cashSalesPaise,collectionsPaise,expensesPaise,expectedPaise,expenses};
}

function renderCashSummary() {
  const today = dayKey();
  const record = cashDay(state,today);
  const totals = cashSummary(today);
  const rows = [
    ['Opening cash',record?.openingPaise === undefined ? 'Not set' : money(totals.openingPaise)],
    ['Cash sales',money(totals.cashSalesPaise)],
    ['Cash Udhaar collections',money(totals.collectionsPaise)],
    ['Cash expenses',money(totals.expensesPaise)],
    ['Expected cash in hand',money(totals.expectedPaise)],
  ];
  if (record?.closed) rows.push(
    ['Counted cash',money(totals.countedPaise)],
    ['Difference',money(totals.countedPaise-totals.expectedPaise)],
  );
  $('cash-status').textContent = record?.closed ? 'Closed · ' + displayDate(record.closed.createdAtISO) : 'Open · India Standard Time';
  $('close-day').hidden = !!record?.closed;
  const opening = $('edit-opening-cash');
  opening.hidden = !!record?.closed;
  opening.textContent = record?.openingPaise === undefined ? 'Set opening cash' : 'Edit opening cash';
  $('cash-summary').innerHTML = `<dl class="cash-summary-list">${rows.map(([label,value])=>
    `<div><dt>${esc(label)}</dt><dd class="mono">${esc(value)}</dd></div>`).join('')}</dl>
    ${totals.expenses.length?`<details class="cash-expenses"><summary>Recorded expenses (${totals.expenses.length})</summary>
    <ul>${totals.expenses.map(expense=>`<li>${esc(expense.description)} · ${esc(paymentLabels[expense.mode])} · ${esc(money(expense.amountPaise))}</li>`).join('')}</ul></details>`:''}`;
}

let cashOperation = null;
let cashOperationDay = '';

function openCashOperation(operation) {
  const today = dayKey();
  const record = cashDay(state,today);
  if (operation !== 'expense' && record?.closed) return;
  cashOperation = operation;
  cashOperationDay = today;
  const expense = operation === 'expense';
  const close = operation === 'close';
  const totals = cashSummary(today);
  $('cash-dialog-title').textContent = expense ? 'Add expense' : close ? 'Close day' : 'Opening cash';
  $('cash-amount-label').textContent = close ? 'Counted cash (₹)' : 'Amount (₹)';
  $('cash-amount').min = expense ? '0.01' : '0';
  $('cash-amount').value = operation === 'opening' && record?.openingPaise !== undefined
    ? (record.openingPaise/100).toFixed(2) : '';
  $('expense-fields').hidden = !expense;
  $('expense-description').value = '';
  $('expense-description').required = expense;
  $('expense-mode').value = record?.closed ? 'upi' : 'cash';
  $('save-cash').textContent = close ? 'Confirm cash closing' : 'Save';
  message('cash-dialog-detail',close
    ? `Expected ${money(totals.expectedPaise)}. ${record?.openingPaise===undefined?'Opening cash will be recorded as ₹0. ':''}Cash entries for today will be locked.`
    : expense && record?.closed ? 'Today’s cash is closed. You can still record a UPI expense.' : '');
  message('cash-error','');
  $('cash-dialog').showModal();
}

async function saveCashOperation(event) {
  event.preventDefault();
  try {
    const timestamp = now();
    const day = dayKey(timestamp);
    assert(day === cashOperationDay, 'The date changed. Reopen this form to record today’s cash.');
    const next = clone(state);
    let record = cashDay(next,day);
    if (!record) {
      record = {day,expenses:[]};
      (next.cashDays ??= []).push(record);
    }
    const expense = cashOperation === 'expense';
    const amountPaise = paise($('cash-amount').value,!expense);
    if (expense) {
      const description = $('expense-description').value.trim();
      const mode = $('expense-mode').value;
      assert(str(description,120), 'Enter an expense description.');
      assert(['cash','upi'].includes(mode), 'Choose Cash or UPI.');
      if (mode === 'cash') requireOpenCashDay(day);
      record.expenses.push({id:uid(),description,mode,amountPaise,createdAtISO:timestamp});
    } else {
      requireOpenCashDay(day);
      if (cashOperation === 'opening') {
        record.openingPaise = amountPaise;
      } else {
        assert(cashOperation === 'close', 'Choose a cash action.');
        const totals = cashSummary(day);
        record.openingPaise = totals.openingPaise;
        record.closed = {createdAtISO:timestamp,cashSalesPaise:totals.cashSalesPaise,
          collectionsPaise:totals.collectionsPaise,expensesPaise:totals.expensesPaise,
          expectedPaise:totals.expectedPaise,countedPaise:amountPaise};
      }
    }
    await commit(next);
    $('cash-dialog').close();
    renderAll();
    toast(expense?'Expense recorded.':cashOperation==='close'?'Cash day closed.':'Opening cash saved.');
  } catch (error) {
    message('cash-error',error.message);
  }
}

function renderStoreAlerts() {
  const today = dayKey();
  const expiring = expiryAlerts();
  const expired = expiring.filter(p=>p.expiryDay<today).length;
  const badStock = state.products.some(p=>p.stockBase<0) ||
    /invalid stock|stock negative without approval|stock.*(does not reconcile|invalid balance|unknown sku)|sale or reversal.*movement/i.test(storageMessage);
  const manualBackup = state.settings.lastBackupAtISO ? dayKey(state.settings.lastBackupAtISO) : '';
  const lastBackup = [manualBackup,automaticBackupDay].sort().at(-1);
  const backupAge = lastBackup ? Math.max(0,daysBetween(lastBackup,today)) : null;
  const backup = backupAge === null ? 'No backup recorded'
    : backupAge === 0 ? 'Last backup today' : `Last backup ${backupAge} day${backupAge===1?'':'s'} ago`;
  $('home-alerts').innerHTML = `<div class="store-alert${expiring.length?' alert-attention':''}">
    <span>${expiring.length ? `${expiring.length-expired} expiring within 7 days · ${expired} expired` : 'No upcoming expiries recorded'}</span>
    ${expiring.length?'<button class="link-btn" type="button" data-action="expiry-stock">Review</button>':''}
    </div><div class="store-alert${badStock?' alert-attention':''}">
    <span>${badStock?'Negative or mismatched stock detected':storageOK?'Stock records match':'Stock check unavailable'}</span>
    ${badStock?'<button class="link-btn" type="button" data-go="settings">Review backup</button>':''}
    </div><div class="store-alert${backupAge===null||backupAge>=7?' alert-attention':''}">
    <span>${esc(backup)}</span><button class="link-btn" type="button" data-action="export-backup">Back up now</button>
    </div>`;
}

function renderHomeMetrics(lowCount = lowStockProducts().length) {
  const sales = filterSales(homePeriod);
  const totals = salesStats(sales);
  const split = {cash:0, upi:0, udhaar:0, unrecorded:0};
  for (const sale of sales) {
    const key = sale.paymentMode ?? 'unrecorded';
    split[key] += saleRevenue(sale);
  }
  const outstanding = sum(state.sales,udhaarBalance)+sum(state.customers??[],openingDue);
  const paymentRows = [
    ...Object.entries(paymentLabels),
    ...(sales.some(sale => sale.paymentMode === undefined) ? [['unrecorded','Unrecorded']] : []),
  ];
  for (const button of qa('[data-home-period]')) {
    button.setAttribute('aria-pressed', String(button.dataset.homePeriod === homePeriod));
  }
  $('home-metrics').innerHTML = metric('Sales',money(totals.revenue),`${totals.count} bill${totals.count===1?'':'s'}`,true)
    + metric('Average bill value',totals.count ? money(Math.round(totals.revenue/totals.count)) : '—')
    + metric('Total udhaar outstanding',money(outstanding),'All time',true)
    + metric('Low-stock items',lowCount,'Current inventory')
    + `<div class="card metric"><span class="label">Gross profit</span>
      <button class="link-btn profit-toggle" id="toggle-home-profit" type="button" aria-pressed="${homeProfitVisible}">${eyeIcon} ${homeProfitVisible?'Hide':'Show'} profit</button>
      ${homeProfitVisible?`<span class="number mono accent">${esc(money(totals.profit))}</span><small>Margin ${esc(totals.margin)}</small>`:''}</div>`
    + `<div class="card metric"><span class="label">Payment split · ${homePeriodLabels[homePeriod]}</span>
      <dl class="home-payment-split">${paymentRows.map(([mode,label])=>
        `<div><dt>${esc(label)}</dt><dd class="mono">${esc(money(split[mode]))}</dd></div>`).join('')}</dl></div>`;
}

const chartWeekday = new Intl.DateTimeFormat('en-IN',{timeZone:ZONE,weekday:'short'});
const chartDate = new Intl.DateTimeFormat('en-IN',{timeZone:ZONE,weekday:'short',day:'numeric',month:'short'});

function selectChartBar(day) {
  const buttons = qa('[data-chart-day]');
  const selected = buttons.find(button => button.dataset.chartDay === day);
  if (!selected) return;
  homeChartDay = day;
  buttons.forEach(button=>button.setAttribute('aria-pressed', String(button === selected)));
  $('chart-value').textContent = `${chartDate.format(new Date(day+'T12:00:00+05:30'))} · ${money(Number(selected.dataset.chartValue))}`;
}

function renderHomeChart() {
  const today = dayKey(), lastWeek = prevDay(7);
  const totals = new Map();
  for (const sale of state.sales) {
    if (!saleIsActive(sale)) continue;
    const day = dayKey(sale.createdAtISO);
    if (day >= lastWeek && day <= today) totals.set(day,(totals.get(day) ?? 0) + saleRevenue(sale));
  }
  const values = Array.from({length:7},(_,i)=>{
    const day = prevDay(6-i);
    return {day, weekday:chartWeekday.format(new Date(day+'T12:00:00+05:30')), value:totals.get(day) ?? 0};
  });
  const max = Math.max(1,...values.map(v=>v.value));
  const previous = totals.get(lastWeek) ?? 0;
  const diff = (totals.get(today) ?? 0) - previous;
  $('home-chart').innerHTML = `<div class="chart" role="group" aria-label="Daily sales bars">${values.map(v=>
    `<button class="barcol${v.day===today?' bar-today':''}" type="button" data-chart-day="${v.day}" data-chart-value="${v.value}" aria-label="${esc(v.weekday+' '+v.day+', '+money(v.value))}" aria-pressed="false">
      <span class="bartrack"><span class="barfill" style="height:${v.value/max*100}%"></span></span>
      <small>${v.day===today?'Today':v.weekday}</small></button>`).join('')}</div>
    <p id="chart-value" class="chart-value" role="status"></p>
    <p class="chart-comparison">Same day last week <strong>${esc(money(previous))}</strong> · ${diff>0?'+':''}${esc(money(diff))} today</p>`;
  selectChartBar(values.some(value=>value.day===homeChartDay) ? homeChartDay : today);
}

function renderTopItems() {
  const items = new Map();
  for (const sale of filterSales('this-week')) {
    for (const item of netSaleItems(sale)) {
      const key = JSON.stringify([item.sku,item.unitSnapshot]);
      const row = items.get(key) ?? {name:item.nameSnapshot,unit:item.unitSnapshot,quantity:0};
      row.quantity += item.quantityBase;
      items.set(key,row);
    }
  }
  const top = [...items.values()].sort((a,b)=>
    b.quantity/unitScale(b.unit)-a.quantity/unitScale(a.unit) || a.name.localeCompare(b.name)).slice(0,5);
  $('home-top-items').innerHTML = top.length ? top.map(item=>
    `<div class="itemrow"><strong>${esc(item.name)}</strong><span class="mono no-wrap">${esc(showQty(item.quantity,item.unit))}</span></div>`).join('')
    : '<div class="empty">No items sold this week.</div>';
}

function renderHomeLowStock(low) {
  $('home-low').innerHTML = low.length ? low.slice(0,5).map(p=>`<div class="itemrow">
    <div><strong>${esc(p.name)}</strong><small>${esc(showQty(p.stockBase,p.unit))} left</small></div>
    <button class="btn compact" type="button" data-restock="${esc(p.sku)}" aria-label="Restock ${esc(p.name)}">Restock</button>
    </div>`).join('') : '<div class="empty">All active products are above their low-stock thresholds.</div>';
  const share = $('share-reorder');
  share.hidden = low.length === 0;
  if (share.hidden) {
    share.removeAttribute('href');
    return;
  }
  const reorder = [
    `Reorder request from ${state.settings.storeName}`,
    '',
    ...low.map(p=>`• ${p.name} (${p.sku}) — ${showQty(p.stockBase,p.unit)} left, reorder threshold ${showQty(p.lowStockBase,p.unit)}`),
    '',
    'Please confirm availability and prices.',
  ].join('\n');
  share.href = 'https://wa.me/?text=' + encodeURIComponent(reorder);
}

function renderHome() {
  const low = lowStockProducts();
  $('today-label').textContent = new Intl.DateTimeFormat('en-IN',{timeZone:ZONE,weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date());
  $('home-title').textContent = state.settings.storeName === 'Kirana AI' ? 'Your store, at a glance.' : `${state.settings.storeName}, at a glance.`;
  renderStoreAlerts();
  renderHomeMetrics(low.length);
  renderDebtors();
  renderCashSummary();
  renderHomeChart();
  renderTopItems();
  renderHomeLowStock(low);
  $('recent-sales').innerHTML = renderSalesTable(filterSales('all',true).slice(0,5),false);
}

function finishHomeListening(status) {
  homeRecognition = null;
  $('home-mic').disabled = false;
  $('home-mic').setAttribute('aria-pressed','false');
  $('home-mic-label').textContent = 'Start listening';
  $('voice-language').disabled = false;
  $('voice-status').textContent = status;
}

function toggleHomeListening() {
  if (homeRecognition) {
    $('home-mic').disabled = true;
    $('voice-status').textContent = 'Finishing the order…';
    homeRecognition.stop();
    return;
  }
  const Recognition = window.kiranaRecognition?.() ?? window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Recognition) {
    finishHomeListening('Microphone dictation is unavailable in this browser. Open New bill to type or use Wispr Flow.');
    return;
  }
  window.kiranaStopSpeaking();
  const recognition = new Recognition();
  let transcript = '';
  recognition.lang = $('voice-language').value;
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.onprocessing = ()=>$('voice-status').textContent = 'OpenAI is transcribing the recording…';
  recognition.onresult = event => {
    if (homeRecognition !== recognition) return;
    transcript = Array.from(event.results).filter(result=>result.isFinal).map(result=>result[0].transcript).join(' ').trim();
  };
  recognition.onerror = event => {
    if (homeRecognition !== recognition) return;
    const status = event.error === 'openai-unavailable' ? 'OpenAI transcription was unavailable. Tap the mic for browser dictation or open New bill to type.'
      : event.error === 'not-allowed' || event.error === 'service-not-allowed'
      ? 'Microphone access is unavailable. Check browser permissions or open New bill to type or use Wispr Flow.'
      : 'Could not hear the order. Try again or open New bill to type or use Wispr Flow.';
    finishHomeListening(status);
  };
  recognition.onend = () => {
    if (homeRecognition !== recognition) return;
    if (!transcript) {
      finishHomeListening('No order was captured. Try again or open New bill.');
      return;
    }
    finishHomeListening('Choose a language and use the mic to start a bill.');
    if ((cart.length || $('order-input').value.trim()) && !confirm('Replace the current draft with the dictated order?')) return;
    clearDraft(true);
    $('billing-voice-language').value = recognition.lang;
    syncBillingTranscriptLanguage();
    $('order-input').value = transcript;
    nav('billing');
    buildBill(true);
    $('order-input').focus();
  };
  homeRecognition = recognition;
  $('home-mic').setAttribute('aria-pressed','true');
  $('home-mic-label').textContent = 'Stop listening';
  $('voice-language').disabled = true;
  $('voice-status').textContent = recognition.provider==='openai' ? 'Listening… this recording will be sent to OpenAI for transcription.'
    : 'Listening… Say the product names and quantities.';
  try {
    recognition.start();
  } catch {
    finishHomeListening('Could not start the microphone. Try again or open New bill to type.');
  }
}

function bindHome() {
  $('cash-form').addEventListener('submit', saveCashOperation);
  for (const button of qa('[data-home-period]')) {
    button.addEventListener('click', () => {
      homePeriod = button.dataset.homePeriod;
      homeProfitVisible = false;
      renderHomeMetrics();
    });
  }
  $('home-metrics').addEventListener('click', event => {
    if (!event.target.closest('#toggle-home-profit')) return;
    homeProfitVisible = !homeProfitVisible;
    renderHomeMetrics();
    $('toggle-home-profit').focus();
  });
  $('home-chart').addEventListener('click', event => {
    const bar = event.target.closest('[data-chart-day]');
    if (bar) selectChartBar(bar.dataset.chartDay);
  });
  $('home-mic').addEventListener('click',toggleHomeListening);
}
