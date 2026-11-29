const { calcular } = require('../lib/melhorenvio');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido' });

  const cep = String((req.body && req.body.cep) || '').replace(/\D/g, '');
  const qtd = Math.max(1, Math.min(10, parseInt(req.body && req.body.quantidade) || 1));
  if (cep.length !== 8) return res.status(400).json({ erro: 'CEP inválido' });

  try {
    const opcoes = await calcular(cep, qtd);
    return res.status(200).json(opcoes);
  } catch (e) {
    console.error('Erro no frete:', e.message);
    return res.status(502).json({ erro: 'Não foi possível calcular o frete agora' });
  }
};
