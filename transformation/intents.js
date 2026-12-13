'use strict';

const Fuse = require('fuse.js');
const rules = require('./rules');

const categories = {chai:'Food',food:'Food',auto:'Transport',bijli:'Utilities',wages:'Staff',petrol:'Transport',diesel:'Transport',delivery:'Transport',transport:'Transport',
  electricity:'Utilities',water:'Utilities',internet:'Utilities',rent:'Rent',salary:'Staff',bags:'Supplies'};
const clean = text => text.trim().replace(/[.!?।॥]+$/u,'').trim();
const key = text => rules.tokens(text).join(' ');
const isConfirm = text => /^(yes|confirm|haan|han|हाँ|हां|అవును|ಹೌದು)$/i.test(clean(text));
const isCancel = text => /^(no|cancel|nahi|nahin|नहीं|కాదు|ಇಲ್ಲ)$/i.test(clean(text));

function suggest(items, query, names) {
  const name = key(query);
  const entries = items.map(item => ({item,keys:names(item).filter(Boolean).map(key)}));
  const exact = entries.filter(entry => entry.keys.includes(name));
  if (exact.length) return {items:exact.map(entry=>entry.item),exact:true};
  const prefix = entries.filter(entry => entry.keys.some(value=>value.startsWith(name+' ')));
  const candidates = prefix.length ? prefix : new Fuse(entries,{keys:['keys'],threshold:0.28}).search(name,{limit:4}).map(result=>result.item);
  return {items:candidates.map(entry=>entry.item),exact:false};
}
const customerNames = customer => [customer.name,customer.phone,...customer.aliases ?? []];
const productNames = product => [product.sku,...rules.productAliases(product)];
const cashModes = {cash:'cash',upi:'upi',udhaar:'udhaar',उधार:'udhaar',నగదు:'cash',నగదుగా:'cash',క్యాష్:'cash',ನಗದು:'cash',
  యూపీఐ:'upi',యూపీఐలో:'upi','యు పి ఐ':'upi',ఉధార్:'udhaar',ఉధారం:'udhaar',ఉధారంగా:'udhaar',బాకీ:'udhaar'};
const paySuffix = new RegExp('(?:[,\\s]+)('+Object.keys(cashModes).join('|')+')$','iu');
const moneyWords = /(?:₹|rs\.?|rupees?|rupaye|रुपये|रुपए|రూపాయలు|ರೂಪಾಯಿ)/giu;

function billChoices(parsed, products) {
  return (parsed.repairs ?? []).map(repair => ({message:repair.message, name:repair.name, quantity:repair.amount ?? repair.quantity,
    unit:repair.unit,code:repair.code,options:repair.options,choices:(repair.suggestions ?? []).map(choice => products.find(product=>product.sku === (choice.sku ?? choice))).filter(Boolean)}));
}

