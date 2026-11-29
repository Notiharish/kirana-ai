'use strict';

const {execFileSync} = require('node:child_process');
const {randomBytes,X509Certificate} = require('node:crypto');
const {existsSync,mkdirSync,readFileSync,writeFileSync} = require('node:fs');
const {networkInterfaces} = require('node:os');
const {join,resolve} = require('node:path');
const Database = require('better-sqlite3');

const root = resolve(__dirname,'..');
const tls = join(root,'.mobile-tls');
const caKey = join(tls,'root.key');
const ca = join(tls,'Kirana-AI-local-ca.pem');
const caExport = join(tls,'Kirana-AI-local-ca.cer');
const key = join(tls,'server.key');
const cert = join(tls,'server.pem');
const request = join(tls,'server.csr');
const extensions = join(tls,'server.cnf');

function privateIPv4(address) {
  return /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address);
}

function openssl(...args) {
  execFileSync('openssl',args,{stdio:['ignore','ignore','pipe']});
}

function prepareCertificates(address) {
  mkdirSync(tls,{recursive:true,mode:0o700});
  if (!existsSync(ca) && !existsSync(caKey)) {
    openssl('req','-x509','-new','-newkey','rsa:3072','-nodes','-sha256','-days','1095',
      '-subj','/CN=Kirana AI Local Store CA','-keyout',caKey,'-out',ca,
      '-addext','basicConstraints=critical,CA:TRUE,pathlen:0',
      '-addext','keyUsage=critical,keyCertSign,cRLSign');
  }
  const authority = new X509Certificate(readFileSync(ca));
  if (Date.parse(authority.validTo) < Date.now()+7*86400000) {
    throw Error('The local CA is expiring. Renew it and reinstall its public certificate on your phone.');
  }
  openssl('x509','-in',ca,'-outform','DER','-out',caExport);
  const existing = existsSync(cert) && existsSync(key) ? new X509Certificate(readFileSync(cert)) : null;
  if (existing?.checkIP(address) && existing.verify(authority.publicKey) && Date.parse(existing.validTo)>Date.now()+7*86400000) return;
  writeFileSync(extensions,[
    'basicConstraints=critical,CA:FALSE','keyUsage=critical,digitalSignature,keyEncipherment',
    'extendedKeyUsage=serverAuth',`subjectAltName=IP:${address}`,
  ].join('\n')+'\n');
  openssl('req','-new','-newkey','rsa:2048','-nodes','-subj',`/CN=${address}`,'-keyout',key,'-out',request);
  openssl('x509','-req','-in',request,'-CA',ca,'-CAkey',caKey,'-set_serial','0x'+randomBytes(16).toString('hex'),
    '-sha256','-days','90','-extfile',extensions,'-out',cert);
}

async function preserveDatabase() {
  const source = join(root,'kirana.db');
  if (!existsSync(source)) return;
  const directory = join(root,'backups');
  mkdirSync(directory,{recursive:true,mode:0o700});
  const target = join(directory,'before-mobile.db');
  if (existsSync(target)) return;
  const db = new Database(source,{readonly:true,fileMustExist:true});
  const temporary = target+'.'+process.pid+'.tmp';
  const {linkSync,unlinkSync} = require('node:fs');
  try {
    await db.backup(temporary);
    try { linkSync(temporary,target); }
    catch (error) { if (error.code!=='EEXIST') throw error; }
  } finally {
    db.close();
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

async function main() {
  process.umask(0o077);
  const addresses = [...new Set(Object.values(networkInterfaces()).flat()
    .filter(entry=>entry.family==='IPv4' && !entry.internal && privateIPv4(entry.address)).map(entry=>entry.address))];
  const address = process.env.MOBILE_HOST ?? (addresses.length===1 ? addresses[0] : null);
  if (!address || !addresses.includes(address)) {
    throw Error('Connect to a private network and set MOBILE_HOST to this computer’s IPv4 address. Detected: '+(addresses.join(', ') || 'none'));
  }
  if (process.env.APP_ORIGIN || process.env.NODE_ENV==='production') {
    throw Error('Use npm start for a configured reverse-proxy deployment. The mobile launcher is for private LAN use.');
  }
  prepareCertificates(address);
  await preserveDatabase();
  Object.assign(process.env,{KIRANA_MOBILE_HOST:address,KIRANA_MOBILE_KEY:key,KIRANA_MOBILE_CERT:cert});
  console.log('Public certificate for your phone: '+caExport);
  require('../server.js');
}

main().catch(error=>{
  console.error(error.stderr?.toString().trim() || error.message);
  process.exitCode=1;
});
