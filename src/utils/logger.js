// src/utils/logger.js
const fs = require('fs');
const path = require('path');

/**
 * Отправка сообщения в Telegram
 * @param {string} message - Текст сообщения
 */
// src/utils/logger.js

async function sendTelegramMessage(message) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;

    if (!token || !chatId) {
        console.error('❌ Ошибка: Нет токена Telegram в .env');
        return;
    }

    // --- УБИРАЕМ HTML ИЗ СООБЩЕНИЯ ---
    // Это нужно для отладки, чтобы исключить ошибку форматирования
    const cleanMessage = message.replace(/<b>/g, '').replace(/<\/b>/g, '');

    try {
        const url = `https://api.telegram.org/bot${token}/sendMessage`;
        // --- УБИРАЕМ parse_mode: 'HTML' ---
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                text: cleanMessage, // Отправляем чистый текст
            })
        });

        if (!response.ok) {
            console.error('❌ Ошибка отправки в Telegram:', response.statusText);
        }
    } catch (error) {
        console.error('❌ Ошибка сети Telegram:', error.message);
    }
}

// ... остальной код файла без изменений ...

/**
 * Запись сделки в CSV файл (Excel)
 * @param {Object} tradeData - Данные о сделке
 */
function logTradeToCSV(tradeData) {
    const filePath = path.join(__dirname, '../../trades.csv');
    
    // Если файла нет, создаем заголовки
    if (!fs.existsSync(filePath)) {
        const headers = 'Date,Symbol,Side,Price,Amount,CostUSDT,OrderID\n';
        fs.writeFileSync(filePath, headers);
    }

    // Формируем строку: Дата, Пара, Тип, Цена, Кол-во, Объем$, ID
    const date = new Date().toISOString();
    const row = `${date},${tradeData.symbol},${tradeData.side},${tradeData.price},${tradeData.amount},${tradeData.cost},${tradeData.id}\n`;

    // Добавляем строку в конец файла
    fs.appendFileSync(filePath, row);
    console.log('📝 Сделка записана в trades.csv');
}

module.exports = { sendTelegramMessage, logTradeToCSV };