# Portal White-Label de Rastreamento LATAM + Multi-Lojas Shopify

Sistema web completo de rastreamento logístico para e-commerce na **América Latina (`AR`, `CL`, `CO`, `MX`)**, com **Painel Administrativo em Português (PT-BR)**, **Portal Público do Cliente em Espanhol** e **Integração Semi-Automática Multi-Lojas Shopify + Motor Híbrido de Status**.

---

## Como Rodar no Computador

```bash
npm install
npm run dev
```

- **Portal Público (Espanhol):** `http://localhost:3000`
- **Link Direto Demo México:** `http://localhost:3000/track/MX81823477HA`
- **Link Direto Demo Argentina:** `http://localhost:3000/track/ARDJJD3132`
- **Painel Admin (PT-BR):** `http://localhost:3000/admin`
  - **Login inicial:** `admin@loja.com`
  - **Senha inicial:** `admin123`

---

## Como Subir na Vercel (100% Gratuito / Serverless)

1. Suba este projeto em um repositório privado no GitHub.
2. Crie um banco gratuito no **[Turso](https://turso.tech)** (escolha região `gru` São Paulo ou `scl` Santiago) — ou adicione o Turso direto pela aba **Storage / Marketplace** da Vercel.
3. Importe o repositório na **Vercel** e adicione as variáveis de ambiente:
   - `DATABASE_URL` = `libsql://seu-banco.turso.io`
   - `DATABASE_AUTH_TOKEN` = `seu-token-turso`
   - `AUTH_SECRET` = uma chave longa aleatória para proteger os cookies
   - `NEXT_PUBLIC_APP_URL` = `https://seu-dominio.vercel.app` (ou seu domínio próprio de rastreio)
4. Faça o Deploy! No primeiro acesso, o sistema cria todas as tabelas automaticamente.
5. Acesse `/admin/configuracoes` para definir sua senha definitiva, nome da sua transportadora/portal e WhatsApp de suporte.

---

## Conectando suas Lojas da Shopify (1 por País ou Múltiplas)

1. No painel da sua loja Shopify, acesse **Configurações → Apps e canais de vendas → Desenvolver apps → Criar um app**.
2. Habilite os escopos da API Admin:
   - `read_orders`, `write_orders`
   - `read_products`
   - `read_fulfillments`, `write_fulfillments`
   - `read_merchant_managed_fulfillment_orders`, `write_merchant_managed_fulfillment_orders`
3. Instale o app na loja e copie o token `shpat_...`.
4. No nosso painel em `/admin/shopify`, clique em **Conectar Loja Shopify**, cole o domínio `.myshopify.com` e o token `shpat_...`.
5. Copie a **URL de Webhook exclusiva** exibida no card da loja e cadastre em **Shopify → Configurações → Notificações → Webhooks** no evento `Pagamento do pedido (orders/paid)`.
