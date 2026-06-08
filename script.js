/* =============================================
   BETBLAZE - Main Application Script
   ============================================= */

'use strict';

/* ---- STATE ---- */
const state = {
  isLoggedIn: false,
  userId: null,          // Supabase user UUID
  balance: 5000.00,
  betSlip: [],
  currentSlide: 0,
  oddsFormat: 'decimal',
  carouselTimer: null,
  selectedLeague: null,
};

/* ============================================
   DATA – CricAPI State
   ============================================ */
const CRIC_API_KEY = '78738a22-dc68-478c-bfef-8a7105cc4bd5';
const cricketState = { live: [], upcoming: [], lastUpdated: null };

const popularBets = [
  { id: 'pb1', sport: '🏏', match: 'India vs Australia', market: 'India to Win', odds: 1.65, count: '12.4K bets', rank: 1 },
  { id: 'pb2', sport: '🏏', match: 'England vs India', market: 'England to Win', odds: 2.10, count: '9.8K bets', rank: 2 },
  { id: 'pb3', sport: '🏏', match: 'RCB vs KKR', market: 'Virat Kohli Top Bat.', odds: 2.50, count: '8.2K bets', rank: 3 },
  { id: 'pb4', sport: '🏏', match: 'Mumbai Indians vs CSK', market: 'CSK to Win Match', odds: 1.90, count: '6.5K bets', rank: 4 },
  { id: 'pb5', sport: '🏏', match: 'Rajasthan Royals vs Sunrisers Hyderabad', market: 'Sunrisers Hyderabad to Win', odds: 1.72, count: '5.9K bets', rank: 5 },
  { id: 'pb6', sport: '🏏', match: 'MI vs CSK', market: 'MI Win by 20+ runs', odds: 3.20, count: '4.7K bets', rank: 6 },
];

/* ============================================
   UTILITIES
   ============================================ */
function formatOdds(val, format) {
  if (!val) return '–';
  switch (format) {
    case 'fractional': {
      const frac = decimalToFractional(val);
      return frac;
    }
    case 'american': {
      if (val >= 2) return '+' + Math.round((val - 1) * 100);
      return '-' + Math.round(100 / (val - 1));
    }
    default: return val.toFixed(2);
  }
}

function decimalToFractional(dec) {
  const eps = 0.001;
  const num = dec - 1;
  for (let d = 1; d <= 20; d++) {
    const n = Math.round(num * d);
    if (Math.abs(n / d - num) < eps) return `${n}/${d}`;
  }
  return `${Math.round(num * 10)}/10`;
}

function showToast(title, msg, type = 'info') {
  const icons = { info: '⚡', success: '✅', error: '❌', win: '🏆' };
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <div class="toast-icon">${icons[type] || '💬'}</div>
    <div class="toast-body">
      <div class="toast-title">${title}</div>
      <div class="toast-msg">${msg}</div>
    </div>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(60px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 350);
  }, 3500);
}

function updateBalance(amount) {
  state.balance += amount;
  const display = document.getElementById('wallet-display-amount');
  const sidebarDisplay = document.getElementById('sidebar-balance');
  const formatted = state.balance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (display) display.textContent = formatted;
  if (sidebarDisplay) sidebarDisplay.textContent = formatted;

  // Persist new balance to Supabase
  if (state.isLoggedIn && state.userId) {
    window.supabaseClient
      .from('profiles')
      .update({ balance: state.balance })
      .eq('id', state.userId)
      .then(({ error }) => { if (error) console.error('Balance sync:', error.message); });
  }
}

/* ============================================
   SUPABASE – Database helpers
   ============================================ */
async function dbGetProfile(userId) {
  const { data, error } = await window.supabaseClient
    .from('profiles').select('*').eq('id', userId).single();
  if (error) throw error;
  return data;
}

async function dbSaveBet(bet) {
  await window.supabaseClient.from('bets').insert({
    user_id: state.userId,
    match_name: bet.matchName,
    pick: bet.pick,
    odds: bet.odds,
    stake: bet.stake,
    potential_win: +(bet.stake * bet.odds).toFixed(2),
    status: 'pending',
  });
}

async function dbSaveTx(type, amount, method, description) {
  await window.supabaseClient.from('transactions').insert({
    user_id: state.userId,
    type, amount, method: method || null, description: description || null,
  });
}

