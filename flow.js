// The three ways in: create, save, act. Reduced from the server; it is complete for this slice. Do not change this file.
import { STAGES, canonStage } from './stages.js';
import { saveRefusal, createRefusal, actionRefusal, sheetMayMove, keepOwnFields } from './rules.js';
import { lineRefusal, lockRefusal, olderGate, whoOf, automaticStep, isDelivered, isPaid, note, CHECK_STAGES } from './standins.js';

const no = (status, error, errorAr) => ({ status, body: errorAr ? { error, errorAr } : { error } });
const asReply = (r) => no(r.status, r.error, r.errorAr);
const copy = (x) => JSON.parse(JSON.stringify(x));
const EMPTY = (v) => v === undefined || v === null || v === '';

// POST /cards
export const create = (store, user, body) => {
    const who = whoOf(store, user);
    { const l = lineRefusal(store, who); if (l) return no(403, l); }
    { const st = EMPTY(body.stage) ? 'ST_OPEN' : canonStage(body.stage); if (STAGES.includes(st)) { const k = lockRefusal(who, { stage: st }); if (k) return no(403, k); } }
    { const r = createRefusal(who, body.stage); if (r) return asReply(r); }                                       // hook 1
    let next = { ...copy(body), id: body.id || `c${store.cards.length + 1}`, lines: copy(body.lines || []) };
    keepOwnFields(null, next);                                                                                    // hook 2
    if (!EMPTY(body.stage)) {
        const st = canonStage(body.stage);
        if (!STAGES.includes(st)) return no(400, `Refused: "${body.stage}" is not a stage.`);
        next.stage = st;
    } else next.stage = 'ST_OPEN';
    note(next, 'Card recorded', 'ST_OPEN');
    next = automaticStep(next);
    store.cards.push(next);
    return { status: 201, body: copy(next) };
};

// PUT /cards/:id
export const save = (store, user, id, body) => {
    const i = store.cards.findIndex(c => c.id === id);
    if (i < 0) return no(404, 'Card not found');
    const who = whoOf(store, user), old = store.cards[i];
    { const r = saveRefusal(who, old.stage, body.stage); if (r) return asReply(r); }                              // hook 3
    if (body.lines !== undefined) {
        const l = lineRefusal(store, who); if (l) return no(403, l);
        const k = lockRefusal(who, old); if (k) return no(403, k);
    }
    let next = { ...copy(old), ...copy(body), id };
    keepOwnFields(old, next);                                                                                     // hook 4
    if (body.stage !== undefined) {
        const was = canonStage(old.stage) || old.stage, to = canonStage(body.stage);
        if (was !== to) {
            if (was === 'ST_VOID') return no(400, 'Refused: a void card stays void.');
            if (to === 'ST_VOID') return no(400, 'Refused: a save cannot set ST_VOID; use a_void.');
            if (!STAGES.includes(to)) return no(400, `Refused: "${body.stage}" is not a stage.`);
            if (to === 'ST_OPEN') { const g = olderGate(who, 'a_reopen'); if (g) return no(403, g); if (was === 'ST_DONE') return no(400, 'Refused: a done card is not reopened.'); }
            next.stage = to;
        } else next.stage = old.stage;
    }
    note(next, 'Card changed');
    next = automaticStep(next);
    store.cards[i] = next;
    return { status: 200, body: copy(next) };
};

// Nothing has to be bought through a tender: every line is a service without one, or comes from stock.
const tenderFree = (c) => c.lines.some(l => l.type === 'service') && c.lines.every(l => l.type === 'service' ? !l.tender : l.arrived);

