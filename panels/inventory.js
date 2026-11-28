'use strict';

let editingSku = null;
let restockSku = null;

function lowStockProducts() {
  return state.products.filter(isLow).sort((a,b) =>
    a.stockBase / Math.max(1,a.lowStockBase) - b.stockBase / Math.max(1,b.lowStockBase) || a.name.localeCompare(b.name));
}

function showLowStock() {
  showInventoryFilter('low');
}

function showExpiringStock() {
  showInventoryFilter('expiring');
}

function showInventoryFilter(filter) {
  $('inventory-search').value = '';
  $('inventory-filter').value = filter;
  $('inventory-category').value = '';
  productPage = 1;
  nav('inventory');
}

function expiryAlerts() {
  const today = dayKey();
  const endDay = shiftDay(today,7);
  const expiry = new Map();
  for (const lot of remainingPurchaseBatches(state)) {
    if (!lot.expiryDay) continue;
    const existing = expiry.get(lot.currentSku);
    if (!existing || lot.expiryDay<existing) expiry.set(lot.currentSku,lot.expiryDay);
  }
  return state.products.filter(p=>p.active && p.stockBase>0)
    .map(p=>({...p,expiryDay:[p.expiryDay,expiry.get(p.sku)].filter(Boolean).sort()[0]}))
    .filter(p=>p.expiryDay && p.expiryDay<=endDay).sort((a,b)=>a.expiryDay.localeCompare(b.expiryDay));
}

const inventoryPageSize = 25;
let productPage = 1, movementPage = 1, importPage = 1;
let inventoryActivityCache;

function productSalesActivity() {
  const today = dayKey(), last7 = prevDay(6);
  if (inventoryActivityCache?.state === state && inventoryActivityCache.day === today) {
    return inventoryActivityCache.activity;
  }
  const activity = new Map();
  for (const sale of state.sales) {
    if (!saleIsActive(sale)) continue;
    const day = dayKey(sale.createdAtISO);
    if (day > today) continue;
    const soldAt = Date.parse(sale.createdAtISO);
    for (const item of netSaleItems(sale)) {
      const entry = activity.get(item.sku) ?? {lastSold:soldAt,sold7:new Map()};
      entry.lastSold = Math.max(entry.lastSold,soldAt);
      if (day >= last7) entry.sold7.set(item.unitSnapshot,(entry.sold7.get(item.unitSnapshot) ?? 0)+item.quantityBase);
      activity.set(item.sku,entry);
    }
  }
  inventoryActivityCache = {state,day:today,activity};
  return activity;
}

function paginateInventory(rows, requested, target, kind) {
  const last = Math.max(1,Math.ceil(rows.length/inventoryPageSize));
  const page = Math.min(last,Math.max(1,requested));
  const start = (page-1)*inventoryPageSize;
  $(target).innerHTML = rows.length ? `<span aria-live="polite">${start+1}–${Math.min(start+inventoryPageSize,rows.length)} of ${rows.length}</span>
    <div class="actions"><button class="btn compact" type="button" data-inventory-page="${kind}" data-index="${page-1}" ${page===1?'disabled':''}>Previous</button>
      <button class="btn compact" type="button" data-inventory-page="${kind}" data-index="${page+1}" ${page===last?'disabled':''}>Next</button></div>` : '';
  return {page,rows:rows.slice(start,start+inventoryPageSize)};
}

const productMargin = p => (p.sellPaise-p.buyPaise)/p.sellPaise;

function inventoryStatus(p) {
  if (!p.active) return ['gray','Inactive'];
  if (p.stockBase < 0) return ['warn','Negative stock'];
  if (p.stockBase === 0) return ['warn','Out of stock'];
  if (isLow(p)) return ['warn','Low stock'];
  return ['','In stock'];
}

function inventoryProductData(p, activity, restocks) {
  const sales = activity.get(p.sku);
  const sold = [...(sales?.sold7 ?? [])].map(([unit,amount])=>showQty(amount,unit)).join(' + ') || '—';
  const lastRestock = restocks.get(p.sku);
  const expected = Math.max(p.lowStockBase,sales?.sold7.get(p.unit) ?? 0,p.stockBase+unitScale(p.unit));
  const reorder = isLow(p) ? expected-p.stockBase : 0;
  const [tone,status] = inventoryStatus(p);
  return {
    sold, lastRestock:lastRestock ? dayKey(lastRestock) : '—',
    status:`<span class="tag ${tone}">${status}</span>`,
    margin:`<span class="inventory-margin${p.sellPaise<p.buyPaise?' below-cost':''}">${(productMargin(p)*100).toFixed(1)}%</span>${p.sellPaise<p.buyPaise?'<small class="inventory-margin-note">Below cost</small>':''}`,
    stock:`${esc(showQty(p.stockBase,p.unit))}${reorder?`<small class="sku inventory-reorder">Reorder ${esc(showQty(reorder,p.unit))}</small>`:''}`,
  };
}

