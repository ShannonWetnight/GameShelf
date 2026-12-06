/* One app-themed tooltip replaces native title popups and per-button variants. */
(() => {
  const bubble = document.createElement('div');
  bubble.id = 'app-tooltip';
  bubble.className = 'gs-app-tooltip';
  bubble.setAttribute('role', 'tooltip');
  bubble.setAttribute('popover', 'manual');
  bubble.hidden = true;
  document.body.appendChild(bubble);

  let anchor = null;
  let timer = null;
  let dragging = null;
  let pointerFrame = 0;
  let pendingPointer = null;
  const descriptions = new Map();
  const guardianTargets = new Set();
  let nextDescription = 0;

  const tooltipSelector = '[title],[data-tooltip],[data-guardian-tooltip]';
  const helpIcon = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="M7.5 7.5a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4M10 14h.01"/></svg>';

  function describe(target) {
    const text = target.dataset.guardianTooltip || target.dataset.tooltip || '';
    const controls = target.matches('button,input,select,textarea,a[href],[tabindex]')
      ? [target]
      : target.matches('label')
        ? [...target.querySelectorAll('input,select,textarea,button')]
        : [];
    for (const control of controls) {
      const existing = descriptions.get(control);
      const ids = (control.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
      if (!text) {
        if (existing) {
          control.setAttribute('aria-describedby', ids.filter(id => id !== existing.id).join(' '));
          existing.remove();
          descriptions.delete(control);
        }
        continue;
      }
      if (ids.some(id => id !== existing?.id && document.getElementById(id)?.textContent.trim() === text)) continue;
      let description = existing;
      if (!description) {
        description = document.createElement('span');
        description.id = 'gs-tooltip-description-' + (++nextDescription);
        description.hidden = true;
        document.body.append(description);
        descriptions.set(control, description);
      }
      if (description.textContent !== text) description.textContent = text;
      if (!ids.includes(description.id)) {
        ids.push(description.id);
        control.setAttribute('aria-describedby', ids.join(' '));
      }
    }
  }

  function helpMarkFor(target) {
    if (!target.dataset.tooltip) return;
    if (target.matches('#settings-dialog strong[data-tooltip]')) {
      if (!target.querySelector('.gs-help-mark')) {
        const mark = document.createElement('span');
        mark.className = 'gs-help-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.innerHTML = helpIcon;
        target.append(mark);
      }
      return;
    }
    const label = target.matches('label') ? target : target.closest('label');
    const checkbox = label?.querySelector('input[type="checkbox"]');
    if (!checkbox || label.matches('.gs-group-member') || label.closest('#profile-role-choices,#profile-group-choices,#group-role-choices')) return;
    let text = target;
    if (target === label || target.matches('input,select,textarea')) {
      text = label.querySelector('strong') || [...label.children].find(n => n.tagName === 'SPAN' && !n.classList.contains('gs-help-mark'));
      if (!text) {
        text = document.createElement('span');
        text.className = 'gs-checkbox-text';
        for (const node of [...label.childNodes]) {
          if (node.nodeType === 3) text.append(node);
        }
        label.append(text);
      }
      const old = [...label.children].find(n => n.classList.contains('gs-help-mark'));
      if (old) text.append(old);
    }
    if (text.querySelector('.gs-help-mark')) return;
    const mark = document.createElement('span');
    mark.className = 'gs-help-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML = helpIcon;
    text.append(mark);
  }

  function syncGuardianTarget(target) {
    if (target.dataset.guardianTooltip && target.isConnected) guardianTargets.add(target);
    else guardianTargets.delete(target);
  }

  function migrateItem(item) {
    const title = item.getAttribute('title');
    if (title) {
      item.dataset.tooltip = title;
      item.removeAttribute('title');
    }
    helpMarkFor(item);
    syncGuardianTarget(item);
    describe(item);
  }

  function migrate(root) {
    if (
      root.nodeType !== 1 ||
      root === bubble ||
      root.classList.contains('gs-help-mark') ||
      root.id.startsWith('gs-tooltip-description-')
    ) return;
    if (root.matches(tooltipSelector)) migrateItem(root);
    for (const item of root.querySelectorAll(tooltipSelector)) migrateItem(item);
  }

  function processMutations(records) {
    let hasRemovals = false;
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target.nodeType === 1) migrateItem(record.target);
      } else {
        for (const child of record.addedNodes) migrate(child);
        if (record.removedNodes.length) hasRemovals = true;
      }
    }
    if (hasRemovals) {
      for (const [control, description] of descriptions) {
        if (!control.isConnected) {
          description.remove();
          descriptions.delete(control);
        }
      }
      for (const element of guardianTargets) {
        if (!element.isConnected || !element.dataset.guardianTooltip) guardianTargets.delete(element);
      }
    }
    if (anchor && bubble.matches(':popover-open')) {
      const nextText = anchor.dataset.guardianTooltip || anchor.dataset.tooltip || '';
      if (bubble.textContent !== nextText) bubble.textContent = nextText;
    }
  }

  document.addEventListener('click', event => {
    const label = event.target.closest?.('label');
    if (!label || !event.detail || event.target.closest('input,button') || !label.querySelector('input[type="checkbox"]')) return;
    if (label.closest('#profile-role-choices,#profile-group-choices,#group-role-choices') || label.classList.contains('gs-group-member')) return;
    const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
    let text;
    let inside = false;
    while ((text = walker.nextNode())) {
      if (!text.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      for (const box of range.getClientRects()) {
        if (event.clientX >= box.left - 4 && event.clientX <= box.right + 4 && event.clientY >= box.top - 4 && event.clientY <= box.bottom + 4) inside = true;
      }
    }
    const control = label.querySelector('input[type="checkbox"]').getBoundingClientRect();
    if (!inside && !(event.clientX >= control.left - 4 && event.clientX <= control.right + 4 && event.clientY >= control.top - 4 && event.clientY <= control.bottom + 4)) {
      event.preventDefault();
    }
  }, true);

  migrate(document.body);
  const observer = new MutationObserver(processMutations);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['title', 'data-tooltip', 'data-guardian-tooltip']
  });

  function flushMutations() {
    const pending = observer.takeRecords();
    if (pending.length) processMutations(pending);
  }

  function hide() {
    clearTimeout(timer);
    pendingPointer = null;
    anchor = null;
    bubble.hidden = true;
    if (bubble.matches(':popover-open')) bubble.hidePopover();
  }

  function suppressed(target) {
    return (target.id === 'sort-button' && document.body.classList.contains('gs-sort-open')) || target.matches('select[aria-expanded="true"]');
  }

  function show(target, immediate = false) {
    if (suppressed(target)) return;
    if (document.body.classList.contains('gs-hide-tooltips') && !target.dataset.guardianTooltip) return;
    anchor = target;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (anchor !== target || !target.isConnected || suppressed(target)) return;
      bubble.textContent = target.dataset.guardianTooltip || target.dataset.tooltip;
      bubble.hidden = false;
      if (!bubble.matches(':popover-open')) bubble.showPopover();
      const scale = typeof uiScale === 'number' ? uiScale : 1;
      const rect = target.getBoundingClientRect();
      const box = bubble.getBoundingClientRect();
      bubble.style.left = (Math.max(8, Math.min(innerWidth - box.width - 8, rect.left + rect.width / 2 - box.width / 2)) / scale) + 'px';
      let top = rect.bottom + 10;
      if (top + box.height > innerHeight - 8) top = rect.top - box.height - 10;
      bubble.style.top = (Math.max(8, top) / scale) + 'px';
    }, immediate ? 0 : 180);
  }

  function scanGuardianPointer(clientX, clientY) {
    let target = null;
    for (const element of guardianTargets) {
      if (!element.isConnected || !element.dataset.guardianTooltip) {
        guardianTargets.delete(element);
        continue;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        target = element;
        break;
      }
    }
    if (target && target !== anchor) show(target);
    else if (!target && anchor?.dataset.guardianTooltip) hide();
  }

  document.addEventListener('pointerover', event => {
    const target = event.target.closest?.('[data-guardian-tooltip],[data-tooltip]');
    if (target && (target.dataset.guardianTooltip || target.dataset.tooltip) && target !== anchor) show(target);
  });

  document.addEventListener('pointermove', event => {
    flushMutations();
    if (!guardianTargets.size && !anchor?.dataset.guardianTooltip) return;
    if (!pointerFrame) {
      scanGuardianPointer(event.clientX, event.clientY);
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        if (!pendingPointer) return;
        const coords = pendingPointer;
        pendingPointer = null;
        flushMutations();
        if (guardianTargets.size || anchor?.dataset.guardianTooltip) {
          scanGuardianPointer(coords.x, coords.y);
        }
      });
    } else {
      pendingPointer = { x: event.clientX, y: event.clientY };
    }
  });

  document.addEventListener('pointerout', event => {
    if (!dragging && anchor && !anchor.contains(event.relatedTarget)) hide();
  });
  document.addEventListener('focusin', event => {
    const target = event.target.closest?.('[data-guardian-tooltip],[data-tooltip]');
    if (target && (target.dataset.guardianTooltip || target.dataset.tooltip)) show(target);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', event => {
    const range = event.target.closest?.('#cover-zoom,#cover-tilt,[data-live-tooltip]');
    if (range) {
      dragging = range;
      show(range, true);
    } else {
      hide();
    }
  }, true);
  document.addEventListener('input', event => {
    if (event.target === dragging) show(dragging, true);
  });
  document.addEventListener('pointerup', () => {
    if (dragging) {
      dragging = null;
      hide();
    }
  });
  document.addEventListener('pointercancel', () => {
    dragging = null;
    hide();
  });
  addEventListener('scroll', hide, true);
  addEventListener('resize', hide);
  document.addEventListener('keydown', event => {
    if (['Escape', 'Enter', ' '].includes(event.key)) hide();
  });
  document.addEventListener('click', event => {
    if (event.target.closest?.('#sort-button')) hide();
  }, true);
})();
