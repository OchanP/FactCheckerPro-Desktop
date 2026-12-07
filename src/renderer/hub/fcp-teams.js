/**
 * FactChecker Pro Teams: organisations, members and the shared workspace.
 * One file for the browser extension dashboard and the desktop hub (keep both copies identical).
 * Talks to /api/orgs. Load after fcp-extras.js and before fcp-nav.js.
 */
(function () {
  'use strict';
  if (window.__fcpTeams) return;
  window.__fcpTeams = true;

  const IS_DESKTOP = !!(window.fc && window.fc.runtime);
  const BACKEND = 'https://factchecker-pro-production.up.railway.app';
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const el = html => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; };
  const ago = iso => { const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000); if (isNaN(m)) return ''; if (m < 60) return Math.max(1, m) + 'm ago'; if (m < 1440) return Math.floor(m / 60) + 'h ago'; return Math.floor(m / 1440) + 'd ago'; };

  async function token() { try { const r = await chrome.storage.sync.get('authToken'); return r.authToken || ''; } catch (_) { return ''; } }
  async function api(path, opts) {
    const { method = 'GET', body } = opts || {};
    if (IS_DESKTOP) {
      try { return (await window.fc.runtime.sendMessage({ type: 'FC_API', path, method, body })) || { ok: false, status: 0, data: {} }; }
      catch (_) { return { ok: false, status: 0, data: { error: 'Network error' } }; }
    }
    try {
      const t = await token();
      const res = await fetch(BACKEND + '/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: body ? JSON.stringify(body) : undefined });
      let data = {}; try { data = await res.json(); } catch (_) {}
      return { ok: res.ok, status: res.status, data };
    } catch (_) { return { ok: false, status: 0, data: { error: 'Network error' } }; }
  }

  const TYPES = { newsroom: 'Newsroom', ngo: 'NGO', school: 'School', government: 'Government', individual: 'Individual' };
  const KINDS = { headline: 'Headline', forward: 'Forward', job_offer: 'Job offer', claim: 'Claim' };
  const STATUS = { new: 'New', in_review: 'In review', approved: 'Approved', published: 'Published' };
  const RANK = { viewer: 1, editor: 2, admin: 3 };

  const css = `
.tm-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px}
.tm-bar .fx-select{min-width:200px}
.tm-pill{display:inline-block;font-size:11px;font-weight:800;border-radius:999px;padding:2px 9px;background:#e2e8f0;color:#334155;text-transform:uppercase;letter-spacing:.4px}
.tm-pill.new{background:#e0f2fe;color:#075985}.tm-pill.in_review{background:#fef3c7;color:#92400e}
.tm-pill.approved{background:#dcfce7;color:#166534}.tm-pill.published{background:#1d4ed8;color:#fff}
.tm-item{display:flex;gap:10px;justify-content:space-between;align-items:flex-start;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:11px 13px;margin:0 0 8px;cursor:pointer}
.tm-item:hover{border-color:#93c5fd}
.tm-item .t{font-weight:700;font-size:14px;color:#0f172a;line-height:1.35;overflow-wrap:anywhere}
.tm-meta{font-size:12px;color:#64748b;margin-top:3px}
.tm-mem{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:9px 0;border-bottom:1px solid #eef2f7}
.tm-mem:last-child{border-bottom:0}
.tm-cm{background:#f8fafc;border-radius:10px;padding:8px 10px;margin:6px 0;font-size:13.5px;overflow-wrap:anywhere}
.tm-code{font-family:ui-monospace,Consolas,monospace;font-size:12.5px;background:#0f172a;color:#e2e8f0;border-radius:10px;padding:10px;word-break:break-all;margin:8px 0}
.tm-err{color:#b91c1c;font-size:13px;margin:6px 0;min-height:18px}
`;

  function modal(html) {
    const m = el(`<div class="fx-modal"><div class="fx-sheet">${html}</div></div>`);
    m.addEventListener('click', e => { if (e.target === m) m.remove(); });
    document.body.appendChild(m);
    return m;
  }

  function init(root) {
    root.innerHTML = '<div class="fx-empty">Loading…</div>';
    const S = { orgs: [], org: null, tab: 'work', status: '', members: null };
    const save = () => { try { localStorage.setItem('fcpTeamOrg', S.org ? S.org.id : ''); } catch (_) {} };

    async function loadOrgs() {
      const r = await api('/orgs');
      if (r.status === 401 || r.status === 0 && !r.ok && !(r.data && r.data.organisations)) {
        root.innerHTML = '<div class="fx-empty">Sign in to use Teams. Open your profile and sign in, it takes a minute.</div>'; return;
      }
      if (!r.ok) { root.innerHTML = `<div class="fx-empty">${esc((r.data && r.data.error) || 'Could not load Teams')}</div>`; return; }
      S.orgs = r.data.organisations || [];
      let want = ''; try { want = localStorage.getItem('fcpTeamOrg') || ''; } catch (_) {}
      S.org = S.orgs.find(o => o.id === want) || S.orgs[0] || null;
      draw();
    }

    function draw() {
      if (!S.orgs.length) {
        root.innerHTML = `<style>${css}</style>
          <div class="fx-card"><h3>Work together on fact checks</h3>
            <p class="fx-sub">Create an organisation for your newsroom, NGO, school or team. Invite people, give them a role and keep every check in one shared workspace.</p>
            <div class="fx-row"><button class="fx-btn" id="tm-new">Create an organisation</button><button class="fx-btn sec" id="tm-join">I have an invite code</button></div></div>`;
        $('#tm-new', root).onclick = createOrg; $('#tm-join', root).onclick = joinOrg; return;
      }
      root.innerHTML = `<style>${css}</style>
        <div class="tm-bar">
          <select class="fx-select" id="tm-sel">${S.orgs.map(o => `<option value="${esc(o.id)}" ${o.id === S.org.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
          <span class="tm-pill">${esc(TYPES[S.org.type] || S.org.type)}</span><span class="tm-pill">${esc(S.org.role)}</span>
          <span style="flex:1"></span>
          <button class="fx-btn sec" id="tm-new">New organisation</button><button class="fx-btn sec" id="tm-join">Join with code</button>
        </div>
        <div class="fx-row"><button class="fx-chip ${S.tab === 'work' ? 'on' : ''}" data-t="work">Workspace</button><button class="fx-chip ${S.tab === 'members' ? 'on' : ''}" data-t="members">Members</button></div>
        <div id="tm-body"></div>`;
      $('#tm-sel', root).onchange = e => { S.org = S.orgs.find(o => o.id === e.target.value); S.members = null; save(); draw(); };
      $('#tm-new', root).onclick = createOrg; $('#tm-join', root).onclick = joinOrg;
      root.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { S.tab = b.dataset.t; draw(); });
      S.tab === 'work' ? drawWork() : drawMembers();
    }

    function createOrg() {
      const m = modal(`<h3>New organisation</h3>
        <div class="fx-row"><input class="fx-input" id="tm-name" maxlength="120" placeholder="Name" style="flex:1"></div>
        <div class="fx-row"><select class="fx-select" id="tm-type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="tm-err" id="tm-e"></div>
        <div class="fx-row"><button class="fx-btn" id="tm-ok">Create</button><button class="fx-btn sec" id="tm-x">Cancel</button></div>`);
      $('#tm-x', m).onclick = () => m.remove();
      $('#tm-ok', m).onclick = async () => {
        const r = await api('/orgs', { method: 'POST', body: { name: $('#tm-name', m).value, type: $('#tm-type', m).value } });
        if (!r.ok) { $('#tm-e', m).textContent = (r.data && r.data.error) || 'Could not create'; return; }
        m.remove(); S.orgs.push(r.data.organisation); S.org = r.data.organisation; S.members = null; S.tab = 'work'; save(); draw();
      };
    }

    function joinOrg() {
      const m = modal(`<h3>Join with an invite code</h3><p class="fx-sub">Paste the code you were sent. It only works for the email address on your account.</p>
        <div class="fx-row"><input class="fx-input" id="tm-tok" placeholder="Invite code" style="flex:1"></div>
        <div class="tm-err" id="tm-e"></div>
        <div class="fx-row"><button class="fx-btn" id="tm-ok">Join</button><button class="fx-btn sec" id="tm-x">Cancel</button></div>`);
      $('#tm-x', m).onclick = () => m.remove();
      $('#tm-ok', m).onclick = async () => {
        const r = await api('/orgs/invites/accept', { method: 'POST', body: { token: $('#tm-tok', m).value.trim() } });
        if (!r.ok) { $('#tm-e', m).textContent = (r.data && r.data.error) || 'Could not join'; return; }
        m.remove(); await loadOrgs();
        const joined = S.orgs.find(o => o.id === r.data.organisation.id); if (joined) { S.org = joined; save(); draw(); }
      };
    }

    // ── Workspace ──
    async function drawWork() {
      const body = $('#tm-body', root);
      const canEdit = RANK[S.org.role] >= RANK.editor;
      body.innerHTML = `<div class="fx-row">${['', 'new', 'in_review', 'approved', 'published'].map(s => `<button class="fx-chip ${S.status === s ? 'on' : ''}" data-s="${s}">${s ? STATUS[s] : 'All'}</button>`).join('')}
        <span style="flex:1"></span>${canEdit ? '<button class="fx-btn" id="tm-add">Add a check</button>' : ''}</div><div id="tm-list"><div class="fx-empty">Loading…</div></div>`;
      body.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { S.status = b.dataset.s; drawWork(); });
      if (canEdit) $('#tm-add', body).onclick = addItem;
      const r = await api(`/orgs/${S.org.id}/items?limit=100${S.status ? '&status=' + S.status : ''}`);
      const box = $('#tm-list', body); if (!box) return;
      if (!r.ok) { box.innerHTML = `<div class="fx-empty">${esc((r.data && r.data.error) || 'Could not load')}</div>`; return; }
      const items = r.data.items || [];
      box.innerHTML = items.length ? items.map(i => `<div class="tm-item" data-id="${esc(i.id)}"><div><div class="t">${esc(i.input)}</div>
        <div class="tm-meta">${esc(KINDS[i.kind] || i.kind)}${i.verdict ? ' · ' + esc(i.verdict) : ''} · ${esc(ago(i.created_at))}</div></div><span class="tm-pill ${esc(i.status)}">${esc(STATUS[i.status] || i.status)}</span></div>`).join('')
        : `<div class="fx-empty">Nothing here yet.${canEdit ? ' Use "Add a check" to save the first one.' : ''}</div>`;
      box.querySelectorAll('.tm-item').forEach(n => n.onclick = () => openItem(n.dataset.id));
    }

    function addItem() {
      const m = modal(`<h3>Add a check</h3><div class="fx-row"><select class="fx-select" id="tm-k">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <input class="fx-input" id="tm-v" maxlength="30" placeholder="Verdict (optional)" style="flex:1"></div>
        <textarea class="fx-area" id="tm-i" maxlength="20000" placeholder="The headline, message, offer or claim to check"></textarea>
        <div class="tm-err" id="tm-e"></div><div class="fx-row"><button class="fx-btn" id="tm-ok">Save</button><button class="fx-btn sec" id="tm-x">Cancel</button></div>`);
      $('#tm-x', m).onclick = () => m.remove();
      $('#tm-ok', m).onclick = async () => {
        const r = await api(`/orgs/${S.org.id}/items`, { method: 'POST', body: { kind: $('#tm-k', m).value, input: $('#tm-i', m).value, verdict: $('#tm-v', m).value || undefined } });
        if (!r.ok) { $('#tm-e', m).textContent = (r.data && r.data.error) || 'Could not save'; return; }
        m.remove(); drawWork();
      };
    }

    async function openItem(id) {
      const r = await api(`/orgs/${S.org.id}/items/${id}`);
      if (!r.ok) return;
      if (!S.members) { const mm = await api(`/orgs/${S.org.id}/members`); S.members = mm.ok ? mm.data : { members: [] }; }
      const it = r.data.item, canEdit = RANK[S.org.role] >= RANK.editor, isAdmin = S.org.role === 'admin';
      const m = modal(`<h3>${esc(KINDS[it.kind] || it.kind)}${it.verdict ? ' · ' + esc(it.verdict) : ''}</h3>
        <div class="tm-cm" style="white-space:pre-wrap">${esc(it.input)}</div>
        <div class="fx-row"><select class="fx-select" id="tm-st" ${canEdit ? '' : 'disabled'}>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === it.status ? 'selected' : ''} ${k === 'published' && !isAdmin ? 'disabled' : ''}>${v}</option>`).join('')}</select>
          <select class="fx-select" id="tm-as" ${canEdit ? '' : 'disabled'}><option value="">Unassigned</option>${(S.members.members || []).map(p => `<option value="${esc(p.id)}" ${p.id === it.assigned_to ? 'selected' : ''}>${esc(p.display_name || p.username)}</option>`).join('')}</select></div>
        <div id="tm-cms">${(r.data.comments || []).map(c => `<div class="tm-cm"><b>${esc(c.display_name || 'Member')}</b> <span class="fx-sub">${esc(ago(c.created_at))}</span><br>${esc(c.body)}</div>`).join('') || '<div class="fx-sub">No comments yet.</div>'}</div>
        ${canEdit ? '<textarea class="fx-area" id="tm-c" maxlength="4000" style="min-height:70px" placeholder="Add a comment"></textarea>' : ''}
        <div class="tm-err" id="tm-e"></div>
        <div class="fx-row">${canEdit ? '<button class="fx-btn" id="tm-sv">Save</button>' : ''}<button class="fx-btn sec" id="tm-x">Close</button></div>`);
      $('#tm-x', m).onclick = () => m.remove();
      if (canEdit) $('#tm-sv', m).onclick = async () => {
        const e = $('#tm-e', m); e.textContent = '';
        const p = await api(`/orgs/${S.org.id}/items/${id}`, { method: 'PATCH', body: { status: $('#tm-st', m).value, assigned_to: $('#tm-as', m).value || null } });
        if (!p.ok) { e.textContent = (p.data && p.data.error) || 'Could not save'; return; }
        const txt = $('#tm-c', m).value.trim();
        if (txt) { const c = await api(`/orgs/${S.org.id}/items/${id}/comments`, { method: 'POST', body: { body: txt } }); if (!c.ok) { e.textContent = (c.data && c.data.error) || 'Comment not saved'; return; } }
        m.remove(); drawWork();
      };
    }

    // ── Members ──
    async function drawMembers() {
      const body = $('#tm-body', root); body.innerHTML = '<div class="fx-empty">Loading…</div>';
      const r = await api(`/orgs/${S.org.id}/members`);
      if (!r.ok) { body.innerHTML = `<div class="fx-empty">${esc((r.data && r.data.error) || 'Could not load')}</div>`; return; }
      S.members = r.data; const isAdmin = S.org.role === 'admin', me = r.data.me;
      body.innerHTML = `<div class="fx-card"><h3>Members <span class="fx-sub">${r.data.members.length} of ${r.data.seats} seats</span></h3>
        ${r.data.members.map(p => `<div class="tm-mem"><div><b>${esc(p.display_name || p.username)}</b>${p.id === me ? ' <span class="fx-sub">(you)</span>' : ''}</div>
          <div class="fx-row" style="margin:0">${isAdmin ? `<select class="fx-select" data-r="${esc(p.id)}">${['admin', 'editor', 'viewer'].map(x => `<option ${x === p.role ? 'selected' : ''}>${x}</option>`).join('')}</select>` : `<span class="tm-pill">${esc(p.role)}</span>`}
          ${(isAdmin || p.id === me) ? `<button class="fx-btn sec" data-d="${esc(p.id)}">${p.id === me ? 'Leave' : 'Remove'}</button>` : ''}</div></div>`).join('')}
        <div class="tm-err" id="tm-e"></div></div>
        ${isAdmin ? `<div class="fx-card"><h3>Invite someone</h3><p class="fx-sub">They need a FactChecker Pro account with this email address. You get a one time code to send them yourself.</p>
          <div class="fx-row"><input class="fx-input" id="tm-em" type="email" placeholder="name@example.com" style="flex:1"><select class="fx-select" id="tm-ro"><option>viewer</option><option>editor</option><option>admin</option></select><button class="fx-btn" id="tm-inv">Create invite</button></div>
          <div id="tm-out"></div></div>
          <div class="fx-card"><h3>Activity log</h3><div id="tm-aud" class="fx-sub">Loading…</div></div>` : ''}`;
      body.querySelectorAll('[data-r]').forEach(s => s.onchange = async () => {
        const p = await api(`/orgs/${S.org.id}/members/${s.dataset.r}`, { method: 'PATCH', body: { role: s.value } });
        if (!p.ok) { $('#tm-e', body).textContent = (p.data && p.data.error) || 'Could not change'; drawMembers(); }
      });
      body.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => {
        const self = b.dataset.d === me;
        if (!confirm(self ? 'Leave this organisation?' : 'Remove this member?')) return;
        const p = await api(`/orgs/${S.org.id}/members/${b.dataset.d}`, { method: 'DELETE' });
        if (!p.ok) { $('#tm-e', body).textContent = (p.data && p.data.error) || 'Could not remove'; return; }
        if (self) { S.members = null; await loadOrgs(); } else drawMembers();
      });
      if (isAdmin) {
        $('#tm-inv', body).onclick = async () => {
          const p = await api(`/orgs/${S.org.id}/invites`, { method: 'POST', body: { email: $('#tm-em', body).value, role: $('#tm-ro', body).value } });
          const out = $('#tm-out', body);
          if (!p.ok) { out.innerHTML = `<div class="tm-err">${esc((p.data && p.data.error) || 'Could not invite')}</div>`; return; }
          out.innerHTML = `<div class="fx-sub">Send this code to ${esc($('#tm-em', body).value)}. It is shown once and works for 7 days.</div><div class="tm-code">${esc(p.data.token)}</div>
            <button class="fx-btn sec" id="tm-cp">Copy code</button>`;
          $('#tm-cp', body).onclick = () => { try { navigator.clipboard.writeText(p.data.token); $('#tm-cp', body).textContent = 'Copied'; } catch (_) {} };
        };
        api(`/orgs/${S.org.id}/audit`).then(a => {
          const box = $('#tm-aud', body); if (!box) return;
          const rows = (a.data && a.data.audit) || [];
          box.innerHTML = rows.length ? rows.slice(0, 25).map(x => `<div class="tm-meta">${esc(ago(x.created_at))} · ${esc(x.action)}${x.target ? ' · ' + esc(String(x.target).slice(0, 60)) : ''}</div>`).join('') : 'Nothing yet.';
        });
      }
    }

    loadOrgs();
  }

  // ── Register the view and the sidebar entry (same pattern as fcp-extras) ──
  function boot() {
    const anchor = document.getElementById('view-podcast-search') || document.querySelector('.view');
    if (!anchor || document.getElementById('view-teams')) return;
    const view = document.createElement(IS_DESKTOP ? 'section' : 'div');
    view.className = 'view'; view.id = 'view-teams';
    if (!IS_DESKTOP) view.innerHTML = '<div class="view-header"><div><h1 class="view-title">👥 Teams</h1><p class="view-subtitle">Work together: members, roles and a shared workspace of checks</p></div></div>';
    const root = document.createElement('div'); root.className = 'fx-root'; view.appendChild(root);
    anchor.parentNode.appendChild(view);
    const after = document.querySelector(IS_DESKTOP ? '.nav-item[data-nav="settings"], .nav-item[data-nav="profile"]' : '.nav-item[data-view="settings"], .nav-item[data-view="profile"]') || document.querySelector('.sidebar .nav-item');
    if (!after) return;
    const nav = IS_DESKTOP
      ? el('<li class="nav-item" data-nav="teams"><span class="nav-icon">👥</span> Teams <span class="nav-new-badge">NEW</span></li>')
      : el('<button class="nav-item" data-view="teams"><span class="nav-icon">👥</span> Teams <span class="nav-new-badge">NEW</span></button>');
    nav.addEventListener('click', () => { const f = window[IS_DESKTOP ? 'navigate' : 'switchView']; if (typeof f === 'function') f('teams'); });
    after.parentNode.insertBefore(nav, after);
    if (IS_DESKTOP && typeof VIEW_META !== 'undefined') VIEW_META.teams = ['👥 Teams', 'Work together: members, roles and a shared workspace of checks'];
    let first = true;
    const name = IS_DESKTOP ? 'navigate' : 'switchView';
    const orig = window[name];
    if (typeof orig === 'function') window[name] = function (id) {
      const r = orig.apply(this, arguments);
      if (id === 'teams') { if (first) { first = false; init(root); } else if (root.querySelector('#tm-body')) { /* keep state */ } }
      return r;
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
