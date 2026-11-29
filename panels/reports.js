'use strict';

const reportUnits = ['kg','L','pcs'];
const reportPageSize = 20;
let reportPrivate = false;
let reportHistoryPage = 1;
let reportBreakdownPage = 1;
let reportStockFilter = 'low';
let reportRangeCache;
const reportExpanded = new Set();

function reportMonth(day, offset = 0) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0,10);
}

function reportWeek(day) {
  const weekday = new Date(day + 'T00:00:00Z').getUTCDay();
  return shiftDay(day,-((weekday+6)%7));
}

function getReportRange(period, dates = {}) {
  const today = dayKey();
  switch (period) {
    case 'yesterday': {
      const yesterday = shiftDay(today,-1);
      return {from:yesterday,to:yesterday};
    }
    case 'week': return {from:shiftDay(today,-6),to:today};
    case 'last30': return {from:shiftDay(today,-29),to:today};
    case 'month': return {from:reportMonth(today),to:today};
    case 'last-month': return {from:reportMonth(today,-1),to:shiftDay(reportMonth(today),-1)};
    case 'all': return {from:null,to:today};
    case 'custom':
      return validStoreDay(dates.from) && validStoreDay(dates.to) && dates.from<=dates.to ? dates : null;
    default: return {from:today,to:today};
  }
}

function previousReportRange(range, period) {
  if (!range?.from) return null;
  if (period === 'month' || period === 'last-month') {
    const from = reportMonth(range.from,-1);
    const end = shiftDay(range.from,-1);
    return {from,to:period==='last-month' ? end : [end,shiftDay(from,daysBetween(range.from,range.to))].sort()[0]};
  }
  const to = shiftDay(range.from,-1);
  const from = shiftDay(to,-daysBetween(range.from,range.to));
  return validStoreDay(from) && validStoreDay(to) ? {from,to} : null;
}

function reportRangeText(range) {
  if (!range.from) return 'All time';
  return range.from===range.to ? range.from : `${range.from} to ${range.to}`;
}

function selectedReportRange() {
  return getReportRange($('report-period').value,{from:$('report-from').value,to:$('report-to').value});
}

function reportGroup(label, extra = {}) {
  return {label,revenue:0,cost:0,count:0,quantities:{kg:0,L:0,pcs:0},...extra};
}

function trackReportGroup(groups, key, factory) {
  if (!groups.has(key)) groups.set(key,factory());
  return groups.get(key);
}

function addReportLine(group, item) {
  group.revenue += item.amountPaise;
  group.cost += item.costPaise;
  group.quantities[item.unitSnapshot] += item.quantityBase;
}

function summarizeReport(range) {
  const {from,to} = range;
  const cached = reportRangeCache;
  if (cached?.store !== state || cached.today !== dayKey()) reportRangeCache = {store:state,today:dayKey(),ranges:new Map()};
  const key = from + ':' + to;
  if (reportRangeCache.ranges.has(key)) return reportRangeCache.ranges.get(key);
  const totals = reportGroup('Total');
  const days = new Map(), products = new Map(), categories = new Map(), customers = new Map(), payments = new Map();
  const recorded = [], active = [];
  const billNumbers = new Map();
  const catalog = new Map(state.products.map(p=>[p.sku,p]));
  const customerNames = new Map((state.customers ?? []).map(c=>[c.id,c.name]));
  let excluded = 0, firstDay = null;
  for (const [index,sale] of state.sales.entries()) {
    const date = dayKey(sale.createdAtISO);
    if ((from && date<from) || date>to) continue;
    recorded.push(sale);
    billNumbers.set(sale.id,billNumber(index,sale));
    if (!saleIsActive(sale)) {
      excluded++;
      continue;
    }
    active.push(sale);
    firstDay = !firstDay || date < firstDay ? date : firstDay;
    const customer = sale.customerName ? debtorKey(sale) : '';
    const payment = sale.paymentMode ?? '';
    const daily = trackReportGroup(days,date,()=>reportGroup(date));
    const buyers = trackReportGroup(customers,customer,()=>reportGroup(customerNames.get(sale.customerId) ?? sale.customerName ?? 'Walk-in',{lastPurchase:''}));
    const method = trackReportGroup(payments,payment,()=>reportGroup(paymentLabels[payment] ?? 'Unrecorded'));
    buyers.lastPurchase = date > buyers.lastPurchase ? date : buyers.lastPurchase;
    const billGroups = new Set([totals,daily,buyers,method]);
    for (const item of netSaleItems(sale)) {
      const currentProduct = catalog.get(item.sku);
      const product = trackReportGroup(products,JSON.stringify([item.sku,item.unitSnapshot]),
        ()=>reportGroup(currentProduct?.name ?? item.nameSnapshot,{sku:item.sku,unit:item.unitSnapshot}));
      const category = currentProduct?.category ?? 'Uncategorized';
      const categoryRow = trackReportGroup(categories,category,()=>reportGroup(category));
      for (const group of [totals,daily,buyers,method,product,categoryRow]) {
        addReportLine(group,item);
        billGroups.add(group);
      }
    }
    for (const group of billGroups) group.count++;
  }
  for (const sale of state.sales) {
    if (!sale.customerName || !udhaarBalance(sale)) continue;
    const entry = customers.get(debtorKey(sale));
    if (entry) entry.outstanding = (entry.outstanding ?? 0) + udhaarBalance(sale);
  }
  for (const customer of state.customers ?? []) {
    const entry = customers.get(customer.id);
    if (entry) entry.outstanding = (entry.outstanding ?? 0)+openingDue(customer);
  }
  let best = null;
  for (const day of days.values()) {
    if (!best || day.revenue>best.revenue || (day.revenue===best.revenue && day.label<best.label)) best = day;
  }
  const result = {range,totals,days,products,categories,customers,payments,recorded,active,billNumbers,excluded,firstDay,best};
  if (reportRangeCache.ranges.size >= 2) reportRangeCache.ranges.clear();
  reportRangeCache.ranges.set(key,result);
  return result;
}

