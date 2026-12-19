/** Shop logo rules, shared by the settings screen and its server action. */
export const LOGO_MAX_BYTES = 1024 * 1024;
export const LOGO_TYPES = ["image/png", "image/jpeg"];
/** R2 keys made by r2-sign: "branding/logo-<timestamp>-<random>.png|jpg". */
export const LOGO_PATH_RE = /^branding\/logo-\d{10,16}-[a-z0-9]{4,12}\.(png|jpg)$/;
