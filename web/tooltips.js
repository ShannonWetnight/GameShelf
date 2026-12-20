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
  let anchorText = '';
  let timer = null;
  let dragging = null;
  let pointerFrame = 0;
  let pendingPointer = null;
  const descriptions = new Map();
  const guardianTargets = new Set();
  const openDialogStack = [];
  let nextDescription = 0;

  function syncDialogStack(dialog) {
    if (!dialog || dialog.tagName !== 'DIALOG') return;
    const idx = openDialogStack.indexOf(dialog);
    if (idx >= 0) openDialogStack.splice(idx, 1);
    if (dialog.isConnected && dialog.open && !dialog.dataset.closing) {
      openDialogStack.push(dialog);
    }
  }

  const tooltipSelector = '[title],[data-tooltip],[data-guardian-tooltip]';

  function describe(target) {
    const text = target.dataset.guardianTooltip || target.dataset.tooltip || '';
    const controls = target.matches('button,input,select,textarea,a[href],[tabindex]')
      ? [target]
      : target.matches('label')
        ? [...target.querySelectorAll('input:not([type="hidden"]),select,textarea,button')]
        : target.matches('span,strong') && target.closest('label')
          ? [...target.closest('label').querySelectorAll('input:not([type="hidden"]),select,textarea,button')]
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

  function scopeCheckboxHelp(target) {
    if (!target.dataset.tooltip || !target.matches('label')) return target;
    const checkbox = target.querySelector('input[type="checkbox"]');
    if (!checkbox || target.closest('#profile-role-choices,.gs-wizard-role-choices')) return target;
    let text = target.querySelector('strong') || [...target.children].find(n => n.tagName === 'SPAN');
    if (!text) {
      text = document.createElement('span');
      text.className = 'gs-checkbox-text';
      for (const node of [...target.childNodes]) {
        if (node.nodeType === 3) text.append(node);
      }
      target.append(text);
    }
    text.dataset.tooltip = target.dataset.tooltip;
    delete target.dataset.tooltip;
    return text;
  }

  function associatedHelpText(control) {
    if (!control?.matches?.('button,input,select,textarea')) return '';
    const row = control.closest('.gs-settings-option,.gs-settings-backup,.gs-theme-option');
    const rowTip = row?.querySelector('strong[data-tooltip]')?.dataset.tooltip;
    if (rowTip) return rowTip;
    const label = control.closest('label');
    const labelTip = label?.querySelector('[data-tooltip]')?.dataset.tooltip;
    if (labelTip) return labelTip;
    return control.dataset.helpTooltip || '';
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
    const target = scopeCheckboxHelp(item);
    syncGuardianTarget(item);
    if (target !== item) syncGuardianTarget(target);
    describe(target);
  }

  function migrate(root) {
    if (
      root.nodeType !== 1 ||
      root === bubble ||
      root.id.startsWith('gs-tooltip-description-')
    ) return;
    if (root.matches(tooltipSelector)) migrateItem(root);
    for (const item of root.querySelectorAll(tooltipSelector)) migrateItem(item);
  }

  function processMutations(records) {
    let hasRemovals = false;
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target.nodeType === 1) {
          if (record.attributeName === 'open' && record.target.tagName === 'DIALOG') {
            syncDialogStack(record.target);
          } else {
            migrateItem(record.target);
          }
        }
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
    if (anchor && isObscuredByModal(anchor)) {
      hide();
      return;
    }
    if (anchor && bubble.matches(':popover-open')) {
      const nextText = anchor.dataset.guardianTooltip || anchor.dataset.tooltip || associatedHelpText(anchor) || '';
      if (bubble.textContent !== nextText) bubble.textContent = nextText;
    }
  }

  document.addEventListener('click', event => {
    const label = event.target.closest?.('label');
    if (!label || !event.detail || event.target.closest('input,button') || !label.querySelector('input[type="checkbox"]')) return;
    if (label.closest('#profile-role-choices')) return;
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
    attributeFilter: ['title', 'data-tooltip', 'data-guardian-tooltip', 'open']
  });

  for (const dialog of document.querySelectorAll('dialog[open]')) syncDialogStack(dialog);

  function topModalDialog() {
    for (let i = openDialogStack.length - 1; i >= 0; i--) {
      const dialog = openDialogStack[i];
      if (!dialog.isConnected || !dialog.open || dialog.dataset.closing) {
        openDialogStack.splice(i, 1);
      }
    }
    const allOpen = [...document.querySelectorAll('dialog[open]')].filter(dialog => !dialog.dataset.closing);
    for (const dialog of allOpen) {
      if (!openDialogStack.includes(dialog)) openDialogStack.push(dialog);
    }
    const modals = openDialogStack.filter(dialog => {
      try { return dialog.matches(':modal'); } catch { return false; }
    });
    return (modals.length ? modals : openDialogStack).at(-1) || null;
  }

  function isObscuredByModal(element) {
    if (!element) return false;
    const top = topModalDialog();
    return Boolean(top && !top.contains(element));
  }

  function flushMutations() {
    const pending = observer.takeRecords();
    if (pending.length) processMutations(pending);
  }

  function hide() {
    clearTimeout(timer);
    pendingPointer = null;
    anchor = null;
    anchorText = '';
    bubble.hidden = true;
    if (bubble.matches(':popover-open')) bubble.hidePopover();
  }

  function suppressed(target) {
    return (target.id === 'sort-button' && document.body.classList.contains('gs-sort-open')) || (target.id === 'roll-options' && target.getAttribute('aria-expanded') === 'true') || target.matches('select[aria-expanded="true"],button[aria-haspopup="menu"][aria-expanded="true"]');
  }

  function show(target, immediate = false, overrideText = '') {
    if (suppressed(target) || isObscuredByModal(target)) return;
    if (document.body.classList.contains('gs-hide-tooltips') && !target.dataset.guardianTooltip) return;
    anchor = target;
    anchorText = overrideText;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (anchor !== target || !target.isConnected || suppressed(target) || isObscuredByModal(target)) return;
      const text = anchorText || target.dataset.guardianTooltip || target.dataset.tooltip || associatedHelpText(target);
      if (!text) return;
      bubble.textContent = text;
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
      if (isObscuredByModal(element)) continue;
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
    const direct = event.target.closest?.('[data-guardian-tooltip],[data-tooltip]');
    if (direct && (direct.dataset.guardianTooltip || direct.dataset.tooltip)) {
      show(direct);
      return;
    }
    if (event.target.matches?.(':focus-visible')) {
      const help = associatedHelpText(event.target);
      if (help) show(event.target, false, help);
    }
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
    if (event.target.closest?.('#sort-button,#roll-options,#profile-switcher')) hide();
  }, true);
})();
