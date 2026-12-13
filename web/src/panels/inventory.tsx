import {useMemo,useState} from 'react';
import Fuse from 'fuse.js';
import {Icon} from '../icons';
import {money,paise,quantity,scale,showQty,type Command,type Product,type Store,type Unit} from '../model';
import {Card,Modal,type Stage} from './common';

type SaveProduct = (command:Extract<Command,{type:'product'}>,onError:(message:string)=>void)=>Promise<boolean>;

export function Inventory({store,owner,stage,saveProduct}:{store:Store;owner:boolean;stage:Stage;saveProduct:SaveProduct}) {
  const [search,setSearch] = useState('');
  const [low,setLow] = useState(false);
  const [editing,setEditing] = useState<Product|null|undefined>();
  const [restock,setRestock] = useState<Product>();
  const products = useMemo(()=>store.products.filter(product=>product.active),[store.products]);
  const fuse = useMemo(()=>new Fuse(products,{keys:['name','sku','aliases','barcode'],threshold:0.3}),[products]);
  const rows = (search ? fuse.search(search).map(result=>result.item) : products).filter(product=>!low || product.stockBase<=product.lowStockBase);
  return <Card title="Stock list" actions={owner && <button className="primary" onClick={()=>setEditing(null)}><Icon name="plus"/>Add product</button>}>
    <div className="toolbar"><label>Search products<input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Name, alias, SKU or barcode"/></label><label className="inline"><input type="checkbox" checked={low} onChange={event=>setLow(event.target.checked)}/> Low stock only</label></div>
    <div className="table-wrap"><table><thead><tr><th>Product</th><th>Category</th><th>Stock</th><th>Selling price</th>{owner && <th>Actions</th>}</tr></thead><tbody>
      {rows.map(product=><tr key={product.sku}><td><strong>{product.name}</strong><small>{product.sku}</small></td><td>{product.category}</td>
        <td><span className={product.stockBase<=product.lowStockBase?'pill danger':'pill'}>{showQty(product.stockBase,product.unit)}</span></td><td>{money(product.sellPaise)} / {product.unit}</td>
        {owner && <td><div className="actions"><button onClick={()=>setRestock(product)}>Restock</button><button onClick={()=>setEditing(product)}>Edit</button></div></td>}</tr>)}
    </tbody></table>{!rows.length && <p className="empty">No matching products.</p>}</div>
    {editing!==undefined && <EditProduct product={editing} onClose={()=>setEditing(undefined)} onSave={saveProduct}/>}
    {restock && <Modal title={'Restock '+restock.name} onClose={()=>setRestock(undefined)}>
      <form onSubmit={event=>{
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const quantityBase = Math.round(Number(fields.get('quantity'))*scale(restock.unit));
        const cost = fields.get('cost') ? paise(fields.get('cost')) : undefined;
        stage({type:'restock',sku:restock.sku,quantityBase,cost},'Add '+showQty(quantityBase,restock.unit)+' of '+restock.name+(cost ? ' at '+money(cost)+' per '+restock.unit : '')+'?');
        setRestock(undefined);
      }}>
        <p>Current stock {showQty(restock.stockBase,restock.unit)}</p>
        <label>Quantity ({restock.unit})<input name="quantity" type="number" required min={1/scale(restock.unit)} step={1/scale(restock.unit)}/></label>
        <label>New cost per {restock.unit} (optional)<input name="cost" type="number" min=".01" step=".01"/></label>
        <button className="primary">Review restock</button>
      </form>
    </Modal>}
  </Card>;
}

export function EditProduct({product,name,onClose,onSave}:{product?:Product|null;name?:string;onClose:()=>void;onSave:SaveProduct}) {
  const [unit,setUnit] = useState<Unit>(product?.unit??'pcs');
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  const unitChanged = !!product && product.unit!==unit;
  return <Modal title={product?'Edit product':'Add product'} onClose={onClose}>
    <form onSubmit={async event=>{
      event.preventDefault();
      if(saving) return;
      const fields = new FormData(event.currentTarget);
      setError('');
      setSaving(true);
      try {
        const saved = await onSave({type:'product',sku:String(fields.get('sku')).trim(),originalSku:product?.sku??null,
          name:String(fields.get('name')),category:String(fields.get('category')),unit,
          stockBase:unitChanged ? Math.round(Number(fields.get('stock'))*scale(unit)) : undefined,
          aliases:String(fields.get('aliases')).split(',').map(value=>value.trim()).filter(Boolean),
          buy:paise(fields.get('buy')),sell:paise(fields.get('sell')),low:Math.round(Number(fields.get('low'))*scale(unit))},setError);
        if(saved) onClose();
      } finally {
        setSaving(false);
      }
    }}>
      {error && <p role="alert" className="notice error">{error}</p>}
      <div className="field-grid"><label>SKU<input name="sku" defaultValue={product?.sku} maxLength={40} required/></label>
        <label>Name<input name="name" defaultValue={product?.name??name} required maxLength={100}/></label>
        <label>Category<input name="category" defaultValue={product?.category??'Groceries'} required maxLength={50}/></label>
        <label>Unit<select value={unit} onChange={event=>setUnit(event.target.value as Unit)}><option>pcs</option><option>kg</option><option>L</option></select></label>
        <label>Cost price (₹ per {unit})<input name="buy" type="number" defaultValue={(product?.buyPaise??0)/100} min="0" step=".01" required/></label>
        <label>Selling price (₹ per {unit})<input name="sell" type="number" defaultValue={product && product.sellPaise/100 || undefined} min=".01" step=".01" required/></label>
        <label>Low stock threshold ({unit})<input key={unit} name="low" type="number" min="0" step={1/scale(unit)} defaultValue={unitChanged ? undefined : quantity(product?.lowStockBase??0,unit)} required/></label>
        {unitChanged && <label>Current stock ({unit})<input key={unit} name="stock" type="number" min="0" step={1/scale(unit)} required/></label>}
        <label>Aliases, comma separated<input name="aliases" defaultValue={product?.aliases.join(', ')}/></label></div>
      <button className="primary" disabled={saving}>{saving?'Saving…':'Save product'}</button>
    </form>
  </Modal>;
}
