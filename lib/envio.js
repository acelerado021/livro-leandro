// Cria o envio no Melhor Envio: coloca no carrinho, paga com o saldo e gera a etiqueta.
// Os dados do remetente vêm das variáveis de ambiente (REM_*), nunca do código.
const soNumeros = (v) => String(v || '').replace(/\D/g, '');

function base() {
  return process.env.ME_SANDBOX === 'true'
    ? 'https://sandbox.melhorenvio.com.br'
    : 'https://melhorenvio.com.br';
}

async function me(caminho, corpo) {
  const r = await fetch(`${base()}/api/v2/me${caminho}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.ME_TOKEN}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': `A Forja (${process.env.ME_CONTATO || 'contato@exemplo.com'})`,
    },
    body: JSON.stringify(corpo),
  });
  const texto = await r.text();
  let d;
  try { d = JSON.parse(texto); } catch (e) { d = texto; }
  return { ok: r.ok, status: r.status, d };
}

function configurado() {
  return !!(
    process.env.ME_TOKEN &&
    process.env.REM_NOME &&
    process.env.REM_DOCUMENTO &&
    process.env.REM_RUA &&
    process.env.REM_NUMERO &&
    process.env.REM_BAIRRO &&
    process.env.REM_CIDADE &&
    process.env.REM_UF &&
    process.env.CEP_ORIGEM
  );
}

function remetente() {
  return {
    name: process.env.REM_NOME,
    email: process.env.REM_EMAIL || '',
    phone: soNumeros(process.env.REM_TELEFONE),
    document: soNumeros(process.env.REM_DOCUMENTO),
    state_register: '',
    address: process.env.REM_RUA,
    complement: process.env.REM_COMPLEMENTO || '',
    number: process.env.REM_NUMERO,
    district: process.env.REM_BAIRRO,
    city: process.env.REM_CIDADE,
    postal_code: soNumeros(process.env.CEP_ORIGEM),
    state_abbr: String(process.env.REM_UF).toUpperCase(),
    country_id: 'BR',
  };
}

// Coloca o pedido no carrinho do Melhor Envio (ainda sem pagar). Devolve o id do envio.
async function adicionarAoCarrinho({ servicoId, cliente, cep, quantidade, pedido }) {
  const preco = Number(process.env.PRECO);
  const corpo = {
    service: Number(servicoId),
    from: remetente(),
    to: {
      name: cliente.nome,
      email: cliente.email,
      phone: soNumeros(cliente.telefone),
      document: soNumeros(cliente.cpf),
      state_register: 'ISENTO',
      address: cliente.rua,
      complement: cliente.complemento || '',
      number: cliente.numero,
      district: cliente.bairro || '',
      city: cliente.cidade,
      postal_code: soNumeros(cep),
      state_abbr: String(cliente.uf).toUpperCase(),
      country_id: 'BR',
    },
    products: [
      { name: 'Livro A Forja', quantity: String(quantidade), unitary_value: String(preco) },
    ],
    volumes: [
      {
        height: Number(process.env.ALTURA_CM) * quantidade,
        width: Number(process.env.LARGURA_CM),
        length: Number(process.env.COMPRIMENTO_CM),
        weight: Math.round(Number(process.env.PESO_KG) * quantidade * 1000) / 1000,
      },
    ],
    options: {
      insurance_value: preco * quantidade,
      receipt: false,
      own_hand: false,
      reverse: false,
      platform: 'Loja A Forja',
      tags: [{ tag: pedido, url: null }],
    },
  };
  const r = await me('/cart', corpo);
  const id = r.ok && r.d && r.d.id;
  if (!id) throw new Error(`Carrinho recusado (${r.status}): ${JSON.stringify(r.d)}`);
  return String(id);
}

// Depois do pagamento do cliente: paga a etiqueta com o saldo, gera e pede o link para imprimir.
async function pagarEGerar(meId) {
  const resultado = { id: meId, paga: false, gerada: false, url: null, aviso: null };

  const pago = await me('/shipment/checkout', { orders: [meId] });
  if (!pago.ok) {
    resultado.aviso = `Não foi possível pagar a etiqueta (${pago.status}): ${JSON.stringify(pago.d)}. Pague pelo carrinho do Melhor Envio.`;
    return resultado;
  }
  resultado.paga = true;

  const gerada = await me('/shipment/generate', { orders: [meId] });
  if (!gerada.ok) {
    resultado.aviso = `Etiqueta paga, mas não foi gerada (${gerada.status}): ${JSON.stringify(gerada.d)}. Gere pelo painel.`;
    return resultado;
  }
  resultado.gerada = true;

  const imp = await me('/shipment/print', { mode: 'private', orders: [meId] });
  if (imp.ok && imp.d && imp.d.url) resultado.url = imp.d.url;
  else resultado.aviso = `Etiqueta gerada. Imprima pelo painel do Melhor Envio (${imp.status}).`;
  return resultado;
}

module.exports = { configurado, adicionarAoCarrinho, pagarEGerar };
