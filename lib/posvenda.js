// E-mail de pós-venda: confirmação do pedido com o código de rastreio, enviado assim que a etiqueta é gerada.
const esc = (v) =>
  String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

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

function montarHtml(nome, codigo, link) {
  const ola = nome ? `Olá, ${esc(nome)}!` : 'Olá!';
  const bloco = codigo
    ? `<p style="margin:0 0 6px"><b>Código de rastreio:</b> ${esc(codigo)}</p>
<p style="margin:0 0 16px"><b>Acompanhe aqui:</b> <a href="${esc(link)}" style="color:#B5561A">${esc(link)}</a></p>
<p style="margin:0 0 16px">O rastreio começa a atualizar assim que o livro for postado, normalmente em até 1 dia útil. Se ainda aparecer "sem informações", é só aguardar um pouco.</p>`
    : `<p style="margin:0 0 16px">Assim que o livro for postado, você recebe o código de rastreio pelo e-mail do Melhor Envio e pode acompanhar a entrega.</p>`;
  return `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.6;color:#1A1714;max-width:560px;margin:0 auto;padding:24px">
<p style="margin:0 0 16px">${ola}</p>
<p style="margin:0 0 16px">Seu pedido de <b>A Forja</b> foi confirmado, e o seu exemplar já está sendo preparado para o envio.</p>
${bloco}
<p style="margin:0 0 16px">Se este manual chegou até você, é porque você está precisando passar pela Forja. Obrigado por aceitar esse chamado!</p>
<p style="margin:0 0 16px"><b>Um convite especial:</b> quando o livro chegar, tire uma foto com ele e me marque no Instagram <b>@leandrosulpinooficial</b>. Vou gostar muito de ver A Forja chegando às mãos de cada homem!</p>
<p style="margin:0">Forte abraço,<br><b>Pastor Leandro Sulpino</b></p></div>`;
}

// Busca o cliente e o código no Melhor Envio e manda o e-mail. Devolve um resumo para o log.
async function enviarConfirmacao(meId) {
  const chave = process.env.RESEND_API_KEY;
  if (!chave) return { enviado: false, aviso: 'RESEND_API_KEY não configurada' };

  let pedido = await buscarPedido(meId);
  let codigo = pedido.tracking || pedido.self_tracking || '';
  if (!codigo) {
    await espera(2500); // o código às vezes aparece um instante depois de gerar
    pedido = await buscarPedido(meId);
    codigo = pedido.tracking || pedido.self_tracking || '';
  }
  const email = pedido.to && pedido.to.email;
  if (!email) return { enviado: false, aviso: 'Pedido sem e-mail do cliente' };

  const link = codigo ? `https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(codigo)}` : '';
  const reply = (process.env.POSVENDA_REPLY_TO || process.env.CONVITE_EMAIL_DESTINO || '')
    .match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g);

  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.CONVITE_EMAIL_REMETENTE || 'Leandro Sulpino <onboarding@resend.dev>',
      to: [email],
      reply_to: reply || undefined,
      subject: 'Seu pedido foi confirmado! 📦',
      html: montarHtml(primeiroNome(pedido.to.name), codigo, link),
    }),
  });
  if (!r.ok) return { enviado: false, aviso: `Resend recusou (${r.status}): ${await r.text()}` };
  return { enviado: true, com_codigo: !!codigo };
}


const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function montarCompraHtml(nome, p, pedido) {
  const ola = nome ? `Olá, ${esc(nome)}!` : 'Olá!';
  const to = pedido.to || {};
  const end = [to.address && `${to.address}, ${to.number || 's/n'}`, to.complement, to.district, to.city && `${to.city}/${to.state_abbr || ''}`, to.postal_code]
    .filter(Boolean).join(' - ');
  const linhas = [];
  if (p.valor_pago) linhas.push(`<tr><td style="padding:3px 14px 3px 0;color:#555">Valor pago</td><td><b>${esc(brl(p.valor_pago))}</b></td></tr>`);
  if (p.parcelas > 1) linhas.push(`<tr><td style="padding:3px 14px 3px 0;color:#555">Parcelas</td><td><b>${esc(p.parcelas)}x</b></td></tr>`);
  if (end) linhas.push(`<tr><td style="padding:3px 14px 3px 0;color:#555;vertical-align:top">Entrega em</td><td><b>${esc(end)}</b></td></tr>`);
  const resumo = linhas.length ? `<table style="margin:0 0 16px">${linhas.join('')}</table>` : '';
  const recibo = p.comprovante ? `<p style="margin:0 0 16px"><a href="${esc(p.comprovante)}" style="color:#B5561A">Ver comprovante do pagamento</a></p>` : '';
  return `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.6;color:#1A1714;max-width:560px;margin:0 auto;padding:24px">
<p style="margin:0 0 16px">${ola}</p>
<p style="margin:0 0 16px">Recebemos o seu pedido e o pagamento foi confirmado. Muito obrigado por escolher <b>A Forja</b>!</p>
${resumo}${recibo}
<p style="margin:0 0 16px">Nos próximos dias, o livro será preparado e postado. Quando isso acontecer, você receberá outro e-mail com o código de rastreio.</p>
<p style="margin:0 0 16px">Se algo estiver errado com o endereço ou se você tiver qualquer dúvida, é só responder este e-mail.</p>
<p style="margin:0">Forte abraço,<br><b>Pastor Leandro Sulpino</b></p></div>`;
}

