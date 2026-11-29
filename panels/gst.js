'use strict';

function prepareGstInvoice(sale) {
  if ($('gst-invoice-mode').value !== 'local') return undefined;
  const {gstRegistration,gstin,storeAddress} = state.settings;
  assert(gstRegistration==='regular' && gstRegistrationNumber(gstin) && storeAddress,
    'Set regular GST registration, GSTIN and the store address first.');
  assert(sale.totalPaise<5000000, 'This GST invoice option supports local retail bills below ₹50,000.');
  const rates = sale.items.map(item=>{
    const p = item.custom ? null : product(item.sku);
    assert(p?.gst, 'Set the HSN and GST rate for '+item.nameSnapshot+'.');
    return {hsn:p.gst.hsn,rate:p.gst.rate};
  });
  return {gstin,address:storeAddress,items:calculateIncludedTaxes(
    billLineAmounts(sale.items,sale.totalPaise-(sale.roundOffPaise ?? 0)),rates)};
}

function gstTotals(invoice) {
  return ['taxable','cgst','sgst'].map(key=>sum(invoice.items,item=>item[key]));
}

function renderGstInvoice(sale) {
  const invoice = sale.gstInvoice;
  if (!invoice) return '';
  const [taxable,cgst,sgst] = gstTotals(invoice);
  return `<p><strong>GSTIN ${esc(invoice.gstin)}</strong><br>${esc(invoice.address)}</p>
    <div class="table-wrap"><table aria-label="GST breakdown">
    <thead><tr><th>Item</th><th>HSN</th><th>GST</th><th>Taxable value</th><th>CGST</th><th>SGST</th></tr></thead>
    <tbody>${invoice.items.map((row,index)=>`<tr><td>${esc(sale.items[index].nameSnapshot)}</td><td>${esc(row.hsn)}</td>
      <td>${row.rate/100}%</td><td>${money(row.taxable)}</td><td>${money(row.cgst)}</td><td>${money(row.sgst)}</td></tr>`).join('')}</tbody>
    </table></div><p>Taxable value ${money(taxable)} · CGST ${money(cgst)} · SGST ${money(sgst)}</p>
    <p>Reverse charge: No</p><p>Authorised signature __________________</p>`;
}

function gstReceiptText(sale) {
  const invoice = sale.gstInvoice;
  if (!invoice) return [];
  const [taxable,cgst,sgst] = gstTotals(invoice);
  return [`GSTIN ${invoice.gstin}`,invoice.address,
    ...invoice.items.map((row,index)=>`${sale.items[index].nameSnapshot} · HSN ${row.hsn} · GST ${row.rate/100}% · taxable ${money(row.taxable)} · CGST ${money(row.cgst)} · SGST ${money(row.sgst)}`),
    `Taxable value ${money(taxable)} · CGST ${money(cgst)} · SGST ${money(sgst)}`,
    'Reverse charge: No'];
}
