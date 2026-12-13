'use strict';

const {randomUUID} = require('node:crypto');
const {z} = require('zod');
const rules = require('./rules');
const id = z.string().min(1).max(100);
const qty = z.number().int().min(1).max(10000000);
const price = z.number().int().min(1).max(100000000);
const mode = z.enum(['cash','upi']);
const billMode = z.enum(['cash','upi','udhaar']);
const command = z.discriminatedUnion('type', [
  z.object({type:z.literal('sale'), lines:z.array(z.object({sku:id, quantityBase:qty, price:price.optional(), name:z.string().trim().min(1).max(100).optional()})).min(1).max(100),
    mode:billMode, customerId:id.optional(), allowShort:z.boolean().default(false),
    discount:z.number().int().nonnegative().default(0), roundOff:z.number().int().min(-100000000).max(100000000).default(0)}),
  z.object({type:z.literal('customer'), name:z.string().trim().min(1).max(80), phone:z.string().regex(/^\+[1-9]\d{7,14}$/).optional(), address:z.string().trim().min(1).max(300).optional(),
    opening:z.number().int().nonnegative(), limit:z.number().int().nonnegative().optional()}),
  z.object({type:z.literal('payment'), customerId:id, amount:price, mode}),
  z.object({type:z.literal('expense'), description:z.string().trim().min(1).max(120), category:z.enum(['Transport','Utilities','Supplies','Staff','Rent','Food','Other']), amount:price, mode}),
  z.object({type:z.literal('restock'), sku:id, quantityBase:qty, cost:price.optional()}),
  z.object({type:z.literal('product'), sku:z.string().trim().min(1).max(40), originalSku:z.string().trim().min(1).max(40).nullish(),
    stockBase:z.number().int().min(0).max(10000000).optional(), name:z.string().trim().min(1).max(100), category:z.string().trim().min(1).max(50),
    unit:z.enum(['kg','L','pcs']), aliases:z.array(z.string().trim().min(1).max(150)).max(100),
    sell:price, buy:z.number().int().min(0).max(100000000), low:z.number().int().min(0).max(10000000)}),
  z.object({type:z.literal('reverse'), saleId:id, kind:z.enum(['void','partial']), undo:z.boolean().optional(),
    reason:z.string().trim().min(1).max(160), lines:z.array(z.object({sku:id,quantityBase:qty})).max(100)}),
  z.object({type:z.literal('settings'), storeName:z.string().trim().min(1).max(80), upiId:z.string().optional()}),
]);

function requireThat(value, message) {
  if (!value) throw Error(message);
}

function openCashDay(store, date) {
  requireThat(!store.cashDays?.find(record => record.day === date)?.closed, 'The cash day is closed.');
}

