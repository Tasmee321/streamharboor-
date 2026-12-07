import { t, safe } from './i18n.js';
import { whatsappHref } from './site-pages.js';

const mark='<svg viewBox="0 0 24 24" width="25" height="25" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.7 11.8a8.6 8.6 0 0 1-12.8 7.5l-4.5 1.2 1.2-4.4a8.6 8.6 0 1 1 16.1-4.3Z"/><path fill="currentColor" stroke="none" d="M8.7 7.6c-.7 0-1.4.7-1.4 1.6 0 2.6 3.8 6.4 6.5 6.4.9 0 1.6-.7 1.6-1.4v-.6l-2.1-1.1-.8.9c-1.2-.5-2.3-1.6-2.8-2.8l.9-.8-1.1-2.1-.8-.1Z"/></svg>';
const label=key=>safe(t(key));
export function mountWhatsApp(number) {
  const href=whatsappHref(number,t('waGreeting'));
  const current=document.getElementById('floating-whatsapp');
  if (current?.querySelector('dialog[open]')) current.querySelector('dialog').close();
  current?.remove();
  if (!href) return;
  const widget=document.createElement('div');
  widget.id='floating-whatsapp';
  widget.innerHTML='<button type="button" class="whatsapp-launch" aria-haspopup="dialog" aria-expanded="false" aria-controls="whatsapp-popup" aria-label="'+label('whatsappChat')+'">'+mark+'</button>'
    +'<dialog class="whatsapp-popover" id="whatsapp-popup" aria-labelledby="whatsapp-heading">'
    +'<div class="whatsapp-popover-head">'+mark+'<h2 id="whatsapp-heading">'+label('whatsappChat')+'</h2>'
    +'<form method="dialog"><button type="submit" aria-label="'+label('dismiss')+'">×</button></form></div>'
    +'<div class="whatsapp-popover-body"><p>'+label('whatsappIntro')+'</p><a href="'+safe(href)+'" target="_blank" rel="noopener noreferrer" class="whatsapp-go">'+label('whatsappContinue')+'</a></div></dialog>';
  document.body.append(widget);
  const button=widget.querySelector('.whatsapp-launch'), dialog=widget.querySelector('dialog');
  button.onclick=()=>{dialog.showModal();button.setAttribute('aria-expanded','true');};
  dialog.addEventListener('close',()=>{button.setAttribute('aria-expanded','false');button.focus({preventScroll:true});});
  dialog.onclick=event=>{if(event.target===dialog)dialog.close();};
}
