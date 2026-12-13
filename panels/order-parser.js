'use strict';

const catalogAliases = new Map([
  ['rice', ['चावल', 'బియ్యం', 'రైస్']],
  ['sunflower oil', ['सूरजमुखी का तेल', 'सूरजमुखी तेल', 'सनफ्लावर ऑयल', 'సన్‌ఫ్లవర్ ఆయిల్', 'సన్ ఫ్లవర్ ఆయిల్', 'సన్‌ఫ్లవర్ నూనె', 'పొద్దుతిరుగుడు నూనె']],
  ['parle-g', ['पारले जी', 'पार्ले जी', 'పార్లే జీ', 'పార్లే జి']],
  ['sugar', ['चीनी', 'शक्कर', 'చక్కెర', 'పంచదార']],
  ['milk', ['दूध', 'పాలు']],
  ['wheat flour', ['आटा', 'गेहूँ का आटा', 'గోధుమ పిండి']],
  ['toor dal', ['अरहर दाल', 'तूर दाल', 'కందిపప్పు', 'కంది పప్పు']],
  ['moong dal', ['मूंग दाल', 'मूँग दाल', 'పెసరపప్పు', 'పెసర పప్పు']],
  ['salt', ['नमक', 'ఉప్పు']],
  ['groundnut oil', ['मूंगफली का तेल', 'मूँगफली का तेल', 'వేరుశెనగ నూనె', 'వేరుశనగ నూనె', 'పల్లీల నూనె']],
  ['curd', ['दही', 'పెరుగు']],
  ['maggi 70g', ['మ్యాగీ', 'మాగీ']],
  ['marie biscuits 100g', ['మేరీ బిస్కెట్లు', 'మేరీ బిస్కెట్']],
  ['tea powder 250g', ['టీ పొడి']],
  ['coffee powder 100g', ['కాఫీ పొడి']],
  ['bath soap 100g', ['సబ్బు', 'స్నానపు సబ్బు']],
  ['detergent 1kg packet', ['డిటర్జెంట్', 'బట్టల పొడి']],
  ['toothpaste 100g', ['టూత్‌పేస్ట్', 'టూత్ పేస్ట్']],
  ['turmeric powder 100g', ['పసుపు', 'పసుపు పొడి']],
  ['chilli powder 100g', ['కారం', 'మిరప పొడి', 'చిల్లీ పౌడర్', 'చిల్లి పౌడర్']],
]);
const trainingAliases = new Map(voiceTrainingVocabulary.aliases.map(([sku,name,unit,aliases])=>
  [sku,{name,unit,aliases}]));
const digitZeros = ['౦', '೦', '०'].map(digit => digit.charCodeAt(0));
function normalizeOrderDigit(digit) {
  const code = digit.charCodeAt(0);
  const zero = digitZeros.find(start => code >= start && code <= start + 9);
  return String(code - zero);
}
const wordNums={...voiceTrainingVocabulary.numbers,
  gyarah:11,barah:12,terah:13,chaudah:14,pandrah:15,solah:16,satrah:17,atharah:18,unnis:19,bees:20,
  ग्यारह:11,बारह:12,तेरह:13,चौदह:14,पंद्रह:15,सोलह:16,सत्रह:17,अठारह:18,उन्नीस:19,बीस:20,
  పదమూడు:13,పద్నాలుగు:14,పదిహేను:15,పదహారు:16,పదిహేడు:17,పద్దెనిమిది:18,పంతొమ్మిది:19,ఇరవై:20,
  ಹನ್ನೊಂದು:11,ಹನ್ನೆರಡು:12,ಹದಿಮೂರು:13,ಹದಿನಾಲ್ಕು:14,ಹದಿನೈದು:15,ಹದಿನಾರು:16,ಹದಿನೇಳು:17,ಹದಿನೆಂಟು:18,ಹತ್ತೊಂಬತ್ತು:19,ಇಪ್ಪತ್ತು:20,dedh:1.5,derh:1.5,dhai:2.5,dhaai:2.5,savaa:1.25,sava:1.25,sawa:1.25,paav:0.25,pav:0.25,dozen:12,'दर्जन':12,'डेढ़':1.5,'डेढ़':1.5,'ढाई':2.5,'सवा':1.25,'पाव':0.25,
  సున్నా:0, ఒకటి:1, ఒక:1, రెండు:2, మూడు:3, నాలుగు:4, ఐదు:5, ఆరు:6,
  ఏడు:7, ఎనిమిది:8, తొమ్మిది:9, పది:10, పదకొండు:11, పన్నెండు:12,
  వంద:100, రెండొందలు:200, రెండొందల:200, మూడొందలు:300, మూడొందల:300, నాలుగొందలు:400, నాలుగొందల:400, హాఫ్:0.5,
  అర:0.5, సగం:0.5,zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,half:.5,ek:1,do:2,teen:3,char:4,chaar:4,paanch:5,panch:5,che:6,saat:7,aath:8,nau:9,das:10,aadha:.5,ಒಂದು:1,ಎರಡು:2,ಮೂರು:3,ನಾಲ್ಕು:4,ಐದು:5,ಆರು:6,ಏಳು:7,ಎಂಟು:8,ಒಂಬತ್ತು:9,ಹತ್ತು:10,ಅರ್ಧ:.5,'एक':1,'दो':2,'तीन':3,'चार':4,'पाँच':5,'पांच':5,'छह':6,'सात':7,'आठ':8,'नौ':9,'दस':10,'आधा':.5};