function reportMargin(row) {
  return row.revenue ? (row.revenue-row.cost)/row.revenue*100 : null;
}

function reportQuantity(row) {
  return reportUnits.filter(unit=>row.quantities[unit]).map(unit=>showQty(row.quantities[unit],unit)).join(' · ') || '—';
}

function reportDelta(current, previous, format) {
  if (current === null || previous === null) return '<small class="report-delta">No comparison available</small>';
  const change = current - previous;
  return `<small class="report-delta">${change>0?'↑':change<0?'↓':'↔'} ${esc(format(Math.abs(change)))} <span>vs previous period</span></small>`;
}

function reportMetric(label, value, note, delta = '') {
  return `<div class="card metric"><span class="label">${esc(label)}</span><span class="number mono">${esc(value)}</span>
    ${delta}<small>${esc(note)}</small></div>`;
}

function renderReportMetrics(data, previous) {
  const current = data.totals, last = previous?.totals;
  const compare = (a,b,format) => previous ? reportDelta(a,b,format) : '';
  const average = row => row.count ? Math.round(row.revenue/row.count) : null;
  const averageValue = average(current);
  const itemsDelta = previous ? reportUnits.filter(unit=>current.quantities[unit] || last.quantities[unit])
    .map(unit=>reportDelta(current.quantities[unit],last.quantities[unit],amount=>showQty(amount,unit))).join('') ||
      reportDelta(null,null,String) : '';
  const margin = reportMargin(current);
  $('report-metrics').innerHTML = [
    reportMetric('Revenue',money(current.revenue),'Total from confirmed bills after voids and returns.',
      compare(current.revenue,last?.revenue,money)),
    reportMetric('Average bill value',averageValue===null?'—':money(averageValue),'Revenue divided by the number of bills.',
      compare(averageValue,last ? average(last) : null,money)),
    reportMetric('Number of bills',current.count,'Confirmed bills in the selected period.',
      compare(current.count,last?.count,String)),
    reportMetric('Items sold',reportQuantity(current),'Quantities are shown separately for each sale unit.',itemsDelta),
    reportMetric('Best day',data.best ? money(data.best.revenue) : '—',data.best ? `${data.best.label} · highest daily revenue.` : 'Day with the highest revenue.',
      compare(data.best?.revenue ?? null,previous?.best?.revenue ?? null,money)),
    ...(reportPrivate ? [
      reportMetric('Cost of goods sold',money(current.cost),'Sold quantities multiplied by their saved purchase prices.',
        compare(current.cost,last?.cost,money)),
      reportMetric('Gross profit',money(current.revenue-current.cost),'Revenue minus cost of goods sold.',
        compare(current.revenue-current.cost,last ? last.revenue-last.cost : null,money)),
      reportMetric('Gross margin',margin===null?'—':margin.toFixed(1)+'%','Gross profit divided by revenue, as a percentage.',
        compare(margin,last ? reportMargin(last) : null,points=>points.toFixed(1)+' pp')),
    ] : []),
  ].join('');
}

function setReportPoint(button, focus = false) {
  for (const point of qa('#report-trend [data-report-point]')) {
    point.setAttribute('aria-pressed',String(point===button));
    point.tabIndex = point===button ? 0 : -1;
  }
  $('report-trend-detail').textContent = button.dataset.reportDetail;
  message('report-trend-comparison',button.dataset.reportComparison);
  if (focus) button.focus();
}