function inventoryActions(p, compact=false) {
  const buttons = `<button class="btn compact" type="button" data-edit="${esc(p.sku)}">Edit</button>
    <button class="btn compact" type="button" data-restock="${esc(p.sku)}">Restock</button>
    <button class="btn compact" type="button" data-duplicate-product="${esc(p.sku)}">Duplicate</button>`;
  return compact ? `<details class="inventory-mobile-actions"><summary aria-label="Actions for ${esc(p.name)}">⋯</summary>
    <div class="actions">${buttons}</div></details>` : `<div class="actions">${buttons}</div>`;
}

function renderInventory() {
  renderPurchaseBatches();
  const query = $('inventory-search').value.trim().toLowerCase();
  const filter = $('inventory-filter').value;
  const categoryField = $('inventory-category');
  const categories = [...new Set(state.products.map(p=>p.category))].sort((a,b)=>a.localeCompare(b));
  const current = categoryField.value;
  categoryField.innerHTML = '<option value="">All categories</option>' + categories.map(category=>
    `<option value="${esc(category)}">${esc(category)}</option>`).join('');
  categoryField.value = categories.includes(current) ? current : '';
  const byCategory = categoryField.value;
  const activity = productSalesActivity();
  const restocks = new Map();
  for (const movement of state.movements) {
    if (movement.type === 'restock') {
      const restockedAt = Date.parse(movement.createdAtISO);
      if (restockedAt > (restocks.get(movement.sku) ?? -Infinity)) restocks.set(movement.sku,restockedAt);
    }
  }
  const today = dayKey();
  const expiry = filter === 'expiring' || filter === 'expiring-soon'
    ? new Set(expiryAlerts().filter(p=>filter==='expiring' || p.expiryDay>=today).map(p=>p.sku)) : null;
  const deadSince = filter === 'dead30' ? prevDay(29) : filter === 'dead60' ? prevDay(59) : '';
  const matchesFilter = p => {
    if (filter === 'low') return isLow(p);
    if (filter === 'out') return p.active && p.stockBase<=0;
    if (filter === 'inactive') return !p.active;
    if (expiry) return expiry.has(p.sku);
    if (deadSince) return p.active && p.stockBase>0 &&
      (!activity.has(p.sku) || dayKey(activity.get(p.sku).lastSold)<deadSince);
    return true;
  };
  const sorters = {
    stock:(a,b)=>a.stockBase/unitScale(a.unit)-b.stockBase/unitScale(b.unit),
    recent:(a,b)=>(activity.get(b.sku)?.lastSold ?? -Infinity)-(activity.get(a.sku)?.lastSold ?? -Infinity),
    margin:(a,b)=>productMargin(b)-productMargin(a),
  };
  const sort = sorters[$('inventory-sort').value];
  const products = state.products.filter(p=>matchesFilter(p) && (!byCategory || p.category===byCategory) &&
    (!query || [...productAliases(p),p.sku,p.barcode,p.category].some(value=>value?.toLowerCase().includes(query))))
    .sort((a,b)=>(sort?.(a,b) ?? 0) || a.name.localeCompare(b.name) || a.sku.localeCompare(b.sku));
  const {page,rows} = paginateInventory(products,productPage,'inventory-pager','products');
  productPage = page;
  const low = state.products.filter(isLow).length;
  const out = state.products.filter(p=>p.active && p.stockBase<=0).length;
  const value = sum(state.products,p=>lineAmount(p.buyPaise,Math.max(0,p.stockBase),p.unit));
  $('inventory-summary').innerHTML = metric('Total products',state.products.length) +
    metric('Low stock',low) + metric('Out of stock',out) + metric('Stock value at cost',money(value),'Positive on-hand stock');
  const target = $('inventory-table');
  if (rows.length) {
    const data = rows.map(p=>({p,...inventoryProductData(p,activity,restocks)}));
    target.innerHTML = `<table class="inventory-grid" aria-label="Product inventory">
      <colgroup><col><col class="inventory-category"><col class="inventory-price" span="2">
        <col class="inventory-margin-col"><col class="inventory-stock"><col class="inventory-status">
        <col class="inventory-restocked"><col class="inventory-sold"><col class="inventory-actions"></colgroup>
      <thead><tr><th scope="col">Product / SKU</th><th scope="col">Category</th><th scope="col" class="table-num">Buy / unit</th>
      <th scope="col" class="table-num">Sell / unit</th><th scope="col" class="table-num">Margin</th>
      <th scope="col" class="table-num">Stock</th><th scope="col">Status</th><th scope="col">Last restocked</th>
      <th scope="col" class="table-num">Sold · 7 days</th><th scope="col" class="inventory-actions-cell">Actions</th></tr></thead>
      <tbody>${data.map(({p,sold,lastRestock,status,margin,stock})=>`<tr>
        <td><strong>${esc(p.name)}</strong><div class="sku">${esc(p.sku)}</div>${p.expiryDay?`<div class="sku">Expiry ${esc(p.expiryDay)}</div>`:''}</td>
        <td>${esc(p.category)}</td><td class="table-num">${esc(money(p.buyPaise))}</td><td class="table-num">${esc(money(p.sellPaise))}</td>
        <td class="table-num">${margin}</td><td class="table-num">${stock}</td><td>${status}</td>
        <td>${esc(lastRestock)}</td><td class="table-num">${esc(sold)}</td>
        <td class="inventory-actions-cell">${inventoryActions(p)}</td></tr>`).join('')}</tbody></table>
      <div class="inventory-mobile-list">${data.map(({p,sold,lastRestock,status,margin,stock})=>`<article class="inventory-mobile-product">
        <div class="inventory-mobile-head"><div><strong>${esc(p.name)}</strong><div class="sku">${esc(p.sku)} · ${esc(p.category)}</div>
          ${p.expiryDay?`<div class="sku">Expiry ${esc(p.expiryDay)}</div>`:''}</div>${inventoryActions(p,true)}</div>
        <dl><div><dt>Stock</dt><dd>${stock}</dd></div><div><dt>Status</dt><dd>${status}</dd></div>
        <div><dt>Buy / unit</dt><dd>${esc(money(p.buyPaise))}</dd></div><div><dt>Sell / unit</dt><dd>${esc(money(p.sellPaise))}</dd></div>
        <div><dt>Margin</dt><dd>${margin}</dd></div><div><dt>Sold · 7 days</dt><dd>${esc(sold)}</dd></div>
        <div><dt>Last restocked</dt><dd>${esc(lastRestock)}</dd></div></dl></article>`).join('')}</div>`;
  } else target.innerHTML = '<div class="empty">No matching products.</div>';
  renderMovements();
}

