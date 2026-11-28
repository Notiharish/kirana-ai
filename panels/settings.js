'use strict';

async function exportBackup() {
  try {
    assert(storageOK,'Reload and connect to the database before exporting a backup.');
    const next = clone(state);
    next.settings.lastBackupAtISO = now();
    await commit(next);
    download(JSON.stringify(next,null,2),`kirana-backup-${dayKey(next.settings.lastBackupAtISO)}.json`,'application/json');
    renderStoreAlerts();
    if (currentPage==='settings') renderSettingsInfo();
    toast('Backup export started.');
  } catch (error) {
    toast(error.message,true);
  }
}

const profileInputs = {
  storeName:'store-name',ownerName:'store-owner-name',storeAddress:'store-address',storePhone:'store-phone',
  upiId:'store-upi',gstRegistration:'store-registration',gstin:'store-gstin',
  receiptHeader:'store-receipt-header',receiptFooter:'store-receipt-footer',
};
let settingsAccount;
let profileLogo;
let logoRequest = 0;
let dangerAction = null;
let backupSelection = 0;

function renderProfileLogo() {
  const preview = $('store-logo-preview');
  preview.hidden = !profileLogo;
  if (profileLogo) preview.src = profileLogo;
  else preview.removeAttribute('src');
  $('remove-store-logo').hidden = !profileLogo;
}

function maskAccountPhone(phone) {
  const parsed = globalThis.libphonenumber?.parsePhoneNumberFromString(phone);
  const number = parsed?.nationalNumber ?? phone.replace(/^\+/, '');
  const prefix = parsed ? `+${parsed.countryCallingCode} ` : phone.startsWith('+') ? '+' : '';
  const hidden = Math.min(6, number.length);
  const start = Math.ceil((number.length - hidden) / 2);
  return prefix + number.slice(0, start) + '•'.repeat(hidden) + number.slice(start + hidden);
}

function renderSettingsInfo() {
  const profile = state.settings;
  $('settings-backup-date').textContent = profile.lastBackupAtISO
    ? 'Last backup export · '+displayDate(profile.lastBackupAtISO) : 'No backup exported yet.';
  $('account-status').textContent = settingsAccount
    ? `Signed in as ${profile.ownerName ? profile.ownerName+' · ' : ''}${maskAccountPhone(settingsAccount.phone)} · ${settingsAccount.sessions} active session${settingsAccount.sessions===1?'':'s'}`
    : 'Checking account…';
  const bytes = settingsAccount?.databaseBytes;
  $('settings-facts').innerHTML = [
    ['Version',settingsAccount?.version ?? '—'], ['Database size',bytes===undefined?'—':
      bytes>=1048576 ? (bytes/1048576).toFixed(1)+' MB' : Math.round(bytes/1024)+' KB'],
    ['Products',state.products.length], ['Sales records',state.sales.length],
  ].map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join('');
  const allowed = canResetDemo(state) && storageOK;
  $('reset-demo').disabled = $('start-fresh').disabled = !allowed;
  $('demo-reset-status').textContent = allowed ? 'Use these actions to switch catalogs before recording activity.'
    : 'Catalog reset is disabled after recording sales, stock operations, or cash-day records.';
}

async function refreshSettingsAccount() {
  try {
    settingsAccount = await apiRequest('/api/auth/account');
    renderSettingsInfo();
  } catch (error) {
    if (error.status===401) location.reload();
    else $('account-status').textContent = error.message;
  }
}

function renderSettings() {
  for (const [field,id] of Object.entries(profileInputs)) {
    $(id).value = state.settings[field] ?? (field==='gstRegistration'?'unregistered':'');
  }
  profileLogo = state.settings.logo;
  renderProfileLogo();
  renderSettingsInfo();
}

async function readProfileLogo() {
  const request = ++logoRequest;
  const field = $('store-logo-file');
  const file = field.files[0];
  field.value = '';
  if (!file) return;
  try {
    assert(file.size<=256*1024 && ['image/png','image/jpeg','image/webp'].includes(file.type),
      'Choose a PNG, JPEG, or WebP logo up to 256 KB.');
    const url = await new Promise((resolve,reject)=>{
      const reader = new FileReader();
      reader.onload = ()=>resolve(reader.result);
      reader.onerror = ()=>reject(Error('Could not load the image.'));
      reader.readAsDataURL(file);
    });
    if (request!==logoRequest) return;
    assert(validStoreLogo(url),'Could not load this logo.');
    profileLogo = url;
    renderProfileLogo();
    message('store-profile-error','');
  } catch (error) {
    if (request===logoRequest) message('store-profile-error',error.message);
  }
}

