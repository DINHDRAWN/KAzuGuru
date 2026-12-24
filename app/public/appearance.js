/*
 * V2: sets this device's app colour, background and text size on the root element before the first
 * screen is drawn, so nothing flashes. It is a file of its own rather than code inside index.html,
 * so a content security policy needs no exception for it. Keep it in step with
 * src/lib/appearance.ts (src/lib/appearance.test.ts checks that both agree).
 */
(function () {
  var others = { color: ['teal', 'violet', 'grey'], background: ['dark-blue'], text: ['large'] };
  var saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('kazuguru-appearance') || '{}') || {};
  } catch (e) {
    saved = {};
  }
  var root = document.documentElement;
  Object.keys(others).forEach(function (key) {
    if (others[key].indexOf(saved[key]) !== -1) root.setAttribute('data-' + key, saved[key]);
  });
})();
