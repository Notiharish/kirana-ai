'use strict';

const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const {rateLimit} = require('express-rate-limit');
const {openAuth, normalizePhone, validPin, SESSION_MS} = require('./auth.js');
const {readFile} = require('node:fs/promises');
const {existsSync, mkdirSync, readFileSync} = require('node:fs');
const https = require('node:https');
const path = require('node:path');
const Database = require('better-sqlite3');
const {validateState, seed, canResetDemo, upiPaymentUri} = require('./store-model.js');
const {version} = require('./package.json');
const {startBackups} = require('./backup-service.js');
const {isStaffSale} = require('./staff-sale.js');

const {mountTransformation} = require('./transformation/routes');
const {mountVoice} = require('./transformation/voice');
const envFile = path.join(__dirname,'.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
const demo = process.env.DEMO_MODE === 'true';
const dataDirectory = process.env.KIRANA_DATA_DIR || (demo ? path.join(__dirname,'.demo') : __dirname);
mkdirSync(dataDirectory,{recursive:true});
const db = new Database(path.join(dataDirectory,demo ? 'kirana-demo.db' : 'kirana.db'));
const auth = openAuth(db);
db.exec(`
  CREATE TABLE IF NOT EXISTS app_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    revision INTEGER NOT NULL,
    payload TEXT NOT NULL CHECK (json_valid(payload))
  )
`);
const readState = db.prepare('SELECT revision, payload FROM app_state WHERE id = 1');
const backupService = startBackups({directory:path.join(dataDirectory,demo ? 'demo-backups' : 'backups'),readState:()=>readState.get()});
const insertState = db.prepare('INSERT OR IGNORE INTO app_state VALUES (1, 1, ?)');
const updateState = db.prepare(
  'UPDATE app_state SET payload = ?, revision = revision + 1 WHERE id = 1 AND revision = ?'
);

const phoneNumberBundle = path.join(
  path.dirname(require.resolve('libphonenumber-js/package.json')),
  'bundle', 'libphonenumber-min.js'
);

const panelNames = ['home', 'billing', 'inventory', 'reports', 'settings'];
const panelScripts = [...panelNames, 'customers', 'login', 'voice-vocabulary', 'order-parser', 'billing-drafts', 'billing-checkout', 'purchases', 'security', 'gst'];
const panelStyles = [...panelNames, 'customers', 'login'];
const panelTemplates = [...panelNames, 'home-dialogs', 'billing-dialogs', 'inventory-dialogs', 'settings-dialogs', 'customers-dialogs', 'purchases-dialogs'];
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/gst-model.js', ['gst-model.js', 'text/javascript']],
  ['/purchase-model.js', ['purchase-model.js', 'text/javascript']],
  ['/store-model.js', ['store-model.js', 'text/javascript']],
  ...panelScripts.map(name => [`/panels/${name}.js`, [`panels/${name}.js`, 'text/javascript']]),
  ...panelStyles.map(name => [`/panels/${name}.css`, [`panels/${name}.css`, 'text/css']]),
  ['/manifest.webmanifest', ['pwa/manifest.webmanifest', 'application/manifest+json']],
  ['/install-app.js', ['pwa/install.js', 'text/javascript']],
  ['/offline.html', ['pwa/offline.html', 'text/html']],
  ['/service-worker.js', ['pwa/service-worker.js', 'text/javascript']],
  ['/voice-capture.js', [existsSync(path.join(__dirname,'web/dist/voice-capture.js')) ? 'web/dist/voice-capture.js' : 'web/public/voice-capture.js', 'text/javascript']],
  ['/icon-192.png', ['pwa/icon-192.png', 'image/png']],
  ['/icon-512.png', ['pwa/icon-512.png', 'image/png']],
  ['/help', ['README.md', 'text/plain']],
  ['/exceljs.js', [require.resolve('exceljs/dist/exceljs.min.js'), 'text/javascript']],
  ['/phone-number.js', [phoneNumberBundle, 'text/javascript']],
  ['/styles.css', ['styles.css', 'text/css']],
]);

