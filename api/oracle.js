module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const BOT_TOKEN = process.env.BOT_TOKEN || '';
  const tgApi = async (method, payload) => {
    const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return r.json();
  };

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch (e) {}

  const action = (req.query && req.query.action) || '';

  if (action === 'activate-code' && req.method === 'POST') {
    const code = String(body.code || '').trim().toUpperCase();
    if (!code) return res.status(200).json({ ok: false, error: 'Введите код активации' });

    const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
    const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!REDIS_URL || !REDIS_TOKEN) {
      return res.status(200).json({ ok: false, error: 'База кодов не подключена на сервере' });
    }

    const redisCmd = async (args) => {
      const r = await fetch(REDIS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${REDIS_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(args),
      });
      return r.json();
    };

    const seeded = await redisCmd(['SET', 'oracle_codes_seeded', '1', 'NX']);
    if (seeded && seeded.result === 'OK') {
      const list = (process.env.PRO_CODES || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
      if (list.length) await redisCmd(['SADD', 'oracle_valid_codes', ...list]);
    }

    const removed = await redisCmd(['SREM', 'oracle_valid_codes', code]);
    if (removed && removed.result === 1) {
      return res.status(200).json({ ok: true });
    }
    return res.status(200).json({ ok: false, error: 'Неверный или уже использованный код' });
  }

  if (action === 'create-invoice' && req.method === 'POST') {
    const result = await tgApi('createInvoiceLink', {
      title: 'Оракул Дня — Pro доступ',
      description: 'Личные разборы вопросов, расклад Тройка пути, звуки Дождь/Чаши, Карта души и PNG-открытки',
      payload: JSON.stringify({ userId: body.userId || 0, ts: Date.now() }),
      provider_token: '',
      currency: 'XTR',
      prices: [{ label: 'Оракул Pro', amount: 50 }],
    });
    return res.status(200).json({ invoiceLink: result.result });
  }

  if (action === 'webhook' && req.method === 'POST') {
    if (body.pre_checkout_query) {
      await tgApi('answerPreCheckoutQuery', {
        pre_checkout_query_id: body.pre_checkout_query.id,
        ok: true,
      });
    }
    if (body.message && body.message.successful_payment) {
      await tgApi('sendMessage', {
        chat_id: body.message.chat.id,
        text: '🌟 Оплата прошла успешно! Ваш Pro-доступ в «Оракуле Дня» активирован.',
      });
    }
    return res.status(200).send('OK');
  }

  return res.status(200).send('Oracle Stars API');
};
