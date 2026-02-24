// src/index.js
require('dotenv').config();
const ccxt = require('ccxt');
const { calculateSMA, calculateRSI, analyzeCandle } = require('./utils/math');
const { executeTrade } = require('./trade');
const { sendTelegramMessage } = require('./utils/logger');

// --- НАСТРОЙКИ (SNIPER MODE) ---
const SYMBOLS = [
    'BTC/USDT:USDT',
    'ETH/USDT:USDT',
    'SOL/USDT:USDT',
    'XRP/USDT:USDT',
    'BNB/USDT:USDT',
    'DOGE/USDT:USDT',
    'TRX/USDT:USDT',
    'BCH/USDT:USDT',
    'LINK/USDT:USDT',
    'KITE/USDT:USDT',
    'SUI/USDT:USDT',
    'ADA/USDT:USDT',
    'ZEC/USDT:USDT',
    'AAVE/USDT:USDT',
    'APT/USDT:USDT'
];

const TIMEFRAME = '5m';
const BALANCE_USDT = 1000; 
const POLLING_INTERVAL_MS = 1000 * 60 * 5; 
const MAX_OPEN_POSITIONS = 3; // ✅ РЕКОМЕНДАЦИЯ КВАНТА №1
const COOLDOWN_AFTER_TRADE_MS = 1000 * 60 * 15; // 15 минут ✅ РЕКОМЕНДАЦИЯ КВАНТА №3

// Глобальная переменная для "остывания"
let cooldownUntil = 0;

// 1. РАЗВЕДЧИК ...
const scout = new ccxt.bybit({ options: { defaultType: 'linear' } ,
timeout: 30000});
 
// 2. БОЕЦ ...
const fighter = new ccxt.bybit({
    apiKey: process.env.BYBIT_API_KEY, secret: process.env.BYBIT_SECRET,
    options: { defaultType: 'linear', adjustForTimeDifference: true, recvWindow: 20000, },
    timeout: 30000,
    urls: { api: { public: 'https://api-demo.bybit.com', private: 'https://api-demo.bybit.com', }}
});

async function analyzeSymbol(symbol) {
    try {
        let ohlcv;
        try { ohlcv = await scout.fetchOHLCV(symbol, TIMEFRAME, undefined, 100); } catch (e) { return; }
        if (!ohlcv || ohlcv.length < 50) return;

        const closes = ohlcv.map(c => c[4]);
        const volumes = ohlcv.map(c => c[5]);
        const lastCandleArray = ohlcv[ohlcv.length - 2]; 
        const lastCandle = {
            open: lastCandleArray[1], high: lastCandleArray[2],
            low: lastCandleArray[3], close: lastCandleArray[4], volume: lastCandleArray[5]
        };

        const rsi = calculateRSI(closes, 14);
        const volSMA = calculateSMA(volumes.slice(0, -1), 20); 
        const volRatio = lastCandle.volume / volSMA;
        const candleAnalysis = analyzeCandle(lastCandle);
        const priceDropPercent = ((lastCandle.open - lastCandle.close) / lastCandle.open) * 100;

        // --- ПАРАМЕТРЫ (BALANCED MODE) ---
        const isCrash = priceDropPercent >= 1.2;      
        const isVolumeSpike = volRatio >= 1.5;        
        const isOversold = rsi <= 28;              
        const isWickHuge = candleAnalysis.wickRatio >= 0.25;

        let score = (isCrash?1:0) + (isVolumeSpike?1:0) + (isOversold?1:0) + (isWickHuge?1:0);

        const logString = `   ${symbol.split('/')[0].padEnd(6)} | Drop:${priceDropPercent.toFixed(2)}% | RSI:${rsi.toFixed(1)} | Vol:x${volRatio.toFixed(1)}`;

        if (score >= 4) {
            console.log(`\n🔥🔥🔥 СИГНАЛ: ${symbol} (Score 4/4) 🔥🔥🔥`);
            console.log(logString);
            
            const order = await executeTrade(fighter, symbol, BALANCE_USDT, lastCandle.close);
            if (order) {
                // Если сделка прошла успешно, включаем "остывание"
                cooldownUntil = Date.now() + COOLDOWN_AFTER_TRADE_MS;
                console.log(`⏱ COOLDOWN: Бот на паузе на 15 минут.`);
                await sendTelegramMessage(`⏱ COOLDOWN: Bot paused for 15 minutes after entry.`);
            }
        } else if (score >= 2) {
            console.log(`⚠️ WATCH: ${logString} (Score ${score})`);
        } 
    } catch (e) {
        console.error(`Ошибка ${symbol}:`, e.message);
    }
}

