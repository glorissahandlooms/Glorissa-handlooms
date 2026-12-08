/* ==========================================================
   GLORISSA – Truly Odisha | script.js
   Vanilla JavaScript (ES6+), no dependencies.
   Works with index.html and style.css as supplied.

   Modules (each is isolated, so one failure cannot stop the rest):
   A Navigation          B Scroll state + back to top   C Scroll reveal
   D Collections filter  E Inquiry bag + drawer         F Palette switcher
   G Gallery + lightbox  H Inquiry form                 I Link handling
   ========================================================== */
(() => {
  'use strict';

  /* ---------- Configuration ---------- */
  const CONFIG = {
    // Set this to a form service URL (for example a Formspree endpoint) to make
    // the enquiry form really send. While it is empty, nothing is sent and the
    // form offers WhatsApp / copy instead. A form action="" attribute or
    // data-endpoint="" attribute on the form also works.
    formEndpoint: '',
    storageKey: 'glorissa-inquiry-v1', // stores product ids only, no personal data
    fadeMs: 220,
    headerScrollPx: 24,
    topButtonScrollPx: 600,
    desktopNav: '(min-width: 1001px)'
  };

  /* ---------- Helpers ---------- */
  const qs = (sel, root = document) => root.querySelector(sel);
  const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const prefersReducedMotion = () => Boolean(motionQuery && motionQuery.matches);
  const normalize = (str) => String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const plural = (n, one, many) => (n === 1 ? one : many);

  const store = {
    get(key) { try { return window.localStorage.getItem(key); } catch (err) { return null; } },
    set(key, value) { try { window.localStorage.setItem(key, value); } catch (err) { /* storage unavailable */ } }
  };

  // Shared between modules without globals.
  const shared = { getInquiryItems: () => [] };

  // Polite screen-reader announcements. Uses the existing .visually-hidden class.
  let liveRegion = null;
  function announce(message) {
    if (!liveRegion) {
      liveRegion = document.createElement('div');
      liveRegion.className = 'visually-hidden';
      liveRegion.setAttribute('role', 'status');
      liveRegion.setAttribute('aria-live', 'polite');
      liveRegion.setAttribute('aria-atomic', 'true');
      document.body.appendChild(liveRegion);
    }
    liveRegion.textContent = '';
    window.setTimeout(() => { liveRegion.textContent = message; }, 60);
  }

  // Show or hide an element using the CSS state classes is-fading / is-hidden.
  const fadeTimers = new WeakMap();
  function setVisible(el, show) {
    window.clearTimeout(fadeTimers.get(el));
    const isHidden = el.classList.contains('is-hidden');
    if (show) {
      el.classList.remove('is-hidden');
      if (isHidden && !prefersReducedMotion()) {
        el.classList.add('is-fading');
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('is-fading')));
      } else {
        el.classList.remove('is-fading');
      }
      return;
    }
    if (isHidden) return;
    if (prefersReducedMotion()) {
      el.classList.add('is-hidden');
      return;
    }
    el.classList.add('is-fading');
    fadeTimers.set(el, window.setTimeout(() => {
      el.classList.add('is-hidden');
      el.classList.remove('is-fading');
    }, CONFIG.fadeMs));
  }

  /* ==========================================================
     A. NAVIGATION
     ========================================================== */
  function initNavigation() {
    const toggle = qs('#nav-toggle');
    const nav = qs('#main-nav');
    const header = qs('#site-header');
    if (!toggle || !nav) return;

    const isOpen = () => nav.classList.contains('is-open');
    const setOpen = (open, returnFocus = false) => {
      nav.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? 'Close' : 'Menu';
      if (!open && returnFocus) toggle.focus();
    };

    toggle.addEventListener('click', () => setOpen(!isOpen()));
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen()) setOpen(false, true);
    });
    document.addEventListener('click', (e) => {
      if (isOpen() && !(header || nav).contains(e.target)) setOpen(false);
    });

    if (window.matchMedia) {
      const mq = window.matchMedia(CONFIG.desktopNav);
      const onChange = () => { if (mq.matches) setOpen(false); };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
  }

  /* ==========================================================
     B. SCROLL STATE (header, back to top)
     ========================================================== */
  function initScrollState() {
    const header = qs('#site-header');
    const topBtn = qs('#back-to-top');
    let ticking = false;
    let topShown = null;

    const update = () => {
      ticking = false;
      const y = window.scrollY || window.pageYOffset;
      if (header) header.classList.toggle('is-scrolled', y > CONFIG.headerScrollPx);
      if (topBtn) {
        const show = y > CONFIG.topButtonScrollPx;
        if (show !== topShown) {
          topShown = show;
          topBtn.classList.toggle('is-shown', show);
          topBtn.tabIndex = show ? 0 : -1;
          topBtn.setAttribute('aria-hidden', String(!show));
        }
      }
    };

    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });
    update();

    if (topBtn) {
      topBtn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        const brand = qs('#brand a');
        if (brand) brand.focus({ preventScroll: true });
      });
    }
  }

  /* ==========================================================
     C. SCROLL REVEAL
     The HTML has no .reveal classes, so they are added here. Elements with
     their own CSS transitions (cards, chapters, gallery tiles) are excluded
     because .reveal would override those transitions.
     ========================================================== */
  function initReveal() {
    if (!('IntersectionObserver' in window) || prefersReducedMotion()) return; // content stays visible

    const selector = [
      '.section-inner > h2', '.section-intro', '.about-text', '.about-mosaic',
      '.collection-controls', '.collection-grid', '.heritage-block', '.timeline', '.regions',
      '.weaves-index', '.palette-switcher', '.process-step', '.technique-compare',
      '.craft-card', '.gi-table', '.supply-chain', '.global-topic', '.institutions',
      '.gallery-grid', '.inquiry-form', '.contact-details', '.map-embed', '.footer-statement'
    ].join(',');
    const targets = qsa(selector);
    if (!targets.length) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0 });

    targets.forEach((el) => { el.classList.add('reveal'); observer.observe(el); });
    document.documentElement.classList.add('js-ready');

    // Make sure nothing is hidden when printing.
    window.addEventListener('beforeprint', () => {
      qsa('.reveal').forEach((el) => el.classList.add('is-visible'));
    });
  }

  /* ==========================================================
     D. COLLECTIONS: search + category filter
     The price fieldset is disabled in the HTML and no card has price data,
     so price filtering is intentionally not implemented.
     ========================================================== */
  function initCollections() {
    const grid = qs('#collection-grid');
    if (!grid) return;
    const cards = qsa('.collection-card', grid);
    if (!cards.length) return;

    const searchInput = qs('#collection-search');
    const filterWrap = qs('#collection-filters');
    const emptyState = qs('#collection-empty');
    const filterButtons = filterWrap ? qsa('.filter-btn', filterWrap) : [];

    const entries = cards.map((card) => ({
      card,
      category: card.dataset.category || '',
      text: normalize([
        card.dataset.name, card.dataset.textile,
        ...qsa('h3, p', card).map((n) => n.textContent)
      ].join(' '))
    }));

    const state = { category: 'all', query: '' };

    function apply(shouldAnnounce) {
      const tokens = normalize(state.query).split(/\s+/).filter(Boolean);
      let shown = 0;
      entries.forEach((entry) => {
        const categoryOk = state.category === 'all' || entry.category === state.category;
        const textOk = tokens.every((t) => entry.text.includes(t));
        const match = categoryOk && textOk;
        if (match) shown += 1;
        setVisible(entry.card, match);
      });
      if (emptyState) emptyState.hidden = shown > 0;
      if (shouldAnnounce) {
        announce(shown ? `${shown} ${plural(shown, 'collection', 'collections')} shown.` : 'No collections match your search.');
      }
    }

    filterButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.classList.contains('is-active'))));
    if (filterWrap) {
      filterWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('.filter-btn');
        if (!btn) return;
        state.category = btn.dataset.filter || 'all';
        filterButtons.forEach((b) => {
          const on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', String(on));
        });
        apply(true);
      });
    }

    if (searchInput) {
      let timer;
      const run = () => {
        state.query = searchInput.value;
        apply(true);
      };
      searchInput.addEventListener('input', () => { window.clearTimeout(timer); timer = window.setTimeout(run, 160); });
      searchInput.addEventListener('search', run); // the clear (x) button
    }
  }

  /* ==========================================================
     E. INQUIRY BAG + DRAWER
     Stores only product ids in localStorage. No personal data.
     ========================================================== */
  function initInquiry() {
    const bagBtn = qs('#inquiry-bag-btn');
    const drawer = qs('#inquiry-drawer');
    const countEl = qs('#inquiry-count');
    const list = qs('#inquiry-list');
    const emptyMsg = qs('#inquiry-empty');
    const closeBtn = qs('#inquiry-drawer-close');
    const checkout = qs('#inquiry-checkout');

    const products = new Map();
    qsa('.collection-card').forEach((card) => {
      const add = qs('.btn-add-inquiry', card);
      const remove = qs('.btn-remove-inquiry', card);
      const id = add && add.dataset.productId;
      if (!id) return;
      const heading = qs('h3', card);
      const name = (heading ? heading.textContent : card.dataset.name || id).trim();
      products.set(id, { id, name, category: card.dataset.category || '', add, remove });
      add.setAttribute('aria-label', `Add ${name} to inquiry`);
      if (remove) remove.setAttribute('aria-label', `Remove ${name} from inquiry`);
    });
    if (!products.size) return;

    const readStored = () => {
      try {
        const parsed = JSON.parse(store.get(CONFIG.storageKey) || '[]');
        return Array.isArray(parsed)
          ? [...new Set(parsed.filter((id) => typeof id === 'string' && products.has(id)))]
          : [];
      } catch (err) { return []; }
    };
    let selected = readStored();

    const getItems = () => selected.map((id) => products.get(id));
    shared.getInquiryItems = getItems;

    function render() {
      products.forEach((p) => {
        const on = selected.includes(p.id);
        p.add.hidden = on && Boolean(p.remove);
        if (p.remove) p.remove.hidden = !on;
      });

      const n = selected.length;
      if (countEl) countEl.textContent = String(n);
      if (bagBtn) bagBtn.setAttribute('aria-label', `Inquiry bag, ${n} ${plural(n, 'piece', 'pieces')} selected`);

      if (list) {
        list.textContent = '';
        getItems().forEach((p) => {
          const li = document.createElement('li');
          const label = document.createElement('span');
          label.textContent = p.name;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.removeId = p.id;
          btn.textContent = 'Remove';
          btn.setAttribute('aria-label', `Remove ${p.name} from inquiry`);
          li.append(label, btn);
          list.appendChild(li);
        });
      }
      if (emptyMsg) emptyMsg.hidden = n > 0;
      if (checkout) checkout.hidden = n === 0;
    }

    function change(id, want) {
      if (!products.has(id) || selected.includes(id) === want) return false;
      selected = want ? [...selected, id] : selected.filter((x) => x !== id);
      store.set(CONFIG.storageKey, JSON.stringify(selected));
      render();
      document.dispatchEvent(new CustomEvent('glorissa:inquiry-change'));
      return true;
    }

    /* Drawer */
    const drawerOpen = () => Boolean(drawer) && !drawer.hidden;
    function openDrawer() {
      if (!drawer) return;
      drawer.hidden = false;
      if (bagBtn) bagBtn.setAttribute('aria-expanded', 'true');
      if (closeBtn) closeBtn.focus();
    }
    function closeDrawer(returnFocus = true) {
      if (!drawer || drawer.hidden) return;
      drawer.hidden = true;
      if (bagBtn) {
        bagBtn.setAttribute('aria-expanded', 'false');
        if (returnFocus) bagBtn.focus();
      }
    }

    if (bagBtn && drawer) {
      bagBtn.setAttribute('aria-expanded', 'false');
      bagBtn.addEventListener('click', () => (drawerOpen() ? closeDrawer() : openDrawer()));
    }
    if (closeBtn) closeBtn.addEventListener('click', () => closeDrawer());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawerOpen()) closeDrawer();
    });
    if (checkout) {
      checkout.addEventListener('click', () => {
        closeDrawer(false);
        window.setTimeout(() => {
          const first = qs('#inq-name');
          if (first) first.focus({ preventScroll: true });
        }, 500);
      });
    }

    /* Add / remove (event delegation) */
    document.addEventListener('click', (e) => {
      const addBtn = e.target.closest('.btn-add-inquiry');
      const removeBtn = e.target.closest('.btn-remove-inquiry');
      const btn = addBtn || removeBtn;
      const product = btn && products.get(btn.dataset.productId);
      if (!product) return;
      if (change(product.id, Boolean(addBtn))) {
        const next = addBtn ? product.remove : product.add; // keep keyboard focus on a visible button
        if (next && !next.hidden) next.focus();
        announce(addBtn ? `${product.name} added to your inquiry bag.` : `${product.name} removed from your inquiry bag.`);
      }
    });

    if (list) {
      list.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-remove-id]');
        if (!btn) return;
        const product = products.get(btn.dataset.removeId);
        if (change(btn.dataset.removeId, false) && product) {
          const nextBtn = qs('button[data-remove-id]', list);
          (nextBtn || closeBtn || bagBtn).focus();
          announce(`${product.name} removed from your inquiry bag.`);
        }
      });
    }

    // Keep several open tabs consistent.
    window.addEventListener('storage', (e) => {
      if (e.key !== CONFIG.storageKey) return;
      selected = readStored();
      render();
      document.dispatchEvent(new CustomEvent('glorissa:inquiry-change'));
    });

    render();
  }

  /* ==========================================================
     F. PALETTE SWITCHER (textile encyclopedia)
     Applies the chosen palette to the weave chapters only (#weaves).
     Clicking the active palette again restores each chapter's own palette.
     ========================================================== */
  function initPalettes() {
    const switcher = qs('#palette-switcher');
    const chapters = qsa('#weaves .weave-chapter');
    if (!switcher || !chapters.length) return;

    chapters.forEach((ch) => { ch.dataset.defaultPalette = ch.dataset.palette || 'sambalpuri'; });
    const buttons = qsa('.palette-btn', switcher);
    let current = null;

    const markActive = (palette) => {
      buttons.forEach((b) => {
        const on = b.dataset.palette === palette;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
      });
    };
    markActive(null); // chapters start in their authored palettes

    switcher.addEventListener('click', (e) => {
      const btn = e.target.closest('.palette-btn');
      if (!btn) return;
      const palette = btn.dataset.palette;
      if (current === palette) {
        current = null;
        chapters.forEach((ch) => { ch.dataset.palette = ch.dataset.defaultPalette; });
        markActive(null);
        announce('Original chapter palettes restored.');
      } else {
        current = palette;
        chapters.forEach((ch) => { ch.dataset.palette = palette; });
        markActive(palette);
        announce(`${btn.textContent.trim()} palette applied to the textile chapters.`);
      }
    });
  }

  /* ==========================================================
     G. GALLERY + LIGHTBOX
     ========================================================== */
  function initGallery() {
    const grid = qs('#gallery-grid');
    if (!grid) return;
    const items = qsa('.gallery-item', grid);
    if (!items.length) return;

    const filterWrap = qs('#gallery-filters');
    let active = 'all';
    const matches = (item) => active === 'all' || item.dataset.galleryCategory === active;
    const visibleItems = () => items.filter(matches);

    if (filterWrap) {
      const buttons = qsa('.gallery-filter', filterWrap);
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.classList.contains('is-active'))));
      filterWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('.gallery-filter');
        if (!btn) return;
        active = btn.dataset.galleryFilter || 'all';
        buttons.forEach((b) => {
          const on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', String(on));
        });
        items.forEach((item) => setVisible(item, matches(item)));
        const n = visibleItems().length;
        announce(`${n} ${plural(n, 'image', 'images')} shown.`);
      });
    }

    const dialog = qs('#lightbox');
    const img = qs('#lightbox-img');
    const caption = qs('#lightbox-caption');
    const prevBtn = qs('#lightbox-prev');
    const nextBtn = qs('#lightbox-next');
    const closeBtn = qs('#lightbox-close');
    if (!dialog || !img) return; // without a lightbox, links open the image normally

    qsa('.gallery-link', grid).forEach((link) => {
      const cap = qs('figcaption', link.closest('.gallery-item'));
      link.setAttribute('aria-haspopup', 'dialog');
      if (cap) link.setAttribute('aria-label', `View larger image: ${cap.textContent.trim()}`);
    });

    let list = [];
    let index = 0;
    let lastFocus = null;

    function show(i) {
      list = visibleItems();
      if (!list.length) return;
      index = (i + list.length) % list.length;
      const item = list[index];
      const link = qs('.gallery-link', item);
      const thumb = qs('img', item);
      const cap = qs('figcaption', item);
      img.src = link ? link.getAttribute('href') : thumb.currentSrc || thumb.src;
      img.alt = thumb ? thumb.alt : '';
      if (caption) {
        const text = cap ? cap.textContent.trim() : img.alt;
        caption.textContent = `${text} (${index + 1} of ${list.length})`;
      }
      const single = list.length < 2;
      [prevBtn, nextBtn].forEach((b) => {
        if (!b) return;
        b.disabled = single;
        b.style.visibility = single ? 'hidden' : 'visible'; // keeps the dialog grid layout intact
      });
      // Preload the neighbours for quick browsing.
      [index - 1, index + 1].forEach((n) => {
        const nb = list[(n + list.length) % list.length];
        const l = nb && qs('.gallery-link', nb);
        if (l) new Image().src = l.getAttribute('href');
      });
    }

    function lockScroll(lock) {
      const root = document.documentElement;
      if (lock) {
        const gap = window.innerWidth - root.clientWidth;
        root.style.overflow = 'hidden';
        if (gap > 0) document.body.style.paddingRight = `${gap}px`;
      } else {
        root.style.overflow = '';
        document.body.style.paddingRight = '';
      }
    }

    function open(item) {
      lastFocus = document.activeElement;
      show(visibleItems().indexOf(item));
      lockScroll(true);
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      if (closeBtn) closeBtn.focus();
    }

    function close() {
      if (typeof dialog.close === 'function') dialog.close();
      else { dialog.removeAttribute('open'); onClosed(); }
    }

    function onClosed() {
      lockScroll(false);
      if (lastFocus && document.contains(lastFocus) && typeof lastFocus.focus === 'function') lastFocus.focus();
    }

    grid.addEventListener('click', (e) => {
      const link = e.target.closest('.gallery-link');
      if (!link) return;
      e.preventDefault();
      open(link.closest('.gallery-item'));
    });

    if (prevBtn) prevBtn.addEventListener('click', () => show(index - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => show(index + 1));
    if (closeBtn) closeBtn.addEventListener('click', close);
    dialog.addEventListener('close', onClosed); // fires for Escape and close()
    dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); }); // click outside the image
    dialog.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); }
    });

    // Swipe left / right on touch screens.
    let touchX = null;
    let touchY = null;
    dialog.addEventListener('touchstart', (e) => {
      touchX = e.changedTouches[0].clientX;
      touchY = e.changedTouches[0].clientY;
    }, { passive: true });
    dialog.addEventListener('touchend', (e) => {
      if (touchX === null) return;
      const dx = e.changedTouches[0].clientX - touchX;
      const dy = e.changedTouches[0].clientY - touchY;
      touchX = touchY = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(index + (dx < 0 ? 1 : -1));
    }, { passive: true });
  }

  /* ==========================================================
     H. INQUIRY FORM
     No backend exists in the supplied files, so a valid enquiry is NOT
     reported as sent. It is prepared for WhatsApp / copying instead, unless
     CONFIG.formEndpoint (or form action / data-endpoint) is set.
     ========================================================== */
  function initForm() {
    const form = qs('#inquiry-form');
    if (!form) return;
    const status = qs('#form-status');
    const submitBtn = qs('#inquiry-submit');
    const interestSelect = qs('#inq-interest');
    const messageBox = qs('#inq-message');

    const rules = {
      'inq-name': (v) => (!v ? 'Please enter your name.' : v.length < 2 ? 'Please enter at least 2 characters.' : ''),
      'inq-phone': (v) => {
        if (!v) return 'Please enter a phone number we can reach you on.';
        if (!/^\+?[\d\s().-]+$/.test(v)) return 'Use digits only, with an optional + and spaces.';
        const digits = v.replace(/\D/g, '').length;
        return digits < 7 || digits > 15 ? 'Please enter a valid phone number (7 to 15 digits).' : '';
      },
      'inq-email': (v) => (v && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? 'Please enter a valid email address, such as name@example.com.' : ''),
      'inq-quantity': (v) => {
        if (!v) return '';
        if (/^[-+]?\d+(\.\d+)?$/.test(v) && !/^\+?[1-9]\d*$/.test(v)) return 'If you enter only a number, use a whole number of 1 or more.';
        return v.length > 1000 ? 'Please keep this under 1000 characters.' : '';
      },
      'inq-message': (v) => (v.length > 2000 ? 'Please keep your message under 2000 characters.' : '')
    };

    const fieldOf = (id) => qs(`#${id}`, form);

    function setError(field, message) {
      let note = qs(`#${field.id}-error`, form);
      if (!note) {
        note = document.createElement('p');
        note.id = `${field.id}-error`;
        note.className = 'field-error';
        field.insertAdjacentElement('afterend', note);
      }
      note.textContent = message;
      field.classList.add('has-error');
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', note.id);
    }

    function clearError(field) {
      const note = qs(`#${field.id}-error`, form);
      if (note) note.remove();
      field.classList.remove('has-error');
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    }

    function validateField(id) {
      const field = fieldOf(id);
      if (!field) return true;
      const message = rules[id](field.value.trim());
      if (message) setError(field, message);
      else clearError(field);
      return !message;
    }

    function setStatus(message, isError) {
      if (!status) return;
      status.textContent = message;
      status.classList.toggle('is-error', Boolean(isError));
    }

    // Validate when leaving a field that has content or an error, and clear errors as they are fixed.
    form.addEventListener('focusout', (e) => {
      const id = e.target.id;
      if (rules[id] && (e.target.value.trim() || e.target.classList.contains('has-error'))) validateField(id);
    });
    form.addEventListener('input', (e) => {
      const id = e.target.id;
      if (rules[id] && e.target.classList.contains('has-error')) validateField(id);
    });

    /* Pre-fill from the inquiry bag, without overwriting what the visitor typed. */
    const interestByCategory = {
      heritage: 'Odisha heritage weaves', silk: 'Silk sarees', cotton: 'Cotton sarees',
      pattachitra: 'Pattachitra', fabrics: 'Fabrics and dupattas', mens: "Men's ethnic wear",
      suits: 'Suit sets and dress materials', handicrafts: 'Handicrafts'
    };
    let autoMessage = '';
    let autoInterest = '';

    function syncFromInquiry() {
      const items = shared.getInquiryItems();
      if (messageBox && (messageBox.value.trim() === '' || messageBox.value === autoMessage)) {
        autoMessage = items.length ? `I would like to enquire about: ${items.map((i) => i.name).join(', ')}.` : '';
        messageBox.value = autoMessage;
      }
      if (interestSelect && (interestSelect.value === '' || interestSelect.value === autoInterest)) {
        const categories = [...new Set(items.map((i) => i.category))];
        const option = categories.length === 1 ? interestByCategory[categories[0]] : '';
        const valid = option && qsa('option', interestSelect).some((o) => o.value === option);
        autoInterest = valid ? option : '';
        interestSelect.value = autoInterest;
      }
    }
    document.addEventListener('glorissa:inquiry-change', syncFromInquiry);
    syncFromInquiry();

    /* Collect and describe the enquiry */
    const valueOf = (id) => {
      const el = fieldOf(id);
      return el ? el.value.trim() : '';
    };

    function collect() {
      return {
        name: valueOf('inq-name'),
        phone: valueOf('inq-phone'),
        email: valueOf('inq-email'),
        interest: valueOf('inq-interest'),
        quantity: valueOf('inq-quantity'),
        message: valueOf('inq-message'),
        items: shared.getInquiryItems().map((i) => i.name)
      };
    }

    function summarise(d) {
      const lines = ['Enquiry for GLORISSA (Truly Odisha)', `Name: ${d.name}`, `Phone: ${d.phone}`];
      if (d.email) lines.push(`Email: ${d.email}`);
      if (d.interest) lines.push(`Interest: ${d.interest}`);
      if (d.items.length) lines.push(`Selected collections: ${d.items.join(', ')}`);
      if (d.quantity) lines.push(`Quantity / details: ${d.quantity}`);
      if (d.message && d.message !== autoMessage) lines.push(`Message: ${d.message}`);
      return lines.join('\n');
    }

    const telLink = qs('#contact-details a[href^="tel:"]');
    const whatsappNumber = telLink ? telLink.getAttribute('href').replace(/\D/g, '') : '';

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (err) {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        area.remove();
        return ok;
      }
    }

    // No backend: say so plainly and offer the real options that do exist.
    function showManualOptions(summary, lead, isError) {
      if (!status) return;
      status.textContent = '';
      status.classList.toggle('is-error', Boolean(isError));
      status.append(document.createTextNode(lead));
      status.append(document.createElement('br'));

      if (whatsappNumber) {
        const wa = document.createElement('a');
        wa.className = 'btn btn-gold';
        wa.href = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(summary)}`;
        wa.target = '_blank';
        wa.rel = 'noopener noreferrer';
        wa.textContent = 'Send via WhatsApp';
        wa.style.margin = '1rem 0.8rem 0 0';
        status.append(wa);
      }
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'btn btn-secondary';
      copy.textContent = 'Copy enquiry text';
      copy.addEventListener('click', async () => {
        const ok = await copyText(summary);
        copy.textContent = ok ? 'Copied' : 'Copy failed, select the text manually';
        announce(ok ? 'Enquiry text copied to the clipboard.' : 'Could not copy the enquiry text.');
        window.setTimeout(() => { copy.textContent = 'Copy enquiry text'; }, 2500);
      });
      status.append(copy);
    }

    async function submitToEndpoint(endpoint, data) {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...data, items: data.items.join(', ') })
      });
      if (!response.ok) throw new Error(`Form service responded with ${response.status}`);
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const results = Object.keys(rules).map((id) => ({ id, ok: validateField(id) }));
      const firstBad = results.find((r) => !r.ok);
      if (firstBad) {
        setStatus('Please correct the highlighted fields and try again.', true);
        const field = fieldOf(firstBad.id);
        if (field) field.focus();
        return;
      }

      const data = collect();
      const summary = summarise(data);
      const endpoint = CONFIG.formEndpoint || form.getAttribute('action') || form.dataset.endpoint || '';

      if (!endpoint) {
        showManualOptions(
          summary,
          'Your details look complete, but this form is not connected to an email or form service yet, so nothing has been sent. You can send the enquiry on WhatsApp or copy it.',
          false
        );
        return;
      }

      if (submitBtn) { submitBtn.disabled = true; submitBtn.setAttribute('aria-busy', 'true'); }
      setStatus('Sending your enquiry…', false);
      try {
        await submitToEndpoint(endpoint, data);
        form.reset();
        autoMessage = '';
        autoInterest = '';
        syncFromInquiry();
        setStatus('Thank you. Your enquiry has been sent, and we will reply on the phone number or email you gave.', false);
      } catch (err) {
        showManualOptions(summary, 'Sorry, your enquiry could not be sent just now. Please try WhatsApp or copy it instead.', true);
      } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.removeAttribute('aria-busy'); }
      }
    });
  }

  /* ==========================================================
     I. LINKS
     ========================================================== */
  function initLinks() {
    // External links open safely in a new tab.
    qsa('a[href^="http"]').forEach((a) => {
      try {
        if (new URL(a.href).origin !== window.location.origin) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
      } catch (err) { /* ignore malformed URLs */ }
    });

    // Placeholder links (href="#", such as the Facebook link) should not jump to the top.
    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[href="#"]');
      if (link) e.preventDefault();
    });
  }

  /* ---------- Start ---------- */
  function init() {
    [initNavigation, initScrollState, initReveal, initCollections, initInquiry,
      initPalettes, initGallery, initForm, initLinks].forEach((fn) => {
      try { fn(); } catch (err) { console.error(`[GLORISSA] ${fn.name} failed:`, err); }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
document.addEventListener("DOMContentLoaded", function () {
  var imgs = document.querySelectorAll("img");
  var i = 0;
  while (i < imgs.length) {
    imgs[i].addEventListener("error", function () {
      this.style.display = "none";
    });
    i++;
  }
});
