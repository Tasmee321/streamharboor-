const settingKeys="'storefront','supportEmail','whatsappEnabled','whatsappNumber','invoiceEnabled','trialEnabled','trialHours','regionCodes'";
const planFields=['id','name','months','amount','connections','enabled'];
const reviewFields=['display_name','rating','body','state','published_at'];
const hasChange=fields=>fields.map(field=>'OLD.'+field+' IS NOT NEW.'+field).join(' OR ');

function trigger(name,table,event,when,topic) {
  return 'CREATE TRIGGER IF NOT EXISTS public_revision_'+name+' AFTER '+event+' ON '+table+' WHEN '+when+' BEGIN\n'
    +'  INSERT INTO public_content_revisions(topic) VALUES ('+topic+')\n'
    +'    ON CONFLICT(topic) DO UPDATE SET updated_at=excluded.updated_at;\nEND;\n';
}

export const contentRevisionsSchema=
  "CREATE TABLE IF NOT EXISTS public_content_revisions(topic TEXT PRIMARY KEY,updated_at TEXT NOT NULL"
  +" DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));\n"
  +trigger('plan_insert','plans','INSERT','NEW.enabled=1',"'plans'")
  +trigger('plan_update','plans','UPDATE','(OLD.enabled=1 OR NEW.enabled=1) AND ('+hasChange(planFields)+')',"'plans'")
  +trigger('plan_delete','plans','DELETE','OLD.enabled=1',"'plans'")
  +trigger('setting_insert','store_settings','INSERT','NEW.key IN ('+settingKeys+')','NEW.key')
  +trigger('setting_update','store_settings','UPDATE OF value','NEW.key IN ('+settingKeys+') AND OLD.value IS NOT NEW.value','NEW.key')
  +trigger('setting_delete','store_settings','DELETE','OLD.key IN ('+settingKeys+')','OLD.key')
  +trigger('review_insert','customer_reviews','INSERT',"NEW.state='published'","'reviews'")
  +trigger('review_update','customer_reviews','UPDATE',"(OLD.state='published' OR NEW.state='published') AND ("+hasChange(reviewFields)+')',"'reviews'")
  +trigger('review_delete','customer_reviews','DELETE',"OLD.state='published'","'reviews'");