const steps = {
    a_accept: (c, p) => { c.lines.forEach(l => { if (l.id === p.line) l.accepted = true; }); if (c.stage === 'ST_OPEN') c.stage = 'ST_CHECK'; },
    a_end_check: (c) => { if (c.lines.some(l => !l.accepted)) throw new Error('All lines must be accepted.');
        c.lines.forEach(l => { l.sent = true; }); // from now on the buyers see the line
        c.stage = tenderFree(c) ? 'ST_CONTRACT' : 'ST_SOURCE'; c.checkEndedAt = new Date().toISOString(); note(c, 'Check ended and sent on'); },
    a_reopen: (c) => { if (['ST_OPEN', 'ST_DONE'].includes(c.stage)) throw new Error('Refused: not possible now.'); c.stage = 'ST_OPEN'; c.lines.forEach(l => { l.accepted = false; }); delete c.checkEndedAt; note(c, 'Back to open'); },
    a_void: (c) => { if (c.stage === 'ST_VOID') throw new Error('Refused: already void.'); if (!c.checkEndedAt && CHECK_STAGES.includes(c.stage)) c.checkEndedAt = new Date().toISOString(); c.stage = 'ST_VOID'; },
    a_pause: (c, p) => {
        if (p.hold) { if (c.stage !== 'ST_PAUSE') c.stageBeforePause = c.stage; c.stage = 'ST_PAUSE'; }
        else { if (c.stage === 'ST_PAUSE') c.stage = c.stageBeforePause || 'ST_OPEN'; delete c.stageBeforePause; }
    },
    a_unflag: (c) => { if (c.stage !== 'ST_FLAG') throw new Error('The card has no flag.'); c.stage = 'ST_SOURCE'; c.flagReleaseMark = String(c.flagLevel); },
    a_sheet: (c, p) => { c.sheets = [...(c.sheets || []), p.file]; if (tenderFree(c) && sheetMayMove(c.stage)) c.stage = 'ST_CONTRACT'; }, // hook 5
    a_take_stock: (c, p) => { c.lines.forEach(l => { if (l.id === p.line) l.fromStock = p.qty; }); if (c.stage === 'ST_OPEN') c.stage = 'ST_CHECK'; },
    a_part_add: (c, p) => { c.lines.forEach(l => { if (l.id === p.line) l.parts = [...(l.parts || []), p.part]; }); },
    a_part_edit: (c, p) => { c.lines.forEach(l => { if (l.id === p.line) { l.note = p.note; if (p.tender !== undefined) l.tender = p.tender; } });
        if (p.flagLevel !== undefined) c.flagLevel = p.flagLevel; // the new cost, as the server works it out
        if (p.tender === true && c.stage === 'ST_CONTRACT' && c.lines.some(l => l.type !== 'service')) c.stage = 'ST_SOURCE'; },
    a_part_drop: (c, p) => { c.lines.forEach(l => { if (l.id === p.line) l.parts = []; }); },
    a_line_qty: (c, p) => { c.lines.forEach(l => { if (l.id === p.line) l.qty = p.qty; }); },
    a_line_type: (c, p) => { c.lines.forEach(l => { if (l.id === p.line) l.type = p.type; }); if (c.stage === 'ST_OPEN') c.stage = 'ST_CHECK'; },
    a_start: (c) => { c.stage = 'ST_MAKE'; },
    a_finish: (c) => { c.stage = 'ST_MADE'; },
    a_hub_all: (c) => { c.stage = 'ST_HUB'; },
    a_bill: (c) => { if (!['ST_SENT', 'ST_HANDED', 'ST_PAPER', 'ST_DONE'].includes(c.stage)) c.stage = 'ST_BILLED'; },
    a_send: (c) => { c.stage = 'ST_SENT'; },
    a_hand_over: (c) => { c.lines.forEach(l => { l.handed = l.qty; }); c.stage = isPaid(c) ? (c.paper ? 'ST_DONE' : 'ST_PAPER') : 'ST_HANDED'; },
    a_file_paper: (c, p) => { c.paper = p.file; if (isDelivered(c) && isPaid(c)) c.stage = 'ST_DONE'; },
    a_pay: (c, p) => { c.paid = (c.paid || 0) + p.amount; if (isPaid(c) && isDelivered(c)) c.stage = c.paper ? 'ST_DONE' : 'ST_PAPER'; },
    a_note: (c, p) => { c.note = p.text; }
};
const COMBINED = { a_keeper_hand_over: ['a_send', 'a_hand_over'] }; // one action that runs two steps; the steps are not checked again
const LOCKED_LINE_ACTIONS = ['a_part_add', 'a_part_edit', 'a_part_drop', 'a_line_qty', 'a_line_type'];

// POST /cards/:id/act { action, payload }
export const act = (store, user, id, action, payload = {}) => {
    const i = store.cards.findIndex(c => c.id === id);
    if (i < 0) return no(404, 'Card not found');
    const who = whoOf(store, user);
    let next = copy(store.cards[i]);
    try {
        { const g = olderGate(who, action); if (g) return no(403, g); }
        { const r = actionRefusal(who, action, payload, next.stage, next); if (r) return asReply(r); }            // hook 6
        if (LOCKED_LINE_ACTIONS.includes(action)) { const k = lockRefusal(who, next); if (k) return no(403, k); }
        for (const s of (COMBINED[action] || [action])) {
            if (!Object.hasOwn(steps, s)) throw new Error(`Unknown action ${s}`);
            steps[s](next, payload);
            if (s !== 'a_end_check' && s !== 'a_reopen') note(next, s);
        }
        next = automaticStep(next);
        store.cards[i] = next;
        return { status: 200, body: copy(next) };
    } catch (e) { return no(400, e.message); }
};
