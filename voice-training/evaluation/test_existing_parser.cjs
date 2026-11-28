'use strict';
// Read-only regression harness. Usage: node test_existing_parser.cjs /path/to/Kirana_AI_V1_Source
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.argv[2]||'.');
const read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,f),'utf8'));
const context=vm.createContext({console,crypto:globalThis.crypto});
for(const f of ['gst-model.js','purchase-model.js','store-model.js','panels/order-parser.js']){
 vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),context,{filename:f});
}
const products=vm.runInContext('seed().products',context);
const patch=read('v1_seed_alias_suggestions.json');
const augmented=products.map(p=>{const a=patch.find(a=>a.sku===p.sku && a.expected_name===p.name && a.expected_unit===p.unit);return a?{...p,aliases:[...new Set([...p.aliases,...a.suggested_aliases])]}:p;});
const cases=read('v1_parser_regression_cases.json');
const norm=x=>JSON.stringify([...x].sort((a,b)=>a.sku.localeCompare(b.sku)));
function run(catalog){let passed=0;const failures=[];let byLanguage={};for(const t of cases){context.input=t.utterance;context.catalog=catalog;const result=vm.runInContext('parseOrder(input,catalog)',context);const ok=norm(result.lines)===norm(t.expected_lines)&&result.issues.length===t.expected_issue_count;const st=byLanguage[t.language]??={pass:0,total:0};st.total++;if(ok){passed++;st.pass++;}else failures.push({utterance:t.utterance,language:t.language,expected:t.expected_lines,actual:result.lines,issues:result.issues});}return {passed,total:cases.length,by_language:byLanguage,failures};}
const result={baseline:run(products),with_suggested_aliases:run(augmented),note:'Uses only built-in sample seed products, no private database. Alias changes are in memory only. These synthetic tests are not speech accuracy measurements.'};
console.log(JSON.stringify(result,null,2));
