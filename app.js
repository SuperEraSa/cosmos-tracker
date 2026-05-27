/* ==========================================================================
   Cosmos ATOM Token Tracker - JS Engine & Cache Manager
   ========================================================================== */

// 1. App Configuration & Constants
const CACHE_KEY = 'cosmos_atom_dashboard_cache';
const CACHE_DURATION_MS = 5 * 60 * 1000; // 5 minutes in milliseconds

const COINGECKO_BASE = 'https://api.coingecko.com/api/v3';
const DEFILLAMA_BASE = 'https://api.llama.fi';

// Cosmos Ecosystem Chains tracked in DefiLlama
const COSMOS_ECOSYSTEM_CHAINS = [
  { name: 'Cosmos Hub', slug: 'Cosmos', color: '#7943F2' },
  { name: 'Cronos', slug: 'Cronos', color: '#002D72' },
  { name: 'THORChain', slug: 'Thorchain', color: '#00E676' },
  { name: 'Injective', slug: 'Injective', color: '#00A3FF' },
  { name: 'Sei', slug: 'Sei', color: '#FF3B30' },
  { name: 'Kava', slug: 'Kava', color: '#FF5E00' },
  { name: 'Osmosis', slug: 'Osmosis', color: '#AB47BC' },
  { name: 'Canto', slug: 'Canto', color: '#06FC99' },
  { name: 'Evmos', slug: 'Evmos', color: '#E10098' },
  { name: 'Neutron', slug: 'Neutron', color: '#00E5FF' },
  { name: 'Stride', slug: 'Stride', color: '#FF7043' },
  { name: 'Kujira', slug: 'Kujira', color: '#E0E0E0' },
  { name: 'Secret Network', slug: 'Secret', color: '#000000' },
  { name: 'Dymension', slug: 'Dymension', color: '#FFD54F' },
  { name: 'Axelar', slug: 'Axelar', color: '#26C6DA' }
];

// State variables
let activeChartData = null;
let activeChartTab = '24h'; // '24h' or '90'

// DOM Elements
const priceUsdEl = document.getElementById('price-usd');
const priceInrEl = document.getElementById('price-inr');
const highUsdEl = document.getElementById('high-usd');
const lowUsdEl = document.getElementById('low-usd');
const highInrEl = document.getElementById('high-inr');
const lowInrEl = document.getElementById('low-inr');
const syncTextEl = document.getElementById('sync-status-text');
const btnRefresh = document.getElementById('btn-refresh');
const statusIndicator = document.querySelector('.status-indicator-dot');
const alertBanner = document.getElementById('alert-banner');
const alertMessage = document.getElementById('alert-message');
const alertClose = document.getElementById('alert-close');

const perf4h = document.getElementById('perf-4h');
const perf24h = document.getElementById('perf-24h');
const perf7d = document.getElementById('perf-7d');
const perf30d = document.getElementById('perf-30d');
const perf3m = document.getElementById('perf-3m');
const perf1y = document.getElementById('perf-1y');

const rankEl = document.getElementById('atom-rank');
const marketCapUsdEl = document.getElementById('market-cap-usd');
const volume24hEl = document.getElementById('volume-24h');

const ecosystemTvlEl = document.getElementById('ecosystem-tvl');
const tvlBreakdownList = document.getElementById('tvl-breakdown-list');
const osmosisVolumeEl = document.getElementById('osmosis-volume');

const svgChart = document.getElementById('svg-price-chart');
const chartArea = document.getElementById('chart-area');
const chartLine = document.getElementById('chart-line');
const chartLoader = document.getElementById('chart-loader');
const chartTooltip = document.getElementById('chart-tooltip');
const yLabelMax = document.getElementById('y-label-max');
const yLabelMid = document.getElementById('y-label-mid');
const yLabelMin = document.getElementById('y-label-min');
const xLabelStart = document.getElementById('x-label-start');
const xLabelMid = document.getElementById('x-label-mid');
const xLabelEnd = document.getElementById('x-label-end');

// ==========================================================================
// 2. Local Storage Cache Engine
// ==========================================================================

function getCachedData() {
  try {
    const rawCache = localStorage.getItem(CACHE_KEY);
    if (!rawCache) return null;
    const cacheObj = JSON.parse(rawCache);
    const age = Date.now() - cacheObj.timestamp;
    if (age < CACHE_DURATION_MS) {
      return cacheObj;
    }
  } catch (e) {
    console.error('Failed to read from localStorage cache:', e);
  }
  return null;
}

