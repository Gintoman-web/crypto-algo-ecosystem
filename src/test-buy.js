// src/test-buy.js
require('dotenv').config();
const ccxt = require('ccxt');
const { executeTrade } = require('./trade');

async function runTest() {
    console.log('🧪 ЗАПУСК ТЕСТОВОЙ СДЕЛКИ (ХИРУРГИЧЕСКИЙ МЕТОД)...');

    // 1. РАЗВЕДЧИК (Без ключей, Mainnet)
    // Нужен только для того, чтобы узнать точность цены и объем лота
    const publicExchange = new ccxt.bybit({
        options: { defaultType: 'linear' }
    });

    // 2. БОЕЦ (С ключами, Demo Server)
    // Нужен только для отправки ордеров
    const tradingExchange = new ccxt.bybit({
        apiKey: process.env.BYBIT_API_KEY,
        secret: process.env.BYBIT_SECRET,
        options: { defaultType: 'linear' },
        // Жестко перенаправляем на Demo
        urls: {
            api: {
                public: 'https://api-demo.bybit.com',
                private: 'https://api-demo.bybit.com',
            }
        }
    });

    try {
        console.log('🔄 [Разведчик] Загрузка рынков с Mainnet...');
        // Грузим рынки с реала (там нет ошибки ключей)
        const markets = await publicExchange.loadMarkets();
        console.log('✅ Рынки загружены.');

        // ТРЮК: Передаем знания от Разведчика к Бойцу
        // Бойцу не нужно самому лезть в сеть за настройками, мы их ему дарим
        tradingExchange.markets = markets;
        tradingExchange.ids = publicExchange.ids;
        tradingExchange.currencies = publicExchange.currencies;
        tradingExchange.markets_by_id = publicExchange.markets_by_id;

        console.log('🚀 [Боец] Отправка ордера на Demo...');
        // Теперь Боец готов стрелять, зная все правила, но через свой шлюз
        await executeTrade(tradingExchange, 'ETH/USDT:USDT', 30);

    } catch (e) {
        console.error('❌ ОШИБКА:', e.message);
    }
}

runTest();