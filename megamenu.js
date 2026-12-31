// Gacha Charm — Nike-style Text-Only Mega Menu for "Móc khóa" (shared across index, category & product pages)
(function () {
  const S = window.GCShared;
  if (!S?.MEGA_MENU_DATA) return;

  const panel = document.getElementById('megaMenuPanel');
  const panelInner = document.getElementById('megaMenuInner');
  const backdrop = document.getElementById('megaBackdrop');
  const mobileHost = document.getElementById('mobileMegaMenu');
  const triggers = Array.from(document.querySelectorAll('[data-mega-trigger]'));

  if (!panel || !panelInner || triggers.length === 0) return;

  let activeKey = null;
  let closeTimer = null;

  function renderPanel(key) {
    const data = S.MEGA_MENU_DATA[key];
    if (!data) return;

    const colCount = data.columns.length;
    const colsHTML = data.columns
      .map(
        (col) => `
          <div class="mega-col">
            <h3 class="mega-col-title">${S.escapeHTML(col.title)}</h3>
            <ul class="mega-col-list">
              ${col.items
                .map((item) => {
                  const href = S.buildTopicUrl(item);
                  return `
                    <li>
                      <a class="mega-link ${item.accent ? 'is-accent' : ''}" href="${S.escapeHTML(href)}">
                        ${S.escapeHTML(item.label)}
                      </a>
                    </li>
                  `;
                })
                .join('')}
            </ul>
          </div>
        `
      )
      .join('');

    panelInner.innerHTML = `<div class="mega-cols" style="--mega-cols:${colCount}">${colsHTML}</div>`;
  }

  function setTriggerState(key) {
    triggers.forEach((el) => {
      const isOpen = el.dataset.megaTrigger === key;
      el.classList.toggle('is-mega-open', isOpen);
      el.setAttribute('aria-expanded', String(isOpen));
    });
  }

  function openMenu(key) {
    if (!S.MEGA_MENU_DATA[key]) return;
    clearTimeout(closeTimer);
    if (window.matchMedia('(max-width: 960px)').matches) return;
    activeKey = key;
    renderPanel(key);
    panel.hidden = false;
    if (backdrop) backdrop.hidden = false;
    setTriggerState(key);
  }

  function closeMenu() {
    clearTimeout(closeTimer);
    activeKey = null;
    panel.hidden = true;
    if (backdrop) backdrop.hidden = true;
    setTriggerState(null);
  }

  function scheduleClose() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(closeMenu, 140);
  }

  triggers.forEach((el) => {
    const key = el.dataset.megaTrigger;
    el.setAttribute('aria-haspopup', 'true');
    el.setAttribute('aria-expanded', 'false');
    el.addEventListener('mouseenter', () => openMenu(key));
    el.addEventListener('focus', () => openMenu(key));
    el.addEventListener('mouseleave', scheduleClose);
  });

  panel.addEventListener('mouseenter', () => clearTimeout(closeTimer));
  panel.addEventListener('mouseleave', scheduleClose);

  if (backdrop) {
    backdrop.addEventListener('mouseenter', closeMenu);
    backdrop.addEventListener('click', closeMenu);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeKey) closeMenu();
  });

  window.addEventListener('resize', () => {
    if (window.matchMedia('(max-width: 960px)').matches && activeKey) closeMenu();
  });

  // Mobile accordion (ONLY "Móc khóa", navigating directly to category.html)
  if (mobileHost) {
    mobileHost.innerHTML = Object.entries(S.MEGA_MENU_DATA)
      .map(
        ([, data]) => `
          <details class="mobile-mega-group">
            <summary class="mobile-link mobile-mega-summary">
              <span>${S.escapeHTML(data.label)}</span>
              <span class="mobile-mega-caret" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
              </span>
            </summary>
            <div class="mobile-mega-body">
              ${data.columns
                .map(
                  (col) => `
                    <div class="mobile-mega-col">
                      <p class="mobile-mega-title">${S.escapeHTML(col.title)}</p>
                      <div class="mobile-mega-chips">
                        ${col.items
                          .map((item) => {
                            const href = S.buildTopicUrl(item);
                            return `<a class="mobile-mega-chip ${item.accent ? 'is-accent' : ''}" href="${S.escapeHTML(href)}">${S.escapeHTML(item.label)}</a>`;
                          })
                          .join('')}
                      </div>
                    </div>
                  `
                )
                .join('')}
            </div>
          </details>
        `
      )
      .join('');
  }
})();
