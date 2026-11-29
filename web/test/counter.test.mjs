import {describe,expect,it} from 'vitest';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
const require = createRequire(import.meta.url);
const {demoStore} = require('../../transformation/demo.js');
const {parseIntent,summary} = require('../../transformation/intents.js');
const {execute} = require('../../transformation/commands.js');
const rules = require('../../transformation/rules.js');

function apply(store,input,role='owner',timestamp) {
  const result=execute(store,input,randomUUID(),role,timestamp);
  rules.validateState(result.next);
  return result;
}
function order(text,store,options={}) {
  const intent=parseIntent(text,store);
  expect(intent.issues).toEqual([]);
  return {type:'sale',lines:intent.lines,mode:intent.mode??'cash',discount:0,roundOff:0,...options};
}

describe('transformation workflows',()=>{
  it('seeds an isolated 40-product, eight-customer, seven-day demo and totals the order at ₹265',()=>{
    const store=demoStore();
    expect(store.products).toHaveLength(40);
    expect(store.customers).toHaveLength(8);
    expect(new Set(store.sales.map(sale=>rules.dayKey(sale.createdAtISO))).size).toBe(7);
    const {next}=apply(store,order('2 kilo chawal, 1 litre tel, 3 Parle-G, cash',store));
    expect(next.sales.at(-1).totalPaise).toBe(26500);
    expect(next.products[0].stockBase).toBe(store.products[0].stockBase-2000);
  });
  it.each([
    ['दो किलो चावल',2000],
    ['రెండు కిలోలు బియ్యం',2000],
    ['ಎರಡು ಕಿಲೋ ಅಕ್ಕಿ',2000],
    ['Dhai kilo atta',2500],
    ['Paav bhar dal',250],
    ['Do dozen anda',24],
    ['50 rupaye ka tel',350],
  ])('parses %s into base units', (phrase,base)=>{
    expect(order(phrase,demoStore()).lines[0].quantityBase).toBe(base);
  });
  it('offers choices for ambiguous oil and customer names', () => {
    const store=demoStore();
    store.customers.push({...store.customers[0],id:'second',phone:undefined});
    expect(parseIntent('oil price',store).type).toBe('price');
    expect(parseIntent('price of oil',store).items).toHaveLength(2);
    expect(parseIntent('Ramesh ka kitna baaki',store).items).toHaveLength(2);
  });
  it('records account payments and applies them to the oldest balance',()=>{
    const store=demoStore();
    const id=store.customers[0].id;
    const original=rules.customerBalance(id,store);
    const {next}=apply(store,{type:'payment',customerId:id,amount:8000,mode:'upi'});
    expect(rules.customerBalance(id,next)).toBe(original-8000);
    expect(next.customers[0].openingPayments[0].amountPaise).toBe(8000);
    expect(()=>apply(store,{type:'payment',customerId:id,amount:original+1,mode:'cash'})).toThrow();
    expect(parseIntent('Lakshmi ne UPI se 100 bheja',store)).toMatchObject({type:'payment',amount:10000,mode:'upi'});
  });
  it('restocks with an updated cost and rolls up an expense',()=>{
    const store=demoStore();
    const restocked=apply(store,{type:'restock',sku:store.products[0].sku,quantityBase:1000,cost:4500}).next;
    expect(restocked.products[0].buyPaise).toBe(4500);
    expect(restocked.sales.at(-1).items[0].buyPaiseSnapshot).toBe(store.sales.at(-1).items[0].buyPaiseSnapshot);
    const next=apply(restocked,{type:'expense',description:'Delivery',amount:2000,category:'Transport',mode:'cash'}).next;
    const report=summary(next,'today');
    expect(report.spent).toBe(2000);
    expect(report.net).toBe(report.gross-2000);
    expect(()=>apply(store,{type:'expense',description:'Delivery',amount:2000,category:'Transport',mode:'cash'},'staff')).toThrow();
  });
  it('returns one item on an Udhaar bill and restores only that quantity',()=>{
    const store=demoStore();
    const customerId=store.customers[0].id;
    const {next:sold,saleId}=apply(store,order('3 Parle-G',store,{mode:'udhaar',customerId}));
    const sku=store.products[2].sku;
    const {next}=apply(sold,{type:'reverse',saleId,kind:'partial',reason:'Returned one packet',lines:[{sku,quantityBase:1}]});
    expect(next.products[2].stockBase).toBe(store.products[2].stockBase-2);
    expect(rules.customerBalance(customerId,next)).toBe(rules.customerBalance(customerId,store)+1000);
    expect(()=>apply(next,{type:'reverse',saleId,kind:'partial',reason:'Exceeds bill',lines:[{sku,quantityBase:3}]})).toThrow();
  });
  it('records a custom item, changed price, discount, and round-off as one bill',()=>{
    const store=demoStore();
    const sku=store.products[2].sku;
    const command={type:'sale',lines:[{sku,quantityBase:3,price:400},{sku:'CUSTOM-other',name:'Other item',quantityBase:1,price:3000}],
      mode:'cash',discount:500,roundOff:-200};
    const {next}=apply(store,command);
    const sale=next.sales.at(-1);
    expect(sale.totalPaise).toBe(3500);
    expect(sale.items[1].custom).toBe(true);
    expect(next.movements.filter(move=>move.saleId===sale.id)).toHaveLength(1);
  });
  it('requires explicit stock override and keeps negative inventory visible',()=>{
    const store=demoStore();
    const command=order('Do dozen anda',store);
    expect(()=>apply(store,command)).toThrow(/stock warning/);
    const {next}=apply(store,{...command,allowShort:true});
    expect(next.products.find(product=>product.sku==='DEMO-21').stockBase).toBe(-22);
    expect(next.sales.at(-1).items[0].oversellApproved).toBe(true);
  });
  it('classifies common counter phrases without a model',()=>{
    const store=demoStore();
    expect(parseIntent('Bijli bill 1800',store)).toMatchObject({type:'expense',amount:180000,category:'Utilities'});
    expect(parseIntent('Chawal 50 kilo aaya, khareed 48 rupaye kilo',store))
      .toMatchObject({type:'restock',cost:4800,lines:[{quantityBase:50000}]});
    expect(parseIntent('Naya customer Sita, phone 9876543210',store)).toMatchObject({type:'customerAdd',name:'Sita'});
  });
  it('limits void and undo to the planned windows',()=>{
    const store=demoStore();
    const last=store.sales.at(-1);
    const input={type:'reverse',saleId:last.id,kind:'void',reason:'Undo',lines:[],undo:true};
    expect(apply(store,input).next.sales.at(-1).reversal.kind).toBe('void');
    expect(()=>apply(store,input,'owner',new Date(Date.parse(last.createdAtISO)+61000).toISOString())).toThrow();
    expect(()=>apply(store,{...input,saleId:store.sales.at(-2).id})).toThrow();
  });
});