async function dbGetBets() {
  const { data, error } = await window.supabaseClient
    .from('bets')
    .select('*')
    .eq('user_id', state.userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

async function dbGetTransactions() {
  const { data, error } = await window.supabaseClient
    .from('transactions')
    .select('*')
    .eq('user_id', state.userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

async function loadAndRenderBets() {
  const container = document.getElementById('my-bets-list');
  if (!container) return;
  if (!state.isLoggedIn) {
    container.innerHTML = `<div style="text-align:center;padding:24px;color:var(--text-muted)">Please log in to see your bets.</div>`;
    return;
  }
  try {
    const bets = await dbGetBets();
    if (bets.length === 0) {
      container.innerHTML = `<div style="text-align:center;padding:24px;color:var(--text-muted)">No bets placed yet.</div>`;
      return;
    }
    container.innerHTML = bets.map(b => {
      const dt = new Date(b.created_at);
      const timeStr = dt.toLocaleString('en-IN', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:true });
      const statusClass = b.status === 'won' ? 'status-won' : b.status === 'lost' ? 'status-lost' : 'status-pending';
      const statusLabel = b.status.toUpperCase();
      return `
        <div class="wallet-bet-item">
          <div class="wbi-header">
            <span class="wbi-match">${b.match_name}</span>
            <span class="wbi-status ${statusClass}">${statusLabel}</span>
          </div>
          <div class="wbi-details">
            <div>Pick: <strong>${b.pick}</strong> @ ${b.odds}</div>
            <div>Stake: <strong>₹${parseFloat(b.stake).toLocaleString('en-IN')}</strong></div>
            <div>Potential Win: <strong>₹${parseFloat(b.potential_win).toLocaleString('en-IN')}</strong></div>
            <div class="wbi-date">${timeStr}</div>
          </div>
        </div>`;
    }).join('');

  } catch (err) {
    console.error(err);
    container.innerHTML = `<div style="text-align:center;padding:24px;color:var(--red)">Error loading bets.</div>`;
  }

}

async function loadAndRenderHistory() {
  const container = document.getElementById('history-list');
  if (!container) return;
  if (!state.isLoggedIn) {
    container.innerHTML = `<div style="text-align:center;padding:24px;color:var(--text-muted)">Please log in to see transaction history.</div>`;
    return;
  }
  try {
    const txs = await dbGetTransactions();
    if (txs.length === 0) {
      container.innerHTML = `<div style="text-align:center;padding:24px;color:var(--text-muted)">No transactions yet.</div>`;
      return;
    }
    container.innerHTML = txs.map(t => {
      const dt = new Date(t.created_at);
      const timeStr = dt.toLocaleString('en-IN', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:true });
      const amt = parseFloat(t.amount);
      const isPositive = amt > 0;
      const amtSign = isPositive ? '+₹' : '-₹';
      const amtClass = isPositive ? 'positive' : 'negative';
      const typeClass = t.type;
      return `
        <div class="history-item">
          <div class="history-info">
            <span class="history-type ${typeClass}">${t.type.toUpperCase()}</span>
            <span class="history-date">${timeStr}</span>
            ${t.description ? `<span class="history-desc">${t.description}</span>` : ''}
          </div>
          <span class="history-amount ${amtClass}">${amtSign}${Math.abs(amt).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
        </div>`;
    }).join('');
  } catch (err) {
    console.error(err);
    container.innerHTML = `<div style="text-align:center;padding:24px;color:var(--red)">Error loading transaction history.</div>`;
  }
}

/* ============================================
   CAROUSEL
   ============================================ */
function initCarousel() {
  const track = document.getElementById('carousel-track');
  const dots = document.querySelectorAll('.dot');
  const total = 3;

  function goTo(idx) {
    state.currentSlide = (idx + total) % total;
    track.style.transform = `translateX(-${state.currentSlide * 100}%)`;
    dots.forEach((d, i) => d.classList.toggle('active', i === state.currentSlide));
  }

  document.getElementById('carousel-prev').addEventListener('click', () => {
    clearInterval(state.carouselTimer);
    goTo(state.currentSlide - 1);
    startAutoPlay();
  });
  document.getElementById('carousel-next').addEventListener('click', () => {
    clearInterval(state.carouselTimer);
    goTo(state.currentSlide + 1);
    startAutoPlay();
  });
  dots.forEach((d, i) => d.addEventListener('click', () => { clearInterval(state.carouselTimer); goTo(i); startAutoPlay(); }));

  function startAutoPlay() {
    state.carouselTimer = setInterval(() => goTo(state.currentSlide + 1), 4500);
  }
  startAutoPlay();
}

/* ============================================
   RENDER – Live Matches
   ============================================ */
/* ============================================
   CricAPI – Fetch real cricket data
   ============================================ */
async function fetchCricketData() {
  try {
    const [liveRes, upcomingRes] = await Promise.all([
      fetch(`https://api.cricapi.com/v1/currentMatches?apikey=${CRIC_API_KEY}&offset=0`),
      fetch(`https://api.cricapi.com/v1/matches?apikey=${CRIC_API_KEY}&offset=0`),
    ]);
    const liveJson     = await liveRes.json();
    const upcomingJson = await upcomingRes.json();
    // Live = started but not ended
    cricketState.live     = (liveJson.data || []).filter(m => m.matchStarted && !m.matchEnded);
    // Upcoming = not started yet, next 8
    cricketState.upcoming = (upcomingJson.data || []).filter(m => !m.matchStarted).slice(0, 8);
    cricketState.lastUpdated = new Date();
    renderLiveMatches();
    renderCricketTable();
    console.log(`%c🏏 CricAPI refreshed – ${cricketState.live.length} live, ${cricketState.upcoming.length} upcoming`, 'color:#22d3ee');
  } catch (err) {
    console.warn('CricAPI fetch error:', err.message);
  }
}

/* Generate LAGAI / KHAI odds from match situation */
function genLK(match) {
  let p1 = 0.50; // probability team1 wins
  const scores = match.score || [];
  if (scores.length === 2 && scores[1] && scores[0]) {
    const target = scores[0].r + 1;
    const chasing = scores[1].r;
    const wicketsGone = scores[1].w;
    const oversLeft = Math.max(0.1, 20 - scores[1].o);
    const rrReq = (target - chasing) / oversLeft;
    p1 = Math.min(0.88, Math.max(0.12, 0.5 + (rrReq - 8) * 0.05 + (wicketsGone * 0.03)));
  }
  const p2 = 1 - p1;
  const spread = 0.05;
  const t1L = Math.max(1.05, +(1/p1 * (1-spread/2)).toFixed(2));
  const t1K = +(t1L + spread * 1/p1).toFixed(2);
  const t2L = Math.max(1.05, +(1/p2 * (1-spread/2)).toFixed(2));
  const t2K = +(t2L + spread * 1/p2).toFixed(2);
  return { t1L, t1K, t2L, t2K };
}

function fmtScore(s) {
  if (!s) return '–';
  return `${s.r}/${s.w} (${s.o} Ov)`;
}

function renderLiveMatches(matches = cricketState.live) {
  const grid = document.getElementById('live-matches-grid');
  if (!grid) return;
  if (matches.length === 0) {
    grid.innerHTML = `
      <div class="no-live-card">
        <div style="font-size:48px;margin-bottom:12px">🏏</div>
        <div style="font-size:16px;font-weight:700;color:var(--text-primary)">No Live Matches Right Now</div>
        <div style="font-size:13px;color:var(--text-muted);margin-top:6px">Check back soon or see upcoming matches below</div>
      </div>`;
    return;
  }

  grid.innerHTML = matches.slice(0, 6).map(m => {
    const ok = genLK(m);
    const t1 = (m.teamInfo?.[0]?.shortname || m.teams?.[0] || 'T1').toUpperCase();
    const t2 = (m.teamInfo?.[1]?.shortname || m.teams?.[1] || 'T2').toUpperCase();
    const t1Full = m.teams?.[0] || 'Team 1';
    const t2Full = m.teams?.[1] || 'Team 2';
    const s1 = fmtScore(m.score?.[0]);
    const s2 = fmtScore(m.score?.[1]);
    const seriesShort = m.name.split(',').slice(1,2).join('').trim() || m.name;
    const statusLine = m.status.length > 60 ? m.status.slice(0,60)+'...' : m.status;
    return `
      <div class="match-card cricket-card" id="card-${m.id}">
        <div class="match-header">
          <span class="match-league">🏏 ${seriesShort}</span>
          <span class="match-live-badge">● LIVE</span>
        </div>
        <div class="match-status-line">${statusLine}</div>
        <div class="match-teams">
          <div class="team-info">
            <div class="team-name">${t1}</div>
            <div class="team-score">${s1}</div>
          </div>
          <div><div class="match-vs">VS</div></div>
          <div class="team-info">
            <div class="team-name">${t2}</div>
            <div class="team-score">${s2}</div>
          </div>
        </div>
        <div class="lk-table">
          <div class="lk-header-row">
            <div></div><div class="lk-col-head">LAGAI</div><div class="lk-col-head">KHAI</div>
          </div>
          <div class="lk-row">
            <div class="lk-team">${t1Full}</div>
            <button class="lk-btn lagai-btn" data-match-id="${m.id}" data-pick="${t1Full} Win (Lagai)" data-odds="${ok.t1L}" data-match-name="${m.name}">${ok.t1L}</button>
            <button class="lk-btn khai-btn"  data-match-id="${m.id}-k1" data-pick="${t1Full} Win (Khai)"  data-odds="${ok.t1K}" data-match-name="${m.name}">${ok.t1K}</button>
          </div>
          <div class="lk-row">
            <div class="lk-team">${t2Full}</div>
            <button class="lk-btn lagai-btn" data-match-id="${m.id}-t2" data-pick="${t2Full} Win (Lagai)" data-odds="${ok.t2L}" data-match-name="${m.name}">${ok.t2L}</button>
            <button class="lk-btn khai-btn"  data-match-id="${m.id}-k2" data-pick="${t2Full} Win (Khai)"  data-odds="${ok.t2K}" data-match-name="${m.name}">${ok.t2K}</button>
          </div>
          <div class="lk-toss-row">
            <div class="lk-team">TOSS</div>
            <button class="lk-btn lagai-btn toss" data-match-id="${m.id}-ts1" data-pick="${t1Full} Wins Toss" data-odds="0.95" data-match-name="${m.name}">0.95</button>
            <button class="lk-btn khai-btn toss"  data-match-id="${m.id}-ts2" data-pick="${t2Full} Wins Toss" data-odds="0.95" data-match-name="${m.name}">0.95</button>
          </div>
        </div>
      </div>`;
  }).join('');

  grid.querySelectorAll('.lk-btn').forEach(btn => btn.addEventListener('click', handleOddsClick));
}

/* ============================================
   RENDER – Cricket Table (Upcoming – real API)
   ============================================ */
function renderCricketTable(matches = cricketState.upcoming) {
  const table = document.getElementById('cricket-table');
  if (!table) return;
  if (matches.length === 0) {
    table.innerHTML = `<div style="text-align:center;padding:24px;color:var(--text-muted)">Loading upcoming matches…</div>`;
    return;
  }

  table.innerHTML = matches.map(m => {
    const t1 = m.teams?.[0] || 'TBD';
    const t2 = m.teams?.[1] || 'TBD';
    const dt = new Date(m.dateTimeGMT + 'Z');
    const timeStr = dt.toLocaleString('en-IN', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:true, timeZone:'Asia/Kolkata' }) + ' IST';
    const meta = m.name.split(',').slice(1).join(',').trim() || m.name;
    // Generate random but realistic LAGAI/KHAI for upcoming
    const baseProb = 0.40 + Math.random() * 0.20;
    const t1L = +(1/baseProb).toFixed(2);
    const t1K = +(t1L + 0.05 + Math.random()*0.05).toFixed(2);
    const t2L = +(1/(1-baseProb)).toFixed(2);
    const t2K = +(t2L + 0.05 + Math.random()*0.05).toFixed(2);
    return `
    <div class="table-match-row" id="row-${m.id}">
      <div class="table-match-info">
        <div class="table-match-name">🏏 ${t1} vs ${t2}</div>
        <div class="table-match-meta">${meta}</div>
      </div>
      <div class="table-match-time">${timeStr}</div>
      <div class="table-odds-group lk-upcoming">
        <div class="lk-upcoming-header"><span>${t1}</span><span>LAGAI</span><span>KHAI</span></div>
        <div class="lk-upcoming-row">
          <span>${t1}</span>
          <button class="table-odds-btn lagai-btn" data-match-id="${m.id}" data-pick="${t1} Lagai" data-odds="${t1L}" data-match-name="${t1} vs ${t2}">${t1L}</button>
          <button class="table-odds-btn khai-btn"  data-match-id="${m.id}-k1" data-pick="${t1} Khai"  data-odds="${t1K}" data-match-name="${t1} vs ${t2}">${t1K}</button>
        </div>
        <div class="lk-upcoming-row">
          <span>${t2}</span>
          <button class="table-odds-btn lagai-btn" data-match-id="${m.id}-t2" data-pick="${t2} Lagai" data-odds="${t2L}" data-match-name="${t1} vs ${t2}">${t2L}</button>
          <button class="table-odds-btn khai-btn"  data-match-id="${m.id}-k2" data-pick="${t2} Khai"  data-odds="${t2K}" data-match-name="${t1} vs ${t2}">${t2K}</button>
        </div>
      </div>
      <span class="table-more">+24 more</span>
    </div>`;
  }).join('');

  table.querySelectorAll('.table-odds-btn').forEach(btn => btn.addEventListener('click', handleOddsClick));
}

/* ============================================
   RENDER – Popular Bets (cricket only)
   ============================================ */
function renderPopularBets() {
  const grid = document.getElementById('popular-grid');
  if (!grid) return;
  grid.innerHTML = popularBets.map(b => `
    <div class="popular-card" id="pop-${b.id}">
      <span class="popular-card-rank">#${b.rank}</span>
      <div class="popular-sport">${b.sport}</div>
      <div class="popular-match">${b.match}</div>
      <div class="popular-market">${b.market}</div>
      <div class="popular-footer">
        <button class="popular-odds-val" data-match-id="${b.id}" data-pick="${b.market}" data-odds="${b.odds}" data-match-name="${b.match}">
          ${formatOdds(b.odds, state.oddsFormat)}
        </button>
        <span class="popular-bets-count">${b.count}</span>
      </div>
    </div>
  `).join('');

  grid.querySelectorAll('.popular-odds-val').forEach(btn => btn.addEventListener('click', handleOddsClick));
}

/* ============================================
   BET SLIP
   ============================================ */
function handleOddsClick(e) {
  const btn = e.currentTarget;
  const matchId = btn.dataset.matchId;
  const pick = btn.dataset.pick;
  const odds = parseFloat(btn.dataset.odds);
  const matchName = btn.dataset.matchName || btn.closest('.match-card')?.querySelector('.match-league')?.textContent || 'Match';

  // Toggle selection
  const existing = state.betSlip.findIndex(b => b.matchId === matchId && b.pick === pick);
  if (existing >= 0) {
    state.betSlip.splice(existing, 1);
    btn.classList.remove('selected');
    showToast('Removed', `${pick} removed from bet slip`, 'info');
  } else {
    // If same match different pick, replace
    const sameMatch = state.betSlip.findIndex(b => b.matchId === matchId);
    if (sameMatch >= 0) {
      // Deselect old button
      document.querySelectorAll(`[data-match-id="${matchId}"]`).forEach(b => b.classList.remove('selected'));
      state.betSlip.splice(sameMatch, 1);
    }
    state.betSlip.push({ matchId, pick, odds, matchName });
    btn.classList.add('selected');
    showToast('Added to Slip', `${pick} @ ${formatOdds(odds, state.oddsFormat)}`, 'success');
  }

  renderBetSlip();
}

function renderBetSlip() {
  const empty = document.getElementById('bet-slip-empty');
  const items = document.getElementById('bet-slip-items');
  const footer = document.getElementById('bet-slip-footer');
  const badge = document.getElementById('bet-count-badge');

  badge.textContent = state.betSlip.length;

  if (state.betSlip.length === 0) {
    empty.style.display = 'flex';
    items.style.display = 'none';
    footer.style.display = 'none';
    return;
  }

  empty.style.display = 'none';
  items.style.display = 'flex';
  footer.style.display = 'block';

  items.innerHTML = state.betSlip.map((b, i) => `
    <div class="bet-slip-item" id="slip-item-${i}">
      <button class="slip-item-remove" data-index="${i}">✕</button>
      <div class="slip-item-match">${b.matchName}</div>
      <div class="slip-item-pick">${b.pick}</div>
      <div class="slip-item-odds">Odds: ${formatOdds(b.odds, state.oddsFormat)}</div>
      <div class="slip-item-stake-row">
        <span class="slip-item-stake-label">₹</span>
        <input class="slip-item-stake" type="number" min="10" placeholder="Stake" value="${b.stake || ''}" data-index="${i}" id="stake-input-${i}" />
      </div>
    </div>
  `).join('');

  // Remove handlers
  items.querySelectorAll('.slip-item-remove').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.currentTarget.dataset.index);
      const removed = state.betSlip[idx];
      // Deselect button in main area
      document.querySelectorAll(`[data-match-id="${removed.matchId}"][data-pick="${removed.pick}"]`)
        .forEach(b => b.classList.remove('selected'));
      state.betSlip.splice(idx, 1);
      renderBetSlip();
      showToast('Removed', 'Bet removed from slip', 'info');
    });
  });

  // Stake input handlers
  items.querySelectorAll('.slip-item-stake').forEach(input => {
    input.addEventListener('input', (e) => {
      const idx = parseInt(e.currentTarget.dataset.index);
      state.betSlip[idx].stake = parseFloat(e.currentTarget.value) || 0;
      updateBetSlipTotals();
    });
  });

  updateBetSlipTotals();
}

