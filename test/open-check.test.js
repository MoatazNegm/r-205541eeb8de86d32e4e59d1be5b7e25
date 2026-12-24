// A check that is still open can be ended, also after the server moved the card on. F = failed before the fix.
import assert from 'node:assert/strict';
import { save, act } from '../flow.js';
import { storeWith, card, line } from './helpers.js';

const ENDED = 'Check ended and sent on';
const WHEN = '2026-05-01T10:00:00.000Z';
const service = (o = {}) => line({ type: 'service', ...o });
const buyPart = (o = {}) => ({ origin: 'P_BUY', phase: 'P_NEW', ...o });
const waiting = (lineOver = {}, cardOver = {}) => card('ST_HUB', { lines: [line({ accepted: true, parts: [buyPart()], ...lineOver })], ...cardOver });
const ended = (stage) => [{ when: WHEN, words: ENDED, stage }];
const stored = (s) => s.cards[0];
const endedEntries = (c) => (c.trail || []).filter(e => e.words === ENDED);

const does = (s, user, action, payload, stage) => {
    const r = act(s, user, 'c1', action, payload);
    assert.equal(r.status, 200, `${user} ${action}: ${r.status} ${r.body.error}`);
    assert.equal(r.body.stage, stage, `${user} ${action}`);
};
const sheet = (s, stage) => does(s, 'check', 'a_sheet', { file: 's' }, stage);
const accept = (s, id, stage) => does(s, 'check', 'a_accept', { line: id }, stage);

// The end is taken: the card is in the given stage, checkEndedAt is set and there is a new "ended" entry.
const endOk = (s, stage, user = 'check') => {
    const before = endedEntries(stored(s)).length;
    does(s, user, 'a_end_check', {}, stage);
    assert.ok(stored(s).checkEndedAt, 'checkEndedAt');
    assert.equal(endedEntries(stored(s)).length, before + 1, 'new ended entry');
};
// The end is refused: 400 and the stored card is unchanged.
const endRefused = (s, user = 'check') => {
    const before = JSON.stringify(stored(s));
    const r = act(s, user, 'c1', 'a_end_check', {});
    assert.equal(r.status, 400, `${user} a_end_check: ${r.status} ${r.body.error}`);
    assert.equal(JSON.stringify(stored(s)), before, 'stored card unchanged');
};

