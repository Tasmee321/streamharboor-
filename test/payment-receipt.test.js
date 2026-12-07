import assert from 'node:assert/strict';
import test from 'node:test';
import { paymentReceiptData } from '../public/payment-receipt.js';

const order={
  id:'ef10ea54-8003-4c65-b400-690223f480a8',
  reference:'SH-ORD-1234ABCDEF567890',
  invoice_reference:'INV-ABCDEF123456',
  plan_name:'Monthly',
  months:1,
  status:'paid',
  amount:1299,
  paid_at:'2026-12-07T22:15:00.000Z',
  setup_note:'Private sample setup instructions',
  access_url:'https://player.example.test/private',
};

test('a payment receipt projects only the recorded amount, time, pass and billing references',()=>{
  const expected={
    reference:order.reference,invoiceReference:order.invoice_reference,planName:'Monthly',
    months:1,amount:1299,paidAt:order.paid_at,
  };
  for(const state of ['paid','active','expired']) {
    assert.deepEqual(paymentReceiptData({...order,status:state}),expected);
  }
  assert.deepEqual(paymentReceiptData({...order,invoice_reference:null,paid_at:'2026-12-07 22:15:00'}),{...expected,invoiceReference:''});
});

test('unpaid, refunded, or incomplete records never offer a payment receipt',()=>{
  for(const state of ['pending','failed','refunded','requested','closed']) {
    assert.equal(paymentReceiptData({...order,status:state}),null);
  }
  for(const invalid of [
    {paid_at:null},{paid_at:'not a date'},{paid_at:'2026-02-30T03:00:00.000Z'},
    {paid_at:'2026-12-07'},{amount:0},{amount:12.99},{amount:'1299'},
    {reference:'',id:''},{plan_name:''},{months:0},
  ]) assert.equal(paymentReceiptData({...order,...invalid}),null);
  assert.equal(paymentReceiptData(null),null);
});
