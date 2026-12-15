/** A plan's id as a name: "starter" reads "Starter". */
export const planName = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);
