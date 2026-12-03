/*
 NEXUS authentication connector - Login, Create Account, Email Verification, Forgot Password, Reset Password.
 Add on each auth page, just before </body>, in this order:
     <script src="../frontend-integration/api-client.js"></script>
     <script src="../frontend-integration/auth.js"></script>
 It finds the forms by id (same ids as the original starter kit):
   login-form (login-email, login-password) | register-form (reg-name, reg-company, reg-email, reg-phone, reg-password, reg-confirm)
   [data-otp-input] x6 + resend-code-btn    | forgot-form (forgot-email) | reset-form (new-password, confirm-new-password)
 Register falls back to matching inputs by placeholder, so the original Stitch pages work unchanged.
*/
(function (global) {
  'use strict';
  const N = global.NEXUS;
  const S = global.sessionStorage;
  const $ = function (id) { return document.getElementById(id); };
  const qs = new URLSearchParams(global.location.search);

  const STYLES = {
    success: 'background:#DCFCE7;color:#166534;border:1px solid #15803D;',
    error: 'background:#FEE2E2;color:#991B1B;border:1px solid #B91C1C;',
    info: 'background:#DBEAFE;color:#1E40AF;border:1px solid #2563EB;',
  };

  function showMessage(text, type) {
    let box = $('nexus-auth-message');
    if (!box) {
      box = document.createElement('div');
      box.id = 'nexus-auth-message';
      const form = document.querySelector('form');
      if (form) form.prepend(box); else document.body.prepend(box);
    }
    box.className = '';
    box.setAttribute('role', type === 'error' ? 'alert' : 'status');
    box.style.cssText = 'margin:0 0 12px;padding:10px 12px;border-radius:8px;font:500 13px/18px Inter,system-ui,sans-serif;' + (STYLES[type || 'info']);
    box.textContent = text;
    box.style.display = 'block';
    return box;
  }

  function submitButton(form) { return form.querySelector('button[type="submit"], button:not([type])'); }
  function busy(form, on, label) {
    const b = submitButton(form);
    if (!b) return;
    if (on) { b.dataset.label = b.textContent; b.disabled = true; b.style.opacity = '.7'; b.style.cursor = 'wait'; if (label) b.textContent = label; }
    else { if (b.dataset.label) b.textContent = b.dataset.label; b.disabled = false; b.style.opacity = ''; b.style.cursor = ''; }
  }
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const to = function (key, ms) { setTimeout(function () { global.location.href = N.pageUrl(key); }, ms || 0); };

  function nextTarget() {
    const n = qs.get('next');
    return n && N.APP_PAGE_FOLDERS.indexOf(n) !== -1 ? n : 'dashboard';
  }

  // ---------------- LOGIN ----------------
  const loginForm = $('login-form');
  if (loginForm) {
    if (N.auth.isAuthenticated()) { global.location.replace(N.pageUrl(nextTarget())); return; }
    const reasons = {
      expired: ['Your session has expired. Please log in again.', 'info'],
      loggedout: ['You have been logged out.', 'success'],
      login_required: ['Please log in to continue.', 'info'],
      reset: ['Password updated. Log in with your new password.', 'success'],
    };
    const r = reasons[qs.get('reason')];
    if (r) showMessage(r[0], r[1]);

    loginForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const email = ($('login-email') || {}).value ? $('login-email').value.trim() : '';
      const password = ($('login-password') || {}).value || '';
      if (!EMAIL_RE.test(email)) return showMessage('Enter a valid email address.', 'error');
      if (!password) return showMessage('Enter your password.', 'error');
      busy(loginForm, true, 'Signing in…');
      try {
        const data = await N.api('/auth/login', { method: 'POST', body: { email: email, password: password }, auth: false });
        N.auth.save(data);
        showMessage('Login successful. Opening dashboard…', 'success');
        to(nextTarget(), 300);
      } catch (err) {
        busy(loginForm, false);
        if (err.status === 403 && /verify/i.test(err.message)) {
          S.setItem('nexus_pending_email', email.toLowerCase());
          showMessage('Your email is not verified yet. Sending a new code…', 'info');
          try {
            const d = await N.api('/auth/resend-otp', { method: 'POST', body: { email: email }, auth: false });
            if (d.development_otp) S.setItem('nexus_dev_otp', d.development_otp); else S.removeItem('nexus_dev_otp');
          } catch (e2) { /* the verification page lets the user resend */ }
          to('verify', 700);
          return;
        }
        showMessage(err.message, 'error');
      }
    });
  }

  // ---------------- REGISTER ----------------
  const registerForm = $('register-form');
  if (registerForm) {
    const byPlaceholder = function (p) {
      return [].slice.call(registerForm.querySelectorAll('input')).find(function (x) { return x.placeholder === p; });
    };
    const val = function (id, placeholder) {
      const el = $(id) || byPlaceholder(placeholder);
      return el ? el.value.trim() : '';
    };
    registerForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const full_name = val('reg-name', 'Rajesh Kulkarni');
      const company_name = val('reg-company', 'Bhopal Swift Couriers Pvt. Ltd.');
      const email = val('reg-email', 'ops@bhopalswift.in');
      const phone = val('reg-phone', '98260 44120');
      const password = ($('reg-password') || {}).value || '';
      const confirm = ($('reg-confirm') || {}).value || '';
      if (full_name.length < 2) return showMessage('Enter your full name.', 'error');
      if (!EMAIL_RE.test(email)) return showMessage('Enter a valid email address.', 'error');
      if (password.length < 8) return showMessage('Password must be at least 8 characters.', 'error');
      if (password !== confirm) return showMessage('Passwords do not match.', 'error');
      busy(registerForm, true, 'Creating account…');
      try {
        const data = await N.api('/auth/register', {
          method: 'POST', auth: false,
          body: { full_name: full_name, company_name: company_name || null, email: email, phone: phone || null, password: password },
        });
        S.setItem('nexus_pending_email', email.toLowerCase());
        if (data.development_otp) S.setItem('nexus_dev_otp', data.development_otp); else S.removeItem('nexus_dev_otp');
        showMessage('Account created. Enter the 6-digit code to verify your email.', 'success');
        to('verify', 600);
      } catch (err) {
        busy(registerForm, false);
        showMessage(err.message, 'error');
      }
    });
  }

  // ---------------- EMAIL VERIFICATION ----------------
  const otpInputs = [].slice.call(document.querySelectorAll('[data-otp-input]'));
  if (otpInputs.length) {
    const form = otpInputs[0].closest('form');
    const pendingEmail = function () {
      const typed = $('verify-email-input');
      return (typed && typed.value.trim()) || qs.get('email') || S.getItem('nexus_pending_email') || '';
    };
    const label = $('verify-email-label');
    if (label) label.textContent = pendingEmail() || 'your email';
    const typed = $('verify-email-input');
    if (typed && !pendingEmail()) { const w = $('verify-email-wrap'); if (w) w.style.display = ''; }

    const devOtp = S.getItem('nexus_dev_otp');
    const devBox = $('dev-otp-box');
    const showDev = function (code) {
      if (!devBox) return;
      if (!code) { devBox.style.display = 'none'; return; }
      const c = $('dev-otp-code'); if (c) c.textContent = code;
      devBox.style.display = '';
    };
    showDev(devOtp);
    const fill = function (code) { otpInputs.forEach(function (inp, i) { inp.value = code[i] || ''; }); };
    const fillBtn = $('dev-otp-fill');
    if (fillBtn) fillBtn.addEventListener('click', function () { fill(S.getItem('nexus_dev_otp') || ''); });

    otpInputs.forEach(function (inp, i) {
      inp.setAttribute('inputmode', 'numeric'); inp.setAttribute('autocomplete', 'one-time-code');
      inp.addEventListener('input', function () {
        inp.value = inp.value.replace(/\D/g, '').slice(-1);
        if (inp.value && otpInputs[i + 1]) otpInputs[i + 1].focus();
      });
      inp.addEventListener('keydown', function (ev) {
        if (ev.key === 'Backspace' && !inp.value && otpInputs[i - 1]) otpInputs[i - 1].focus();
      });
      inp.addEventListener('paste', function (ev) {
        const text = ((ev.clipboardData || global.clipboardData).getData('text') || '').replace(/\D/g, '').slice(0, otpInputs.length);
        if (!text) return;
        ev.preventDefault(); fill(text); (otpInputs[Math.min(text.length, otpInputs.length - 1)]).focus();
      });
    });

    if (form) form.addEventListener('submit', async function (e) {
      e.preventDefault();
      const email = pendingEmail();
      const otp = otpInputs.map(function (i) { return i.value.trim(); }).join('');
      if (!email) return showMessage('Enter the email address you registered with.', 'error');
      if (!/^\d{6}$/.test(otp)) return showMessage('Enter all 6 digits of the verification code.', 'error');
      busy(form, true, 'Verifying…');
      try {
        const data = await N.api('/auth/verify-email', { method: 'POST', body: { email: email, otp: otp }, auth: false });
        N.auth.save(data);
        S.removeItem('nexus_pending_email'); S.removeItem('nexus_dev_otp');
        showMessage('Email verified. Opening dashboard…', 'success');
        to('dashboard', 500);
      } catch (err) {
        busy(form, false);
        showMessage(err.message, 'error');
      }
    });

    const resend = $('resend-code-btn');
    if (resend) {
      let timer = null;
      const cooldown = function (s) {
        resend.disabled = true;
        const base = resend.dataset.base || (resend.dataset.base = resend.textContent);
        clearInterval(timer);
        timer = setInterval(function () {
          s -= 1;
          if (s <= 0) { clearInterval(timer); resend.disabled = false; resend.textContent = base; }
          else resend.textContent = base + ' (' + s + 's)';
        }, 1000);
        resend.textContent = base + ' (' + s + 's)';
      };
      resend.addEventListener('click', async function () {
        const email = pendingEmail();
        if (!email) return showMessage('Enter the email address you registered with.', 'error');
        resend.disabled = true;
        try {
          const d = await N.api('/auth/resend-otp', { method: 'POST', body: { email: email }, auth: false });
          if (d.development_otp) { S.setItem('nexus_dev_otp', d.development_otp); showDev(d.development_otp); }
          S.setItem('nexus_pending_email', email.toLowerCase());
          showMessage(d.development_otp ? 'A new code has been generated.' : 'If the account exists, a new code has been sent.', 'success');
          cooldown(30);
        } catch (err) { resend.disabled = false; showMessage(err.message, 'error'); }
      });
    }
  }

  // ---------------- FORGOT PASSWORD ----------------
  const forgotForm = $('forgot-form');
  if (forgotForm) {
    forgotForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const email = ($('forgot-email') || {}).value ? $('forgot-email').value.trim() : '';
      if (!EMAIL_RE.test(email)) return showMessage('Enter a valid email address.', 'error');
      busy(forgotForm, true, 'Sending…');
      try {
        const data = await N.api('/auth/forgot-password', { method: 'POST', body: { email: email }, auth: false });
        busy(forgotForm, false);
        if (data.development_reset_token) {
          S.setItem('nexus_reset_email', email.toLowerCase());
          S.setItem('nexus_reset_token', data.development_reset_token);
          const box = $('dev-reset-box');
          showMessage('Reset instructions generated.', 'success');
          if (box) {
            const link = $('dev-reset-link');
            if (link) link.href = N.pageUrl('reset') + '?email=' + encodeURIComponent(email) + '&token=' + encodeURIComponent(data.development_reset_token);
            box.style.display = '';
          } else {
            to('reset', 1200);
          }
        } else {
          showMessage(data.message || 'If the account exists, reset instructions have been sent.', 'success');
        }
      } catch (err) {
        busy(forgotForm, false);
        showMessage(err.message, 'error');
      }
    });
  }

  // ---------------- RESET PASSWORD ----------------
  const resetForm = $('reset-form');
  if (resetForm) {
    const emailField = $('reset-email'), tokenField = $('reset-token');
    if (emailField && !emailField.value) emailField.value = qs.get('email') || S.getItem('nexus_reset_email') || '';
    if (tokenField && !tokenField.value) tokenField.value = qs.get('token') || S.getItem('nexus_reset_token') || '';
    resetForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const email = (emailField && emailField.value.trim()) || qs.get('email') || S.getItem('nexus_reset_email') || '';
      const token = (tokenField && tokenField.value.trim()) || qs.get('token') || S.getItem('nexus_reset_token') || '';
      const new_password = ($('new-password') || {}).value || '';
      const confirm = ($('confirm-new-password') || {}).value || '';
      if (!email || !token) return showMessage('This reset link is incomplete. Request a new one from the Forgot Password page.', 'error');
      if (new_password.length < 8) return showMessage('Password must be at least 8 characters.', 'error');
      if (new_password !== confirm) return showMessage('Passwords do not match.', 'error');
      busy(resetForm, true, 'Updating…');
      try {
        await N.api('/auth/reset-password', { method: 'POST', body: { email: email, token: token, new_password: new_password }, auth: false });
        S.removeItem('nexus_reset_token'); S.removeItem('nexus_reset_email');
        showMessage('Password reset successful. Redirecting to login…', 'success');
        setTimeout(function () { global.location.href = N.pageUrl('login') + '?reason=reset'; }, 900);
      } catch (err) {
        busy(resetForm, false);
        showMessage(err.message, 'error');
      }
    });
  }
})(window);
