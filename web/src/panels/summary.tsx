import {useEffect,useState,type FormEvent} from 'react';
import {api,modeNames,money,paise,showQty,type Report} from '../model';
import {speak} from '../voice';
import type {Stage} from './common';

const categories = ['Transport','Utilities','Supplies','Staff','Rent','Food','Other'];
export function ExpenseForm({onStage,initial}:{onStage:Stage;initial?:{description:string;amount:number|null;category:string;mode:string}}) {
  return <form onSubmit={(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const description = String(fields.get('description')).trim();
    const amount = paise(fields.get('amount'));
    const mode = fields.get('mode')==='upi'?'upi':'cash';
    const category = String(fields.get('category'));
    onStage({type:'expense',description,amount,mode,category},'Record '+money(amount)+' for '+description+' under '+category+' by '+modeNames[mode]+'?');
  }}>
    <label>Description<input name="description" defaultValue={initial?.description} maxLength={120} required/></label>
    <div className="field-grid"><label>Amount (₹)<input name="amount" type="number" min=".01" step=".01" defaultValue={initial?.amount ? initial.amount/100 : undefined} required/></label>
      <label>Category<select name="category" defaultValue={initial?.category ?? 'Other'}>{categories.map(category=><option key={category}>{category}</option>)}</select></label>
      <label>Payment method<select name="mode" defaultValue={initial?.mode==='upi'?'upi':'cash'}><option value="cash">Cash</option><option value="upi">UPI</option></select></label></div>
    <button className="primary">Review expense</button>
  </form>;
}

export function Summary({period,revision,expense,onExpense}:{period:'today'|'yesterday';revision:number;expense?:boolean;onExpense:()=>void}) {
  const [report,setReport] = useState<Report>();
  const [profit,setProfit] = useState(false);
  const [error,setError] = useState('');
  useEffect(()=>{
    let current=true;
    api<Report>('/api/counter/summary?period='+period+'&profit='+profit).then(value=>{if(current){setReport(value);setError('');}})
      .catch(reason=>{if(current)setError(reason.message);});
    return ()=>{current=false;};
  },[period,revision,profit]);
  if(error) return <p role="alert" className="notice error">{error}</p>;
  if(!report) return <p>Loading the sales summary…</p>;
  function read() {
    if(!report)return;
    speak((period==='today'?'Today':'Yesterday')+', '+report.bills+' bills, sales '+money(report.total)+'. Cash '+money(report.split.cash)
      +', UPI '+money(report.split.upi)+', Udhaar '+money(report.split.udhaar)+'. Outstanding '+money(report.outstanding)+'. Expenses '+money(report.spent)+'. '
      +(report.top.length?'Top products: '+report.top.map(item=>item.name).join(', ')+'. ':'')
      +(profit && report.net!==undefined ? 'Gross profit '+money(report.gross??0)+', net profit '+money(report.net)+'.' : ''));
  }
  return <>
    {!expense && <><div className="metrics">
      {[['Net sales',money(report.total)],['Bills',report.bills],['Outstanding udhaar',money(report.outstanding)],['Expenses',money(report.spent)]].map(([label,value])=><div className="metric" key={label}><small>{label}</small><strong>{value}</strong></div>)}
      {profit && report.net!==undefined && <><div className="metric"><small>Gross profit</small><strong>{money(report.gross??0)}</strong></div><div className="metric"><small>Net profit</small><strong>{money(report.net)}</strong></div></>}
    </div><div className="split-summary">{Object.entries(report.split).filter(([name,value])=>name!=='unrecorded'||value).map(([name,value])=><div key={name}><small>{modeNames[name as keyof typeof modeNames]??'Unrecorded'}</small><strong>{money(value)}</strong></div>)}</div>
      {!!report.top.length && <><h3>Top products by revenue</h3><ul className="list">{report.top.map(item=><li key={item.name}><span>{item.name}<small>{showQty(item.quantity,item.unit)}</small></span><strong>{money(item.revenue)}</strong></li>)}</ul></>}
      <div className="actions"><button onClick={read}>Read summary aloud</button><button onClick={()=>setProfit(!profit)}>{profit?'Hide profit':'Show owner profit'}</button></div></>}
    <div className="card-title subhead"><h3>{period==='today'?'Today’s':'Yesterday’s'} expenses · {money(report.spent)}</h3>{period==='today' && <button onClick={onExpense}>Add expense</button>}</div>
    <ul className="list">{report.expenses.map(item=><li key={item.id}><span>{item.description}<small>{item.category??'Other'} · {modeNames[item.mode]}</small></span><strong>{money(item.amountPaise)}</strong></li>)}</ul>
    {!report.expenses.length && <p>No expenses recorded.</p>}
  </>;
}
