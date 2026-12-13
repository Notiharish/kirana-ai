'use strict';

const draftStoragePrefix = KEY + ':draft:';
const activeDraftStorageKey = KEY + ':active-draft';
const savedDrafts = new Map();
const draftFields = ['order-input','payment-mode','customer-name','customer-phone','udhaar-due-day','billing-customer-id','bill-discount','bill-round','gst-invoice-mode'];
let draftCreatedAt = Date.now();
let draftsReady = false;

function hasDraftContent(fields) {
  return cart.length > 0 || otherLanguageTranscripts.size>0 || Object.values(fields).some(value=>value.trim());
}

function saveDraftRecord(draft) {
  savedDrafts.set(draft.id,draft);
  try {
    localStorage.setItem(draftStoragePrefix+draft.id,JSON.stringify(draft));
    message('draft-status','');
  } catch {
    message('draft-status','Draft saving is unavailable in this browser. Open bills will be lost if you reload.');
  }
}

function forgetDraft(id) {
  savedDrafts.delete(id);
  try { localStorage.removeItem(draftStoragePrefix+id); } catch {}
}

function renderDraftTabs() {
  const drafts = [...savedDrafts.values()];
  if (!savedDrafts.has(draftId)) drafts.push({id:draftId,createdAt:draftCreatedAt,fields:{},cart:[]});
  drafts.sort((a,b)=>a.createdAt-b.createdAt);
  $('billing-drafts').innerHTML = drafts.map((draft,i)=>{
    const name = draft.fields['customer-name']?.trim();
    const label = name || (draft.cart.length || draft.fields['order-input'] ? `Draft ${i+1}` : 'New draft');
    const count = draft.cart.length;
    return `<button class="billing-draft-tab" type="button" data-draft-id="${esc(draft.id)}" aria-pressed="${draft.id===draftId}">
      <span>${esc(label)}</span>${count?`<small>${count} item${count===1?'':'s'}</small>`:''}</button>`;
  }).join('');
}

function saveCurrentDraft() {
  if (!draftsReady || billingSpeech) return;
  const fields = Object.fromEntries(draftFields.map(id=>[id,$(id).value]));
  if (hasDraftContent(fields)) {
    saveDraftRecord({id:draftId,createdAt:draftCreatedAt,fields,cart:clone(cart),parsedText,issues:clone(parseIssues),
      transcriptLanguage,otherTranscripts:Object.fromEntries(otherLanguageTranscripts),walkInSelected});
  } else if (savedDrafts.has(draftId)) forgetDraft(draftId);
  try { sessionStorage.setItem(activeDraftStorageKey,draftId); } catch {}
  renderDraftTabs();
}

function hydrateDraft(draft) {
  pendingAddition = null;
  readBillWhenReady = false;
  walkInSelected = draft?.walkInSelected===true;
  draftId = draft?.id ?? uid();
  draftCreatedAt = draft?.createdAt ?? Date.now();
  cart = draft ? clone(draft.cart) : [];
  parseIssues = draft ? clone(draft.issues) : [];
  parsedText = draft?.parsedText ?? '';
  for (const id of draftFields) $(id).value = draft?.fields[id] ?? '';
  const selector = $('billing-voice-language');
  if (Array.from(selector.options).some(option=>option.value===draft?.transcriptLanguage)) selector.value = draft.transcriptLanguage;
  syncBillingTranscriptLanguage();
  otherLanguageTranscripts.clear();
  for (const [language,buffer] of Object.entries(draft?.otherTranscripts ?? {})) otherLanguageTranscripts.set(language,buffer);
  billingProfitVisible = false;
  window.kiranaStopSpeaking();
  manualPickedSku = '';
  $('manual-search').value = '';
  message('manual-error','');
  message('read-bill-status','');
}

function validBillingDraft(draft) {
  return draft && str(draft.id,100) && Number.isFinite(draft.createdAt) &&
    draft.fields && typeof draft.fields==='object' &&
    draftFields.every(id=>draft.fields[id]===undefined || typeof draft.fields[id]==='string') &&
    Array.isArray(draft.cart) && draft.cart.every(row=>row && str(row.sku,row.custom?100:40) &&
      int(row.quantityBase,0,MAX_Q) &&
      (row.unitPricePaise===undefined || int(row.unitPricePaise,1,MAX_P)) &&
      (!row.custom || str(row.name,100) && int(row.pricePaise,1,MAX_P) && int(row.costPaise,0,MAX_P))) &&
    Array.isArray(draft.issues) && draft.issues.every(issue=>issue && typeof issue.message==='string' &&
      (issue.suggestions===undefined || Array.isArray(issue.suggestions) && issue.suggestions.every(sku=>typeof sku==='string'))) &&
    typeof draft.parsedText==='string' &&
    (draft.otherTranscripts===undefined || draft.otherTranscripts && typeof draft.otherTranscripts==='object' &&
      !Array.isArray(draft.otherTranscripts) && Object.values(draft.otherTranscripts).every(buffer=>
        buffer && typeof buffer.text==='string' && typeof buffer.parsedText==='string'));
}

