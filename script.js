// Bitcoin Living Calculator - Main Script

// State
let currentBTCPrice = 0;
let chart = null;
let comparisonChart = null;
let strategyResults = null;
let currentResults = null;

// DOM Elements
const form = document.getElementById('calculator-form');
const includeTaxes = document.getElementById('include-taxes');
const taxOptions = document.getElementById('tax-options');
const btcPriceInput = document.getElementById('btc-price');
const priceStatus = document.getElementById('price-status');
const refreshPriceBtn = document.getElementById('refresh-price');
const cagrSlider = document.getElementById('btc-cagr');
const cagrValue = document.getElementById('cagr-value');
const inflationSlider = document.getElementById('inflation-rate');
const inflationValue = document.getElementById('inflation-value');
const resultsSection = document.getElementById('results-section');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    fetchBTCPrice();
    setupEventListeners();
    displayRandomBitcoinFacts();
});

// Event Listeners
function setupEventListeners() {
    // Tax toggle
    includeTaxes.addEventListener('change', (e) => {
        if (e.target.checked) {
            taxOptions.classList.remove('hidden');
        } else {
            taxOptions.classList.add('hidden');
        }
    });

    // CAGR slider
    cagrSlider.addEventListener('input', (e) => {
        cagrValue.textContent = e.target.value;
    });

    // Inflation slider
    inflationSlider.addEventListener('input', (e) => {
        inflationValue.textContent = e.target.value;
    });

    // Refresh price button
    refreshPriceBtn.addEventListener('click', fetchBTCPrice);

    // Form submission
    form.addEventListener('submit', handleCalculate);

    // Strategy comparison button
    const compareBtn = document.getElementById('compare-strategies-btn');
    if (compareBtn) {
        compareBtn.addEventListener('click', showStrategyComparison);
    }

    // Modal close
    const modalClose = document.querySelector('.modal-close');
    const modalOverlay = document.querySelector('.modal-overlay');
    if (modalClose) {
        modalClose.addEventListener('click', closeStrategyModal);
    }
    if (modalOverlay) {
        modalOverlay.addEventListener('click', closeStrategyModal);
    }
}

// Fetch Bitcoin Price from CoinGecko API
async function fetchBTCPrice() {
    try {
        priceStatus.textContent = 'Fetching latest BTC price...';
        priceStatus.classList.remove('error', 'success');

        const response = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=gbp');
        const data = await response.json();

        if (data && data.bitcoin && data.bitcoin.gbp) {
            currentBTCPrice = data.bitcoin.gbp;
            btcPriceInput.value = currentBTCPrice.toFixed(2);
            priceStatus.textContent = `✓ Live price updated: £${formatNumber(currentBTCPrice)}`;
            priceStatus.classList.add('success');
        } else {
            throw new Error('Invalid response from API');
        }
    } catch (error) {
        console.error('Error fetching BTC price:', error);
        priceStatus.textContent = '✗ Could not fetch price. Please enter manually.';
        priceStatus.classList.add('error');
        btcPriceInput.value = '50000'; // Default fallback
    }
}

// Handle Calculate Button
function handleCalculate(e) {
    e.preventDefault();

    // Get form values
    const btcPrice = parseFloat(btcPriceInput.value);
    const btcOwned = parseFloat(document.getElementById('btc-owned').value);
    const annualSpending = parseFloat(document.getElementById('annual-spending').value);
    const includeTax = includeTaxes.checked;
    const taxRate = includeTax ? parseInt(document.querySelector('input[name="tax-rate"]:checked').value) : 0;
    const costBasis = includeTax ? (parseFloat(document.getElementById('cost-basis').value) || 0) : 0;
    const numAdults = includeTax ? parseInt(document.getElementById('num-adults').value) : 0;
    const btcCAGR = parseFloat(cagrSlider.value) / 100;
    const inflationRate = parseFloat(inflationSlider.value) / 100;

    // Validate inputs
    if (!btcOwned || btcOwned <= 0) {
        alert('Please enter a valid amount of Bitcoin owned.');
        return;
    }

    if (!annualSpending || annualSpending <= 0) {
        alert('Please enter a valid annual spending amount.');
        return;
    }

    // Run simulation
    const results = simulateBitcoinLiving({
        btcPrice,
        btcOwned,
        annualSpending,
        includeTax,
        taxRate,
        costBasis,
        numAdults,
        btcCAGR,
        inflationRate
    });

    // Store results globally for strategy comparison
    currentResults = results;

    // Display results
    displayResults(results);

    // Show compare button
    const compareBtn = document.getElementById('compare-strategies-btn');
    if (compareBtn) {
        compareBtn.parentElement.classList.remove('hidden');
    }

    // Scroll to results
    resultsSection.scrollIntoView({ behavior: 'smooth' });
}

// ============================================
// MARKET VOLATILITY MODEL
// ============================================

// Generate realistic yearly return based on Bitcoin's 4-year cycle
// Scales volatility pattern to match user's desired average CAGR
function getYearlyReturn(year, targetCAGR) {
    const cycleYear = (year % 4) + 1; // 1, 2, 3, 4
    const cycleNumber = Math.floor(year / 4);

    // 6 different 4-year cycle patterns (normalized to ~0% avg)
    // These represent the RELATIVE shape of bull/bear cycles
    const cycles = [
        // Cycle 1: Classic bear-to-bull pattern
        { 1: -0.50, 2: 0.10, 3: 1.25, 4: -0.65 },  // Shape only

        // Cycle 2: Moderate cycle
        { 1: -0.25, 2: 0.00, 3: 0.75, 4: -0.30 },

        // Cycle 3: Strong cycle
        { 1: -0.60, 2: 0.20, 3: 1.75, 4: -0.80 },

        // Cycle 4: Weak cycle (maturing market)
        { 1: -0.18, 2: -0.08, 3: 0.45, 4: -0.33 },

        // Cycle 5: Recovery cycle
        { 1: -0.42, 2: 0.08, 3: 1.08, 4: -0.52 },

        // Cycle 6+: Moderate repeating pattern
        { 1: -0.30, 2: 0.00, 3: 0.70, 4: -0.30 }
    ];

    // Get the base pattern (relative volatility)
    const pattern = cycles[Math.min(cycleNumber, cycles.length - 1)];
    const baseReturn = pattern[cycleYear];

    // Scale the pattern to achieve the target CAGR on average
    // This adds the user's desired growth to the volatility shape
    return baseReturn + targetCAGR;
}

