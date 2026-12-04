const { calcular } = require('../lib/melhorenvio');
const { enviarPedido } = require('../lib/pedidos');
const envio = require('../lib/envio');

const soNumeros = (v) => String(v || '').replace(/\D/g, '');
const centavos = (v) => Math.round(Number(v) * 100);

// Confere os dígitos verificadores do CPF.
function cpfValido(cpf) {
  const n = soNumeros(cpf);
  if (n.length !== 11 || /^(\d)\1{10}$/.test(n)) return false;
  for (const t of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < t; i++) soma += Number(n[i]) * (t + 1 - i);
    if (((soma * 10) % 11) % 10 !== Number(n[t])) return false;
  }
  return true;
}
// Nos logs, o CPF aparece só mascarado.
const mascarar = (cpf) => (soNumeros(cpf).length === 11 ? `***.***.***-${soNumeros(cpf).slice(9)}` : '');

// Procura, em qualquer parte da resposta, o primeiro texto que seja um endereço https.
function acharUrl(o) {
  if (typeof o === 'string') return /^https?:\/\//i.test(o) ? o : null;
  if (o && typeof o === 'object') {
    for (const k of Object.keys(o)) {
      const u = acharUrl(o[k]);
      if (u) return u;
    }
  }
  return null;
}

async function criarLink(corpo) {
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.INFINITEPAY_API_KEY) headers['X-Api-Key'] = process.env.INFINITEPAY_API_KEY;
  const r = await fetch('https://api.checkout.infinitepay.io/links', {
    method: 'POST',
    headers,
    body: JSON.stringify(corpo),
  });
  const texto = await r.text();
  let d;
  try { d = JSON.parse(texto); } catch (e) { d = texto; }
  return { ok: r.ok, status: r.status, d };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido' });

  const handle = (process.env.INFINITEPAY_HANDLE || '').replace(/^\$/, '');
  const preco = parseFloat(process.env.PRECO);
  const site = (process.env.SITE_URL || '').replace(/\/$/, '');
  if (!handle || !preco || !site) {
    return res.status(500).json({ erro: 'Configuração incompleta no servidor' });
  }

  const b = req.body || {};
  const qtd = Math.max(1, Math.min(10, parseInt(b.quantidade) || 1));
  const cep = soNumeros(b.cep);
  const c = b.cliente || {};
  if (cep.length !== 8 || !c.nome || !c.email || !c.rua || !c.numero || !c.cidade || !c.uf) {
    return res.status(400).json({ erro: 'Dados de entrega incompletos' });
  }

  // O preço vem sempre do servidor, nunca da página.
  const itens = [
    { description: 'A Forja - Leandro Sulpino', price: centavos(preco), quantity: qtd },
  ];

  let frete = null;
  if (process.env.ME_TOKEN) {
    try {
      const opcoes = await calcular(cep, qtd);
      frete = opcoes.find((o) => String(o.id) === String(b.frete));
    } catch (e) {
      console.error('Erro no frete:', e.message);
      return res.status(502).json({ erro: 'Não foi possível confirmar o frete' });
    }
    if (!frete) return res.status(400).json({ erro: 'Escolha uma opção de frete válida' });
    itens.push({ description: `Frete - ${frete.nome}`, price: centavos(frete.preco), quantity: 1 });
  }

  const tel = soNumeros(c.telefone);
  let pedido = `LIVRO-${Date.now()}`;

  // Coloca o envio no carrinho do Melhor Envio já agora, e guarda o id dele no número do pedido.
  // Assim, quando o pagamento for aprovado, o webhook sabe qual etiqueta pagar sem banco de dados.
  // Se der erro aqui, a venda continua normalmente e a etiqueta é feita à mão.
  if (frete && envio.configurado() && !cpfValido(c.cpf)) {
    console.error('Sem CPF válido do destinatário: o envio não foi para o carrinho. Faça a etiqueta à mão.');
  } else if (frete && envio.configurado()) {
    try {
      const meId = await envio.adicionarAoCarrinho({
        servicoId: frete.id,
        cliente: c,
        cep,
        quantidade: qtd,
        pedido,
      });
      pedido = `${pedido}-${meId}`;
      console.log('CARRINHO MELHOR ENVIO', pedido);
    } catch (e) {
      console.error('Não foi possível colocar o envio no carrinho:', e.message);
    }
  }
  // A InfinitePay pode trocar o número do pedido por outro no aviso. Por isso o nosso vai junto,
  // no endereço do aviso, e o webhook lê dali qual etiqueta pagar.
  const urlWebhook = `${site}/api/webhook?ref=${encodeURIComponent(pedido)}`;

  const base = {
    handle,
    items: itens,
    order_nsu: pedido,
    redirect_url: `${site}/?pagamento=sucesso&ref=${encodeURIComponent(pedido)}`,
    customer: {
      name: String(c.nome).trim(),
      email: c.email,
      phone_number: tel ? (tel.length > 11 ? `+${tel}` : `+55${tel}`) : undefined,
    },
    address: {
      cep,
      street: c.rua,
      number: c.numero,
      neighborhood: c.bairro || undefined,
      city: c.cidade,
      state: c.uf,
      complement: c.complemento || undefined,
    },
  };

  try {
    // A documentação mostra dois formatos de aviso (webhook_url e webhook). Tentamos um e, se
    // a InfinitePay recusar, tentamos o outro.
    let r = await criarLink({ ...base, webhook_url: urlWebhook });
    if (!r.ok) r = await criarLink({ ...base, webhook: { url: urlWebhook, events: ['paid'] } });

    const link = r.ok ? acharUrl(r.d) : null;
    if (!link) {
      console.error('InfinitePay não devolveu o link de pagamento:', r.status, JSON.stringify(r.d));
      return res.status(502).json({ erro: 'Não foi possível iniciar o pagamento' });
    }

    // Guardamos os dados de entrega ligados ao número do pedido, porque o aviso de pagamento
    // da InfinitePay não traz o endereço.
    const registro = {
      pedido,
      status: 'aguardando pagamento',
      criado_em: new Date().toISOString(),
      quantidade: qtd,
      valor_total: Math.round((preco * qtd + (frete ? frete.preco : 0)) * 100) / 100,
      frete: frete ? { id: frete.id, nome: frete.nome, valor: frete.preco, prazo: frete.prazo } : null,
      cliente: { ...c, cpf: mascarar(c.cpf), cep, telefone: tel },
    };
    console.log('PEDIDO CRIADO', JSON.stringify(registro));
    await enviarPedido(registro);

    return res.status(200).json({ init_point: link });
  } catch (e) {
    console.error('Erro ao falar com a InfinitePay:', e.message);
    return res.status(502).json({ erro: 'Não foi possível iniciar o pagamento' });
  }
};
