import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import Fuse from 'fuse.js';
import {Icon} from './icons';
import {api,amountOf,balanceOf,modeNames,money,paise,quantity,scale,showQty,type BillingFollowUp,type Customer,type DraftEdit,type Line,type Mode,type Product,type Repair,type Store} from './model';
import {Card,Modal} from './panels';
import {useVoice} from './voice';

export type Draft = {lines:Line[];mode:Mode;customerId:string;discount:number;roundOff:number;allowShort:boolean};
export const emptyDraft:Draft = {lines:[],mode:'cash',customerId:'',discount:0,roundOff:0,allowShort:false};
export const cartTotal = (draft:Draft,store:Store) => draft.lines.reduce((sum,line)=>{
  const product = store.products.find(entry=>entry.sku===line.sku);
  return sum+amountOf(line.price??product?.sellPaise??0,line.quantityBase,product?.unit??'pcs');
},0)-draft.discount+draft.roundOff;
export function addLine(lines:Line[],line:Line) {
  if(lines.some(entry=>entry.sku===line.sku)) return lines.map(entry=>entry.sku===line.sku ? {...entry,quantityBase:entry.quantityBase+line.quantityBase} : entry);
  return [...lines,line];
}

export function editDraft(draft:Draft,edit:BillingFollowUp):Draft {
  let lines:Line[];
  if(edit.type==='add'){
    lines=edit.lines.reduce(addLine,draft.lines);
    if(lines.length>100 || lines.some(line=>line.quantityBase>10000000)){
      throw Error('This addition exceeds the supported bill size or item quantity.');
    }
  } else if(edit.type==='remove'){
    lines=draft.lines.filter(line=>line.sku!==edit.sku);
  } else {
    lines=draft.lines.map(line=>line.sku!==edit.sku ? line
      : edit.type==='quantity' ? {...line,quantityBase:edit.quantityBase} : {...line,price:edit.price});
  }
  return {...draft,lines,allowShort:false};
}

export function VoiceBillEdit({language,skus,onClose,onApply}:{language:string;skus:string[];onClose:()=>void;onApply:(edit:DraftEdit)=>void}) {
  const [text,setText] = useState('');
  const [error,setError] = useState('');
  const [applying,setApplying] = useState(false);
  const request = useRef<symbol>();
  useEffect(()=>()=>{request.current=undefined;},[]);
  const voice = useVoice(language,setText,setText);

  return <Modal title="Edit bill by voice" onClose={onClose}>
    {language==='te-IN' ? <p lang="te">“బియ్యం అర కిలోకి మార్చండి” లేదా “పార్లే జీ తీసేయండి” అని చెప్పండి.</p>
      : <p>Try “Change rice to 2 kg”, “Set rice price to 60 rupees”, or “Remove rice”.</p>}
    <form onSubmit={async event=>{
      event.preventDefault();
      if(request.current || voice.listening || !text.trim()) return;
      const attempt = Symbol();
      request.current=attempt;
      setError('');setApplying(true);
      try {
        const edit = await api<DraftEdit>('/api/intent/draft-edit',{text,skus});
        if(request.current!==attempt) return;
        onApply(edit);
        onClose();
      } catch(reason) {
        if(request.current===attempt) setError(reason instanceof Error ? reason.message : 'Could not apply the correction.');
      } finally {
        if(request.current===attempt){request.current=undefined;setApplying(false);}
      }
    }}>
      <label>Correction<textarea value={text} maxLength={500} readOnly={voice.listening || applying}
        onChange={event=>setText(event.target.value)} placeholder="Speak or type a correction" required/></label>
      {voice.feedback && <p role="status">{voice.feedback}</p>}
      {error && <p role="alert" className="notice error">{error}</p>}
      <div className="actions">
        <button type="button" disabled={applying} aria-pressed={voice.listening}
          onClick={voice.listening ? voice.stop : voice.start}><Icon name="mic"/>{voice.listening?'Stop listening':'Start listening'}</button>
        <button className="primary" disabled={applying || voice.listening || !text.trim()}>{applying?'Applying…':'Apply edit'}</button>
      </div>
    </form>
  </Modal>;
}

