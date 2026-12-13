'use strict';

function compactPhone(value) {
  return value.replace(/[ ()-]/g, '');
}

function bindPhoneInput(country, phone) {
  const phoneNumbers = globalThis.libphonenumber;
  if (phoneNumbers) {
    const displayNames = new Intl.DisplayNames(['en'], {type:'region'});
    const regions = phoneNumbers.getCountries()
      .filter(code => code !== 'IN')
      .map(code => ({code, name:displayNames.of(code)}))
      .sort((a,b) => a.name.localeCompare(b.name, 'en'));
    for (const {code, name} of regions) {
      const callingCode = phoneNumbers.getCountryCallingCode(code);
      country.add(new Option(`${name} (+${callingCode})`, code), country.options.length - 1);
    }
  }
  let previousPhone = '';
  function limitInput() {
    const compact = compactPhone(phone.value);
    const limit = country.value === 'IN'
      ? /^(?:\d{0,10}|\+9?|\+91\d{0,10})$/
      : /^\+?\d{0,15}$/;
    if (limit.test(compact)) previousPhone = compact;
    if (phone.value !== previousPhone) phone.value = previousPhone;
    phone.setCustomValidity('');
  }

  function updateCountry() {
    previousPhone = '';
    limitInput();
    const region = country.value;
    const code = region === 'IN' ? '91' : region && phoneNumbers.getCountryCallingCode(region);
    $('login-dial-code').textContent = code ? `+${code}` : 'Other';
    $('phone-help').textContent = region === 'IN' ? 'Enter your 10-digit mobile number.'
      : region ? 'Enter your local number.' : 'Enter +, the country code, and the phone number.';
  }
  country.addEventListener('change', updateCountry);
  phone.addEventListener('input', limitInput);
  updateCountry();
}

function loginPhoneNumber(value, country) {
  const compact = compactPhone(value);
  if (country === 'IN') {
    const national = compact.replace(/^\+91/, '');
    return /^[6-9]\d{9}$/.test(national) ? '+91' + national : null;
  }
  if (!country) return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null;
  if (!/^\+?\d{1,15}$/.test(compact)) return null;
  const phoneNumbers = globalThis.libphonenumber;
  const parsed = phoneNumbers.parsePhoneNumberFromString(compact, {defaultCountry:country, extract:false});
  if (parsed?.countryCallingCode !== phoneNumbers.getCountryCallingCode(country) ||
      !parsed.isPossible() || !/^\+[1-9]\d{7,14}$/.test(parsed.number)) return null;
  return parsed.number;
}

async function start() {
  const form = $('login-form');
  const {country, phone, pin} = form.elements;
  const submit = form.querySelector('button');
  const signOut = $('sign-out');
  bindPhoneInput(country, phone);
  signOut.addEventListener('click', async () => {
    signOut.disabled = true;
    try {
      await apiRequest('/api/auth/logout', {method:'POST'});
      location.reload();
    } catch (error) {
      toast(error.message, true);
      signOut.disabled = false;
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    message('login-error', '');
    const number = loginPhoneNumber(phone.value, country.value);
    if (!number) {
      phone.setCustomValidity(country.value
        ? 'Enter a valid phone number for the selected country or region.'
        : 'Enter the full phone number including + and the country code.');
      phone.reportValidity();
      return;
    }
    submit.disabled = true;
    try {
      await apiRequest('/api/auth/login', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({phone:number, pin:pin.value}),
      });
      location.reload();
    } catch (error) {
      message('login-error', error.message);
      pin.value = '';
      submit.disabled = false;
      pin.focus();
    }
  });

  try {
    let session = await apiRequest('/api/auth/session');
    if (session.demo && !session.authenticated) {
      await apiRequest('/api/demo/session', {method:'POST'});
      session = await apiRequest('/api/auth/session');
    }
    if (session.authenticated) {
      storeRole = session.role ?? 'owner';
      automaticBackupDay = session.lastBackup ?? '';
      await load({demo:session.demo});
      restoreBillingDrafts();
      bind();
      $('workspace').hidden = false;
      const page = location.hash.slice(1);
      if (storeRole === 'staff') presentRole();
      else if (qa('.nav button').some(button=>button.dataset.page===page)) nav(page);
      else renderAll();
      startIdleLock();
      return;
    }
    if (!session.configured) {
      $('login-help').textContent = 'Set up the store login on this device, then refresh this page. See the README for the setup command.';
      submit.disabled = true;
    }
  } catch (error) {
    const appServer = $('open-app-server');
    const localPreview = ['127.0.0.1','localhost','[::1]'].includes(location.hostname) &&
      location.origin !== appServer.origin && (error.status === undefined || error.status === 403);
    if (localPreview && location.port === '5500') {
      location.replace(appServer.href);
      return;
    }
    appServer.hidden = !localPreview;
    message('login-error', localPreview ? 'This preview cannot connect to the sign-in API. Open the Kirana AI server to sign in.' : error.message);
    submit.disabled = true;
  }
  $('login-screen').hidden = false;
}