function saveToCache(data) {
  try {
    const cacheObj = {
      ...data,
      timestamp: Date.now()
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(cacheObj));
  } catch (e) {
    console.error('Failed to write to localStorage cache:', e);
  }
}

// ==========================================================================
// 3. Helper Functions
// ==========================================================================

function formatCurrency(val, currency = 'USD', decimals = 2) {
  if (val === null || val === undefined) return '--';
  
  const symbol = currency === 'USD' ? '$' : '₹';
  
  if (val >= 1e9) {
    return symbol + (val / 1e9).toFixed(decimals) + 'B';
  }
  if (val >= 1e6) {
    return symbol + (val / 1e6).toFixed(decimals) + 'M';
  }
  
  return symbol + val.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatPercentage(val) {
  if (val === null || val === undefined || isNaN(val)) return '--%';
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(2)}%`;
}

function setPercentageColor(element, val) {
  if (element) {
    element.classList.remove('positive', 'negative');
    if (val > 0) {
      element.classList.add('positive');
    } else if (val < 0) {
      element.classList.add('negative');
    }
  }
}

function updateSyncStatusText(timestamp) {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) {
    syncTextEl.innerText = `Synced just now`;
  } else {
    const mins = Math.floor(diffSec / 60);
    syncTextEl.innerText = `Synced ${mins}m ago`;
  }
}

function showAlert(message) {
  alertMessage.innerText = message;
  alertBanner.classList.remove('hidden');
}

function hideAlert() {
  alertBanner.classList.add('hidden');
}

// ==========================================================================
// 4. API Fetching Modules
// ==========================================================================

async function fetchPricesAndMetadata() {
  const url = `${COINGECKO_BASE}/coins/cosmos?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 429) throw new Error('CoinGecko API limit reached');
    throw new Error(`Price fetch failed: ${res.statusText}`);
  }
  return await res.json();
}

async function fetchHistoricalChart(days) {
  const url = `${COINGECKO_BASE}/coins/cosmos/market_chart?vs_currency=usd&days=${days}`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 429) throw new Error('CoinGecko API limit reached');
    throw new Error(`Chart fetch failed (${days}d): ${res.statusText}`);
  }
  return await res.json();
}

async function fetchEcosystemTVL() {
  const url = `${DEFILLAMA_BASE}/v2/chains`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Llama chains TVL fetch failed: ${res.statusText}`);
  return await res.json();
}

async function fetchOsmosisDEXVolume() {
  const url = `${DEFILLAMA_BASE}/overview/dexs/osmosis`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Osmosis DEX volume fetch failed: ${res.statusText}`);
  return await res.json();
}

// ==========================================================================
// 5. Main Sync Engine
// ==========================================================================

async function syncDashboardData(forceRefresh = false) {
  // Toggle loading indicators
  btnRefresh.classList.add('syncing');
  statusIndicator.classList.add('syncing');
  statusIndicator.classList.remove('error');
  
  if (!forceRefresh) {
    const cached = getCachedData();
    if (cached) {
      console.log('Loading dashboard data from local cache...');
      renderUI(cached);
      
      // Setup periodic indicator update
      updateSyncStatusText(cached.timestamp);
      
      btnRefresh.classList.remove('syncing');
      statusIndicator.classList.remove('syncing');
      return;
    }
  }

  try {
    syncTextEl.innerText = 'Syncing price feeds...';
    hideAlert();

    // Run fetches concurrently
    const [pricesObj, chart1dObj, chart90dObj, tvlObj, dexObj] = await Promise.all([
      fetchPricesAndMetadata(),
      fetchHistoricalChart(1),
      fetchHistoricalChart(90),
      fetchEcosystemTVL(),
      fetchOsmosisDEXVolume()
    ]);

    // Data parsing
    const dashboardData = {
      priceData: pricesObj,
      chartData24h: chart1dObj,
      chartData90d: chart90dObj,
      llamaChainsData: tvlObj,
      osmosisDexData: dexObj
    };

    // Cache the consolidated object
    saveToCache(dashboardData);

    // Render interface
    renderUI(dashboardData);
    syncTextEl.innerText = 'Synced just now';

  } catch (err) {
    console.error('Synchronization failed:', err);
    statusIndicator.classList.add('error');
    statusIndicator.classList.remove('syncing');
    
    // Attempt fallback to expired cache if available
    try {
      const rawCache = localStorage.getItem(CACHE_KEY);
      if (rawCache) {
        const cacheObj = JSON.parse(rawCache);
        renderUI(cacheObj);
        showAlert(`${err.message}. Showing previous cached data.`);
        syncTextEl.innerText = 'Sync Failed (Cached view)';
        return;
      }
    } catch (e) {
      console.error('Expired cache retrieval failed:', e);
    }
    
    showAlert(`Sync Error: ${err.message}. Please try again later.`);
    syncTextEl.innerText = 'Sync Failed';
  } finally {
    btnRefresh.classList.remove('syncing');
    statusIndicator.classList.remove('syncing');
  }
}

