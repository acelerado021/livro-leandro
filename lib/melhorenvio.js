// Cálculo de frete pelo Melhor Envio (roda só no servidor)
const soNumeros = (v) => String(v || '').replace(/\D/g, '');

async function calcular(cepDestino, quantidade) {
  const base =
    process.env.ME_SANDBOX === 'true'
      ? 'https://sandbox.melhorenvio.com.br'
      : 'https://melhorenvio.com.br';

  const body = {
    from: { postal_code: soNumeros(process.env.CEP_ORIGEM) },
    to: { postal_code: soNumeros(cepDestino) },
    products: [
      {
        id: 'livro',
        width: Number(process.env.LARGURA_CM),
        height: Number(process.env.ALTURA_CM),
        length: Number(process.env.COMPRIMENTO_CM),
        weight: Number(process.env.PESO_KG),
        insurance_value: Number(process.env.PRECO),
        quantity: quantidade,
      },
    ],
  };

  const r = await fetch(`${base}/api/v2/me/shipment/calculate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.ME_TOKEN}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': `A Forja (${process.env.ME_CONTATO || 'contato@exemplo.com'})`,
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Melhor Envio respondeu ${r.status}`);

  const lista = await r.json();
  const extra = Number(process.env.FRETE_EXTRA || 0);
  // Só aparecem as opções desta lista (nome exato: transportadora + serviço).
  // Para mudar, cadastre FRETE_PERMITIDOS na Vercel, separando por vírgula.
  const permitidos = (
    process.env.FRETE_PERMITIDOS || 'Correios PAC,Correios SEDEX'
  )
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return (Array.isArray(lista) ? lista : [])
    .filter((o) => !o.error && (o.custom_price != null || o.price != null))
    .map((o) => ({
      id: String(o.id),
      nome: `${(o.company && o.company.name) || ''} ${o.name || ''}`.trim(),
      preco: Math.round((Number(o.custom_price != null ? o.custom_price : o.price) + extra) * 100) / 100,
      prazo: o.custom_delivery_time != null ? o.custom_delivery_time : o.delivery_time,
    }))
    .filter((o) => permitidos.includes(o.nome.toLowerCase()))
    .sort((a, b) => a.preco - b.preco);
}

module.exports = { calcular };
