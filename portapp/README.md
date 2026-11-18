# Meu Discord para Windows e macOS

Este aplicativo desktop abre a mesma aplicação web do Firebase Hosting. Login, mensagens, servidores, amigos e chamadas continuam usando os serviços Firebase, Supabase e LiveKit já configurados no site. É necessária conexão com a internet.

## Preparação

O endereço padrão está em `main.cjs` como `https://mensagens-8683c.web.app/`. Se o endereço publicado do seu Hosting for diferente, ajuste `DEFAULT_APP_URL` antes de gerar os instaladores.

## Executar no Windows para desenvolvimento

Abra o terminal nesta pasta e rode:

```cmd
npm install
npm start
```

## Gerar instalador do Windows

No Windows, rode:

```cmd
npm run dist:win
```

O instalador `.exe` ficará em `portapp/dist/`.

## Gerar instalador do macOS

Para gerar o aplicativo para Mac, rode estes comandos em um Mac:

```bash
npm install
npm run dist:mac
```

O `.dmg` e o `.zip` ficarão em `portapp/dist/`. Para distribuir fora do seu próprio Mac sem alertas do Gatekeeper, o app precisa ser assinado com uma identidade Apple Developer e notarizado.

## Gerar os dois sistemas pelo GitHub Actions

O workflow `../.github/workflows/desktop.yml` compila em runners nativos do Windows e do macOS. Envie o projeto para um repositório GitHub e execute o workflow **Desktop builds** na aba **Actions**. Baixe os artefatos `meu-discord-windows` e `meu-discord-macos` ao concluir. Sem certificados Apple nos secrets, o pacote de Mac será unsigned e o macOS poderá exigir que o usuário autorize a abertura manualmente.

## Câmera, microfone e tela

O Electron solicita permissões de câmera e microfone para o domínio do app e apresenta uma seleção de tela/janela antes de compartilhar. A captura de áudio do sistema no compartilhamento de tela está habilitada no Windows; no macOS, o sistema pode limitar a captura de áudio. O macOS também pode solicitar permissões em **Ajustes do Sistema → Privacidade e Segurança**.
