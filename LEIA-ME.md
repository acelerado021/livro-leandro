# A Forja: como colocar a loja no ar

## O que tem nesta pasta
- `index.html`: a página de vendas (já ligada às funções abaixo)
- `api/frete.js`: calcula o frete pelo Melhor Envio
- `api/checkout.js`: cria o link de pagamento na InfinitePay
- `api/webhook.js`: recebe o aviso de pagamento, confere na InfinitePay, gera a etiqueta e manda os e-mails
- `api/convite.js`: envia o formulário "Convidar o Leandro" por e-mail
- `api/rastreio.js`: manda o código de rastreio quando o Melhor Envio avisa a postagem
- `img/`: imagens do site
- `lib/`: arquivos de apoio (frete e envio de pedidos)
- `.env.example`: lista das variáveis que você vai cadastrar

## 1. Publicar na Vercel
1. Crie uma conta gratuita em vercel.com.
2. Coloque esta pasta num repositório do GitHub e importe em "Add New > Project". (Alternativa: instale a Vercel CLI com `npm i -g vercel` e rode `vercel` dentro da pasta.)
3. Depois do primeiro deploy, anote o endereço do site (ou conecte seu domínio em Settings > Domains).

## 2. Cadastrar as variáveis (aqui entram as chaves)
Em Vercel > seu projeto > Settings > Environment Variables, crie cada item do `.env.example`:
- `INFINITEPAY_HANDLE`: sua InfiniteTag, sem o `$`
- `INFINITEPAY_API_KEY`: a chave da API da InfinitePay
- `ME_TOKEN`: o token do Melhor Envio
- `SITE_URL`, `PRECO`, `CEP_ORIGEM`, `PESO_KG`, `LARGURA_CM`, `ALTURA_CM`, `COMPRIMENTO_CM`
- `ME_SANDBOX`: `true` enquanto testa o frete, `false` para valer (o token de teste e o de produção do Melhor Envio são diferentes)

Depois de mexer nas variáveis, faça um novo deploy (Deployments > Redeploy).

## 3. Ajustar o index.html
No começo do script, em `CONFIG`:
- `preco`: o mesmo valor do `PRECO` (é só para exibir; quem cobra é o servidor)
- `parcelas`: opcional, ex.: "ou 3x sem juros"

## 4. Testar antes de vender
A InfinitePay não tem ambiente de teste: o pagamento é real. Faça uma compra de verdade com o menor valor possível, por exemplo mudando `PRECO` para 1.00 só durante o teste (e mudando de volta depois, junto com o `preco` do index.html).
1. Calcule o frete, preencha os dados e finalize.
2. Pague com Pix.
3. Confira: você volta ao site com a mensagem de sucesso, e em Vercel > Logs aparecem "PEDIDO CRIADO" (com o endereço) e "PEDIDO PAGO".

## 5. Depois de cada venda
- O endereço do cliente fica no log "PEDIDO CRIADO"; o pagamento confirmado aparece em "PEDIDO PAGO", ligado pelo mesmo número de pedido.
- Os logs da Vercel não ficam guardados por muito tempo. Para guardar os pedidos de forma permanente, use `PEDIDOS_WEBHOOK_URL` com uma planilha (via Make ou Zapier).
- No painel do Melhor Envio, compre a etiqueta com os dados do cliente, imprima, cole no pacote e poste.
- Envie o código de rastreio ao cliente.

## Etiqueta automática no Melhor Envio
Com as variáveis `REM_*` cadastradas (dados de quem posta), o site faz sozinho:
1. Ao finalizar a compra, coloca o envio no **carrinho** do Melhor Envio.
2. Quando o pagamento da InfinitePay é aprovado, **paga a etiqueta com o seu saldo** e gera.
3. O link para imprimir aparece em Vercel > Logs, no registro "PEDIDO PAGO", no campo `etiqueta.url`.

Importante:
- Mantenha saldo na carteira do Melhor Envio. Sem saldo, o envio fica esperando no carrinho e o log avisa.
- Compras que não foram pagas deixam um item parado no carrinho. É só excluir de vez em quando.
- Se algo falhar, o log avisa e você faz a etiqueta à mão, como antes.

## Segurança
- Nunca coloque chaves dentro de arquivos do site nem mande em conversas.
- Se uma chave vazar, gere outra no painel do serviço e atualize na Vercel.

## E-mails (Resend)
Com `RESEND_API_KEY` e `CONVITE_EMAIL_DESTINO` cadastrados:
- o formulário "Convidar o Leandro" chega por e-mail;
- a cada venda, o autor recebe o aviso "Nova venda" com os dados do cliente e o link da etiqueta;
- o cliente recebe "Compra confirmada" e, depois, o código de rastreio.
