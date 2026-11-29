import {useEffect,useState} from 'react';
import {Icon} from '../icons';
import {api,balanceOf,modeNames,money,paise,whatsapp,type Customer,type Statement,type Store} from '../model';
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

export function CustomerForm({stage,name,phone}:{stage:Stage;name?:string;phone?:string}) {
  return <form onSubmit={event=>{
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const value = (name:string)=>String(data.get(name)??'').trim();
      const phone = value('phone').replace(/[\s()-]/g,'');
      const name = value('name');
      stage({type:'customer',name,phone:phone && (/^\d{10}$/.test(phone) ? '+91'+phone : phone) || undefined,
        address:value('address')||undefined,opening:paise(data.get('opening')),limit:value('limit') ? paise(data.get('limit')) : undefined},
      'Add '+name+' with an opening balance of '+money(paise(data.get('opening')))+'?');

    }}>
      <label>Name<input name="name" defaultValue={name} required maxLength={80}/></label>
      <label>Phone number<input name="phone" defaultValue={phone} type="tel" placeholder="+91"/></label>
      <label>Address<input name="address" maxLength={300}/></label>
      <div className="field-grid"><label>Opening balance (₹)<input name="opening" type="number" min="0" step=".01" defaultValue="0" required/></label>
        <label>Credit limit (₹)<input name="limit" type="number" min="0" step=".01"/></label></div>
      <button className="primary">Review customer</button>
    </form>;
}
