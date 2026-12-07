import { api, safe, t } from './i18n.js';

const flows={register:'signup',reset:'password-reset',otp:'email-code'};
const label=key=>safe(t(key));
const find=selector=>document.querySelector(selector);
const inboxIcon='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>';
const submit=key=>'<p class="auth-feedback" role="status" aria-live="polite"></p><button class="button auth-submit" type="submit">'+label(key)+'</button>';
const email=value=>'<label>'+label('email')+'<input name="email" type="email" autocomplete="username" maxlength="254" value="'+safe(value)+'" required></label>';
function passwordField(name,key,{fresh=false,required=true}={}) {
  const id='member-'+name;
  return '<div class="member-field"><label for="'+id+'">'+label(key)+'</label><div class="member-password">'
    +'<input id="'+id+'" name="'+name+'" type="password" autocomplete="'+(fresh?'new-password':'current-password')+'" maxlength="128"'
    +(fresh?' minlength="12" aria-describedby="member-password-help"':'')+(required?' required':'')
    +'><button class="button button-outline" type="button" data-password-toggle="'+id+'" aria-controls="'+id+'" aria-pressed="false">'+label('showPassword')+'</button></div></div>';
}
const mailSupport=()=>'<p class="member-support">'+label('authNeedHelp')+' <a href="/contact">'+label('contactPage')+'</a></p>';

