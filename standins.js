// Stand-ins for the parts of the server outside this slice (see contracts/around.md). Do not change this file.
import { canonStage } from './stages.js';

const ALL = (roles) => roles.includes('r_admin') || roles.includes('r_lead');
const LINE_ROLES = ['r_desk', 'r_front', 'r_check', 'r_buy', 'r_find', 'r_cash'];
const REOPEN_ROLES = ['r_desk', 'r_check', 'r_front', 'r_cash'];
const OLDER = {
    a_accept: ['r_check'], a_end_check: ['r_check'], a_reopen: REOPEN_ROLES, a_void: REOPEN_ROLES, a_unflag: [],
    a_start: ['r_make'], a_finish: ['r_make'], a_bill: ['r_cash'], a_pay: ['r_cash'], a_send: ['r_store'], a_keeper_hand_over: ['r_store']
};

// store = { users: { name: [roles] }, views: { view: [roles] }, cards: [] }
export const whoOf = (store, user) => {
    const listed = Object.hasOwn(store.users, user), roles = listed ? store.users[user] : [];
    return { roles, noRole: listed && roles.length === 0 ? `Refused: your user ${user} has no role assigned, so it may not do this. Nothing was changed.` : null, views: store.views };
};
export const olderGate = (who, action) => {
    if (!Object.hasOwn(OLDER, action)) return null;
    if (who.roles.length === 0) return who.noRole;
    return ALL(who.roles) || who.roles.some(r => OLDER[action].includes(r)) ? null : `refused: no permission for ${action}`;
};
export const lineRefusal = (store, who) => {
    if (who.roles.length === 0) return who.noRole;
    const mapped = (store.views && Array.isArray(store.views.v_desk)) ? store.views.v_desk : [];
    return ALL(who.roles) || who.roles.some(r => LINE_ROLES.includes(r) || mapped.includes(r)) ? null : 'Refused: your role may not write lines.';
};
export const lockRefusal = (who, card) => {
    if (who.roles.length === 0 || !who.roles.every(r => r === 'r_desk' || r === 'r_front')) return null;
    return ['ST_OPEN', 'ST_FLAG', 'ST_PAUSE', 'ST_VOID'].includes(String(card.stage)) ? null : 'This card is locked.';
};
export const isPaid = (c) => (c.paid || 0) >= (c.price || 0);
export const isDelivered = (c) => c.lines.length > 0 && c.lines.every(l => (l.handed || 0) >= l.qty);
export const CHECK_STAGES = ['ST_OPEN', 'ST_CHECK', 'ST_FLAG'];
// Every step writes one entry at the end of the card's trail: when, what, and the stage the card has after it.
export const note = (c, words, stage = c.stage) => { c.trail = [...(Array.isArray(c.trail) ? c.trail : []), { when: new Date().toISOString(), words, stage }]; };
// The automatic moves the server makes itself after every create, save and action, whatever the role.
export const automaticStep = (c) => {
    const st = canonStage(c.stage), to = (stage) => { c.stage = stage; note(c, `Moved from ${st} to ${stage}`); };
    if (['ST_VOID', 'ST_PAUSE'].includes(st)) return c;
    if ((c.flagLevel || 0) > 0 && c.flagReleaseMark !== String(c.flagLevel)) { if (['ST_OPEN', 'ST_CHECK', 'ST_SOURCE', 'ST_CONTRACT'].includes(st)) to('ST_FLAG'); return c; }
    if (st === 'ST_FLAG') to(c.lines.some(l => l.sent || l.tender) ? 'ST_SOURCE' : c.lines.some(l => l.accepted) ? 'ST_CHECK' : 'ST_OPEN');
    else if (st === 'ST_OPEN' && c.lines.some(l => l.accepted)) to('ST_CHECK');
    if (c.stage !== 'ST_SOURCE' || !c.lines.length) return c;
    const goods = c.lines.filter(l => l.type !== 'service'); // services never hold a card up
    if (!goods.length) to('ST_CONTRACT');
    else if (goods.every(l => l.arrived)) to(goods.some(l => l.type === 'build') ? 'ST_QUEUE' : 'ST_HUB');
    return c;
};
