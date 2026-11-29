// Recebe o formulário de convite e envia por e-mail para o Leandro (via Resend).
const esc = (v) =>
  String(v == null ? '' : v)
    .slice(0, 1600)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const CAMPOS = [
  ['1. Dados da organização', [['igreja', 'Igreja ou instituição'], ['responsavel', 'Responsável'], ['whatsapp', 'WhatsApp'], ['email', 'E-mail']]],
  ['2. Local e data', [['endereco', 'Endereço'], ['cidade', 'Cidade'], ['uf', 'UF'], ['data', 'Data'], ['horario', 'Horário']]],
  ['3. Informações do evento', [['evento', 'Nome do evento'], ['publico', 'Público-alvo'], ['participantes', 'Participantes (estimativa)'], ['pago', 'Pago ou gratuito'], ['formato', 'Formato'], ['tema', 'Tema / texto bíblico'], ['tempo', 'Tempo previsto'], ['proposito', 'Propósito do evento']]],
  ['4. Logística e observações', [['apoio', 'Apoio com deslocamento, alimentação e hospedagem'], ['outras', 'Outras informações']]],
];

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido' });

  const chave = process.env.RESEND_API_KEY;
  const destino = process.env.CONVITE_EMAIL_DESTINO;
  if (!chave || !destino) {
    console.error('Convite: faltam RESEND_API_KEY ou CONVITE_EMAIL_DESTINO.');
    return res.status(500).json({ erro: 'Envio de convites ainda não configurado.' });
  }

  // Pega só os endereços de e-mail do valor, ignorando espaços, quebras de linha, aspas e caracteres invisíveis.
  const emailsDestino = (destino.match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g) || []);
  if (!emailsDestino.length) {
    console.error('Convite: CONVITE_EMAIL_DESTINO não tem um e-mail válido.');
    return res.status(500).json({ erro: 'Envio de convites ainda não configurado.' });
  }

  const d = req.body || {};
  if (d.site) return res.status(200).json({ ok: true }); // campo-isca: robô

  const obrig = ['igreja', 'responsavel', 'whatsapp', 'email', 'cidade', 'uf', 'evento', 'proposito'];
  if (obrig.some((k) => !String(d[k] || '').trim()) || !/^\S+@\S+\.\S+$/.test(String(d.email))) {
    return res.status(400).json({ erro: 'Preencha os campos obrigatórios.' });
  }

  const linhas = CAMPOS.map(([titulo, itens]) => {
    const rows = itens
      .filter(([k]) => String(d[k] || '').trim())
      .map(([k, rot]) => `<tr><td style="padding:4px 12px 4px 0;color:#555;vertical-align:top">${rot}</td><td style="padding:4px 0"><b>${esc(d[k]).replace(/\n/g, '<br>')}</b></td></tr>`)
      .join('');
    return rows ? `<h3 style="margin:18px 0 6px;color:#B5561A">${titulo}</h3><table>${rows}</table>` : '';
  }).join('');

  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1A1714"><h2 style="color:#B5561A">Novo convite para ministração</h2>${linhas}<p style="color:#777;margin-top:24px">Responda este e-mail para falar direto com ${esc(d.responsavel)}.</p></div>`;

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.CONVITE_EMAIL_REMETENTE || 'Site A Forja <onboarding@resend.dev>',
        to: emailsDestino,
        reply_to: String(d.email).trim(),
        subject: `Convite: ${String(d.evento).slice(0, 80)} - ${String(d.cidade).slice(0, 40)}/${String(d.uf).slice(0, 2).toUpperCase()}`,
        html,
      }),
    });
    if (!r.ok) {
      console.error('Convite: Resend recusou', r.status, await r.text());
      return res.status(502).json({ erro: 'Não foi possível enviar agora. Tente novamente.' });
    }
    console.log('CONVITE ENVIADO', d.igreja, d.cidade);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('Convite: erro', e.message);
    return res.status(502).json({ erro: 'Não foi possível enviar agora. Tente novamente.' });
  }
};