function updateBetSlipTotals() {
  const totalStake = state.betSlip.reduce((sum, b) => sum + (b.stake || 0), 0);
  const potentialWin = state.betSlip.reduce((sum, b) => sum + ((b.stake || 0) * b.odds), 0);
  document.getElementById('total-stake').textContent = `₹${totalStake.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  document.getElementById('potential-win').textContent = `₹${potentialWin.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

/* ============================================
   PLACE BET
   ============================================ */
document.getElementById('btn-place-bet').addEventListener('click', async () => {
  if (!state.isLoggedIn) {
    openModal('login');
    showToast('Login Required', 'Please log in to place bets', 'info');
    return;
  }
  const totalStake = state.betSlip.reduce((sum, b) => sum + (b.stake || 0), 0);
  if (totalStake <= 0) {
    showToast('Enter Stake', 'Please enter a stake amount for each bet', 'error');
    return;
  }
  if (totalStake > state.balance) {
    showToast('Insufficient Balance', 'Your balance is too low. Please deposit.', 'error');
    return;
  }

  const btn = document.getElementById('btn-place-bet');
  const originalText = btn.textContent;
  btn.textContent = 'Placing Bet...';
  btn.disabled = true;

  try {
    // Save bets & transactions to DB
    for (const b of state.betSlip) {
      if (b.stake > 0) {
        await dbSaveBet(b);
        await dbSaveTx('bet', -b.stake, null, `Bet: ${b.pick} @ ${b.odds}`);
      }
    }

    updateBalance(-totalStake);
    const bets = state.betSlip.length;
    document.querySelectorAll('.odds-btn.selected, .table-odds-btn.selected, .lk-btn.selected, .table-odds-btn.selected').forEach(b => b.classList.remove('selected'));
    state.betSlip = [];
    renderBetSlip();
    showToast('Bets Placed! 🎉', `${bets} bet${bets > 1 ? 's' : ''} placed for ₹${totalStake.toLocaleString('en-IN')}`, 'success');
  } catch (err) {
    console.error(err);
    showToast('Error', 'Failed to place bet. Try again.', 'error');
  } finally {
    btn.textContent = originalText;
    btn.disabled = false;
  }
});

/* Clear bets */
document.getElementById('clear-bets-btn').addEventListener('click', () => {
  document.querySelectorAll('.odds-btn.selected, .table-odds-btn.selected').forEach(b => b.classList.remove('selected'));
  state.betSlip = [];
  renderBetSlip();
});

/* ============================================
   ODDS FORMAT
   ============================================ */
['decimal', 'fractional', 'american'].forEach(fmt => {
  const btn = document.getElementById(`format-${fmt}`);
  if (btn) btn.addEventListener('click', () => {
    state.oddsFormat = fmt;
    document.querySelectorAll('.format-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderLiveMatches();
    renderCricketTable();
    renderPopularBets();
  });
});

/* Slip tabs */
document.querySelectorAll('.slip-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.slip-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
  });
});