function filteredMovements() {
  const names = new Map(state.products.map(p=>[p.sku,p.name]));
  const query = $('movement-search').value.trim().toLowerCase();
  const type = $('movement-type').value, from = $('movement-from').value, to = $('movement-to').value;
  return state.movements.slice().reverse().filter(m=>{
    if (type && m.type!==type) return false;
    if (query && ![m.sku,names.get(m.sku)].some(value=>value?.toLowerCase().includes(query))) return false;
    const date = (from || to) ? dayKey(m.createdAtISO) : '';
    return (!from || date>=from) && (!to || date<=to);
  });
}

function movementDetails(m, p) {
  const unit = m.unitSnapshot ?? p?.unit ?? 'pcs';
  const quantityBase = m.type === 'unit change' ? m.stockBase : m.deltaBase;
  return {quantityBase,unit,name:p?.name ?? m.sku};
}

function renderMovements() {
  const {page,rows} = paginateInventory(filteredMovements(),movementPage,'movement-pager','movements');
  movementPage = page;
  const bySku = new Map(state.products.map(p=>[p.sku,p]));
  $('movements-table').innerHTML = rows.length ? `<table><thead><tr><th>Product / SKU</th><th>Type</th>
    <th class="table-num">Quantity</th><th>Date / time</th><th>Reason</th></tr></thead><tbody>${rows.map(m=>{
      const {quantityBase,unit,name} = movementDetails(m,bySku.get(m.sku));
      const displayed = (m.type!=='unit change' && quantityBase>=0?'+':'') + showQty(quantityBase,unit);
      return `<tr><td><strong>${esc(name)}</strong><div class="sku">${esc(m.sku)}</div></td><td>${esc(m.type)}</td>
        <td class="table-num">${esc(displayed)}</td><td>${esc(displayDate(m.createdAtISO))}</td><td>${esc(m.reason)}</td></tr>`;
    }).join('')}</tbody></table>` : '<div class="empty">No stock movements match those filters.</div>';
}