const reportTickDate = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
const reportFullDate = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const reportHour = new Intl.DateTimeFormat('en-GB',{timeZone:ZONE,hour:'2-digit',hourCycle:'h23'});
const reportAxisAmount = new Intl.NumberFormat('en-IN',{
  style:'currency',currency:'INR',notation:'compact',maximumFractionDigits:1,
});

function reportTrendAxis(points) {
  const amounts = points.flatMap(point=>[point.amount,point.previous?.amount]).filter(Number.isFinite);
  const signed = amounts.some(amount=>amount<0);
  const divisions = signed ? 2 : 4;
  const target = Math.max(...amounts.map(Math.abs),100)/divisions;
  const magnitude = Math.max(1,10**Math.floor(Math.log10(target)));
  const interval = Math.ceil([1,2,2.5,5,10].find(step=>step*magnitude>=target)*magnitude);
  const limit = interval*divisions;
  return {
    height: amount => (limit-amount)/(signed?limit*2:limit),
    ticks:Array.from({length:5},(_,index)=>limit-index*interval),
  };
}

function reportHourBuckets(data, profit) {
  const hours = Array.from({length:24},()=>({amount:0,count:0}));
  let through = data.range.to===dayKey() ? Number(reportHour.format(new Date())) : 23;
  for (const sale of data.active) {
    const hour = Number(reportHour.format(new Date(sale.createdAtISO)));
    const bucket = hours[hour];
    bucket.amount += saleRevenue(sale) - (profit ? saleCost(sale) : 0);
    bucket.count++;
    through = Math.max(through,hour);
  }
  return hours.map((bucket,index)=>({...bucket,amount:index<=through ? bucket.amount : null}));
}

function reportDateBucket(data, from, to, profit) {
  let amount = 0, count = 0;
  const length = daysBetween(from,to)+1;
  for (let offset=0; offset<length; offset++) {
    const row = data.days.get(shiftDay(from,offset));
    if (!row) continue;
    amount += row.revenue - (profit ? row.cost : 0);
    count += row.count;
  }
  const start = new Date(from+'T00:00:00Z');
  const end = new Date(to+'T00:00:00Z');
  const label = from===to ? reportFullDate.format(start) :
    `${reportTickDate.format(start)} – ${reportFullDate.format(end)}`;
  return {amount,count,label,tick:reportTickDate.format(start)};
}

function reportTrendPoints(data, previous, group, profit) {
  if (group==='hour') {
    const comparison = previous ? reportHourBuckets(previous,profit) : [];
    const previousDate = previous && reportTickDate.format(new Date(previous.range.to+'T00:00:00Z'));
    const points = reportHourBuckets(data,profit).map((bucket,index)=>{
      const hour = String(index).padStart(2,'0');
      const label = `${hour}:00–${hour}:59 IST`;
      return {...bucket,label,tick:hour+':00',previous:comparison[index] && {...comparison[index],label:previousDate+' · '+label}};
    });
    return {points:previous ? points : points.filter(point=>point.amount!==null),hidden:0};
  }

  const earliest = data.range.from ?? data.firstDay;
  const weekly = group==='week';
  const end = weekly ? reportWeek(data.range.to) : data.range.to;
  const start = weekly ? reportWeek(earliest) : earliest;
  const step = weekly ? 7 : 1;
  const count = Math.floor(daysBetween(start,end)/step)+1;
  const visible = Math.min(count,weekly?26:31);
  const points = Array.from({length:visible},(_,index)=>{
    const key = shiftDay(end,(index+1-visible)*step);
    const from = key<earliest ? earliest : key;
    const to = shiftDay(key,Math.min(step-1,daysBetween(key,data.range.to)));
    const bucket = reportDateBucket(data,from,to,profit);
    if (!previous) return bucket;
    const first = shiftDay(previous.range.from,daysBetween(earliest,from));
    if (first>previous.range.to) return bucket;
    const alignedEnd = shiftDay(first,Math.min(daysBetween(from,to),daysBetween(first,previous.range.to)));
    const previousBucket = reportDateBucket(previous,first,alignedEnd,profit);
    return {...bucket,previous:previousBucket};
  });
  return {points,hidden:count-visible};
}

function drawReportTrend(canvas, points, axis) {
  const {width,height} = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width*ratio);
  canvas.height = Math.round(height*ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(canvas.width/width,canvas.height/height);
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const pointX = index => (index+.5)*width/points.length;
  const pointY = amount => axis.height(amount)*height;
  const series = (getAmount,color,dash,fill=false) => {
    const values = points.flatMap((point,index)=>{
      const amount = getAmount(point);
      return Number.isFinite(amount) ? [{x:pointX(index),y:pointY(amount)}] : [];
    });
    if (values.length<2) return;
    ctx.beginPath();
    ctx.moveTo(values[0].x,values[0].y);
    for (const point of values.slice(1)) ctx.lineTo(point.x,point.y);
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.stroke();
    if (!fill) return;
    ctx.lineTo(values.at(-1).x,pointY(0));
    ctx.lineTo(values[0].x,pointY(0));
    ctx.closePath();
    ctx.fillStyle = 'rgba(21, 102, 78, .10)';
    ctx.fill();
  };
  series(point=>point.amount,'#15664e',[],true);
  series(point=>point.previous?.amount,'#836449',[5,5]);
}