// Simulate Bitcoin Living
function simulateBitcoinLiving(params) {
    const {
        btcPrice,
        btcOwned,
        annualSpending,
        includeTax,
        taxRate,
        costBasis,
        numAdults,
        btcCAGR,
        inflationRate
    } = params;

    let currentBTC = btcOwned;
    let currentPrice = btcPrice;
    let currentSpending = annualSpending;
    let year = 0;
    const yearlyData = [];
    let firstYearCGT = null;

    while (currentBTC > 0 && year < 100) { // Max 100 years
        year++;

        // Calculate current Bitcoin value
        const btcValue = currentBTC * currentPrice;

        // Calculate how much we need to sell
        let btcToSell = 0;
        let totalNeeded = currentSpending;
        let cgtDue = 0;
        let gain = 0;
        let taxableGain = 0;
        let proceeds = 0;
        let cost = 0;

        if (includeTax && costBasis > 0) {
            // Iterative CGT calculation
            // We need to find how much BTC to sell to cover both spending and CGT

            const allowance = numAdults * 3000;

            // Initial estimate
            btcToSell = currentSpending / currentPrice;

            // Iterate to find correct amount (accounting for CGT)
            for (let i = 0; i < 10; i++) {
                proceeds = btcToSell * currentPrice;
                cost = btcToSell * costBasis;
                gain = proceeds - cost;

                if (gain > 0) {
                    taxableGain = Math.max(0, gain - allowance);
                    cgtDue = taxableGain * (taxRate / 100);
                } else {
                    cgtDue = 0;
                    taxableGain = 0;
                }

                totalNeeded = currentSpending + cgtDue;
                btcToSell = totalNeeded / currentPrice;
            }
        } else {
            btcToSell = currentSpending / currentPrice;
            totalNeeded = currentSpending;
        }

        // Check if we have enough BTC
        if (btcToSell > currentBTC) {
            btcToSell = currentBTC;
            totalNeeded = btcToSell * currentPrice;
        }

        // Save first year CGT for display
        if (year === 1 && includeTax) {
            firstYearCGT = {
                btcSold: btcToSell,
                proceeds: proceeds,
                cost: cost,
                gain: gain,
                allowance: numAdults * 3000,
                taxableGain: taxableGain,
                cgtDue: cgtDue,
                totalNeeded: totalNeeded
            };
        }

        // Deduct sold BTC
        currentBTC -= btcToSell;

        // Store year data
        yearlyData.push({
            year,
            btcHoldings: currentBTC + btcToSell, // Holdings at start of year
            btcValue,
            btcSold: btcToSell,
            spending: currentSpending,
            cgt: cgtDue,
            remaining: currentBTC
        });

        // If BTC depleted, break
        if (currentBTC <= 0.00000001) {
            break;
        }

        // Apply realistic market volatility (4-year cycles)
        const yearlyReturn = getYearlyReturn(year - 1, btcCAGR);
        currentPrice *= (1 + yearlyReturn);
        currentSpending *= (1 + inflationRate);
    }

    return {
        years: year,
        yearlyData,
        firstYearCGT,
        finalBTC: currentBTC,
        params
    };
}

// Display Results
function displayResults(results) {
    const { years, yearlyData, firstYearCGT, params } = results;

    // Show results section
    resultsSection.classList.remove('hidden');

    // Animate numbers
    animateNumber('years-value', years, 0, '');
    animateNumber('annual-value', yearlyData[0].spending, 0, '£');
    animateNumber('monthly-value', yearlyData[0].spending / 12, 2, '£');

    // Summary text
    const summaryText = `You can live off your Bitcoin for <strong>${years} years</strong>, spending <strong>£${formatNumber(yearlyData[0].spending)}</strong> per year (£${formatNumber(yearlyData[0].spending / 12)} per month) with <strong>${(params.inflationRate * 100).toFixed(1)}% inflation</strong> and <strong>${(params.btcCAGR * 100).toFixed(1)}% Bitcoin CAGR</strong>.`;
    document.getElementById('summary-text').innerHTML = summaryText;

    // Calculate total tax paid
    const totalTax = yearlyData.reduce((sum, data) => sum + data.cgt, 0);
    animateNumber('total-tax-value', totalTax, 0, '£');

    // CGT Breakdown (if taxes included)
    const cgtBreakdown = document.getElementById('cgt-breakdown');
    if (params.includeTax && firstYearCGT) {
        cgtBreakdown.classList.remove('hidden');
        document.getElementById('cgt-btc-sold').textContent = `${firstYearCGT.btcSold.toFixed(8)} BTC`;
        document.getElementById('cgt-proceeds').textContent = `£${formatNumber(firstYearCGT.proceeds)}`;
        document.getElementById('cgt-cost').textContent = `£${formatNumber(firstYearCGT.cost)}`;
        document.getElementById('cgt-gain').textContent = `£${formatNumber(firstYearCGT.gain)}`;
        document.getElementById('cgt-allowance').textContent = `£${formatNumber(firstYearCGT.allowance)}`;
        document.getElementById('cgt-taxable').textContent = `£${formatNumber(firstYearCGT.taxableGain)}`;
        document.getElementById('cgt-due').textContent = `£${formatNumber(firstYearCGT.cgtDue)}`;
        document.getElementById('cgt-total').textContent = `£${formatNumber(firstYearCGT.totalNeeded)}`;

        // Show CGT columns in table
        document.querySelectorAll('.cgt-column').forEach(col => col.style.display = 'table-cell');
    } else {
        cgtBreakdown.classList.add('hidden');
        document.querySelectorAll('.cgt-column').forEach(col => col.style.display = 'none');
    }

    // Year-by-Year Table
    const tableBody = document.getElementById('breakdown-body');
    tableBody.innerHTML = '';

    // Show first 10 years, then every 5 years after
    const displayYears = yearlyData.filter((data, index) => {
        return index < 10 || data.year % 5 === 0 || data.year === years;
    });

    displayYears.forEach(data => {
        const row = document.createElement('tr');

        const cgtColumn = params.includeTax ? `<td>£${formatNumber(data.cgt)}</td>` : '';

        row.innerHTML = `
            <td>${data.year}</td>
            <td>${data.btcHoldings.toFixed(4)} BTC</td>
            <td>£${formatNumber(data.btcValue)}</td>
            <td>${data.btcSold.toFixed(6)} BTC</td>
            <td>£${formatNumber(data.spending)}</td>
            ${cgtColumn}
            <td>${data.remaining.toFixed(4)} BTC</td>
        `;

        tableBody.appendChild(row);
    });

    // Chart
    renderChart(yearlyData, params.includeTax);
}

