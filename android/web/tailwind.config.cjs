// Tailwind v3 config for the Android build (the web version uses the Tailwind CDN instead).
const path = require('path');

module.exports = {
  content: [path.join(__dirname, '../../index.html'), path.join(__dirname, 'overlay.jsx')],
  // "short:" = screens under 600px tall. The app is always landscape (about 1100x490 CSS px).
  theme: { extend: { screens: { short: { raw: '(max-height: 600px)' } } } },
  plugins: [],
};