function reportPointDetails(point) {
  const summary = (bucket, prefix = '') => bucket.amount===null ? `${prefix}${bucket.label} · Upcoming hour` :
    `${prefix}${bucket.label} · ${money(bucket.amount)} · ${bucket.count} bill${bucket.count===1?'':'s'}`;
  return {
    current:summary(point),
    previous:point.previous ? summary(point.previous,'Previous · ') : '',
  };
}

let reportTrendObserver;

function renderReportTrend(data, previous) {
  reportTrendObserver?.disconnect();
  const picker = $('report-trend-group');
  const dailyRange = data.range.from===data.range.to;
  $('report-trend-hour').disabled = !dailyRange;
  if (!dailyRange && picker.value==='hour') picker.value = 'auto';
  const earliest = data.range.from ?? data.firstDay;
  if (!earliest || (!data.days.size && !previous?.days.size)) {
    $('report-trend').innerHTML = '<div class="empty report-trend-empty">No sales in this period.</div>';
    return;
  }
  const group = !picker.value || picker.value==='auto'
    ? dailyRange ? 'hour' : daysBetween(earliest,data.range.to)>=31 ? 'week' : 'day'
    : picker.value;
  const profit = reportPrivate && $('report-trend-measure').value === 'profit';
  const {points,hidden} = reportTrendPoints(data,previous,group,profit);
  const axis = reportTrendAxis(points);
  const active = points.findLastIndex(point=>point.count>0);
  const selected = active>=0 ? active : Math.max(0,points.findLastIndex(point=>point.previous?.count>0));
  const measure = profit ? 'Gross profit' : 'Revenue';
  const grouping = {hour:'Hourly',day:'Daily',week:'Weekly'}[group];
  const total = money(data.totals.revenue-(profit?data.totals.cost:0));
  const details = reportPointDetails(points[selected]);
  const tickCount = Math.min(5,points.length);
  const ticks = new Set(Array.from({length:tickCount},(_,index)=>Math.round(index*(points.length-1)/Math.max(1,tickCount-1))));
  $('report-trend').innerHTML = `<div class="report-trend-top"><p class="report-trend-summary">
      <strong>${esc(total)}</strong><span>${measure} for the selected period</span>
    </p><div class="report-chart-key"><span>${grouping} ${measure.toLowerCase()}${group==='hour'?' · IST':''}</span>
      ${previous?'<span class="report-key-previous">Previous period</span>':''}
    </div></div><div class="report-chart-frame">
    <div class="report-chart-axis" aria-hidden="true">${axis.ticks.map(value=>`<span>${esc(reportAxisAmount.format(value/100))}</span>`).join('')}</div>
    <div class="report-chart" role="group" aria-label="${grouping} ${measure.toLowerCase()}">
      <div class="report-chart-grid" aria-hidden="true">${axis.ticks.map(value=>`<i${value===0?' class="report-zero-line"':''}></i>`).join('')}</div>
      <canvas class="report-chart-canvas" aria-hidden="true"></canvas>
      ${points.map((point,index)=>{
        const detail = reportPointDetails(point);
        const dot = (amount,css='') => Number.isFinite(amount) ? `<span class="report-trend-dot ${css}" style="top:${axis.height(amount)*100}%"></span>` : '';
        const current = index===selected;
        return `<button type="button" class="report-chart-point" data-report-point data-report-detail="${esc(detail.current)}"
          data-report-comparison="${esc(detail.previous)}" aria-label="${esc([detail.current,detail.previous].filter(Boolean).join('. '))}"
          aria-pressed="${current}" tabindex="${current?0:-1}">
          <span class="report-point-track">${dot(point.amount)}${dot(point.previous?.amount,'report-dot-previous')}</span>
          <small>${ticks.has(index)?esc(point.tick):''}</small></button>`;
      }).join('')}
    </div></div>
    <div class="report-trend-detail" role="status"><strong id="report-trend-detail">${esc(details.current)}</strong>
      <span id="report-trend-comparison" ${details.previous?'':'hidden'}>${esc(details.previous)}</span>
    </div>
    ${hidden?`<p class="report-chart-note">Showing the latest ${points.length} ${group==='week'?'weeks':'days'}.</p>`:''}`;
  const canvas = q('#report-trend canvas');
  if (canvas) {
    const draw = () => drawReportTrend(canvas,points,axis);
    reportTrendObserver = new ResizeObserver(draw);
    reportTrendObserver.observe(canvas);
    draw();
  }
}