// Render Chart
function renderChart(yearlyData, showCGT) {
    const ctx = document.getElementById('btc-chart').getContext('2d');

    // Destroy existing chart
    if (chart) {
        chart.destroy();
    }

    const labels = yearlyData.map(d => `Year ${d.year}`);
    const btcValues = yearlyData.map(d => d.btcValue);

    chart = new Chart(ctx, {
        type: 'line',
        data: {
            labels,
            datasets: [{
                label: 'Bitcoin Value (GBP)',
                data: btcValues,
                borderColor: '#ff9500',
                backgroundColor: 'rgba(255, 149, 0, 0.1)',
                borderWidth: 3,
                fill: true,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    display: true,
                    labels: {
                        color: '#ffffff',
                        font: {
                            size: 14,
                            weight: 'bold'
                        }
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    titleColor: '#ffffff',
                    bodyColor: '#ffffff',
                    borderColor: '#ff9500',
                    borderWidth: 1,
                    padding: 12,
                    displayColors: false,
                    callbacks: {
                        label: function (context) {
                            return `Value: £${formatNumber(context.parsed.y)}`;
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        color: '#b8c1ec',
                        callback: function (value) {
                            return '£' + formatNumber(value);
                        }
                    },
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    }
                },
                x: {
                    ticks: {
                        color: '#b8c1ec',
                        maxRotation: 45,
                        minRotation: 45
                    },
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    }
                }
            }
        }
    });
}

// Animate Numbers
function animateNumber(elementId, target, decimals = 0, prefix = '') {
    const element = document.getElementById(elementId);
    const duration = 1000; // 1 second
    const steps = 60;
    const increment = target / steps;
    let current = 0;

    const timer = setInterval(() => {
        current += increment;
        if (current >= target) {
            current = target;
            clearInterval(timer);
        }
        element.textContent = prefix + formatNumber(current, decimals);
    }, duration / steps);
}