function transferBillingDrafts() {
  saveCurrentDraft();
  if (!savedDrafts.size) return toast('There are no draft bills to export.');
  const content = {format:'kirana-billing-drafts',version:1,drafts:[...savedDrafts.values()]};
  download(JSON.stringify(content),'kirana-billing-drafts.json','application/json');
  toast('Draft export started.');
}

async function importBillingDrafts(event) {
  const input = event.currentTarget;
  const [file] = input.files;
  if (!file) return;
  input.value = '';
  try {
    assert(storageOK,'Connect to your store before importing drafts.');
    assert(file.size<=5*1024*1024,'Choose a draft file under 5 MB.');
    const {format,version,drafts} = JSON.parse(await file.text()) ?? {};
    assert(format==='kirana-billing-drafts' && version===1 && Array.isArray(drafts) &&
      drafts.every(validBillingDraft),'Choose a valid Kirana AI billing draft export.');
    saveCurrentDraft();
    const used = new Set(state.sales.map(sale=>sale.id));
    let added = 0;
    for (const draft of drafts) {
      if (used.has(draft.id) || savedDrafts.has(draft.id)) continue;
      // A shortage approval belongs to the device and stock balance where it was given.
      for (const row of draft.cart) delete row.stockApproval;
      saveDraftRecord(draft);
      added++;
    }
    renderDraftTabs();
    toast(added ? `Imported ${added} draft${added===1?'':'s'}.` : 'These drafts are already open or have been confirmed.');
  } catch (error) {
    toast(error.message,true);
  }
}

function restoreBillingDrafts() {
  try {
    const committed = new Set(state.sales.map(sale=>sale.id));
    const keys = Array.from({length:localStorage.length},(_,i)=>localStorage.key(i))
      .filter(key=>key?.startsWith(draftStoragePrefix));
    for (const key of keys) {
      try {
        const draft = JSON.parse(localStorage.getItem(key));
        if (!validBillingDraft(draft) || draftStoragePrefix+draft.id !== key) continue;
        if (committed.has(draft.id)) forgetDraft(draft.id);
        else savedDrafts.set(draft.id,draft);
      } catch {}
    }
    let active = null;
    try { active = sessionStorage.getItem(activeDraftStorageKey); } catch {}
    const recent = [...savedDrafts.values()].sort((a,b)=>b.createdAt-a.createdAt)[0];
    hydrateDraft(active ? savedDrafts.get(active) : recent);
  } catch {
    message('draft-status','Draft storage is unavailable. Open bills will be lost if you reload.');
  }
  draftsReady = true;
}

function switchDraft(id) {
  if (id === draftId || !savedDrafts.has(id)) return;
  cancelBillingDictation();
  saveCurrentDraft();
  hydrateDraft(savedDrafts.get(id));
  renderManual();
  renderCart();
  $('order-input').focus();
}

function holdCurrentDraft() {
  cancelBillingDictation();
  saveCurrentDraft();
  if (savedDrafts.has(draftId)) {
    hydrateDraft();
    renderManual();
    renderCart();
  }
  $('order-input').focus();
}

function clearDraft(force = false) {
  cancelBillingDictation();
  const fields = Object.fromEntries(draftFields.map(id=>[id,$(id).value]));
  if (!force && hasDraftContent(fields) && !confirm('Clear this draft bill?')) return;
  forgetDraft(draftId);
  hydrateDraft();
  renderManual();
  renderCart();
}

function clearAllBillingDrafts() {
  for (const id of savedDrafts.keys()) forgetDraft(id);
  clearDraft(true);
}

function updateParkedProduct(oldSku, sku, unitChanged) {
  if (sku === oldSku && !unitChanged) return;
  for (const draft of savedDrafts.values()) {
    if (draft.id === draftId) continue;
    let changed = false;
    draft.cart = draft.cart.map(row=>{
      if (row.sku !== oldSku) return row;
      changed = true;
      return {sku,quantityBase:unitChanged ? 0 : row.quantityBase};
    });
    for (const issue of draft.issues) {
      if (!issue.suggestions?.includes(oldSku)) continue;
      issue.suggestions = issue.suggestions.map(choice=>choice===oldSku?sku:choice);
      changed = true;
    }
    if (changed) saveDraftRecord(draft);
  }
}