// ==========================================================================
// 6. UI Renderer Modules
// ==========================================================================

function renderUI(data) {
  renderPrices(data.priceData);
  renderPerformanceMatrix(data.priceData, data.chartData24h, data.chartData90d);
  renderMarketPosition(data.priceData);
  renderEcosystemTVL(data.llamaChainsData);
  renderOsmosisDEX(data.osmosisDexData);
  
  // Store historical charts in global memory and render active tab
  activeChartData = {
    '24h': data.chartData24h.prices,
    '90': data.chartData90d.prices
  };
  renderSVGChart();
}

function renderPrices(priceData) {
  const currentPriceUsd = priceData.market_data.current_price.usd;
  const currentPriceInr = priceData.market_data.current_price.inr;
  
  priceUsdEl.innerText = currentPriceUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  priceInrEl.innerText = currentPriceInr.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  
  highUsdEl.innerText = formatCurrency(priceData.market_data.high_24h.usd, 'USD');
  lowUsdEl.innerText = formatCurrency(priceData.market_data.low_24h.usd, 'USD');
  
  highInrEl.innerText = formatCurrency(priceData.market_data.high_24h.inr, 'INR');
  lowInrEl.innerText = formatCurrency(priceData.market_data.low_24h.inr, 'INR');
}

function renderPerformanceMatrix(priceData, chart1d, chart90d) {
  const mData = priceData.market_data;
  
  // 1. Calculate 4-Hour Percentage Change from 24h market chart
  let pct4h = null;
  if (chart1d && chart1d.prices && chart1d.prices.length > 0) {
    const prices = chart1d.prices;
    const latest = prices[prices.length - 1];
    const latestTime = latest[0];
    const latestPrice = latest[1];
    
    const target4hAgo = latestTime - (4 * 60 * 60 * 1000);
    
    // Find closest element to target timestamp
    let closestPoint = prices[0];
    let minDiff = Math.abs(prices[0][0] - target4hAgo);
    
    for (let i = 1; i < prices.length; i++) {
      const diff = Math.abs(prices[i][0] - target4hAgo);
      if (diff < minDiff) {
        minDiff = diff;
        closestPoint = prices[i];
      }
    }
    
    const historicalPrice = closestPoint[1];
    pct4h = ((latestPrice - historicalPrice) / historicalPrice) * 100;
  }
  
  // 2. Calculate 3-Month (90 days) Change from 90d chart
  let pct3m = null;
  if (chart90d && chart90d.prices && chart90d.prices.length > 0) {
    const prices = chart90d.prices;
    const price90dAgo = prices[0][1];
    const currentPrice = mData.current_price.usd;
    pct3m = ((currentPrice - price90dAgo) / price90dAgo) * 100;
  }

  // Timeframe variables
  const val4h = pct4h;
  const val24h = mData.price_change_percentage_24h;
  const val7d = mData.price_change_percentage_7d;
  const val30d = mData.price_change_percentage_30d;
  const val3m = pct3m;
  const val1y = mData.price_change_percentage_1y;

  // Set DOM text
  perf4h.querySelector('.matrix-value').innerText = formatPercentage(val4h);
  perf24h.querySelector('.matrix-value').innerText = formatPercentage(val24h);
  perf7d.querySelector('.matrix-value').innerText = formatPercentage(val7d);
  perf30d.querySelector('.matrix-value').innerText = formatPercentage(val30d);
  perf3m.querySelector('.matrix-value').innerText = formatPercentage(val3m);
  perf1y.querySelector('.matrix-value').innerText = formatPercentage(val1y);

  // Set Color-coding rules
  setPercentageColor(perf4h, val4h);
  setPercentageColor(perf24h, val24h);
  setPercentageColor(perf7d, val7d);
  setPercentageColor(perf30d, val30d);
  setPercentageColor(perf3m, val3m);
  setPercentageColor(perf1y, val1y);
}

