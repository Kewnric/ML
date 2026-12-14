// Tailwind v3 config for the Android build (the web version uses the Tailwind CDN instead).
const path = require('path');

module.exports = {
  content: [path.join(__dirname, '../../index.html'), path.join(__dirname, 'overlay.jsx')],
  theme: { extend: {} },
  plugins: [],
};
