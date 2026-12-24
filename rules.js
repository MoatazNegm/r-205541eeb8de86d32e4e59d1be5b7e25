// Who may change the stage of a card, from which stage, on each way in. flow.js calls these five functions; TASK.md states
// the rules. Pure functions: no store, no clock, no request object.
import { STAGES, canonStage, TEXT } from './stages.js';

// A stored stage that is missing or blank counts as ST_OPEN.
const storedStage = (from) => canonStage(from) ?? 'ST_OPEN';

// May this user do what only the listed roles may? null = go on; else the 403 reply.
// r_admin and r_lead may always. A user without any role gets the noRole text, or goes on when there is none.
const roleRefusal = (who, allowed, text) => {
    if (who.roles.length === 0) return who.noRole ? { status: 403, error: who.noRole } : null;
    if (who.roles.some(r => r === 'r_admin' || r === 'r_lead' || allowed.includes(r))) return null;
    return { status: 403, ...text };
};

// A plain save. who = { roles, noRole }, from = the stored stage, to = the stage in the request as sent (undefined: none sent).
// null = go on; else { status, error, errorAr }.
export const saveRefusal = (who, from, to) => {
    const was = storedStage(from), next = canonStage(to);
    // No change, or a change that older checks answer.
    if (!STAGES.includes(next) || next === was || was === 'ST_VOID' || next === 'ST_VOID' || next === 'ST_OPEN') return null;
    return roleRefusal(who, [], TEXT.save(was, next));
};

// A create. to = the stage in the request as sent (undefined: none sent). null = go on; else { status, error, errorAr }.
export const createRefusal = (who, to) => {
    const st = canonStage(to);
    if (!STAGES.includes(st) || st === 'ST_OPEN') return null;
    return roleRefusal(who, [], TEXT.create(st));
};

const LINE_RULE = {
    roles: ['r_desk', 'r_front', 'r_check', 'r_buy', 'r_find', 'r_cash'],
    screens: ['v_desk', 'v_check', 'v_buy', 'v_find']
};
const STOCK_RULE = { roles: ['r_check', 'r_buy', 'r_find'], screens: ['v_check', 'v_buy', 'v_find'] };

// Actions limited by role: the roles listed, and the roles that one of the screens is shown to.
const ROLE_RULES = {
    a_pause: { roles: ['r_cash', 'r_desk', 'r_front'], screens: ['v_cash'] },
    a_hub_all: { roles: ['r_store', 'r_shelf', 'r_find', 'r_haul'], screens: ['v_store'] },
    a_hand_over: { roles: ['r_carry', 'r_store'], screens: ['v_carry', 'v_store'] },
    a_file_paper: { roles: ['r_file'], screens: ['v_file'] },
    a_sheet: STOCK_RULE,
    a_take_stock: STOCK_RULE,
    a_part_add: LINE_RULE,
    a_part_edit: LINE_RULE,
    a_part_drop: LINE_RULE,
    a_line_qty: LINE_RULE,
    a_line_type: LINE_RULE
};

// The stages in which a card is being checked.
const CHECK_STAGES = ['ST_OPEN', 'ST_CHECK', 'ST_FLAG'];
// The words of the trail entry that the end of a check writes.
const ENDED_WORDS = 'Check ended and sent on';

// Old or imported data: anything may stand where a list or an entry is expected.
const isRecord = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const records = (x) => Array.isArray(x) ? x.filter(isRecord) : [];
// A time as a number; NaN when it is not a readable time.
const timeOf = (v) => typeof v === 'string' ? Date.parse(v) : NaN;

// Is the check of the card open: never ended, or the card was back in a check stage after the end?
const checkOpen = (card) => {
    if (!isRecord(card)) return false;
    const trail = records(card.trail);
    const lastEnded = trail.findLastIndex(e => e.words === ENDED_WORDS);
    const lastCheck = trail.findLastIndex(e => CHECK_STAGES.includes(canonStage(e.stage)));
    // The order in the list decides, because two entries can carry the same time.
    if (lastEnded >= 0) return lastCheck > lastEnded;
    const endedAt = card.checkEndedAt;
    if (endedAt === undefined || endedAt === null || endedAt === '') return true;
    // Ended, but the trail does not say where: compare the times. A time that cannot be read compares as false.
    return lastCheck >= 0 && timeOf(trail[lastCheck].when) > timeOf(endedAt);
};

// Does a part of the card still wait for the end of the check, so that the buyers do not see it yet?
const partWaits = (card) => records(card.lines).some(l => l.type !== 'service' &&
    records(l.parts).some(p => p.origin === 'P_BUY' && p.phase === 'P_NEW'));

// Actions limited by the stage of the card, for every role: is the action possible from this stage?
const STATE_RULES = {
    // The server can move a card on before its check is ended, so for the later stages the card is asked too.
    a_end_check: (from, payload, card) => {
        if (CHECK_STAGES.includes(from)) return true;
        if (['ST_CONTRACT', 'ST_SOURCE', 'ST_QUEUE'].includes(from)) return checkOpen(card);
        return from === 'ST_HUB' && checkOpen(card) && partWaits(card);
    },
    a_start: (from) => ['ST_QUEUE', 'ST_MAKE'].includes(from),
    a_finish: (from) => ['ST_MAKE', 'ST_MADE'].includes(from),
    a_hub_all: (from) => ['ST_MADE', 'ST_HUB'].includes(from),
    a_hand_over: (from) => !['ST_PAUSE', 'ST_VOID'].includes(from),
    // Only a hold has a state rule; a release has none.
    a_pause: (from, payload) => !payload?.hold || from !== 'ST_VOID'
};

// The listed roles of a rule, and every role an admin has shown one of its screens to.
const allowedRoles = (rule, views) => [
    ...rule.roles,
    ...rule.screens.flatMap(s => Array.isArray(views?.[s]) ? views[s].filter(r => typeof r === 'string') : [])
];

// A named action. who = { roles, noRole, views }, payload = the action's payload as sent, from = the stored stage.
// card = the stored card; other callers may leave it out. null = go on; else { status, error, errorAr }.
export const actionRefusal = (who, action, payload, from, card) => {
    if (Object.hasOwn(ROLE_RULES, action)) {
        const r = roleRefusal(who, allowedRoles(ROLE_RULES[action], who.views), TEXT.role(action));
        if (r) return r;
    }
    const was = storedStage(from);
    if (Object.hasOwn(STATE_RULES, action) && !STATE_RULES[action](was, payload, card)) return { status: 400, ...TEXT.state(action, was) };
    return null;
};

// The automatic move to ST_CONTRACT after a sheet was filed: may it leave this stage?
export const sheetMayMove = (from) => !['ST_PAUSE', 'ST_VOID', 'ST_DONE'].includes(storedStage(from));

// The two fields only the server writes. stored = the stored card (null on a create), next = the card about to be stored.
// Changes and returns next.
export const keepOwnFields = (stored, next) => {
    for (const field of ['stageBeforePause', 'flagReleaseMark']) {
        if (stored && Object.hasOwn(stored, field)) next[field] = stored[field];
        else delete next[field];
    }
    return next;
};