function renderMarketPosition(priceData) {
  const rank = priceData.market_cap_rank;
  rankEl.innerText = rank ? `#${rank}` : '#--';
  
  marketCapUsdEl.innerText = formatCurrency(priceData.market_data.market_cap.usd, 'USD');
  volume24hEl.innerText = formatCurrency(priceData.market_data.total_volume.usd, 'USD');
}

function renderEcosystemTVL(chainsData) {
  if (!chainsData || !Array.isArray(chainsData)) {
    ecosystemTvlEl.innerText = '--';
    return;
  }

  // Filter chains matching our Ecosystem definition
  const cosmosChainsFiltered = [];
  let combinedTvl = 0;

  chainsData.forEach(chain => {
    const match = COSMOS_ECOSYSTEM_CHAINS.find(c => c.slug.toLowerCase() === chain.name.toLowerCase());
    if (match) {
      combinedTvl += chain.tvl || 0;
      cosmosChainsFiltered.push({
        name: match.name,
        slug: match.slug,
        color: match.color,
        tvl: chain.tvl || 0
      });
    }
  });

  // Display aggregated total
  ecosystemTvlEl.innerText = formatCurrency(combinedTvl, 'USD', 2);

  // Sort matched chains descending by TVL
  cosmosChainsFiltered.sort((a, b) => b.tvl - a.tvl);

  // Empty breakdown loader and fill
  tvlBreakdownList.innerHTML = '';

  if (cosmosChainsFiltered.length === 0) {
    tvlBreakdownList.innerHTML = '<div class="breakdown-loader">No TVL data available</div>';
    return;
  }

  cosmosChainsFiltered.forEach((chain, index) => {
    const sharePercentage = combinedTvl > 0 ? (chain.tvl / combinedTvl) * 100 : 0;
    
    // Create breakdown row structure
    const row = document.createElement('div');
    row.className = 'breakdown-row';
    row.innerHTML = `
      <div class="breakdown-meta">
        <span class="chain-rank-badge">${index + 1}</span>
        <span class="chain-name">${chain.name}</span>
      </div>
      <div class="tvl-share-container">
        <div class="tvl-share-bar" style="width: ${sharePercentage}%; background: ${chain.color || 'var(--accent-purple)'}"></div>
      </div>
      <span class="chain-tvl-value">${formatCurrency(chain.tvl, 'USD', 1)}</span>
    `;
    tvlBreakdownList.appendChild(row);
  });
}

function renderOsmosisDEX(dexData) {
  // Llama DEX volume overview returns volume metrics inside the root payload or historical arrays
  let volume24h = 0;
  if (dexData) {
    // Standard Llama DEX volumes payload parsing
    volume24h = dexData.total24h || dexData.volume24h || 0;
  }
  
  osmosisVolumeEl.innerText = formatCurrency(volume24h, 'USD', 2);
}

// ==========================================================================
// 7. Interactive SVG Line Chart Module
// ==========================================================================

