// Bitcoin Living Calculator - Main Script

// State
let currentBTCPrice = 0;
let chart = null;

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

    // Display results
    displayResults(results);
    
    // Scroll to results
    resultsSection.scrollIntoView({ behavior: 'smooth' });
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

        // Apply growth and inflation for next year
        currentPrice *= (1 + btcCAGR);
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
                        label: function(context) {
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
                        callback: function(value) {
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
