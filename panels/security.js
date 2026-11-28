'use strict';

let storeRole = 'owner';
let automaticBackupDay = '';

function startIdleLock() {
  const idleMs = 15*60*1000;
  let deadline = Date.now()+idleMs;
  let lastKeepAlive = 0;
  let timer;
  let locking = false;

  function check() {
    clearTimeout(timer);
    const remaining = deadline-Date.now();
    if (remaining <= 0) {
      if (locking) return;
      locking = true;
      document.body.inert = true;
      apiRequest('/api/auth/logout',{method:'POST'}).finally(()=>location.reload());
      return;
    }
    timer = setTimeout(check,remaining);
  }

  function activity() {
    if (Date.now() >= deadline) return check();
    deadline = Date.now()+idleMs;
    if (Date.now()-lastKeepAlive >= 30000) {
      lastKeepAlive = Date.now();
      apiRequest('/api/auth/session').then(session=>{
        if (!session.authenticated) location.reload();
      }).catch(()=>{});
    }
    check();
  }
  for (const event of ['pointerdown','keydown','input']) window.addEventListener(event,activity,{passive:true});
  document.addEventListener('visibilitychange',check);
  check();
}

function presentRole() {
  if (storeRole !== 'staff') return;
  document.body.classList.add('staff-session');
  nav('billing');
}

function renderStaffAccounts(result) {
  $('automatic-backup-status').textContent = result.lastBackup ?
    'Last automatic backup · '+result.lastBackup : 'Automatic backup pending';
  $('staff-accounts').innerHTML = result.staff.length ? result.staff.map(entry=>
    `<div class="itemrow"><div><strong>${esc(entry.name)}</strong><small>${esc(entry.phone)}</small></div>
      <button class="btn compact" type="button" data-staff-remove="${esc(entry.phone)}">Remove</button></div>`).join('') :
    '<p class="muted">No staff accounts yet.</p>';
}

async function refreshStaffAccounts() {
  try { renderStaffAccounts(await apiRequest('/api/auth/staff')); }
  catch (error) { message('staff-error',error.message); }
}

async function updateStaff(fields) {
  message('staff-error','');
  try {
    const result = await apiRequest('/api/auth/staff', {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields),
    });
    $('staff-form').reset();
    $('staff-owner-pin').value = '';
    renderStaffAccounts(result);
  } catch (error) { message('staff-error',error.message); }
}

function bindSecurity() {
  $('staff-form').addEventListener('submit',event=>{
    event.preventDefault();
    updateStaff({...Object.fromEntries(new FormData(event.currentTarget)),action:'save',pin:$('staff-owner-pin').value});
  });
  $('staff-accounts').addEventListener('click',event=>{
    const button = event.target.closest('[data-staff-remove]');
    if (button) updateStaff({action:'remove',phone:button.dataset.staffRemove,pin:$('staff-owner-pin').value});
  });
  $('staff-sign-out').addEventListener('click', ()=>$('sign-out').click());
}
