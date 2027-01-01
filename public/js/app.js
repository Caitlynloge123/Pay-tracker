/*
 * Switches between the two pages of the app, Track My Income (#income) and My Why Plan (#my-why),
 * using the address's #name so each can be bookmarked.
 */
(function () {
  'use strict';

  const VIEWS = { income: 'view-income', 'my-why': 'view-why' };

  function show() {
    const name = location.hash.slice(1);
    // A jump to a spot inside a page (like #summary) keeps the page that's showing.
    if (name && !VIEWS[name] && document.getElementById(name)) return;
    const key = VIEWS[name] ? name : 'income';
    Object.keys(VIEWS).forEach((k) => { document.getElementById(VIEWS[k]).hidden = k !== key; });
    document.querySelectorAll('[data-view-link]').forEach((a) => {
      if (a.dataset.viewLink === key) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.body.classList.toggle('has-minibar', key === 'income');
    document.title = (key === 'income' ? 'Track My Income' : 'My Why Plan') + ' · Commission Tracker';
    if (VIEWS[name]) window.scrollTo(0, 0);
    window.dispatchEvent(new CustomEvent('ct:view', { detail: key }));
  }

  window.addEventListener('hashchange', show);
  show();
})();
