// src/utils/math.js

function calculateSMA(data, period) {
    if (data.length < period) return null;
    const slice = data.slice(-period);
    const sum = slice.reduce((acc, val) => acc + val, 0);
    return sum / period;
}

function calculateRSI(closes, period = 14) {
    if (closes.length < period + 1) return null;
    let gains = 0, losses = 0;

    for (let i = 1; i <= period; i++) {
        const change = closes[i] - closes[i - 1];
        if (change > 0) gains += change;
        else losses -= change;
    }

    let avgGain = gains / period;
    let avgLoss = losses / period;

    for (let i = period + 1; i < closes.length; i++) {
        const change = closes[i] - closes[i - 1];
        let currentGain = 0, currentLoss = 0;
        if (change > 0) currentGain = change;
        else currentLoss = -change;

        avgGain = ((avgGain * (period - 1)) + currentGain) / period;
        avgLoss = ((avgLoss * (period - 1)) + currentLoss) / period;
    }

    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
}

function analyzeCandle(candle) {
    const { open, close, high, low } = candle;
    const isRed = close < open;
    const totalRange = high - low;
    
    let lowerWick = 0;
    if (isRed) {
        lowerWick = close - low;
    } else {
        lowerWick = open - low;
    }

    const wickRatio = totalRange === 0 ? 0 : lowerWick / totalRange;

    return { isRed, wickRatio, totalRange };
}

module.exports = { calculateSMA, calculateRSI, analyzeCandle };