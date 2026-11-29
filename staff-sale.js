'use strict';

const {isDeepStrictEqual:equal} = require('node:util');

function isStaffSale(old, next) {
  const {sales,movements,products,...rest} = next;
  const {sales:oldSales,movements:oldMoves,products:oldProducts,...oldRest} = old;
  if (!equal(rest,oldRest) || sales.length!==oldSales.length+1 ||
      !equal(sales.slice(0,-1),oldSales) || !equal(movements.slice(0,oldMoves.length),oldMoves)) return false;
  const sale = sales.at(-1);
  if (!['cash','upi','udhaar'].includes(sale.paymentMode) || sale.reversal || sale.returns ||
      sale.udhaarPayments || sale.billNo!==sales.length || Math.abs(Date.now()-Date.parse(sale.createdAtISO))>300000) return false;
  const bySku = new Map(oldProducts.map(product=>[product.sku,product]));
  const items = new Map(sale.items.filter(item=>!item.custom).map(item=>[item.sku,item]));
  const newMoves = movements.slice(oldMoves.length);
  if (newMoves.length!==items.size || !newMoves.every(move=>move.type==='sale' && move.saleId===sale.id &&
      move.createdAtISO===sale.createdAtISO && items.get(move.sku)?.quantityBase===-move.deltaBase)) return false;
  for (const [sku,item] of items) {
    const product = bySku.get(sku);
    if (!product?.active || product.unit!==item.unitSnapshot || product.buyPaise!==item.buyPaiseSnapshot) return false;
  }
  return equal(products,oldProducts.map(product=>({...product,stockBase:product.stockBase-(items.get(product.sku)?.quantityBase ?? 0)})));
}

module.exports = {isStaffSale};
