export type Unit = 'kg' | 'L' | 'pcs';
export type Mode = 'cash' | 'upi' | 'udhaar';
export type Role = 'owner' | 'staff';
export type Product = {sku:string;name:string;category:string;aliases:string[];unit:Unit;buyPaise:number;sellPaise:number;stockBase:number;lowStockBase:number;active:boolean;barcode?:string};
export type Customer = {id:string;name:string;phone?:string;address?:string;creditLimitPaise?:number;openingPaise:number;openingPayments:Payment[]};
type Payment = {amountPaise:number};
export type Line = {sku:string;quantityBase:number;price?:number;name?:string};
export type DraftEdit = {sku:string} & ({type:'remove'} | {type:'quantity';quantityBase:number} | {type:'price';price:number});
export type BillingFollowUp = DraftEdit | {type:'add';lines:Line[]};
export type SaleItem = {sku:string;nameSnapshot:string;quantityBase:number;unitSnapshot:Unit;amountPaise:number};
export type Sale = {id:string;billNo?:number;createdAtISO:string;customerId?:string;customerName?:string;customerPhone?:string;paymentMode?:Mode;items:SaleItem[];
  totalPaise:number;dueDay?:string;udhaarPayments?:Payment[];reversal?:{kind:string};returns?:{items:{sku:string;amountPaise:number;quantityBase:number}[]}[]};
export type StockMovement = {sku:string;type:string;saleId?:string;deltaBase:number;unitSnapshot?:Unit};
export type Store = {settings:{storeName:string;upiId?:string};products:Product[];customers?:Customer[];sales:Sale[];movements:StockMovement[]};
export type Snapshot = {revision:number;state:Store;demo:boolean};
export type Expense = {id:string;description:string;category?:string;mode:Mode;amountPaise:number};
export type Report = {day:string;bills:number;total:number;split:Record<Mode|'unrecorded',number>;outstanding:number;spent:number;gross?:number;net?:number;
  top:{name:string;quantity:number;unit:Unit;revenue:number}[];expenses:Expense[]};
export type Statement = {balance:number;entries:{date:string;description:string;amount:number}[]};
export type Repair = {message:string;quantity?:number;unit?:string;name?:string;options?:Line[];choices:Product[]};
export type AdditionClarification = {type:'clarifyAddition';lines:Line[];repairs:Repair[]};
type Choice<T> = {items:T[];exact:boolean;query:string};
export type Intent =
  | {type:'confirm'|'cancel'|'qr'|'low'}
  | {type:'summary';period:'today'|'yesterday'}
  | {type:'reverse';kind:'void'|'partial';undo?:boolean;number?:number;last?:boolean;customer?:Choice<Customer>;order?:string;lines?:Line[];issues?:string[]}
  | ({type:'price'|'stock';} & Choice<Product>)
  | {type:'draftEdit';edit:BillingFollowUp}
  | AdditionClarification
  | ({type:'balance'} & Choice<Customer>)
  | ({type:'reminder'} & Choice<Customer>)
  | ({type:'payment';amount:number|null;mode:Mode} & Choice<Customer>)
  | {type:'restock';lines:Line[];issues:string[];cost:number|null}
  | {type:'expense';description:string;amount:number|null;mode:Mode;category:string}
  | {type:'order';lines:Line[];issues:string[];repairs:Repair[];mode?:Mode;customer?:Choice<Customer>}
  | {type:'customerAdd';name:string;phone?:string}
  | {type:'dueList'|'totalDue'}
  | {type:'mode';mode:Mode};

export type Command =
  | {type:'sale';lines:Line[];mode:Mode;customerId?:string;allowShort:boolean;discount:number;roundOff:number}
  | {type:'payment';customerId:string;amount:number;mode:Mode}
  | {type:'restock';sku:string;quantityBase:number;cost?:number}
  | {type:'expense';description:string;amount:number;mode:Mode;category:string}
  | {type:'reverse';saleId:string;kind:'void'|'partial';lines:Line[];reason:string;undo?:boolean}
  | {type:'settings';storeName:string;upiId?:string}
  | {type:'customer';name:string;phone?:string;address?:string;opening:number;limit?:number}
  | {type:'product';sku:string;originalSku?:string|null;stockBase?:number;name:string;category:string;aliases:string[];unit:Unit;buy:number;sell:number;low:number};

export async function api<T>(path:string,body?:unknown):Promise<T> {
  const response = await fetch(path,body === undefined ? {} : {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error ?? 'The server could not complete this request.'),{status:response.status});
  return data;
}

const currency = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2,minimumFractionDigits:0});
export const money = (amount:number) => currency.format(amount/100);
export const scale = (unit:Unit) => unit === 'pcs' ? 1 : 1000;
export const quantity = (base:number,unit:Unit) => base/scale(unit);
export const showQty = (base:number,unit:Unit) => unit !== 'pcs' && base > 0 && base < 1000 ? base+' '+(unit === 'kg' ? 'g' : 'ml') : quantity(base,unit)+' '+unit;
export const amountOf = (price:number,base:number,unit:Unit) => Math.round(price*base/scale(unit));
export const paise = (value:FormDataEntryValue|string|null) => Math.round(Number(value)*100);
export const modeNames = {cash:'Cash',upi:'UPI',udhaar:'Udhaar'};
export const dayKey = (date:Date|string=new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',dateStyle:'short'}).format(new Date(date));
export const netSale = (sale:Sale) => sale.reversal ? 0 : sale.totalPaise-(sale.returns ?? []).flatMap(entry=>entry.items).reduce((sum,item)=>sum+item.amountPaise,0);
export const returned = (sale:Sale,sku:string) => (sale.returns ?? []).flatMap(entry=>entry.items).filter(item=>item.sku===sku).reduce((sum,item)=>sum+item.quantityBase,0);
export const balanceOf = (store:Store,customer:Customer) => customer.openingPaise-customer.openingPayments.reduce((sum,item)=>sum+item.amountPaise,0)
  + store.sales.filter(sale=>sale.customerId===customer.id && sale.paymentMode==='udhaar')
    .reduce((sum,sale)=>sum+Math.max(0,netSale(sale)-(sale.udhaarPayments ?? []).reduce((paid,item)=>paid+item.amountPaise,0)),0);
export const billNo = (store:Store,sale:Sale) => sale.billNo ?? store.sales.findIndex(entry=>entry.id===sale.id)+1;
export const whatsapp = (phone:string,text:string) => 'https://wa.me/'+phone.replace(/\D/g,'')+'?text='+encodeURIComponent(text);
export const operationId = () => globalThis.crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g,character=>
  (Number(character)^globalThis.crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(character)/4).toString(16));