function reportPage(rows, current, target, kind) {
  const last = Math.max(1,Math.ceil(rows.length/reportPageSize));
  const page = Math.max(1,Math.min(current,last));
  const start = (page-1)*reportPageSize;
  const history = kind==='history';
  const count = rows.length ? `${start+1}–${Math.min(start+reportPageSize,rows.length)} of ${rows.length}` : '0 matching bills';
  const status = history && rows.length ? `<strong>Page ${page} of ${last}</strong> · ${count}` : count;
  $(target).innerHTML = rows.length || history ? `<span aria-live="polite">${status}</span>
    <div class="actions"><button type="button" class="btn compact" data-report-pager="${kind}" data-report-page="${page-1}" ${page===1?'disabled':''}>Previous</button>
    <button type="button" class="btn compact" data-report-pager="${kind}" data-report-page="${page+1}" ${page===last?'disabled':''}>Next</button></div>` : '';
  return {page,rows:rows.slice(start,start+reportPageSize)};
}

const reportGroupKeys = {day:'days',product:'products',category:'categories',customer:'customers',payment:'payments'};
const reportGroupLabels = {day:'Date',product:'Product',category:'Category',customer:'Customer',payment:'Payment mode'};

function orderedReportGroups(data, kind) {
  const rows = [...data[reportGroupKeys[kind]].values()];
  return rows.sort((a,b)=>kind==='day' ? a.label.localeCompare(b.label) : b.revenue-a.revenue || a.label.localeCompare(b.label));
}

function renderGroupedReport(data, kind) {
  const groups = orderedReportGroups(data,kind);
  if (kind === 'product' && $('report-breakdown-sort').value === 'low') groups.reverse();
  const {page,rows} = reportPage(groups,reportBreakdownPage,'report-breakdown-pager','breakdown');
  reportBreakdownPage = page;
  $('report-breakdown-body').innerHTML = rows.length ? `
    ${kind==='category'?'<p class="muted report-caption">Historical sales are grouped by the products’ current inventory categories.</p>':''}
    <div class="table-wrap"><table><thead><tr><th scope="col">${reportGroupLabels[kind]}</th>
      <th scope="col" class="table-num">Bills</th><th scope="col">Quantity sold</th><th scope="col" class="table-num">Revenue</th>
      ${kind==='customer'?'<th scope="col">Last purchase in period</th><th scope="col" class="table-num">Udhaar due · all time</th>':''}
      ${reportPrivate?'<th scope="col" class="table-num">Gross profit</th><th scope="col" class="table-num">Margin</th>':''}</tr></thead>
      <tbody>${rows.map(row=>`<tr><td><strong>${esc(row.label)}</strong>${row.sku?`<div class="sku">${esc(row.sku)} · ${esc(row.unit)}</div>`:''}</td>
        <td class="table-num">${row.count}</td><td>${esc(reportQuantity(row))}</td><td class="table-num">${esc(money(row.revenue))}</td>
        ${kind==='customer'?`<td>${esc(row.lastPurchase)}</td><td class="table-num">${esc(money(row.outstanding??0))}</td>`:''}
        ${reportPrivate?`<td class="table-num">${esc(money(row.revenue-row.cost))}</td><td class="table-num">${row.revenue?reportMargin(row).toFixed(1)+'%':'—'}</td>`:''}</tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">No sales in this period.</div>';
}