async function readAppPage() {
  const files = ['index.html', ...panelTemplates.map(name => `panels/${name}.html`)];
  const [shell, ...templates] = await Promise.all(files.map(file => readFile(path.join(__dirname, file), 'utf8')));
  return panelTemplates.reduce((html, name, index) =>
    html.replace(`<!-- panel:${name} -->`, () => templates[index]), shell);
}

function json(response, status, data) {
  response.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  const chunks = [];
  let bytes = 0;
  const maxBytes = 21 * 1024 * 1024;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes <= maxBytes) chunks.push(chunk);
  }
  if (bytes > maxBytes) throw Error('Dataset exceeds the request size limit.');
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const host = process.env.HOST || '127.0.0.1';
const counterDist = path.join(__dirname,'web','dist');
const counterIndex = path.join(counterDist,'index.html');
const port = Number(process.env.PORT || 4173);
const production = process.env.NODE_ENV === 'production';
const configuredOrigin = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN) : null;
if (production && configuredOrigin?.protocol !== 'https:') {
  throw Error('Set APP_ORIGIN to the HTTPS URL of the production reverse proxy.');
}
const mobileHost = process.env.KIRANA_MOBILE_HOST;
const mobilePort = Number(process.env.MOBILE_PORT || 4443);
const mobileOrigin = mobileHost ? new URL(`https://${mobileHost}:${mobilePort}`) : null;
const mobileTLS = mobileOrigin && {
  key:readFileSync(process.env.KIRANA_MOBILE_KEY),
  cert:readFileSync(process.env.KIRANA_MOBILE_CERT),
};
if (mobileOrigin && (!Number.isInteger(mobilePort) || mobilePort<1 || mobilePort>65535)) {
  throw Error('Set MOBILE_PORT to a port from 1 to 65535.');
}
const cookieName = 'kirana_session';
const cookieOptions = request => ({httpOnly:true,sameSite:'lax',secure:production || !!request.socket.encrypted,path:'/'});
const app = express();
app.disable('x-powered-by');
app.use((request, response, next) => {
  const origin = request.socket.encrypted ? mobileOrigin :
    configuredOrigin ?? new URL(`http://127.0.0.1:${server.address().port}`);
  const alternateHttp = !request.socket.encrypted && !configuredOrigin && request.headers.host === `localhost:${server.address().port}`;
  const acceptedOrigin = alternateHttp ? `http://${request.headers.host}` : origin?.origin;
  if ((!alternateHttp && request.headers.host !== origin?.host) || (request.headers.origin && request.headers.origin !== acceptedOrigin)) {
    return json(response, 403, {error: 'Open the app using the configured server address.'});
  }
  next();
});
app.use(cookieParser());

const limitOptions = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_request, response) => json(response, 429, {error:'Too many sign-in attempts. Try again later.'}),
};
const loginIpLimit = rateLimit({...limitOptions, limit:20});
const loginPhoneLimit = rateLimit({
  ...limitOptions,
  limit:5,
  skip: request => !normalizePhone(request.body?.phone),
  keyGenerator: request => normalizePhone(request.body?.phone),
});
const parseLogin = express.json({limit:'1kb'});

app.get('/api/auth/session', (request, response) => {
  const session = auth.session(request.cookies[cookieName],true);
  json(response, 200, {authenticated:!!session, configured:!!auth.owner(),demo,role:session?.role,lastBackup:session ? backupService.lastBackup() : undefined});
});

app.post('/api/auth/login', loginIpLimit, parseLogin, loginPhoneLimit, async (request, response) => {
  const phone = normalizePhone(request.body?.phone);
  const pin = request.body?.pin;
  if (!phone || !validPin(pin)) return json(response, 400, {error:'Enter a valid phone number and a 4–6 digit PIN.'});
  const owner = auth.owner();
  if (!owner) return json(response, 503, {error:'Set up the store login on the device first.'});
  const staff = owner.phone!==phone ? auth.staff(phone) : null;
  const hash = staff?.pin_hash ?? owner.pin_hash;
  const matches = await bcrypt.compare(pin,hash);
  const current = staff ? auth.staff(phone) : auth.owner();
  if (!matches || current?.phone!==phone || current?.pin_hash!==hash) {
    return json(response, 401, {error:'Phone number or PIN is incorrect.'});
  }
  const token = auth.createSession(request.cookies[cookieName],staff?.phone);
  response.cookie(cookieName, token, {...cookieOptions(request), maxAge:SESSION_MS});
  return json(response, 200, {authenticated:true});
});

