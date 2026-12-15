// Tailwind config for the in-game overlay (the app has its own, tailwind.config.js at the repo root).
const path = require('path');

module.exports = {
  content: [path.join(__dirname, 'overlay/*.{html,jsx}')],
  // hover: styles only with a mouse: on a touch screen a tap would leave them stuck on.
  future: { hoverOnlyWhenSupported: true },
  plugins: [],
};
