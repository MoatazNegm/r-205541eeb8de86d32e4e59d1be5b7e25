// The reported fault and the cases of the table in TASK.md, each through flow.js.
import assert from 'node:assert/strict';
import { create, save, act } from '../flow.js';
import { storeWith, card, line } from './helpers.js';

// A refused save or action: the status is right and the stored card is as before.
const refused = (status, c, call) => {
    const s = storeWith(c), before = structuredClone(s.cards);
    assert.equal(call(s).status, status);
    assert.deepEqual(s.cards, before);
};
const saved = (s, user, body, stage) => {
    const r = save(s, user, 'c1', body);
    assert.equal(r.status, 200, `${user}: ${r.status} ${r.body.error}`);
    assert.equal(s.cards[0].stage, stage);
};
const done = (s, user, action, payload, stage) => {
    const r = act(s, user, 'c1', action, payload);
    assert.equal(r.status, 200, `${user} ${action}: ${r.status} ${r.body.error}`);
    assert.equal(s.cards[0].stage, stage);
};

test('front may not save ST_OPEN to ST_DONE', () => refused(403, card('ST_OPEN'), s => save(s, 'front', 'c1', { stage: 'ST_DONE' })));
test('front may not move a locked ST_SOURCE card to "st check"', () => refused(403, card('ST_SOURCE'), s => save(s, 'front', 'c1', { stage: 'st check' })));
for (const user of ['buy', 'cash', 'front_cash'])
    test(`${user} may not save ST_SOURCE to ST_BILLED`, () => refused(403, card('ST_SOURCE'), s => save(s, user, 'c1', { stage: 'ST_BILLED' })));
for (const user of ['admin', 'lead'])
    test(`${user} may save ST_SOURCE to ST_HUB`, () => saved(storeWith(card('ST_SOURCE')), user, { stage: 'ST_HUB' }, 'ST_HUB'));
for (const user of ['buy', 'desk']) for (const stage of ['ST_DONE', 'ST_PAUSE'])
    test(`${user} may not create in ${stage}`, () => {
        const s = storeWith();
        assert.equal(create(s, user, { id: 'c1', stage, price: 100, lines: [line()] }).status, 403);
        assert.equal(s.cards.length, 0);
    });
for (const user of ['front', 'desk'])
    test(`${user} holds and releases`, () => {
        const s = storeWith(card('ST_SOURCE'));
        done(s, user, 'a_pause', { hold: true }, 'ST_PAUSE');
        done(s, user, 'a_pause', { hold: false }, 'ST_SOURCE');
    });
for (const user of ['buy', 'contact'])
    test(`${user} may not hold`, () => refused(403, card('ST_SOURCE'), s => act(s, user, 'c1', 'a_pause', { hold: true })));
test('a save cannot set stageBeforePause', () => {
    const s = storeWith(card('ST_PAUSE', { stageBeforePause: 'ST_SOURCE' }));
    saved(s, 'front', { stageBeforePause: 'ST_DONE' }, 'ST_PAUSE');
    done(s, 'cash', 'a_pause', { hold: false }, 'ST_SOURCE');
});
test('a save cannot set flagReleaseMark', () => saved(storeWith(card('ST_FLAG', { flagLevel: 5 })), 'front', { flagReleaseMark: '5' }, 'ST_FLAG'));
for (const [action, stage] of [['a_hub_all', 'ST_MADE'], ['a_hand_over', 'ST_SENT'], ['a_line_type', 'ST_OPEN']])
    test(`contact may not do ${action}`, () => refused(403, card(stage), s => act(s, 'contact', 'c1', action, { line: 'l1', type: 'build' })));
test('a_end_check is not possible on ST_DONE', () => refused(400, card('ST_DONE', { lines: [line({ accepted: true })] }), s => act(s, 'check', 'c1', 'a_end_check', {})));
test('a_hub_all is not possible on ST_SOURCE', () => refused(400, card('ST_SOURCE'), s => act(s, 'store', 'c1', 'a_hub_all', {})));
test('a sheet on a done service card is filed and moves nothing', () => {
    const s = storeWith(card('ST_DONE', { lines: [line({ type: 'service' })] }));
    done(s, 'buy', 'a_sheet', { file: 'f' }, 'ST_DONE');
    assert.deepEqual(s.cards[0].sheets, ['f']);
});
test('a role a screen is shown to may hand over', () => {
    const s = storeWith(card('ST_SENT'));
    s.views = { v_carry: ['r_shelf'] };
    done(s, 'shelf', 'a_hand_over', {}, 'ST_HANDED');
});