function exportMovements() {
  const bySku = new Map(state.products.map(p=>[p.sku,p]));
  const rows = filteredMovements().map(m=>{
    const {name,quantityBase,unit} = movementDetails(m,bySku.get(m.sku));
    return [m.sku,name,m.type,quantityBase/unitScale(unit),unit,displayDate(m.createdAtISO),m.reason];
  });
  download(csv([['SKU','Product','Type','Quantity','Unit','Date (IST)','Reason'],...rows]),
    `kirana-movements-${dayKey()}.csv`,'text/csv;charset=utf-8');
}

function setQtyFields(unit){for(const id of ['p-stock','p-low'])$(id).step=unit==='pcs'?'1':'0.001';}
function openProduct(sku=null){pendingDraftProduct=null;const p=sku?product(sku):null;editingSku=p?.sku||null;$('product-title').textContent=p?'Edit product':'Register product';$('p-name').value=p?.name||'';$('p-sku').value=p?.sku||nextSKU();setProductCategory(p?.category||'Staples');$('p-unit').value=p?.unit||'kg';$('p-buy').value=p?p.buyPaise/100:'';$('p-sell').value=p?p.sellPaise/100:'';$('p-stock').value=p?qty(p.stockBase,p.unit):'0';$('p-stock').min=p?.stockBase<0?qty(p.stockBase,p.unit):'0';$('p-stock-label').textContent=p?'Current stock (sale units)':'Opening stock';$('p-low').value=p?qty(p.lowStockBase,p.unit):'0';$('p-aliases').value=p?p.aliases.join(', '):'';$('p-barcode').value=p?.barcode??'';$('p-expiry-day').value=p?.expiryDay??'';$('p-active').checked=p?p.active:true;setQtyFields($('p-unit').value);message('product-error','');renderProductAliases();$('p-hsn').value=p?.gst?.hsn ?? '';$('p-gst-rate').value=p?.gst ? p.gst.rate/100 : '';$('product-dialog').showModal();$('p-name').focus();}
function nextSKU(){let i=1;while(state.products.some(p=>p.sku.toUpperCase()===`KAI-${String(i).padStart(3,'0')}`))i++;return `KAI-${String(i).padStart(3,'0')}`;}
async function saveProduct(e) {
  e.preventDefault();
  try {
    const old = editingSku ? product(editingSku) : null;
    const name = $('p-name').value.trim();
    const enteredSku = $('p-sku').value.trim();
    const sku = enteredSku === old?.sku ? old.sku : enteredSku.toUpperCase();
    const unit = $('p-unit').value;
    const barcode = $('p-barcode').value.trim();
    const expiryDay = $('p-expiry-day').value;
    const retainedDeficit = old?.stockBase < 0 && unit === old.unit &&
      Number($('p-stock').value) === old.stockBase/unitScale(unit);
    assert(str(name,100) && str(sku,40), 'Enter product name and SKU.');
    assert(!state.products.some(p => p !== old && p.sku.toUpperCase() === sku.toUpperCase()),
      'SKU already exists. Use a unique SKU.');
    assert(!barcode || validBarcode(barcode), 'Use a barcode of up to 64 characters without spaces.');
    assert(!barcode || !state.products.some(p=>p !== old && p.barcode === barcode), 'Barcode already assigned to another product.');
    assert(!expiryDay || validStoreDay(expiryDay), 'Enter a valid expiry date.');
    const aliases = [...new Set($('p-aliases').value.split(',').map(s => s.trim()).filter(Boolean))];
    const hsn = $('p-hsn').value.trim(), gstRate = $('p-gst-rate').value;
    const p = {
      sku, name, aliases, unit,
      ...(hsn || gstRate ? {gst:{hsn,rate:paise(gstRate)}} : {}),
      ...(barcode ? {barcode} : {}), ...(expiryDay ? {expiryDay} : {}),
      category: $('p-category').value,
      buyPaise: paise($('p-buy').value,true),
      sellPaise: paise($('p-sell').value),
      stockBase: retainedDeficit ? old.stockBase : baseQty($('p-stock').value,unit,true),
      lowStockBase: baseQty($('p-low').value,unit,true),
      active: $('p-active').checked,
    };
    const next = clone(state);
    const unitChanged = !!old && old.unit !== unit;
    if (old) {
      next.products[next.products.findIndex(p => p.sku === old.sku)] = p;
      if (sku !== old.sku) {
        for (const sale of next.sales) {
          for (const item of sale.items) {
            if (item.sku === old.sku) item.sku = sku;
          }
          for (const entry of sale.returns ?? []) for (const item of entry.items) {
            if (item.sku===old.sku) item.sku=sku;
          }
        }
      }
      if (unitChanged || sku !== old.sku) {
        for (const movement of next.movements) {
          if (movement.sku !== old.sku) continue;
          movement.sku = sku;
          if (unitChanged) movement.unitSnapshot ??= old.unit;
        }
      }
      const deltaBase = p.stockBase - old.stockBase;
      if (unitChanged) {
        next.movements.push({id:uid(), sku, type:'unit change', deltaBase:0,
          stockBase:p.stockBase, unitSnapshot:unit, createdAtISO:now(),
          reason:`Sale unit changed from ${old.unit} to ${unit} in Edit product`});
      } else if (deltaBase !== 0) {
        next.movements.push({id:uid(), sku, type:'adjustment', deltaBase, createdAtISO:now(),
          reason:'Stock corrected in Edit product'});
      }
    } else {
      next.products.push(p);
      next.movements.push({id:uid(), sku, type:'opening', deltaBase:p.stockBase, createdAtISO:now(),
        reason:'Product registered'});
    }
    await commit(next);
    const draftNeedsQuantity = unitChanged && cart.some(row => row.sku === old.sku);
    if (old && (unitChanged || sku !== old.sku)) {
      cart = cart.map(row => row.sku === old.sku
        ? {sku, quantityBase:unitChanged ? 0 : row.quantityBase}
        : row);
      updateParkedProduct(old.sku,sku,unitChanged);
    }
    $('product-dialog').close();
    const pending = pendingDraftProduct;
    pendingDraftProduct = null;
    if (!old && pending?.id === draftId) {
      try {
        useOrderRepair(pending.index,p.sku);
        renderAll();
        toast('Product registered and added to the draft.');
        return;
      } catch {
        renderAll();
        toast('Product registered. Review the transcript or add the item manually.');
        return;
      }
    }
    renderAll();
    toast(draftNeedsQuantity ? 'Product updated. Enter a new quantity for this item in the draft bill.'
      : old ? 'Product updated.' : 'Product registered.');
  } catch (err) {
    message('product-error',err.message);
  }
}
function updateRestockProduct() {
  restockSku = $('restock-product').value;
  const p = product(restockSku);
  $('restock-title').textContent = p ? `Restock ${p.name}` : 'Restock';
  $('restock-current').textContent = p ? `Current stock: ${showQty(p.stockBase,p.unit)}` : 'Choose a product to restock.';
  $('restock-label').textContent = p ? `Add quantity (${p.unit})` : 'Add quantity';
  const quantity = $('restock-qty');
  quantity.value = '';
  quantity.step = p?.unit === 'pcs' ? '1' : '0.001';
  quantity.min = quantity.step;
  quantity.disabled = !p;
  message('restock-error','');
}

