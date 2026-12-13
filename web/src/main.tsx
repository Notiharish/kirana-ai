import {useEffect,useRef,useState,type FormEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {getCountries,getCountryCallingCode,parsePhoneNumberFromString,type CountryCode} from 'libphonenumber-js/min';
import {Icon} from './icons';
import {api,balanceOf,billNo,dayKey,modeNames,money,netSale,operationId,paise,scale,showQty,whatsapp,type AdditionClarification,type Command,type Customer,type Intent,type Line,type Product,type Repair,type Report,type Role,type Sale,type Snapshot,type Store} from './model';
import {BillDraft,VoiceBillEdit,addLine,cartTotal,editDraft,emptyDraft,type Draft} from './billing';
import {BillingCustomerPicker,Card,CustomerForm,Customers,EditProduct,ExpenseForm,History,Inventory,Modal,Reminder,ReturnForm,QrView,StatementView,Summary} from './panels';
import {speak,useVoice} from './voice';
import {MicTest} from './panels/microphone';
import './styles.css';

const pages = [
  {id:'billing',label:'Billing',icon:'bill',description:'Speak or type an order. Review the bill before recording it.'},
  {id:'inventory',label:'Inventory',icon:'inventory',description:'Find products, check stock and record deliveries.'},
  {id:'customers',label:'Udhaar',icon:'people',description:'Track customer balances and receive payments.'},
  {id:'summary',label:'Sales summary',icon:'chart',description:'Review daily sales, payment methods and expenses.'},
  {id:'expenses',label:'Expenses',icon:'bill',description:'Record and review shop expenses.'},
  {id:'history',label:'History',icon:'history',description:'Find receipts and review returns.'},
  {id:'settings',label:'Settings',icon:'gear',description:'Set up your store and check the microphone.'},
] as const;

type Page = typeof pages[number]['id'];
type Session = {authenticated:boolean;configured:boolean;demo:boolean;role?:Role};
type Pending = {command:Command;text:string;id:string;revision:number;reviewedBill?:string};
type Panel = {type:'qr';amount:number} | {type:'balance'|'reminder';customer:Customer} | {type:'return';sale:Sale} | {type:'receipt';sale:Sale;newSale?:boolean}
  | {type:'product';product:Product} | {type:'customerAdd';name:string;phone?:string} | {type:'billingCustomer';checkout?:boolean;newCustomer?:boolean} | {type:'expense';initial?:Extract<Intent,{type:'expense'}>} | {type:'register';issue:Repair} | {type:'reset'};
type Choice = {label:string;action:()=>void};
const teluguOrder = 'రెండు కిలోల బియ్యం, ఒక లీటరు పొద్దుతిరుగుడు నూనె';
const teluguAdd = 'రెండు పార్లే జీ ప్యాకెట్లు కూడా చేర్చండి';
const teluguChange = 'బియ్యం అర కిలోకి మార్చండి';
const teluguModes = {cash:'నగదు',upi:'యూపీఐ',udhaar:'ఉధారం'};
const orderSamples = {
  'te-IN':[teluguOrder,'మూడొందల గ్రాములు బియ్యం'],
  'en-IN':['2 kg rice, 1 litre sunflower oil, 3 Parle-G packets, cash','Show QR',"Today's sales",'Balance for Ramesh'],
  'hi-IN':['दो किलो चावल, एक लीटर दूध','आज का हिसाब बताओ'],
  'kn-IN':['ಎರಡು ಕೆಜಿ ಅಕ್ಕಿ','ಇಂದಿನ ಮಾರಾಟ'],
};
type DictationLanguage = keyof typeof orderSamples;
const billKey = (draft:Draft,paid:string) => JSON.stringify([draft,paid]);
const errorText = (reason:unknown) => reason instanceof Error ? reason.message : 'The request could not complete.';

function App() {
  const [session,setSession] = useState<Session>();
  const [snapshot,setSnapshot] = useState<Snapshot>();
  const [startupError,setStartupError] = useState('');
  const [entering,setEntering] = useState(false);
  const [country,setCountry] = useState<CountryCode|'international'>('IN');
  async function load() {
    setStartupError('');
    try {
      const next = await api<Session>('/api/auth/session');
      const data = next.authenticated ? await api<Snapshot>('/api/counter') : undefined;
      setSession(next);
      setSnapshot(data);
    } catch(reason) { setStartupError(errorText(reason)); }
  }
  useEffect(()=>{void load();},[]);
  async function signIn(event?:FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const fields = event ? new FormData(event.currentTarget) : undefined;
    const value=String(fields?.get('phone')??'');
    const phone=parsePhoneNumberFromString(value,country==='international'?undefined:country);
    if (fields && !phone?.isValid()) {
      setStartupError(country==='IN'?'Enter a valid 10-digit Indian mobile number.':'Enter a valid phone number for the selected country.');
      return;
    }
    setEntering(true);
    setStartupError('');
    try {
      await (session?.demo ? api('/api/demo/session',{}) : api('/api/auth/login',{phone:phone?.number,pin:fields?.get('pin')}));
      await load();
    } catch(reason) { setStartupError(errorText(reason)); }
    finally { setEntering(false); }
  }
  useEffect(()=>{
    if (session?.demo && !session.authenticated && !snapshot && !startupError) void signIn();
  },[session]);
  if (snapshot && session?.role) return <Workspace snapshot={snapshot} role={session.role} onLoad={setSnapshot} onSignOut={async()=>{
    try { await api('/api/auth/logout',{}); await load(); } catch(reason){setStartupError(errorText(reason));}
  }}/>;
  return <main className="login"><Card title={session?.demo?'Kirana Voice AI demo':'Sign in to Kirana Voice AI'}>
    <span className="logo-mark" aria-hidden="true">K</span>
    {!session && !startupError && <p>Opening your store…</p>}
    {session?.demo && <button className="primary" onClick={()=>void signIn()} disabled={entering}>{entering?'Opening demo…':'Open demo store'}</button>}
    {session && !session.demo && (session.configured ? <form onSubmit={signIn}>
      <label htmlFor="store-phone">Store phone number</label>
      <PhoneField country={country} onChange={setCountry}/>
      <label>PIN<input type="password" name="pin" inputMode="numeric" pattern="[0-9]{4,6}" required maxLength={6} autoComplete="current-password"/></label>
      <button className="primary" disabled={entering}>Sign in</button></form> : <p>Set up the store login on this device. <a href="/help">See the setup command.</a></p>)}
    {startupError && <><p role="alert" className="notice error">{startupError}</p><button onClick={()=>void load()}>Retry connection</button></>}
  </Card></main>;
}

const displayCountries=new Intl.DisplayNames(['en'],{type:'region'});
const loginCountries=getCountries().filter(code=>code!=='IN').sort((a,b)=>(displayCountries.of(a)??a).localeCompare(displayCountries.of(b)??b));
function PhoneField({country,onChange}:{country:CountryCode|'international';onChange:(value:CountryCode|'international')=>void}) {
  const [phone,setPhone]=useState('');
  const limit=country==='IN'?10:15;
  return <>
    <div className="phone-field"><span>{country==='international'?'Intl': '+'+getCountryCallingCode(country)}</span>
      <select aria-label="Country or region" value={country} onChange={event=>{onChange(event.target.value as typeof country);setPhone('');}}>
        <option value="IN">India (+91)</option>{loginCountries.map(code=><option value={code} key={code}>{displayCountries.of(code)} (+{getCountryCallingCode(code)})</option>)}
        <option value="international">Other (enter country code)</option>
      </select>
      <input id="store-phone" name="phone" type="tel" inputMode="tel" value={phone} autoComplete="username" required
        aria-describedby="store-phone-help" onChange={event=>{
          const entered=event.target.value;
          let digits=entered.replace(/\D/g,'');
          if (country==='IN' && entered.startsWith('+') && digits.startsWith('91')) digits=digits.slice(2);
          setPhone((country==='international' && entered.startsWith('+')?'+':'')+digits.slice(0,limit));
        }}/>
    </div><small id="store-phone-help">{country==='IN'?'Enter your 10-digit mobile number.':country==='international'?'Enter +, the country code, and your phone number.':'Enter your local phone number.'}</small>
  </>;
}

function Workspace({snapshot,role,onLoad,onSignOut}:{snapshot:Snapshot;role:Role;onLoad:(value:Snapshot)=>void;onSignOut:()=>Promise<void>}) {
  const {state:store,revision,demo} = snapshot;
  const owner = role==='owner';
  const [page,setPage] = useState<Page>('billing');
  const [draft,setDraft] = useState<Draft>(emptyDraft);
  const [walkInSelected,setWalkInSelected] = useState(false);
  const [paid,setPaid] = useState('');
  const latestBillKey = useRef(billKey(draft,paid));
  latestBillKey.current=billKey(draft,paid);
  const latestDraft = useRef(draft);
  latestDraft.current=draft;
  const [voiceEditOpen,setVoiceEditOpen] = useState(false);
  const [issues,setIssues] = useState<Repair[]>([]);
  const [addition,setAddition] = useState<AdditionClarification>();
  const [transcripts,setTranscripts] = useState<Partial<Record<DictationLanguage,string>>>({});
  const [language,setLanguage] = useState<DictationLanguage>('te-IN');
  const text = transcripts[language]??'';
  const samples = orderSamples[language];
  const setText = (value:string)=>setTranscripts(previous=>({...previous,[language]:value}));
  const telugu = language==='te-IN';
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [source,setSource] = useState('');
  const [choices,setChoices] = useState<Choice[]>([]);
  const [panel,setPanel] = useState<Panel>();
  const [pending,setPending] = useState<Pending>();
  const [busy,setBusy] = useState(false);
  const [period,setPeriod] = useState<'today'|'yesterday'>('today');
  const [stamp,setStamp] = useState(Date.now());
  const [lastSaleId,setLastSaleId] = useState('');
  const [outstandingId,setOutstandingId] = useState('');
  const locked = useRef(false);
  const queryLock = useRef(false);
  const readBack = useRef<{draft:string;revision:number}>();
  const customerSave = useRef<{input:string;id:string}>();
  const press = useRef<{at:number;wasListening:boolean}>();
  const speechHandler = useRef<(transcript:string)=>void>(()=>{});
  const voice = useVoice(language,setText,transcript=>speechHandler.current(transcript));
  const lastSale = store.sales.find(sale=>sale.id===lastSaleId);
  const undoActive = owner && lastSale && !lastSale.reversal && stamp-Date.parse(lastSale.createdAtISO)<60000;
  const customerLabel = (entry:Customer)=>entry.phone ? entry.name+' · '+entry.phone.slice(-4).padStart(8,'•') : entry.name;
  const product = (sku:string)=>store.products.find(entry=>entry.sku===sku);
  const editableSkus = draft.lines.filter(line=>product(line.sku)?.active).map(line=>line.sku);
  const total = cartTotal(draft,store);
  const needsCustomer = !draft.customerId && (!walkInSelected || draft.mode==='udhaar');
  const canReview = !issues.length && !addition && !busy && validBill(draft,paid,store,needsCustomer);
  const display = pages.find(entry=>entry.id===page) ?? pages[0];
  useEffect(()=>{
    if (!undoActive) return;
    const timer = window.setInterval(()=>setStamp(Date.now()),1000);
    return ()=>window.clearInterval(timer);
  },[undoActive]);
  useEffect(()=>{if(!draft.lines.length) setPaid('');},[draft.lines.length]);

  function validBill(value:Draft,cashReceived=paid,billStore=store,allowMissingCustomer=false) {
    const amount=cartTotal(value,billStore);
    const short=value.lines.some(line=>(billStore.products.find(entry=>entry.sku===line.sku)?.stockBase??Infinity)<line.quantityBase);
    const customer=billStore.customers?.find(entry=>entry.id===value.customerId);
    return value.lines.length>0 && value.lines.every(line=>line.quantityBase>0 && (line.price===undefined || line.price>0)) &&
      amount>=0 && value.discount>=0 && value.discount<=amount+value.discount-value.roundOff && (!short || value.allowShort) &&
      (value.mode!=='udhaar' || (customer ? customer.creditLimitPaise===undefined || balanceOf(billStore,customer)+amount<=customer.creditLimitPaise
        : allowMissingCustomer && !value.customerId)) &&
      (value.mode!=='cash' || cashReceived==='' || paise(cashReceived)>=amount);
  }

  function saleCommand(value:Draft):Extract<Command,{type:'sale'}> {
    return {type:'sale',lines:value.lines,mode:value.mode,customerId:value.customerId||undefined,allowShort:value.allowShort,
      discount:value.discount,roundOff:value.roundOff};
  }

  function say(message:string,onSpeechEnd?:(error?:string)=>void) {
    setNotice(message);
    speak(message,language,onSpeechEnd);
  }
  function sayBill(message:string) {
    say(message,error=>{
      const feedback = window.kiranaSpeechError(error);
      if(feedback) setNotice(current=>current===message ? message+' '+feedback : current);
    });
  }
  function stage(command:Command,message:string) {
    setError('');
    setPanel(undefined);
    setPending({command,text:message,id:operationId(),revision});
    setNotice(message+' Say “Haan” or tap Confirm.');
    speak(message,language);
  }
  function clearDraft() {
    setAddition(undefined);
    setPaid('');
    setWalkInSelected(false);
    readBack.current=undefined;setDraft(emptyDraft);setIssues([]);setTranscripts({});setChoices([]);setPending(undefined);
  }
  async function confirm(operation=pending,onError:(message:string)=>void=setError) {
    if(!operation || locked.current) return false;
    if(operation.command.type==='sale' && (needsCustomer || !canReview || operation.revision!==revision || operation.reviewedBill!==latestBillKey.current)){
      setPending(undefined);
      readBack.current=undefined;
      onError('Review the current bill before confirming.');
      return false;
    }
    locked.current=true;
    setBusy(true);
    setError('');
    try {
      const result = await api<{message:string;saleId?:string}>('/api/counter/command',{id:operation.id,revision:operation.revision,command:operation.command});
      const fresh = await api<Snapshot>('/api/counter');
      onLoad(fresh);
      setPending(undefined);
      if(operation.command.type==='sale'){
        clearDraft();
        const sale = fresh.state.sales.find(entry=>entry.id===result.saleId);
        if(sale){setPanel({type:'receipt',sale,newSale:true});setLastSaleId(sale.id);setStamp(Date.now());}
      }
      if(operation.command.type==='product' && operation.command.originalSku){
        const {originalSku,sku,unit} = operation.command;
        const unitChanged = product(originalSku)?.unit!==unit;
        if(unitChanged || sku!==originalSku){
          readBack.current=undefined;
          setDraft(value=>({...value,allowShort:false,lines:value.lines.map(line=>line.sku!==originalSku ? line
            : unitChanged ? {sku,quantityBase:0} : {...line,sku})}));
          const updated = fresh.state.products.find(entry=>entry.sku===sku);
          setIssues(value=>value.map(issue=>({...issue,
            choices:issue.choices.flatMap(choice=>choice.sku!==originalSku ? [choice] : !unitChanged && updated ? [updated] : []),
            options:issue.options?.flatMap(option=>option.sku!==originalSku ? [option] : !unitChanged ? [{...option,sku}] : []),
          })));
          if(unitChanged && draft.lines.some(line=>line.sku===originalSku)){
            say('Product saved. Enter a new quantity for this item in the draft bill.');
            return fresh;
          }
        }
      }
      say(result.message);
      return fresh;
    } catch(reason) {
      if ((reason as {status?:number}).status===409) {
        setPending(undefined);
        try { onLoad(await api<Snapshot>('/api/counter')); } catch { /* The original conflict is shown below. */ }
      }
      onError(errorText(reason));
      return false;
    } finally { locked.current=false;setBusy(false); }
  }
  async function saveProduct(command:Extract<Command,{type:'product'}>,onError:(message:string)=>void) {
    setPending(undefined);
    return !!await confirm({command,text:'',id:operationId(),revision},onError);
  }
  function attachBillingCustomer(id:string,fresh=snapshot) {
    const next={...latestDraft.current,customerId:id};
    readBack.current=undefined;
    setPending(undefined);
    setDraft(next);
    setWalkInSelected(!id);
    setPanel(undefined);
    if(panel?.type==='billingCustomer' && panel.checkout) stageSaleReview(next,fresh);
  }
  async function saveBillingCustomer(command:Extract<Command,{type:'customer'}>) {
    const input=JSON.stringify(command);
    if(customerSave.current?.input!==input) customerSave.current={input,id:operationId()};
    const {id}=customerSave.current;
    let error='Could not save the customer. Try again.';
    const fresh=await confirm({command,text:'',id,revision},message=>{error=message;});
    if(!fresh) throw Error(error);
    customerSave.current=undefined;
    attachBillingCustomer(id,fresh);
    if(panel?.type!=='billingCustomer' || !panel.checkout) setNotice(command.name+' saved and added to this bill.');
  }
  function billRead(value:Draft,billStore=store) {
    const lines = value.lines.map(line=>{
      const item = billStore.products.find(entry=>entry.sku===line.sku);
      const shortageBase = item ? Math.max(0,line.quantityBase-Math.max(0,item.stockBase)) : 0;
      return {name:item?.name??line.name??line.sku,unit:item?.unit??'pcs' as const,quantityBase:line.quantityBase,shortageBase};
    });
    const customer=billStore.customers?.find(entry=>entry.id===value.customerId);
    return window.kiranaBillReadBack(language,lines,cartTotal(value,billStore),value.mode,customer?.name);
  }
  function readBill(value:Draft,ready=canReview,cashReceived=paid) {
    const summary = billRead(value);
    if(!value.customerId && (!walkInSelected || value.mode==='udhaar')) {
      readBack.current=undefined;
      sayBill(summary.text+' '+summary.chooseCustomer);
      return;
    }
    readBack.current=ready ? {draft:billKey(value,cashReceived),revision} : undefined;
    sayBill(summary.text+' '+(ready ? summary.confirm : summary.review));
  }
  function clarifyAddition(value:AdditionClarification) {
    readBack.current=undefined;
    setPending(undefined);
    setAddition(value);
    say(billRead(draft).clarify);
  }
  function chooseAddition(line:Line) {
    if(!addition || locked.current || queryLock.current) return;
    const [, ...repairs] = addition.repairs;
    const lines = [...addition.lines,line];
    if(repairs.length){clarifyAddition({...addition,lines,repairs});return;}
    try {
      const next=editDraft(draft,{type:'add',lines});
      setDraft(next);
      setAddition(undefined);
      if(issues.length) say('Draft updated. Review the highlighted items before confirming.');
      else readBill(next,validBill(next));
    } catch(reason) {setError(errorText(reason));}
  }
  function stageSaleReview(value:Draft,billSnapshot=snapshot) {
    if(!validBill(value,paid,billSnapshot.state) || issues.length || addition) {
      setError('Review the bill items, payment method and stock warnings before confirming.');return;
    }
    const {text,confirmButton}=billRead(value,billSnapshot.state);
    setError('');
    setPending({command:saleCommand(value),text,id:operationId(),revision:billSnapshot.revision,reviewedBill:billKey(value,paid)});
    say(text+' '+confirmButton);
  }
  function review() {
    if(!canReview) return;
    if(needsCustomer) setPanel({type:'billingCustomer',checkout:true});
    else stageSaleReview(draft);
  }
  function choose<T>(items:T[],exact:boolean,query:string,label:(entry:T)=>string,action:(entry:T)=>void) {
    if(items.length===1 && exact) return action(items[0]);
    if(!items.length) {say('Could not find '+query+'. Try the full name.');return;}
    setChoices(items.map(entry=>({label:label(entry),action:()=>{setChoices([]);action(entry);}})));
    say('Which '+query+' did you mean? '+items.map(label).join(', ')+'. Choose from the options.');
  }
  function showQr() {
    const customer = store.customers?.find(entry=>entry.id===outstandingId);
    setPanel({type:'qr',amount:draft.lines.length ? total : customer ? balanceOf(store,customer) : 0});
  }
  function reverse(sale:Sale,kind:'void'|'partial',lines:Line[],undo=false) {
    const items=kind==='void' ? sale.items : sale.items.filter(item=>lines.some(line=>line.sku===item.sku));
    const preview=items.map(item=>showQty(lines.find(line=>line.sku===item.sku)?.quantityBase??item.quantityBase,item.unitSnapshot)+' '+item.nameSnapshot);
    stage({type:'reverse',saleId:sale.id,kind,lines,undo,reason:undo?'Undo last bill':kind==='void'?'Voided at counter':'Items returned at counter'},
      (kind==='void'?'Void':'Record a return on')+' bill #'+billNo(store,sale)+'? '+preview.join(', ')+'. This updates stock and balances.');
  }
  async function parse(transcript:string) {
    if(!transcript.trim() || queryLock.current || locked.current) return;
    queryLock.current=true;
    setError('');setChoices([]);
    try {
      const {intent,source} = await api<{intent:Intent;source:string}>('/api/intent/parse',{
        text:transcript,draftSkus:draft.lines.map(line=>line.sku),
      });
      setSource(source);
      if(intent.type!=='confirm') setAddition(undefined);
      switch (intent.type) {
        case 'confirm':
          if(addition) throw Error('Choose a product or cancel the addition before confirming.');
          if(pending) await confirm(pending);
          else if(canReview && needsCustomer) setPanel({type:'billingCustomer',checkout:true});
          else if(canReview && readBack.current?.draft===billKey(draft,paid) && readBack.current.revision===revision) {
            await confirm({command:saleCommand(draft),text:billRead(draft).text,id:operationId(),revision,reviewedBill:readBack.current.draft});
          }
          else say('Review and read back the draft before confirming.');
          break;
        case 'cancel':readBack.current=undefined;setPending(undefined);setPanel(undefined);say('Cancelled. Your draft is still open.');break;
        case 'order': {
          if(latestDraft.current!==draft || locked.current) throw Error('The bill changed. Run the order again.');
          if(draft.lines.length && !intent.mode && !intent.customer && intent.repairs.length && intent.repairs.every(issue=>(issue.options?.length??0)>1)){
            clarifyAddition({type:'clarifyAddition',lines:intent.lines,repairs:intent.repairs});
            break;
          }
          if(draft.lines.length && (!intent.lines.length || intent.issues.length)){
            throw Error(intent.issues[0] ?? 'Start with “Add” to append items to the current bill.');
          }
          if(draft.lines.length && !window.confirm('Replace the current bill? To keep it, cancel and start the next command with “Add”.')) break;
          setPanel(undefined);setPending(undefined);
          setPage('billing');
          const credit = intent.customer;
          const named = credit?.exact && credit.items.length===1 ? credit.items[0] : undefined;
          const next:Draft = {...emptyDraft,lines:intent.lines,mode:intent.mode??'cash',
            customerId:credit ? named?.id??'' : draft.customerId};
          setPaid('');
          setDraft(next);
          setIssues(intent.repairs.length ? intent.repairs : intent.issues.map(message=>({message,choices:[]})));
          if(credit && !named) choose(credit.items,credit.exact,credit.query,customerLabel,entry=>setDraft(value=>({...value,customerId:entry.id})));
          else if(intent.repairs.some(issue=>issue.options?.length)) say(billRead(next).clarify);
          else if(intent.issues.length) say('Check the items highlighted in the bill before confirming.');
          else if(next.lines.length) readBill(next,validBill(next,''),'');
          break;
        }
        case 'mode': {
          const next={...draft,mode:intent.mode};
          setPending(undefined);setDraft(next);
          if(draft.lines.length && !issues.length && !addition) readBill(next,validBill(next));
          else say(telugu ? 'చెల్లింపు పద్ధతి '+teluguModes[intent.mode]+'.' : 'Payment method '+modeNames[intent.mode]+'.');
          break;
        }
        case 'clarifyAddition':
          if(latestDraft.current!==draft || locked.current) throw Error('The bill changed. Repeat the addition on the current draft.');
          clarifyAddition(intent);
          break;
        case 'draftEdit': {
          if(latestDraft.current!==draft || locked.current) throw Error('The bill changed. Repeat the correction on the current draft.');
          const next=editDraft(draft,intent.edit);
          setPending(undefined);
          setPanel(undefined);
          setDraft(next);
          if(!next.lines.length){readBack.current=undefined;say('The bill is empty.');}
          else if(issues.length) say('Draft updated. Review the highlighted items before confirming.');
          else readBill(next,validBill(next));
          break;
        }
        case 'customerAdd':
          if(owner) setPanel({type:'customerAdd',name:intent.name,phone:intent.phone});
          else setError('Only the owner can add a customer.');
          break;
        case 'totalDue':
        case 'dueList': {
          if(!owner){setError('Only the owner can see customer balances.');break;}
          const report=await api<Report>('/api/counter/summary?period=today');
          setPage('customers');
          say('Total udhaar outstanding is '+money(report.outstanding)+'.');break;
        }
        case 'balance':
        case 'reminder':
        case 'payment':
          choose(intent.items,intent.exact,intent.query,customerLabel,customer=>{
            setOutstandingId(customer.id);
            const balance = balanceOf(store,customer);
            if(intent.type==='balance'){
              setPanel({type:'balance',customer});say(customer.name+' owes '+money(balance)+'.');
            } else if(intent.type==='reminder'){
              setPanel({type:'reminder',customer});say('Review the reminder for '+customer.name+'.');
            } else if(!owner){setError('Only the owner can record account payments.');}
            else if(intent.mode==='udhaar'){setError('Choose Cash or UPI for a payment received.');}
            else if(!intent.amount || intent.amount>balance){setError('Enter a positive amount up to '+money(balance)+'.');}
            else stage({type:'payment',customerId:customer.id,amount:intent.amount,mode:intent.mode==='upi'?'upi':'cash'},
              'Record '+money(intent.amount)+' from '+customer.name+' by '+modeNames[intent.mode]+'?');
          });break;
        case 'summary': {
          if(!owner){setError('Only the owner can view sales summaries.');break;}
          const report = await api<Report>('/api/counter/summary?period='+intent.period);
          setPeriod(intent.period);setPage('summary');
          say((intent.period==='today'?'Today':'Yesterday')+', '+report.bills+' bills, sales '+money(report.total)+
            '. Cash '+money(report.split.cash)+', UPI '+money(report.split.upi)+', Udhaar '+money(report.split.udhaar)+
            '. Outstanding '+money(report.outstanding)+'. Expenses '+money(report.spent)+(report.top.length?'. Top products: '+report.top.map(row=>row.name).join(', '):'')+'.');
          break;
        }
        case 'price':
        case 'stock':
          choose(intent.items,intent.exact,intent.query,entry=>entry.name,item=>{
            setPanel({type:'product',product:item});
            say(intent.type==='price' ? item.name+' costs '+money(item.sellPaise)+' per '+item.unit+'.'
              : item.name+' has '+showQty(item.stockBase,item.unit)+' in stock.');
          });break;
        case 'low': {
          const low = store.products.filter(item=>item.active && item.stockBase<=item.lowStockBase);
          say(low.length?low.length+' low stock items: '+low.slice(0,5).map(item=>item.name+', '+showQty(item.stockBase,item.unit)).join('; ')+'.':'No products are below their stock threshold.');
          break;
        }
        case 'qr':showQr();break;
        case 'restock': {
          if(!owner){setError('Only the owner can record restocks.');break;}
          const line = intent.lines[0];
          const item = line && product(line.sku);
          if(intent.issues.length || intent.lines.length!==1 || !item){setError(intent.issues[0]??'Name one product and quantity to restock.');break;}
          stage({type:'restock',sku:item.sku,quantityBase:line.quantityBase,cost:intent.cost??undefined},
            'Add '+showQty(line.quantityBase,item.unit)+' of '+item.name+(intent.cost?' at '+money(intent.cost)+' per '+item.unit:'')+'?');break;
        }
        case 'expense':
          if (!owner) setError('Only the owner can record expenses.');
          else if (intent.mode==='udhaar') setError('Choose Cash or UPI for an expense.');
          else if (!intent.amount) setPanel({type:'expense',initial:intent});
          else {
            const mode=intent.mode==='upi'?'upi':'cash';
            stage({type:'expense',description:intent.description,amount:intent.amount,category:intent.category,mode},
              'Record '+money(intent.amount)+' for '+intent.description+' under '+intent.category+' by '+modeNames[mode]+'?');
          }
          break;
        case 'reverse': {
          if(!owner){setError('Only the owner can reverse bills.');break;}
          if(intent.issues?.length){setError(intent.issues[0]);break;}
          const target = async (customer?:Customer) => {
            const recent = [...store.sales].reverse().find(entry=>!entry.reversal && (!customer || entry.customerId===customer.id));
            const sale = intent.undo || intent.last ? recent : store.sales.find(entry=>billNo(store,entry)===intent.number);
            if(!sale || dayKey(sale.createdAtISO)!==dayKey()){setError('Choose a bill from today.');return;}
            if(intent.undo && Date.now()-Date.parse(sale.createdAtISO)>60000){setError('The one-minute undo window has ended.');return;}
            let lines = intent.lines ?? [];
            if (intent.order) {
              const result=await api<{intent:Intent}>('/api/intent/parse',{text:intent.order});
              if (result.intent.type!=='order' || result.intent.issues.length) {setError('Specify the item and quantity to return.');return;}
              lines=result.intent.lines;
            }
            reverse(sale,intent.kind,lines,intent.undo);
          };
          if(intent.customer){
            const named=intent.customer;
            choose(named.items,named.exact,named.query,customerLabel,entry=>{void target(entry).catch(reason=>setError(errorText(reason)));});
          } else await target();
          break;
        }
      }
    } catch(reason) {readBack.current=undefined;setPending(undefined);setError(errorText(reason));}
    finally {queryLock.current=false;}
  }
  speechHandler.current = transcript=>void parse(transcript);
  function applyRepair(issue:Repair,item?:Product) {
    if(!item){if(owner)setPanel({type:'register',issue});else setError('Ask the owner to register this product.');return;}
    if(!issue.quantity) return;
    const base = issue.options?.find(line=>line.sku===item.sku)?.quantityBase
      ?? Math.round(issue.quantity*(issue.unit==='g'||issue.unit==='ml' ? 1 : scale(item.unit)));
    const remaining = issues.filter(entry=>entry!==issue);
    try {
      const next = editDraft(draft,{type:'add',lines:[{sku:item.sku,quantityBase:base}]});
      setDraft(next);
      setIssues(remaining);
      if(!remaining.length) readBill(next,validBill(next) && !addition);
    } catch(reason) {setError(errorText(reason));}
  }
  function navigate(value:Page) {
    if (page==='billing' && value!==page) window.kiranaStopSpeaking();
    setPage(value);setError('');setChoices([]);setAddition(undefined);
  }
  return <div className="workspace">
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="Kirana Voice AI home"><span className="logo-mark">K</span><span>Kirana Voice AI<small>Shop counter</small></span></a>
      <nav aria-label="Workspace">{pages.filter(entry=>owner || !['customers','summary','expenses','settings'].includes(entry.id)).map(entry=><button key={entry.id} aria-current={page===entry.id?'page':undefined} onClick={()=>navigate(entry.id)}><Icon name={entry.icon}/><span>{entry.label}</span></button>)}</nav>
      <div className="store-tag"><span className="store-dot"/><div><strong>{store.settings.storeName}</strong><small>{demo?'Demo store':owner?'Owner session':'Staff session'}</small></div></div>
    </aside>
    <main className="main-area">
      <div className="topbar"><span>Counter workspace</span><div className="actions">{demo && <span className="pill demo">Demo mode</span>}<span className="status"><span/>Database connected</span></div></div>
      <header className="page-header"><div><h1>{display.label}</h1><p>{display.description}</p></div>
        {page==='billing' && <button onClick={()=>{clearDraft();setNotice('Draft cleared.');}} disabled={!draft.lines.length && !text}>Clear draft</button>}
        {page==='summary' && <label className="period">Period <select value={period} onChange={event=>setPeriod(event.target.value as typeof period)}><option value="today">Today</option><option value="yesterday">Yesterday</option></select></label>}
      </header>
      {error && <p role="alert" className="notice error">{error}</p>}
      {(notice || voice.feedback) && <p role="status" className="notice">{voice.feedback || notice}</p>}
      {!!choices.length && <div className="notice actions">{choices.map((item,index)=><button key={index} onClick={item.action}>{item.label}</button>)}</div>}
      {undoActive && <div className="notice inline">Bill #{billNo(store,lastSale)} recorded. <button onClick={()=>reverse(lastSale,'void',[],true)}>Undo bill</button></div>}
      {page==='billing' && <div className="billing-layout">
        <div className="voice-stack">
          <section className="voice-card">
            <div className="card-title"><Icon name="mic" size={24}/><span className="voice-badge">{source==='model'?'Model assisted':source==='cache'?'Fallback · demo cache':'Rule-based parser'}</span></div>
            <h2>Take an order</h2>
            <p lang={telugu?'te':undefined}>{telugu
              ? (draft.lines.length ? `“${teluguAdd}” లేదా “${teluguChange}” అని చెప్పండి.` : 'మైక్ నొక్కి ఆర్డర్ చెప్పండి.')
              : (draft.lines.length ? 'Try “Add two Parle-G packets” or “Make the rice 500 grams”.' : 'Hold the mic to speak, or tap to start and stop.')}</p>
            <div className="mic-row"><button className={'mic-button'+(voice.listening?' listening':'')} aria-pressed={voice.listening}
              onPointerDown={event=>{press.current={at:Date.now(),wasListening:voice.listening};event.currentTarget.setPointerCapture(event.pointerId);if(!voice.listening)voice.start();}}
              onPointerUp={()=>{if(press.current && (press.current.wasListening || Date.now()-press.current.at>350)) voice.stop();press.current=undefined;}}
              onPointerCancel={()=>{voice.stop();press.current=undefined;}}
              onClick={event=>{if(event.detail===0){if(voice.listening)voice.stop();else voice.start();}}}>
              <Icon name="mic" size={24}/>{voice.listening?'Listening…':'Start listening'}</button>
              <label>Dictation language<select value={language} disabled={voice.listening} onChange={event=>{
                setLanguage(event.target.value as DictationLanguage);setAddition(undefined);
              }}>
                <option value="te-IN">తెలుగు</option><option value="en-IN">English / Hinglish</option><option value="hi-IN">हिन्दी</option><option value="kn-IN">ಕನ್ನಡ</option>
              </select></label></div>
          </section>
          <Card title="Type an order" actions={<Icon name="keyboard"/>}>
            <form onSubmit={event=>{event.preventDefault();void parse(text);}}>
              <label className="sr-only" htmlFor="order-text">Order or spoken command</label>
              <textarea id="order-text" lang={language} value={text} maxLength={500} onChange={event=>{setText(event.target.value);setAddition(undefined);}} placeholder={samples[0]}/>
              <button className="primary" disabled={!text.trim()||busy}>Run command <Icon name="arrow" size={16}/></button>
            </form>
            {addition && <div className="notice warning">
              <p>{addition.repairs[0].message}</p>
              <div className="actions">{addition.repairs[0].options?.map(line=><button type="button" key={line.sku} onClick={()=>chooseAddition(line)}>
                {product(line.sku)?.name??line.sku}
              </button>)}<button type="button" onClick={()=>setAddition(undefined)}>Cancel addition</button></div>
            </div>}
            <details><summary>Try an example</summary><div className="example-list" lang={language}>{samples.map(sample=><button key={sample} onClick={()=>{setText(sample);void parse(sample);}}>{sample}</button>)}</div></details>
          </Card>
          <div className="quick-actions">
            <button onClick={showQr}><Icon name="qr"/>Payment QR</button>
            {owner && <><button onClick={()=>setPanel({type:'expense'})}><Icon name="plus"/>Add expense</button><button onClick={()=>navigate('summary')}><Icon name="chart"/>Today's summary</button></>}
          </div>
        </div>
        <BillDraft draft={draft} store={store} onChange={value=>{setDraft(value);setPending(undefined);}} issues={issues} repair={applyRepair}
          onVoiceEdit={()=>{if(!queryLock.current) setVoiceEditOpen(true);}} voiceEditDisabled={!editableSkus.length || voice.listening || busy}
          onRead={()=>readBill(draft)} onReview={review} canReview={canReview} needsCustomer={needsCustomer} openQr={showQr} paid={paid}
          onPaidChange={value=>{setPaid(value);setPending(undefined);readBack.current=undefined;}}
          onWalkIn={()=>attachBillingCustomer('')} walkInSelected={walkInSelected}
          onAddCustomer={owner ? ()=>{if(!locked.current && !voice.listening) setPanel({type:'billingCustomer',newCustomer:true});} : undefined}
          onChooseCustomer={()=>{if(!locked.current && !voice.listening) setPanel({type:'billingCustomer'});}}/>
        {voiceEditOpen && <VoiceBillEdit language={language} skus={editableSkus} onClose={()=>setVoiceEditOpen(false)} onApply={edit=>{
          readBack.current=undefined;
          setPending(undefined);
          const next=editDraft(latestDraft.current,edit);
          setDraft(next);
          if(next.lines.length && !issues.length && !addition) readBill(next,validBill(next));
          else say('Draft updated. Review the bill before confirming.');
        }}/>}
      </div>}
      {page==='inventory' && <Inventory store={store} owner={owner} stage={stage} saveProduct={saveProduct}/>}
      {page==='customers' && owner && <Customers store={store} revision={revision} stage={stage} onQr={customer=>setPanel({type:'qr',amount:balanceOf(store,customer)})}/>}
      {(page==='summary'||page==='expenses') && owner && <Card title={page==='expenses'?'Cash and UPI expenses':period==='today'?'Today’s sales':'Yesterday’s sales'}>
        <Summary period={page==='expenses'?'today':period} revision={revision} expense={page==='expenses'} onExpense={()=>setPanel({type:'expense'})}/>
      </Card>}
      {page==='history' && <History store={store} owner={owner} onReceipt={sale=>setPanel({type:'receipt',sale})} onReturn={sale=>setPanel({type:'return',sale})}/>}
      {page==='settings' && owner && <div className="settings-grid"><Card title="Store profile">
        <form key={revision} onSubmit={event=>{
          event.preventDefault();const data=new FormData(event.currentTarget);
          stage({type:'settings',storeName:String(data.get('name')).trim(),upiId:String(data.get('upi')).trim()},'Save the store payment and profile settings?');
        }}>
          <label>Store name<input name="name" defaultValue={store.settings.storeName} required maxLength={80}/></label>
          <label>UPI ID<input name="upi" defaultValue={store.settings.upiId} placeholder="name@provider"/></label>
          <button className="primary">Review settings</button>
        </form></Card>
        <Card title="Microphone check"><MicTest/></Card>
        <Card title="Store tools"><div className="actions"><a className="button" href="/legacy#settings">Open full store settings</a>
          {demo && <button onClick={()=>setPanel({type:'reset'})}>Reset demo data</button>}<button onClick={()=>void onSignOut()}>Sign out</button></div></Card>
      </div>}
      {!owner && <div className="staff-signout"><button onClick={()=>void onSignOut()}>Sign out</button></div>}
      {pending && <div className={pending.command.type==='reverse'?'confirmation reversal':'confirmation'} role="region" aria-label="Confirm action">
        <div><strong>Confirm action</strong><p>{pending.text}</p></div><div className="actions">
          {pending.command.type==='expense' && <button disabled={busy} onClick={()=>{
            if(pending.command.type!=='expense')return;
            setPanel({type:'expense',initial:{...pending.command,type:'expense'}});
            setPending(undefined);setNotice('');
          }}>Edit</button>}
          <button disabled={busy} onClick={()=>{readBack.current=undefined;setPending(undefined);setNotice('Action cancelled.');}}>Cancel</button>
          <button className="primary" disabled={busy} onClick={()=>void confirm()}><Icon name="check"/>{busy?'Saving…':pending.command.type==='sale'?'Confirm sale':'Confirm'}</button></div>
      </div>}
      {panel && panel.type!=='register' && <Modal key={panel.type} title={panel.type==='qr'?'UPI payment':panel.type==='balance'?panel.customer.name:panel.type==='reminder'?'WhatsApp reminder':
        panel.type==='expense'?'Add expense':panel.type==='reset'?'Reset demo data':panel.type==='receipt'?'Receipt':panel.type==='customerAdd'?'Add customer':
        panel.type==='billingCustomer'?(panel.newCustomer?'New Kirana customer':panel.checkout?'Who is this bill for?':'Kirana customer'):panel.type==='product'?panel.product.name:'Void or return'}
        onClose={()=>setPanel(undefined)} disableClose={panel.type==='billingCustomer' && busy}>
        {panel.type==='customerAdd' && <CustomerForm name={panel.name} phone={panel.phone} stage={stage}/>}
        {panel.type==='billingCustomer' && panel.newCustomer && owner && <CustomerForm onSave={saveBillingCustomer}/>}
        {panel.type==='billingCustomer' && !panel.newCustomer && <BillingCustomerPicker customers={store.customers??[]} onChoose={attachBillingCustomer} busy={busy}
          onWalkIn={panel.checkout && draft.mode!=='udhaar' ? ()=>attachBillingCustomer('') : undefined}
          outstanding={owner && draft.mode==='udhaar' ? customer=>balanceOf(store,customer) : undefined}
          onSave={owner ? saveBillingCustomer : undefined}/>}
        {panel.type==='product' && <><p>Selling price {money(panel.product.sellPaise)} per {panel.product.unit}</p><p>In stock {showQty(panel.product.stockBase,panel.product.unit)}</p><p>Reorder threshold {showQty(panel.product.lowStockBase,panel.product.unit)}</p></>}
        {panel.type==='qr' && <QrView amount={panel.amount} store={store} demo={demo}/>}
        {panel.type==='balance' && <StatementView customer={panel.customer} revision={revision}/>}
        {panel.type==='reminder' && <Reminder customer={panel.customer} store={store}/>}
        {panel.type==='expense' && <ExpenseForm initial={panel.initial} onStage={stage}/>}
        {panel.type==='return' && <ReturnForm sale={panel.sale} store={store} stage={stage}/>}
        {panel.type==='receipt' && <>
          <Receipt sale={panel.sale} number={billNo(store,panel.sale)} onQr={()=>setPanel({type:'qr',amount:netSale(panel.sale)})}/>
          {panel.newSale && <SaleUpdates sale={panel.sale} store={store} showBalance={owner}/>}
        </>}
        {panel.type==='reset' && <><p>Replace sample bills, customers and stock in the demo store?</p><button className="primary" disabled={busy} onClick={async()=>{
          setBusy(true);
          try {await api('/api/demo/reset',{});onLoad(await api<Snapshot>('/api/counter'));clearDraft();setPanel(undefined);say('Demo data reset.');}
          catch(reason){setPanel(undefined);setError(errorText(reason));} finally{setBusy(false);}
        }}>Confirm demo reset</button></>}
      </Modal>}
      {panel?.type==='register' && <EditProduct name={panel.issue.name} onClose={()=>setPanel(undefined)} onSave={saveProduct}/>}
    </main>
  </div>;
}

function Receipt({sale,number,onQr}:{sale:Sale;number:number;onQr:()=>void}) {
  const total=netSale(sale);
  const rows = sale.items.map(item=>item.nameSnapshot+' · '+showQty(item.quantityBase,item.unitSnapshot)+' · '+money(item.amountPaise));
  const text = [sale.customerName??'Walk-in','Bill #'+number,...rows,'Net total '+money(total)].join('\n');
  return <div className="receipt">
    <div className="card-title"><strong>Bill #{number}</strong><span className="pill">{sale.reversal ? 'Reversed' : sale.paymentMode ? modeNames[sale.paymentMode] : 'Unrecorded'}</span></div>
    <p>{sale.customerName??'Walk-in'} · {new Date(sale.createdAtISO).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</p>
    <ul className="list">{sale.items.map((item,index)=><li key={item.sku}>{rows[index]}</li>)}</ul>
    <div className="bill-total"><strong>Net total</strong><strong>{money(total)}</strong></div>
    <div className="actions print-hide">
      <button onClick={()=>window.print()}>Print</button>
      <a className="button" href={whatsapp(sale.customerPhone??'',text)} target="_blank" rel="noreferrer">Share on WhatsApp</a>
      {!sale.reversal && <button onClick={onQr}>Payment QR</button>}
    </div>
  </div>;
}

function SaleUpdates({sale,store,showBalance}:{sale:Sale;store:Store;showBalance:boolean}) {
  const movements = store.movements.filter(move=>move.type==='sale' && move.saleId===sale.id);
  if(!movements.length && sale.paymentMode!=='udhaar') return null;
  const items = new Map(sale.items.map(item=>[item.sku,item]));
  const products = new Map(store.products.map(product=>[product.sku,product]));
  const customer = showBalance ? store.customers?.find(entry=>entry.id===sale.customerId) : undefined;
  return <section className="notice print-hide" aria-label="Store updates">
    {!!movements.length && <>
      <h3>Stock deducted</h3>
      <ul className="list">{movements.map(move=>{
        const item = items.get(move.sku);
        const product = products.get(move.sku);
        const unit = move.unitSnapshot??item?.unitSnapshot??'pcs';
        return <li key={move.sku}><div>{item?.nameSnapshot??move.sku}
          {product?.unit===unit && <small>{showQty(product.stockBase,unit)} in stock</small>}</div>
          <strong>−{showQty(-move.deltaBase,unit)}</strong></li>;
      })}</ul>
    </>}
    {sale.paymentMode==='udhaar' && <>
      <h3>Udhaar entry recorded</h3>
      <p>{money(sale.totalPaise)} added to {sale.customerName??'the customer'}’s account.</p>
      {customer && <p>Current balance <strong>{money(balanceOf(store,customer))}</strong></p>}
      {sale.dueDay && <p>Due {sale.dueDay}</p>}
    </>}
  </section>;
}

createRoot(document.getElementById('root')!).render(<App/>);
if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/service-worker.js').catch(()=>{});
}
