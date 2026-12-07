import { api, safe, t } from './i18n.js';

const paths={
  home:['/','M3 10l9-7 9 7v10h-6v-6H9v6H3z'],
  experience:['/#experience','m8 5 11 7-11 7z'],
  plans:['/plans','M4 5h16v14H4zM4 10h16m-9 4h5'],
  devices:['/#setup','M3 4h18v13H3zM8 21h8m-4-4v4'],
  reviews:['/#customer-reviews','m12 3 2.7 5.7 6.3.8-4.6 4.4 1.2 6.3-5.6-3-5.6 3 1.2-6.3L3 9.5l6.3-.8z'],
  account:['/account','M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2'],
  access:['/account#access','M4 5h16v12H4zM12 17v4m-4 0h8m-6-12 2 2 4-4'],
  orders:['/account#orders','M7 7V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2M4 7h16v14H4z'],
  settings:['/account#settings','M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4'],
  admin:['/tv/admin','M12 3l8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6z'],
  help:['/contact','M5 12a7 7 0 1 1 14 0m-14 0H3v6h4v-6zm14 0h2v6h-4v-6zm-3 8h-4'],
  liveChat:['/?chat=1','M3 5h18v13H8l-5 3zM7 9h10m-10 4h7'],
  trial:['/trial','M4 7h16v13H4zM7 7c-4-4 2-7 5 0 3-7 9-4 5 0M12 7v13'],
};
const label=key=>safe(t(key));
const icon=path=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg>';
function item(key,translation) {
  const [href,path]=paths[key];
  const current=href!=='/' && !href.includes('#') && href===location.pathname;
  return '<a href="'+href+'"'+(current?' aria-current="page"':'')+'>'+icon(path)+'<span>'+label(translation)+'</span>'
    +'<svg class="drawer-arrow" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m9 6 6 6-6 6"/></svg></a>';
}
export function mountStoreMenu(user,trialEnabled=true) {
  const trigger=document.querySelector('#menu-button');
  if (!trigger) return;
  let dialog=document.querySelector('#store-drawer');
  if (!dialog) {
    dialog=document.createElement('dialog');
    dialog.id='store-drawer';dialog.className='store-drawer';dialog.setAttribute('aria-labelledby','drawer-heading');
    document.body.append(dialog);
    trigger.onclick=()=>{
      if(dialog.open) return;
      dialog.showModal();trigger.setAttribute('aria-expanded','true');
    };
    dialog.onclose=()=>trigger.setAttribute('aria-expanded','false');
    dialog.addEventListener('click',event=>{
      const target=event.target;
      if(target===dialog || target.closest('[data-close-drawer], a')) dialog.close();
    });
  }
  dialog.innerHTML='<div class="drawer-scroll"><header class="drawer-header"><div><p class="eyebrow">STREAMHARBOR TV</p><h2 id="drawer-heading">'
    +label('storeMenu')+'</h2></div><button type="button" class="drawer-close" data-close-drawer autofocus aria-label="'+label('dismiss')+'">'
    +icon('m6 6 12 12M18 6 6 18')+'</button></header><nav aria-label="'+label('storeMenu')+'">'
    +'<section aria-labelledby="drawer-explore"><h3 id="drawer-explore">'+label('drawerBrowse')+'</h3>'
    +item('home','drawerHome')+item('experience','navExperience')+item('plans','navPlans')+item('devices','navSetup')+item('reviews','reviewsTitle')
    +(trialEnabled?item('trial','freeTrial'):'')+'</section>'
    +'<section aria-labelledby="drawer-account"><h3 id="drawer-account">'+label('myAccount')+'</h3>'+item('account',user?'myAccount':'signIn')
    +(user?.role==='customer'?item('access','accessHeading'):'')
    +item('orders','orders')+item('settings','drawerSettings')+(!trialEnabled && user?item('trial','trialStatus'):'')
    +(user && user.role!=='customer'?item('admin','adminWorkspace'):'')+'</section>'
    +'<section aria-labelledby="drawer-support"><h3 id="drawer-support">'+label('support')+'</h3>'+item('help','contactPage')+item('liveChat','liveChat')+'</section></nav>'
    +(user?'<button type="button" class="button button-outline drawer-signout">'+label('signOut')+'</button><p class="status-text" role="status"></p>':'')+'</div>';
  const signout=dialog.querySelector('.drawer-signout');
  if (signout) signout.onclick=async()=>{
    signout.disabled=true;
    try { await api('/api/logout',{});location.assign('/'); }
    catch (error) { dialog.querySelector('[role=status]').textContent=error.message; }
    finally { signout.disabled=false; }
  };
}