function renderReportStock() {
  const products = state.products;
  const sales = productSalesActivity();
  const since = prevDay(29);
  const expiring = new Set(expiryAlerts().map(p=>p.sku));
  const filters = {
    low:['Low stock',p=>isLow(p)],
    out:['Out of stock',p=>p.active && p.stockBase<=0],
    dead:['No sales in 30 days',p=>p.active && p.stockBase>0 && (!sales.has(p.sku) || dayKey(sales.get(p.sku).lastSold)<since)],
    expiring:['Expiring or expired',p=>expiring.has(p.sku)],
  };
  const groups = Object.entries(filters).map(([key,[label,test]])=>({key,label,products:products.filter(test)}));
  const group = groups.find(entry=>entry.key===reportStockFilter);
  const {page,rows} = reportPage(group.products,reportBreakdownPage,'report-breakdown-pager','breakdown');
  reportBreakdownPage = page;
  const atSellingPrice = sum(products,p=>lineAmount(p.sellPaise,Math.max(0,p.stockBase),p.unit));
  $('report-breakdown-body').innerHTML = `<p class="muted report-caption">Current positive on-hand stock, regardless of the report period.</p>
    <div class="actions report-stock-totals"><strong>Value at selling price ${esc(money(atSellingPrice))}</strong>
    ${reportPrivate?`<strong>Value at cost ${esc(money(sum(products,p=>lineAmount(p.buyPaise,Math.max(0,p.stockBase),p.unit))))}</strong>`:''}</div>
    <div class="home-period report-stock-switch" role="group" aria-label="Stock report type">${groups.map(entry=>
      `<button type="button" data-report-stock="${entry.key}" aria-pressed="${entry===group}">${entry.label} · ${entry.products.length}</button>`).join('')}</div>
    ${rows.length?`<div class="table-wrap"><table><thead><tr><th>Product / SKU</th><th>Stock</th><th>Expiry</th><th>Last sold</th></tr></thead>
      <tbody>${rows.map(p=>`<tr><td><strong>${esc(p.name)}</strong><div class="sku">${esc(p.sku)}</div></td>
        <td>${esc(showQty(p.stockBase,p.unit))}</td><td>${esc(p.expiryDay ?? '—')}</td>
        <td>${sales.has(p.sku)?dayKey(sales.get(p.sku).lastSold):'—'}</td></tr>`).join('')}</tbody></table></div>`
      :'<div class="empty">No products in this stock group.</div>'}`;
}

