/** What the server schemas and the stay form both accept (kept free of zod so the web bundle stays small). */
export const HTTPS_URL = /^https:\/\/[^\s/?#]+\S*$/;
/** Digits, spaces and + - ( ) . */
export const PHONE_CHARS = /^[0-9 +().-]*$/;
export const IMAGE_URL_MAX = 1000;
export const WEBSITE_MAX = 500;
export const PHONE_MAX = 40;
