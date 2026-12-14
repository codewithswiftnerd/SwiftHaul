/**
 * One codebase, two shipping websites. Each deployment picks its brand at build time:
 *   VITE_BRAND=a  ->  Bluecrest Shipping (navy, teal, amber; container styling)
 *   VITE_BRAND=b  ->  Corran Freight     (hull red, sea grey, signal yellow; hull and draft-mark styling)
 * VITE_BRAND_NAME and VITE_BRAND_SHORT replace the placeholder names once the client confirms them.
 * The company name customers see on the site still comes from Settings, Business details.
 */
const env = import.meta.env || {};

const BRANDS = {
  a: {
    key: 'a',
    name: 'Bluecrest Shipping',
    short: 'Bluecrest',
    kind: 'Shipping',
    logo: '/images/logo.png',
    containerCode: 'BCSU 482917 3',
    tagline: 'Shipping you can follow from the port to the door.',
    footer: 'Sea freight, air freight, customs clearance and door delivery, with every step logged.',
  },
  b: {
    key: 'b',
    name: 'Corran Freight',
    short: 'Corran',
    kind: 'Freight',
    logo: '/images/logo-b.png',
    containerCode: 'CRFU 206514 8',
    tagline: 'Cargo moved carefully, and you see every step of it.',
    footer: 'Freight by sea and air, customs handled for you, delivered to the address you give us.',
  },
};

const picked = BRANDS[String(env.VITE_BRAND || 'a').toLowerCase()] || BRANDS.a;
export const BRAND = {
  ...picked,
  name: env.VITE_BRAND_NAME || picked.name,
  short: env.VITE_BRAND_SHORT || picked.short,
};