function renderReportHours(data) {
  const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const cells = days.map(()=>Array(24).fill(0));
  for (const sale of data.active) {
    const date = new Date(dayKey(sale.createdAtISO)+'T00:00:00Z');
    const day = (date.getUTCDay()+6)%7;
    const hour = Number(reportHour.format(new Date(sale.createdAtISO)));
    cells[day][hour]++;
  }
  const max = Math.max(1,...cells.flat());
  $('report-breakdown-pager').innerHTML = '';
  $('report-breakdown-body').innerHTML = `<p class="muted report-caption">Confirmed bills by hour and weekday · India Standard Time</p>
    <div class="table-wrap"><table class="report-heatmap"><thead><tr><th scope="col">Day</th>
    ${cells[0].map((_,hour)=>`<th scope="col">${String(hour).padStart(2,'0')}</th>`).join('')}</tr></thead>
    <tbody>${cells.map((counts,index)=>`<tr><th scope="row">${days[index]}</th>
      ${counts.map(count=>`<td style="--heat:${Math.round(count/max*60)}%">${count}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function renderReportBreakdown(data) {
  const kind = $('report-breakdown').value || 'product';
  $('report-breakdown-sort-field').hidden = kind !== 'product';
  if (kind==='stock') renderReportStock();
  else if (kind==='hours') renderReportHours(data);
  else renderGroupedReport(data,kind);
}

function renderReportHistory(data) {
  const search = $('report-search').value.trim().toLocaleLowerCase();
  const sort = $('report-sort');
  const previousSort = sort.value;
  sort.innerHTML = '<option value="recent">Most recent</option><option value="revenue">Highest revenue</option>' +
    (reportPrivate?'<option value="profit">Highest gross profit</option>':'');
  sort.value = previousSort === 'revenue' || (reportPrivate && previousSort === 'profit') ? previousSort : 'recent';
  const billMatch = search.match(/^(?:bill\s*)?#?(\d+)$/);
  const matching = data.recorded.filter(sale=>{
    if (!search) return true;
    const number = data.billNumbers.get(sale.id);
    if (billMatch && Number(billMatch[1]) === Number(number.slice(1))) return true;
    return [number,sale.customerName ?? 'Walk-in',...sale.items.flatMap(item=>[item.nameSnapshot,item.sku])]
      .some(value=>value.toLocaleLowerCase().includes(search));
  });
  const metric = sale => sort.value === 'profit' ? saleRevenue(sale)-saleCost(sale) : saleRevenue(sale);
  matching.sort((a,b)=>(sort.value==='recent'?0:metric(b)-metric(a)) ||
    Date.parse(b.createdAtISO)-Date.parse(a.createdAtISO) ||
    data.billNumbers.get(b.id).localeCompare(data.billNumbers.get(a.id)));
  const {page,rows} = reportPage(matching,reportHistoryPage,'report-history-pager','history');
  reportHistoryPage = page;
  $('sales-table').innerHTML = renderSalesTable(rows,reportPrivate,true,data.billNumbers);
  $('report-caption').textContent = `${matching.length} of ${data.recorded.length} transactions`;
}

function renderReports() {
  const period = $('report-period').value || 'today';
  $('report-custom').hidden = period !== 'custom';
  $('toggle-report-private').setAttribute('aria-pressed',String(reportPrivate));
  $('toggle-report-private').innerHTML = `${eyeIcon} ${reportPrivate?'Hide':'Show'} owner totals`;
  $('report-trend-measure-field').hidden = !reportPrivate;
  const range = selectedReportRange();
  const previous = previousReportRange(range,period);
  $('report-compare').disabled = !previous;
  for (const id of ['export-sales','print-report']) $(id).disabled = !range;
  $('export-excel').disabled = !range || excelBusy;
  message('report-range-error',range ? '' : 'Choose a start and end date, with the start on or before the end.');
  if (!range) {
    for (const id of ['report-range-label','report-metrics','report-trend','report-breakdown-body','sales-table',
      'report-breakdown-pager','report-history-pager','report-caption','report-footer']) $(id).textContent = '';
    return;
  }
  const compare = $('report-compare').checked ? previous : null;
  $('report-range-label').textContent = `${reportRangeText(range)} · IST${compare?' · Compared with '+reportRangeText(compare):''}`;
  const data = summarizeReport(range);
  const comparison = compare ? summarizeReport(compare) : null;
  renderReportMetrics(data,comparison);
  renderReportTrend(data,comparison);
  renderReportBreakdown(data);
  renderReportHistory(data);
  $('report-footer').textContent = `Totals include ${data.totals.count} confirmed bill${data.totals.count===1?'':'s'}. ${data.excluded} voided or returned excluded. ` +
    (reportPrivate ? 'Gross profit uses saved purchase costs and excludes operating expenses.' : 'Figures are in INR.');
}

function reportExportData() {
  const range = selectedReportRange();
  assert(range,'Choose a valid report period first.');
  const data = summarizeReport(range);
  const kind = $('report-export-kind').value || 'lines';
  const privateFields = reportPrivate;
  let headers, rows, title;
  if (kind==='lines') {
    title = 'Sale line items';
    headers = ['Bill','Receipt ID','Date (IST)','Customer','Payment mode','Product SKU','Product','Quantity','Unit','Selling price INR','Revenue INR',
      ...(privateFields?['Purchase cost per unit INR','COGS INR','Gross profit INR']:[])];
    rows = data.active.flatMap(sale=>netSaleItems(sale).map(item=>[
      data.billNumbers.get(sale.id),sale.id,displayDate(sale.createdAtISO),sale.customerName ?? 'Walk-in',
      paymentLabels[sale.paymentMode] ?? 'Unrecorded',item.sku,item.nameSnapshot,item.quantityBase/unitScale(item.unitSnapshot),
      item.unitSnapshot,item.sellPaiseSnapshot/100,item.amountPaise/100,
      ...(privateFields?[item.buyPaiseSnapshot/100,item.costPaise/100,(item.amountPaise-item.costPaise)/100]:[]),
    ]));
  } else {
    title = `Totals by ${reportGroupLabels[kind].toLowerCase()}`;
    headers = [reportGroupLabels[kind],...(kind==='product'?['SKU','Sale unit']:[]),'Bills','Quantity kg','Quantity L','Quantity pcs','Revenue INR',
      ...(kind==='customer'?['Last purchase in period','Udhaar due INR (all time)']:[]),
      ...(privateFields?['COGS INR','Gross profit INR','Gross margin %']:[])];
    rows = orderedReportGroups(data,kind).map(row=>[
      row.label,...(kind==='product'?[row.sku,row.unit]:[]),row.count,
      ...reportUnits.map(unit=>row.quantities[unit]/unitScale(unit)),row.revenue/100,
      ...(kind==='customer'?[row.lastPurchase,(row.outstanding??0)/100]:[]),
      ...(privateFields?[row.cost/100,(row.revenue-row.cost)/100,reportMargin(row)===null?'':Number(reportMargin(row).toFixed(1))]:[]),
    ]);
  }
  return {headers,rows,title,kind,range};
}

function reportFileName(report, extension) {
  return `kirana-sales-${report.kind}-${report.range.from ?? 'all'}-${report.range.to}.${extension}`;
}

function exportSales() {
  try {
    const report = reportExportData();
    download(csv([report.headers,...report.rows]),reportFileName(report,'csv'),'text/csv;charset=utf-8');
  } catch (error) {
    toast(error.message,true);
  }
}

let excelScript;
let excelBusy = false;

function loadExcel() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (excelScript) return excelScript;
  excelScript = new Promise((resolve,reject)=>{
    const script = document.createElement('script');
    script.src = '/exceljs.js';
    script.onload = () => window.ExcelJS ? resolve(window.ExcelJS) : reject(Error('The Excel exporter failed to load.'));
    script.onerror = () => {
      script.remove();
      reject(Error('The Excel exporter failed to load.'));
    };
    document.head.append(script);
  }).catch(error=>{ excelScript = null; throw error; });
  return excelScript;
}

async function exportReportExcel() {
  const button = $('export-excel');
  if (excelBusy) return;
  excelBusy = true;
  button.disabled = true;
  try {
    const report = reportExportData();
    const Excel = await loadExcel();
    const workbook = new Excel.Workbook();
    const sheet = workbook.addWorksheet(report.title);
    sheet.views = [{state:'frozen',ySplit:1}];
    sheet.columns = report.headers.map(header=>({header,width:Math.max(16,header.length+2)}));
    sheet.getRow(1).font = {bold:true};
    for (const values of report.rows) {
      const row = sheet.addRow();
      values.forEach((value,index)=>{ row.getCell(index+1).value = value; });
    }
    const file = await workbook.xlsx.writeBuffer();
    download(file,reportFileName(report,'xlsx'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  } catch (error) {
    toast(error.message,true);
  } finally {
    excelBusy = false;
    button.disabled = !selectedReportRange();
  }
}

function printReport() {
  try {
    const report = reportExportData();
    const target = $('report-print');
    target.innerHTML = `<h1>${esc(state.settings.storeName)} · ${esc(report.title)}</h1>
      <p>${esc(reportRangeText(report.range))} · India Standard Time</p>
      <table><thead><tr>${report.headers.map(header=>`<th scope="col">${esc(header)}</th>`).join('')}</tr></thead>
      <tbody>${report.rows.map(row=>`<tr>${row.map(cell=>`<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const clear = () => {
      document.body.classList.remove('printing-report');
      target.textContent = '';
    };
    window.addEventListener('afterprint',clear,{once:true});
    document.body.classList.add('printing-report');
    try { window.print(); } catch (error) { clear(); throw error; }
  } catch (error) {
    toast(error.message,true);
  }
}

function bindReports() {
  $('report-period').addEventListener('change',()=>{
    if ($('report-period').value==='custom' && !$('report-from').value && !$('report-to').value) {
      $('report-from').value = shiftDay(dayKey(),-6);
      $('report-to').value = dayKey();
    }
    reportHistoryPage = reportBreakdownPage = 1;
    renderReports();
  });
  for (const id of ['report-from','report-to','report-breakdown','report-breakdown-sort']) {
    $(id).addEventListener('change',()=>{
      reportHistoryPage = reportBreakdownPage = 1;
      renderReports();
    });
  }
  for (const id of ['report-compare','report-trend-group','report-trend-measure']) $(id).addEventListener('change',renderReports);
  for (const [id,event] of [['report-search','input'],['report-sort','change']]) {
    $(id).addEventListener(event,()=>{
      reportHistoryPage = 1;
      const range = selectedReportRange();
      if (range) renderReportHistory(summarizeReport(range));
    });
  }
  $('toggle-report-private').addEventListener('click',()=>{
    reportPrivate = !reportPrivate;
    renderReports();
  });
  $('sales-table').addEventListener('click',event=>{
    const button = event.target.closest('[data-report-expand]');
    if (!button) return;
    const id = button.dataset.reportExpand;
    const expanded = !reportExpanded.has(id);
    if (expanded) reportExpanded.add(id);
    else reportExpanded.delete(id);
    button.setAttribute('aria-expanded',String(expanded));
    button.textContent = expanded ? 'Hide items' : 'Show items';
    $(button.getAttribute('aria-controls')).hidden = !expanded;
  });
  $('report-trend').addEventListener('click',event=>{
    const point = event.target.closest('[data-report-point]');
    if (point) setReportPoint(point);
  });
  $('report-trend').addEventListener('keydown',event=>{
    const points = qa('#report-trend [data-report-point]');
    const index = points.indexOf(event.target);
    if (index<0) return;
    const target = {ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:points.length-1}[event.key];
    if (!Number.isInteger(target)) return;
    event.preventDefault();
    setReportPoint(points[Math.max(0,Math.min(points.length-1,target))],true);
  });
  $('report-breakdown-body').addEventListener('click',event=>{
    const button = event.target.closest('[data-report-stock]');
    if (!button) return;
    reportStockFilter = button.dataset.reportStock;
    reportBreakdownPage = 1;
    renderReportStock();
  });
  for (const id of ['report-breakdown-pager','report-history-pager']) {
    $(id).addEventListener('click',event=>{
      const button = event.target.closest('[data-report-pager]');
      if (!button) return;
      const range = selectedReportRange();
      if (!range) return;
      const data = summarizeReport(range);
      const page = Number(button.dataset.reportPage);
      if (button.dataset.reportPager==='history') {
        reportHistoryPage = page;
        renderReportHistory(data);
      } else {
        reportBreakdownPage = page;
        renderReportBreakdown(data);
      }
    });
  }
  $('export-sales').addEventListener('click',exportSales);
  $('export-excel').addEventListener('click',exportReportExcel);
  $('print-report').addEventListener('click',printReport);
}
