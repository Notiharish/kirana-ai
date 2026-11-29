import {useState} from 'react';
import {billNo,dayKey,modeNames,money,netSale,quantity,returned,scale,showQty,type Sale,type Store} from '../model';
import {Card,type Stage} from './common';

export function History({store,owner,onReceipt,onReturn}:{store:Store;owner:boolean;onReceipt:(sale:Sale)=>void;onReturn:(sale:Sale)=>void}) {
  const [query,setQuery] = useState('');
  const [page,setPage] = useState(0);
  const sales = store.sales.filter(sale=>[String(billNo(store,sale)),sale.customerName??'Walk-in',...sale.items.map(item=>item.nameSnapshot)]
    .some(value=>value.toLowerCase().includes(query.toLowerCase().replace(/^#/,'').trim()))).reverse();
  const current = Math.min(page,Math.max(0,Math.ceil(sales.length/10)-1));
  return <Card title="Transaction history">
    <label>Search bills<input value={query} onChange={event=>{setQuery(event.target.value);setPage(0);}} placeholder="Bill number, customer or product"/></label>
    <div className="table-wrap"><table><thead><tr><th>Bill</th><th>Customer</th><th>Payment</th><th>Total</th><th>Actions</th></tr></thead><tbody>
      {sales.slice(current*10,current*10+10).map(sale=><tr key={sale.id}>
        <td><strong>#{billNo(store,sale)}</strong><small>{new Date(sale.createdAtISO).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}</small></td>
        <td>{sale.customerName??'Walk-in'}</td><td><span className="pill">{sale.reversal ? sale.reversal.kind==='void'?'Voided':'Returned' : sale.paymentMode ? modeNames[sale.paymentMode] : 'Unrecorded'}</span></td>
        <td>{money(netSale(sale))}</td><td><div className="actions"><button onClick={()=>onReceipt(sale)}>Receipt</button>
          {owner && !sale.reversal && sale.items.some(item=>returned(sale,item.sku)<item.quantityBase) && dayKey(sale.createdAtISO)===dayKey() && <button onClick={()=>onReturn(sale)}>Void / return</button>}</div></td>
      </tr>)}</tbody></table>{!sales.length && <p className="empty">No matching bills.</p>}</div>
    <div className="toolbar pagination"><small>{sales.length ? current*10+1 : 0}–{Math.min(current*10+10,sales.length)} of {sales.length}</small><div className="actions"><button disabled={current===0} onClick={()=>setPage(current-1)}>Previous</button><button disabled={(current+1)*10>=sales.length} onClick={()=>setPage(current+1)}>Next</button></div></div>
  </Card>;
}

export function ReturnForm({sale,store,stage}:{sale:Sale;store:Store;stage:Stage}) {
  const [kind,setKind] = useState<'void'|'partial'>(sale.returns?.length?'partial':'void');
  return <form onSubmit={event=>{
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const lines = kind==='partial' ? sale.items.map(item=>({sku:item.sku,quantityBase:Math.round(Number(fields.get(item.sku))*scale(item.unitSnapshot))})).filter(line=>line.quantityBase>0) : [];
    if(kind==='partial' && !lines.length) return;
    stage({type:'reverse',saleId:sale.id,kind,lines,reason:String(fields.get('reason'))},
      (kind==='void' ? 'Void all items in' : 'Record the selected return on')+' bill #'+billNo(store,sale)+'? Stock and customer balances will update.');
  }}>
    <label>Action<select value={kind} onChange={event=>setKind(event.target.value as typeof kind)}>{!sale.returns?.length && <option value="void">Void bill</option>}<option value="partial">Return selected quantities</option></select></label>
    {kind==='partial' && sale.items.map(item=>{
      const remaining = item.quantityBase-returned(sale,item.sku);
      return remaining>0 && <label key={item.sku}>{item.nameSnapshot} · up to {showQty(remaining,item.unitSnapshot)}
        <input name={item.sku} type="number" min="0" max={quantity(remaining,item.unitSnapshot)} step={1/scale(item.unitSnapshot)}/></label>;
    })}
    <label>Reason<input name="reason" required maxLength={160}/></label>
    <button className="primary">Review {kind==='void'?'void':'return'}</button>
  </form>;
}
