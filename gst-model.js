'use strict';

function gstRegistrationNumber(value) {
  return typeof value==='string' && /^(?:0[1-9]|[12][0-9]|3[0-8])[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value);
}

function calculateIncludedTaxes(amounts, lines) {
  return lines.map((line,index)=>{
    const gross = amounts[index];
    const basisPoints = BigInt(line.rate);
    const divisor = 10000n+basisPoints;
    const tax = Number((BigInt(gross)*basisPoints+divisor/2n)/divisor);
    const cgst = Math.ceil(tax/2);
    return {...line,gross,taxable:gross-tax,cgst,sgst:tax-cgst};
  });
}

function validateGstInvoice(invoice, sale, checks) {
  const {assert,str,int,billLineAmounts} = checks;
  assert(invoice && gstRegistrationNumber(invoice.gstin) && str(invoice.address,300) &&
    Array.isArray(invoice.items) && invoice.items.length===sale.items.length && sale.billNo &&
    sale.totalPaise>=0 && sale.totalPaise<5000000, 'Invalid local GST invoice.');
  const rates = invoice.items.map((line,index)=>{
    assert(line && !sale.items[index].custom && /^[0-9]{4}(?:[0-9]{2}){0,2}$/.test(line.hsn) &&
      int(line.rate,1,10000), 'Each invoice item needs an HSN and a positive GST rate.');
    return {hsn:line.hsn,rate:line.rate};
  });
  const amounts = billLineAmounts(sale.items,sale.totalPaise-(sale.roundOffPaise ?? 0));
  const expected = calculateIncludedTaxes(amounts,rates);
  for (const [index,row] of expected.entries()) {
    const saved = invoice.items[index];
    assert(['gross','taxable','cgst','sgst'].every(key=>saved[key]===row[key]), 'GST amounts do not reconcile.');
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {gstRegistrationNumber,calculateIncludedTaxes,validateGstInvoice};
}
