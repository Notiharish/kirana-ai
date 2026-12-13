'use strict';

const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

// Load the shared browser rules without starting the legacy interface.
const scope = vm.createContext({crypto: webcrypto});
for (const file of ['gst-model.js', 'purchase-model.js', 'store-model.js',
  'panels/voice-vocabulary.js', 'panels/order-parser.js', 'panels/customers.js',
  'panels/home.js', 'panels/billing-checkout.js']) {
  vm.runInContext(readFileSync(join(__dirname, '..', file), 'utf8'), scope, {filename:file});
}
module.exports = vm.runInContext(`let state;
const billNumber = (index, sale) => "#" + String(sale.billNo ?? index + 1).padStart(6, "0");
(() => {
  return {parseOrder, parseDraftEdit, parseBillingFollowUp, productAliases, tokens, numeric, seed, validateState, baseQty, lineAmount, unitScale, dayKey,
    shiftDay, saleRevenue, saleCost, saleIsActive, netSaleItems, returnedQuantities, customerBalance, udhaarBalance,
    applyCustomerPayment, statement: (store,id) => { state = store; return customerStatement(id); },
    reverse: (store,id,kind,reason,lines) => { state = store; return reverseSale(id,kind,reason,lines); }};
})()`, scope);
