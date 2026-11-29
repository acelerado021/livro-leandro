// Envia cada pedido (criado e pago) para um endereço seu: planilha, Make, Zapier etc.
// É opcional. Sem PEDIDOS_WEBHOOK_URL, os pedidos aparecem só nos logs da Vercel.
async function enviarPedido(pedido) {
  const url = process.env.PEDIDOS_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pedido),
    });
  } catch (e) {
    console.error('Não foi possível enviar o pedido para PEDIDOS_WEBHOOK_URL:', e.message);
  }
}

module.exports = { enviarPedido };
