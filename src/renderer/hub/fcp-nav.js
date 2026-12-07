/* Sidebar tidy-up: groups every menu item under a collapsible heading and turns the NEW pills into small dots.
   Runs after dashboard.js and fcp-extras.js. Items keep their own click handlers, they are only moved. */
(function () {
  'use strict';
  const GROUPS = [
    { id: 'main',   label: 'Main',            open: true,  items: ['overview', 'live', 'check', 'history', 'submissions', 'leaderboard'] },
    { id: 'news',   label: 'News & Media',    open: true,  items: ['newsfeed', 'videos', 'reels', 'podcast-search', 'social-intel', 'social'] },
    { id: 'tools',  label: 'Check Tools',     open: true,  items: ['decoder', 'forwardcheck', 'jobs', 'conflict'] },
    { id: 'play',   label: 'Play',            open: false, items: ['factplay', 'league'] },
    { id: 'vote',   label: 'Elections',       open: false, items: ['election-nl', 'election-global', 'results'] },
    { id: 'social', label: 'Fact Square',     open: false, items: ['activity', 'events'] },
    { id: 'acct',   label: 'Account',         open: true,  items: ['profile', 'teams', 'settings', 'help', 'moderation'] },
  ];
  const KEY = 'fcpNavGroups';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { saved = {}; }

  let css = `
.nav-group{margin:2px 0 4px}
.nav-group-head{display:flex;align-items:center;justify-content:space-between;width:100%;background:none;border:0;cursor:pointer;
  color:rgba(255,255,255,.5);font:800 10px/1 inherit;font-family:inherit;letter-spacing:1.2px;text-transform:uppercase;padding:13px 20px 7px}
.nav-group-head:hover{color:rgba(255,255,255,.85)}
.nav-group-head .chev{font-size:9px;transition:transform .15s;opacity:.7}
.nav-group.closed .chev{transform:rotate(-90deg)}
.nav-group.closed .nav-items{display:none}
.nav-group .nav-count{margin-left:6px;font-weight:700;color:rgba(255,255,255,.3)}
.nav-group .nav-item{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-top:8px;padding-bottom:8px}
.sidebar .nav-new-badge{font-size:0 !important;width:7px;height:7px;min-width:0;padding:0 !important;border-radius:50%;
  background:#60a5fa !important;display:inline-block;margin-left:8px;vertical-align:middle;box-shadow:0 0 0 3px rgba(96,165,250,.18)}
`;
  // Polish: readable icons, a footer that fits, no sideways scrollbar, a banner that stays out of the way.
  const polish = `
.sidebar{overflow-x:hidden}
.sidebar .nav-icon{background:rgba(255,255,255,.92);border-radius:7px;width:24px !important;height:24px;display:inline-flex;align-items:center;justify-content:center;font-size:13px !important}
.sidebar-footer{flex-direction:column !important;align-items:stretch !important;gap:6px !important}
.sidebar-footer .sidebar-btn{width:100%;flex:none;text-align:left;box-sizing:border-box}
.sidebar-footer .sidebar-version{text-align:center;margin-top:2px}
.wa-channel-banner{padding-right:96px !important}
`;
  css += polish;
  const st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  const keyOf = el => el.getAttribute('data-view') || el.getAttribute('data-nav') || '';

  function build() {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;
    const all = Array.from(sidebar.querySelectorAll('.nav-item')).filter(e => keyOf(e));
    if (!all.length) return;
    const map = new Map(all.map(e => [keyOf(e), e]));
    const firstLabel = sidebar.querySelector('.nav-section-label');
    const plainList = sidebar.querySelector(':scope > ul.nav');   // the desktop hub uses one flat list instead of labelled sections
    if (document.getElementById('nav-groups') || (!firstLabel && !plainList)) return;   // already grouped
    const wrap = document.createElement('div');
    wrap.id = 'nav-groups';
    const used = new Set();
    const make = g => {
      const els = g.items.map(k => map.get(k)).filter(Boolean);
      els.forEach(e => used.add(e));
      return { g, els };
    };
    const built = GROUPS.map(make);
    const rest = all.filter(e => !used.has(e));    // anything new that is not mapped yet
    if (rest.length) built.push({ g: { id: 'more', label: 'More', open: true }, els: rest });
    built.forEach(({ g, els }) => {
      if (!els.length) return;
      const box = document.createElement('div');
      box.className = 'nav-group';
      const isOpen = saved[g.id] !== undefined ? saved[g.id] : g.open;
      if (!isOpen && !els.some(e => e.classList.contains('active'))) box.classList.add('closed');
      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'nav-group-head';
      head.innerHTML = '<span></span><span class="chev">▼</span>';
      head.firstChild.textContent = g.label;
      head.addEventListener('click', () => {
        box.classList.toggle('closed');
        saved[g.id] = !box.classList.contains('closed');
        try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* storage blocked */ }
      });
      const items = document.createElement('div');
      items.className = 'nav-items';
      els.forEach(e => items.appendChild(e));
      box.appendChild(head); box.appendChild(items);
      wrap.appendChild(box);
    });
    if (firstLabel) {
      firstLabel.parentNode.insertBefore(wrap, firstLabel);
      sidebar.querySelectorAll('.nav-section-label').forEach(l => l.remove());
      sidebar.querySelectorAll('.nav-items').forEach(n => { if (!wrap.contains(n) && !n.children.length) n.remove(); });
    } else {
      wrap.style.cssText = 'flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:4px 8px';
      plainList.parentNode.insertBefore(wrap, plainList);
      plainList.style.display = 'none';
    }
  }

  // Items added later (by fcp-extras.js) are slotted into their group without rebuilding the whole menu.
  function slotLate() {
    const wrap = document.getElementById('nav-groups');
    if (!wrap) return;
    const boxes = Array.from(wrap.querySelectorAll('.nav-group'));
    const boxFor = label => boxes.find(b => b.querySelector('.nav-group-head span').textContent === label);
    const last = boxes[boxes.length - 1];
    // Every item goes to its own group, in the order listed above (late items may have landed next to another group's item).
    GROUPS.forEach(g => {
      const box = boxFor(g.label);
      if (!box) return;
      const holder = box.querySelector('.nav-items');
      g.items.forEach(k => {
        const e = document.querySelector('.sidebar .nav-item[data-view="' + k + '"], .sidebar .nav-item[data-nav="' + k + '"]');
        if (e) holder.appendChild(e);
      });
    });
    document.querySelectorAll('.sidebar .nav-item').forEach(e => {
      if (!wrap.contains(e) && keyOf(e) && last) last.querySelector('.nav-items').appendChild(e);
    });
  }

  // Opening an item always shows its group.
  document.addEventListener('click', ev => {
    const it = ev.target.closest && ev.target.closest('.nav-group .nav-item');
    if (it) it.closest('.nav-group').classList.remove('closed');
  });

  // NEW dots fade out 14 days after this browser first saw the item. The WhatsApp banner shows on Overview and Events only,
  // and once closed it stays away for 7 days.
  const DAY = 86400000;
  function tidyBadgesAndBanner() {
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem('fcpNavSeen') || '{}') || {}; } catch (e) { seen = {}; }
    const now = Date.now();
    document.querySelectorAll('.sidebar .nav-item').forEach(e => {
      const b = e.querySelector('.nav-new-badge');
      if (!b) return;
      const k = keyOf(e);
      if (!seen[k]) seen[k] = now;
      b.style.display = now - seen[k] > 14 * DAY ? 'none' : '';
    });
    try { localStorage.setItem('fcpNavSeen', JSON.stringify(seen)); } catch (e) { /* storage blocked */ }
    const ban = document.getElementById('wa-channel-banner');
    if (!ban) return;
    const act = document.querySelector('.sidebar .nav-item.active');
    const where = act ? keyOf(act) : 'overview';
    let closedAt = 0;
    try { closedAt = Number(localStorage.getItem('fcpWaClosed') || 0); } catch (e) { closedAt = 0; }
    ban.style.display = (['overview', 'events'].includes(where) && now - closedAt > 7 * DAY) ? '' : 'none';
  }
  document.addEventListener('click', ev => {
    if (ev.target.closest && ev.target.closest('#wa-close-btn')) { try { localStorage.setItem('fcpWaClosed', String(Date.now())); } catch (e) { /* storage blocked */ } }
    setTimeout(tidyBadgesAndBanner, 80);
  });

  function start() {
    build();
    tidyBadgesAndBanner();
    // fcp-extras registers its views a little after load, so group again once they exist.
    let n = 0;
    const t = setInterval(() => {
      const wrap = document.getElementById('nav-groups');
      if (!wrap) build(); else slotLate();
      tidyBadgesAndBanner();
      if (++n > 20) clearInterval(t);
    }, 500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 300));
  else setTimeout(start, 300);
})();