/* ============================================
   MODALS
   ============================================ */
function openModal(type) {
  const overlay = document.getElementById(`${type}-modal-overlay`);
  if (overlay) { 
    overlay.classList.add('open'); 
    document.body.style.overflow = 'hidden'; 
    if (type === 'wallet') {
      loadAndRenderBets();
      loadAndRenderHistory();
    }
  }
}
function closeModal(type) {
  const overlay = document.getElementById(`${type}-modal-overlay`);
  if (overlay) { overlay.classList.remove('open'); document.body.style.overflow = ''; }
}

// Login / Register triggers
document.getElementById('btn-login').addEventListener('click', () => openModal('login'));
document.getElementById('btn-register').addEventListener('click', () => openModal('register'));
document.getElementById('drawer-login')?.addEventListener('click', () => { closeMobileDrawer(); openModal('login'); });
document.getElementById('drawer-register')?.addEventListener('click', () => { closeMobileDrawer(); openModal('register'); });

// Hero CTAs
document.getElementById('hero-cta-1')?.addEventListener('click', () => openModal('register'));
document.getElementById('hero-cta-2')?.addEventListener('click', () => { document.getElementById('live-section')?.scrollIntoView({ behavior: 'smooth' }); });
document.getElementById('hero-cta-3')?.addEventListener('click', () => openModal('register'));

