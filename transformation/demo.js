'use strict';

const {randomUUID} = require('node:crypto');
const rules = require('./rules');
const {recordSale} = require('./commands');

function demoStore() {
  const store = rules.seed();
  store.settings = {storeName:'Kirana AI Demo',upiId:'kirana-demo@upi'};
  store.products[0].sellPaise = 5500;
  store.products[1].sellPaise = 14000;
  store.products[1].aliases.push('tel','तेल','నూనె');
  store.products[6].aliases.push('dal','दाल','పప్పు','ಬೇಳೆ');
  const extras = [
    ['Eggs','pcs','anda','अंडा','గుడ్డు','ಮೊಟ್ಟೆ'],
    ['Semolina','kg','सूजी','రవ్వ','ರವೆ'],
    ['Jaggery','kg','गुड़','బెల్లం','ಬೆಲ್ಲ'],
    ['Red lentils','kg','मसूर दाल','మసూర్ పప్పు','ಮಸೂರ್ ಬೇಳೆ'],
    ['Chickpeas','kg','चना','శనగలు','ಕಡಲೆ'],
    ['Flattened rice','kg','पोहा','అటుకులు','ಅವಲಕ್ಕಿ'],
    ['Puffed rice','kg','मुरमुरा','మరమరాలు','ಮಂಡಕ್ಕಿ'],
    ['Vermicelli','kg','सेवई','సేమ్యా','ಶಾವಿಗೆ'],
    ['Corn flour','kg','मक्के का आटा','మొక్కజొన్న పిండి','ಮೆಕ್ಕೆಜೋಳದ ಹಿಟ್ಟು'],
    ['Cumin','kg','जीरा','జీలకర్ర','ಜೀರಿಗೆ'],
    ['Mustard seeds','kg','राई','ఆవాలు','ಸಾಸಿವೆ'],
    ['Bread','pcs','ब्रेड','బ్రెడ్','ಬ್ರೆಡ್'],
    ['Butter','kg','मक्खन','వెన్న','ಬೆಣ್ಣೆ'],
    ['Paneer','kg','पनीर','పనీర్','ಪನೀರ್'],
    ['Coconut oil','L','नारियल का तेल','కొబ్బరి నూనె','ತೆಂಗಿನ ಎಣ್ಣೆ'],
    ['Honey','kg','शहद','తేనె','ಜೇನುತುಪ್ಪ'],
    ['Lemon','pcs','नींबू','నిమ్మకాయ','ನಿಂಬೆಹಣ್ಣು'],
    ['Onion','kg','प्याज','ఉల్లిపాయ','ಈರುಳ್ಳಿ'],
    ['Potato','kg','आलू','బంగాళాదుంప','ಆಲೂಗಡ್ಡೆ'],
    ['Horlicks','pcs','हॉर्लिक्स','హార్లిక్స్','ಹಾರ್ಲಿಕ್ಸ್'],
  ];
  const today = rules.dayKey();
  const opening = rules.shiftDay(today,-7) + 'T04:00:00.000Z';
  for (const [index,[name,unit,...aliases]] of extras.entries()) {
    const sku = 'DEMO-' + (index + 21);
    const stockBase = rules.unitScale(unit) * (index < 3 ? 2 : 14);
    store.products.push({sku,name,category:'Groceries',aliases,unit,buyPaise:600,sellPaise:1000,
      stockBase,lowStockBase:rules.unitScale(unit)*3,active:true});
    store.movements.push({id:randomUUID(),sku,type:'opening',deltaBase:stockBase,createdAtISO:opening,reason:'Demo opening stock'});
  }
  for (const movement of store.movements) movement.createdAtISO = opening;
  store.customers = ['Ramesh','Lakshmi','Anita','Suresh','Kavita','Imran','Meena','Prakash',
    'Sai Kumar','Padma','Ravi Teja','Anusha','Venkatesh','Sravani','Naresh','Deepika','Srikanth','Bhavani']
    .map((name,index) => ({id:'demo-customer-'+index,name,phone:'+1202555'+String(100+index).padStart(4,'0'),
      openingPaise:index<4 ? 25000+index*10000 : index>=8 ? 65000-(index-8)*4500 : 0,
      creditLimitPaise:250000,openingPayments:[],createdAtISO:opening}));
  for (let days = 6; days >= 0; days--) {
    const timestamp = days === 0 ? new Date().toISOString() : rules.shiftDay(today,-days) + 'T04:00:00.000Z';
    const product = store.products[days];
    const mode = ['cash','upi','udhaar'][days%3];
    recordSale(store,{lines:[{sku:product.sku,quantityBase:rules.unitScale(product.unit)}],
      mode,customerId:mode === 'udhaar' ? store.customers[days].id : undefined,discount:0,roundOff:0},randomUUID(),timestamp);
  }
  rules.validateState(store);
  return store;
}
module.exports = {demoStore};