app.post('/api/auth/logout', (request, response) => {
  auth.deleteSession(request.cookies[cookieName]);
  response.clearCookie(cookieName, cookieOptions(request));
  json(response, 200, {authenticated:false});
});

const pinLimit = rateLimit({...limitOptions,limit:10,
  handler:(_request,response)=>json(response,429,{error:'Too many PIN attempts. Try again later.'})});

function requireStoreSession(request,response,next) {
  request.storeSession = auth.session(request.cookies[cookieName],true);
  if (!request.storeSession) {
    return json(response,401,{error:'Sign in to access the store database.'});
  }
  next();
}

function requireOwner(request,response,next) {
  if (request.storeSession?.role!=='owner') return json(response,403,{error:'Only the owner can do that.'});
  next();
}

async function verifiedOwner(request,response,pin) {
  if (auth.session(request.cookies[cookieName])?.role!=='owner') {
    json(response,403,{error:'Only the owner can do that.'});
    return null;
  }
  const owner = auth.owner();
  if (!validPin(pin) || !owner || !await bcrypt.compare(pin,owner.pin_hash)) {
    json(response,403,{error:'The current PIN is incorrect.'});
    return null;
  }
  const current = auth.owner();
  if (!auth.session(request.cookies[cookieName]) || current?.pin_hash!==owner.pin_hash || current?.phone!==owner.phone) {
    json(response,401,{error:'Your sign-in details have changed. Sign in again.'});
    return null;
  }
  return owner;
}

function storedName(row) {
  return JSON.parse(row?.payload ?? '{}').settings?.storeName ?? 'Kirana AI';
}

app.get('/api/auth/account',requireStoreSession,requireOwner,(request,response)=>{
  const pages = db.pragma('page_count',{simple:true}), pageSize = db.pragma('page_size',{simple:true});
  json(response,200,{phone:auth.owner()?.phone ?? '',sessions:auth.activeSessions(),databaseBytes:pages*pageSize,
    version,storeName:storedName(readState.get())});
});

app.post('/api/auth/account',requireStoreSession,requireOwner,pinLimit,parseLogin,async(request,response)=>{
  const phone = normalizePhone(request.body?.phone);
  const {pin,newPin} = request.body ?? {};
  if (!phone || (newPin!==undefined && !validPin(newPin))) {
    return json(response,400,{error:'Enter a valid phone number and a new PIN of 4–6 digits, if changing it.'});
  }
  const owner = await verifiedOwner(request,response,pin);
  if (!owner) return;
  if (owner.phone===phone && newPin===undefined) return json(response,400,{error:'Enter a different phone number or a new PIN.'});
  const hash = newPin===undefined ? owner.pin_hash : await bcrypt.hash(newPin,12);
  if (!auth.session(request.cookies[cookieName])) return json(response,401,{error:'Sign in again.'});
  auth.replaceOwner(phone,hash);
  response.clearCookie(cookieName,cookieOptions(request));
  return json(response,200,{authenticated:false});
});

app.post('/api/auth/logout-all',requireStoreSession,requireOwner,(request,response)=>{
  auth.deleteAllSessions();
  response.clearCookie(cookieName,cookieOptions(request));
  return json(response,200,{authenticated:false});
});

app.get('/api/auth/staff',requireStoreSession,requireOwner,(request,response)=>{
  json(response,200,{staff:auth.staffList(),lastBackup:backupService.lastBackup()});
});

app.post('/api/auth/staff',requireStoreSession,requireOwner,pinLimit,parseLogin,async(request,response)=>{
  const {pin,newPin,action} = request.body ?? {};
  const name = typeof request.body?.name==='string' ? request.body.name.trim() : '';
  const phone = normalizePhone(request.body?.phone);
  if (!phone || !['save','remove'].includes(action) ||
      (action==='save' && (!name || name.length>80 || !validPin(newPin)))) {
    return json(response,400,{error:'Enter a staff name, phone and 4–6 digit PIN.'});
  }
  if (!await verifiedOwner(request,response,pin)) return;
  if (auth.owner().phone===phone) return json(response,400,{error:'Use a different phone number for staff.'});
  if (action==='remove') auth.removeStaff(phone);
  else {
    const hash = await bcrypt.hash(newPin,12);
    if (auth.session(request.cookies[cookieName])?.role!=='owner' || auth.owner().phone===phone) {
      return json(response,403,{error:'Sign in as owner again.'});
    }
    auth.saveStaff(phone,name,hash);
  }
  return json(response,200,{staff:auth.staffList(),lastBackup:backupService.lastBackup()});
});

