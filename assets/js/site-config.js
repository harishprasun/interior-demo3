/* =====================================================================
   CENTRAL CONFIGURATION
   Business details below are the DEFAULT profile, shown when no customer
   demo link is used. Each customer's own details come from the Excel
   sheet (data/tenants.xlsx -> data/t/<demo-key>.json, see README).
   ===================================================================== */
window.SITE_CONFIG = Object.freeze({
  version: '20261220',

  /* ---- default business profile ---- */
  business: {
    name: 'Kolam Interiors',
    tagline: 'Interiors drawn with intent',
    designer: 'our lead designer',            // "Photographer / lead designer name"
    phone: '+91 90000 00000',
    whatsapp: '919000000000',                 // country code + number, digits only
    email: 'hello@example.com',
    address: 'Studio address, Anna Nagar, Chennai 600040',
    city: 'Chennai',
    state: 'Tamil Nadu',
    areas: ['Anna Nagar', 'Adyar', 'Velachery', 'OMR', 'ECR', 'Porur', 'Tambaram', 'T. Nagar'],
    hours: 'Mon – Sat, 10:00 am – 7:00 pm',
    map_query: 'Anna Nagar, Chennai',         // text used for the embedded Google Map
    maps_url: '',                             // optional: your Google Maps share link
    facebook: 'https://www.facebook.com/',
    instagram: 'https://www.instagram.com/',
    youtube: 'https://www.youtube.com/',
    pinterest: 'https://www.pinterest.com/',
    linkedin: '',
    price_1: '3.5 L', price_2: '5.9 L', price_3: '9.5 L',
    stat_projects: '', stat_years: '', stat_cities: '', stat_designers: ''   // leave blank to hide counters
  },

  /* ---- default colour theme and fonts (customers can change these in the dashboard) ---- */
  theme: {
    bg: '#0e0d0b', bg2: '#15130f', surface: '#1c1914', ink: '#f2ece1', ink2: '#b9b0a1',
    accent: '#c6a46c', accentInk: '#14110c', line: '#2d2922',
    fontHead: 'Cormorant Garamond', fontBody: 'Manrope'
  },
  themePresets: {
    'Midnight Brass': { bg: '#0e0d0b', bg2: '#15130f', surface: '#1c1914', ink: '#f2ece1', ink2: '#b9b0a1', accent: '#c6a46c', accentInk: '#14110c', line: '#2d2922' },
    'Ivory Clay':     { bg: '#f6f1e9', bg2: '#efe7db', surface: '#fbf8f3', ink: '#231d17', ink2: '#5f554a', accent: '#a4572f', accentInk: '#ffffff', line: '#ddd2c3' },
    'Sage Stone':     { bg: '#eef0ea', bg2: '#e3e7de', surface: '#f7f8f4', ink: '#1e2620', ink2: '#526057', accent: '#4f6f52', accentInk: '#ffffff', line: '#cfd6cb' },
    'Peacock Night':  { bg: '#0b1416', bg2: '#101d20', surface: '#15272a', ink: '#eaf2f0', ink2: '#a3b8b5', accent: '#d9a441', accentInk: '#10140f', line: '#22383b' },
    'Terracotta':     { bg: '#1a1210', bg2: '#221815', surface: '#2a1e1a', ink: '#f6ebe4', ink2: '#c4aea2', accent: '#e07a4f', accentInk: '#1a1210', line: '#3a2a24' }
  },
  fonts: {   // Google Fonts allowed in the dashboard font pickers
    heading: ['Cormorant Garamond', 'Playfair Display', 'Marcellus', 'Fraunces', 'DM Serif Display', 'Italiana', 'Syne', 'Outfit', 'Jost'],
    body: ['Manrope', 'Jost', 'Outfit', 'Inter', 'Poppins', 'Montserrat', 'Urbanist', 'DM Sans', 'Lora']
  },

  /* ---- multi-tenancy ---- */
  tenants: {
    param: 'demo',              // demo link format:  https://you.github.io/repo/?demo=<demo-key>
    path: 'data/t/'             // one JSON file per customer, generated from data/tenants.xlsx
  },

  /* ---- copy protection and host lock ---- */
  security: {
    // The site refuses to render on any other host. Replace '*.github.io' with 'yourname.github.io'
    // (and add your custom domain) before going live.
    allowedHosts: ['harishprasun.github.io', 'localhost', '127.0.0.1'],
    allowFileProtocol: false,   // true lets index.html open from disk (also lets offline copies work)
    blockContextMenu: true,
    blockShortcuts: true
  },

  /* ---- admin publishing (see README > Publishing) ---- */
  publish: {
    mode: 'download',           // 'download' | 'github' | 'worker'
    endpoint: '',               // Cloudflare Worker URL when mode = 'worker'
    repo: '',                   // 'owner/repo' when mode = 'github'
    branch: 'main'
  },
  limits: { images: 200, videos: 30, storageMB: 1024 },   // per customer; extra is billed

  /* ---- enquiry form ---- */
  form: {
    // The form opens WhatsApp. To ALSO email enquiries, set a free form endpoint
    // (e.g. Formspree or Web3Forms) here and add its domain to connect-src in the CSP.
    endpoint: ''
  }
});
