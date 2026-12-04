const { enviarPedido } = require('../lib/pedidos');
const envio = require('../lib/envio');
const posvenda = require('../lib/posvenda');

// A InfinitePay avisa aqui quando um pagamento acontece. O aviso não tem assinatura,
// então cada um é conferido na própria InfinitePay (payment_check) antes de valer.
module.exports = async (req, res) => {
  try {
    const b = { ...(req.query || {}), ...(req.body || {}) };
    if (!b.invoice_slug && b.slug) b.invoice_slug = b.slug;
    // Nosso número de pedido vem no endereço do aviso (?ref=...). Se faltar, usa o do corpo.
    const ref = String((req.query && req.query.ref) || b.order_nsu || '');
    console.log('WEBHOOK RECEBIDO', ref, JSON.stringify(b).slice(0, 600));
    if (!(b.order_nsu && b.transaction_nsu && b.invoice_slug)) {
      console.error('Webhook sem order_nsu, transaction_nsu ou invoice_slug: pagamento não conferido.');
    }
    if (b.order_nsu && b.transaction_nsu && b.invoice_slug) {
      const r = await fetch('https://api.checkout.infinitepay.io/payment_check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: (process.env.INFINITEPAY_HANDLE || '').replace(/^\$/, ''),
          order_nsu: b.order_nsu,
          transaction_nsu: b.transaction_nsu,
          slug: b.invoice_slug,
        }),
      });
      const p = await r.json();
      if (!(p && p.success && p.paid)) {
        console.error('InfinitePay não confirmou o pagamento', r.status, JSON.stringify(p));
      }

      if (p && p.success && p.paid) {
        const pedido = {
          pedido: ref,
          order_nsu_infinitepay: b.order_nsu,
          status: 'pago',
          pago_em: new Date().toISOString(),
          pagamento: {
            transaction_nsu: b.transaction_nsu,
            fatura: b.invoice_slug,
            valor: p.amount / 100,
            valor_pago: p.paid_amount / 100,
            parcelas: p.installments,
            metodo: p.capture_method,
            comprovante: b.receipt_url,
          },
        };
        // Paga e gera a etiqueta no Melhor Envio, se o envio foi colocado no carrinho.
        const m = /^LIVRO-\d+-([0-9a-f-]{36})$/i.exec(ref);
        // O mesmo pagamento pode chegar duas vezes (aviso da InfinitePay e retorno do cliente ao site).
        // Se o envio já saiu do carrinho do Melhor Envio, ele já foi processado: não repete etiqueta nem e-mails.
        if (m && envio.configurado()) {
          try {
            const atual = await posvenda.buscarPedido(m[1]);
            if (atual && atual.status && atual.status !== 'pending') {
              console.log('PEDIDO JÁ PROCESSADO', ref, atual.status);
              return res.status(200).json({ ok: true });
            }
          } catch (e) {
            // 404 = o envio ainda está só no carrinho (ainda não foi pago): segue normalmente.
            if (!/404/.test(e.message)) console.error('Não foi possível conferir o envio no Melhor Envio:', e.message);
          }
        }
        if (m && envio.configurado()) {
          try {
            pedido.etiqueta = await envio.pagarEGerar(m[1]);
            // "Compra confirmada": sempre que o pagamento é aprovado e o pedido está no Melhor Envio.
            try {
              pedido.compra_email = await posvenda.enviarCompraConfirmada(m[1], pedido.pagamento);
            } catch (e) {
              pedido.compra_email = { enviado: false, aviso: `Erro no e-mail de compra: ${e.message}` };
            }
            // Rastreio na hora do pagamento (padrão). No modo "postagem", ele sai quando o Melhor Envio avisa a postagem.
            if (pedido.etiqueta.gerada && process.env.POSVENDA_MODO !== 'postagem') {
              try {
                pedido.posvenda = await posvenda.enviarConfirmacao(m[1]);
              } catch (e) {
                pedido.posvenda = { enviado: false, aviso: `Erro no e-mail de pós-venda: ${e.message}` };
              }
            }
          } catch (e) {
            pedido.etiqueta = { id: m[1], aviso: `Erro ao gerar a etiqueta: ${e.message}` };
          }
        } else {
          pedido.etiqueta = { aviso: 'Sem envio no carrinho. Faça a etiqueta pelo painel do Melhor Envio.' };
        }

        // Aviso de nova venda para o autor (nunca atrapalha o resto se falhar).
        try {
          pedido.aviso_autor = await posvenda.enviarNovaVenda({
            meId: m && envio.configurado() ? m[1] : null,
            ref,
            pagamento: pedido.pagamento,
            etiqueta: pedido.etiqueta,
          });
        } catch (e) {
          pedido.aviso_autor = { enviado: false, aviso: `Erro no aviso de venda: ${e.message}` };
        }

        // Aparece em Vercel > seu projeto > Logs
        console.log('PEDIDO PAGO', JSON.stringify(pedido));
        await enviarPedido(pedido);
      }
    }
  } catch (e) {
    console.error('Erro no webhook:', e.message);
  }
  return res.status(200).json({ ok: true });
};
