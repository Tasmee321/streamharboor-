const modes="'stripe','support-invoice'";
const accountSize=30;
const reportSize=40;
const staffSections=['Overview','Orders','Trials','Invoices','Support'];
const ownerSections=['Reviews','Plans','Site Content','Coupons','Accounts','Settings','Integrations','Email','Audit'];
const orderForUser='o.user_id=u.id AND o.mode IN ('+modes+')';
const activeForUser=orderForUser+" AND o.status='active' AND o.expires_at>input.now";
const waitingForUser=orderForUser+" AND o.status='paid'";
const accountFilters={
  all:'1=1',
  empty:'t.user_id IS NULL AND NOT EXISTS (SELECT 1 FROM orders o WHERE '+orderForUser+') AND NOT EXISTS (SELECT 1 FROM invoice_requests i WHERE i.user_id=u.id)',
  'active-pass':'EXISTS (SELECT 1 FROM orders o WHERE '+activeForUser+')',
  'awaiting-pass':'EXISTS (SELECT 1 FROM orders o WHERE '+waitingForUser+')',
  'active-trial':"t.status='active' AND t.expires_at>input.now",
  'pending-trial':"t.status='pending'",
  'ended-trial':"t.status='active' AND t.expires_at<=input.now",
};
const effectiveTrial="CASE WHEN t.status='active' AND t.expires_at<=input.now THEN 'expired' ELSE t.status END";
const accountColumns="u.id,u.name,u.email,u.role,u.created_at,c.reference,"+effectiveTrial+" AS trial_status,t.expires_at AS trial_expires_at,"
  +'(SELECT count(*) FROM orders o WHERE '+orderForUser+') AS order_count,'
  +'(SELECT count(*) FROM orders o WHERE '+activeForUser+') AS active_passes,'
  +'(SELECT count(*) FROM orders o WHERE '+waitingForUser+') AS awaiting_passes';
const accountFrom=' FROM users u JOIN customer_references c ON c.user_id=u.id LEFT JOIN trials t ON t.user_id=u.id CROSS JOIN input';
const presentAccount='NOT EXISTS(SELECT 1 FROM archived_customers a WHERE a.user_id=u.id)';