function parseIntent(original, store) {
  const text = clean(original);
  const customers = store.customers ?? [];
  const products = store.products.filter(product=>product.active);
  const customer = (type,name,rest={}) => ({type,...rest,
    ...suggest(customers,name,customerNames),query:name});
  const product = (type,name,rest={}) => ({type,...rest,
    ...suggest(products,name,productNames),query:name});
  if (isConfirm(text)) return {type:'confirm'};
  if (isCancel(text)) return {type:'cancel'};
  if (/^(?:aaj ka hisaab(?: batao)?|आज का हिसाब(?: बताओ)?|today(?:'s)? (?:sales|summary)|నేటి అమ్మకాలు|ಇಂದಿನ ಮಾರಾಟ)$/iu.test(text)) return {type:'summary',period:'today'};
  if (/^(?:kal ka hisaab(?: batao)?|कल का हिसाब(?: बताओ)?|yesterday(?:'s)? (?:sales|summary)|నిన్నటి అమ్మకాలు|ನಿನ್ನೆಯ ಮಾರಾಟ)$/iu.test(text)) return {type:'summary',period:'yesterday'};
  if (/^(?:qr(?: dikhao| code)?|show (?:the )?qr|क्यूआर दिखाओ|క్యూఆర్ చూపించు|ಕ್ಯೂಆರ್ ತೋರಿಸಿ)$/iu.test(text)) return {type:'qr'};
  if (/^(?:low stock|what is low(?: on stock)?|kam stock|कम स्टॉक|kya khatam ho raha hai|తక్కువ స్టాక్|ಕಡಿಮೆ ಸ್ಟಾಕ್)$/iu.test(text)) return {type:'low'};
  if (/^(?:total kitna udhaar baaki hai|total udhaar|total outstanding)$/iu.test(text)) return {type:'totalDue'};
  if (/^(?:kisko kitna dena hai|list dues|who owes money)$/iu.test(text)) return {type:'dueList'};
  if (/^(?:last bill cancel|cancel last bill|void last bill)$/iu.test(text)) return {type:'reverse',kind:'void',last:true};
  if (/^(?:nahi,? cancel|no,? cancel)$/iu.test(text)) return {type:'cancel'};
  if (/^undo(?: last bill)?$/i.test(text)) return {type:'reverse',kind:'void',undo:true};
  let match = /^(.+?) ka last bill cancel$/iu.exec(text);
  if (match) return {type:'reverse',kind:'void',last:true,customer:customer('customerChoice',match[1])};
  match = /^(.+?) (?:wapas|वापस|తిరిగి|ಹಿಂತಿರುಗಿಸಿ)$/iu.exec(text);
  if (match) return {type:'reverse',kind:'partial',last:true,order:match[1]};
  match = /^(?:naya customer|new customer|नया ग्राहक) (.+?)(?:,?\s+(?:phone|mobile)\s+(\+?[0-9]+))?$/iu.exec(text);
  if (match) return {type:'customerAdd',name:match[1],phone:match[2]};
  match = /^(?:void|cancel) (?:the )?(?:bill )?#?(\d+)$/i.exec(text);
  if (match) return {type:'reverse',kind:'void',number:Number(match[1])};
  match = /^(?:return|refund) (.+?) (?:from|on) (?:bill )?#?(\d+)$/i.exec(text);
  if (match) {
    const parsed = rules.parseOrder(match[1],products);
    return {type:'reverse',kind:'partial',number:Number(match[2]),lines:parsed.lines,issues:parsed.issues};
  }
  match = /^(?:price (?:of |for )?|how much (?!stock\b)(?:is |for )?)(.+?)(?: cost)?$/iu.exec(text)
    ?? /^(.+?) (?:price|ka bhaav|ka rate|का भाव|ధర|ಬೆಲೆ)$/iu.exec(text);
  if (match) return product('price',match[1]);
  match = /^(?:stock (?:of |for )?|how much stock (?:of |for )?)(.+)$/iu.exec(text)
    ?? /^(.+?) (?:kitna stock|kitna bacha|कितना स्टॉक|స్టాక్ ఎంత|ದಾಸ್ತಾನು ಎಷ್ಟು)$/iu.exec(text);
  if (match) return product('stock',match[1]);
  match = /^(.+?) (?:ka kitna baaki|का कितना बाकी|balance|బాకీ ఎంత|ಬಾಕಿ ಎಷ್ಟು)$/iu.exec(text) ?? /^balance (?:for |of )?(.+)$/iu.exec(text);
  if (match) return customer('balance',match[1]);
  match = /^(.+?) (?:ko yaad dilao|को याद दिलाओ)$/iu.exec(text) ?? /^(?:remind|send reminder to) (.+)$/iu.exec(text);
  if (match) return customer('reminder',match[1]);
  match = /^(.+?) ne (upi|cash) se (.+?) (?:bheja|diye|diya)$/iu.exec(text);
  if (match) return customer('payment',match[1],{amount:spokenPaise(match[3].replace(moneyWords,'')),mode:match[2].toLowerCase()});
  match = /^(.+?) (?:paid|ne diye|ने दिए|చెల్లించారు|ಪಾವತಿಸಿದರು) (.+)$/iu.exec(text)
    ?? /^(.+?) ne (.+?) (?:diye|diya|de diye)$/iu.exec(text);
  if (match) {
    const suffix = paySuffix.exec(match[2]);
    const amountText = (suffix ? match[2].slice(0,suffix.index) : match[2]).replace(moneyWords,'').trim();
    return customer('payment',match[1],{amount:spokenPaise(amountText),mode:cashModes[suffix?.[1].toLowerCase()] ?? 'cash'});
  }
  match = /^(?:expense|kharcha|खर्च|ఖర్చు|ಖರ್ಚು)\s+(.+)$/iu.exec(text)
    ?? /^(.+?) (?:kharcha|खर्च|ఖర్చు|ಖರ್ಚು)$/iu.exec(text)
    ?? /^((?:chai|bijli bill|auto ka|rent|salary|petrol) .+)$/iu.exec(text);
  if (match) {
    const suffix = paySuffix.exec(match[1]);
    const words = rules.tokens((suffix ? match[1].slice(0,suffix.index) : match[1]).replace(moneyWords,''));
    const index = words.findIndex(word=>rules.numeric(word)!==null);
    const description = words.filter((_,position)=>position!==index).join(' ') || 'Shop expense';
    const category = Object.keys(categories).find(word => description.includes(word));
    return {type:'expense',amount:spokenPaise(words[index]),description,category:categories[category] ?? 'Other',
      mode:cashModes[suffix?.[1].toLowerCase()] ?? 'cash'};
  }
  const delivered = /^(.+?) (?:aaye|aaya|आया|आए)(?:,?\s+khareed (.+))?$/iu.exec(text);
  if (delivered) {
    const parsed = rules.parseOrder(delivered[1],products);
    return {type:'restock',lines:parsed.lines,issues:parsed.issues,cost:delivered[2] ? spokenPaise(delivered[2].replace(moneyWords,'')) : null};
  }
  match = /^(?:restock|received stock|स्टॉक जोड़ो|స్టాక్ చేర్చు|ದಾಸ್ತಾನು ಸೇರಿಸಿ) (.+)$/iu.exec(text);
  if (match) {
    const cost = /(?:\s+(?:at|cost)\s+)(.+)$/i.exec(match[1]);
    const parsed = rules.parseOrder(cost ? match[1].slice(0,cost.index) : match[1],products);
    return {type:'restock',lines:parsed.lines,issues:parsed.issues,cost:cost ? spokenPaise(cost[1].replace(moneyWords,'')) : null};
  }
  match = /^(?:make|change) (?:the )?(.+?) (?:to )?((?:\d|half|one|two|three|dedh|dhai).*)$/i.exec(text);
  if (match) return product('change',match[1],{quantity:match[2]});
  match = /^(?:remove|delete) (.+)$/iu.exec(text) ?? /^(.+?) (?:hata do|हटा दो|తీసేయి|ತೆಗೆದುಹಾಕಿ)$/iu.exec(text);
  if (match) return product('remove',match[1]);
  const suffix = paySuffix.exec(text);
  const mode = cashModes[suffix?.[1].toLowerCase()];
  let order = suffix ? text.slice(0,suffix.index) : text;
  let named;
  if (mode === 'udhaar') {
    const credit = /^(.+?) (?:ko|को|కి|ಗೆ) (.+)$/iu.exec(order);
    if (credit) {
      named = customer('customerChoice',credit[1]);
      order = credit[2];
    }
  }
  if (mode && !order.trim()) return {type:'mode',mode};
  if (Object.hasOwn(cashModes,text.toLowerCase())) return {type:'mode',mode:cashModes[text.toLowerCase()]};
  const parsed = rules.parseOrder(order,products,{budgetIncrement:50});
  return {type:'order',lines:parsed.lines,issues:parsed.issues,repairs:billChoices(parsed,products),mode,customer:named};
}

function spokenPaise(text) {
  const amount = rules.numeric(rules.tokens(text ?? '')[0]);
  if (amount === null || !Number.isFinite(amount) || amount <= 0 || amount > 1000000) return null;
  return Math.round(amount*100);
}

function summary(store, period) {
  const day = rules.shiftDay(rules.dayKey(),period === 'yesterday' ? -1 : 0);
  const bills = store.sales.filter(sale=>rules.dayKey(sale.createdAtISO)===day && rules.saleIsActive(sale));
  const split = {cash:0,upi:0,udhaar:0,unrecorded:0};
  const items = new Map();
  let total = 0;
  let cost = 0;
  for (const bill of bills) {
    const revenue = rules.saleRevenue(bill);
    total += revenue;
    cost += rules.saleCost(bill);
    split[bill.paymentMode ?? 'unrecorded'] += revenue;
    for (const item of rules.netSaleItems(bill)) {
      const entry = items.get(item.sku) ?? {name:item.nameSnapshot,quantity:0,unit:item.unitSnapshot,revenue:0};
      entry.quantity += item.quantityBase;
      entry.revenue += item.amountPaise;
      items.set(item.sku,entry);
    }
  }
  const expenses = store.cashDays?.find(record=>record.day===day)?.expenses ?? [];
  const spent = expenses.reduce((sum,expense)=>sum+expense.amountPaise,0);
  const opening = (store.customers ?? []).reduce((sum,customer)=>sum+customer.openingPaise-customer.openingPayments.reduce((paid,payment)=>paid+payment.amountPaise,0),0);
  const outstanding = opening+store.sales.reduce((sum,sale)=>sum+rules.udhaarBalance(sale),0);
  return {day,bills:bills.length,total,split,top:[...items.values()].sort((a,b)=>b.revenue-a.revenue).slice(0,3),
    outstanding,expenses,spent,gross:total-cost,net:total-cost-spent};
}

module.exports = {parseIntent,summary,billChoices};