function openRestock(sku = null) {
  const select = $('restock-product');
  const products = [...state.products].sort((a,b)=>a.name.localeCompare(b.name));
  select.innerHTML = '<option value="">Choose a product</option>' + products.map(p=>
    `<option value="${esc(p.sku)}">${esc(p.name)} · ${esc(p.sku)}</option>`).join('');
  select.value = sku ?? '';
  $('restock-reason').value = '';
  updateRestockProduct();
  $('restock-dialog').showModal();
  if (sku) $('restock-qty').focus();
  else select.focus();
}
async function saveRestock(e){e.preventDefault();try{const next=clone(state),p=next.products.find(p=>p.sku===restockSku);assert(p,'Product no longer exists.');const b=baseQty($('restock-qty').value,p.unit);assert(p.stockBase+b<=MAX_Q,'Stock exceeds supported limit.');p.stockBase+=b;next.movements.push({id:uid(),sku:p.sku,type:'restock',deltaBase:b,createdAtISO:now(),reason:$('restock-reason').value.trim()||'Stock replenishment'});await commit(next);$('restock-dialog').close();renderAll();toast('Stock updated.');}catch(e){message('restock-error',e.message);}}

const catalogColumns = ['SKU','Product','Category','Aliases','Unit','Purchase price INR','Selling price INR',
  'Stock','Low-stock threshold','Active','Barcode','Earliest expiry'];

function exportCatalog() {
  const rows = state.products.map(p=>[p.sku,p.name,p.category,p.aliases.join(', '),p.unit,p.buyPaise/100,
    p.sellPaise/100,p.stockBase/unitScale(p.unit),p.lowStockBase/unitScale(p.unit),p.active,p.barcode??'',p.expiryDay??'']);
  download(csv([catalogColumns,...rows]),`kirana-catalog-${dayKey()}.csv`,'text/csv;charset=utf-8');
}

