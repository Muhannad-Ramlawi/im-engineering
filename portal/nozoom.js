// Keeps the portal at one size on phones and tablets: no pinch or double-tap zoom. Scrolling still works.
// The view page opened from an email stays zoomable in a normal browser, so a document can be read closely.
(function () {
  var doc = document.documentElement;
  var inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (doc.hasAttribute('data-zoom-in-browser') && !inApp) return;
  doc.classList.add('nozoom');
  var meta = document.querySelector('meta[name=viewport]');
  if (meta) meta.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
  // iPhone and iPad ignore the line above, so their pinch is stopped here
  var stop = function (e) { e.preventDefault(); };
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('gesturechange', stop, { passive: false });
  document.addEventListener('touchmove', function (e) { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
})();