const paavWords = new Set(['paav','pav','पाव']);
const teluguHundredWords = new Set(['వంద','వందలు','వందల']);
const dozenWords = new Set(['dozen','दर्जन','డజను','ಡಜನ್']);
const rupeeWords = new Set(['₹','rs','rupee','rupees','rupaye','rupay','रुपये','रुपए','రూపాయలు','రూపాయల','ರೂಪಾಯಿ','ರೂಪಾಯಿಗೆ']);
const rupeeConnectors = new Set(['ka','ke','ki','का','के','की','కి','ಗೆ']);
const units={
  'किलोग्रामों':'kg', 'ग्रामों':'g', 'लीटरों':'L',
  'पैकेटों':'pcs', 'पीस':'pcs', 'बोतल':'pcs', 'बोतलें':'pcs',
  ఎంఎల్:'ml', మిల్లీలీటర్:'ml',
  కిలో:'kg', కిలోలు:'kg', కిలోల:'kg', కిలోగ్రాము:'kg', కిలోగ్రాములు:'kg', కేజీ:'kg', కేజీలు:'kg', కేజీల:'kg',
  గ్రాము:'g', గ్రాములు:'g', గ్రాముల:'g', గ్రామ్:'g', గ్రాంలు:'g',
  లీటరు:'L', లీటర్:'L', లీటర్లు:'L', లీటర్ల:'L', లీటరులు:'L', మిల్లీలీటరు:'ml', మిల్లీలీటర్లు:'ml',
  ప్యాకెట్:'pcs', ప్యాకెట్లు:'pcs', ముక్క:'pcs', ముక్కలు:'pcs', సీసా:'pcs', సీసాలు:'pcs',kg:'kg',kgs:'kg',kilo:'kg',kilos:'kg',kilogram:'kg',kilograms:'kg',ಕೆಜಿ:'kg',ಕಿಲೋ:'kg',ಕಿಲೋಗ್ರಾಂ:'kg','किलो':'kg','किलोग्राम':'kg','केजी':'kg',g:'g',gm:'g',gms:'g',gram:'g',grams:'g',ಗ್ರಾಂ:'g','ग्राम':'g',l:'L',lt:'L',ltr:'L',litre:'L',litres:'L',liter:'L',liters:'L',ಲೀಟರ್:'L','लीटर':'L',ml:'ml',millilitre:'ml',millilitres:'ml',milliliter:'ml',milliliters:'ml',ಎಂಎಲ್:'ml','मिलीलीटर':'ml',pc:'pcs',pcs:'pcs',piece:'pcs',pieces:'pcs',packet:'pcs',packets:'pcs',pack:'pcs',packs:'pcs',bottle:'pcs',bottles:'pcs',ಪ್ಯಾಕೆಟ್:'pcs','पैकेट':'pcs'};
