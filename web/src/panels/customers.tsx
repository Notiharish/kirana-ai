import {useEffect,useState} from 'react';
import {Icon} from '../icons';
import {api,balanceOf,modeNames,money,paise,whatsapp,type Command,type Customer,type Statement,type Store} from '../model';
import {Card,Modal,type Stage} from './common';

export function PaymentForm({customer,store,amount,onStage}:{customer:Customer;store:Store;amount?:number;onStage:Stage}) {
  const balance = balanceOf(store,customer);
  return <form onSubmit={event=>{
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const received = paise(fields.get('amount'));
    const mode = fields.get('mode')==='upi'?'upi':'cash';
    onStage({type:'payment',customerId:customer.id,amount:received,mode},'Record '+money(received)+' from '+customer.name+' by '+modeNames[mode]+'?');
  }}>
    <p>Outstanding {money(balance)}</p>
    <div className="field-grid"><label>Amount received (₹)<input name="amount" type="number" min=".01" max={balance/100} step=".01" defaultValue={amount ? amount/100 : undefined} required/></label>
      <label>Payment method<select name="mode"><option value="cash">Cash</option><option value="upi">UPI</option></select></label></div>
    <button className="primary" disabled={balance<=0}>Review payment</button>
  </form>;
}

export function StatementView({customer,revision}:{customer:Customer;revision:number}) {
  const [statement,setStatement] = useState<Statement>();
  const [error,setError] = useState('');
  useEffect(()=>{
    let current = true;
    api<Statement>('/api/counter/customer/'+encodeURIComponent(customer.id)).then(value=>{if(current)setStatement(value);})
      .catch(reason=>{if(current)setError(reason.message);});
    return ()=>{current=false;};
  },[customer.id,revision]);
  return <>{error && <p role="alert" className="notice error">{error}</p>}{statement && <>
    <div className="balance"><strong>{money(statement.balance)}</strong><small>Udhaar outstanding</small></div>
    <h3>Recent account entries</h3>
    <ul className="list">{statement.entries.map((entry,index)=><li key={index}><span>{entry.description}<small>{new Date(entry.date).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}</small></span><strong>{money(entry.amount)}</strong></li>)}</ul>
    {!statement.entries.length && <p>No account entries yet.</p>}
  </>}</>;
}

export function Reminder({customer,store}:{customer:Customer;store:Store}) {
  const [language,setLanguage] = useState('en');
  const amount = money(balanceOf(store,customer));
  const message = language==='hi' ? 'Namaste '+customer.name+', '+store.settings.storeName+' par aapka '+amount+' baaki hai. Kripya payment kar dijiye. Dhanyavaad!'
    : 'Hi '+customer.name+', your balance with '+store.settings.storeName+' is '+amount+'. Please pay when you can. Thank you.';
  return <>
    <label>Message language<select value={language} onChange={event=>setLanguage(event.target.value)}><option value="en">English</option><option value="hi">Hinglish</option></select></label>
    <p className="notice">{message}</p>
    {customer.phone && balanceOf(store,customer)>0 ? <a className="button primary" href={whatsapp(customer.phone,message)} target="_blank" rel="noreferrer">Open WhatsApp draft</a>
      : <p>{customer.phone ? 'This account is paid up.' : 'This customer needs a phone number before you can share.'}</p>}
  </>;
}

export function Customers({store,revision,stage,onQr}:{store:Store;revision:number;stage:Stage;onQr:(customer:Customer)=>void}) {
  const [selected,setSelected] = useState<{type:'statement'|'payment'|'reminder';id:string}>();
  const [creating,setCreating] = useState(false);
  const [query,setQuery] = useState('');
  const customers = (store.customers??[]).filter(customer=>[customer.name,customer.phone].some(value=>value?.toLowerCase().includes(query.toLowerCase())))
    .sort((a,b)=>balanceOf(store,b)-balanceOf(store,a));
  const customer = store.customers?.find(entry=>entry.id===selected?.id);
  return <Card title="Customer accounts" actions={<button className="primary" onClick={()=>setCreating(true)}><Icon name="plus"/>Add customer</button>}>
    <label>Find customer<input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Name or phone number"/></label>
    <div className="table-wrap"><table><thead><tr><th>Customer</th><th>Outstanding</th><th>Actions</th></tr></thead><tbody>
      {customers.map(entry=><tr key={entry.id}><td><strong>{entry.name}</strong><small>{entry.phone??'No phone saved'}</small></td><td>{money(balanceOf(store,entry))}</td><td><div className="actions">
        <button onClick={()=>setSelected({id:entry.id,type:'statement'})}>Statement</button>
        <button onClick={()=>setSelected({id:entry.id,type:'payment'})}>Receive payment</button>
        <button onClick={()=>setSelected({id:entry.id,type:'reminder'})}>Remind</button>
        {balanceOf(store,entry)>0 && <button onClick={()=>onQr(entry)}>Payment QR</button>}
      </div></td></tr>)}</tbody></table>{!customers.length && <p className="empty">No matching customers.</p>}</div>
    {customer && selected && <Modal title={customer.name} onClose={()=>setSelected(undefined)}>
      {selected.type==='statement' && <StatementView customer={customer} revision={revision}/>}
      {selected.type==='payment' && <PaymentForm customer={customer} store={store} onStage={(command,text)=>{setSelected(undefined);stage(command,text);}}/>}
      {selected.type==='reminder' && <Reminder customer={customer} store={store}/>}
    </Modal>}
    {creating && <Modal title="Add customer" onClose={()=>setCreating(false)}>
      <CustomerForm stage={(command,text)=>{setCreating(false);stage(command,text);}}/>
    </Modal>}
  </Card>;
}

