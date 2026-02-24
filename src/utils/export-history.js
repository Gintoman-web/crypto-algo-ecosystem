// src/utils/export-history.js
require('dotenv').config();
const ccxt = require('ccxt');
const fs = require('fs');
const path = require('path');

// Те же монеты, что в боте (Agressive List)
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

async function exportHistory() {
    console.log('📥 Инициализация выгрузки (Hybrid Mode)...');

    // 1. РАЗВЕДЧИК (Mainnet) - Для загрузки рынков
    const scout = new ccxt.bybit({ options: { defaultType: 'linear' } });

    // 2. ЧИТАТЕЛЬ (Demo) - Для чтения истории
    const reader = new ccxt.bybit({
        apiKey: process.env.BYBIT_API_KEY,
        secret: process.env.BYBIT_SECRET,
        options: { 
            defaultType: 'linear',
            adjustForTimeDifference: true,
        },
        urls: {
            api: {
                public: 'https://api-demo.bybit.com',
                private: 'https://api-demo.bybit.com',
            }
        }
    });

    try {
        // ШАГ 1: Грузим рынки с Реала
        console.log('🔄 Загрузка спецификаций рынков...');
        const markets = await scout.loadMarkets();
        
        // ШАГ 2: Передаем знания Читателю
        reader.markets = markets;
        reader.ids = scout.ids;
        reader.currencies = scout.currencies;
        reader.markets_by_id = scout.markets_by_id;
        console.log('✅ Рынки загружены. Начинаем сканирование истории...');

        // ШАГ 3: Скачиваем историю
        const filePath = path.join(__dirname, '../../history_bybit.csv');
        let csvContent = 'Time,Symbol,Side,Price,Amount,Cost,Fee,PnL\n';
        let totalTradesFound = 0;

        for (const symbol of SYMBOLS) {
            try {
                // fetchMyTrades(symbol, since, limit)
                const trades = await reader.fetchMyTrades(symbol, undefined, 20); // Последние 20 сделок по монете

                if (trades.length > 0) {
                    console.log(`   found ${trades.length} trades for ${symbol.split('/')[0]}`);
                    totalTradesFound += trades.length;

                    trades.forEach(trade => {
                        const date = new Date(trade.timestamp).toISOString();
                        const feeCost = trade.fee ? trade.fee.cost : 0;
                        // Bybit иногда отдает PnL в info, но не всегда в стандартном поле ccxt
                        // Пока пишем 0, если не нашли, главное - цена входа и выхода
                        const pnl = trade.info.closed_pnl || 0; 
                        
                        csvContent += `${date},${trade.symbol},${trade.side},${trade.price},${trade.amount},${trade.cost},${feeCost},${pnl}\n`;
                    });
                }
            } catch (err) {
                console.error(`   ⚠️ Ошибка ${symbol}: ${err.message}`);
            }
            
            // Пауза 100мс
            await new Promise(r => setTimeout(r, 100));
        }

        fs.writeFileSync(filePath, csvContent);
        console.log(`\n💾 ГОТОВО! Сохранено ${totalTradesFound} записей в файл: history_bybit.csv`);

    } catch (e) {
        console.error('❌ CRITICAL ERROR:', e.message);
    }
}

exportHistory();