// Close buttons
document.getElementById('login-modal-close').addEventListener('click', () => closeModal('login'));
document.getElementById('register-modal-close').addEventListener('click', () => closeModal('register'));
document.getElementById('wallet-modal-close').addEventListener('click', () => closeModal('wallet'));

// Switch between login / register
document.getElementById('switch-to-register')?.addEventListener('click', (e) => { e.preventDefault(); closeModal('login'); openModal('register'); });
document.getElementById('switch-to-login')?.addEventListener('click', (e) => { e.preventDefault(); closeModal('register'); openModal('login'); });

// Promo bar claim
document.getElementById('promo-claim-btn')?.addEventListener('click', (e) => { e.preventDefault(); openModal('register'); });

// Close on overlay click
['login', 'register', 'wallet'].forEach(type => {
  document.getElementById(`${type}-modal-overlay`)?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal(type);
  });
});

// Promo bar close
document.getElementById('promo-close-btn')?.addEventListener('click', () => {
  document.getElementById('promo-bar').style.display = 'none';
});

/* Password toggle */
function initPasswordToggle(inputId, btnId) {
  const inp = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (!inp || !btn) return;
  btn.addEventListener('click', () => {
    inp.type = inp.type === 'password' ? 'text' : 'password';
    btn.textContent = inp.type === 'password' ? '👁' : '🙈';
  });
}
initPasswordToggle('login-password', 'toggle-login-pass');
initPasswordToggle('reg-password', 'toggle-reg-pass');

/* ============================================
   LOGIN FORM
   ============================================ */
document.getElementById('login-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const pass  = document.getElementById('login-password').value;
  if (!email || !pass) { showToast('Error', 'Please fill in all fields', 'error'); return; }

  const btn = document.getElementById('login-submit-btn');
  btn.textContent = 'Logging in...';
  btn.disabled = true;

  try {
    const { data, error } = await window.supabaseClient.auth.signInWithPassword({ email, password: pass });
    if (error) throw error;

    const profile = await dbGetProfile(data.user.id);
    state.isLoggedIn = true;
    state.userId     = data.user.id;
    state.balance    = parseFloat(profile.balance);

    closeModal('login');
    onLogin(email);
  } catch (err) {
    showToast('Login Failed', err.message || 'Invalid email or password', 'error');
  } finally {
    btn.textContent = 'Log In';
    btn.disabled = false;
  }
});

/* ============================================
   REGISTER FORM
   ============================================ */