export function createAuthView() {
  let active, emailValue='', notice='', generation=0;
  function markup(mode,{boot,googleUrl,oauthError,staff=false}) {
    const verifying=active?.mode===mode, registration=mode==='register';
    const provider=!staff && !verifying && mode!=='reset' && boot.google
      ? '<div class="google-entry"><a id="google-sign-in" class="google-action" href="'+safe(googleUrl)+'"><img src="/google.svg" width="20" height="20" alt="">'+label('googleContinue')+'</a></div><p class="auth-divider">'+label('orWithEmail')+'</p>' : '';
    const tabs=staff||verifying||mode==='reset'?'':'<div class="member-tabs" role="group" aria-label="'+label('memberAccess')+'">'
      +[['login','signIn'],['register','createAccount']].map(([id,key])=>'<button type="button" data-auth="'+id+'" aria-pressed="'+(mode===id)+'">'+label(key)+'</button>').join('')+'</div>';
    const error=oauthError && !verifying ? '<p class="notice" role="status">'+label(({'password-account':'googlePassword',cancelled:'googleCancelled'})[oauthError] || 'googleFailed')+'</p>' : '';
    if (verifying) {
      const fresh=mode!=='otp';
      return '<div class="member-code-banner">'+inboxIcon+'<div><strong>'+label('checkInbox')+'</strong><p>'+safe(active.email)+'</p></div></div>'
        +'<p class="muted member-hint">'+label('nextCode')+'</p><form id="member-verify" class="stack">'
        +'<label>'+label('codeLabel')+'<input class="member-code" name="code" type="text" autocomplete="one-time-code" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required></label>'
        +(registration?'<label>'+label('displayName')+'<input name="name" autocomplete="name" maxlength="80" required></label>':'')
        +(fresh?passwordField('password','newPassword',{fresh:true})+passwordField('confirmation','confirmPassword',{fresh:true})
          +'<small class="muted" id="member-password-help">'+label('passMinimum')+'</small>':'')
        +submit(mode==='reset'?'updatePassword':registration?'createAccount':'verifyCode')+'</form>'
        +'<div class="member-actions"><button class="member-link" type="button" id="member-resend">'+label('resendCode')+'</button>'
        +'<button class="member-link" type="button" data-auth="'+mode+'">'+label('changeAddress')+'</button></div>'+mailSupport();
    }
    if (mode!=='login') {
      return tabs+error+provider+(!boot.emailCode?'<p class="notice">'+label('mailDisabled')+'</p>'
        :'<p class="muted member-hint">'+label(registration?'signupIntro':mode==='reset'?'resetIntro':'codeIntro')+'</p>'
          +'<form id="member-send" class="stack">'+email(emailValue)+(mode==='otp'?passwordField('password','optionalPassword',{required:false}):'')
          +submit('sendCode')+'</form>')
        +(registration?'':'<button class="member-link member-back" type="button" data-auth="login">'+label('backToSignIn')+'</button>')+mailSupport();
    }
    return tabs+error+provider+(notice?'<p class="member-success" role="status">'+label(notice)+'</p>':'')
      +'<form id="member-login" class="stack">'+email(emailValue)+passwordField('password','password')
      +(!staff && boot.emailCode?'<button class="member-link member-forgot" type="button" data-auth="reset">'+label('forgotPassword')+'</button>':'')
      +submit('signIn')+'</form>'
      +(!staff && boot.emailCode?'<div class="member-actions"><button class="member-link" type="button" data-auth="otp">'+label('signInWithCode')+'</button></div>':'')+mailSupport();
  }
  function bind(mode,repaint) {
    const rerender=(next,selector)=>{repaint(next);if(selector) find(selector)?.focus();};
    for (const button of document.querySelectorAll('[data-auth]')) button.onclick=()=>{
      emailValue=find('#member-login [name=email],#member-send [name=email]')?.value.trim() || emailValue;
      active=undefined;notice='';generation++;
      rerender(button.dataset.auth,'form [name=email]');
    };
    for (const toggle of document.querySelectorAll('[data-password-toggle]')) toggle.onclick=()=>{
      const input=document.getElementById(toggle.dataset.passwordToggle);
      const visible=input.type==='password';
      input.type=visible?'text':'password';
      toggle.textContent=t(visible?'hidePassword':'showPassword');
      toggle.setAttribute('aria-pressed',String(visible));
    };
    function onSubmit(id,action) {
      const form=find(id);
      if (!form) return;
      form.onsubmit=async event=>{
        event.preventDefault();
        const button=form.querySelector('[type=submit]'), status=form.querySelector('[role=status]');
        if (button.disabled) return;
        const ticket=++generation;
        const original=button.textContent;
        button.disabled=true;button.textContent=t('authWorking');status.textContent='';
        try { await action(Object.fromEntries(new FormData(form)),ticket); }
        catch (error) { if (ticket===generation) status.textContent=error.message; }
        finally { button.disabled=false;button.textContent=original; }
      };
    }
    const endpoint=flow=>'/api/auth/'+flows[mode]+'/'+flow;
    const setActive=(data,request)=>{active={...data,mode,email:request.email,password:request.password,ready:Date.now()+data.retryAfter*1000};};
    onSubmit('#member-login',async (fields,ticket)=>{
      await api('/api/login',fields);if(ticket===generation) location.reload();
    });
    onSubmit('#member-send',async (fields,ticket)=>{
      const data=await api(endpoint('send'),fields);
      if(ticket!==generation) return;
      emailValue=fields.email.trim();setActive(data,{...fields,email:emailValue});
      rerender(mode,'#member-verify [name=code]');
    });
    onSubmit('#member-verify',async (fields,ticket)=>{
      if (fields.confirmation!==undefined && fields.confirmation!==fields.password) {
        find('#member-confirmation')?.focus();
        throw new Error(t('passwordsMismatch'));
      }
      const {confirmation,...values}=fields;
      await api(endpoint('verify'),{...values,challenge:active.challenge});
      if(ticket!==generation) return;
      if(mode==='reset') { active=undefined;notice='passwordUpdated';rerender('login','[name=password]'); }
      else location.reload();
    });
    const resend=find('#member-resend');
    if (resend && active) {
      const snapshot=active;
      const refresh=()=>{
        const remaining=Math.max(0,Math.ceil((snapshot.ready-Date.now())/1000));
        resend.disabled=remaining>0;
        resend.textContent=t('resendCode')+(remaining?' · '+remaining+'s':'');
      };
      refresh();
      const timer=setInterval(()=>{if(!resend.isConnected || !resend.disabled){clearInterval(timer);return;}refresh();},500);
      resend.onclick=async()=>{
        if(resend.disabled) return;
        const ticket=++generation;
        resend.disabled=true;
        try {
          const data=await api(endpoint('send'),{email:snapshot.email,password:snapshot.password,challenge:snapshot.challenge});
          if(ticket===generation){setActive(data,snapshot);rerender(mode,'#member-verify [name=code]');}
        } catch(error) {
          if(ticket===generation){find('#member-verify [role=status]').textContent=error.message;resend.disabled=false;}
        }
      };
    }
  }
  return {markup,bind,isVerifying:mode=>active?.mode===mode};
}