function renderSVGChart() {
  if (!activeChartData || !activeChartData[activeChartTab]) {
    chartLoader.classList.remove('hidden');
    return;
  }

  chartLoader.classList.add('hidden');
  const rawPrices = activeChartData[activeChartTab];
  
  // Clean / downsample data if needed (e.g. limit to 120 points for visual clarity)
  const dataPoints = [];
  const step = Math.max(1, Math.floor(rawPrices.length / 120));
  
  for (let i = 0; i < rawPrices.length; i += step) {
    dataPoints.push(rawPrices[i]);
  }
  
  // Ensure the last point is always included for accurate current views
  if ((rawPrices.length - 1) % step !== 0) {
    dataPoints.push(rawPrices[rawPrices.length - 1]);
  }

  // 1. Calculate price min, max, and coordinates
  const pricesOnly = dataPoints.map(p => p[1]);
  const minP = Math.min(...pricesOnly);
  const maxP = Math.max(...pricesOnly);
  const priceRange = maxP - minP || 1;
  
  // Apply a 10% vertical padding so trendlines do not collide with bounds
  const paddedMin = Math.max(0, minP - (priceRange * 0.1));
  const paddedMax = maxP + (priceRange * 0.1);
  const paddedRange = paddedMax - paddedMin;

  const width = 600;
  const height = 240;
  const paddingLeft = 0;
  const paddingRight = 0;
  const paddingTop = 40;
  const paddingBottom = 20;
  
  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  // 2. Map prices to coordinates
  const coordinates = dataPoints.map((point, index) => {
    const x = paddingLeft + (index / (dataPoints.length - 1)) * chartWidth;
    const y = height - paddingBottom - ((point[1] - paddedMin) / paddedRange) * chartHeight;
    return { x, y, time: point[0], price: point[1] };
  });

  // 3. Assemble SVG line path ('d' string)
  let pathD = `M ${coordinates[0].x} ${coordinates[0].y}`;
  for (let i = 1; i < coordinates.length; i++) {
    pathD += ` L ${coordinates[i].x} ${coordinates[i].y}`;
  }

  // Update line path element
  chartLine.setAttribute('d', pathD);

  // 4. Assemble SVG area path (fill path that closes at the bottom)
  const areaD = `${pathD} L ${coordinates[coordinates.length - 1].x} ${height - paddingBottom} L ${coordinates[0].x} ${height - paddingBottom} Z`;
  chartArea.setAttribute('d', areaD);

  // 5. Update Axis labels
  yLabelMax.innerText = `$${paddedMax.toFixed(2)}`;
  yLabelMid.innerText = `$${((paddedMax + paddedMin) / 2).toFixed(2)}`;
  yLabelMin.innerText = `$${paddedMin.toFixed(2)}`;

  // Formatted date labels
  const startTime = new Date(coordinates[0].time);
  const endTime = new Date(coordinates[coordinates.length - 1].time);
  
  if (activeChartTab === '24h') {
    xLabelStart.innerText = startTime.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    xLabelMid.innerText = new Date(coordinates[Math.floor(coordinates.length / 2)].time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    xLabelEnd.innerText = endTime.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  } else {
    // 90 days
    xLabelStart.innerText = startTime.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    xLabelMid.innerText = new Date(coordinates[Math.floor(coordinates.length / 2)].time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    xLabelEnd.innerText = endTime.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  // Setup interactive tooltip logic
  setupChartInteractions(coordinates);
}

function setupChartInteractions(coords) {
  // Remove existing listeners
  const newSvg = svgChart.cloneNode(true);
  svgChart.parentNode.replaceChild(newSvg, svgChart);
  
  const activeSvg = document.getElementById('svg-price-chart');
  
  activeSvg.addEventListener('mousemove', (e) => {
    const rect = activeSvg.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    
    // Scale mouse position to coordinates
    const scaleX = (mouseX / rect.width) * 600;
    
    // Find closest index point mathematically
    let closestPoint = coords[0];
    let minDiff = Math.abs(coords[0].x - scaleX);
    
    for (let i = 1; i < coords.length; i++) {
      const diff = Math.abs(coords[i].x - scaleX);
      if (diff < minDiff) {
        minDiff = diff;
        closestPoint = coords[i];
      }
    }
    
    // Position tooltip
    const tooltipX = (closestPoint.x / 600) * rect.width;
    const tooltipY = (closestPoint.y / 240) * rect.height;
    
    chartTooltip.style.left = `${tooltipX}px`;
    chartTooltip.style.top = `${tooltipY}px`;
    chartTooltip.classList.remove('hidden');
    
    // Format tooltip content
    const tooltipDate = new Date(closestPoint.time);
    const dateStr = activeChartTab === '24h' 
      ? tooltipDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + tooltipDate.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      : tooltipDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      
    chartTooltip.querySelector('.tooltip-time').innerText = dateStr;
    chartTooltip.querySelector('.tooltip-price').innerText = `$${closestPoint.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  });
  
  activeSvg.addEventListener('mouseleave', () => {
    chartTooltip.classList.add('hidden');
  });
}

// ==========================================================================
// 8. Event Listeners & Bootstrapping
// ==========================================================================

// Setup refresh click
btnRefresh.addEventListener('click', () => {
  syncDashboardData(true);
});

// Setup alert banner closing
alertClose.addEventListener('click', hideAlert);

// Setup historical chart switcher tabs
document.querySelectorAll('.chart-tab').forEach(tab => {
  tab.addEventListener('click', (e) => {
    document.querySelectorAll('.chart-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    
    activeChartTab = tab.getAttribute('data-days');
    renderSVGChart();
  });
});

// Setup interval polling to update the dynamic "Synced Xm ago" status text
setInterval(() => {
  try {
    const rawCache = localStorage.getItem(CACHE_KEY);
    if (rawCache) {
      const cacheObj = JSON.parse(rawCache);
      updateSyncStatusText(cacheObj.timestamp);
    }
  } catch (e) {}
}, 30000); // every 30 seconds

// Boot the dashboard
document.addEventListener('DOMContentLoaded', () => {
  syncDashboardData(false);
});