document.getElementById('register-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const first = document.getElementById('reg-first').value.trim();
  const last  = document.getElementById('reg-last').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const phone = document.getElementById('reg-phone').value.trim();
  const pass  = document.getElementById('reg-password').value;
  const promo = document.getElementById('reg-promo').value.trim();
  const terms = document.getElementById('reg-terms').checked;
  if (!first || !last || !email || !phone || !pass) { showToast('Error', 'Please fill in all required fields', 'error'); return; }
  if (!terms) { showToast('Error', 'Please accept the Terms & Conditions', 'error'); return; }

  const btn = document.getElementById('register-submit-btn');
  btn.textContent = 'Creating account...';
  btn.disabled = true;

  try {
    // 1. Create auth user
    const { data, error } = await window.supabaseClient.auth.signUp({ email, password: pass });
    if (error) throw error;

    // 2. Insert profile row linked to auth user
    const { error: profileErr } = await window.supabaseClient.from('profiles').insert({
      id: data.user.id,
      first_name: first,
      last_name: last,
      phone,
      balance: 5000.00,
      promo_code: promo || null,
    });
    if (profileErr) throw profileErr;

    state.isLoggedIn = true;
    state.userId     = data.user.id;
    state.balance    = 5000;

    closeModal('register');
    onLogin(email, true);
  } catch (err) {
    showToast('Registration Failed', err.message || 'Could not create account', 'error');
  } finally {
    btn.textContent = 'Create Account & Get Bonus';
    btn.disabled = false;
  }
});

function onLogin(email, isNew = false) {
  // Update header to show wallet balance + avatar + logout button
  const right = document.querySelector('.header-right');
  right.innerHTML = `
    <button class="wallet-header-btn" id="wallet-header-btn">
      💰 ₹<span id="header-balance">${state.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
    </button>
    <div class="user-avatar" id="user-avatar-btn" title="My Account">
      ${email.charAt(0).toUpperCase()}
    </div>
    <button class="btn-logout" id="btn-logout">🚪 Logout</button>
  `;

  // Inject styles
  const style = document.createElement('style');
  style.textContent = `
    .wallet-header-btn {
      padding: 8px 16px;
      border-radius: var(--radius-md);
      background: rgba(249,115,22,0.12);
      border: 1.5px solid rgba(249,115,22,0.4);
      color: var(--orange);
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    .wallet-header-btn:hover { background: rgba(249,115,22,0.2); }
    .user-avatar {
      width: 36px; height: 36px;
      border-radius: 50%;
      background: linear-gradient(135deg, var(--orange), var(--gold));
      color: #fff;
      font-size: 16px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 0 12px rgba(249,115,22,0.4);
    }
    .btn-logout {
      padding: 7px 12px;
      border-radius: var(--radius-md);
      background: rgba(239,68,68,0.12);
      border: 1.5px solid rgba(239,68,68,0.35);
      color: #f87171;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    .btn-logout:hover { background: rgba(239,68,68,0.22); }
  `;
  document.head.appendChild(style);

  document.getElementById('wallet-header-btn')?.addEventListener('click', () => openModal('wallet'));
  document.getElementById('user-avatar-btn')?.addEventListener('click', () => openModal('wallet'));

  // Logout handler
  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    await window.supabaseClient.auth.signOut();
    state.isLoggedIn = false;
    state.userId = null;
    state.betSlip = [];
    location.reload();
  });

  // Show wallet in sidebar
  const sidePanel = document.getElementById('wallet-sidebar-panel');
  if (sidePanel) sidePanel.style.display = 'block';

  if (isNew) {
    showToast('Welcome to BetBlaze! 🎉', 'Account created! ₹5,000 welcome bonus added!', 'success');
  } else {
    showToast('Welcome Back!', `Logged in as ${email}`, 'success');
  }

  // Sync balance display
  updateBalance(0);
}

/* ============================================
   WALLET MODAL
   ============================================ */
// Wallet tabs
document.querySelectorAll('.wallet-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.wallet-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    const panelId = tab.id.replace('wtab-', 'panel-');
    document.querySelectorAll('.wallet-panel').forEach(p => p.classList.add('hidden'));
    document.getElementById(panelId)?.classList.remove('hidden');

    if (tab.id === 'wtab-bets') loadAndRenderBets();
    if (tab.id === 'wtab-history') loadAndRenderHistory();
  });
});

// Quick amount buttons
document.querySelectorAll('.quick-amt').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.quick-amt').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    document.getElementById('deposit-amount').value = btn.dataset.amount;
  });
});

// Payment method select
document.querySelectorAll('.pay-option').forEach(opt => {
  opt.addEventListener('click', () => {
    document.querySelectorAll('.pay-option').forEach(o => o.classList.remove('selected'));
    opt.classList.add('selected');
  });
});

// PG Modal Handlers
document.getElementById('pg-modal-close')?.addEventListener('click', () => {
  document.getElementById('pg-modal-overlay').classList.remove('open');
  document.body.style.overflow = '';
});