export function BillDraft({draft,store,onChange,onReview,issues,repair,onRead,onVoiceEdit,voiceEditDisabled,canReview,needsCustomer,openQr,paid,onPaidChange,onChooseCustomer,onAddCustomer,onWalkIn,walkInSelected,toast}:{draft:Draft;store:Store;onChange:(value:Draft)=>void;
  onReview:()=>void;issues:Repair[];repair:(issue:Repair,product?:Product)=>void;onRead:()=>void;onVoiceEdit:()=>void;voiceEditDisabled:boolean;
  canReview:boolean;needsCustomer:boolean;openQr:()=>void;paid:string;onPaidChange:(value:string)=>void;onChooseCustomer:()=>void;
  onAddCustomer?:()=>void;onWalkIn:()=>void;walkInSelected:boolean;toast?:ReactNode}) {
  const [search,setSearch] = useState('');
  const [custom,setCustom] = useState(false);
  const products = useMemo(()=>store.products.filter(product=>product.active),[store.products]);
  const fuse = useMemo(()=>new Fuse(products,{keys:['name','sku','aliases','barcode'],threshold:.32}),[products]);
  const matches = search.trim() ? fuse.search(search,{limit:6}).map(result=>result.item) : [];
  const customer = store.customers?.find(entry=>entry.id===draft.customerId);
  const total = cartTotal(draft,store);
  const exceeds = !!customer && draft.mode==='udhaar' && customer.creditLimitPaise!==undefined && balanceOf(store,customer)+total>customer.creditLimitPaise;
  const short = draft.lines.some(line=> (products.find(p=>p.sku===line.sku)?.stockBase ?? Infinity) < line.quantityBase);
  const cashShort = draft.mode==='cash' && paid!=='' && paise(paid)<total;
  const update = (next:Partial<Draft>)=>onChange({...draft,...next,allowShort:next.allowShort??false});
  const modify = (line:Line,fields:Partial<Line>)=>update({lines:draft.lines.map(entry=>entry.sku===line.sku ? {...line,...fields} : entry)});
  const add = (product:Product) => {
    update({lines:addLine(draft.lines,{sku:product.sku,quantityBase:scale(product.unit)})});
    setSearch('');
  };
  return <Card title="Current bill" actions={<div className="actions">
    <button type="button" disabled={voiceEditDisabled} onClick={onVoiceEdit}><Icon name="mic" size={16}/>Voice edit</button>
    <span className="pill">{draft.lines.length} {draft.lines.length===1?'line':'lines'}</span>
  </div>}>
    {toast}
    <div className="field-grid">
      <label>Find product<input placeholder="Name, alias, SKU or barcode" value={search} onChange={event=>setSearch(event.target.value)}
        onKeyDown={event=>{if(event.key==='Enter' && matches.length===1){event.preventDefault();add(matches[0]);}}}/></label>
      <fieldset><legend>Customer</legend><div className="actions payment">
        <button type="button" aria-pressed={!customer && walkInSelected} onClick={onWalkIn}>Walk-in</button>
        <button type="button" aria-haspopup="dialog" aria-pressed={!!customer} onClick={onChooseCustomer}>Kirana customer</button>
      </div>{customer && <small>{customer.name}{customer.phone ? ' · '+customer.phone : ''}</small>}</fieldset>
    </div>
    {customer && <CustomerBalance store={store} customer={customer}/>}
    {!!search && <div className="search-results">{matches.map(product=><button key={product.sku} onClick={()=>add(product)}>{product.name} · {money(product.sellPaise)} / {product.unit}</button>)}{!matches.length && <small>No matches.</small>}</div>}
    {!!issues.length && <div className="notice warning"><strong>Check these items before confirming</strong>{issues.map((issue,index)=><div className="repair" key={index}>
      <p>{issue.message}</p><div className="actions">{issue.choices.map(product=><button key={product.sku} onClick={()=>repair(issue,product)}>{product.name}</button>)}
        {issue.name && <button onClick={()=>repair(issue)}>Add as new product</button>}</div>
    </div>)}</div>}
    {!draft.lines.length && <div className="bill-empty"><Icon name="bill" size={30}/><strong>No items yet</strong><p>Speak an order or find a product to start a bill.</p></div>}
    <div className="draft-lines">{draft.lines.map(line=>{
      const product = products.find(entry=>entry.sku===line.sku);
      const name = product?.name??line.name??line.sku;
      const unit = product?.unit??'pcs';
      const value = line.price??product?.sellPaise??0;
      return <div className="draft-line" key={line.sku}>
        <div className="card-title"><div><strong>{name}</strong>{product && <small className={product.stockBase<line.quantityBase?'negative':''}>{showQty(product.stockBase,unit)} in stock</small>}</div>
          <strong>{money(amountOf(value,line.quantityBase,unit))}</strong></div>
        <div className="line-edit"><div className="number-step"><button aria-label={'Decrease '+name} onClick={()=>modify(line,{quantityBase:Math.max(unit==='pcs'?1:50,line.quantityBase-(unit==='pcs'?1:250))})}>−</button>
          <input type="number" aria-label={name+' quantity in '+unit} min={1/scale(unit)} step={1/scale(unit)} value={quantity(line.quantityBase,unit)} onChange={event=>modify(line,{quantityBase:Math.round(Number(event.target.value)*scale(unit))})}/>
          <button aria-label={'Increase '+name} onClick={()=>modify(line,{quantityBase:line.quantityBase+(unit==='pcs'?1:250)})}>+</button></div>
          <small>{unit}</small><label className="price-input"><span>Price (₹)</span><input aria-label={name+' unit price'} type="number" min=".01" step=".01" value={value/100} onChange={event=>modify(line,{price:paise(event.target.value)})}/></label>
          <button aria-label={'Remove '+name} className="quiet" onClick={()=>update({lines:draft.lines.filter(entry=>entry.sku!==line.sku)})}>×</button></div>
        {product && line.price!==undefined && line.price!==product.sellPaise && <small>List price {money(product.sellPaise)} / {unit}</small>}
        {unit!=='pcs' && <div className="actions chips">{[[250,'¼'],[500,'½'],[1000,'1']].map(([base,label])=><button key={base} onClick={()=>modify(line,{quantityBase:Number(base)})}>{label} {unit}</button>)}</div>}
      </div>;
    })}</div>
    <button className="quiet add-custom" onClick={()=>setCustom(true)}><Icon name="plus" size={16}/> Custom item</button>
    {custom && <Modal title="Add custom item" onClose={()=>setCustom(false)}><form onSubmit={event=>{
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      update({lines:[...draft.lines,{sku:'CUSTOM-'+Date.now(),quantityBase:1,name:String(data.get('name')).trim(),price:paise(data.get('price'))}]});
      setCustom(false);
    }}><label>Item name<input name="name" defaultValue="Other item" maxLength={100} required/></label>
      <label>Price (₹)<input name="price" type="number" min=".01" step=".01" required/></label><button className="primary">Add to draft</button></form></Modal>}
    {!!draft.lines.length && <>
      <div className="field-grid"><label>Discount (₹)<input type="number" min="0" step=".01" value={draft.discount/100} onChange={event=>update({discount:paise(event.target.value)})}/></label>
        <label>Round-off (₹)<input type="number" step=".01" value={draft.roundOff/100} onChange={event=>update({roundOff:paise(event.target.value)})}/></label></div>
      <div className="actions payment" aria-label="Payment method">{(['cash','upi','udhaar'] as const).map(mode=><button key={mode} aria-pressed={draft.mode===mode} onClick={()=>update({mode})}>{modeNames[mode]}</button>)}</div>
      {draft.mode==='cash' && <div className="cash-change"><label>Cash received (₹)<input type="number" min="0" step=".01" value={paid} onChange={event=>onPaidChange(event.target.value)}/></label>
        {paid!=='' && <span>{cashShort?'Cash is short':'Change '+money(paise(paid)-total)}</span>}</div>}
      {draft.mode==='upi' && <button onClick={openQr}><Icon name="qr"/> Show exact-amount QR</button>}
      {draft.mode==='udhaar' && !customer && <p className="notice warning">Choose a saved customer for Udhaar.</p>}
      {draft.mode==='udhaar' && <div className="actions">
        <button type="button" aria-haspopup="dialog" onClick={onChooseCustomer}>Existing customer</button>
        {onAddCustomer && <button type="button" aria-haspopup="dialog" onClick={onAddCustomer}><Icon name="plus" size={16}/>Add new customer</button>}
      </div>}
      {exceeds && <p className="notice warning">This bill would exceed the customer’s credit limit.</p>}
      {short && <label className="notice warning inline"><input type="checkbox" checked={draft.allowShort} onChange={event=>update({allowShort:event.target.checked})}/>Stock is short. Sell anyway.</label>}
      <div className="bill-total"><span>Total</span><strong>{money(total)}</strong></div>
      <div className="actions"><button onClick={onRead}>Read bill aloud</button><button className="primary" disabled={!canReview||cashShort||exceeds} onClick={onReview}>
        {needsCustomer?'Continue to customer':'Review and confirm'} <Icon name="arrow" size={16}/></button></div>
    </>}
  </Card>;
}

function CustomerBalance({store,customer}:{store:Store;customer:Customer}) {
  return <p className="customer-note">Udhaar balance <strong>{money(balanceOf(store,customer))}</strong>
    {customer.creditLimitPaise!==undefined && <> · Credit limit <strong>{money(customer.creditLimitPaise)}</strong></>}</p>;
}