function stateRevisionMatches(row, revision) {
  return revision === (row?.revision ?? null);
}

function preservesStoreHistory(old, next) {
  return old.sales.every((sale,index)=>next.sales[index]?.id===sale.id &&
      JSON.stringify(next.sales[index].gstInvoice)===JSON.stringify(sale.gstInvoice)) &&
    old.movements.every((movement,index)=>next.movements[index]?.id===movement.id) &&
    (old.cashDays ?? []).every((day,index)=>next.cashDays?.[index]?.day===day.day) &&
    (old.customers ?? []).every((customer,index)=>next.customers?.[index]?.id===customer.id) &&
    ['suppliers','purchases','supplierPayments','stocktakes'].every(key=>
      (old[key] ?? []).every((entry,index)=>JSON.stringify(next[key]?.[index])===JSON.stringify(entry)));
}

mountTransformation(app,{db,readState,insertState,updateState,auth,json,demo,requireStoreSession,requireOwner,
  cookieName,cookieOptions,sessionMs:SESSION_MS});
mountVoice(app,{requireStoreSession,json});
app.use('/assets',express.static(path.join(counterDist,'assets'),{immutable:true,maxAge:'1y'}));

app.get('/api/payment/qr',requireStoreSession,async(request,response)=>{
  const row = readState.get();
  const amount = typeof request.query.amount==='string' && /^\d+$/.test(request.query.amount) ? Number(request.query.amount) : 0;
  const uri = row ? upiPaymentUri(JSON.parse(row.payload).settings,amount) : null;
  if (!uri) return json(response,400,{error:'A valid amount and configured UPI ID are required.'});
  const png = await QRCode.toBuffer(uri,{type:'png',width:224,margin:2});
  response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'});
  response.end(png);
});

app.use('/api/state', requireStoreSession);
app.put('/api/state/replace',requireOwner,pinLimit,async(request,response)=>{
  if (request.headers['content-type']!=='application/json') return json(response,415,{error:'Send a JSON request.'});
  let input;
  try { input = await readJson(request); }
  catch (error) { return json(response,400,{error:error.message}); }
  if (!input || !['restore','demo','fresh'].includes(input.action)) {
    return json(response,400,{error:'Choose a valid replacement action.'});
  }
  if (!await verifiedOwner(request,response,input.pin)) return;
  const current = readState.get();
  if (!stateRevisionMatches(current,input.revision)) return json(response,409,{error:'The database changed. Reload before replacing it.'});
  if (input.storeName !== storedName(current)) return json(response,422,{error:'Type the current store name exactly as shown.'});
  let next;
  try {
    if (input.action==='restore') next = input.state;
    else {
      const old = current ? JSON.parse(current.payload) : seed();
      if (!canResetDemo(old)) return json(response,422,{error:'Catalog reset is available before the first sale, stock operation, or cash-day record.'});
      const {lastBackupAtISO: _backupDate,...settings} = old.settings;
      next = input.action==='fresh' ? {schemaVersion:old.schemaVersion,products:[],sales:[],movements:[],settings}
        : {...seed(),settings};
      if (old.customers) next.customers = old.customers;
    }
    validateState(next);
  } catch (error) {
    return json(response,400,{error:error.message});
  }
  const payload = JSON.stringify(next);
  const result = current ? updateState.run(payload,input.revision) : insertState.run(payload);
  if (!result.changes) return json(response,409,{error:'The database changed. Reload before replacing it.'});
  return json(response,200,{revision:(input.revision ?? 0)+1,state:next});
});

