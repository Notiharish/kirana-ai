'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const vm = require('node:vm');
const root = resolve(__dirname,'..');
const app = vm.createContext({});
for (const file of ['gst-model.js','purchase-model.js','store-model.js','panels/voice-vocabulary.js','panels/order-parser.js']) {
  vm.runInContext(readFileSync(resolve(root,file),'utf8'),app,{filename:file});
}
const parse = vm.runInContext('(utterance, products = seed().products) => parseOrder(utterance,products)',app);
const cases = JSON.parse(readFileSync(resolve(root,'voice-training/evaluation/v1_parser_regression_cases.json'),'utf8'));
const normalize = lines => [...lines].sort((left,right)=>left.sku.localeCompare(right.sku));
const failures = [];
for (const entry of cases) {
  const result = parse(entry.utterance);
  if (JSON.stringify(normalize(result.lines))!==JSON.stringify(normalize(entry.expected_lines)) ||
      result.issues.length!==entry.expected_issue_count) {
    failures.push({utterance:entry.utterance,expected:entry.expected_lines,actual:result.lines,issues:result.issues});
  }
}
assert.equal(failures.length,0,JSON.stringify(failures.slice(0,10),null,2));

const mixed = parse('పావుకిలో biyyam and दो पैकेट Parle-G');
assert.equal(mixed.issues.length,0);
assert.equal(JSON.stringify(normalize(mixed.lines)),JSON.stringify([
  {sku:'KAI-001',quantityBase:250},{sku:'KAI-003',quantityBase:2},
]));
for (const utterance of ['two litres oil','one shampoo','two pieces Rice','-2 kg rice','కాల్ కిలో బియ్యం']) {
  const result = parse(utterance);
  assert.equal(result.lines.length,0,utterance);
  assert.ok(result.issues.length>0,utterance);
}
const mismatchedCatalog = [{sku:'KAI-001',name:'Other grain',unit:'kg',aliases:[],active:true}];
assert.equal(parse('quarter kilo biyyam',mismatchedCatalog).lines.length,0);
const suggestions = vm.runInContext("productAliases({name:'Rice',aliases:['rice']})",app);
assert.ok(suggestions.includes('బియ్యం'),'The product editor can suggest aliases before a SKU or unit is chosen.');

const screenshotOrder = parse('చిల్లీ పౌడర్ వంద గ్రాములు, రైస్ ఐదు కిలోలు.');
assert.equal(screenshotOrder.issues.length,0);
assert.equal(JSON.stringify(normalize(screenshotOrder.lines)),JSON.stringify([
  {sku:'KAI-001',quantityBase:5000},{sku:'KAI-020',quantityBase:1},
]));
const curdOrder = parse('హాఫ్ కిలో పెరుగు.');
assert.equal(curdOrder.issues.length,0);
assert.equal(curdOrder.lines[0]?.sku,'KAI-011');
assert.equal(curdOrder.lines[0]?.quantityBase,500);
const sizeOnly = parse('chilli powder 100g');
assert.equal(sizeOnly.lines[0]?.quantityBase,1);
assert.equal(sizeOnly.issues.length,0);
const packetCount = parse('chilli powder 100g 2 packets');
assert.equal(packetCount.lines[0]?.quantityBase,2);
assert.equal(packetCount.issues.length,0);
assert.equal(parse('చిల్లీ పౌడర్ 200 గ్రాములు').lines.length,0);

const variants = [
  {sku:'PACK-100',name:'Chilli powder 100g',unit:'pcs',aliases:['chilli powder'],active:true},
  {sku:'PACK-200',name:'Chilli powder 200g',unit:'pcs',aliases:['chilli powder'],active:true},
];
assert.equal(parse('chilli powder 200 grams',variants).lines[0]?.sku,'PACK-200');
const withLoose = [...variants,{sku:'LOOSE',name:'Chilli powder',unit:'kg',aliases:[],active:true}];
for (const utterance of ['chilli powder 100 grams','chilli powder 100g']) {
  const result = parse(utterance,withLoose);
  assert.equal(result.lines.length,0,utterance);
  assert.match(result.issues[0],/Ambiguous product/);
}
console.log(`Passed ${cases.length} supplied cases and checks for mixed-language orders, exact pack sizes, and clarification.`);