function recordSale(store, input, operationId, timestamp) {
  if (input.mode === 'cash') openCashDay(store,rules.dayKey(timestamp));
  const customer = store.customers?.find(entry => entry.id === input.customerId);
  requireThat(!input.customerId || customer, 'Choose a saved customer.');
  requireThat(input.mode !== 'udhaar' || customer, 'Choose a saved customer for Udhaar.');
  const items = input.lines.map(line => {
    const product = store.products.find(entry => entry.sku === line.sku);
    const custom = !product && line.sku.startsWith('CUSTOM-') && line.name && line.price;
    requireThat(product?.active || custom, 'An item in this draft is no longer available.');
    const short = product && product.stockBase < line.quantityBase;
    requireThat(!short || input.allowShort, 'Confirm the stock warning before recording this sale.');
    const unit = product?.unit ?? 'pcs';
    const sell = line.price ?? product?.sellPaise;
    const buy = product?.buyPaise ?? 0;
    if (product) {
      product.stockBase -= line.quantityBase;
      store.movements.push({id:randomUUID(),sku:product.sku,type:'sale',deltaBase:-line.quantityBase,
        saleId:operationId,unitSnapshot:unit,createdAtISO:timestamp,reason:'Confirmed sale'});
    }
    return {sku:line.sku,nameSnapshot:product?.name ?? line.name,unitSnapshot:unit,quantityBase:line.quantityBase,
      sellPaiseSnapshot:sell,buyPaiseSnapshot:buy,amountPaise:rules.lineAmount(sell,line.quantityBase,unit),
      costPaise:rules.lineAmount(buy,line.quantityBase,unit),...(custom ? {custom:true} : {}),
      ...(short ? {oversellApproved:true} : {}),...(product && line.price ? {listPaiseSnapshot:product.sellPaise} : {})};
  });
  const subtotal = items.reduce((total,item) => total + item.amountPaise,0);
  const total = subtotal - input.discount + input.roundOff;
  requireThat(total >= 0 && input.discount <= subtotal, 'Review the discount and round-off.');
  if (input.mode === 'udhaar' && customer.creditLimitPaise !== undefined) {
    requireThat(rules.customerBalance(customer.id,store) + total <= customer.creditLimitPaise, 'This bill exceeds the customer’s credit limit.');
  }
  const cost = items.reduce((total,item) => total + item.costPaise,0);
  const billNo = store.sales.length + 1;
  store.sales.push({id:operationId,billNo,status:'confirmed',createdAtISO:timestamp,storeName:store.settings.storeName,
    paymentMode:input.mode,items,totalPaise:total,costPaise:cost,grossProfitPaise:total-cost,
    ...(customer ? {customerId:customer.id,customerName:customer.name,...(customer.phone ? {customerPhone:customer.phone} : {})} : {}),
    ...(input.mode === 'udhaar' ? {dueDay:rules.shiftDay(rules.dayKey(timestamp),7)} : {}),
    ...(input.discount ? {discountPaise:input.discount} : {}),...(input.roundOff ? {roundOffPaise:input.roundOff} : {})});
  return {message:'Bill #' + billNo + ' recorded.', saleId:operationId};
}