export function createAdminData({db,chat,storeSettings,budget,smtp,notifications,notificationEvents,secureDelivery,trialDevices,requireOk}) {
  async function summary(now) {
    const [counts,orderActivity]=await Promise.all([
      db.prepare(`SELECT (SELECT count(*) FROM users u WHERE role='customer' AND ${presentAccount}) AS customers,
        count(CASE WHEN status='paid' AND NOT EXISTS(SELECT 1 FROM archived_customers a WHERE a.user_id=orders.user_id) THEN 1 END) AS waiting,
        count(CASE WHEN status='active' AND expires_at>? AND NOT EXISTS(SELECT 1 FROM archived_customers a WHERE a.user_id=orders.user_id) THEN 1 END) AS active,
        coalesce(sum(CASE WHEN status IN ('paid','active') THEN amount ELSE 0 END),0) AS collected,
        (SELECT count(*) FROM trials WHERE status='pending') AS pendingTrials,
        (SELECT count(*) FROM trials WHERE status='active' AND expires_at>?) AS activeTrials,
        (SELECT count(*) FROM messages) AS chatRecords,
        (SELECT count(*) FROM invoice_requests WHERE status='requested') AS openInvoices,
        (SELECT count(*) FROM messages m WHERE m.sender='visitor'
          AND m.id IN (SELECT max(id) FROM messages WHERE name!='StreamHarbor Assistant' OR sender='visitor' GROUP BY coalesce(user_id,guest_id))
          AND NOT EXISTS(SELECT 1 FROM assistant_reply_state r WHERE r.source_id=m.id AND r.resolution='solved')) AS openChats
        FROM orders WHERE mode IN (`+modes+')').get(now,now),
      db.prepare(`SELECT substr(created_at,1,10) AS day,count(*) AS total FROM orders
        WHERE mode IN (`+modes+`) AND created_at>=datetime(?,'start of day','-13 days') GROUP BY day ORDER BY day`).all(now),
    ]);
    const {pendingTrials,activeTrials,chatRecords,openInvoices,openChats,...stats}=counts;
    return {stats,overview:{pendingTrials,activeTrials,chatRecords,openInvoices,openChats,orderActivity}};
  }
  async function accounts(now,{search='',filter='all',page=1}={}) {
    const list=await db.prepare('WITH input(now,search) AS (VALUES (?,?)) SELECT '+accountColumns+accountFrom
      +' WHERE '+presentAccount+' AND '+(filter==='all'?'':"u.role='customer' AND ")+accountFilters[filter]+` AND (input.search='' OR instr(lower(u.name),input.search)>0
        OR instr(lower(u.email),input.search)>0 OR input.search=lower(c.reference))
        ORDER BY u.rowid DESC LIMIT ? OFFSET ?`).all(now,search.toLowerCase(),accountSize+1,(page-1)*accountSize);
    return {users:list.slice(0,accountSize),accountPage:{page,size:accountSize,more:list.length>accountSize}};
  }
  async function customer(id) {
    const now=new Date().toISOString();
    const account=await db.prepare('WITH input(now) AS (VALUES (?)) SELECT '+accountColumns+accountFrom+' WHERE u.id=? AND '+presentAccount).get(now,id);
    requireOk(account,404,'Account not found.');
    const [orders,trial,invoices,chatRecords,notes,mail,plans,settings]=await Promise.all([
      db.prepare(`SELECT o.id,r.reference,o.plan_name,o.status,o.amount,o.created_at,o.expires_at,
        CASE WHEN o.mode='support-invoice' THEN o.payment_ref END AS invoice_reference FROM orders o
        JOIN order_references r ON r.order_id=o.id WHERE o.user_id=? AND o.mode IN (`+modes+') ORDER BY o.rowid DESC LIMIT 50').all(id),
      db.prepare(`SELECT t.status,t.device,t.country,t.expires_at,t.created_at,p.plan_name FROM trials t
        LEFT JOIN trial_plans p ON p.user_id=t.user_id WHERE t.user_id=?`).get(id),
      db.prepare(`SELECT i.id,i.status,i.plan_name,i.amount,i.created_at,r.reference AS order_reference FROM invoice_requests i
        LEFT JOIN orders o ON o.mode='support-invoice' AND o.user_id=i.user_id AND o.payment_ref=i.id
        LEFT JOIN order_references r ON r.order_id=o.id WHERE i.user_id=? ORDER BY i.rowid DESC LIMIT 25`).all(id),
      db.prepare('SELECT count(*) AS total FROM messages WHERE user_id=?').get(id),
      db.prepare('SELECT note,updated_at FROM customer_notes WHERE user_id=?').get(id),
      db.prepare('SELECT subject,status,attempts,created_at FROM mail WHERE recipient=? ORDER BY id DESC LIMIT 25').all(account.email),
      account.role==='customer'?db.prepare('SELECT id,name,amount,months FROM plans WHERE enabled=1 ORDER BY months').all():[],
      account.role==='customer'?storeSettings():null,
    ]);
    return {account,orders:orders.map(order=>({...order,status:order.status==='active' && (!order.expires_at || order.expires_at<=now)?'expired':order.status})),
      trial:trial?{...trial,status:account.trial_status}:null,invoices,chatRecords:chatRecords.total,
      notes:notes || null,mail,plans,regions:settings?.regions || [],trialHours:settings?.trialHours,
      privateAccessConfigured:secureDelivery,emailConfigured:Boolean(smtp),trialDevices};
  }
  async function read(user,url) {
    const owner=user.role==='owner';
    const section=url.searchParams.get('section');
    const allowed=owner?[...staffSections,...ownerSections]:staffSections;
    requireOk(!section || allowed.includes(section),owner?400:403,'This admin section is unavailable.');
    const lookup=(url.searchParams.get('reference') || '').trim(), reference=lookup.toUpperCase();
    requireOk(lookup.length<=36,400,'Enter a reference up to 36 characters.');
    const requested=section?[section]:allowed;
    const now=new Date().toISOString();
    const pageable=['Orders','Invoices','Trials'].includes(section);
    const page=pageable?Number(url.searchParams.get('page') || 1):1;
    requireOk(Number.isSafeInteger(page) && page>=1 && page<=100000,400,'Choose a valid page.');
    const limit=pageable?reportSize+1:100, offset=pageable?(page-1)*reportSize:0;
    const rows=(key,records)=>pageable?{[key]:records.slice(0,reportSize),recordPage:{page,size:reportSize,more:records.length>reportSize}}:{[key]:records};
    const assign=async tab=>{
      switch(tab) {
        case 'Overview':return summary(now);
        case 'Orders':return rows('orders',await db.prepare(`SELECT o.id,o.user_id,r.reference,o.plan_name,o.months,o.amount,o.status,o.created_at,o.expires_at,o.mode,
          CASE WHEN o.status='active' AND o.expires_at<=? THEN 'expired' ELSE o.status END AS effective_status,
          u.email,u.name,c.reference AS customer_reference,i.id AS invoice_reference,coalesce(d.code,i.coupon) AS coupon,
          EXISTS(SELECT 1 FROM archived_customers a WHERE a.user_id=o.user_id) AS customer_removed
          FROM orders o JOIN users u ON u.id=o.user_id JOIN order_references r ON r.order_id=o.id
          JOIN customer_references c ON c.user_id=u.id LEFT JOIN order_discounts d ON d.order_id=o.id
          LEFT JOIN invoice_requests i ON o.mode='support-invoice' AND o.payment_ref=i.id
          WHERE o.mode IN (`+modes+`) `+(lookup?`AND (o.id IN (?,(SELECT order_id FROM order_references WHERE reference=?))
            OR (o.mode='support-invoice' AND o.payment_ref=?) OR o.user_id=(SELECT user_id FROM customer_references WHERE reference=?))`:'')
          +' ORDER BY o.rowid DESC LIMIT ? OFFSET ?').all(now,...(lookup?[lookup,reference,reference,reference]:[]),limit,offset));
        case 'Invoices':return rows('invoices',await db.prepare(`SELECT i.*,u.name,u.email,o.id AS order_id,r.reference AS order_reference
          FROM invoice_requests i JOIN users u ON u.id=i.user_id
          LEFT JOIN orders o ON o.mode='support-invoice' AND o.payment_ref=i.id
          LEFT JOIN order_references r ON r.order_id=o.id `+(lookup?`WHERE i.id=? OR r.reference=? OR o.id=?
            OR i.user_id=(SELECT user_id FROM customer_references WHERE reference=?)`:'')+' ORDER BY i.rowid DESC LIMIT ? OFFSET ?')
          .all(...(lookup?[reference,reference,lookup,reference]:[]),limit,offset));
        case 'Trials': {
          const [settings,trials]=await Promise.all([storeSettings(),db.prepare(`SELECT t.user_id,
            CASE WHEN t.status='active' AND t.expires_at<=? THEN 'expired' ELSE t.status END AS status,
            t.device,t.country,t.expires_at,t.created_at,u.name,u.email,p.plan_name
            FROM trials t JOIN users u ON u.id=t.user_id LEFT JOIN trial_plans p ON p.user_id=t.user_id
            ORDER BY t.rowid DESC LIMIT ? OFFSET ?`).all(now,limit,offset)]);
          return {...rows('trials',trials),trialHours:settings.trialHours};
        }
        case 'Support':return {threads:await chat.threads()};
        case 'Plans':return {plans:await db.prepare('SELECT * FROM plans ORDER BY months').all()};
        case 'Settings':case 'Site Content':return {settings:await storeSettings()};
        case 'Coupons':return {coupons:await db.prepare(`SELECT coupons.*, (SELECT count(*) FROM order_discounts d JOIN orders o ON o.id=d.order_id
          WHERE d.code=coupons.code AND o.status IN ('paid','active','refunded')) AS redeemed FROM coupons ORDER BY rowid DESC LIMIT 200`).all()};
        case 'Accounts': {
          const search=(url.searchParams.get('q') || '').trim(), filter=url.searchParams.get('filter') || 'all';
          const page=Number(url.searchParams.get('page') || 1);
          requireOk(search.length<=100 && Number.isSafeInteger(page) && page>=1 && page<=100000 && Object.hasOwn(accountFilters,filter),400,'Choose a valid account filter.');
          return accounts(now,{search,filter,page});
        }
        case 'Audit':return {audit:await db.prepare('SELECT actor,action,subject,created_at FROM audit ORDER BY id DESC LIMIT 100').all()};
        case 'Email': {
          const [emailUsage,mail,notificationSettings]=await Promise.all([budget.status(),db.prepare(`SELECT recipient,subject,status,attempts,created_at FROM mail
            WHERE NOT EXISTS (SELECT 1 FROM orders WHERE orders.mode NOT IN (`+modes+`)
              AND substr(mail.message_key,instr(mail.message_key,':')+1)=orders.id) ORDER BY id DESC LIMIT 100`).all(),notifications.settings()]);
          return {emailUsage:{...emailUsage,configured:Boolean(smtp)},mail,notificationSettings,notificationEvents};
        }
        default:return {};
      }
    };
    const slices=await Promise.all(requested.map(assign));
    return Object.assign(section?{user}:{user,settings:null,emailUsage:null,plans:[],coupons:[],users:[],audit:[],mail:[]},...slices);
  }
  return {read,customer};
}