const sep=new Set([',',';','\n','and','aur','plus','ಮತ್ತು','ಹಾಗೂ','और','మరియు','ఇంకా','।','॥','.','!','?']);const fillers=new Set(['please','add','anna','bhai','karo','addಮಾಡಿ','ಮಾಡಿ','ದಯವಿಟ್ಟು','करो','कृपया','दीजिए','देना','चाहिए','डालिए','దయచేసి','ఇవ్వండి','కావాలి','వేయండి','అన్నా']);
function tokens(text){let s=String(text).normalize('NFKC').toLowerCase().replace(/[౦-౯೦-೯०-९]/g,normalizeOrderDigit).replace(/[\u200c\u200d]/g,'').replace(/\bone and a half\b/g,'1.5').replace(/\ba half\b/g,'0.5').replace(/(?<=\p{L})[-‐‑–](?=\p{L})/gu,' ');return s.match(/[+-]?(?:\d+(?:\.\d+)?|\.\d+)|[\p{L}\p{M}]+|\n|[^\s]/gu)||[];}
const aliasTokens=s=>tokens(s).filter(t=>t!=='\n');
const quantityPhrases = voiceTrainingVocabulary.quantities.map(([phrase,unit,base])=>({
  words:aliasTokens(phrase), amount:base/unitScale(unit), unit,
})).sort((left,right)=>right.words.length-left.words.length);
function numeric(t){if(t===undefined)return null;if(Object.hasOwn(wordNums,t))return wordNums[t];return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)?Number(t):null;}
function unitAt(t){return Object.hasOwn(units,t)?units[t]:null;}
function matchProduct(ts,pos,index){let best=0,matched=new Map();for(const e of index){if(e.ts.length<best||pos+e.ts.length>ts.length)continue;if(e.ts.every((t,i)=>t===ts[pos+i])){if(e.ts.length>best){best=e.ts.length;matched=new Map();}matched.set(e.p.sku,e.p);}}return best?{length:best,products:[...matched.values()]}:null;}
function measureUnit(unit) {
  if (unit === 'g' || unit === 'kg') return 'kg';
  if (unit === 'ml' || unit === 'L') return 'L';
  return null;
}

function measureInSaleUnits(amount, unit) {
  return unit === 'g' || unit === 'ml' ? amount / 1000 : amount;
}

function packSize(words) {
  // A single printed size identifies a pack. Multi-packs and size ranges need clarification.
  const positions = words.flatMap((word,index) => /^\d+(?:\.\d+)?$/.test(word) ? [index] : []);
  if (positions.length !== 1) return null;
  const [index] = positions;
  const amount = Number(words[index]);
  const unit = unitAt(words[index+1]);
  const remaining = words.slice(index+2);
  if (!measureUnit(unit) || amount <= 0 ||
      (remaining.length && (remaining.length !== 1 || unitAt(remaining[0]) !== 'pcs'))) return null;
  return {amount,unit,nameLength:index};
}

function matchesPackSize(amount, unit, product) {
  const dimension = measureUnit(unit);
  if (!dimension || product.unit !== 'pcs') return false;
  const size = packSize(aliasTokens(product.name));
  return !!size && dimension === measureUnit(size.unit) &&
    measureInSaleUnits(amount,unit) === measureInSaleUnits(size.amount,size.unit);
}

function toBase(n,u,p) {
  if (!Number.isFinite(n) || n <= 0) throw Error('Quantity must be greater than zero.');
  const validUnit = {kg:'kilograms or grams',L:'litres or millilitres',pcs:'a whole number of pieces'}[p.unit];
  if (!u && p.unit !== 'pcs') throw Object.assign(Error(`Use ${validUnit} for ${p.name}.`),{code:'order-unit'});
  if (matchesPackSize(n,u,p)) return 1;
  if (p.unit === 'pcs' ? (u && u !== 'pcs') : measureUnit(u) !== p.unit) {
    throw Object.assign(Error(`Unit does not match ${p.name}. Use ${validUnit}.`),{code:'order-unit'});
  }
  return baseQty(measureInSaleUnits(n,u),p.unit);
}
function productAliases(p) {
  const training = trainingAliases.get(p.sku);
  const savedName = p.name.trim().normalize('NFKC').toLowerCase();
  const additions = training && training.unit===p.unit && training.name.toLowerCase()===savedName ? training.aliases : [];
  return [...new Set([p.name,...p.aliases,...(catalogAliases.get(savedName) ?? []),...additions])];
}

const genericOilAliases = ['oil','tel','तेल','నూనె','ఆయిల్','తేల్','టెల్','ಎಣ್ಣೆ'];
const cookingOilName = /\b(?:sunflower|groundnut|peanut|coconut|mustard|sesame|olive|soybean|rice bran|palm|cooking)\s+oil\b/iu;
function orderAliases(product) {
  const aliases = productAliases(product);
  if (product.unit==='L' && (/^(?:edible |cooking )?oils?$/i.test(product.category??'') ||
      cookingOilName.test(product.name) || aliases.some(alias=>genericOilAliases.includes(alias.trim().toLowerCase())))) {
    return [...new Set([...aliases,...genericOilAliases])];
  }
  return aliases;
}

