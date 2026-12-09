import { randomBytes } from 'node:crypto';

// Synthetic communications only; no production chat, accounts, links or attachments.
const id = () => randomBytes(16).toString('hex');
const fail = (status,error) => ({status,error});
const validKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));
function text(value, limit, multiline = false) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const controls = multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/;
  if (!trimmed || trimmed.length > limit || controls.test(trimmed)) return '';
  return trimmed;
}

export function createDemoCommunications({now=Date.now}={}) {
  let notices = [], messages = [];
  const rate = new WeakMap();
  let globalWindow = now(), globalWrites = 0;
  const snapshot = kind => kind === 'notices' ? {notices:notices.slice()} : {messages:messages.slice()};
  function mutate(kind,session,body) {
    if (!['notices','chat'].includes(kind)) return fail(404,'not_found');
    const admin = session.role === 'admin';
    if (kind === 'notices' && !admin) return fail(403,'forbidden');
    const operation = body?.operation;
    if (operation === 'delete') {
      if (!admin) return fail(403,'forbidden');
      if (!validKeys(body,['operation','id']) || typeof body.id !== 'string' ||
          !/^[a-f0-9]{32}$/.test(body.id)) return fail(400,'invalid_message');
      const list = kind === 'notices' ? notices : messages;
      if (!list.some(item => item.id === body.id)) return fail(404,'message_not_found');
      if (kind === 'notices') notices = notices.filter(item => item.id !== body.id);
      else messages = messages.filter(item => item.id !== body.id);
      return {status:200,...snapshot(kind)};
    }
    const keys = kind === 'notices' ? ['operation','title','text'] : ['operation','text'];
    if (operation !== 'post' || !validKeys(body,keys)) return fail(400,'invalid_message');
    const message = text(body.text,400,true);
    const title = kind === 'notices' ? text(body.title,80) : '';
    if (!message || (kind === 'notices' && !title)) return fail(400,'invalid_message');
    const time = now();
    if (time - globalWindow >= 60000) { globalWindow=time;globalWrites=0; }
    const previous = rate.get(session) ?? -Infinity;
    if (time - previous < 2000 || globalWrites >= 60) return fail(429,'too_many_messages');
    if (kind === 'notices' && notices.length >= 20) return fail(409,'notice_capacity');
    rate.set(session,time);globalWrites++;
    const entry = Object.freeze({id:id(),text:message,createdAt:new Date(time).toISOString(),
      ...(kind === 'notices' ? {title} : {role:admin?'admin':'visitor'})});
    if (kind === 'notices') notices = [entry,...notices];
    else messages = [...messages,entry].slice(-100);
    return {status:200,...snapshot(kind)};
  }
  return Object.freeze({snapshot,mutate});
}