async function runCycle() {
    // --- ПРОВЕРКА COOLDOWN ---
    if (Date.now() < cooldownUntil) {
        console.log(`\n[${new Date().toLocaleTimeString()}] ⏱ Бот в режиме Cooldown...`);
        return;
    }

    // --- ПРОВЕРКА ЛИМИТА ПОЗИЦИЙ (С СИСТЕМОЙ ПОВТОРОВ - RETRY) ---
    let openPositions = [];
    let positionCheckSuccess = false;

    // Делаем до 3 попыток достучаться до биржи
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            openPositions = (await fighter.fetchPositions()).filter(p => p.contracts > 0);
            positionCheckSuccess = true;
            break; // Если получилось - выходим из цикла попыток
        } catch (e) {
            if (e.message.includes('10002') || e.message.includes('timestamp')) {
                console.log(`\n[${new Date().toLocaleTimeString()}] ⏱ Рассинхрон времени! Синхронизирую...`);
                try { await fighter.loadTime(); } catch (err) {}
            } else {
                console.log(`⚠️ Попытка ${attempt}/3 проверить позиции не удалась: ${e.message}`);
                if (attempt === 3) {
                    console.error(`❌ Ошибка проверки позиций после 3 попыток. Пропускаем цикл сканирования.`);
                    return; // Сдаемся только после 3 неудач
                }
                // Ждем 2 секунды перед следующей попыткой
                await new Promise(r => setTimeout(r, 2000));
            }
        }
    }

    if (!positionCheckSuccess) return; // Если так и не проверили, уходим

    if (openPositions.length >= MAX_OPEN_POSITIONS) {
        console.log(`\n[${new Date().toLocaleTimeString()}] 🛡 Лимит позиций (${MAX_OPEN_POSITIONS}) достигнут. Ждем закрытия.`);
        return;
    }

    console.log(`\n[${new Date().toLocaleTimeString()}] 🔄 Скан 15 пар...`);
    
    
    const batchSize = 5;
    for (let i = 0; i < SYMBOLS.length; i += batchSize) {
        const batch = SYMBOLS.slice(i, i + batchSize);
        await Promise.all(batch.map(symbol => analyzeSymbol(symbol)));
        await new Promise(r => setTimeout(r, 200)); 
    }
    console.log(`✅ Цикл завершен.`);
}

async function main() {
    console.log('🤖 Liquidation Hunter: SNIPER MODE ON');
    
    try {
        await scout.loadMarkets();
        // СНАЧАЛА ПЕРЕДАЕМ ЗНАНИЯ
        fighter.markets = scout.markets;
        fighter.currencies = scout.currencies;
        fighter.ids = scout.ids;
        fighter.markets_by_id = scout.markets_by_id;
        console.log('✅ Рынки загружены.');
        
        // ТОЛЬКО ПОТОМ ШЛЕМ ПРИВЕТСТВИЕ
        await sendTelegramMessage(`🤖 <b>Бот запущен!</b>`);
        
        runCycle();
        setInterval(runCycle, POLLING_INTERVAL_MS);
    } catch (e) {
        console.error('❌ CRITICAL ERROR:', e.message);
    }
}

main();