function parseCatalogCSV(text) {
  const rows = [];
  let fields = [], value = '', quoted = false, closedQuote = false, line = 1, firstLine = 1;
  const finishField = () => { fields.push(value); value = ''; closedQuote = false; };
  const finishRow = () => {
    finishField();
    if (fields.some(field=>field.trim())) rows.push({line:firstLine,fields});
    fields = [];
    firstLine = line+1;
  };
  const input = text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  for (let i=0;i<input.length;i++) {
    const ch = input[i];
    if (ch === '"' && quoted) {
      if (input[i+1] === '"') { value += '"'; i++; }
      else { quoted = false; closedQuote = true; }
    } else if (quoted) {
      value += ch;
    } else if (ch === ',') {
      finishField();
    } else if (ch === '\n') {
      finishRow();
    } else if (ch === '"' && !value && !closedQuote) {
      quoted = true;
    } else {
      assert(ch !== '"' && !closedQuote,`Unexpected character in CSV on line ${line}.`);
      value += ch;
    }
    if (ch === '\n') line++;
  }
  assert(!quoted,`Unclosed quote in CSV on line ${firstLine}.`);
  if (fields.length || value || closedQuote) finishRow();
  return rows;
}

function previewCatalogCSV(text, existing) {
  const rows = parseCatalogCSV(text);
  assert(rows.length > 1,'Include a heading row and at least one product.');
  const headers = rows.shift().fields.map(field=>field.trim().toLowerCase());
  assert(headers.length === new Set(headers).size,'The CSV contains duplicate column headings.');
  const required = ['SKU','Product','Category','Unit','Purchase price INR','Selling price INR'];
  const missing = required.filter(column=>!headers.includes(column.toLowerCase()));
  assert(!missing.length,`Missing columns: ${missing.join(', ')}.`);
  const skus = new Set(existing.map(p=>p.sku.toUpperCase()));
  const barcodes = new Set(existing.map(p=>p.barcode).filter(Boolean));
  const importedSkus = new Set(), importedBarcodes = new Set();
  return rows.map(({line,fields})=>{
    const values = new Map(headers.map((heading,i)=>[heading,fields[i]?.trim() ?? '']));
    const read = heading => values.get(heading.toLowerCase()) ?? '';
    const sku = read('SKU').toUpperCase();
    const name = read('Product');
    const barcode = read('Barcode');
    const issues = [];
    if (fields.length !== headers.length) issues.push('The number of fields differs from the heading row.');
    if (!str(sku,40)) issues.push('Enter a SKU of up to 40 characters.');
    else if (skus.has(sku)) issues.push('SKU already exists in Inventory.');
    else if (importedSkus.has(sku)) issues.push('Duplicate SKU in this file.');
    if (sku) importedSkus.add(sku);
    if (!str(name,100)) issues.push('Enter a product name of up to 100 characters.');
    const category = read('Category');
    if (!str(category,50)) issues.push('Enter a category of up to 50 characters.');
    const rawUnit = read('Unit').toLowerCase();
    const unit = rawUnit === 'l' ? 'L' : rawUnit;
    const supported = ['kg','L','pcs'].includes(unit);
    if (!supported) issues.push('Unit must be kg, L, or pcs.');
    function readNumber(column,parse) {
      try {
        const raw = read(column);
        assert(/^[-+]?\d*(?:\.\d+)?$/.test(raw),'Enter a plain number.');
        return parse(raw);
      } catch (error) {
        issues.push(`${column}: ${error.message}`);
        return 0;
      }
    }
    const buyPaise = readNumber('Purchase price INR',value=>paise(value,true));
    const sellPaise = readNumber('Selling price INR',value=>paise(value));
    const stockBase = supported ? readNumber('Stock',value=>baseQty(value||'0',unit,true)) : 0;
    const lowStockBase = supported ? readNumber('Low-stock threshold',value=>baseQty(value||'0',unit,true)) : 0;
    const aliases = [...new Set(read('Aliases').split(',').map(alias=>alias.trim()).filter(Boolean))];
    if (aliases.length>100 || aliases.some(alias=>!str(alias,150))) issues.push('Use up to 100 aliases of 150 characters each.');
    const activeFlag = read('Active').toLowerCase();
    if (!['','true','false','yes','no','1','0'].includes(activeFlag)) issues.push('Active must be true or false.');
    if (barcode) {
      if (!validBarcode(barcode)) issues.push('Use a barcode without spaces, up to 64 characters.');
      else if (barcodes.has(barcode) || importedBarcodes.has(barcode)) issues.push('Barcode is already assigned to a product.');
      importedBarcodes.add(barcode);
    }
    const expiryDay = read('Earliest expiry');
    if (expiryDay && !validStoreDay(expiryDay)) issues.push('Earliest expiry must be a valid YYYY-MM-DD date.');
    return {line,sku,name,issues,product:{
      sku,name,category,aliases,unit,buyPaise,sellPaise,stockBase,lowStockBase,
      active:!['false','no','0'].includes(activeFlag), ...(barcode?{barcode}:{}), ...(expiryDay?{expiryDay}:{}),
    }};
  });
}