function spellingDistance(left, right) {
  const a = Array.from(left), b = Array.from(right);
  let row = b.map((_,i)=>i+1);
  row.unshift(0);
  for (let i=0;i<a.length;i++) {
    const next = [i+1];
    for (let j=0;j<b.length;j++) {
      next.push(Math.min(row[j+1]+1,next[j]+1,row[j]+(a[i]===b[j]?0:1)));
    }
    row = next;
  }
  return row[b.length];
}

function repairChoices(candidates, quantity, unit) {
  if (!Number.isFinite(quantity)) return [];
  return candidates.flatMap(p=>{
    try { toBase(quantity,unit,p); return [p.sku]; }
    catch { return []; }
  }).slice(0,3);
}

function unknownItem(words, quantity, unit, index) {
  const nameTokens = [...words];
  while (fillers.has(nameTokens.at(-1))) nameTokens.pop();
  // Only suggest a one-tap repair for a single item with a clear quantity.
  if (quantity === null) {
    const quantityIndex = nameTokens.findIndex(word=>numeric(word)!==null);
    if (quantityIndex >= 0) {
      quantity = numeric(nameTokens[quantityIndex]);
      unit = unitAt(nameTokens[quantityIndex+1]);
      if (quantityIndex + (unit?2:1) !== nameTokens.length) return null;
      nameTokens.splice(quantityIndex);
    }
  } else if (!unit && unitAt(nameTokens.at(-1))) {
    unit = unitAt(nameTokens.pop());
  }
  if (!nameTokens.length || nameTokens.some(word=>numeric(word)!==null || unitAt(word))) return null;
  const name = nameTokens.join(' ');
  if (name.length > 100 || !/\p{L}/u.test(name)) return null;
  const threshold = name.length <= 4 ? 1 : 2;
  const ranked = new Map();
  for (const entry of index) {
    const alias = entry.ts.join(' ');
    if (Math.abs(name.length-alias.length)>threshold) continue;
    const distance = spellingDistance(name,alias);
    if (distance <= threshold && (!ranked.has(entry.p.sku) || distance < ranked.get(entry.p.sku).distance)) {
      ranked.set(entry.p.sku,{product:entry.p,distance});
    }
  }
  const candidates = [...ranked.values()].sort((a,b)=>a.distance-b.distance).map(entry=>entry.product);
  return {name, quantity, unit, suggestions:repairChoices(candidates,quantity,unit), canRegister:true};
}

function orderedQuantity(words, position) {
  const phrase = quantityPhrases.find(entry=>entry.words.every((word,index)=>word===words[position+index]));
  if (phrase) return {amount:phrase.amount,unit:phrase.unit,position:position+phrase.words.length};
  const word = words[position];
  let amount = numeric(word);
  if (amount===null || !Number.isFinite(amount)) return {amount:null,position};
  let end = position+1;
  if (Number.isInteger(amount) && amount>=1 && amount<=9 && teluguHundredWords.has(words[end])) {
    amount *= 100;
    end++;
  }
  let unit;
  if (dozenWords.has(words[end]) && !dozenWords.has(word)) {
    amount *= 12;
    unit = 'pcs';
    end++;
  } else {
    unit = unitAt(words[end]);
    if (unit) end++;
    else if (paavWords.has(word)) {
      unit = 'kg';
      if (['bhar','भर'].includes(words[end])) end++;
    }
    else if (dozenWords.has(word)) unit = 'pcs';
  }
  return {amount,unit,position:end};
}