app.use(async (request, response) => {
  try {
    const pathname = request.path;
    if (pathname === '/api/state' && request.method === 'GET') {
      const row = readState.get();
      return json(response, 200, {revision: row?.revision ?? null, state: row ? JSON.parse(row.payload) : null});
    }
    if (pathname === '/api/state' && request.method === 'PUT') {
      if (request.headers['content-type'] !== 'application/json') {
        return json(response, 415, {error: 'Send a JSON request.'});
      }
      let input;
      try {
        input = await readJson(request);
        if (input.revision !== null && (!Number.isSafeInteger(input.revision) || input.revision < 1)) {
          throw Error('Invalid database revision.');
        }
        validateState(input.state);
      } catch (error) {
        return json(response, 400, {error: error.message});
      }
      if (!auth.session(request.cookies[cookieName])) {
        return json(response, 401, {error:'Sign in to access the store database.'});
      }
      const current = readState.get();
      if (!stateRevisionMatches(current,input.revision)) return json(response,409,{error:'The database changed in another session. Reload to use the latest data.'});
      if (request.storeSession.role==='staff' && (!current || !isStaffSale(JSON.parse(current.payload),input.state))) {
        return json(response,403,{error:'Staff can confirm new bills. Ask the owner to make other changes.'});
      }
      if (current && !preservesStoreHistory(JSON.parse(current.payload),input.state)) {
        return json(response,403,{error:'Use the PIN-protected restore or reset in Settings to replace store data.'});
      }
      const previousCount = current ? JSON.parse(current.payload).sales.length : 0;
      const {settings,products} = input.state;
      const gstBySku = new Map(products.map(product=>[product.sku,product.gst]));
      const newInvoices = input.state.sales.slice(previousCount).filter(sale=>sale.gstInvoice);
      if (newInvoices.some(({items,gstInvoice:invoice})=>settings.gstRegistration!=='regular' ||
        invoice.gstin!==settings.gstin || invoice.address!==settings.storeAddress ||
        invoice.items.some((line,index)=> {
          const gst = gstBySku.get(items[index].sku);
          return line.hsn!==gst?.hsn || line.rate!==gst?.rate;
        }))) return json(response,400,{error:'New invoices must match the store and product GST settings.'});
      const payload = JSON.stringify(input.state);
      const result = input.revision === null ? insertState.run(payload) : updateState.run(payload, input.revision);
      if (!result.changes) return json(response, 409, {error: 'The database changed in another session. Reload to use the latest data.'});
      if (!current) backupService.run();
      return json(response, 200, {revision: (input.revision ?? 0) + 1});
    }
    if (request.method === 'GET' && ['/', '/index.html', '/counter'].includes(pathname) && existsSync(counterIndex)) {
      response.set('Cache-Control','no-store');
      return response.sendFile(counterIndex);
    }
    const asset = assets.get(pathname === '/legacy' ? '/index.html' : pathname);
    if (request.method === 'GET' && asset) {
      const [file, type] = asset;
      const content = file === 'index.html' ? await readAppPage() : await readFile(path.resolve(__dirname, file));
      response.writeHead(200, {'Content-Type': type.startsWith('image/') ? type : `${type}; charset=utf-8`, 'Cache-Control': type === 'text/html' ? 'no-store' : 'no-cache'});
      return response.end(content);
    }
    return json(response, 404, {error: 'Not found.'});
  } catch (error) {
    console.error(error);
    return json(response, 500, {error: 'The local database server could not complete the request.'});
  }
});

app.use((error, _request, response, _next) => {
  if (error.status === 400 || error.status === 413) {
    return json(response, error.status, {error:'Invalid login request.'});
  }
  console.error(error);
  return json(response, 500, {error:'The server could not complete the request.'});
});

const server = app.listen(port,host);
server.on('listening',()=>{
  console.log(`Kirana AI running at ${configuredOrigin?.origin ?? `http://${host==='0.0.0.0'?'localhost':host}:${server.address().port}`}/`);
});
server.on('error',error=>{
  console.error('Could not start the Kirana AI server:',error.message);
  process.exit(1);
});

if (mobileOrigin) {
  https.createServer(mobileTLS,app).listen(mobilePort,mobileHost,()=>{
    console.log(`Kirana AI mobile app running at ${mobileOrigin.origin}/`);
  });
}
