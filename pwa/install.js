'use strict';

const installButtons = [...document.querySelectorAll('[data-install-app]')];
const installHelp = document.getElementById('install-app-help');
const standalone = window.matchMedia('(display-mode: standalone)');
const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
let installPrompt;

function updateInstallButtons() {
  const installed = standalone.matches || navigator.standalone;
  for (const button of installButtons) button.hidden = installed || (!installPrompt && !appleMobile);
}

window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installPrompt = event;
  updateInstallButtons();
});
window.addEventListener('appinstalled',()=>{
  installPrompt = undefined;
  for (const button of installButtons) button.hidden = true;
});
standalone.addEventListener('change',updateInstallButtons);
for (const button of installButtons) button.addEventListener('click',async()=>{
  const prompt = installPrompt;
  if (prompt) {
    installPrompt = undefined;
    try { await prompt.prompt(); }
    finally { updateInstallButtons(); }
  } else {
    installHelp.showModal();
  }
});
updateInstallButtons();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch(()=>{});
}
