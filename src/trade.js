// src/trade.js
const ccxt = require('ccxt');
const { sendTelegramMessage, logTradeToCSV } = require('./utils/logger');

// ДОБАВИЛ НОВЫЙ АРГУМЕНТ: knownPrice
async function executeTrade(exchange, symbol, balance, knownPrice) {
    try {
        console.log(`\n⚡ ИНИЦИАЛИЗАЦИЯ СДЕЛКИ ПО ${symbol}...`);

        // 1. Проверка позиции
        const positions = await exchange.fetchPositions([symbol]);
        const openPosition = positions.find(p => p.contracts > 0);
        if (openPosition) {
            console.log(`⚠️ Уже есть позиция. Пропускаем.`);
            return null;
        }

        // 2. Установка плеча (тихо)
        try { await exchange.setLeverage(5, symbol); } catch (e) {}

        // 3. ИСПОЛЬЗУЕМ ЦЕНУ С РЕАЛЬНОГО РЫНКА (КОТОРУЮ ПЕРЕДАЛИ)
        // Если цену не передали (баг), пробуем получить, но это опасно на Демо
        let price = knownPrice;
        if (!price) {
            console.log('⚠️ Предупреждение: Цена не передана, запрашиваю у биржи...');
            const ticker = await exchange.fetchTicker(symbol);
            price = ticker.last;
        }

        if (!price || price <= 0) {
            throw new Error(`Некорректная цена: ${price}. Отмена входа.`);
        }

        // 4. Расчет объема
        const positionSizeUSDT = balance * 5 * 0.95;
        let amount = positionSizeUSDT / price;
        amount = exchange.amountToPrecision(symbol, amount);

        // САНУ (Sanity Check): Если объем безумный - стоп
        if (parseFloat(amount) > 1000000) {
             throw new Error(`Аномальный объем: ${amount}. Ошибка расчета цены?`);
        }

        // 5. Стопы
        const slPrice = exchange.priceToPrecision(symbol, price * 0.98); // SL -1%
        const tpPrice = exchange.priceToPrecision(symbol, price * 1.015); // TP +1.5%

        // 6. Отправка
        const params = {
            'stopLoss': slPrice,
            'takeProfit': tpPrice,
            'positionIdx': 0,
            'timeInForce': 'GTC',
            'triggerBy': 'LastPrice',
            'slTriggerBy': 'LastPrice',
            'tpTriggerBy': 'LastPrice',
        };

        console.log(`🚀 Отправка ордера... (Цена: ${price}, Объем: ${amount})`);
        const order = await exchange.createOrder(symbol, 'market', 'buy', amount, undefined, params);

        console.log(`✅ ОРДЕР ВЫПОЛНЕН! ID: ${order.id}`);

        // Уведомления
        const msg = `🚀 <b>СИГНАЛ ОБНАРУЖЕН!</b>\n\n` +
                    `✅ <b>ПОКУПКА ${symbol}</b>\n` +
                    `💰 Цена: ${price}\n` +
                    `Объем: ${amount} (${positionSizeUSDT.toFixed(2)}$)\n` +
                    `🛡 СтопЛосс: ${slPrice}\n` +
                    `🎯 ТейкПрофит: ${tpPrice}\n` +
                    `#AggressiveMode`;

        await sendTelegramMessage(msg);

        logTradeToCSV({
            symbol: symbol,
            side: 'buy',
            price: price,
            amount: amount,
            cost: positionSizeUSDT.toFixed(2),
            id: order.id
        });
        
        return order;

    } catch (e) {
        const errorMsg = `❌ ОШИБКА ИСПОЛНЕНИЯ: ${e.message}`;
        console.error(errorMsg);
        await sendTelegramMessage(errorMsg);
    }
}

module.exports = { executeTrade };