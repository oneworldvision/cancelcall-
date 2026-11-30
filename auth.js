/* ESA login, ESA register, Staff login and Staff register pages */
const page = document.body.dataset.page || (location.pathname.includes('staff') ? 'staff' : 'esa');

// Redirect legacy hash
if ((page === 'register' || page === 'esa_register') && location.hash === '#sde') {
  location.replace('staff_register.html');
}

const field = (id, label, attrs = '') => `<label class="l" for="${id}">${label}</label><input id="${id}" ${attrs}>`;
const keepBox = '<label class="ck plain"><input type="checkbox" id="keep"> Keep me signed in</label>';

const isForgot = () => page === 'staff' && location.hash === '#forgot';

const VIEWS = {
  esa: () => [
    'ESA Login',
    'Enter your L-Code to continue.',
    field('lcode', 'L-Code', 'required autocomplete="username" autocapitalize="characters" placeholder="e.g. L123"') + keepBox + '<button class="btn pri">Login</button>',
    '<a href="register.html">New ESA? Register your L-Code</a><a href="staff.html" style="margin-top:6px;opacity:0.85">Staff Portal (SDE / BM / Admin) →</a>'
  ],
  esa_register: () => [
    'ESA Registration',
    'Register once with your primary L-Code and Company name.',
    field('lcode', 'Primary L-Code *', 'required maxlength="30" autocapitalize="characters" placeholder="e.g. L123"')
      + field('company', 'Company Name (Service Center Name) *', 'required maxlength="100" placeholder="e.g. Zenith Telecom"')
      + '<button class="btn pri">Register ESA</button>',
    '<a href="index.html">Already registered? ESA Login</a><a href="staff_register.html" style="margin-top:6px;opacity:0.85">Staff Registration (SDE / BM) →</a>'
  ],
  register: () => VIEWS.esa_register(),
  staff: () => {
    if (isForgot()) {
      return [
        'Reset Staff Password',
        'Enter your Login ID and Secret Key to set a new password.',
        field('uid', 'Login ID *', 'required maxlength="40" autocomplete="username" placeholder="e.g. rahul@bluestar.com"')
          + field('secret', 'Secret Key (Security Code) *', 'type="password" required placeholder="Enter Secret Key from Admin"')
          + field('pass', 'New Password (6+ characters) *', 'type="password" required minlength="6" autocomplete="new-password"')
          + field('pass2', 'Confirm New Password *', 'type="password" required autocomplete="new-password"')
          + '<button class="btn pri">Reset Password</button>',
        '<a href="#login" id="back_login" style="font-weight:600">← Back to Staff Login</a><a href="index.html" style="opacity:0.85">ESA Login</a>'
      ];
    }
    return [
      'Staff Login',
      'For SDE, BM and Super Admin.',
      field('uid', 'Login ID', 'required autocomplete="username" placeholder="e.g. rahul@bluestar.com or admin"')
        + field('pass', 'Password', 'type="password" required autocomplete="current-password"')
        + keepBox
        + '<button class="btn pri">Login</button>',
      '<a href="#forgot" id="to_forgot" style="font-weight:600;color:var(--pri,#0b6bcb)">🔑 Forgot Password? (Use Secret Key)</a>'
        + '<a href="staff_register.html">New SDE / BM? Register Staff Account</a>'
        + '<a href="index.html" style="margin-top:6px;opacity:0.85">← Switch to ESA Login</a>'
    ];
  },
  staff_register: () => [
    'Staff Registration',
    'Register as SDE or BM using the Secret Key provided by Super Admin.',
    field('name', 'Full Name *', 'required maxlength="60" autocomplete="name" placeholder="e.g. Rahul Sharma"')
      + '<label class="l" for="role">Staff Role *</label><select id="role" style="margin-bottom:14px"><option value="sde">SDE (Service Delivery Executive)</option><option value="bm">BM (Branch Manager)</option></select>'
      + field('uid', 'Login ID *', 'required maxlength="40" autocomplete="username" placeholder="e.g. rahul@bluestar.com"')
      + field('secret', 'Secret Key (Security Code) *', 'type="password" required placeholder="Enter Secret Key from Admin"')
      + field('pass', 'Password (6+ characters) *', 'type="password" required minlength="6" autocomplete="new-password"')
      + field('pass2', 'Confirm Password *', 'type="password" required autocomplete="new-password"')
      + '<button class="btn pri">Register Staff</button>',
    '<a href="staff.html">Already registered? Staff Login</a>'
      + '<a href="staff.html#forgot">Forgot Password?</a>'
      + '<a href="index.html" style="margin-top:6px;opacity:0.85">← ESA Portal</a>'
  ]
};

