(function () {
  if (typeof window === 'undefined') return;

  var prefersReducedMotion =
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function isEnabled() {
    return (
      document.documentElement.classList.contains('smooth-scroll') &&
      !prefersReducedMotion
    );
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  var DEFAULT_DURATION = 320;

  function animatedScrollTo(target, opts) {
    var el = opts.element;
    var startX = el.scrollLeft || 0;
    var startY = el.scrollTop || 0;
    var dx = target.left - startX;
    var dy = target.top - startY;
    var duration = opts.duration || DEFAULT_DURATION;
    var startTime = null;

    function step(ts) {
      if (startTime === null) startTime = ts;
      var elapsed = ts - startTime;
      var t = Math.min(elapsed / duration, 1);
      var eased = easeInOutCubic(t);
      if (dx) el.scrollLeft = startX + dx * eased;
      if (dy) el.scrollTop = startY + dy * eased;
      if (t < 1) {
        window.requestAnimationFrame(step);
      }
    }
    window.requestAnimationFrame(step);
  }

  var origScrollTo = HTMLElement.prototype.scrollTo;
  HTMLElement.prototype.scrollTo = function () {
    var args = arguments;
    if (!isEnabled() || args.length === 0) {
      return origScrollTo.apply(this, args);
    }
    var arg = args[0];
    if (typeof arg === 'object' && arg !== null) {
      if (arg.behavior === 'instant' || arg.behavior === 'auto') {
        return origScrollTo.apply(this, args);
      }
      var target = {
        left: typeof arg.left === 'number' ? arg.left : this.scrollLeft,
        top: typeof arg.top === 'number' ? arg.top : this.scrollTop,
      };
      animatedScrollTo(target, {
        element: this,
        duration: typeof arg.duration === 'number' ? arg.duration : DEFAULT_DURATION,
      });
      return;
    }
    if (typeof arg === 'number') {
      animatedScrollTo(
        { left: arg, top: typeof args[1] === 'number' ? args[1] : this.scrollTop },
        { element: this },
      );
      return;
    }
    return origScrollTo.apply(this, args);
  };

  document.addEventListener('click', function (e) {
    if (!isEnabled()) return;
    var target = e.target;
    if (!(target instanceof Element)) return;
    var anchor = target.closest('a[href^="#"]');
    if (!anchor) return;
    var href = anchor.getAttribute('href');
    if (!href || href === '#' || href.length < 2) return;
    var dest = null;
    try { dest = document.querySelector(href); } catch (_err) { return; }
    if (!dest) return;
    e.preventDefault();
    var rect = dest.getBoundingClientRect();
    var scrollTop =
      (document.scrollingElement || document.documentElement).scrollTop + rect.top;
    animatedScrollTo(
      { left: 0, top: scrollTop },
      { element: document.scrollingElement || document.documentElement },
    );
    if (history.replaceState) {
      history.replaceState(null, '', href);
    }
  });
})();
