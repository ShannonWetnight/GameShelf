/* Shared subsection legends preserve existing controls and their event handlers. */
(() => {
  const selector = 'section.gs-settings-section,section.gs-family-group,section.gs-export-section,div.gs-log-config-group,div.gs-export-section';
  const observed = new WeakSet();

  function enhance(root) {
    if (root.nodeType !== 1) return;
    const candidates = root.matches(selector)
      ? [root, ...root.querySelectorAll(selector)]
      : root.querySelectorAll(selector);
    for (const section of candidates) {
      if (!section.isConnected || !section.matches(selector)) continue;
      const title = [...section.children].find(node => node.tagName === 'H3');
      if (!title) continue;
      const fieldset = document.createElement('fieldset');
      for (const attribute of section.attributes) fieldset.setAttribute(attribute.name, attribute.value);
      const legend = document.createElement('legend');
      for (const attribute of title.attributes) legend.setAttribute(attribute.name, attribute.value);
      while (title.firstChild) legend.append(title.firstChild);
      title.replaceWith(legend);
      while (section.firstChild) fieldset.append(section.firstChild);
      section.replaceWith(fieldset);
    }
  }

  const dialogObserver = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) enhance(node);
    }
  });

  function observeDialog(dialog) {
    if (observed.has(dialog)) return;
    observed.add(dialog);
    dialogObserver.observe(dialog, { childList: true, subtree: true });
  }

  enhance(document.body);
  for (const dialog of document.querySelectorAll('dialog')) observeDialog(dialog);

  new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.tagName === 'DIALOG') {
          enhance(node);
          observeDialog(node);
        } else if (node.matches(selector) || node.children.length) {
          enhance(node);
          for (const dialog of node.querySelectorAll('dialog')) observeDialog(dialog);
        }
      }
    }
  }).observe(document.body, { childList: true });
})();