test('F service card: sheet, accept, end', () => {
    const s = storeWith(card('ST_OPEN', { lines: [service()] }));
    sheet(s, 'ST_CONTRACT');
    accept(s, 'l1', 'ST_CONTRACT');
    endOk(s, 'ST_CONTRACT');
});
test('F service card: accept before the sheet', () => {
    const s = storeWith(card('ST_OPEN', { lines: [service()] }));
    accept(s, 'l1', 'ST_CHECK');
    sheet(s, 'ST_CONTRACT');
    endOk(s, 'ST_CONTRACT');
});
test('F two service lines', () => {
    const s = storeWith(card('ST_OPEN', { lines: [service(), service({ id: 'l2' })] }));
    sheet(s, 'ST_CONTRACT');
    accept(s, 'l1', 'ST_CONTRACT');
    accept(s, 'l2', 'ST_CONTRACT');
    endOk(s, 'ST_CONTRACT');
});
test('F service card ended by admin', () => {
    const s = storeWith(card('ST_OPEN', { lines: [service()] }));
    sheet(s, 'ST_CONTRACT');
    accept(s, 'l1', 'ST_CONTRACT');
    endOk(s, 'ST_CONTRACT', 'admin');
});
test('F paused after the sheet: refused while paused, taken after the release', () => {
    const s = storeWith(card('ST_OPEN', { lines: [service()] }));
    sheet(s, 'ST_CONTRACT');
    accept(s, 'l1', 'ST_CONTRACT');
    does(s, 'cash', 'a_pause', { hold: true }, 'ST_PAUSE');
    endRefused(s);
    does(s, 'cash', 'a_pause', { hold: false }, 'ST_CONTRACT');
    endOk(s, 'ST_CONTRACT');
});
test('F service and build: a tender moves the card to ST_QUEUE before the end', () => {
    const s = storeWith(card('ST_OPEN', { lines: [service(), line({ id: 'l2', type: 'build', arrived: true })] }));
    sheet(s, 'ST_CONTRACT');
    accept(s, 'l1', 'ST_CONTRACT');
    accept(s, 'l2', 'ST_CONTRACT');
    does(s, 'check', 'a_part_edit', { line: 'l1', tender: true }, 'ST_QUEUE');
    endOk(s, 'ST_QUEUE');
});
test('F flag raised and released moves the card to ST_SOURCE before the end', () => {
    const s = storeWith(card('ST_CHECK', { lines: [line({ tender: true, accepted: true })] }));
    does(s, 'check', 'a_part_edit', { line: 'l1', flagLevel: 5 }, 'ST_FLAG');
    does(s, 'check', 'a_part_edit', { line: 'l1', flagLevel: 0 }, 'ST_SOURCE');
    endOk(s, 'ST_SOURCE');
});
test('an ended check is not ended again', () => {
    const s = storeWith(card('ST_CHECK', { lines: [line({ accepted: true })] }));
    endOk(s, 'ST_SOURCE');
    endRefused(s);
});
test('F back in a check stage after the end: ended once more, then refused', () => {
    const s = storeWith(card('ST_CHECK', { lines: [line({ accepted: true })] }));
    endOk(s, 'ST_SOURCE');
    does(s, 'check', 'a_part_edit', { line: 'l1', flagLevel: 5 }, 'ST_FLAG');
    does(s, 'check', 'a_part_edit', { line: 'l1', flagLevel: 0 }, 'ST_SOURCE');
    endOk(s, 'ST_SOURCE');
    endRefused(s);
});
test('F reopened by a save to ST_OPEN, then a sheet: the check can be ended', () => {
    const s = storeWith(card('ST_OPEN', { lines: [service({ accepted: true })] }));
    endOk(s, 'ST_CONTRACT');
    const r = save(s, 'front', 'c1', { stage: 'ST_OPEN' });
    assert.equal(r.status, 200, r.body.error);
    sheet(s, 'ST_CONTRACT');
    endOk(s, 'ST_CONTRACT');
});
test('ST_SOURCE with an ended entry and no checkEndedAt: refused', () => {
    endRefused(storeWith(card('ST_SOURCE', { lines: [line({ accepted: true })], trail: ended('ST_SOURCE') })));
});
test('ST_SOURCE with checkEndedAt and no trail: refused', () => {
    endRefused(storeWith(card('ST_SOURCE', { lines: [line({ accepted: true })], checkEndedAt: WHEN })));
});
test('F ST_SOURCE with neither: the end is taken', () => {
    endOk(storeWith(card('ST_SOURCE', { lines: [line({ accepted: true })] })), 'ST_SOURCE');
});
test('F ST_HUB with a part that waits: ended, then refused', () => {
    const s = storeWith(waiting());
    endOk(s, 'ST_SOURCE');
    endRefused(s);
});
test('ST_HUB with a waiting part but an ended entry: refused', () => endRefused(storeWith(waiting({}, { trail: ended('ST_HUB') }))));
test('ST_HUB with an asked part: refused', () => endRefused(storeWith(waiting({ parts: [buyPart({ phase: 'P_ASKED' })] }))));
test('ST_HUB with a part from stock: refused', () => endRefused(storeWith(waiting({ parts: [buyPart({ origin: 'P_STOCK' })] }))));
test('ST_HUB with the waiting part on a service line: refused', () => endRefused(storeWith(waiting({ type: 'service' }))));
for (const stage of ['ST_HUB', 'ST_PAUSE', 'ST_MAKE', 'ST_BILLED', 'ST_DONE']) {
    for (const user of ['check', 'admin']) {
        test(`${stage} with neither and no parts: refused for ${user}`, () => endRefused(storeWith(card(stage, { lines: [line({ accepted: true })] })), user));
    }
}