type CustomerCommand = Extract<Command,{type:'customer'}>;
type CustomerFormProps = {name?:string;phone?:string} & (
  {stage:Stage;onSave?:never} | {stage?:never;onSave:(command:CustomerCommand)=>Promise<void>}
);

export function CustomerForm({stage,name,phone,onSave}:CustomerFormProps) {
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  return <form onSubmit={async event=>{
      event.preventDefault();
      if(saving) return;
      const data = new FormData(event.currentTarget);
      const value = (name:string)=>String(data.get(name)??'').trim();
      const phone = value('phone').replace(/[\s()-]/g,'');
      const name = value('name');
      const normalizedPhone = /^\d{10}$/.test(phone) ? '+91'+phone : phone;
      const address = value('address');
      const command:CustomerCommand = {type:'customer',name,phone:normalizedPhone||undefined,
        address:address||undefined,opening:paise(data.get('opening')),limit:value('limit') ? paise(data.get('limit')) : undefined};
      if(stage){
        stage(command,'Add '+name+' with an opening balance of '+money(command.opening)+'?');
        return;
      }
      if(!name || !address || !/^\+[1-9]\d{7,14}$/.test(normalizedPhone)){
        setError('Enter a name, a valid phone number, and an address.');
        return;
      }
      setError('');setSaving(true);
      try {await onSave(command);}
      catch(reason){setError(reason instanceof Error ? reason.message : 'Could not save the customer.');}
      finally {setSaving(false);}
    }}>
      <label>Name<input name="name" defaultValue={name} required maxLength={80}/></label>
      <label>Phone number<input name="phone" defaultValue={phone} type="tel" autoComplete="tel" placeholder="+91" required={!!onSave} maxLength={32}/></label>
      <label>Address<textarea name="address" autoComplete="street-address" maxLength={300} required={!!onSave} rows={2}/></label>
      {stage && <div className="field-grid"><label>Opening balance (₹)<input name="opening" type="number" min="0" step=".01" defaultValue="0" required/></label>
        <label>Credit limit (₹)<input name="limit" type="number" min="0" step=".01"/></label></div>}
      {error && <p role="alert" className="notice error">{error}</p>}
      <button className="primary" disabled={saving}>{saving?'Saving…':onSave?'Save and use in bill':'Review customer'}</button>
    </form>;
}

export function BillingCustomerPicker({customers,onChoose,onSave,onWalkIn,busy,outstanding}:{customers:Customer[];onChoose:(id:string)=>void;
  onSave?:CustomerFormProps['onSave'];onWalkIn?:()=>void;busy:boolean;outstanding?:(customer:Customer)=>number}) {
  const [creating,setCreating] = useState(false);
  const [search,setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const digits = query.replace(/\D/g,'');
  const matches = customers.filter(customer=>customer.name.toLowerCase().includes(query) ||
    (digits && customer.phone?.includes(digits))).sort((left,right)=>left.name.localeCompare(right.name));
  return <>
    {(onSave || onWalkIn) && <div className="actions payment" role="group" aria-label="Customer type">
      <button type="button" aria-pressed={!creating} disabled={busy} onClick={()=>setCreating(false)}>Existing customer</button>
      {onSave && <button type="button" aria-pressed={creating} disabled={busy} onClick={()=>setCreating(true)}>New customer</button>}
      {onWalkIn && <button type="button" disabled={busy} onClick={onWalkIn}>Walk-in</button>}
    </div>}
    {creating && onSave ? <CustomerForm onSave={onSave}/> : <>
      <label>Find a saved customer<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Name or phone number"/></label>
      <ul className="list">{matches.map(customer=><li key={customer.id}>
        <button className="customer-choice" type="button" onClick={()=>onChoose(customer.id)} disabled={busy}>
          <span><strong>{customer.name}</strong>{customer.phone && <small>{customer.phone}</small>}
            {outstanding && <small>{money(outstanding(customer))} outstanding</small>}</span>
        </button>
      </li>)}</ul>
      {!matches.length && <p role="status">No matching customers.</p>}
    </>}
  </>;
}
