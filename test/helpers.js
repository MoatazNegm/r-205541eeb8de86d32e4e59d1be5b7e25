// A store with one user for each role (user name = role name without 'r_'), plus users with several roles or none.
const ROLES = ['admin', 'lead', 'desk', 'front', 'check', 'cash', 'buy', 'find', 'store', 'shelf', 'haul', 'carry', 'make', 'file', 'contact', 'vendor'];
export const line = (o = {}) => ({ id: 'l1', qty: 2, type: 'trade', ...o });
export const card = (stage, o = {}) => ({ id: 'c1', stage, price: 100, lines: [line()], ...o });
export const storeWith = (...cards) => ({
    users: { ...Object.fromEntries(ROLES.map(r => [r, ['r_' + r]])), front_cash: ['r_front', 'r_cash'], none: [] },
    views: {}, cards
});
