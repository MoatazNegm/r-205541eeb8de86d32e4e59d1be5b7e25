// What works today and must keep working.
import assert from 'node:assert/strict';
import { create, save, act } from '../flow.js';
import { storeWith, card, line } from './helpers.js';

const run = (s, list) => list.forEach(([user, action, payload, stage]) => {
    const r = act(s, user, 'c1', action, payload);
    assert.equal(r.status, 200, `${user} ${action}: ${r.status} ${r.body.error}`);
    assert.equal(r.body.stage, stage, `${user} ${action}`);
});

test('trade card: from create to done', () => {
    const s = storeWith();
    assert.equal(create(s, 'front', { id: 'c1', price: 100, lines: [line()] }).body.stage, 'ST_OPEN');
    run(s, [['check', 'a_accept', { line: 'l1' }, 'ST_CHECK'], ['check', 'a_end_check', {}, 'ST_SOURCE']]);
    s.cards[0].lines[0].arrived = true;
    run(s, [['buy', 'a_note', { text: 'x' }, 'ST_HUB'], ['cash', 'a_bill', {}, 'ST_BILLED'], ['store', 'a_send', {}, 'ST_SENT'],
        ['carry', 'a_hand_over', {}, 'ST_HANDED'], ['cash', 'a_pay', { amount: 100 }, 'ST_PAPER'], ['file', 'a_file_paper', { file: 'p' }, 'ST_DONE']]);
});
test('build card: make and hub', () => {
    const s = storeWith(card('ST_SOURCE', { lines: [line({ type: 'build', arrived: true })] }));
    run(s, [['buy', 'a_note', { text: 'x' }, 'ST_QUEUE'], ['make', 'a_start', {}, 'ST_MAKE'], ['make', 'a_finish', {}, 'ST_MADE'], ['store', 'a_hub_all', {}, 'ST_HUB']]);
});
test('keeper hands over in one action', () => run(storeWith(card('ST_HUB')), [['store', 'a_keeper_hand_over', {}, 'ST_HANDED']]));
test('pause and release by cash returns to the stage before', () => run(storeWith(card('ST_SOURCE')), [['cash', 'a_pause', { hold: true }, 'ST_PAUSE'], ['cash', 'a_pause', { hold: false }, 'ST_SOURCE']]));
test('save without a stage, or with the stored one, is no stage change', () => {
    const s = storeWith(card('ST_SOURCE'));
    assert.equal(save(s, 'front', 'c1', { note: 'n' }).status, 200);
    assert.equal(save(s, 'front', 'c1', { note: 'n', stage: ' st-source ' }).body.stage, 'ST_SOURCE');
});
test('front reopens by a save to ST_OPEN; store may not', () => {
    const s = storeWith(card('ST_SOURCE'));
    assert.equal(save(s, 'store', 'c1', { stage: 'ST_OPEN' }).status, 403);
    assert.equal(save(s, 'front', 'c1', { stage: 'ST_OPEN' }).body.stage, 'ST_OPEN');
});