let catalogInput = '';
let catalogPreview = [];
let catalogRead = 0;

function openCatalogImport() {
  catalogRead++;
  catalogInput = '';
  catalogPreview = [];
  importPage = 1;
  $('catalog-file').value = '';
  renderCatalogPreview();
  $('catalog-import-dialog').showModal();
}

function renderCatalogPreview() {
  const {page,rows} = paginateInventory(catalogPreview,importPage,'catalog-preview-pager','import');
  importPage = page;
  const errors = catalogPreview.filter(row=>row.issues.length).length;
  $('catalog-import-status').textContent = catalogPreview.length ? errors
    ? `${errors} of ${catalogPreview.length} rows have errors. Fix them and choose the file again.`
    : `${catalogPreview.length} new products ready to import.` : '';
  $('save-catalog-import').disabled = !catalogPreview.length || !!errors || !storageOK;
  $('catalog-preview').innerHTML = rows.length ? `<table><thead><tr><th>Line</th><th>SKU</th><th>Product</th><th>Opening stock</th><th>Preview</th></tr></thead>
    <tbody>${rows.map(row=>`<tr><td>${row.line}</td><td>${esc(row.sku)}</td><td>${esc(row.name)}</td>
      <td>${row.issues.length?'—':esc(showQty(row.product.stockBase,row.product.unit))}</td>
      <td class="catalog-preview-issues">${row.issues.length?esc(row.issues.join(' ')):'Ready'}</td></tr>`).join('')}</tbody></table>` : '';
}

async function readCatalogImport() {
  const revision = ++catalogRead;
  const file = $('catalog-file').files[0];
  catalogInput = '';
  catalogPreview = [];
  importPage = 1;
  renderCatalogPreview();
  if (!file) return;
  try {
    assert(file.size <= 20*1024*1024,'The CSV is larger than 20 MB.');
    const text = await file.text();
    if (revision!==catalogRead) return;
    const rows = previewCatalogCSV(text,state.products);
    assert(rows.length + state.products.length <= 10000,'Import would exceed the 10,000-product limit.');
    catalogInput = text;
    catalogPreview = rows;
    renderCatalogPreview();
  } catch (error) {
    if (revision===catalogRead) $('catalog-import-status').textContent = error.message;
  }
}

async function saveCatalogImport() {
  if ($('save-catalog-import').disabled) return;
  try {
    const rows = previewCatalogCSV(catalogInput,state.products);
    if (rows.some(row=>row.issues.length)) {
      catalogPreview = rows;
      renderCatalogPreview();
      return;
    }
    const next = clone(state), createdAtISO = now();
    for (const {product:p} of rows) {
      next.products.push(p);
      next.movements.push({id:uid(),sku:p.sku,type:'opening',deltaBase:p.stockBase,
        unitSnapshot:p.unit,createdAtISO,reason:'Opening stock from CSV import'});
    }
    await commit(next);
    $('catalog-import-dialog').close();
    renderAll();
    toast(`Imported ${rows.length} product${rows.length===1?'':'s'}.`);
  } catch (error) {
    $('catalog-import-status').textContent = error.message;
  }
}

function aliasKey(value) {
  return aliasTokens(value).join(' ');
}

let aliasOwnerCache;

function activeAliasOwners() {
  if (aliasOwnerCache?.state === state) return aliasOwnerCache.owners;
  const owners = new Map();
  for (const p of state.products) {
    if (!p.active) continue;
    for (const key of new Set(productAliases(p).map(aliasKey))) {
      if (!key) continue;
      if (!owners.has(key)) owners.set(key,[]);
      owners.get(key).push(p);
    }
  }
  aliasOwnerCache = {state,owners};
  return owners;
}

