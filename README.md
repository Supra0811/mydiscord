# Chat em tempo real

Aplicação React + Firebase com autenticação Google/email, perfil com username único, servidores, canais, DMs, fotos e vídeos, e salas de voz/vídeo LiveKit.

## Executar localmente

1. Use Node.js 20+ e rode `npm install` e `npm run dev`.
2. Copie `.env.example` para `.env.local` e preencha as variáveis Web do Firebase, `VITE_VOICE_TOKEN_URL`, `VITE_LIVEKIT_URL` e `VITE_GIPHY_API_KEY`.
3. Ative Email/Password e Google no Firebase Authentication e crie o Firestore.
4. Configure o Supabase Storage conforme a seção abaixo; o frontend não recebe a chave secreta do Supabase.
5. Publique as regras Firestore com `firebase deploy --only firestore:rules`.

## GIFs com GIPHY

Crie uma API key no [Developer Dashboard do GIPHY](https://developers.giphy.com/dashboard/) e configure `VITE_GIPHY_API_KEY` no `.env.local` antes de compilar. Essa chave é usada no navegador porque a API do GIPHY exige que as chamadas de busca e tendências sejam feitas no cliente. Ela ficará visível no bundle do frontend; use uma chave própria para Web e acompanhe/limite seu uso no dashboard. O seletor mostra GIFs em tendência quando a busca está vazia e exibe a atribuição “Powered by GIPHY”.

## Fotos e vídeos com Supabase Storage

O projeto Supabase configurado é `okpzbvwqloihpdmdzimd`; ele já tem o bucket público `MyDiscord`, com limite global Free de 50 MB por arquivo. O plano Free inclui 1 GB de armazenamento e projetos podem pausar após uma semana sem atividade. O Worker valida tipos e tamanhos (imagens até 10 MB, vídeos até 50 MB, fotos de perfil até 5 MB). Não crie políticas de escrita pública.

No Worker, configure estas variáveis:

- `SUPABASE_URL`: `https://okpzbvwqloihpdmdzimd.supabase.co` (já definido em `worker/wrangler.toml`).
- `SUPABASE_BUCKET`: `MyDiscord` (já definido em `worker/wrangler.toml`).
- Secret `SUPABASE_STORAGE_KEY`: crie uma chave secreta (`sb_secret_...`) em `Project Settings → API Keys` e cadastre como secret no Cloudflare. O Worker também aceita a chave legacy `service_role` (`eyJ...`) durante a transição. Nunca coloque essa chave no `.env` do frontend, GitHub ou Firebase Hosting.
- Mantenha `FIREBASE_PROJECT_ID`, `LIVEKIT_API_KEY` e `LIVEKIT_API_SECRET` configurados como no setup de voz.

As rotas `/media/upload` e `/media/delete` validam o Firebase ID token no Worker. O Worker também confirma acesso ao canal/conversa pelas regras do Firestore antes do upload. Anexos aceitam até cinco arquivos por mensagem: imagens de até 10 MB, vídeos de até 50 MB e foto de perfil até 5 MB. Os caminhos de perfil ficam separados dos caminhos de servidor/DM.

## Worker de voz e mídia

No diretório `worker/`, rode `npm install`, depois `npx wrangler login` e `npx wrangler deploy`. O `wrangler.toml` aponta para o Worker `broken-bread-a773`; confira esse nome antes de publicar se o script no Cloudflare tiver outro nome. Cadastre o segredo com `npx wrangler secret put SUPABASE_STORAGE_KEY` e, se ainda não estiverem cadastrados, `npx wrangler secret put LIVEKIT_API_KEY` e `npx wrangler secret put LIVEKIT_API_SECRET`. O ID do projeto Firebase e URLs são variáveis públicas do Worker; as chaves secretas ficam fora do código.

## Publicar o frontend

Na raiz do projeto: `npm run build` e `firebase deploy` (Hosting e regras Firestore). O Firebase Storage não é usado pelo app.

## Dados Firestore

- `users/{uid}`: `uid`, `username`, `usernameLower`, `displayName`, `photoURL`, `photoPath`, `status`, `createdAt`.
- `usernames/{usernameLower}`: índice de unicidade com `uid` e `createdAt`.
- `servers/{serverId}`: `name`, `iconURL`, `ownerId`, `memberIds[]`, `adminIds[]`, `inviteCode`, `createdAt`.
- `servers/{serverId}/channels/{channelId}`: `serverId`, `name`, `type` (`text|voice`), `category`, `position`.
- `servers/{serverId}/channels/{channelId}/messages/{messageId}`: autor, texto, `attachments[]` e `createdAt`.
- `dms/{conversationId}` e subcoleção `messages`: participantes, chamadas ativas, mensagens e anexos.
- `servers/{serverId}/joinRequests/{uid}`: validação temporária do convite durante entrada no servidor.

Quando um envio faria o bucket ultrapassar 1 GB, o Worker lista objetos do Storage e apaga mídias de mensagem mais antigas (`server/` e `dm/`) até reservar 25 MB. Ele nunca seleciona `profile/`. Os links Firestore de arquivos removidos continuam nos documentos, e a interface mostra “Mídia indisponível ou removida” quando o arquivo não carrega. Cada mensagem aceita até cinco anexos, com soma máxima de 50 MB. Se o espaço restante estiver ocupado por fotos de perfil ou arquivos fora das pastas de mensagem, o upload falha com aviso em vez de apagar perfis.

As inscrições em tempo real usam `onSnapshot` e retornam suas funções de cleanup no `useEffect`; mensagens estão limitadas aos 100 documentos mais recentes em cada inscrição.