// Deposit
document.getElementById('btn-deposit-confirm')?.addEventListener('click', async () => {
  if (!state.isLoggedIn) { closeModal('wallet'); openModal('login'); return; }
  const amt = parseFloat(document.getElementById('deposit-amount').value);
  if (!amt || amt < 100) { showToast('Error', 'Minimum deposit is ₹100', 'error'); return; }
  
  // Open PG Modal
  closeModal('wallet');
  document.getElementById('pg-modal-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
  
  document.getElementById('pg-amount-display').textContent = `₹${amt.toLocaleString('en-IN')}`;
  
  // Reset PG state
  document.getElementById('pg-qr-section').classList.remove('hidden');
  document.getElementById('pg-processing').classList.add('hidden');
  document.getElementById('pg-success').classList.add('hidden');
  
  // Handle PG Pay
  const payBtn = document.getElementById('btn-pg-pay');
  // clone node to remove old listeners if any
  const newPayBtn = payBtn.cloneNode(true);
  payBtn.parentNode.replaceChild(newPayBtn, payBtn);
  
  newPayBtn.addEventListener('click', () => {
    document.getElementById('pg-qr-section').classList.add('hidden');
    document.getElementById('pg-processing').classList.remove('hidden');
    
    // Simulate 3 seconds payment processing
    setTimeout(async () => {
      document.getElementById('pg-processing').classList.add('hidden');
      document.getElementById('pg-success').classList.remove('hidden');
      
      try {
        const method = document.querySelector('.pay-option.selected')?.dataset.method || 'upi';
        await dbSaveTx('deposit', amt, method, 'Deposit');
        updateBalance(amt);
        const hb = document.getElementById('header-balance');
        if (hb) hb.textContent = state.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 });
        document.getElementById('deposit-amount').value = '';
        document.querySelectorAll('.quick-amt').forEach(b => b.classList.remove('selected'));
        
        // Wait 1.5s then close and show toast
        setTimeout(() => {
          document.getElementById('pg-modal-overlay').classList.remove('open');
          document.body.style.overflow = '';
          showToast('Deposit Successful! 💰', `₹${amt.toLocaleString('en-IN')} added to your wallet`, 'success');
        }, 1500);
      } catch (err) {
        document.getElementById('pg-modal-overlay').classList.remove('open');
        document.body.style.overflow = '';
        showToast('Error', 'Deposit failed. Try again.', 'error');
      }
    }, 3000);
  });
});

// Withdraw
document.getElementById('btn-withdraw-confirm')?.addEventListener('click', async () => {
  if (!state.isLoggedIn) { closeModal('wallet'); openModal('login'); return; }
  const amt = parseFloat(document.getElementById('withdraw-amount').value);
  const upi = document.getElementById('withdraw-upi').value.trim();
  if (!amt || amt < 100) { showToast('Error', 'Minimum withdrawal is ₹100', 'error'); return; }
  if (!upi) { showToast('Error', 'Please enter your UPI ID', 'error'); return; }
  if (amt > state.balance) { showToast('Error', 'Insufficient balance', 'error'); return; }
  const btn = document.getElementById('btn-withdraw-confirm');
  btn.textContent = 'Processing...';
  btn.disabled = true;
  try {
    await dbSaveTx('withdrawal', -amt, upi, 'Withdrawal via UPI');
    updateBalance(-amt);
    const hb = document.getElementById('header-balance');
    if (hb) hb.textContent = state.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 });
    document.getElementById('withdraw-amount').value = '';
    document.getElementById('withdraw-upi').value = '';
    showToast('Withdrawal Initiated ⚡', `₹${amt.toLocaleString('en-IN')} sent to ${upi}`, 'success');
  } catch (err) {
    showToast('Error', 'Withdrawal failed. Try again.', 'error');
  } finally {
    btn.textContent = 'Withdraw Now';
    btn.disabled = false;
  }
});

/* ============================================
   MOBILE DRAWER
   ============================================ */