function parseDraftEdit(text, products, optional = false) {
  const instruction = text.trim().replace(/[.!?।॥]+$/u,'').trim();
  const removal = /^(?:remove|delete)\s+(.+)$/iu.exec(instruction)
    ?? /^(.+?)\s+(?:hata do|हटा दो|తీసేయి|తీసేయండి|తొలగించండి|ತೆಗೆದುಹಾಕಿ)$/iu.exec(instruction);
  const change = /^(?:make|change|set)\s+(?:the\s+)?(.+)$/iu.exec(instruction)
    ?? /^(.+?)\s+(?:kar do|kardo|कर दो|చేయండి|మార్చండి|ಮಾಡಿ)$/iu.exec(instruction);
  const command = removal ?? change;
  if (!command && optional) return null;
  assert(command,'Say “Change rice to 2 kg”, “Set rice price to 60 rupees”, or “Remove rice”.');
  const words = aliasTokens(command[1]);
  const index = products.filter(p=>p.active).flatMap(p=>
    [...orderAliases(p),p.sku].map(alias=>({p,ts:aliasTokens(alias)})));
  const match = matchProduct(words,0,index);
  assert(match,'Name a product already on this bill.');
  assert(match.products.length===1,'Several bill items match. Say the full product name or SKU.');
  const [product] = match.products;
  const remaining = words.slice(match.length);
  if (removal) {
    assert(!remaining.length,'Say “Remove” followed by one product name.');
    return {type:'remove',sku:product.sku};
  }
  if (['price','rate','दाम','ధర','ಬೆಲೆ'].includes(remaining[0])) {
    remaining.shift();
    if (remaining[0]==='to') remaining.shift();
    if (rupeeWords.has(remaining[0])) remaining.shift();
    if (rupeeWords.has(remaining.at(-1))) remaining.pop();
    const amount = numeric(remaining[0]);
    assert(remaining.length===1 && amount!==null,'Say the new unit price in rupees.');
    return {type:'price',sku:product.sku,price:paise(amount)};
  }
  if (remaining[0]==='to') remaining.shift();
  const unitWord = remaining.at(-1);
  const teluguUnit = unitWord?.replace(/(?:లకు|కు|కి)$/u,'');
  if (teluguUnit && teluguUnit!==unitWord && unitAt(teluguUnit)) remaining[remaining.length-1] = teluguUnit;
  const {amount,unit,position} = orderedQuantity(remaining,0);
  assert(amount!==null && position===remaining.length,'Say one quantity and its unit.');
  return {type:'quantity',sku:product.sku,quantityBase:toBase(amount,unit,product)};
}

function parseBillingFollowUp(text, products, draftSkus) {
  const instruction = text.trim().replace(/[.!?।॥]+$/u,'').trim();
  const addition = /^add(?:\s+(.+))?$/iu.exec(instruction)
    ?? /^(.+?)\s+(?:bhi add karo|भी जोड़ो|(?:కూడా\s+)?(?:చేర్చండి|జోడించండి|యాడ్ చేయండి)|ಕೂಡ ಸೇರಿಸಿ)$/iu.exec(instruction);
  if (addition && draftSkus.length) {
    assert(addition[1],'Say what to add, for example “Add two Parle-G packets”.');
    const result = parseOrder(addition[1],products);
    if (result.repairs.length && result.repairs.every(repair=>repair.options?.length>1)) {
      return {type:'clarifyAddition',lines:result.lines,repairs:result.repairs};
    }
    assert(!result.issues.length,result.issues.join(' '));
    return {type:'add',lines:result.lines};
  }
  return parseDraftEdit(instruction,products.filter(product=>draftSkus.includes(product.sku)),true);
}

function rupeeBudget(words,start) {
  let position = start;
  const prefix = rupeeWords.has(words[position]);
  if (prefix) position++;
  const amount = numeric(words[position]);
  if (amount===null) return null;
  position++;
  const suffix = rupeeWords.has(words[position]);
  if (suffix) position++;
  const connector = rupeeConnectors.has(words[position]);
  if (connector) position++;
  if (!prefix && !suffix && !connector) return null;
  return {budget:paise(amount),position};
}