function renderProductAliases() {
  const name = $('p-name').value.trim();
  const entered = $('p-aliases').value.split(',').map(alias=>alias.trim()).filter(Boolean);
  const keys = new Set(entered.map(aliasKey));
  const feedback = $('alias-feedback');
  const owners = keys.size ? activeAliasOwners() : new Map();
  const conflicts = entered.flatMap(alias=>{
    const products = (owners.get(aliasKey(alias)) ?? []).filter(p=>p.sku!==editingSku).map(p=>p.name);
    return products.length ? [{alias,products:[...new Set(products)]}] : [];
  });
  const seeded = seedRows.find(row=>aliasKey(row[0])===aliasKey(name) ||
    row[2].split(',').some(alias=>aliasKey(alias.trim())===aliasKey(name)));
  const known = seeded ? productAliases({name:seeded[0],aliases:seeded[2].split(',').map(alias=>alias.trim())}) : [];
  const languages = [['Hindi',/\p{Script=Devanagari}/u],['Kannada',/\p{Script=Kannada}/u],['Telugu',/\p{Script=Telugu}/u]];
  const suggestions = [...new Set(known)].filter(alias=>!keys.has(aliasKey(alias))).flatMap(alias=>{
    const script = languages.find(([,pattern])=>pattern.test(alias));
    return script ? [{alias,language:script[0]}] : [];
  });
  feedback.innerHTML = (conflicts.length ? `<div class="notice warn"><strong>Aliases already used in Billing</strong><ul>${conflicts.map(({alias,products})=>
    `<li>${esc(alias)} · ${esc(products.join(', '))}</li>`).join('')}</ul></div>` : '') +
    (suggestions.length ? `<div class="alias-suggestions"><small>Suggested aliases</small><div class="actions">${suggestions.map(({alias,language})=>
      `<button class="example" type="button" data-suggest-alias="${esc(alias)}" aria-label="Add ${esc(language)} alias ${esc(alias)}">${esc(alias)}</button>`).join('')}</div></div>` : '');
}

function setProductCategory(category) {
  const field = $('p-category');
  field.value = category;
  if (field.value !== category) {
    field.add(new Option(category,category));
    field.value = category;
  }
}

function duplicateProduct(sku) {
  const p = product(sku);
  if (!p) return;
  openProduct();
  $('p-name').value = p.name.slice(0,95) + ' copy';
  $('product-title').textContent = 'Duplicate product';
  setProductCategory(p.category);
  $('p-unit').value = p.unit;
  $('p-buy').value = p.buyPaise/100;
  $('p-sell').value = p.sellPaise/100;
  $('p-low').value = qty(p.lowStockBase,p.unit);
  setQtyFields(p.unit);
  renderProductAliases();
}

function bindInventory() {
  bindPurchases();
  $('p-unit').addEventListener('change', () => setQtyFields($('p-unit').value));
  $('restock-product').addEventListener('change', updateRestockProduct);
  $('product-form').addEventListener('submit', saveProduct);
  $('restock-form').addEventListener('submit', saveRestock);
  const productsChanged = () => { productPage = 1; renderInventory(); };
  const movementsChanged = () => { movementPage = 1; renderMovements(); };
  $('inventory-search').addEventListener('input',productsChanged);
  for (const id of ['inventory-filter','inventory-category','inventory-sort']) $(id).addEventListener('change',productsChanged);
  $('movement-search').addEventListener('input',movementsChanged);
  for (const id of ['movement-type','movement-from','movement-to']) $(id).addEventListener('change',movementsChanged);
  for (const id of ['inventory-pager','movement-pager','catalog-preview-pager']) {
    $(id).addEventListener('click',event=>{
      const button = event.target.closest('[data-inventory-page]');
      if (!button) return;
      const {inventoryPage:kind,index} = button.dataset;
      const page = Number(index);
      if (kind === 'products') { productPage = page; renderInventory(); }
      else if (kind === 'movements') { movementPage = page; renderMovements(); }
      else { importPage = page; renderCatalogPreview(); }
    });
  }
  $('p-name').addEventListener('input',renderProductAliases);
  $('p-aliases').addEventListener('input',renderProductAliases);
  $('alias-feedback').addEventListener('click',event=>{
    const button = event.target.closest('[data-suggest-alias]');
    if (!button) return;
    const field = $('p-aliases');
    const alias = button.dataset.suggestAlias;
    field.value = [field.value.trim().replace(/,+$/,''),alias].filter(Boolean).join(', ');
    renderProductAliases();
    field.focus();
  });
  $('export-catalog').addEventListener('click',exportCatalog);
  $('export-movements').addEventListener('click',exportMovements);
  $('open-catalog-import').addEventListener('click',openCatalogImport);
  $('catalog-file').addEventListener('click',event=>{event.currentTarget.value='';});
  $('catalog-file').addEventListener('change',readCatalogImport);
  $('save-catalog-import').addEventListener('click',saveCatalogImport);
  $('catalog-template').addEventListener('click',()=>{
    download(csv([catalogColumns,['NEW-001','Sample product','Staples','sample alias','kg',35,45,10,2,true,'','']]),
      'kirana-catalog-template.csv','text/csv;charset=utf-8');
  });
}
