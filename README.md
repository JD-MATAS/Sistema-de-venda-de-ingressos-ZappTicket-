# ZappTicket — Ingressos Instantâneos

Primeira versão funcional de uma plataforma de eventos e venda de ingressos, com identidade visual baseada na logo fornecida.

## Tecnologias
- Frontend: HTML5, CSS3 e JavaScript puro.
- Backend: Node.js 20+ e Express.
- Banco: PostgreSQL.
- Autenticação: JWT e senha com hash bcrypt.
- Ingressos: QR Code, pedidos e check-in.

## Funcionalidades
- Cadastro e login de compradores.
- Cadastro de administrador por script e perfis de organizador.
- Listagem e busca de eventos publicados.
- Criação de eventos, lotes e quantidades de ingressos.
- Checkout demonstrativo, controle transacional de estoque e pedidos.
- Ingresso digital com QR Code.
- Carteira "Meus ingressos".
- Painel de eventos, pedidos, faturamento e check-ins.
- Validação de entrada por código do ingresso.

## Requisitos
- Node.js 20 ou superior.
- PostgreSQL 14 ou superior.
- npm.

## Instalação no Windows (PowerShell ou Git Bash)

1. Crie o banco no PostgreSQL/pgAdmin:
   ```sql
   CREATE DATABASE zappticket;
   ```
2. Entre na pasta do projeto e instale as dependências:
   ```bash
   npm install
   ```
3. Copie `.env.example` para `.env` e informe sua conexão:
   ```env
   PORT=3000
   DATABASE_URL=postgresql://postgres:SUA_SENHA@localhost:5432/zappticket
   JWT_SECRET=uma_chave_aleatoria_longa_e_secreta
   ```
   Não publique o arquivo `.env`.
4. Crie as tabelas e índices:
   ```bash
   npm run db:init
   ```
5. Crie o primeiro administrador:
   ```bash
   npm run admin:create
   ```
6. Inicie o sistema:
   ```bash
   npm start
   ```
7. Acesse http://localhost:3000

## Como publicar um evento
1. Entre com a conta de administrador.
2. No painel, crie o evento.
3. Marque "Publicar imediatamente" ou publique depois pela lista.
4. Crie um lote de ingressos com preço e quantidade.
5. O evento publicado ficará visível na página inicial.

## Fluxo de compra e check-in
1. O comprador cria uma conta e escolhe um evento.
2. Seleciona o tipo de ingresso e a quantidade (máximo 10 por pedido).
3. O sistema reserva o estoque e gera os QR Codes.
4. Nesta versão, o pagamento é confirmado por botão de demonstração.
5. O organizador/admin valida o código do ingresso no painel. O mesmo ingresso não pode ser validado duas vezes.

## Importante sobre pagamentos
O fluxo `pay-demo` é apenas para demonstração e **não cobra dinheiro real**. Antes de vender ingressos reais, integre um gateway (ex.: Mercado Pago, Stripe ou outro provedor), implemente webhooks assinados, política de cancelamento/reembolso e revise as obrigações fiscais e de proteção de dados.

## Segurança e produção
- Use HTTPS e um `JWT_SECRET` forte.
- Não envie `.env` ao GitHub.
- Configure backup do PostgreSQL.
- Configure rate limiting, validação adicional, logs e monitoramento antes de produção.
- Faça testes de concorrência, cancelamento e reembolso.
- A conta de administrador deve ser criada por pessoa autorizada.

## Estrutura
```text
ZappTicket/
├── database/schema.sql
├── public/
│   ├── app.js
│   ├── index.html
│   ├── style.css
│   └── zap-ticket-logo.webp
├── scripts/
│   ├── create-admin.js
│   └── init-db.js
├── .env.example
├── .gitignore
├── package.json
├── README.md
└── server.js
```