// E-mail de "compra confirmada", enviado assim que o pagamento é aprovado.
async function enviarCompraConfirmada(meId, pagamento) {
  const chave = process.env.RESEND_API_KEY;
  if (!chave) return { enviado: false, aviso: 'RESEND_API_KEY não configurada' };
  const pedido = await buscarPedido(meId);
  const email = pedido.to && pedido.to.email;
  if (!email) return { enviado: false, aviso: 'Pedido sem e-mail do cliente' };
  const reply = (process.env.POSVENDA_REPLY_TO || process.env.CONVITE_EMAIL_DESTINO || '')
    .match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g);
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.CONVITE_EMAIL_REMETENTE || 'Leandro Sulpino <onboarding@resend.dev>',
      to: [email],
      reply_to: reply || undefined,
      subject: 'Compra confirmada! Obrigado pelo seu pedido 🔥',
      html: montarCompraHtml(primeiroNome(pedido.to.name), pagamento || {}, pedido),
    }),
  });
  if (!r.ok) return { enviado: false, aviso: `Resend recusou (${r.status}): ${await r.text()}` };
  return { enviado: true };
}

// E-mail de "nova venda" para o autor: dados do cliente, valor e link da etiqueta.
async function enviarNovaVenda({ meId, ref, pagamento, etiqueta }) {
  const chave = process.env.RESEND_API_KEY;
  const destino = (process.env.VENDAS_EMAIL_DESTINO || process.env.CONVITE_EMAIL_DESTINO || '')
    .match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g);
  if (!chave || !destino) return { enviado: false, aviso: 'RESEND_API_KEY ou e-mail de destino não configurados' };

  const p = pagamento || {};
  let to = null;
  if (meId) {
    try { to = (await buscarPedido(meId)).to || null; } catch (e) { to = null; }
  }
  const lin = (rot, val) => (val ? `<tr><td style="padding:3px 14px 3px 0;color:#555;vertical-align:top">${rot}</td><td><b>${esc(val)}</b></td></tr>` : '');
  const end = to
    ? [to.address && `${to.address}, ${to.number || 's/n'}`, to.complement, to.district, to.city && `${to.city}/${to.state_abbr || ''}`, to.postal_code].filter(Boolean).join(' - ')
    : '';

  let etiquetaHtml;
  if (etiqueta && etiqueta.url) {
    etiquetaHtml = `<p style="margin:16px 0 0"><b>Etiqueta pronta:</b> <a href="${esc(etiqueta.url)}" style="color:#B5561A">abrir para imprimir</a></p>`;
  } else {
    const motivo = (etiqueta && etiqueta.aviso) || 'Sem envio no carrinho do Melhor Envio.';
    etiquetaHtml = `<p style="margin:16px 0 0;color:#a33"><b>Atenção:</b> ${esc(motivo)} Faça a etiqueta pelo painel do Melhor Envio.</p>`;
  }

  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1A1714;max-width:560px;margin:0 auto;padding:20px">
<h2 style="margin:0 0 14px;color:#B5561A">Nova venda! 🎉</h2>
<table>
${lin('Cliente', to && to.name)}${lin('E-mail', to && to.email)}${lin('WhatsApp', to && to.phone)}${lin('Endereço', end)}
${lin('Valor pago', p.valor_pago ? brl(p.valor_pago) : '')}${lin('Parcelas', p.parcelas > 1 ? `${p.parcelas}x` : '')}${lin('Forma', p.metodo)}${lin('Pedido', ref)}
</table>
${etiquetaHtml}
${p.comprovante ? `<p style="margin:10px 0 0"><a href="${esc(p.comprovante)}" style="color:#B5561A">Comprovante do pagamento</a></p>` : ''}
</div>`;

  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.CONVITE_EMAIL_REMETENTE || 'Site A Forja <onboarding@resend.dev>',
      to: destino,
      subject: `Nova venda${p.valor_pago ? ` - ${brl(p.valor_pago)}` : ''}${to && to.name ? ` - ${String(to.name).slice(0, 40)}` : ''}`,
      html,
    }),
  });
  if (!r.ok) return { enviado: false, aviso: `Resend recusou (${r.status}): ${await r.text()}` };
  return { enviado: true };
}

module.exports = { enviarConfirmacao, enviarCompraConfirmada, enviarNovaVenda, buscarPedido };
