const brand='StreamHarbor TV';
const escape=(value)=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const otpCopies={
  signin:['Sign-in verification','Confirm your sign-in','Enter this code on the StreamHarbor TV page where you requested it.'],
  signup:['Email verification','Verify your email','Enter this code to verify your email and finish creating your StreamHarbor TV account.'],
  reset:['Password reset','Reset your password','Enter this code on the password reset page to set a new password.'],
};
const queuedCopies={
  welcome:['Member access','Welcome aboard','Open your account'],
  receipt:['Payment received','Your order is confirmed','View your order'],
  active:['Ready to watch','Your pass is active','Open your setup guide'],
  failed:['Payment update','Your payment did not complete','View your account'],
  refund:['Refund update','Your refund has been processed','View your account'],
  expiry:['Pass reminder','Your pass expires soon','Explore available passes'],
  invoice:['Billing update','Your invoice request','View your account'],
  'trial-request':['Trial request','We received your trial request','View your trial'],
  'trial-decision':['Trial update','Your trial status has changed','View your trial'],
};
function layout({base,tag,title,preview,body,footer}) {
  const site=escape(new URL('/',base).href);
  const support=escape(new URL('/contact',base).href);
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>'
    +'<body style="margin:0;background:#eee9ef;color:#231a25;font-family:Arial,sans-serif">'
    +'<div style="display:none;max-height:0;overflow:hidden;opacity:0">'+escape(preview)+'</div>'
    +'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#eee9ef"><tr><td align="center" style="padding:24px 10px">'
    +'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:592px;background:#ffffff;border:1px solid #ded4df;border-radius:18px">'
    +'<tr><td bgcolor="#211724" style="padding:24px 28px;border-bottom:4px solid #e88d63;border-radius:17px 17px 0 0">'
    +'<a href="'+site+'" style="color:#ffffff;text-decoration:none;font-size:21px;font-weight:bold">StreamHarbor <span style="color:#ffc29d">TV</span></a></td></tr>'
    +'<tr><td style="padding:30px 28px"><p style="margin:0 0 11px;color:#8a3b22;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase">'
    +escape(tag)+'</p><h1 style="margin:0 0 16px;font-size:31px;line-height:1.15;color:#231a25">'+escape(title)+'</h1>'+body+'</td></tr>'
    +'<tr><td bgcolor="#f9f5f9" style="padding:20px 28px;border-top:1px solid #ece4ed;border-radius:0 0 17px 17px;font-size:13px;line-height:1.6;color:#55495a">'
    +footer+'<a href="'+support+'" style="color:#73351f;text-decoration:underline">StreamHarbor TV support</a></td></tr>'
    +'</table></td></tr></table></body></html>';
}
export function otpMail({base,purpose,code,minutes}) {
  const [tag,title,description]=otpCopies[purpose];
  const subject=brand+': '+title;
  const text=description+'\n\nCode: '+code+'\n\nThis code expires in '+minutes+' minutes and can only be used once. Never share it. If you did not request it, ignore this email.\n\nSupport: '+new URL('/contact',base).href;
  const body='<p style="margin:0 0 20px;font-size:16px;line-height:1.6">'+escape(description)+'</p>'
    +'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#fff1e8" style="border:1px solid #f4d4c3;border-radius:12px">'
    +'<tr><td align="center" style="padding:18px 10px"><p style="margin:0 0 7px;color:#773a28;font-size:12px;font-weight:bold;text-transform:uppercase">Your verification code</p>'
    +'<p dir="ltr" style="margin:0;padding-left:.18em;color:#231a25;font:bold 36px monospace;letter-spacing:.18em">'+escape(code)+'</p></td></tr></table>'
    +'<p style="margin:17px 0 0;font-size:14px;line-height:1.6"><strong>Expires in '+escape(minutes)+' minutes.</strong> Use this code once and never share it.</p>';
  const footer='<p style="margin:0 0 8px">If you did not request a code, ignore this email.</p>';
  return {subject,text,html:layout({base,tag,title,preview:description,body,footer})};
}
export function queuedMail({base,key,subject,text}) {
  const type=key.split(':',1)[0];
  const [tag,title,cta]=Object.hasOwn(queuedCopies,type)?queuedCopies[type]:['Account update',subject,'View your account'];
  let url=new URL(type==='expiry'?'/plans':type.startsWith('trial-')?'/trial':'/account',base);
  const order=text.match(/https?:\/\/[^\s<]+/g)?.map(value=>{try { return new URL(value); } catch { return null; } })
    .find(link=>link?.origin===url.origin && link.pathname==='/order-confirmation');
  if (order && type==='receipt') url=order;
  const paragraphs=text.split('\n').filter(line=>line.trim() && !/^https?:\/\//i.test(line.trim()));
  const body=paragraphs.map(line=>'<p style="margin:0 0 12px;font-size:15px;line-height:1.6;overflow-wrap:anywhere">'+escape(line)+'</p>').join('')
    +'<table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:20px"><tr><td bgcolor="#8a3b22" style="border-radius:8px">'
    +'<a href="'+escape(url.href)+'" style="display:inline-block;padding:13px 21px;color:#ffffff;text-decoration:none;font-weight:bold">'+escape(cta)+'</a></td></tr></table>';
  return {subject,text,html:layout({base,tag,title,preview:paragraphs[0] || title,body,footer:''})};
}
