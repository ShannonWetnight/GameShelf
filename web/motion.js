/* Resize windows from their current size and return dialogs to viewport centering. */
(() => {
  const states = new WeakMap();
  const tracked = new Set();

  const measure = element => {
    const rect = element.getBoundingClientRect();
    const scale = typeof uiScale === 'number' ? uiScale : 1;
    return { height: element.offsetHeight, top: rect.top / scale };
  };

  const enabled = () =>
    !document.body.classList.contains('gs-no-animations') &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches;

  function ready(element) {
    return element.tagName === 'DIALOG'
      ? element.open
      : !element.hidden && element.getBoundingClientRect().height > 0;
  }

  function resize(element) {
    const state = states.get(element);
    if (!state || !ready(element) || state.animation || element.dataset.closing) return;
    const next = measure(element);
    if (element.querySelector('[data-details-animating]')) {
      state.previous = next;
      return;
    }
    if (!state.previous) {
      state.previous = next;
      return;
    }
    const before = state.previous;
    state.previous = next;
    if (Math.abs(before.height - next.height) < 1 || !enabled()) return;

    const scale = typeof uiScale === 'number' ? uiScale : 1;
    let top = next.top;
    const limit = Math.max(80, innerHeight / scale - 24);
    const frames = [
      { height: Math.min(before.height, limit) + 'px' },
      { height: Math.min(next.height, limit) + 'px' }
    ];
    // A centered setup stage already follows the animated height. Translating
    // it again double-counts that movement, especially while collapsing.
    if (element.tagName !== 'DIALOG' && element.id !== 'setup-form') {
      frames[0].transform = 'translateY(' + (before.top - next.top) + 'px)';
      frames[1].transform = 'translateY(0)';
    }
    if (element.tagName === 'DIALOG') {
      const viewport = innerHeight / scale;
      top = Math.max(12, (viewport - next.height) / 2);
      element.style.marginBlock = '0';
      element.style.bottom = 'auto';
      element.style.top = top + 'px';
      frames[0].top = Math.max(12, Math.min(before.top, viewport - Math.min(before.height, limit) - 12)) + 'px';
      frames[1].top = top + 'px';
    }
    element.classList.add('gs-resizing');
    const duration = typeof motionDuration === 'function' ? motionDuration(240) : 240;
    const animation = element.animate(frames, { duration, easing: 'cubic-bezier(.2,.7,.2,1)' });
    state.animation = animation;
    animation.id = 'gs-window-resize';
    animation.finished.catch(() => {}).then(() => {
      if (state.animation !== animation) return;
      state.animation = null;
      element.classList.remove('gs-resizing');
      if (element.tagName === 'DIALOG') {
        element.style.removeProperty('top');
        element.style.removeProperty('margin-block');
        element.style.removeProperty('bottom');
      }
      state.previous = measure(element);
      resize(element);
    });
  }

  const openObserver = new MutationObserver(records => {
    for (const record of records) {
      if (record.target.tagName !== 'DIALOG' || record.attributeName !== 'open') continue;
      const state = states.get(record.target);
      if (!state) continue;
      if (record.target.open) {
        state.animation?.cancel();
        state.animation = null;
        record.target.classList.remove('gs-resizing');
        state.previous = measure(record.target);
      } else {
        state.previous = null;
      }
    }
  });

  function track(element) {
    if (states.has(element)) return;
    tracked.add(element);
    const state = { previous: null, animation: null };
    states.set(element, state);
    new ResizeObserver(() => {
      if (element.open && element.matches('.gs-settings-dialog:not(#settings-dialog, #logs-dialog, #health-logs-dialog)')) {
        // Absolute offsets start inside a classic scrollbar. Overlay scrollbars consume no space.
        const panel = element.querySelector('.gs-details-content') || element;
        const gutter = panel.offsetWidth - panel.clientWidth - 2 * panel.clientLeft;
        element.style.setProperty('--dialog-gutter', gutter + 'px');
      }
      resize(element);
    }).observe(element);
    if (element.tagName === 'DIALOG') {
      openObserver.observe(element, { attributes: true, attributeFilter: ['open'] });
      element.addEventListener('close', () => {
        state.animation?.cancel();
        state.animation = null;
        element.classList.remove('gs-resizing');
        state.previous = null;
        element.style.removeProperty('top');
        element.style.removeProperty('margin-block');
        element.style.removeProperty('bottom');
      });
    }
  }

  for (const element of document.querySelectorAll('dialog,#setup-form')) track(element);

  new MutationObserver(records => {
    for (const record of records) {
      for (const child of record.addedNodes || []) {
        if (child.nodeType !== 1) continue;
        if (child.matches('dialog')) track(child);
        else if (child.children.length) child.querySelectorAll('dialog').forEach(track);
      }
    }
  }).observe(document.body, { childList: true });

  function reset() {
    for (const element of tracked) {
      const state = states.get(element);
      state.animation?.cancel();
      state.animation = null;
      element.classList.remove('gs-resizing');
      element.style.removeProperty('top');
      element.style.removeProperty('margin-block');
      element.style.removeProperty('bottom');
      state.previous = ready(element) ? measure(element) : null;
    }
  }

  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, () => {
      for (const element of tracked) {
        const state = states.get(element);
        if (ready(element) && !state.animation) state.previous = measure(element);
      }
    }, true);
  }

  const detailsState = new WeakMap();
  for (const details of document.querySelectorAll('details')) {
    details.classList.toggle('gs-details-expanded', details.open);
  }

  document.addEventListener('click', event => {
    const summary = event.target.closest?.('summary');
    if (!summary || summary.parentElement?.tagName !== 'DETAILS' || summary.parentElement.id === 'logs-filter-dropdown') return;
    event.preventDefault();
    const details = summary.parentElement;
    const old = detailsState.get(details);
    let body = [...details.children].find(node => node.classList.contains('gs-details-body'));
    if (!body) {
      body = document.createElement('div');
      body.className = 'gs-details-body';
      for (const node of [...details.childNodes]) {
        if (node !== summary) body.append(node);
      }
      details.append(body);
    }
    const scale = typeof uiScale === 'number' ? uiScale : 1;
    const opening = old?.motion ? !old.opening : !details.open;
    const current = details.open ? body.getBoundingClientRect().height / scale : 0;
    const opacity = old?.motion ? getComputedStyle(body).opacity : details.open ? 1 : 0;
    old?.motion?.cancel();
    for (const element of tracked) {
      if (element.contains(details)) {
        const state = states.get(element);
        state.animation?.cancel();
        state.animation = null;
        element.classList.remove('gs-resizing');
      }
    }
    details.dataset.detailsAnimating = 'true';
    details.classList.toggle('gs-details-expanded', opening);
    details.open = true;
    const entry = { opening, motion: null };
    detailsState.set(details, entry);
    const finish = () => {
      if (detailsState.get(details) !== entry) return;
      if (!opening) details.open = false;
      entry.motion?.cancel();
      entry.motion = null;
      delete details.dataset.detailsAnimating;
      for (const element of tracked) {
        const state = states.get(element);
        if (ready(element) && !state.animation) state.previous = measure(element);
      }
    };
    if (!enabled() || !body.animate) {
      finish();
      return;
    }
    entry.motion = body.animate(
      [{ height: current + 'px', opacity }, { height: (opening ? body.scrollHeight : 0) + 'px', opacity: opening ? 1 : 0 }],
      { duration: typeof motionDuration === 'function' ? motionDuration(240) : 240, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'both' }
    );
    entry.motion.id = 'gs-details-resize';
    entry.motion.finished.then(finish).catch(() => {});
  });

  window.GameShelfMotion = { track, reset };
})();