function execute(store,input,operationId,role,timestamp = new Date().toISOString()) {
  requireThat(role === 'owner' || (role === 'staff' && input.type === 'sale'), 'Only the owner can make this change.');
  const today = rules.dayKey(timestamp);
  const next = structuredClone(store);
  let message;
  switch (input.type) {
    case 'sale': {
      const result = recordSale(next,input,operationId,timestamp);
      return {next,...result};
    }
    case 'customer': {
      const {name,phone,address,opening,limit} = input;
      requireThat(!phone || !next.customers?.some(customer=>customer.phone===phone),
        'A customer with this phone number already exists. Choose the existing customer.');
      (next.customers ??= []).push({id:operationId,name,phone,address,openingPaise:opening,
        creditLimitPaise:limit,openingPayments:[],createdAtISO:timestamp});
      message = name + ' added.';
      break;
    }
    case 'payment':
      if (input.mode === 'cash') openCashDay(next,today);
      rules.applyCustomerPayment(next,input.customerId,input.amount,input.mode,timestamp,operationId);
      message = 'Payment recorded against the oldest balance first.';
      break;
    case 'expense': {
      if (input.mode === 'cash') openCashDay(next,today);
      next.cashDays ??= [];
      let cash = next.cashDays.find(record => record.day === today);
      if (!cash) {
        cash = {day:today,expenses:[]};
        next.cashDays.push(cash);
      }
      cash.expenses.push({id:operationId,description:input.description,category:input.category,
        amountPaise:input.amount,mode:input.mode,createdAtISO:timestamp});
      message = 'Expense recorded.';
      break;
    }
    case 'restock': {
      const product = next.products.find(entry => entry.sku === input.sku && entry.active);
      requireThat(product, 'Select an active product.');
      product.stockBase += input.quantityBase;
      if (input.cost !== undefined) product.buyPaise = input.cost;
      next.movements.push({id:operationId,sku:product.sku,type:'restock',deltaBase:input.quantityBase,
        createdAtISO:timestamp,reason:'Stock replenishment'});
      message = product.name + ' restocked.';
      break;
    }
    case 'product': {
      const originalSku = input.originalSku === undefined ? input.sku : input.originalSku;
      const product = next.products.find(entry => entry.sku === originalSku);
      requireThat(!input.originalSku || product, 'This product is no longer available. Reopen the inventory item.');
      requireThat(!next.products.some(entry => entry !== product && entry.sku.toUpperCase() === input.sku.toUpperCase()),
        'SKU already exists. Use a unique SKU.');
      const unitChanged = !!product && product.unit !== input.unit;
      requireThat(!unitChanged || input.stockBase !== undefined, 'Enter current stock in the new unit.');
      const fields = {name:input.name,category:input.category,unit:input.unit,aliases:input.aliases,
        sellPaise:input.sell,buyPaise:input.buy,lowStockBase:input.low};
      if (!product) {
        next.products.push({sku:input.sku,active:true,stockBase:0,...fields});
        next.movements.push({id:randomUUID(),sku:input.sku,type:'opening',deltaBase:0,
          unitSnapshot:input.unit,createdAtISO:timestamp,reason:'Product registered'});
      } else {
        const {sku:oldSku,unit:oldUnit} = product;
        if (oldSku !== input.sku) {
          for (const sale of next.sales) {
            for (const item of sale.items) if (item.sku === oldSku) item.sku = input.sku;
            for (const entry of sale.returns ?? []) {
              for (const item of entry.items) if (item.sku === oldSku) item.sku = input.sku;
            }
          }
        }
        if (oldSku !== input.sku || unitChanged) {
          for (const move of next.movements) {
            if (move.sku !== oldSku) continue;
            move.sku = input.sku;
            if (unitChanged) move.unitSnapshot ??= oldUnit;
          }
        }
        if (unitChanged) {
          product.stockBase = input.stockBase;
          next.movements.push({id:randomUUID(),sku:input.sku,type:'unit change',deltaBase:0,stockBase:input.stockBase,
            unitSnapshot:input.unit,createdAtISO:timestamp,reason:'Sale unit changed from '+oldUnit+' to '+input.unit});
        }
        Object.assign(product,fields,{sku:input.sku});
      }
      message = 'Product saved.';
      break;
    }
    case 'reverse': {
      const sale = next.sales.find(entry => entry.id === input.saleId);
      requireThat(sale && rules.dayKey(sale.createdAtISO) === today, 'Choose a bill from today.');
      requireThat(!input.undo || (input.kind === 'void' && Date.parse(timestamp)-Date.parse(sale.createdAtISO) <= 60000),
        'The one-minute undo window has ended.');
      if (input.kind === 'partial') {
        const quantities = rules.returnedQuantities(sale);
        const distinct = new Set();
        for (const line of input.lines) {
          const item = sale.items.find(entry => entry.sku === line.sku);
          requireThat(item && !distinct.has(line.sku) &&
            line.quantityBase <= item.quantityBase-(quantities.get(line.sku) ?? 0), 'Review the items and their remaining quantities.');
          distinct.add(line.sku);
        }
      }
      const reversed = rules.reverse(next,input.saleId,input.kind,input.reason,
        new Map(input.lines.map(line => [line.sku,line.quantityBase])));
      const updated = reversed.sales.find(entry => entry.id === input.saleId);
      const credit = rules.saleRevenue(sale)-rules.saleRevenue(updated);
      const refund = sale.paymentMode === 'udhaar' ? Math.max(0,credit-rules.udhaarBalance(sale)) : credit;
      message = (input.kind === 'void' ? 'Bill voided.' : 'Return recorded.') +
        (refund ? ' Refund ₹' + (refund/100).toFixed(2) + ' separately.' : '');
      return {next:reversed,message};
    }
    case 'settings':
      next.settings.storeName = input.storeName;
      if (input.upiId) next.settings.upiId = input.upiId;
      else delete next.settings.upiId;
      message = 'Store settings saved.';
      break;
  }
  return {next,message};
}

module.exports = {command, execute, recordSale};
