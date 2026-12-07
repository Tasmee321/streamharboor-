const recordedStates=new Set(['paid','active','expired']);

export function paymentReceiptData(order) {
  if(!recordedStates.has(order?.status) || !Number.isSafeInteger(order.amount) || order.amount<=0 ||
    !Number.isInteger(order.months) || order.months<1 || typeof order.paid_at!=='string' ||
    typeof order.plan_name!=='string' || !order.plan_name.trim()) return null;
  const reference=order.reference || order.id;
  if(typeof reference!=='string' || !reference.trim()) return null;
  const timestamp=order.paid_at.trim().replace(
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/,'$1T$2Z'
  );
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(timestamp)) return null;
  const paidAt=new Date(timestamp);
  if(!Number.isFinite(paidAt.getTime())) return null;
  const paidAtIso=paidAt.toISOString();
  if(paidAtIso.slice(0,19)!==timestamp.slice(0,19)) return null;
  return {
    reference,
    invoiceReference:typeof order.invoice_reference==='string'?order.invoice_reference:'',
    planName:order.plan_name,
    months:order.months,
    amount:order.amount,
    paidAt:paidAtIso,
  };
}
