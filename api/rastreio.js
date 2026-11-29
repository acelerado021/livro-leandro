// Recebe o aviso do Melhor Envio quando a etiqueta é postada e manda o rastreio ao cliente por e-mail.
// Cadastre esta rota em Melhor Envio > Integrações > Área Dev. > seu aplicativo > Novo Webhook:
//   https://SEU-SITE/api/rastreio
const crypto = require('crypto');

// Precisamos do corpo "cru" para conferir a assinatura.
module.exports.config = { api: { bodyParser: false } };

const esc = (v) =>
  String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function lerCorpo(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return resolve({ texto: null, json: req.body });
    }
    const partes = [];
    req.on('data', (c) => partes.push(c));
    req.on('end', () => {
      const texto = Buffer.concat(partes).toString('utf8');
      let json = {};
      try { json = JSON.parse(texto); } catch (e) {}
      resolve({ texto, json });
    });
    req.on('error', () => resolve({ texto: '', json: {} }));
  });
}

function assinaturaOk(texto, json, recebida, segredo) {
  if (!recebida || !segredo) return false;
  const candidatos = [texto, JSON.stringify(json)].filter((t) => typeof t === 'string');
  return candidatos.some((t) => {
    const calc = crypto.createHmac('sha256', segredo).update(t).digest('base64');
    const a = Buffer.from(calc);
    const b = Buffer.from(String(recebida).trim());
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

function baseME() {
  return process.env.ME_SANDBOX === 'true' ? 'https://sandbox.melhorenvio.com.br' : 'https://melhorenvio.com.br';
}

async function buscarPedido(id) {
  const r = await fetch(`${baseME()}/api/v2/me/orders/${encodeURIComponent(id)}`, {
    headers: {
      Authorization: `Bearer ${process.env.ME_TOKEN}`,
      Accept: 'application/json',
      'User-Agent': `A Forja (${process.env.ME_CONTATO || 'contato@exemplo.com'})`,
    },
  });
  if (!r.ok) throw new Error(`Melhor Envio ${r.status}`);
  return r.json();
}

function primeiroNome(nome) {
  const p = String(nome || '').trim().split(/\s+/)[0] || '';
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
}

function montarEmail(nome, codigo, link) {
  const ola = nome ? `Olá, ${esc(nome)}!` : 'Olá!';
  const bloco = codigo
    ? `<p style="margin:0 0 6px"><b>Código de rastreio:</b> ${esc(codigo)}</p>
       <p style="margin:0 0 16px"><b>Acompanhe aqui:</b> <a href="${esc(link)}" style="color:#B5561A">${esc(link)}</a></p>
       <p style="margin:0 0 16px">O rastreio costuma começar a atualizar em até 1 dia útil depois da postagem, então, se ainda aparecer "sem informações", é só aguardar um pouco.</p>`
    : `<p style="margin:0 0 16px">Você pode acompanhar a entrega pelo e-mail de rastreio do Melhor Envio. O código aparece lá assim que a transportadora liberar.</p>`;
  const html = `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.6;color:#1A1714;max-width:560px;margin:0 auto;padding:24px">
<p style="margin:0 0 16px">${ola}</p>
<p style="margin:0 0 16px">Tenho uma boa notícia: o seu exemplar de <b>A Forja</b> acabou de ser postado e já está a caminho de você.</p>
${bloco}
<p style="margin:0 0 16px">Se este manual chegou até você, é porque você está precisando passar pela Forja. Obrigado por aceitar esse chamado!</p>
<p style="margin:0 0 16px"><b>Um convite especial:</b> quando o livro chegar, tire uma foto com ele e me marque no Instagram <b>@leandrosulpinooficial</b>. Vou gostar muito de ver A Forja chegando às mãos de cada homem!</p>
<p style="margin:0">Forte abraço,<br><b>Pastor Leandro Sulpino</b></p></div>`;
  return html;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido' });

  const segredo = process.env.ME_APP_SECRET;
  const chave = process.env.RESEND_API_KEY;
  if (!segredo || !chave) {
    console.error('Rastreio: faltam ME_APP_SECRET ou RESEND_API_KEY.');
    return res.status(500).json({ erro: 'Não configurado' });
  }

  const { texto, json } = await lerCorpo(req);
  if (!assinaturaOk(texto, json, req.headers['x-me-signature'], segredo)) {
    console.error('Rastreio: assinatura inválida.');
    return res.status(401).json({ erro: 'Assinatura inválida' });
  }

  try {
    if (json.event !== 'order.posted' || !json.data || !json.data.id) return res.status(200).json({ ok: true });

    // Só envia para pedidos feitos pelo site (a etiqueta leva a tag LIVRO-...). Etiquetas manuais são ignoradas.
    const tags = Array.isArray(json.data.tags) ? json.data.tags : [];
    if (!tags.some((t) => String((t && t.tag) || '').startsWith('LIVRO-'))) {
      console.log('Rastreio: etiqueta sem tag do site, ignorada', json.data.id);
      return res.status(200).json({ ok: true });
    }

    const pedido = await buscarPedido(json.data.id);
    const email = pedido && pedido.to && pedido.to.email;
    if (!email) {
      console.error('Rastreio: pedido sem e-mail do cliente', json.data.id);
      return res.status(200).json({ ok: true });
    }
    const codigo = json.data.tracking || pedido.tracking || '';
    const link = codigo ? `https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(codigo)}` : '';

    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.CONVITE_EMAIL_REMETENTE || 'Leandro Sulpino <onboarding@resend.dev>',
        to: [email],
        reply_to: (process.env.POSVENDA_REPLY_TO || process.env.CONVITE_EMAIL_DESTINO || '').match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g) || undefined,
        subject: 'Seu livro já está a caminho! 📦',
        html: montarEmail(primeiroNome(pedido.to.name), codigo, link),
      }),
    });
    if (!r.ok) {
      console.error('Rastreio: Resend recusou', r.status, await r.text());
      return res.status(502).json({ erro: 'Falha ao enviar' }); // o Melhor Envio tenta de novo depois
    }
    console.log('RASTREIO ENVIADO', json.data.id, codigo ? 'com código' : 'sem código ainda');
  } catch (e) {
    console.error('Rastreio: erro', e.message);
    return res.status(502).json({ erro: 'Erro' });
  }
  return res.status(200).json({ ok: true });
};
