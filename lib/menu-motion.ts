/** Something on the page has focus. A surface that closes with motion leaves late: it must not take focus back then. */
export const focusTaken = () => !!document.activeElement && document.activeElement !== document.body;
