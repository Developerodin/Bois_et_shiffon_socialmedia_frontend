/** What X posts cost, in whole cents, half a cent up; by tenths of a cent first, the server's own unit, since 9.015 * 100 is 901.4999. */
export const cents = (dollars: number) => Math.round(Math.round(dollars * 1000) / 10);
/** Cents in words: "$9", "$9.80", "$0.02". */
export const usd = (c: number) => `$${c % 100 ? (c / 100).toFixed(2) : c / 100}`;
