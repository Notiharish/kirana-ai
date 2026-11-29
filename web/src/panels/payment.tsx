import {money,type Store} from '../model';

export function QrView({amount,store,demo}:{amount:number;store:Store;demo:boolean}) {
  if (!store.settings.upiId) return <p>Add your UPI ID in Store settings to generate a payment QR.</p>;
  if (amount<=0) return <p>Build a bill or select an outstanding Udhaar balance first.</p>;
  const link = 'upi://pay?'+new URLSearchParams({pa:store.settings.upiId,pn:store.settings.storeName,am:(amount/100).toFixed(2),cu:'INR'});
  return <div className="qr-result">
    {demo && <p className="notice">Demo QR. Use it for testing only.</p>}
    <img src={'/api/payment/qr?amount='+amount} width="224" height="224" alt={'UPI QR for '+money(amount)}/>
    <strong>{money(amount)}</strong><small>{store.settings.upiId}</small>
    {!demo && <a className="button" href={link}>Open UPI app</a>}
  </div>;
}
