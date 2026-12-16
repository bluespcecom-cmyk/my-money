'use strict';
/* ---------- helpers ---------- */
const $ = (s, e = document) => e.querySelector(s);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const mk = d => d.slice(0, 7);
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const mLabel = m => MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4);
const dLabel = d => `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Money is stored as integer paise so there are no floating-point errors.
const toP = v => Math.round(Number(String(v ?? '').replace(/,/g, '').trim()) * 100);
const p2s = p => (p % 100 ? (p / 100).toFixed(2) : String(p / 100));
const inr = p => (p < 0 ? '-' : '') + '₹' + (Math.abs(p) / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
const pct = (u, l) => (l > 0 ? Math.round(u / l * 100) : 0);
const sum = l => l.reduce((s, t) => s + t.amount, 0);
const bar = (u, l) => { const p = l > 0 ? u / l * 100 : 0; return `<div class="bar ${p >= 100 ? 'over' : p >= 80 ? 'warn' : ''}"><i style="width:${Math.min(100, p)}%"></i></div>`; };
const fld = (l, n, v = '', a = '') => `<label>${l}<input name="${n}" value="${esc(v)}" ${a}></label>`;
const sel = (l, n, opts, v) => `<label>${l}<select name="${n}">${opts.map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const MONEY = 'inputmode="decimal" autocomplete="off"';

/* ---------- state ---------- */
const S = { meta: {}, members: [], accounts: [], cats: [], txs: [], budgets: [], goals: [], loans: [], parties: [], khata: [] };
const ST = { view: 'home', month: mk(today()), edit: null, addType: 'expense', back: 'home', f: { q: '', month: mk(today()), type: '', cat: '', mem: '', acc: '', scope: '', sort: '' }, hback: '', party: null, kq: '' };
try { ST.hide = localStorage.getItem('mm-hide') === '1'; } catch { ST.hide = false; }
const DEF_CATS = [['c-groc','Groceries','expense'],['c-home','Home & Utilities','expense'],['c-trans','Transport','expense'],['c-health','Health','expense'],['c-food','Food & Dining','expense'],['c-edu','Education','expense'],['c-shop','Shopping','expense'],['c-emi','EMI & Loans','expense'],['c-oth','Others','expense'],['i-sal','Salary','income'],['i-bus','Business','income'],['i-free','Freelance','income'],['i-oth','Other income','income']];

async function load() {
  const [m, mem, acc, cat, tx, bu, go, lo, pa, kh] = await Promise.all(['meta','members','accounts','categories','transactions','budgets','goals','loans','parties','khata'].map(DB.all));
  S.meta = Object.fromEntries(m.map(x => [x.key, x.value]));
  Object.assign(S, { members: mem, accounts: acc, cats: cat, txs: tx, budgets: bu, goals: go, loans: lo, parties: pa, khata: kh });
}
const active = (l, cur) => l.filter(x => !x.archived || x.id === cur);
const catName = id => (S.cats.find(c => c.id === id) || { name: 'Deleted category' }).name;
const memName = id => (S.members.find(c => c.id === id) || { displayName: 'Unknown' }).displayName;
const accName = id => (S.accounts.find(c => c.id === id) || { name: 'Unknown' }).name;
const inc = l => sum(l.filter(t => t.type === 'income'));
const exp = l => sum(l.filter(t => t.type === 'expense'));
const balOf = a => { const l = S.txs.filter(t => t.accountId === a.id); return a.openingBalance + inc(l) - exp(l); };
const mTx = m => S.txs.filter(t => mk(t.date) === m);
const budgetOf = m => S.budgets.find(b => b.monthKey === m);
const activeLoans = () => S.loans.filter(l => l.outstanding > 0);
function nextDue(l) {
  const n = new Date(); let y = n.getFullYear(), m = n.getMonth();
  if (l.paidMonth === mk(today())) { m++; if (m > 11) { m = 0; y++; } }
  return `${y}-${pad(m + 1)}-${pad(Math.min(l.dueDay, new Date(y, m + 1, 0).getDate()))}`;
}
const daysTo = d => Math.round((new Date(d) - new Date(today())) / 864e5);
const dueText = l => { const d = nextDue(l), n = daysTo(d); return n < 0 ? `Overdue since ${dLabel(d)}` : n === 0 ? 'Due today' : `Due ${dLabel(d)} (${n} day${n > 1 ? 's' : ''})`; };

/* ---------- ui plumbing ---------- */
function toast(msg, label, fn) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${label ? `<button>${esc(label)}</button>` : ''}`; t.hidden = true; void t.offsetWidth; t.hidden = false;
  if (label) $('button', t).onclick = fn;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), label ? 15000 : 2500);
}
function sheet(title, body, submit, cta = 'Save') {
  const s = $('#sheet');
  s.innerHTML = `<div class="sh" role="dialog" aria-label="${esc(title)}"><h2 style="margin-top:0">${esc(title)}</h2><form novalidate>${body}<p class="err" id="se"></p><div class="two"><button type="button" class="btn alt" data-a="close">Cancel</button><button class="btn">${cta}</button></div></form></div>`;
  s.hidden = false;
  $('form', s).onsubmit = async e => {
    e.preventDefault();
    const r = await submit(new FormData(e.target));
    if (r) $('#se').textContent = r; else { s.hidden = true; await load(); render(); }
  };
}
function go(v) { ST.view = v; render(true); window.scrollTo(0, 0); }
const TAB = { home: 'home', add: 'add', reports: 'reports', history: 'history' };
function render(anim) {
  if (!S.meta.setupDone) ST.view = 'welcome';
  $('#app').innerHTML = `<div class="view${anim ? ' in' : ''}">${VIEWS[ST.view]()}</div>`;
  $('#nav').hidden = ST.view === 'welcome';
  const tab = TAB[ST.view] || 'more';
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', (b.dataset.v || b.dataset.a) === tab));
  if (ST.view === 'history') $('#hl').innerHTML = histList();
  if (anim) countUp();
}
const head = (title, back) => `<header class="top"><div>${back ? `<button class="back" data-a="go" data-v="${back}">‹ Back</button>` : ''}<h1>${title}</h1></div></header>`;
const monthPick = () => `<label class="sub" style="margin:0">Month<input type="month" id="mon" value="${ST.month}"></label>`;
const empty = (t, btn) => `<div class="empty"><p>${t}</p>${btn || ''}</div>`;
const txRow = t => `<button class="tx" data-a="edit" data-id="${t.id}"><span class="tt"><b>${esc(catName(t.categoryId))}</b><small>${esc(t.note || '')}${t.note ? ' · ' : ''}${t.scope === 'shared' ? 'Family Shared' : 'Personal'} · ${esc(memName(t.memberId))} · ${esc(accName(t.accountId))}</small></span><em class="${t.type === 'income' ? 'pos' : 'neg'}">${t.type === 'income' ? '+' : '-'}${inr(t.amount)}</em></button>`;
const sortTx = l => l.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
const goalCard = g => `<div class="box sel"><div class="line" style="border:0;padding:0"><b>${esc(g.title)}</b><span>${pct(g.savedAmount, g.targetAmount)}%</span></div>${bar(g.savedAmount, g.targetAmount)}<small>${inr(g.savedAmount)} of ${inr(g.targetAmount)} · ${g.savedAmount >= g.targetAmount ? 'Goal reached' : inr(g.targetAmount - g.savedAmount) + ' to go'}${g.targetDate ? ' · by ' + dLabel(g.targetDate) : ''}</small></div>`;
const loanLine = l => `<div class="box sel"><div class="line" style="border:0;padding:0"><b>${esc(l.lender)}</b><span>${inr(l.emi)}/month</span></div><small>${dueText(l)} · Outstanding ${inr(l.outstanding)}</small></div>`;
const pBal = id => S.khata.filter(k => k.partyId === id).reduce((t, k) => t + (k.type === 'gave' ? k.amount : -k.amount), 0);
const kTot = () => { let g = 0, o = 0; S.parties.forEach(p => { const b = pBal(p.id); if (b > 0) g += b; else o -= b; }); return [g, o]; };
const balCell = b => b > 0 ? `<span class="kb pos">${inr(b)}<small>You will get</small></span>` : b < 0 ? `<span class="kb neg">${inr(-b)}<small>You will give</small></span>` : '<span class="kb sub">Settled</span>';
function khataBox() {
  const [g, o] = kTot();
  return `<button class="menu" data-a="go" data-v="khata">Khata (Lena–Dena)<small>${S.parties.length ? `You will get <b class="pos">${inr(g)}</b> · You will give <b class="neg">${inr(o)}</b>` : 'Track money you lend to or owe other people'}</small></button>`;
}
function kList() {
  const q = ST.kq.trim().toLowerCase(), ps = S.parties.filter(p => p.name.toLowerCase().includes(q)).sort((a, b) => Math.abs(pBal(b.id)) - Math.abs(pBal(a.id)));
  if (!S.parties.length) return empty('No parties yet. Add a person you lend to or borrow from.');
  if (!ps.length) return empty('No party matches your search.');
  return ps.map(p => `<button class="tx" data-a="open" data-id="${p.id}"><span class="tt"><b>${esc(p.name)}</b><small>${esc(p.phone || 'No phone')}</small></span>${balCell(pBal(p.id))}</button>`).join('');
}
function budgetBox(m) {
  const b = budgetOf(m), spent = exp(mTx(m));
  if (!b || !b.totalLimit) return `<div class="box"><b style="font-size:1rem">No budget set for ${mLabel(m)}</b><button class="btn sm" style="margin-top:8px" data-a="budget">Set budget</button></div>`;
  const p = pct(spent, b.totalLimit);
  return `<div class="box"><div class="line" style="border:0;padding:0"><b style="font-size:1rem">Monthly budget</b><span>${p}% used</span></div>${bar(spent, b.totalLimit)}<small>${inr(spent)} of ${inr(b.totalLimit)} · ${spent > b.totalLimit ? `<span class="neg">Over budget by ${inr(spent - b.totalLimit)}</span>` : (p >= 80 ? '<span class="neg">Near limit · </span>' : '') + inr(b.totalLimit - spent) + ' left'}</small></div>`;
}

function countUp() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('[data-cnt]').forEach(el => {
    const to = +el.dataset.cnt, t0 = performance.now();
    const f = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = inr(k < 1 ? Math.round(to * (1 - Math.pow(1 - k, 3)) / 100) * 100 : to); if (k < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
}
const tick = () => new Promise(r => {
  const d = document.createElement('div'); d.id = 'tick';
  d.innerHTML = '<svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M14 27l8 8 16-17"/></svg>';
  document.body.append(d); setTimeout(() => { d.remove(); r(); }, 1000);
});
/* ---------- views ---------- */
const VIEWS = {
  welcome() {
    return `<div class="welcome"><img src="icons/icon-192.png" width="72" height="72" alt="" style="margin-top:8px"><h1 style="font-size:2rem;margin-top:8px">MY MONEY</h1><p class="sub">Family Finance Manager</p><h2>Manage your family finances</h2><p class="sub">Track income and expenses, set budgets, plan savings and keep EMIs in view.</p>
<form id="setup" novalidate>${fld('Family name (optional)', 'family', '', 'maxlength="40"')}
<label>Family members (one per line)<textarea name="members" rows="3">Self</textarea></label>
<h3 style="margin-top:18px">Accounts and opening balances (₹)</h3>${['Cash','Bank','UPI','Other'].map(a => fld(a, 'a_' + a, '', MONEY + ' placeholder="0"')).join('')}
<div class="notice">Your data stays on this phone and browser only. There is no cloud backup or sync, so export a JSON backup from More regularly.</div>
<p class="err" id="se"></p><button class="btn">Get started</button></form></div>`;
  },
  home() {
    const m = ST.month, l = mTx(m), i = inc(l), e = exp(l), accs = S.accounts.filter(a => !a.archived), tot = accs.reduce((s, a) => s + balOf(a), 0);
    const h = new Date().getHours(), recent = sortTx([...S.txs]).slice(0, 5);
    const goals = S.goals.filter(g => g.status !== 'archived').slice(0, 2), loans = [...activeLoans()].sort((a, b) => nextDue(a).localeCompare(nextDue(b))).slice(0, 2);
    return `<header class="top"><div><p class="sub">${h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}</p><h1>${esc(S.meta.family || 'My Family')}</h1></div>${monthPick()}</header>
<section class="hero"><div class="line" style="border:0;padding:0"><p>Total balance</p><button class="eye" data-a="eye">${ST.hide ? 'Show' : 'Hide'}</button></div><strong class="big" ${ST.hide ? '' : `data-cnt="${tot}"`}>${ST.hide ? '₹ ••••••' : inr(tot)}</strong><small>Opening balances + income − expenses, all accounts</small></section>
<div class="two" style="margin-top:12px"><div class="box"><p class="sub">Income</p><b class="pos" data-cnt="${i}">${inr(i)}</b></div><div class="box"><p class="sub">Expenses</p><b class="neg" data-cnt="${e}">${inr(e)}</b></div></div>
<div class="box"><p class="sub">Net savings in ${mLabel(m)}</p><b class="${i - e < 0 ? 'neg' : 'pos'}" data-cnt="${i - e}">${inr(i - e)}</b></div>
${budgetBox(m)}
${khataBox()}
<div class="two"><button class="btn" data-a="add" data-t="income">+ Add income</button><button class="btn alt" data-a="add" data-t="expense">+ Add expense</button></div>
<h2>Recent transactions</h2>${recent.length ? recent.map(txRow).join('') + '<button class="btn alt" data-a="go" data-v="history">View all transactions</button>' : empty('No transactions yet. Add your first income or expense.', '<button class="btn" data-a="add" data-t="expense">Add first transaction</button>')}
<h2>Savings goals</h2>${goals.length ? goals.map(goalCard).join('') : `<p class="sub">No goals yet.</p>`}<button class="btn alt" data-a="go" data-v="goals">Manage goals</button>
<h2>Upcoming EMIs</h2>${loans.length ? loans.map(loanLine).join('') : `<p class="sub">No loans tracked.</p>`}<button class="btn alt" data-a="go" data-v="loans">Manage loans</button>`;
  },
  add() {
    const t = ST.edit || { type: ST.addType, date: today(), scope: 'personal' };
    return `${head(ST.edit ? 'Edit transaction' : 'Add transaction', ST.edit ? ST.back : '')}
<form id="txf" novalidate>
<div class="seg"><label><input type="radio" name="type" value="income" ${t.type === 'income' ? 'checked' : ''}>Income</label><label><input type="radio" name="type" value="expense" ${t.type === 'expense' ? 'checked' : ''}>Expense</label></div>
${fld('Amount (₹) *', 'amount', t.amount ? p2s(t.amount) : '', MONEY + ' placeholder="0"')}<small class="err" data-e="amount"></small>
<label>Category *<select name="cat" id="catsel">${catOpts(t.type, t.categoryId)}</select></label><small class="err" data-e="cat"></small>
${sel('Account *', 'acc', active(S.accounts, t.accountId).map(a => [a.id, a.name]), t.accountId)}
${sel('Family member *', 'mem', active(S.members, t.memberId).map(a => [a.id, a.displayName]), t.memberId)}
<div class="seg"><label><input type="radio" name="scope" value="personal" ${t.scope !== 'shared' ? 'checked' : ''}>Personal</label><label><input type="radio" name="scope" value="shared" ${t.scope === 'shared' ? 'checked' : ''}>Family Shared</label></div>
${fld('Date *', 'date', t.date, 'type="date"')}<small class="err" data-e="date"></small>
${fld('Note (optional)', 'note', t.note || '', 'maxlength="200"')}
<div style="margin-top:16px"><button class="btn">Save transaction</button></div>
${ST.edit ? '<div style="margin-top:10px"><button type="button" class="btn danger" data-a="deltx">Delete transaction</button></div>' : ''}</form>`;
  },
  history() {
    const f = ST.f, months = [...new Set([mk(today()), ...S.txs.map(t => mk(t.date))])].sort().reverse();
    const o = (a, v) => a.map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('');
    const chips = `<div class="chips">${[['', 'All'], ['income', 'Income'], ['expense', 'Expense']].map(([v, t]) => `<button class="chip${f.type === v ? ' on' : ''}" data-a="ftype" data-v="${v}">${t}</button>`).join('')}</div><div class="chips scroll"><button class="chip${!f.cat ? ' on' : ''}" data-a="fcat" data-c="">All categories</button>${S.cats.filter(c => !f.type || c.type === f.type).map(c => `<button class="chip${f.cat === c.id ? ' on' : ''}" data-a="fcat" data-c="${c.id}">${esc(c.name)}</button>`).join('')}</div>`;
    return `${head('Transaction history', ST.hback)}<input type="search" id="q" placeholder="Search note or category" value="${esc(f.q)}" aria-label="Search">
${chips}<div class="filters">
<select data-f="month" aria-label="Month">${o([['', 'All months'], ...months.map(m => [m, mLabel(m)])], f.month)}</select>
<select data-f="sort" aria-label="Sort">${o([['', 'Newest first'], ['old', 'Oldest first'], ['high', 'Highest amount'], ['low', 'Lowest amount']], f.sort)}</select>
<select data-f="cat" aria-label="Category">${o([['', 'All categories'], ...S.cats.map(c => [c.id, c.name])], f.cat)}</select>
<select data-f="mem" aria-label="Member">${o([['', 'All members'], ...S.members.map(c => [c.id, c.displayName])], f.mem)}</select>
<select data-f="acc" aria-label="Account">${o([['', 'All accounts'], ...S.accounts.map(c => [c.id, c.name])], f.acc)}</select>
<select data-f="scope" aria-label="Scope">${o([['', 'Personal & Shared'], ['personal', 'Personal'], ['shared', 'Family Shared']], f.scope)}</select></div>
<div id="hl"></div>`;
  },
  reports() {
    const m = ST.month, l = mTx(m), ms = [];
    const pd = new Date(+m.slice(0, 4), +m.slice(5) - 2, 1), pl = mTx(`${pd.getFullYear()}-${pad(pd.getMonth() + 1)}`);
    for (let k = 5; k >= 0; k--) { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 - k, 1), key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, t = mTx(key); ms.push({ key, i: inc(t), e: exp(t) }); }
    const mx = Math.max(1, ...ms.flatMap(x => [x.i, x.e])), ex = l.filter(t => t.type === 'expense'), il = l.filter(t => t.type === 'income'), te = sum(ex), ti = sum(il);
    const grp = a => { const o = {}; a.forEach(t => (o[t.categoryId] = (o[t.categoryId] || 0) + t.amount)); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
    const cats = grp(ex), icats = grp(il), pc = Object.fromEntries(grp(pl.filter(t => t.type === 'expense')));
    const dim = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate(), days = m === mk(today()) ? +today().slice(8) : dim;
    const daily = Array.from({ length: dim }, (_, i) => exp(ex.filter(t => +t.date.slice(8) === i + 1))), dmax = Math.max(...daily), top = [...ex].sort((a, b) => b.amount - a.amount).slice(0, 5);
    const chg = (c, p, up) => (!p || c === p) ? '' : `<span class="${(c > p) === up ? 'pos' : 'neg'}">${c > p ? '+' : '-'}${Math.abs(Math.round((c - p) / p * 100))}%</span>`;
    const mem = S.members.map(x => { const q = l.filter(t => t.memberId === x.id); return [x.displayName, inc(q), exp(q)]; }).filter(x => x[1] || x[2]);
    const sc = k => { const q = l.filter(t => t.scope === k); return [inc(q), exp(q)]; };
    const stat = (t, v) => `<div class="box"><p class="sub">${t}</p><b>${v}</b></div>`;
    const crow = (id, a, t, extra) => { const base = t === 'income' ? ti : te; return `<button class="tx" data-a="drill" data-c="${id}" data-t="${t}"><span class="tt"><b>${esc(catName(id))}</b><small>${pct(a, base)}% of ${t === 'income' ? 'income' : 'spending'} ${extra}</small>${bar(a, base)}</span><em class="${t === 'income' ? 'pos' : 'neg'}">${inr(a)}</em></button>`; };
    return `<header class="top"><h1>Reports</h1>${monthPick()}</header>
<div class="two">${stat('Income', `<span class="pos">${inr(ti)}</span> ${chg(ti, inc(pl), true)}`)}${stat('Expenses', `<span class="neg">${inr(te)}</span> ${chg(te, exp(pl), false)}`)}</div>
<div class="two">${stat('Net savings', `<span class="${ti - te < 0 ? 'neg' : 'pos'}">${inr(ti - te)}</span>`)}${stat('Savings rate', ti > 0 ? Math.round((ti - te) / ti * 100) + '%' : '–')}</div>
<div class="two">${stat('Daily average spend', inr(Math.round(te / days)))}${stat('Transactions', l.length)}</div>
<small>Percentages compare with the previous month.</small>
<h2>Last 6 months</h2><div class="bars">${ms.map(x => `<div title="${mLabel(x.key)}"><i class="i" style="height:${x.i / mx * 100}%"></i><i class="e" style="height:${x.e / mx * 100}%"></i></div>`).join('')}</div>
<div class="lbl">${ms.map(x => `<span>${MON[+x.key.slice(5) - 1]}</span>`).join('')}</div><small><span class="pos">Green: income</span> · <span class="neg">Red: expense</span></small>
<div class="tbl"><div class="line"><b>Month</b><b>Income</b><b>Expense</b><b>Net</b></div>${ms.map(x => `<div class="line"><span>${MON[+x.key.slice(5) - 1]}</span><span class="pos">${inr(x.i)}</span><span class="neg">${inr(x.e)}</span><span>${inr(x.i - x.e)}</span></div>`).join('')}</div>
<h2>Daily spending</h2>${te ? `<div class="dbars">${daily.map(v => `<i style="height:${v / dmax * 100}%"></i>`).join('')}</div><small>Highest day: ${inr(dmax)} on ${dLabel(`${m}-${pad(daily.indexOf(dmax) + 1)}`)}</small>` : '<p class="sub">No expenses this month.</p>'}
<h2>Expense by category</h2><small>Tap a category to see its transactions.</small>${cats.length ? cats.map(([id, a]) => crow(id, a, 'expense', chg(a, pc[id] || 0, false) || (!pc[id] && Object.keys(pc).length ? '· New' : ''))).join('') : empty('No expenses in this month.')}
${icats.length ? '<h2>Income by category</h2>' + icats.map(([id, a]) => crow(id, a, 'income', '')).join('') : ''}
${top.length ? '<h2>Biggest expenses</h2>' + top.map(txRow).join('') : ''}
<h2>By member</h2>${mem.length ? mem.map(x => `<div class="line"><span>${esc(x[0])}</span><span><span class="pos">+${inr(x[1])}</span> · <span class="neg">-${inr(x[2])}</span></span></div>`).join('') : '<p class="sub">No data this month.</p>'}
<h2>Personal vs Family Shared</h2>${['personal', 'shared'].map(k => `<div class="line"><span>${k === 'shared' ? 'Family Shared' : 'Personal'}</span><span><span class="pos">+${inr(sc(k)[0])}</span> · <span class="neg">-${inr(sc(k)[1])}</span></span></div>`).join('')}
<button class="btn" style="margin-top:18px" data-a="csv">Export transactions (CSV)</button>`;
  },
  khata() {
    const [g, o] = kTot();
    return `${head('Khata (Lena–Dena)', 'more')}<div class="two"><div class="box"><p class="sub">You will get</p><b class="pos">${inr(g)}</b></div><div class="box"><p class="sub">You will give</p><b class="neg">${inr(o)}</b></div></div>
<button class="btn" data-a="party">+ Add party</button><div style="height:10px"></div><input type="search" id="kq" placeholder="Search party" value="${esc(ST.kq)}" aria-label="Search party"><div id="kl">${kList()}</div>
<div class="notice">Khata is a separate ledger. It does not change your account balances. To show lent or borrowed money in an account, add a normal transaction as well.</div>`;
  },
  party() {
    const p = find(S.parties, ST.party); if (!p) return VIEWS.khata();
    const b = pBal(p.id), es = S.khata.filter(k => k.partyId === p.id).sort((x, y) => y.date.localeCompare(x.date) || y.createdAt - x.createdAt);
    return `${head(esc(p.name), 'khata')}<section class="hero"><p>${b > 0 ? 'You will get' : b < 0 ? 'You will give' : 'All settled'}</p><strong class="big" data-cnt="${Math.abs(b)}">${inr(Math.abs(b))}</strong><small>${esc(p.phone || '')}</small></section>
<div class="two" style="margin-top:12px"><button class="btn alt" data-a="kentry" data-t="gave">You gave</button><button class="btn" data-a="kentry" data-t="got">You got</button></div>
<div class="row"><button class="btn sm alt" data-a="ksettle">Settle up</button><button class="btn sm alt" data-a="kshare">Share statement</button><button class="btn sm alt" data-a="party" data-id="${p.id}">Edit party</button><button class="btn sm danger" data-a="pdel">Delete party</button></div>
<h2>Entries</h2>${es.length ? es.map(e => `<button class="tx" data-a="kentry" data-id="${e.id}"><span class="tt"><b>${dLabel(e.date)}</b><small>${esc(e.note || '')}</small></span><em class="${e.type === 'gave' ? 'neg' : 'pos'}">${e.type === 'gave' ? 'You gave' : 'You got'} ${inr(e.amount)}</em></button>`).join('') : empty('No entries yet. Record what you gave or got.')}`;
  },
  more() {
    const mi = (v, t, d) => `<button class="menu" data-a="go" data-v="${v}">${t}<small>${d}</small></button>`;
    return `${head('More')}${mi('khata', 'Khata (Lena–Dena)', 'Money people owe you and you owe them')}${mi('history', 'Transaction history', 'Search, filter, edit or delete')}${mi('budget', 'Monthly budget', 'Overall and category limits')}${mi('goals', 'Savings goals', 'Targets, contributions, withdrawals')}${mi('loans', 'Loans & EMI', 'Track dues and mark EMIs paid')}${mi('settings', 'Settings & backup', 'Members, accounts, categories, backup, restore')}
<div class="notice">Data is stored in this browser on this device only. No sync between phones. Member names are labels, not secure accounts.</div>`;
  },
  budget() {
    const m = ST.month, b = budgetOf(m), l = mTx(m), spent = exp(l);
    const rows = b ? Object.entries(b.categoryLimits || {}).filter(([, v]) => v > 0).map(([id, v]) => { const s = exp(l.filter(t => t.categoryId === id)); return `<div class="box sel"><div class="line" style="border:0;padding:0"><span>${esc(catName(id))}</span><b style="font-size:1rem">${pct(s, v)}%</b></div>${bar(s, v)}<small>${inr(s)} of ${inr(v)} · ${s > v ? 'Over budget by ' + inr(s - v) : pct(s, v) >= 80 ? 'Near limit · ' + inr(v - s) + ' left' : inr(v - s) + ' left'}</small></div>`; }).join('') : '';
    return `${head('Monthly budget', 'more')}${monthPick()}<div style="margin-top:12px">${budgetBox(m)}</div>${b && b.totalLimit ? `<small>Spent ${inr(spent)} · Remaining ${inr(b.totalLimit - spent)}</small>` : ''}<h2>Category budgets</h2>${rows || '<p class="sub">No category budgets for this month.</p>'}<button class="btn" style="margin-top:14px" data-a="budget">${b ? 'Edit budget' : 'Set budget'}</button>`;
  },
  goals() {
    const gs = S.goals.filter(g => g.status !== 'archived');
    return `${head('Savings goals', 'more')}<button class="btn" data-a="goal">+ Add goal</button>${gs.length ? gs.map(g => goalCard(g) + `<div class="row" style="margin:-4px 0 12px"><button class="btn sm" data-a="gmoney" data-id="${g.id}" data-s="1">Add money</button><button class="btn sm alt" data-a="gmoney" data-id="${g.id}" data-s="-1">Withdraw</button><button class="btn sm alt" data-a="goal" data-id="${g.id}">Edit</button><button class="btn sm alt" data-a="garch" data-id="${g.id}">Archive</button></div>`).join('') : empty('No savings goals yet.')}<div class="notice">Goal savings are tracked separately and do not change your account balances.</div>`;
  },
  loans() {
    const ls = activeLoans().sort((a, b) => nextDue(a).localeCompare(nextDue(b))), closed = S.loans.filter(l => l.outstanding <= 0);
    return `${head('Loans & EMI', 'more')}<div class="two"><div class="box"><p class="sub">Monthly EMI total</p><b>${inr(ls.reduce((s, l) => s + l.emi, 0))}</b></div><div class="box"><p class="sub">Outstanding</p><b>${inr(ls.reduce((s, l) => s + l.outstanding, 0))}</b></div></div><button class="btn" data-a="loan">+ Add loan</button>
${ls.length ? ls.map(l => loanLine(l) + `<div class="row" style="margin:-4px 0 12px"><button class="btn sm" data-a="lpaid" data-id="${l.id}">Mark EMI paid</button><button class="btn sm alt" data-a="loan" data-id="${l.id}">Edit</button><button class="btn sm danger" data-a="ldel" data-id="${l.id}">Delete</button></div>`).join('') : empty('No active loans.')}
${closed.length ? '<h2>Fully paid</h2>' + closed.map(l => `<div class="item"><span>${esc(l.lender)}</span><button class="btn sm danger" data-a="ldel" data-id="${l.id}">Delete</button></div>`).join('') : ''}
<div class="notice">Manual tracker only; nothing connects to banks or lenders. Marking an EMI paid records an expense in the account you choose and lowers the loan outstanding by the amount paid. Interest is not split out.</div>`;
  },
  settings() {
    const list = (k, arr, nm, sub) => arr.map(x => `<div class="item ${x.archived ? 'off' : ''}"><span>${esc(nm(x))}<small>${esc(sub(x))}${x.archived ? ' · Archived' : ''}</small></span><span class="row" style="margin:0"><button class="btn sm alt" data-a="ent" data-k="${k}" data-id="${x.id}">Edit</button><button class="btn sm alt" data-a="arch" data-k="${k}" data-id="${x.id}">${x.archived ? 'Restore' : 'Archive'}</button></span></div>`).join('');
    return `${head('Settings & backup', 'more')}${fld('Family name', 'family', S.meta.family || '', 'id="fam" maxlength="40"')}<button class="btn sm" style="margin-top:8px" data-a="fam">Save name</button>
<h2>Members</h2>${list('member', S.members, x => x.displayName, x => x.relationship || 'Member label')}<button class="btn alt" data-a="ent" data-k="member">+ Add member</button>
<h2>Accounts</h2>${list('account', S.accounts, x => x.name, x => 'Opening ' + inr(x.openingBalance) + ' · Now ' + inr(balOf(x)))}<button class="btn alt" data-a="ent" data-k="account">+ Add account</button>
<h2>Categories</h2>${list('cat', S.cats, x => x.name, x => x.type === 'income' ? 'Income' : 'Expense')}<button class="btn alt" data-a="ent" data-k="cat">+ Add category</button>
<h2>Backup & restore</h2><div class="notice">Clearing browser or site data can erase all records. Export a JSON backup regularly and keep it somewhere safe.</div>
<button class="btn" data-a="json">Export full backup (JSON)</button><div style="height:10px"></div><button class="btn alt" data-a="restore">Restore from backup</button><div style="height:10px"></div><button class="btn alt" data-a="csv">Export transactions (CSV)</button>
<h2>About local storage</h2><p class="sub">MY MONEY works offline once loaded. Data lives only in this browser on this device. Offline support is not cloud sync. Never enter PINs, OTPs, passwords or card details in notes.</p>`;
  }
};
const catOpts = (type, cur) => active(S.cats.filter(c => c.type === type), cur).map(c => `<option value="${c.id}" ${c.id === cur ? 'selected' : ''}>${esc(c.name)}</option>`).join('');

function histList() {
  const f = ST.f, q = f.q.trim().toLowerCase();
  let l = S.txs.filter(t => (!f.month || mk(t.date) === f.month) && (!f.type || t.type === f.type) && (!f.cat || t.categoryId === f.cat) && (!f.mem || t.memberId === f.mem) && (!f.acc || t.accountId === f.acc) && (!f.scope || t.scope === f.scope));
  if (q) l = l.filter(t => (t.note || '').toLowerCase().includes(q) || catName(t.categoryId).toLowerCase().includes(q));
  if (!S.txs.length) return empty('No transactions yet.', '<button class="btn" data-a="add" data-t="expense">Add transaction</button>');
  if (!l.length) return empty('No transactions match these filters.');
  sortTx(l); const byAmt = f.sort === 'high' || f.sort === 'low'; if (f.sort === 'old') l.reverse(); if (byAmt) l.sort((a, b) => (f.sort === 'high' ? b.amount - a.amount : a.amount - b.amount));
  let out = `<div class="two"><div class="box"><p class="sub">Income</p><b class="pos">${inr(inc(l))}</b></div><div class="box"><p class="sub">Expenses</p><b class="neg">${inr(exp(l))}</b></div></div><small>${l.length} transaction${l.length > 1 ? 's' : ''} · Net ${inr(inc(l) - exp(l))}</small>`, last = '';
  l.forEach(t => { if (!byAmt && t.date !== last) { last = t.date; const d = l.filter(x => x.date === last); out += `<div class="date"><span>${dLabel(last)}</span><span class="${inc(d) - exp(d) < 0 ? 'neg' : 'pos'}">${inr(inc(d) - exp(d))}</span></div>`; } out += txRow(t); });
  return out;
}

/* ---------- save handlers ---------- */
async function setup(f) {
  const d = new FormData(f), accs = [];
  for (const n of ['Cash', 'Bank', 'UPI', 'Other']) { const raw = String(d.get('a_' + n)).trim(), v = raw ? toP(raw) : 0; if (!Number.isFinite(v) || v < 0) return ($('#se').textContent = `Enter a valid opening balance for ${n}, or leave it blank.`); accs.push({ id: 'a-' + n.toLowerCase(), name: n, openingBalance: v, archived: false }); }
  const names = String(d.get('members')).split('\n').map(s => s.trim().slice(0, 40)).filter(Boolean).slice(0, 12);
  if (!names.length) names.push('Self');
  for (const a of accs) await DB.put('accounts', a);
  for (const n of names) await DB.put('members', { id: uid(), displayName: n, relationship: '', archived: false });
  for (const [id, name, type] of DEF_CATS) await DB.put('categories', { id, name, type, archived: false });
  await DB.put('meta', { key: 'family', value: String(d.get('family')).trim() });
  await DB.put('meta', { key: 'setupDone', value: true });
  await load(); go('home');
}
function showErr(f, e) { f.querySelectorAll('[data-e]').forEach(x => (x.textContent = e[x.dataset.e] || '')); }
async function saveTx(f) {
  const d = new FormData(f), e = {}, amt = toP(d.get('amount'));
  if (!Number.isFinite(amt) || amt <= 0) e.amount = 'Enter an amount greater than 0';
  if (!d.get('cat')) e.cat = 'Choose a category';
  if (!d.get('date')) e.date = 'Choose a date';
  showErr(f, e); if (Object.keys(e).length) return;
  const o = ST.edit;
  await DB.put('transactions', { id: o?.id || uid(), type: d.get('type'), amount: amt, categoryId: d.get('cat'), date: d.get('date'), accountId: d.get('acc'), memberId: d.get('mem'), scope: d.get('scope'), note: String(d.get('note')).trim().slice(0, 200), createdAt: o?.createdAt || Date.now(), updatedAt: Date.now() });
  const back = o ? ST.back : 'home'; ST.edit = null; await load(); await tick(); toast('Transaction saved'); go(back);
}
const ENT = {
  member: { store: 'members', f: x => fld('Name', 'name', x.displayName, 'maxlength="40"') + fld('Relationship (optional)', 'rel', x.relationship || '', 'maxlength="30"'), mk: (x, d) => d.get('name').trim() ? { ...x, displayName: d.get('name').trim(), relationship: d.get('rel').trim() } : 'Enter a name' },
  account: { store: 'accounts', f: x => fld('Account name', 'name', x.name, 'maxlength="30"') + fld('Opening balance (₹)', 'open', x.openingBalance ? p2s(x.openingBalance) : '', MONEY), mk: (x, d) => { const v = d.get('open').trim() ? toP(d.get('open')) : 0; return !d.get('name').trim() ? 'Enter a name' : !Number.isFinite(v) ? 'Enter a valid opening balance' : { ...x, name: d.get('name').trim(), openingBalance: v }; } },
  cat: { store: 'categories', f: x => fld('Category name', 'name', x.name, 'maxlength="30"') + (x.id ? '' : sel('Type', 'type', [['expense', 'Expense'], ['income', 'Income']], 'expense')), mk: (x, d) => d.get('name').trim() ? { ...x, name: d.get('name').trim(), type: x.type || d.get('type') } : 'Enter a name' }
};
const find = (arr, id) => arr.find(x => x.id === id);
const lists = { member: 'members', account: 'accounts', cat: 'cats' };

/* ---------- actions ---------- */
const ACT = {
  go: d => { ST.hback = ''; go(d.v); },
  close: () => ($('#sheet').hidden = true),
  add: d => { ST.edit = null; ST.addType = d.t || 'expense'; ST.back = 'home'; go('add'); },
  edit: d => { ST.edit = find(S.txs, d.id); ST.back = ST.view; go('add'); },
  async deltx() { if (!confirm('Delete this transaction? This cannot be undone.')) return; await DB.del('transactions', ST.edit.id); const b = ST.back; ST.edit = null; await load(); toast('Transaction deleted'); go(b); },
  budget() {
    const m = ST.month, b = budgetOf(m) || { categoryLimits: {} };
    sheet('Budget for ' + mLabel(m), fld('Overall monthly budget (₹) *', 'total', b.totalLimit ? p2s(b.totalLimit) : '', MONEY) + '<p class="sub" style="margin-top:14px">Category budgets (optional)</p>' + S.cats.filter(c => c.type === 'expense' && !c.archived).map(c => fld(esc(c.name), 'c_' + c.id, b.categoryLimits[c.id] ? p2s(b.categoryLimits[c.id]) : '', MONEY)).join(''), async d => {
      const total = toP(d.get('total')); if (!Number.isFinite(total) || total <= 0) return 'Enter an overall budget greater than 0';
      const cl = {};
      for (const [k, v] of d.entries()) if (k.startsWith('c_') && String(v).trim()) { const n = toP(v); if (!Number.isFinite(n) || n < 0) return 'Category budgets must be valid amounts'; if (n > 0) cl[k.slice(2)] = n; }
      await DB.put('budgets', { monthKey: m, totalLimit: total, categoryLimits: cl });
    });
  },
  goal(d) {
    const g = d.id ? find(S.goals, d.id) : { title: '', targetAmount: 0, savedAmount: 0, targetDate: '' };
    sheet(d.id ? 'Edit goal' : 'New goal', fld('Title *', 'title', g.title, 'maxlength="50"') + fld('Target amount (₹) *', 'target', g.targetAmount ? p2s(g.targetAmount) : '', MONEY) + fld('Saved so far (₹)', 'saved', g.savedAmount ? p2s(g.savedAmount) : '', MONEY) + fld('Target date (optional)', 'date', g.targetDate || '', 'type="date"'), async f => {
      const t = toP(f.get('target')), s = f.get('saved').trim() ? toP(f.get('saved')) : 0;
      if (!f.get('title').trim()) return 'Enter a title'; if (!Number.isFinite(t) || t <= 0) return 'Target must be greater than 0'; if (!Number.isFinite(s) || s < 0) return 'Saved amount must be 0 or more';
      await DB.put('goals', { ...g, id: g.id || uid(), title: f.get('title').trim(), targetAmount: t, savedAmount: s, targetDate: f.get('date'), status: g.status || 'active' });
    });
  },
  gmoney(d) {
    const g = find(S.goals, d.id), add = d.s === '1';
    sheet((add ? 'Add money to ' : 'Withdraw from ') + g.title, fld('Amount (₹)', 'amt', '', MONEY), async f => {
      const a = toP(f.get('amt')); if (!Number.isFinite(a) || a <= 0) return 'Enter an amount greater than 0'; if (!add && a > g.savedAmount) return `You only have ${inr(g.savedAmount)} saved`;
      await DB.put('goals', { ...g, savedAmount: g.savedAmount + (add ? a : -a) });
    });
  },
  async garch(d) { if (!confirm('Archive this goal?')) return; await DB.put('goals', { ...find(S.goals, d.id), status: 'archived' }); await load(); render(); },
  loan(d) {
    const l = d.id ? find(S.loans, d.id) : { lender: '', outstanding: 0, emi: 0, dueDay: '', interest: '', notes: '' };
    sheet(d.id ? 'Edit loan' : 'New loan', fld('Lender label *', 'lender', l.lender, 'maxlength="40"') + fld('Outstanding amount (₹) *', 'out', l.outstanding ? p2s(l.outstanding) : '', MONEY) + fld('EMI amount (₹) *', 'emi', l.emi ? p2s(l.emi) : '', MONEY) + fld('EMI due day of month (1–31) *', 'day', l.dueDay, 'inputmode="numeric"') + fld('Interest rate % (optional)', 'int', l.interest, MONEY) + fld('Notes (optional)', 'notes', l.notes, 'maxlength="200"'), async f => {
      const o = toP(f.get('out')), e = toP(f.get('emi')), day = Number(f.get('day'));
      if (!f.get('lender').trim()) return 'Enter a lender label'; if (!Number.isFinite(o) || o <= 0) return 'Outstanding must be greater than 0'; if (!Number.isFinite(e) || e <= 0) return 'EMI must be greater than 0'; if (!Number.isInteger(day) || day < 1 || day > 31) return 'Due day must be 1 to 31';
      await DB.put('loans', { ...l, id: l.id || uid(), lender: f.get('lender').trim(), outstanding: o, emi: e, dueDay: day, interest: f.get('int').trim(), notes: f.get('notes').trim() });
    });
  },
  lpaid(d) {
    const l = find(S.loans, d.id);
    sheet('Mark EMI paid: ' + l.lender, fld('Amount paid (₹)', 'amt', p2s(Math.min(l.emi, l.outstanding)), MONEY) + sel('Paid from account', 'acc', active(S.accounts).map(a => [a.id, a.name])) + sel('Paid by', 'mem', active(S.members).map(a => [a.id, a.displayName])) + fld('Date', 'date', today(), 'type="date"'), async f => {
      const a = toP(f.get('amt')); if (!Number.isFinite(a) || a <= 0) return 'Enter an amount greater than 0'; if (!f.get('date')) return 'Choose a date';
      const cat = find(S.cats, 'c-emi') || S.cats.find(c => c.type === 'expense');
      await DB.put('transactions', { id: uid(), type: 'expense', amount: a, categoryId: cat.id, date: f.get('date'), accountId: f.get('acc'), memberId: f.get('mem'), scope: 'shared', note: 'EMI: ' + l.lender, createdAt: Date.now(), updatedAt: Date.now() });
      await DB.put('loans', { ...l, outstanding: Math.max(0, l.outstanding - a), paidMonth: mk(f.get('date')) });
    }, 'Mark paid');
  },
  async ldel(d) { if (!confirm('Delete this loan record? Past EMI expenses stay in history.')) return; await DB.del('loans', d.id); await load(); render(); },
  ent(d) {
    const E = ENT[d.k], x = d.id ? find(S[lists[d.k]], d.id) : {};
    sheet((d.id ? 'Edit ' : 'Add ') + { member: 'member', account: 'account', cat: 'category' }[d.k], E.f(x), async f => { const r = E.mk(x.id ? x : { id: uid(), archived: false }, f); if (typeof r === 'string') return r; await DB.put(E.store, r); });
  },
  async arch(d) {
    const arr = S[lists[d.k]], x = find(arr, d.id);
    if (!x.archived && ['member', 'account'].includes(d.k) && arr.filter(a => !a.archived).length < 2) return toast('Keep at least one active ' + d.k);
    await DB.put(ENT[d.k].store, { ...x, archived: !x.archived }); await load(); render();
  },
  async fam() { await DB.put('meta', { key: 'family', value: $('#fam').value.trim() }); await load(); toast('Family name saved'); },
  csv() {
    const q = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const rows = [['Date', 'Type', 'Amount (INR)', 'Category', 'Account', 'Member', 'Scope', 'Note'], ...sortTx([...S.txs]).map(t => [t.date, t.type, (t.amount / 100).toFixed(2), catName(t.categoryId), accName(t.accountId), memName(t.memberId), t.scope, t.note])];
    save('my-money-transactions-' + today() + '.csv', '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
  },
  async json() { save('my-money-backup-' + today() + '.json', JSON.stringify(await DB.exportAll(), null, 1), 'application/json'); toast('Backup exported. Keep it safe.'); },
  restore() { $('#restore').click(); },
  open: d => { ST.party = d.id; go('party'); },
  party(d) {
    const p = d.id ? find(S.parties, d.id) : { name: '', phone: '' };
    sheet(d.id ? 'Edit party' : 'Add party', fld('Name *', 'name', p.name, 'maxlength="40"') + fld('Phone (optional)', 'phone', p.phone || '', 'inputmode="tel" maxlength="15"'), async f => {
      const n = f.get('name').trim(), ph = f.get('phone').trim();
      if (!n) return 'Enter a name'; if (!/^[0-9+\-\s]*$/.test(ph)) return 'Phone can only have digits, + and -';
      await DB.put('parties', { ...p, id: p.id || uid(), name: n, phone: ph, createdAt: p.createdAt || Date.now() });
    });
  },
  async pdel() {
    if (!confirm('Delete this party and all its entries? This cannot be undone.')) return;
    for (const k of S.khata.filter(k => k.partyId === ST.party)) await DB.del('khata', k.id);
    await DB.del('parties', ST.party); ST.party = null; await load(); toast('Party deleted'); go('khata');
  },
  kentry(d) {
    const p = find(S.parties, ST.party), e = d.id ? find(S.khata, d.id) : { type: d.t, date: today(), note: '', amount: 0 };
    sheet((e.type === 'gave' ? 'You gave' : 'You got') + ': ' + p.name, fld('Amount (₹) *', 'amt', e.amount ? p2s(e.amount) : '', MONEY) + fld('Date', 'date', e.date, 'type="date"') + fld('Note (optional)', 'note', e.note || '', 'maxlength="100"') + (d.id ? `<button type="button" class="btn danger" style="margin-top:14px" data-a="kdel" data-id="${e.id}">Delete entry</button>` : ''), async f => {
      const a = toP(f.get('amt')); if (!Number.isFinite(a) || a <= 0) return 'Enter an amount greater than 0'; if (!f.get('date')) return 'Choose a date';
      await DB.put('khata', { ...e, id: e.id || uid(), partyId: p.id, amount: a, date: f.get('date'), note: f.get('note').trim(), createdAt: e.createdAt || Date.now() });
    });
  },
  async kdel(d) { if (!confirm('Delete this entry?')) return; await DB.del('khata', d.id); $('#sheet').hidden = true; await load(); render(); },
  async ksettle() {
    const b = pBal(ST.party); if (!b) return toast('Already settled');
    if (!confirm(`Record ${inr(Math.abs(b))} as ${b > 0 ? 'received' : 'paid'} to settle this account?`)) return;
    await DB.put('khata', { id: uid(), partyId: ST.party, type: b > 0 ? 'got' : 'gave', amount: Math.abs(b), date: today(), note: 'Settled', createdAt: Date.now() }); await load(); render();
  },
  kshare() {
    const p = find(S.parties, ST.party), b = pBal(p.id), es = S.khata.filter(k => k.partyId === p.id).sort((x, y) => x.date.localeCompare(y.date)).slice(-20);
    const t = `Khata with ${p.name}\n` + es.map(e => `${dLabel(e.date)}: ${e.type === 'gave' ? 'Given' : 'Received'} ${inr(e.amount)}${e.note ? ' (' + e.note + ')' : ''}`).join('\n') + `\n` + (b > 0 ? `Balance to be paid to me: ${inr(b)}` : b < 0 ? `Balance to be paid by me: ${inr(-b)}` : 'Balance: settled');
    if (navigator.share) navigator.share({ title: 'Khata statement', text: t }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => toast('Statement copied'), () => toast('Could not copy the statement'));
    else toast('Sharing is not supported in this browser');
  },
  eye() { ST.hide = !ST.hide; try { localStorage.setItem('mm-hide', ST.hide ? '1' : '0'); } catch {} render(); },
  ftype(d) { ST.f.type = d.v; if (ST.f.cat && d.v && (find(S.cats, ST.f.cat) || {}).type !== d.v) ST.f.cat = ''; render(); },
  fcat(d) { ST.f.cat = d.c; render(); },
  drill(d) { ST.f = { q: '', month: ST.month, type: d.t, cat: d.c, mem: '', acc: '', scope: '', sort: '' }; ST.hback = 'reports'; go('history'); }
};
function save(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function validate(d) {
  if (!d || d.app !== 'my-money') return 'This file is not a MY MONEY backup.';
  for (const s of ['meta', 'members', 'accounts', 'categories', 'transactions', 'budgets', 'goals', 'loans']) if (!Array.isArray(d[s])) return `Backup is missing "${s}".`;
  const id = x => x && typeof x === 'object' && x.id;
  if (!d.transactions.every(t => id(t) && ['income', 'expense'].includes(t.type) && Number.isInteger(t.amount) && t.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.accountId && t.categoryId && t.memberId)) return 'A transaction in the backup is invalid.';
  if (!d.accounts.every(a => id(a) && Number.isInteger(a.openingBalance))) return 'An account in the backup is invalid.';
  if (![...d.members, ...d.categories, ...d.goals, ...d.loans].every(id)) return 'The backup contains invalid records.';
  if (!d.goals.every(g => Number.isInteger(g.targetAmount) && Number.isInteger(g.savedAmount)) || !d.loans.every(l => Number.isInteger(l.outstanding) && Number.isInteger(l.emi) && l.dueDay >= 1 && l.dueDay <= 31)) return 'A goal or loan in the backup is invalid.';
  if (!d.budgets.every(b => b && /^\d{4}-\d{2}$/.test(b.monthKey)) || !d.meta.every(m => m && m.key)) return 'Budget or settings data in the backup is invalid.';
  const kp = d.parties || [], kk = d.khata || [];
  if (!Array.isArray(kp) || !Array.isArray(kk) || !kp.every(p => id(p) && typeof p.name === 'string') || !kk.every(k => id(k) && k.partyId && ['gave', 'got'].includes(k.type) && Number.isInteger(k.amount) && k.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(k.date))) return 'Khata data in the backup is invalid.';
  return '';
}

/* ---------- events ---------- */
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && ACT[b.dataset.a]) ACT[b.dataset.a](b.dataset); });
document.addEventListener('submit', e => { if (e.target.id === 'txf') { e.preventDefault(); saveTx(e.target); } if (e.target.id === 'setup') { e.preventDefault(); setup(e.target); } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'mon') { if (t.value) { ST.month = t.value; render(true); } }
  else if (t.dataset.f) { ST.f[t.dataset.f] = t.value; $('#hl').innerHTML = histList(); }
  else if (t.name === 'type' && $('#catsel')) $('#catsel').innerHTML = catOpts(t.value);
});
document.addEventListener('input', e => { if (e.target.id === 'q') { ST.f.q = e.target.value; $('#hl').innerHTML = histList(); } if (e.target.id === 'kq') { ST.kq = e.target.value; $('#kl').innerHTML = kList(); } });
$('#restore').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  let d; try { d = JSON.parse(await file.text()); } catch { return toast('That file is not valid JSON. Nothing was changed.'); }
  const err = validate(d); if (err) return toast(err + ' Nothing was changed.');
  if (!confirm(`Restore ${d.transactions.length} transactions from this backup? This replaces ALL current data. Export a backup first if unsure.`)) return;
  try { await DB.replaceAll(d); await load(); toast('Backup restored'); go('home'); } catch { toast('Restore failed. Your existing data was kept.'); }
});

/* ---------- start ---------- */
(async () => {
  try { await DB.open(); await load(); render(); }
  catch { $('#app').innerHTML = '<div class="notice">This browser blocked local storage (private mode?). Open MY MONEY in a normal browser window.</div>'; }
  if ('serviceWorker' in navigator) {
    let ask = false;
    navigator.serviceWorker.register('service-worker.js').then(r => r.addEventListener('updatefound', () => {
      const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('New version ready', 'Update', () => { ask = true; w.postMessage('skip'); }); });
    })).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (ask) location.reload(); });
  }
})();