function draw() {
  const [title, sub, form, links] = VIEWS[page] ? VIEWS[page]() : VIEWS.esa();
  $('#app').innerHTML = `<div class="auth"><div class="nu login"><img src="icon.svg" alt=""><h1>${title}</h1><p class="mu">${sub}</p><form>${form}</form><div class="links">${links}</div></div></div>`;
  $('form').onsubmit = submit;
  $('#to_forgot')?.addEventListener('click', e => { e.preventDefault(); location.hash = '#forgot'; draw(); });
  $('#back_login')?.addEventListener('click', e => { e.preventDefault(); history.pushState('', document.title, window.location.pathname); draw(); });
}

window.addEventListener('hashchange', () => {
  if (page === 'staff') draw();
});

async function submit(e) {
  e.preventDefault();
  const v = id => $('#' + id)?.value.trim() || '';
  const btn = $('form .pri');
  btn.disabled = true;

  // 1. Forgot password flow
  if (isForgot()) {
    const uid = v('uid');
    const secret = v('secret');
    const pass = $('#pass')?.value || '';
    const pass2 = $('#pass2')?.value || '';
    if (!uid) { toast('Please enter your Login ID', true); btn.disabled = false; return; }
    if (!secret) { toast('Please enter the Secret Key', true); btn.disabled = false; return; }
    if (pass.length < 6) { toast('Password must be 6+ characters', true); btn.disabled = false; return; }
    if (pass !== pass2) { toast('Passwords do not match', true); btn.disabled = false; return; }

    const r = await api('api_reset_password_with_secret', {
      p_uid: uid,
      p_secret: secret,
      p_new: pass
    });
    btn.disabled = false;
    if (r?.error) {
      toast(r.error, true);
    } else if (r?.ok || r === true) {
      toast('Password reset successfully! Please login with your new password.');
      history.pushState('', document.title, window.location.pathname);
      draw();
    }
    return;
  }

  // 2. Login flows
  if (page === 'esa' || page === 'staff') {
    const r = page === 'esa'
      ? await api('api_esa_login', { p_lcode: v('lcode') })
      : await api('api_staff_login', { p_uid: v('uid'), p_pass: $('#pass').value });
    if (r) {
      store.set(r.token, $('#keep').checked);
      location.href = 'dashboard.html';
      return;
    }
  }
  // 3. ESA registration flow
  else if (page === 'esa_register' || page === 'register') {
    const lcode = v('lcode').toUpperCase();
    const company = v('company');

    // Frontend blank check
    if (!lcode) {
      toast('Please enter your Primary L-Code.', true);
      $('#lcode')?.focus();
      btn.disabled = false;
      return;
    }
    if (!company) {
      toast('Please enter your Company Name.', true);
      $('#company')?.focus();
      btn.disabled = false;
      return;
    }

    const r = await api('api_register_esa', { p_lcode: lcode, p_company: company });
    if (r?.error) {
      // DB returns specific error messages — show them directly
      toast(r.error, true);
      // Highlight the relevant field
      if (r.error.toLowerCase().includes('l-code')) $('#lcode')?.select();
      else if (r.error.toLowerCase().includes('company')) $('#company')?.select();
      btn.disabled = false;
      return;
    }
    if (r?.ok || r === true) {
      toast('Registration successful! You can now login with your L-Code.');
      $('form').reset();
      setTimeout(() => location.href = 'index.html', 1500);
      return;
    }
  }
  // 4. Staff registration flow
  else if (page === 'staff_register') {
    if ($('#pass').value !== $('#pass2').value) {
      toast('Passwords do not match', true);
      btn.disabled = false;
      return;
    }
    const role = $('#role')?.value || 'sde';
    const secret = v('secret');
    if (!secret) {
      toast('Please enter the Secret Key', true);
      btn.disabled = false;
      return;
    }
    const r = await api('api_register_staff', {
      p_uid: v('uid'),
      p_pass: $('#pass').value,
      p_name: v('name'),
      p_role: role,
      p_secret: secret
    });
    if (r?.error) {
      toast(r.error, true);
    } else if (r?.ok || r === true) {
      toast('Staff registration successful! Redirecting to login…');
      $('form').reset();
      setTimeout(() => location.href = 'staff.html', 1500);
      return;
    }
  }
  btn.disabled = false;
}

if (store.get() && page !== 'register' && page !== 'esa_register' && page !== 'staff_register') {
  location.replace('dashboard.html');
} else {
  draw();
}