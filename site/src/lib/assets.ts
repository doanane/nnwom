/** Files in public/, resolved against the site's base so they work on any host path. */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;