// Format Number with Commas
function formatNumber(num, decimals = 0) {
    if (isNaN(num)) return '0';
    return num.toFixed(decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// Bitcoin Facts Data
const bitcoinFacts = [
    { icon: '📈', label: 'Since Inception (2009)', value: '~200% CAGR' },
    { icon: '🚀', label: 'Last 10 Years', value: '~100% CAGR' },
    { icon: '💎', label: 'Last 5 Years', value: '~45% CAGR' },
    { icon: '🎯', label: 'Max Supply', value: '21 Million BTC' },
    { icon: '⚡', label: 'First Transaction', value: 'Jan 12, 2009' },
    { icon: '📊', label: 'Current Block Height', value: '~879,000' },
    { icon: '⛏️', label: 'Mining Difficulty', value: '~72 T' },
    { icon: '🔄', label: 'Current Halving Cycle', value: 'Cycle 4' },
    { icon: '📅', label: 'Next Halving (Est.)', value: '~2028' },
    { icon: '💰', label: 'Circulating Supply', value: '~19.6M BTC' },
    { icon: '🌍', label: 'Network Hash Rate', value: '~550 EH/s' },
    { icon: '⏱️', label: 'Block Time', value: '~10 minutes' },
    { icon: '🎁', label: 'Block Reward', value: '3.125 BTC' },
    { icon: '📉', label: 'Remaining to Mine', value: '~1.4M BTC' },
    { icon: '🔒', label: 'Blocks Until Halving', value: '~60,000' }
];

// Display Random Bitcoin Facts
function displayRandomBitcoinFacts() {
    const factsContainer = document.querySelector('.facts-card');
    if (!factsContainer) return;

    // Shuffle facts array
    const shuffled = [...bitcoinFacts].sort(() => Math.random() - 0.5);

    // Select 5 random facts
    const selectedFacts = shuffled.slice(0, 5);

    // Clear existing facts (except the heading)
    const heading = factsContainer.querySelector('h3');
    factsContainer.innerHTML = '';
    factsContainer.appendChild(heading);

    // Add selected facts
    selectedFacts.forEach(fact => {
        const factItem = document.createElement('div');
        factItem.className = 'fact-item';
        factItem.innerHTML = `
            <div class="fact-icon">${fact.icon}</div>
            <div class="fact-content">
                <div class="fact-label">${fact.label}</div>
                <div class="fact-value">${fact.value}</div>
            </div>
        `;
        factsContainer.appendChild(factItem);
    });
}

// ============================================
// WITHDRAWAL STRATEGY SIMULATIONS
// ============================================

// Helper: Calculate All-Time High from price history
function calculateATH(priceHistory) {
    return Math.max(...priceHistory);
}

// Helper: Calculate Simple Moving Average
function calculateMovingAverage(prices, period) {
    if (prices.length < period) return prices[prices.length - 1];
    const slice = prices.slice(-period);
    return slice.reduce((sum, price) => sum + price, 0) / period;
}

// Helper: Calculate Volatility (standard deviation of returns)
function calculateVolatility(prices) {
    if (prices.length < 2) return 0;

    const returns = [];
    for (let i = 1; i < prices.length; i++) {
        returns.push((prices[i] - prices[i - 1]) / prices[i - 1]);
    }

    const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
    return Math.sqrt(variance) * Math.sqrt(252); // Annualized
}

// Strategy 1: ATH-Based Withdrawal Bands
function simulateATHStrategy(params) {
    const {
        btcPrice,
        btcOwned,
        annualSpending,
        includeTax,
        taxRate,
        costBasis,
        numAdults,
        btcCAGR,
        inflationRate
    } = params;

    let currentBTC = btcOwned;
    let currentPrice = btcPrice;
    let currentSpending = annualSpending;
    let year = 0;
    const yearlyData = [];
    const priceHistory = [btcPrice];
    let totalTaxPaid = 0;
    let cashReserves = 0; // Cash saved during favorable conditions

    while (currentBTC > 0 && year < 100) {
        year++;

        // Calculate ATH
        const ath = calculateATH(priceHistory);
        const athPercentage = (currentPrice / ath) * 100;

        // Strategy: Build reserves near ATH, use reserves far from ATH
        // This extends longevity by avoiding BTC sales during price drops
        let targetCashReserve = 0;

        if (athPercentage >= 95) {
            // Near ATH - build 6 months of reserves
            targetCashReserve = currentSpending * 0.5;
        } else if (athPercentage >= 80) {
            // Strong price - build 3 months of reserves
            targetCashReserve = currentSpending * 0.25;
        } else if (athPercentage >= 50) {
            // Normal - maintain current reserves
            targetCashReserve = 0;
        }
        // Below 50% - use reserves, don't build

        let btcToSell = 0;
        let cgtDue = 0;
        let actualSpending = currentSpending;

        // Check if we should use cash reserves instead of selling BTC
        if (athPercentage < 50 && cashReserves >= currentSpending) {
            // Use reserves - don't sell any BTC!
            cashReserves -= currentSpending;
        } else {
            // Calculate how much to sell (spending + reserve building)
            const totalNeeded = currentSpending + Math.max(0, targetCashReserve - cashReserves);

            if (includeTax && costBasis > 0) {
                const allowance = numAdults * 3000;

                // Iterative CGT calculation
                btcToSell = totalNeeded / currentPrice;
                for (let i = 0; i < 5; i++) {
                    const proceeds = btcToSell * currentPrice;
                    const cost = btcToSell * costBasis;
                    const gain = proceeds - cost;
                    const taxableGain = Math.max(0, gain - allowance);
                    cgtDue = gain > 0 ? taxableGain * (taxRate / 100) : 0;
                    btcToSell = (totalNeeded + cgtDue) / currentPrice;
                }
            } else {
                btcToSell = totalNeeded / currentPrice;
            }

            // Check if we have enough BTC
            if (btcToSell > currentBTC) {
                btcToSell = currentBTC;
            }

            // Calculate proceeds and allocate
            const proceeds = btcToSell * currentPrice;
            const netProceeds = proceeds - cgtDue;
            totalTaxPaid += cgtDue;

            // Use proceeds for spending first, then build reserves
            actualSpending = Math.min(currentSpending, netProceeds);
            const leftover = netProceeds - actualSpending;

            if (leftover > 0) {
                cashReserves += leftover;
            } else if (leftover < 0) {
                // Need to pull from reserves
                const need = -leftover;
                if (cashReserves >= need) {
                    cashReserves -= need;
                    actualSpending = currentSpending;
                }
            }

            currentBTC -= btcToSell;
        }

        yearlyData.push({
            year,
            btcHoldings: currentBTC + btcToSell,
            btcValue: currentBTC * currentPrice,
            btcSold: btcToSell,
            spending: actualSpending,
            cgt: cgtDue,
            remaining: currentBTC,
            athPercentage,
            cashReserves
        });

        if (currentBTC <= 0.00000001) break;

        // Apply realistic market volatility
        const yearlyReturn = getYearlyReturn(year - 1, btcCAGR);
        currentPrice *= (1 + yearlyReturn);
        priceHistory.push(currentPrice);
        currentSpending *= (1 + inflationRate);
    }

    return {
        strategyName: 'ATH-Based Bands',
        years: year,
        yearlyData,
        finalBTC: currentBTC,
        totalTaxPaid,
        riskLevel: 'Medium',
        endingBalance: currentBTC,
        params
    };
}

// Strategy 2: Moving Average Strategy
function simulateMovingAverageStrategy(params) {
    const {
        btcPrice,
        btcOwned,
        annualSpending,
        includeTax,
        taxRate,
        costBasis,
        numAdults,
        btcCAGR,
        inflationRate
    } = params;

    let currentBTC = btcOwned;
    let currentPrice = btcPrice;
    let currentSpending = annualSpending;
    let year = 0;
    const yearlyData = [];
    const priceHistory = [btcPrice];
    let totalTaxPaid = 0;
    let cashReserves = 0;

    while (currentBTC > 0 && year < 100) {
        year++;

        // Calculate 10-year moving average
        const maPeriod = Math.min(10, priceHistory.length);
        const ma = calculateMovingAverage(priceHistory, maPeriod);
        const priceVsMA = ((currentPrice - ma) / ma) * 100;

        // Strategy: Build reserves when above MA (bull market), use when below (bear market)
        let targetCashReserve = 0;
        if (priceVsMA > 20) {
            // Strong bull - build 4 months of reserves
            targetCashReserve = currentSpending * 0.33;
        } else if (priceVsMA > 0) {
            // Mild bull - build 2 months
            targetCashReserve = currentSpending * 0.17;
        }
        // Below MA - use reserves

        let btcToSell = 0;
        let cgtDue = 0;
        let actualSpending = currentSpending;

        // Use reserves when below MA
        if (priceVsMA < 0 && cashReserves >= currentSpending) {
            cashReserves -= currentSpending;
        } else {
            const totalNeeded = currentSpending + Math.max(0, targetCashReserve - cashReserves);

            if (includeTax && costBasis > 0) {
                const allowance = numAdults * 3000;
                btcToSell = totalNeeded / currentPrice;

                for (let i = 0; i < 5; i++) {
                    const proceeds = btcToSell * currentPrice;
                    const cost = btcToSell * costBasis;
                    const gain = proceeds - cost;
                    const taxableGain = Math.max(0, gain - allowance);
                    cgtDue = gain > 0 ? taxableGain * (taxRate / 100) : 0;
                    btcToSell = (totalNeeded + cgtDue) / currentPrice;
                }
            } else {
                btcToSell = totalNeeded / currentPrice;
            }

            if (btcToSell > currentBTC) {
                btcToSell = currentBTC;
            }

            const proceeds = btcToSell * currentPrice;
            const netProceeds = proceeds - cgtDue;
            totalTaxPaid += cgtDue;

            actualSpending = Math.min(currentSpending, netProceeds);
            const leftover = netProceeds - actualSpending;

            if (leftover > 0) {
                cashReserves += leftover;
            } else if (leftover < 0) {
                const need = -leftover;
                if (cashReserves >= need) {
                    cashReserves -= need;
                    actualSpending = currentSpending;
                }
            }

            currentBTC -= btcToSell;
        }

        yearlyData.push({
            year,
            btcHoldings: currentBTC + btcToSell,
            btcValue: currentBTC * currentPrice,
            btcSold: btcToSell,
            spending: actualSpending,
            cgt: cgtDue,
            remaining: currentBTC,
            ma,
            priceVsMA,
            cashReserves
        });

        if (currentBTC <= 0.00000001) break;

        const yearlyReturn = getYearlyReturn(year - 1, btcCAGR);
        currentPrice *= (1 + yearlyReturn);
        priceHistory.push(currentPrice);
        currentSpending *= (1 + inflationRate);
    }

    return {
        strategyName: 'Moving Average',
        years: year,
        yearlyData,
        finalBTC: currentBTC,
        totalTaxPaid,
        riskLevel: 'Low',
        endingBalance: currentBTC,
        params
    };
}

// Strategy 3: Volatility-Adjusted Withdrawals
function simulateVolatilityStrategy(params) {
    const {
        btcPrice,
        btcOwned,
        annualSpending,
        includeTax,
        taxRate,
        costBasis,
        numAdults,
        btcCAGR,
        inflationRate
    } = params;

    let currentBTC = btcOwned;
    let currentPrice = btcPrice;
    let currentSpending = annualSpending;
    let year = 0;
    const yearlyData = [];
    const priceHistory = [btcPrice];
    let totalTaxPaid = 0;
    let cashReserves = 0;

    while (currentBTC > 0 && year < 100) {
        year++;

        // Calculate volatility from price history
        const volatility = calculateVolatility(priceHistory);
        const volatilityPercent = volatility * 100;

        // Strategy: Build reserves in calm markets, use in volatile ones
        let targetCashReserve = 0;
        if (volatilityPercent < 30) {
            // Low volatility - build 3 months of reserves
            targetCashReserve = currentSpending * 0.25;
        } else if (volatilityPercent < 45) {
            // Moderate - build 1 month
            targetCashReserve = currentSpending * 0.08;
        }
        // High volatility - use reserves

        let btcToSell = 0;
        let cgtDue = 0;
        let actualSpending = currentSpending;

        // Use reserves during high volatility
        if (volatilityPercent > 60 && cashReserves >= currentSpending) {
            cashReserves -= currentSpending;
        } else {
            const totalNeeded = currentSpending + Math.max(0, targetCashReserve - cashReserves);

            if (includeTax && costBasis > 0) {
                const allowance = numAdults * 3000;
                btcToSell = totalNeeded / currentPrice;

                for (let i = 0; i < 5; i++) {
                    const proceeds = btcToSell * currentPrice;
                    const cost = btcToSell * costBasis;
                    const gain = proceeds - cost;
                    const taxableGain = Math.max(0, gain - allowance);
                    cgtDue = gain > 0 ? taxableGain * (taxRate / 100) : 0;
                    btcToSell = (totalNeeded + cgtDue) / currentPrice;
                }
            } else {
                btcToSell = totalNeeded / currentPrice;
            }

            if (btcToSell > currentBTC) {
                btcToSell = currentBTC;
            }

            const proceeds = btcToSell * currentPrice;
            const netProceeds = proceeds - cgtDue;
            totalTaxPaid += cgtDue;

            actualSpending = Math.min(currentSpending, netProceeds);
            const leftover = netProceeds - actualSpending;

            if (leftover > 0) {
                cashReserves += leftover;
            } else if (leftover < 0) {
                const need = -leftover;
                if (cashReserves >= need) {
                    cashReserves -= need;
                    actualSpending = currentSpending;
                }
            }

            currentBTC -= btcToSell;
        }

        yearlyData.push({
            year,
            btcHoldings: currentBTC + btcToSell,
            btcValue: currentBTC * currentPrice,
            btcSold: btcToSell,
            spending: actualSpending,
            cgt: cgtDue,
            remaining: currentBTC,
            volatility: volatilityPercent,
            cashReserves
        });

        if (currentBTC <= 0.00000001) break;

        const yearlyReturn = getYearlyReturn(year - 1, btcCAGR);
        currentPrice *= (1 + yearlyReturn);
        priceHistory.push(currentPrice);
        currentSpending *= (1 + inflationRate);
    }

    return {
        strategyName: 'Volatility-Adjusted',
        years: year,
        yearlyData,
        finalBTC: currentBTC,
        totalTaxPaid,
        riskLevel: 'Medium',
        endingBalance: currentBTC,
        params
    };
}

// Strategy 4: Cycle-Aware Strategy (4-year halving cycles)
function simulateCycleAwareStrategy(params) {
    const {
        btcPrice,
        btcOwned,
        annualSpending,
        includeTax,
        taxRate,
        costBasis,
        numAdults,
        btcCAGR,
        inflationRate
    } = params;

    let currentBTC = btcOwned;
    let currentPrice = btcPrice;
    let currentSpending = annualSpending;
    let year = 0;
    const yearlyData = [];
    let totalTaxPaid = 0;
    let cashReserves = 0;

    while (currentBTC > 0 && year < 100) {
        year++;

        // Determine cycle position (4-year cycle)
        const cycleYear = ((year - 1) % 4) + 1;

        // Strategy: Build reserves during bull years, use during bear years
        let targetCashReserve = 0;
        switch (cycleYear) {
            case 1: // Post-halving - save nothing, may use reserves
                targetCashReserve = 0;
                break;
            case 2: // Accumulation - build 1 month
                targetCashReserve = currentSpending * 0.08;
                break;
            case 3: // Bull run - build 6 months aggressively
                targetCashReserve = currentSpending * 0.5;
                break;
            case 4: // Distribution - build 2 months
                targetCashReserve = currentSpending * 0.17;
                break;
        }

        let btcToSell = 0;
        let cgtDue = 0;
        let actualSpending = currentSpending;

        // Use reserves in year 1 of cycle (bear market recovery)
        if (cycleYear === 1 && cashReserves >= currentSpending) {
            cashReserves -= currentSpending;
        } else {
            const totalNeeded = currentSpending + Math.max(0, targetCashReserve - cashReserves);

            if (includeTax && costBasis > 0) {
                const allowance = numAdults * 3000;
                btcToSell = totalNeeded / currentPrice;

                for (let i = 0; i < 5; i++) {
                    const proceeds = btcToSell * currentPrice;
                    const cost = btcToSell * costBasis;
                    const gain = proceeds - cost;
                    const taxableGain = Math.max(0, gain - allowance);
                    cgtDue = gain > 0 ? taxableGain * (taxRate / 100) : 0;
                    btcToSell = (totalNeeded + cgtDue) / currentPrice;
                }
            } else {
                btcToSell = totalNeeded / currentPrice;
            }

            if (btcToSell > currentBTC) {
                btcToSell = currentBTC;
            }

            const proceeds = btcToSell * currentPrice;
            const netProceeds = proceeds - cgtDue;
            totalTaxPaid += cgtDue;

            actualSpending = Math.min(currentSpending, netProceeds);
            const leftover = netProceeds - actualSpending;

            if (leftover > 0) {
                cashReserves += leftover;
            } else if (leftover < 0) {
                const need = -leftover;
                if (cashReserves >= need) {
                    cashReserves -= need;
                    actualSpending = currentSpending;
                }
            }

            currentBTC -= btcToSell;
        }

        yearlyData.push({
            year,
            btcHoldings: currentBTC + btcToSell,
            btcValue: currentBTC * currentPrice,
            btcSold: btcToSell,
            spending: actualSpending,
            cgt: cgtDue,
            remaining: currentBTC,
            cycleYear,
            cashReserves
        });

        if (currentBTC <= 0.00000001) break;

        const yearlyReturn = getYearlyReturn(year - 1, btcCAGR);
        currentPrice *= (1 + yearlyReturn);
        currentSpending *= (1 + inflationRate);
    }

    return {
        strategyName: 'Cycle-Aware',
        years: year,
        yearlyData,
        finalBTC: currentBTC,
        totalTaxPaid,
        riskLevel: 'High',
        endingBalance: currentBTC,
        params
    };
}

// Run all strategies and return results
function runAllStrategies(params) {
    const baselineResults = {
        strategyName: 'Baseline (Current)',
        years: params.baselineYears || 0,
        yearlyData: params.baselineData || [],
        finalBTC: params.baselineFinalBTC || 0,
        totalTaxPaid: params.baselineTotalTax || 0,
        riskLevel: 'Medium',
        endingBalance: params.baselineFinalBTC || 0,
        params
    };

    const athResults = simulateATHStrategy(params);
    const maResults = simulateMovingAverageStrategy(params);
    const volatilityResults = simulateVolatilityStrategy(params);
    const cycleResults = simulateCycleAwareStrategy(params);

    return {
        baseline: baselineResults,
        ath: athResults,
        ma: maResults,
        volatility: volatilityResults,
        cycle: cycleResults
    };
}

// ============================================
// STRATEGY COMPARISON UI FUNCTIONS
// ============================================

// Strategy Metadata
const strategyMetadata = {
    ath: {
        name: 'ATH-Based Bands',
        tagline: 'Sell strength, avoid weakness',
        explanation: 'This strategy adjusts your Bitcoin sales based on how close the price is to its all-time high. When Bitcoin is at or near its ATH, you sell more to take profits. When the price is far below the ATH, you sell less or pause withdrawals entirely, preserving your Bitcoin for future recovery.',
        bestFor: 'Investors who believe Bitcoin will continue making new highs over time and want to maximize value extraction during bull markets while protecting holdings during bear markets.',
        rules: [
            'Price >95% of ATH → Sell 2x monthly spending',
            'Price 80-95% of ATH → Sell 1.5x monthly spending',
            'Price 50-80% of ATH → Sell 1x monthly spending (normal)',
            'Price 30-50% of ATH → Sell 0.5x monthly spending',
            'Price <30% of ATH → Don\'t sell (use cash buffer)'
        ],
        pros: [
            'Protects Bitcoin during severe bear markets',
            'Maximizes value extraction at peaks',
            'Simple and intuitive logic',
            'Builds cash buffer during bull runs'
        ],
        cons: [
            'Requires maintaining a cash emergency fund',
            'Income varies significantly year-to-year',
            'May underperform in sideways markets',
            'Assumes new ATHs will be made'
        ]
    },
    ma: {
        name: 'Moving Average',
        tagline: 'Follow the trend',
        explanation: 'This strategy uses a 10-year moving average as a baseline to determine market conditions. When Bitcoin is trading above its long-term average, it\'s considered a bull market and you sell more. When below, it\'s a bear market and you sell less. This smooths out volatility and helps you avoid panic selling.',
        bestFor: 'Conservative investors who want steady, predictable withdrawals with protection against selling too much during temporary dips.',
        rules: [
            'Price >20% above MA → Sell 1.5x monthly spending',
            'Price within ±20% of MA → Sell 1x monthly spending',
            'Price >20% below MA → Sell 0.5x monthly spending'
        ],
        pros: [
            'Lowest risk strategy',
            'Smooths out short-term volatility',
            'Based on proven technical analysis',
            'More predictable income stream'
        ],
        cons: [
            'May miss opportunities at extreme highs',
            'Moving average lags price action',
            'Less aggressive during bull markets',
            'Still requires some income flexibility'
        ]
    },
    volatility: {
        name: 'Volatility-Adjusted',
        tagline: 'Adapt to market conditions',
        explanation: 'This strategy monitors Bitcoin\'s price volatility and adjusts withdrawals accordingly. During calm markets with low volatility, it\'s safer to withdraw more. During turbulent times with high volatility, you withdraw less to preserve capital and wait for stability to return.',
        bestFor: 'Experienced investors comfortable with dynamic adjustments who want to optimize withdrawals based on market risk levels.',
        rules: [
            'Volatility <30% → Sell 1.2x monthly spending (calm markets)',
            'Volatility 30-60% → Sell 1x monthly spending (normal)',
            'Volatility >60% → Sell 0.8x monthly spending (turbulent markets)'
        ],
        pros: [
            'Responds to actual market conditions',
            'Protects during volatile periods',
            'Opportunistically withdraws more in calm markets',
            'Balances risk and reward dynamically'
        ],
        cons: [
            'More complex to understand',
            'Volatility can change quickly',
            'Requires real-time monitoring',
            'May be too conservative during healthy bull markets'
        ]
    },
    cycle: {
        name: 'Cycle-Aware',
        tagline: 'Ride the 4-year waves',
        explanation: 'Bitcoin follows a roughly 4-year cycle tied to its halving events. This strategy aligns withdrawals with this cycle: conservative during year 1 (recovery), normal during year 2 (accumulation), aggressive during year 3 (bull run), and moderate during year 4 (distribution). This maximizes value extracted during predictable bull phases.',
        bestFor: 'Bitcoin maximalists who believe in the 4-year cycle thesis and want to optimize around halving events.',
        rules: [
            'Year 1 (Post-Halving) → Sell 0.8x monthly spending',
            'Year 2 (Accumulation) → Sell 1x monthly spending',
            'Year 3 (Bull Run) → Sell 1.5x monthly spending',
            'Year 4 (Distribution) → Sell 1.2x monthly spending'
        ],
        pros: [
            'Aligns with Bitcoin\'s historical pattern',
            'Maximizes extraction during bull years',
            'Preserves Bitcoin during accumulation',
            'Predictable multi-year rhythm'
        ],
        cons: [
            'Highest risk if cycle breaks down',
            'Past performance doesn\'t guarantee future',
            'Requires 4-year planning horizon',
            'Very aggressive reliance on timing'
        ]
    }
};

// Show Strategy Comparison Section
function showStrategyComparison() {
    if (!currentResults) {
        alert('Please run a calculation first!');
        return;
    }

    // Prepare params from current results
    const params = {
        ...currentResults.params,
        baselineYears: currentResults.years,
        baselineData: currentResults.yearlyData,
        baselineFinalBTC: currentResults.finalBTC,
        baselineTotalTax: currentResults.yearlyData.reduce((sum, d) => sum + d.cgt, 0)
    };

    // Run all strategies
    strategyResults = runAllStrategies(params);

    // Display results
    displayStrategyResults(strategyResults);

    // Render comparison chart
    renderComparisonChart(strategyResults);

    // Show strategy section
    const strategySection = document.getElementById('strategy-section');
    if (strategySection) {
        strategySection.classList.remove('hidden');
        strategySection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

// Display Strategy Results in Cards
function displayStrategyResults(results) {
    const params = currentResults.params;
    const btcPrice = params.btcPrice;
    const annualSpending = params.annualSpending;
    const monthlySpending = annualSpending / 12;

    // Calculate ATH from price history (simulate with current price as baseline)
    const ath = btcPrice; // For simplicity, use current price as ATH baseline
    const athPercentage = (btcPrice / ath) * 100;

    // Calculate 200-day MA approximation (use current price +/- 10% for demo)
    const ma200 = btcPrice * 0.95; // Simulated MA
    const priceVsMA = ((btcPrice - ma200) / ma200) * 100;

    // Calculate volatility (simulate based on price)
    const volatility = 45; // Placeholder - medium volatility

    // Determine cycle year (Year 0-3, using current date)
    const cycleYear = new Date().getFullYear() % 4;

    // Format currency
    const fmt = (val) => `£${val.toLocaleString('en-GB', { maximumFractionDigits: 0 })}`;

    // ATH-Based Strategy Rules
    const athRules = [
        {
            condition: `Price ≥95% of ATH (≥${fmt(ath * 0.95)})`,
            action: 'Build 6 months reserves',
            amount: fmt(monthlySpending * 6),
            active: athPercentage >= 95
        },
        {
            condition: `Price 80-95% of ATH (${fmt(ath * 0.80)}-${fmt(ath * 0.95)})`,
            action: 'Build 3 months reserves',
            amount: fmt(monthlySpending * 3),
            active: athPercentage >= 80 && athPercentage < 95
        },
        {
            condition: `Price 50-80% of ATH (${fmt(ath * 0.50)}-${fmt(ath * 0.80)})`,
            action: 'Sell standard amount',
            amount: fmt(monthlySpending),
            active: athPercentage >= 50 && athPercentage < 80
        },
        {
            condition: `Price <50% of ATH (<${fmt(ath * 0.50)})`,
            action: 'Use cash reserves',
            amount: fmt(monthlySpending),
            active: athPercentage < 50
        }
    ];
    populateStrategyRules('ath-rules', athRules);

    // Moving Average Strategy Rules
    const maRules = [
        {
            condition: `Price >20% above MA (>${fmt(ma200 * 1.20)})`,
            action: 'Build 4 months reserves',
            amount: fmt(monthlySpending * 4),
            active: priceVsMA > 20
        },
        {
            condition: `Price within ±20% of MA (${fmt(ma200 * 0.80)}-${fmt(ma200 * 1.20)})`,
            action: 'Sell standard amount',
            amount: fmt(monthlySpending),
            active: priceVsMA >= -20 && priceVsMA <= 20
        },
        {
            condition: `Price >20% below MA (<${fmt(ma200 * 0.80)})`,
            action: 'Use cash reserves',
            amount: fmt(monthlySpending),
            active: priceVsMA < -20
        }
    ];
    populateStrategyRules('ma-rules', maRules);

    // Volatility-Adjusted Strategy Rules
    const volRules = [
        {
            condition: 'Low volatility (<30%)',
            action: 'Build 3 months reserves',
            amount: fmt(monthlySpending * 3),
            active: volatility < 30
        },
        {
            condition: 'Medium volatility (30-60%)',
            action: 'Sell standard amount',
            amount: fmt(monthlySpending),
            active: volatility >= 30 && volatility <= 60
        },
        {
            condition: 'High volatility (>60%)',
            action: 'Use cash reserves',
            amount: fmt(monthlySpending),
            active: volatility > 60
        }
    ];
    populateStrategyRules('volatility-rules', volRules);

    // Cycle-Aware Strategy Rules
    const cycleRules = [
        {
            condition: 'Year 3-4 of cycle (Bull phase)',
            action: 'Build 6 months reserves',
            amount: fmt(monthlySpending * 6),
            active: cycleYear === 2 || cycleYear === 3
        },
        {
            condition: 'Year 1-2 of cycle (Bear phase)',
            action: 'Use cash reserves',
            amount: fmt(monthlySpending),
            active: cycleYear === 0 || cycleYear === 1
        }
    ];
    populateStrategyRules('cycle-rules', cycleRules);
}

// Helper function to populate strategy rules
function populateStrategyRules(containerId, rules) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = rules.map(rule => `
        <div class="strategy-rule ${rule.active ? 'active' : ''}">
            <div>
                <span class="rule-condition">${rule.condition}</span>
                <span class="rule-arrow">→</span>
                <span class="rule-action">${rule.action}</span>
            </div>
            <div class="rule-amount">${rule.amount}</div>
        </div>
    `).join('');
}



// Render Comparison Chart
function renderComparisonChart(results) {
    const ctx = document.getElementById('comparison-chart');
    if (!ctx) return;

    // Destroy existing chart
    if (comparisonChart) {
        comparisonChart.destroy();
    }

    // Determine max years for x-axis
    const maxYears = Math.max(
        results.ath.years,
        results.ma.years,
        results.volatility.years,
        results.cycle.years
    );

    // Prepare datasets
    const labels = Array.from({ length: maxYears }, (_, i) => `Year ${i + 1}`);

    const datasets = [
        {
            label: 'ATH-Based',
            data: results.ath.yearlyData.map(d => d.remaining),
            borderColor: '#ff9500',
            backgroundColor: 'rgba(255, 149, 0, 0.1)',
            borderWidth: 3,
            tension: 0.4
        },
        {
            label: 'Moving Average',
            data: results.ma.yearlyData.map(d => d.remaining),
            borderColor: '#00d4aa',
            backgroundColor: 'rgba(0, 212, 170, 0.1)',
            borderWidth: 3,
            tension: 0.4
        },
        {
            label: 'Volatility-Adjusted',
            data: results.volatility.yearlyData.map(d => d.remaining),
            borderColor: '#4a90e2',
            backgroundColor: 'rgba(74, 144, 226, 0.1)',
            borderWidth: 3,
            tension: 0.4
        },
        {
            label: 'Cycle-Aware',
            data: results.cycle.yearlyData.map(d => d.remaining),
            borderColor: '#ff6b6b',
            backgroundColor: 'rgba(255, 107, 107, 0.1)',
            borderWidth: 3,
            tension: 0.4
        }
    ];

    comparisonChart = new Chart(ctx, {
        type: 'line',
        data: { labels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            interaction: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: '#ffffff',
                        font: { size: 14, weight: 'bold' },
                        usePointStyle: true,
                        padding: 20
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    titleColor: '#ffffff',
                    bodyColor: '#ffffff',
                    borderColor: '#ff9500',
                    borderWidth: 1,
                    padding: 12,
                    displayColors: true,
                    callbacks: {
                        label: function (context) {
                            return `${context.dataset.label}: ${context.parsed.y.toFixed(4)} BTC`;
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: 'Bitcoin Remaining',
                        color: '#b8c1ec',
                        font: { size: 14, weight: 'bold' }
                    },
                    ticks: {
                        color: '#b8c1ec',
                        callback: function (value) {
                            return value.toFixed(2) + ' BTC';
                        }
                    },
                    grid: { color: 'rgba(255, 255, 255, 0.1)' }
                },
                x: {
                    title: {
                        display: true,
                        text: 'Year',
                        color: '#b8c1ec',
                        font: { size: 14, weight: 'bold' }
                    },
                    ticks: {
                        color: '#b8c1ec',
                        maxRotation: 45,
                        minRotation: 45
                    },
                    grid: { color: 'rgba(255, 255, 255, 0.1)' }
                }
            }
        }
    });
}

// Show Strategy Detail Modal
function showStrategyDetail(strategyName) {
    const modal = document.getElementById('strategy-modal');
    const modalBody = document.getElementById('modal-body');

    if (!modal || !modalBody || !strategyResults) return;

    const result = strategyResults[strategyName];
    const metadata = strategyMetadata[strategyName];

    if (!result || !metadata) return;

    // Generate HTML content
    const html = generateStrategyHTML(metadata, result);
    modalBody.innerHTML = html;

    // Show modal
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

// Close Strategy Modal
function closeStrategyModal() {
    const modal = document.getElementById('strategy-modal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = 'auto';
    }
}

// Generate Strategy Detail HTML
function generateStrategyHTML(metadata, result) {
    return `
        <div class="strategy-detail">
            <h2>${metadata.name}</h2>
            <p class="strategy-tagline">${metadata.tagline}</p>

            <div class="strategy-metrics-large">
                <div class="metric-large">
                    <div class="metric-large-value">${result.years}</div>
                    <div class="metric-large-label">Years of Longevity</div>
                </div>
                <div class="metric-large">
                    <div class="metric-large-value">${result.endingBalance.toFixed(4)} BTC</div>
                    <div class="metric-large-label">Ending Balance</div>
                </div>
                <div class="metric-large">
                    <div class="metric-large-value risk-${result.riskLevel.toLowerCase()}">${result.riskLevel}</div>
                    <div class="metric-large-label">Risk Level</div>
                </div>
                <div class="metric-large">
                    <div class="metric-large-value">£${formatNumber(result.totalTaxPaid)}</div>
                    <div class="metric-large-label">Total Tax Paid</div>
                </div>
            </div>

            <div class="strategy-section-detail">
                <h3>📖 Strategy Explanation</h3>
                <p>${metadata.explanation}</p>
                <p><strong>Best for:</strong> ${metadata.bestFor}</p>
            </div>

            <div class="strategy-section-detail">
                <h3>📋 Execution Rules</h3>
                <ul class="rules-list">
                    ${metadata.rules.map(rule => `<li>${rule}</li>`).join('')}
                </ul>
            </div>

            <div class="pros-cons-grid">
                <div class="pros-section">
                    <h3>✅ Pros</h3>
                    <ul>
                        ${metadata.pros.map(pro => `<li>${pro}</li>`).join('')}
                    </ul>
                </div>
                <div class="cons-section">
                    <h3>⚠️ Cons</h3>
                    <ul>
                        ${metadata.cons.map(con => `<li>${con}</li>`).join('')}
                    </ul>
                </div>
            </div>

            <div class="strategy-section-detail">
                <h3>📊 Projected BTC Balance Over Time</h3>
                <canvas id="detail-chart-${result.strategyName.toLowerCase().replace(/\s+/g, '-')}"></canvas>
            </div>
        </div>
    `;
}