function parseOrder(text,products=state.products,{budgetIncrement = 1} = {}) {
  const orderText = text.replace(/^[ \t]*[-*•][ \t]+/gm,'').replace(/\brs\.(?=\s*\d)/gi,'₹').replace(/\ba dozen\b/gi,'one dozen');
  const index = products.filter(p=>p.active)
    .flatMap(p=>orderAliases(p).map(alias=>({p,ts:aliasTokens(alias)}))).filter(entry=>entry.ts.length);
  const chunks = [];
  let current = [];
  for (const token of tokens(orderText)) {
    if (sep.has(token)) {
      if (current.length) chunks.push(current);
      current = [];
    } else current.push(token);
  }
  if (current.length) chunks.push(current);
  const lines = new Map(), repairs = [];
  if (!chunks.length) repairs.push({message:'Enter a customer order with product quantities.'});
  for (const chunk of chunks) {
    let position = 0;
    while (position < chunk.length) {
      while (fillers.has(chunk[position])) position++;
      if (position === chunk.length) break;
      const start = position;
      let repair = null;
      try {
        let amount, unit, match;
        const budget = rupeeBudget(chunk,position);
        if (budget) {
          position = budget.position;
          match = matchProduct(chunk,position,index);
          if (!match) {
            repair = unknownItem(chunk.slice(position),null,null,index);
            throw Error('Unknown product in a rupee-amount order.');
          }
          if (match.products.length>1) {
            throw Object.assign(Error(`Specify which product you want: ${match.products.map(p=>p.name).join(' or ')}.`),{code:'order-ambiguity'});
          }
          const p = match.products[0];
          const step = p.unit === 'pcs' ? 1 : budgetIncrement;
          const quantity = Math.floor(budget.budget*unitScale(p.unit)/(p.sellPaise*step))*step;
          assert(quantity>0,'That amount is below the smallest sale quantity.');
          const combined = (lines.get(p.sku) ?? 0)+quantity;
          assert(int(combined,1,MAX_Q),'Combined quantity exceeds supported limit.');
          lines.set(p.sku,combined);
          position += match.length;
          continue;
        }
        ({amount,unit,position} = orderedQuantity(chunk,position));
        if (amount !== null) {
          if (chunk[position] === 'of') position++;
          match = matchProduct(chunk,position,index);
          if (!match) {
            repair = unknownItem(chunk.slice(position),amount,unit,index);
            throw Error(`Unknown product near “${chunk.slice(position).join(' ')}”.`);
          }
          position += match.length;
          if (!unit && unitAt(chunk[position])) unit = unitAt(chunk[position++]);
        } else {
          match = matchProduct(chunk,position,index);
          if (!match) {
            repair = unknownItem(chunk.slice(position),null,null,index);
            throw Error(`Unknown product or quantity near “${chunk.slice(position).join(' ')}”.`);
          }
          position += match.length;
          const nameEnd = position;
          ({amount,unit,position} = orderedQuantity(chunk,position));
          if (amount === null && chunk.slice(position).every(word=>fillers.has(word))) {
            const size = packSize(chunk.slice(start,nameEnd));
            if (size && match.products.some(p=>matchesPackSize(size.amount,size.unit,p))) {
              ({amount,unit} = size);
              const baseName = chunk.slice(start,start+size.nameLength);
              const baseMatch = matchProduct(baseName,0,index);
              if (baseMatch?.length === baseName.length) {
                match.products = [...new Map([...match.products,...baseMatch.products].map(p=>[p.sku,p])).values()];
              }
            }
          }
          if (amount === null) throw Error(`Missing quantity near “${chunk.slice(start,position).join(' ')}”.`);
        }
        let candidates = match.products;
        if (candidates.length > 1 && measureUnit(unit)) {
          const matchingUnits = candidates.filter(p=>p.unit === measureUnit(unit) || matchesPackSize(amount,unit,p));
          if (matchingUnits.length) candidates = matchingUnits;
        }
        if (candidates.length > 1) {
          if (chunk.slice(position).every(word=>fillers.has(word))) {
            const options = candidates.flatMap(p=>{
              try { return [{sku:p.sku,quantityBase:toBase(amount,unit,p)}]; }
              catch { return []; }
            });
            repair = {quantity:amount,unit,suggestions:options.map(option=>option.sku),options};
          }
          throw Object.assign(Error(`Ambiguous product: choose ${candidates.map(p=>p.name).join(' or ')}.`),{code:'order-ambiguity'});
        }
        const p = candidates[0];
        const quantityBase = (lines.get(p.sku) ?? 0) + toBase(amount,unit,p);
        assert(int(quantityBase,1,MAX_Q),'Combined quantity exceeds supported limit.');
        lines.set(p.sku,quantityBase);
      } catch (error) {
        repairs.push({message:`${chunk.slice(start).join(' ')} — ${error.message}`,code:error.code,...repair});
        break;
      }
    }
  }
  if (!lines.size && !repairs.length) repairs.push({message:'No product and quantity found.'});
  return {
    lines:[...lines].map(([sku,quantityBase])=>({sku,quantityBase})),
    issues:repairs.map(issue=>issue.message), repairs,
  };
}
