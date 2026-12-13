import {describe,expect,it} from 'vitest';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {cartTotal,editDraft,emptyDraft} from '../src/billing';
const require = createRequire(import.meta.url);
const {demoStore} = require('../../transformation/demo.js');
const {parseIntent,summary} = require('../../transformation/intents.js');
const {command,execute} = require('../../transformation/commands.js');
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
  it.each([
    ['వంద',100],['రెండొందల',200],['మూడొందల',300],['నాలుగొందల',400],
    ['ఐదు వందల',500],['ఆరు వందల',600],['ఏడు వందల',700],['ఎనిమిది వందల',800],['తొమ్మిది వందల',900],
  ])('recognizes %s grams in Telugu orders and draft edits',(words,quantityBase)=>{
    const store=demoStore();
    const line={sku:'KAI-001',quantityBase};
    for (const text of [`${words} గ్రాములు బియ్యం`,`బియ్యం ${words} గ్రాములు`]) {
      expect(order(text,store).lines).toEqual([line]);
    }
    expect(rules.parseBillingFollowUp(`బియ్యం ${words} గ్రాములకు మార్చండి`,store.products,[line.sku]))
      .toEqual({type:'quantity',...line});
  });
  it('adds and corrects items over successive billing turns without replacing the draft',()=>{
    const store=demoStore();
    const initial={...emptyDraft,mode:'upi',lines:order('2 kg rice and 1 litre sunflower oil',store).lines};
    const followUp=(text,draft)=>rules.parseBillingFollowUp(text,store.products,draft.lines.map(line=>line.sku));

    const added=editDraft(initial,followUp('Add two Parle-G packets',initial));
    expect(cartTotal(added,store)).toBe(26000);
    const corrected=editDraft(added,followUp('Make the rice 500 grams',added));
    expect(cartTotal(corrected,store)).toBe(17750);
    expect(corrected.mode).toBe('upi');
    expect(corrected.lines).toEqual([
      {sku:'KAI-001',quantityBase:500},{sku:'KAI-002',quantityBase:1000},{sku:'KAI-003',quantityBase:2},
    ]);
    const more=editDraft(corrected,followUp('రెండు పార్లే జీ ప్యాకెట్లు కూడా చేర్చండి',corrected));
    expect(more.lines).toHaveLength(3);
    expect(more.lines.at(-1).quantityBase).toBe(4);
    expect(()=>followUp('Add two Parle-G packets and one litre rice',more)).toThrow(/Unit does not match/);
    expect(followUp('Add 1 litre oil',more)).toMatchObject({
      type:'clarifyAddition',lines:[],repairs:[{message:expect.stringMatching(/Ambiguous product/)}],
    });
    expect(followUp('Haan',more)).toBeNull();
  });
  it('asks which oil in Telugu and Hinglish and only adds the selected product',()=>{
    const store=demoStore();
    const initial={...emptyDraft,mode:'upi',lines:order('500 grams rice',store).lines};
    const expected=[
      {sku:'KAI-002',quantityBase:1000},{sku:'KAI-010',quantityBase:1000},{sku:'DEMO-35',quantityBase:1000},
    ];
    for (const phrase of ['1 litre tel','ఒక లీటరు నూనె','एक लीटर तेल']) {
      const intent=parseIntent(phrase,store);
      expect(intent.lines).toEqual([]);
      expect(intent.repairs[0].options).toEqual(expected);
      expect(intent.repairs[0].choices.map(product=>product.name)).toEqual(['Sunflower oil','Groundnut oil','Coconut oil']);
    }
    const addition=rules.parseBillingFollowUp('Add 1 litre tel and two Parle-G packets',store.products,['KAI-001']);
    expect(addition.type).toBe('clarifyAddition');
    const selected=addition.repairs[0].options.find(line=>line.sku==='KAI-010');
    const clarified=editDraft(initial,{type:'add',lines:[...addition.lines,selected]});
    expect(clarified.lines).toEqual([{sku:'KAI-001',quantityBase:500},{sku:'KAI-003',quantityBase:2},selected]);
    expect(clarified.mode).toBe('upi');
    expect(initial.lines).toEqual([{sku:'KAI-001',quantityBase:500}]);
    const mismatch=parseIntent('ఒక లీటరు బియ్యం',store);
    expect(mismatch.lines).toEqual([]);
    expect(mismatch.repairs[0]).toMatchObject({code:'order-unit',message:expect.stringMatching(/Rice\. Use kilograms or grams/)});
    expect(()=>rules.parseBillingFollowUp('బియ్యం ఒక లీటరు చేయండి',store.products,['KAI-001']))
      .toThrow(/Rice\. Use kilograms or grams/);
    const oneOil={...store,products:store.products.filter(product=>!['KAI-010','DEMO-35'].includes(product.sku))};
    expect(order('1 litre tel',oneOil).lines).toEqual([expected[0]]);
  });
  it('takes a Telugu order through additions, quantity correction, UPI and confirmation',()=>{
    const store=demoStore();
    const initial=order('రెండు కిలోల బియ్యం, ఒక లీటరు పొద్దుతిరుగుడు నూనె',store);
    let draft={...emptyDraft,lines:initial.lines};
    for (const text of ['రెండు పార్లే జీ ప్యాకెట్లు కూడా చేర్చండి','బియ్యం అర కిలోకి మార్చండి']) {
      const edit=rules.parseBillingFollowUp(text,store.products,draft.lines.map(line=>line.sku));
      draft=editDraft(draft,edit);
    }
    const payment=parseIntent('యూపీఐ',store);
    expect(payment).toEqual({type:'mode',mode:'upi'});
    expect(parseIntent('అవును',store)).toEqual({type:'confirm'});
    const {next}=apply(store,command.parse({type:'sale',...draft,mode:payment.mode,customerId:undefined}));
    expect(next.sales.at(-1)).toMatchObject({totalPaise:17750,paymentMode:'upi'});
    expect(next.movements.slice(-3).map(move=>move.deltaBase)).toEqual([-500,-1000,-2]);
  });
  it('interprets voice edits against the current bill items with compatible units',()=>{
    const products=demoStore().products;
    const draft=products.filter(product=>['KAI-001','KAI-002','KAI-003'].includes(product.sku));
    expect(rules.parseDraftEdit('Change rice to 500 grams',draft)).toEqual({type:'quantity',sku:'KAI-001',quantityBase:500});
    expect(rules.parseDraftEdit('బియ్యం రెండు కిలోలు చేయండి',draft)).toEqual({type:'quantity',sku:'KAI-001',quantityBase:2000});
    expect(rules.parseDraftEdit('Set rice price to 60 rupees',draft)).toEqual({type:'price',sku:'KAI-001',price:6000});
    expect(rules.parseDraftEdit('Remove Parle-G',draft)).toEqual({type:'remove',sku:'KAI-003'});
    expect(rules.parseDraftEdit('Make the oil 2 litre',draft)).toEqual({type:'quantity',sku:'KAI-002',quantityBase:2000});
    expect(()=>rules.parseDraftEdit('Make the oil 2 litre',products)).toThrow(/Several bill items/);
    expect(()=>rules.parseDraftEdit('Change rice to 1 litre',draft)).toThrow(/Unit does not match/);
    expect(()=>rules.parseDraftEdit('Remove Groundnut oil',draft)).toThrow(/already on this bill/);
    expect(()=>rules.parseDraftEdit('2 kilo rice',draft)).toThrow(/Change rice/);
    expect(()=>rules.parseDraftEdit('Haan',draft)).toThrow(/Change rice/);
  });
  it('updates SKU, name, category and unit across the demo catalog with reconciled stock',()=>{
    const store=demoStore();
    for (const product of store.products) {
      const nextUnit = product.unit==='pcs' ? 'kg' : 'pcs';
      const input = command.parse({type:'product',originalSku:product.sku,sku:'NEW-'+product.sku,
        name:'Updated '+product.name,category:'Updated category',unit:nextUnit,stockBase:25,
        aliases:product.aliases,buy:product.buyPaise,sell:product.sellPaise,low:10});
      const {next}=apply(store,input);
      expect(next.products).toHaveLength(store.products.length);
      expect(next.products.find(entry=>entry.sku===input.sku)).toMatchObject({
        name:input.name,category:input.category,unit:nextUnit,stockBase:25,lowStockBase:10,
      });
      expect(next.movements.some(move=>move.sku===product.sku)).toBe(false);
      expect(next.movements.at(-1)).toMatchObject({sku:input.sku,type:'unit change',stockBase:25});
      const historicalItem = store.sales.flatMap(sale=>sale.items).find(item=>item.sku===product.sku);
      if (historicalItem) {
        expect(next.sales.flatMap(sale=>sale.items)).toContainEqual({...historicalItem,sku:input.sku});
      }
    }
  });
  it('registers a product with opening stock and rejects duplicate SKUs and unit changes without a stock count',()=>{
    const store=demoStore();
    const input={type:'product',originalSku:null,sku:'NEW-PRODUCT',name:'New product',category:'Bakery',
      unit:'pcs',aliases:[],buy:500,sell:1000,low:3};
    const {next}=apply(store,input);
    expect(next.movements.at(-1)).toMatchObject({sku:input.sku,type:'opening',deltaBase:0});
    expect(()=>apply(next,{...input,sku:input.sku.toLowerCase()})).toThrow(/SKU already exists/);
    expect(()=>apply(next,{...input,originalSku:input.sku,unit:'kg'})).toThrow(/current stock/);
  });
  it('seeds an isolated 40-product, 18-customer, seven-day demo and totals the order at ₹265',()=>{
    const store=demoStore();
    expect(store.products).toHaveLength(40);
    expect(store.customers).toHaveLength(18);
    expect(store.customers.slice(8).every(customer=>rules.customerBalance(customer.id,store)>0)).toBe(true);
    expect(new Set(store.sales.map(sale=>rules.dayKey(sale.createdAtISO))).size).toBe(7);
    const {next}=apply(store,order('2 kilo chawal, 1 litre sunflower oil, 3 Parle-G, cash',store));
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
    ['50 rupaye ka sunflower oil',350],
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