function openMobileDrawer() {
  document.getElementById('mobile-drawer').classList.add('open');
  document.getElementById('drawer-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeMobileDrawer() {
  document.getElementById('mobile-drawer').classList.remove('open');
  document.getElementById('drawer-overlay').classList.remove('open');
  document.body.style.overflow = '';
}
document.getElementById('hamburger-btn')?.addEventListener('click', openMobileDrawer);
document.getElementById('drawer-close')?.addEventListener('click', closeMobileDrawer);
document.getElementById('drawer-overlay')?.addEventListener('click', closeMobileDrawer);

/* ============================================
   SPORTS SIDEBAR INTERACTION
   ============================================ */
document.querySelectorAll('.sport-item').forEach(item => {
  item.addEventListener('click', () => {
    document.querySelectorAll('.sport-item').forEach(s => s.classList.remove('active'));
    item.classList.add('active');
    const name = item.querySelector('.sport-name').textContent;
    showToast('Sport Selected', `Showing ${name} markets`, 'info');
    
    // Clear league filter if cricket is clicked
    document.querySelectorAll('.league-item').forEach(l => l.classList.remove('active'));
    state.selectedLeague = null;
    renderLiveMatches();
    renderCricketTable();
  });
});

// Sidebar Leagues filtering
document.querySelectorAll('.league-item').forEach(item => {
  item.addEventListener('click', () => {
    const wasActive = item.classList.contains('active');
    document.querySelectorAll('.league-item').forEach(l => l.classList.remove('active'));
    
    if (wasActive) {
      showToast('Filters Cleared', 'Showing all cricket matches', 'info');
      state.selectedLeague = null;
      renderLiveMatches();
      renderCricketTable();
      return;
    }

    item.classList.add('active');
    const leagueId = item.id.replace('league-', '');
    const leagueName = item.textContent.trim().substring(2).trim(); // remove emoji
    showToast('League Selected', `Filtering by ${leagueName}`, 'info');
    
    state.selectedLeague = leagueId;
    renderFilteredMatches(leagueId, leagueName);
  });
});

function renderFilteredMatches(leagueId, leagueName) {
  const keywords = {
    ipl: ['ipl', 'indians', 'super kings', 'challengers', 'knight riders', 'titans', 'capitals', 'sunrisers', 'rajasthan', 'lucknow', 'kings xi', 'punjab', 'mumbai', 'chennai', 'kolkata', 'delhi', 'bangalore', 'hyderabad'],
    t20: ['t20', 'world cup', 'wc', 'international', 'cup'],
    bbl: ['bbl', 'big bash', 'strikers', 'heat', 'hurricanes', 'renegades', 'stars', 'scorchers', 'sixers', 'thunder', 'adelaide', 'brisbane', 'hobart', 'melbourne', 'perth', 'sydney'],
    psl: ['psl', 'pakistan super league', 'zalmi', 'qalandars', 'kings', 'sultans', 'united', 'gladiators', 'peshawar', 'lahore', 'karachi', 'multan', 'islamabad', 'quetta'],
    cpl: ['cpl', 'caribbean premier league', 'tallawahs', 'trinbago', 'patriots', 'royals', 'kings', 'warriors', 'jamaica', 'st kitts', 'barbados', 'st lucia', 'guyana']
  };

  const keys = keywords[leagueId] || [];

  const filterFn = m => {
    const nameLower = (m.name || '').toLowerCase();
    const statusLower = (m.status || '').toLowerCase();
    const teamsLower = (m.teams || []).map(t => t.toLowerCase());
    return keys.some(k => nameLower.includes(k) || statusLower.includes(k) || teamsLower.some(t => t.includes(k)));
  };

  const filteredLive = cricketState.live.filter(filterFn);
  const filteredUpcoming = cricketState.upcoming.filter(filterFn);

  const liveGrid = document.getElementById('live-matches-grid');
  const upcomingTable = document.getElementById('cricket-table');

  if (filteredLive.length === 0 && filteredUpcoming.length === 0) {
    showToast('No Matches Found', `No matches found for ${leagueName} currently.`, 'info');
  }

  if (liveGrid) {
    if (filteredLive.length === 0) {
      liveGrid.innerHTML = `
        <div class="no-live-card">
          <div style="font-size:48px;margin-bottom:12px">🏏</div>
          <div style="font-size:16px;font-weight:700;color:var(--text-primary)">No Active Matches</div>
          <div style="font-size:13px;color:var(--text-muted);margin-top:6px">No live matches found for ${leagueName} right now.</div>
        </div>`;
    } else {
      renderLiveMatches(filteredLive);
    }
  }

  if (upcomingTable) {
    if (filteredUpcoming.length === 0) {
      upcomingTable.innerHTML = `<div style="text-align:center;padding:24px;color:var(--text-muted)">No upcoming matches found for ${leagueName} in next fixtures.</div>`;
    } else {
      renderCricketTable(filteredUpcoming);
    }
  }
}

// "My Bets" Navigation Click Handlers
const openMyBets = (e) => {
  if (e) e.preventDefault();
  if (!state.isLoggedIn) {
    openModal('login');
    showToast('Login Required', 'Please log in to see your bets', 'info');
    return;
  }
  openModal('wallet');
  // Click the bets tab
  document.getElementById('wtab-bets')?.click();
};

document.getElementById('nav-my-bets')?.addEventListener('click', openMyBets);
document.getElementById('drawer-my-bets')?.addEventListener('click', openMyBets);
document.getElementById('sidebar-my-bets')?.addEventListener('click', openMyBets);
document.getElementById('sidebar-history')?.addEventListener('click', (e) => {
  if (e) e.preventDefault();
  if (!state.isLoggedIn) {
    openModal('login');
    showToast('Login Required', 'Please log in to see history', 'info');
    return;
  }
  openModal('wallet');
  document.getElementById('wtab-history')?.click();
});

/* ============================================
   LIVE DATA – Auto-refresh every 5 minutes
   ============================================ */
// Flash animation for odds updates
const oddsFlashStyle = document.createElement('style');
oddsFlashStyle.textContent = `
  .lk-btn.odds-flash { animation: lkFlash 0.5s ease; }
  @keyframes lkFlash {
    0%   { background: inherit; }
    40%  { background: rgba(249,115,22,0.25); color: var(--orange); }
    100% { background: inherit; }
  }
`;
document.head.appendChild(oddsFlashStyle);

// Refresh live data from CricAPI every 5 minutes
setInterval(() => {
  fetchCricketData();
  // Flash all lk-btn to signal refresh
  document.querySelectorAll('.lk-btn').forEach(b => {
    b.classList.add('odds-flash');
    setTimeout(() => b.classList.remove('odds-flash'), 500);
  });
}, 5 * 60 * 1000);



/* ============================================
   HEADER SCROLL EFFECT
   ============================================ */
window.addEventListener('scroll', () => {
  const header = document.getElementById('main-header');
  if (window.scrollY > 20) {
    header.style.boxShadow = '0 4px 32px rgba(0,0,0,0.5)';
  } else {
    header.style.boxShadow = 'none';
  }
}, { passive: true });

/* ============================================
   NAV LINK ACTIVE STATE
   ============================================ */
document.querySelectorAll('.nav-link').forEach(link => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    link.classList.add('active');
  });
});

/* ============================================
   INIT – restores Supabase session on page load
   ============================================ */
async function init() {
  initCarousel();
  await fetchCricketData();
  renderPopularBets();
  renderBetSlip();

  // Sidebar deposit button
  document.getElementById('sidebar-deposit-btn')?.addEventListener('click', () => {
    if (!state.isLoggedIn) { openModal('login'); return; }
    openModal('wallet');
  });

  // Promo bar links
  document.getElementById('promo-claim-btn')?.addEventListener('click', (e) => {
    e.preventDefault();
    openModal('register');
  });

  // ── Restore existing login session (user stays logged in after page refresh) ──
  try {
    const { data: { session } } = await window.supabaseClient.auth.getSession();
    if (session) {
      const profile = await dbGetProfile(session.user.id);
      state.isLoggedIn = true;
      state.userId     = session.user.id;
      state.balance    = parseFloat(profile.balance);
      onLogin(session.user.email, false);
      console.log('%c🗄 Session restored', 'color:#22d3ee;font-weight:bold;');
    }
  } catch (err) {
    console.warn('Session restore failed:', err.message);
  }

  console.log('%c⚡ BetBlaze Loaded', 'color: #f97316; font-size: 18px; font-weight: bold;');
  console.log('%cFor educational/demo purposes only.', 'color: #94a3b8; font-size: 12px;');
}

document.addEventListener('DOMContentLoaded', init);