async function saveStoreProfile(event) {
  event.preventDefault();
  try {
    const next = clone(state);
    for (const [field,id] of Object.entries(profileInputs)) {
      let value = $(id).value.trim();
      if (field==='storePhone' && value) {
        value = normalizeCustomerPhone(value);
        assert(value,'Enter a valid store phone with its country code or a 10-digit Indian mobile number.');
      }
      if (field==='gstin') value = value.toUpperCase();
      if (value) next.settings[field] = value;
      else delete next.settings[field];
    }
    if (profileLogo) next.settings.logo = profileLogo;
    else delete next.settings.logo;
    await commit(next);
    if (settingsAccount) settingsAccount.storeName = next.settings.storeName;
    message('store-profile-error','');
    renderAll();
    refreshSettingsAccount();
    toast('Store profile saved.');
  } catch (error) {
    message('store-profile-error',error.message);
  }
}

async function openAccountChange() {
  await refreshSettingsAccount();
  if (!settingsAccount) return;
  $('account-phone').value = settingsAccount.phone;
  $('account-current-pin').value = $('account-new-pin').value = '';
  message('account-error','');
  $('account-dialog').showModal();
}

async function saveAccountChange(event) {
  event.preventDefault();
  const button = $('account-form').querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await apiRequest('/api/auth/account',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({phone:$('account-phone').value,pin:$('account-current-pin').value,
        newPin:$('account-new-pin').value || undefined}),
    });
    location.reload();
  } catch (error) {
    if (error.status===401) location.reload();
    $('account-current-pin').value = '';
    message('account-error',error.message);
  } finally {
    button.disabled = false;
  }
}

async function signOutAll() {
  const button = $('sign-out-all');
  if (!confirm('Sign out of every device, including this one?')) return;
  button.disabled = true;
  try {
    await apiRequest('/api/auth/logout-all',{method:'POST'});
    location.reload();
  } catch (error) {
    if (error.status===401) location.reload();
    toast(error.message,true);
  } finally {
    button.disabled = false;
  }
}

function openDangerAction(action, backup) {
  if (action!=='restore' && (!storageOK || !canResetDemo(state))) return;
  const titles = {restore:'Restore JSON backup',demo:'Reset demo catalog',fresh:'Start fresh with my own catalog'};
  const notes = {
    restore:'The backup replaces the current store data and profile. Export a backup first if you need a copy.',
    demo:'This replaces the current catalog with sample products. Export a backup first if you need your catalog.',
    fresh:'This empties the catalog so you can import your own products. Export a backup first if you need your catalog.',
  };
  dangerAction = {action,backup};
  $('danger-title').textContent = titles[action];
  $('danger-description').textContent = notes[action];
  $('danger-store-label').textContent = 'Type the current store name · '+(storageOK ? state.settings.storeName : settingsAccount?.storeName ?? state.settings.storeName);
  $('danger-store-name').value = $('danger-pin').value = '';
  message('danger-error','');
  $('danger-dialog').showModal();
}

async function chooseRestoreFile() {
  const request = ++backupSelection;
  const field = $('restore-file');
  const file = field.files[0];
  field.value = '';
  if (!file) return;
  try {
    assert(file.size<=20*1024*1024,'Backup is larger than 20 MB.');
    const backup = JSON.parse(await file.text());
    if (request!==backupSelection) return;
    validateState(backup);
    if (!storageOK) await refreshSettingsAccount();
    if (request===backupSelection) openDangerAction('restore',backup);
  } catch (error) {
    if (request===backupSelection) toast('Import rejected: '+error.message,true);
  }
}

async function saveDangerAction(event) {
  event.preventDefault();
  if (!dangerAction || writing) return;
  const {action,backup} = dangerAction;
  const pin = $('danger-pin').value, storeName = $('danger-store-name').value;
  $('danger-pin').value = '';
  try {
    await commit(backup,{replacement:{action,pin,storeName}});
    $('danger-dialog').close();
    dangerAction = null;
    clearAllBillingDrafts();
    renderAll();
    refreshSettingsAccount();
    if (action==='fresh') {
      nav('inventory');
      openCatalogImport();
    }
    toast(action==='restore'?'Backup restored.':action==='demo'?'Sample catalog restored.':'Empty catalog ready.');
  } catch (error) {
    if (error.status===401) location.reload();
    message('danger-error',error.message);
  }
}

function bindSettings() {
  $('backup').addEventListener('click', exportBackup);
  $('settings-form').addEventListener('submit',saveStoreProfile);
  $('store-logo-file').addEventListener('change',readProfileLogo);
  $('remove-store-logo').addEventListener('click',()=>{
    logoRequest++;
    profileLogo = undefined;
    renderProfileLogo();
  });
  $('open-account-change').addEventListener('click',openAccountChange);
  $('account-form').addEventListener('submit',saveAccountChange);
  $('sign-out-all').addEventListener('click',signOutAll);
  $('restore').addEventListener('click',()=>$('restore-file').click());
  $('restore-file').addEventListener('change',chooseRestoreFile);
  $('reset-demo').addEventListener('click',()=>openDangerAction('demo'));
  $('start-fresh').addEventListener('click',()=>openDangerAction('fresh'));
  $('danger-form').addEventListener('submit',saveDangerAction);
  $('danger-dialog').addEventListener('close',()=>{dangerAction=null;$('danger-pin').value='';});
}
