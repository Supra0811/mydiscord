# Aurora Glass — Remodelação visual do app de chat

- **Data:** 2026-12-07
- **Estado:** pronto para aprovação (revisão de builder concluída)
- **Âmbito:** frontend (`src/ui`, `src/main.tsx`, `index.html`, `public/`), tooling de estilos

## 1. Intenção e porquê

O app é funcionalmente completo, mas visualmente lê-se como um clone do Discord: paleta blurple/cinza, estrutura densa, tipografia e detalhes herdados. O objetivo é **afastar essa leitura** e dar-lhe identidade própria, com **mais movimento e ar moderno**, sem perder familiaridade, desempenho nem funcionalidades.

A linguagem visual vem do **Spell UI** (componentes React + Tailwind, estilo shadcn): vidro, gradientes animados, texto com shimmer/reveal, botões com brilho. O Spell UI é pensado para landing pages, por isso é usado onde brilha (login, onboarding, estados vazios, CTAs, loaders, microinterações) e o resto do app é reconstruído com os mesmos tokens, em vez de colar componentes soltos.

## 2. Objetivos

1. Identidade própria: novo nome, logo, paleta e tipografia — deixar de parecer Discord.
2. Modernizar a moldura sem mudar o modelo de navegação: painéis flutuantes, cantos arredondados, header novo, composer flutuante.
3. Movimento com propósito: transições entre canais/DMs, entrada de mensagens novas, modais, hover, fundo ambiente.
4. Manter 100% das funcionalidades, atalhos, estados e fluxos atuais.
5. Passar `npm run build` sem erros de TypeScript e sem regressões visuais/funcionais.
6. Acessível: contraste AA, foco visível, `prefers-reduced-motion` respeitado.
7. Funcionar em Web, Electron e Android (Capacitor), incluindo safe areas e mobile drawers.

## 3. Não-objetivos

- Não alterar Firebase/Firestore, regras, worker, WebRTC/P2P, Electron main ou código nativo Android.
- Não reescrever lógica de estado, stores Zustand ou fluxos de negócio.
- Não adicionar tema claro.
- Não repensar a navegação (mantém-se rail + sidebar + chat).
- Não traduzir a interface para outras línguas.
- Não substituir o sistema de CSS existente por Tailwind de ponta a ponta.

## 4. Anti-objetivos (o que contaria como falha)

- Parecer um template de landing page colado dentro de um chat.
- Excesso de animação que distrai, atrasa a leitura ou cansa em uso prolongado.
- WebGL a consumir bateria/CPU durante o chat.
- Componentes Spell UI inconsistentes entre ecrãs.
- Perder estados, atalhos, labels de acessibilidade ou comportamentos existentes.
- Regressões em mobile/Electron/Android.

## 5. Restrições

- **Stack:** React 18, TypeScript `strict` com `noUnusedLocals`/`noUnusedParameters`, Vite 6.
- **CSS atual:** 2073 linhas de CSS por classes semânticas (`.shell`, `.serverRail`, `.chatHeader`, `.composer`, …), sem Tailwind.
- **Multi-plataforma:** web + Electron + Android Capacitor; PiP e safe areas existentes.
- **Backend intocado.**
- **Assets:** apenas próprios/SVG; sem imagens licenciadas.
- **Node local:** v26; projeto exige ≥20.

## 6. Abordagens consideradas

1. **Aurora Glass (escolhida)** — dark quase preto, aurora violeta/azul animada, painéis de vidro, shimmer e transições suaves. Premium tipo Linear/Raycast, com magia. Legível em uso prolongado.
2. **Neon Arcade (descartada)** — magenta/ciano saturados, glow, badges, marquee, tilt. Energético, mas cansa e arrisca parecer "adolescente".
3. **Minimal Ink (descartada)** — monocromático, tipografia editorial, animação discreta. Sofisticado, mas desperdiça a linguagem do Spell UI e fica mais perto de uma app de notas.

Escolhida a 1 pelo equilíbrio entre identidade, modernidade e conforto de uso diário.

## 7. Decisões fechadas com o utilizador

- Direção visual: **Aurora Glass**.
- Estrutura: **modernizar a moldura** mantendo rail + canais + chat.
- Marca: **Lume + novo logo**, aprovados. Tagline "Conversas que brilham".
- Tema: **apenas escuro**.
- **Cor de destaque:** o seletor existente mantém-se, com **presets Aurora** (violeta, ciano, magenta, âmbar). O gradiente/glow da marca fica fixo; a cor escolhida controla botões, foco, estados ativos e badges.
- **Rebrand nas plataformas:** edits mínimos em Electron (`electron/main.cjs`), portapp (`portapp/package.json`), Android (`strings.xml`) e Capacitor (`appName`), mais export de rasters novos dos ícones. Sem tocar em lógica nativa.
- **Verificação autenticada:** serão criadas 2 contas de teste descartáveis no Firebase + servidor/canal/DM, com instruções de limpeza no fim.
- **Mobile:** mantém o comportamento atual (rail inferior + drawer da sidebar, breakpoint ~700 px, membros escondidos em 900–1199 px). Não se inventa navegação nova.

## 8. Design

### 8.1 Marca

- **Nome:** **Lume** (aprovado; luz/brilho em português, curto e memorável).
- **Logo:** spark de quatro pontas dentro de um orbe com gradiente violeta→ciano, em SVG (nítido em qualquer tamanho, sem peso de imagem). Versão ícone e versão wordmark.
- **Wordmark:** "Lume" em Space Grotesk, com `ShimmerText` nos contextos de destaque (login, estado vazio, "Conectando…").
- **Tagline:** "Conversas que brilham".
- **`index.html`:** title "Lume", `theme-color` `#08080c`, favicon SVG novo, descrição.
- **Escopo da marca:** atualizar tudo o que é visível (título, login, onboarding, toasts, README). Nome do pacote/repo pode ficar como está, salvo decisão do builder.

### 8.2 Tokens de design

**Cores (proposta; o builder pode afinar):**

| Token | Valor | Uso |
|---|---|---|
| `--ink-0` | `#07070b` | fundo exterior |
| `--ink-1` | `#0b0b12` | fundo do frame |
| `--surface` | `rgba(20, 20, 32, 0.72)` | painéis de vidro |
| `--surface-strong` | `rgba(26, 26, 42, 0.9)` | modais/popovers |
| `--line` | `rgba(255, 255, 255, 0.08)` | bordas |
| `--text` | `#e8eaf6` | texto principal |
| `--muted` | `#9aa0b8` | texto secundário |
| `--violet` | `#8b5cf6` | acento primário |
| `--cyan` | `#22d3ee` | acento secundário |
| `--magenta` | `#e879f9` | brilho/realce |
| `--success` | `#34d399` | online |
| `--warning` | `#fbbf24` | idle |
| `--danger` | `#fb7185` | dnd/erro |

- **Gradiente de acento:** `linear-gradient(135deg, #8b5cf6, #22d3ee)` — fixo, usado na marca/ambiente.
- **Cor de destaque do utilizador:** continua a existir (`localStorage: chat-accent` → `--accent`). Presets novos: violeta `#8b5cf6`, ciano `#22d3ee`, magenta `#e879f9`, âmbar `#fbbf24` (afinar para contraste AA). Controla botões primários, foco, item ativo e badges; o gradiente/aurora da marca não muda. Migração: valores antigos (`#5865f2`, `#23a559`, `#eb459e`, `#f0a020`) são mapeados para o preset mais próximo na primeira leitura; o utilizador pode voltar a escolher.
- **Aurora ambiente:** manchas radiais violeta/ciano com `filter: blur(80px)` e opacidade baixa, animação lenta (CSS), fixa atrás do frame. Não usar WebGL no fundo do app.
- **Tipografia:** `Inter Variable` para UI; `Space Grotesk Variable` para display/marca. Bundled via `@fontsource-variable/*` (funciona offline no Electron).
- **Raios:** 10 / 14 / 18 / 24 px. Botões e inputs 12–14; painéis 20–24.
- **Sombras:** `0 24px 80px rgba(0,0,0,.55)` para o frame; `0 12px 32px rgba(0,0,0,.35)` para modais; glow `0 0 32px rgba(139,92,246,.25)` em foco/ativo.
- **Blur:** `backdrop-filter: blur(18px)` nos painéis; `blur(28px)` em modais.
- **Bordas:** 1px `--line`; destaque interno `inset 0 1px 0 rgba(255,255,255,.06)`.

### 8.3 Moldura e layout

**Desktop:**
- Fundo ambiente aurora + leve grain/noise (CSS/SVG, opcional).
- App dentro de um **frame** com inset 12px, `border-radius: 24px`, borda e sombra; todas as colunas dentro do frame.
- **Server rail (76px):** flutuante, ícones 48px em squircle (14px), separador subtil; ativo com pill vertical à esquerda e gradiente; hover eleva 1px e ganha glow.
- **Sidebar (264px):** vidro; sem bordas duras entre secções; labels uppercase 11px com tracking; itens 38px com raio 10; ativo com gradiente ténue e barra à esquerda.
- **Chat:** header 64px sem sombra dura; mensagens com mais respiro (gap 14px), hover com fundo suave; composer **pill flutuante** com vidro, borda que acende no focus e glow violeta.
- **Members (240px):** cartões com hover, avatares com anel de presença.
- **Voice:** palco escuro com glow de fundo; tiles com raio 18; controlos em pill flutuante.
- **Modais:** vidro, raio 20, backdrop blur + escurecimento, entrada scale/fade.

**Mobile:**
- Frame full-bleed (sem inset). Mantém-se o comportamento atual: rail inferior fixo + drawer da sidebar com backdrop; breakpoint de mobile em ~700 px.
- Safe areas Capacitor respeitadas (`env(safe-area-inset-*)`).
- Composer fixo com padding inferior seguro; teclado não cobre o input.
- Header compacto com o mesmo menu atual.

**Electron:** mesmo layout; fontes locais; sem dependência de rede.

### 8.4 Spell UI — mapa de uso

Componentes copiados para `src/components/spellui/` (código local, ajustado a Vite/React 18, com atribuição), não importados de runtime externo.

| Componente | Onde | Notas |
|---|---|---|
| **AnimatedGradient** | Fundo do login/onboarding | WebGL, baixa intensidade, lazy, fallback CSS; pausa em `prefers-reduced-motion` e ecrãs pequenos |
| **LightRays** | Estado vazio inicial (opcional) | Usar no máximo um WebGL por ecrã; se pesado, cortar |
| **ShimmerText** | Marca, "Conectando…" | Destaque, não em texto corrido |
| **BlurReveal** | H1 do login/onboarding, estado vazio, boas-vindas de DM | Entrada uma vez por montagem |
| **WordsStagger** | Título do onboarding (opcional) | Substituível por BlurReveal para reduzir variedade |
| **RichButton** | CTA primário (Entrar, Criar servidor) | Variantes primary/ghost/danger |
| **FlowButton** | "Continuar com Google" e CTAs secundários | Borda animada no hover |
| **LabelInput** | Inputs de email/password e onboarding | Floating label, toggle de password; mantém `value`/`onChange` |
| **AnimatedCheckbox** | Toasts/settings (ex.: notificações) | Spring + strike-through |
| **Badge** | Contadores de não lidas, menções, pills ONLINE/OFFLINE | Variantes de cor |
| **Kbd** | Dica do composer (Enter / Shift+Enter), pesquisa (Esc) | Ajuda discreta |
| **Spinner / BarsSpinner** | Loading da app, ligação de voz | Um estilo por contexto |
| **FallbackAvatar** | Fallback do `Avatar` quando não há foto | Iniciais sobre gradiente determinístico |
| **TiltCard** | Modal de perfil | Tilt + spotlight subtis; desligado em touch/reduced motion |
| **Marquee** | Rodapé do login com 3–4 features (opcional) | Só se não competir com o formulário |

**Não usar:** Chart, Perspective Book, Tweet, Spotify Card, Logos Carousel, QR Code, Special Text, Highlighted Text, Slide Up Text, Text Marquee, Signature, Randomized Text, Gradient Wave Text, Copy Button, Pop Button, Color Selector, Exploding Input, Light Rays se o custo não se justificar.

### 8.5 Sistema de movimento

- **Princípios:** rápido, funcional, nunca bloquear input; menos é mais.
- **Tokens:** 120 ms (hover), 200 ms (transições de UI), 320 ms (modais), 500–800 ms (entradas de marca); easing `cubic-bezier(.2,.8,.2,1)`.
- **Transições:** troca de canal/DM com fade + 8px slide; sidebar ativa com layout animation; modais scale .98→1 + fade.
- **Mensagens:** apenas mensagens **novas** entram com fade/slide 180 ms (não reanimar histórico); reações com pop curto.
- **Ambiente:** aurora CSS muito lenta (20–40 s); pausa com `document.hidden`.
- **Reduced motion:** desligar transform/scale/WebGL; manter no máximo fades curtos; `prefers-reduced-motion` via media query/JS.
- **Sem** parallax, sem animação no scroll do histórico, sem loops chamativos no chat.

### 8.6 Ecrãs no âmbito

1. **Auth (login/cadastro)** — fundo AnimatedGradient, card de vidro, logo, ShimmerText, BlurReveal, LabelInput, RichButton/FlowButton, Kbd, erro inline.
2. **Onboarding (username/display)** — mesmo sistema, BlurReveal, inputs e CTA.
3. **Shell** — frame, rail, sidebar, fundo ambiente, indicadores.
4. **Chat de canal** — header, pesquisa, mensagens, reações, composer, pinned drawer, typing.
5. **DM** — igual ao chat + boas-vindas com avatar/BlurReveal + chamadas.
6. **Voice room e mini-player** — palco, tiles, controlos, PiP.
7. **Perfil** — TiltCard, capa com gradiente, presença.
8. **Modais** — criar servidor/canal, settings, convites, confirmações.
9. **Pickers** — emoji, GIF, anexos, gravação de voz.
10. **Notificações/toasts/erros** — consistentes com o sistema.
11. **Loading/empty states** — Spinner/BarsSpinner, BlurReveal, LightRays opcional.

### 8.7 Acessibilidade

- Contraste AA em texto e ícones; testar com ferramenta.
- `:focus-visible` com anel violeta de 2px + offset; nunca remover foco sem substituto.
- Manter `aria-label`, `role`, `aria-live` existentes; estados nunca só por cor (dot + label).
- Alvos de toque ≥40px em mobile.
- Navegação por teclado preservada (menus, modais, pickers, composer).
- Texto decorativo (marquee, shimmer) não essencial para compreender.
- `prefers-reduced-motion` respeitado em CSS e componentes Spell.

### 8.8 Responsivo e plataformas

- **Breakpoints:** ≥1200 desktop completo; 900–1199 apenas os membros são escondidos (como hoje); <700 mobile com rail inferior + drawer da sidebar (como hoje). Não se adiciona colapso de sidebar nem nova navegação.
- **Electron:** fontes locais, sem requests externos; frame funciona em janelas pequenas.
- **Android:** safe areas, altura do teclado, PiP; evitar WebGL no ecrã de chat.
- **Performance:** lazy-load do fundo WebGL; sem blur pesado em listas grandes; `content-visibility` se necessário.

## 9. Integração técnica

1. **Tooling**
   - Adicionar Tailwind CSS (v4) com `@tailwindcss/vite`, `motion`, `clsx`, `tailwind-merge`, `@fontsource-variable/inter`, `@fontsource-variable/space-grotesk`.
   - Inicializar shadcn (Vite + TS, alias `@/*`), criar `components.json` com o registry `@spell` e instalar os componentes escolhidos via CLI; copiar/ajustar para `src/components/spellui/`.
   - Configurar alias em `vite.config.ts` e `tsconfig.app.json`.
   - Import de `index.css` (Tailwind) antes de `styles.css`; garantir que o preflight não parte o CSS legado (ajustar ordem/resets).

2. **Tema**
   - Substituir variáveis Discord em `styles.css` pelos tokens Aurora Glass.
   - Adicionar secção de fundo ambiente/frame; atualizar raios, sombras, fontes e foco.
   - Manter nomes de classes existentes; adicionar classes novas só onde a moldura muda.

3. **Marca (web + plataformas)**
   - `src/components/brand/Logo.tsx` (SVG ícone/wordmark) e favicon SVG.
   - Atualizar `index.html`, login/onboarding, README e textos visíveis.
   - Rasters novos a partir do SVG para: `public/brand-logo.png`, tray/notificações do Electron, mipmaps Android e ícone do portapp. Manter o ficheiro antigo até todos os consumidores migrarem.
   - Edits mínimos de branding, sem tocar em lógica:
     - `electron/main.cjs` (window title, tray labels/tooltips)
     - `portapp/package.json` (`productName`, `description`)
     - `android/app/src/main/res/values/strings.xml` (`app_name`, `title_activity_main`)
     - `capacitor.config.ts` (`appName`)
   - Rebuild/QA de Electron e Android passa a fazer parte da verificação.

4. **Cor de destaque**
   - Atualizar o seletor em `src/ui/App.tsx` para os 4 presets Aurora e migrar valores antigos de `localStorage`.
   - Separar `--accent` (utilizador) de `--brand-gradient`/`--glow` (fixos).
   - Rever todos os consumidores de `--accent` para garantir contraste AA com cada preset.

4. **Componentes**
   - Copiar os componentes Spell UI necessários para `src/components/spellui/`.
   - Adaptar: remover dependências Next/RSC, usar `motion/react`, respeitar reduced motion.
   - Substituir gradualmente: botões, inputs, badges, spinners, avatar fallback, perfil.

5. **Animação**
   - `src/ui/motion.ts` com variantes partilhadas (fade/slide/scale) e helper de reduced motion.
   - Aplicar em auth, transições de painel, mensagens novas, modais.

6. **Intocado**
   - `src/lib/*`, `src/store/*`, Firebase, worker, código nativo (lógica), lógica de mensagens/chamadas.

## 10. O que fica à decisão do builder

- Valores exatos de cor/intensidade do glow e blur.
- Par tipográfico final (Inter + Space Grotesk é a proposta).
- Quantos componentes Spell sobrevivem ao polimento (pode cortar Marquee, WordsStagger, LightRays).
- Geometria final do logo/spark.
- Ferramenta de export de rasters (ex.: `sharp` como devDependency) e lista exata de tamanhos.
- Atualizar ou não nome do pacote/repo (só metadados; não é requisito da marca visível).

## 11. Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Preflight do Tailwind quebra estilos existentes | Ordem de imports, resets explícitos, teste visual de todas as telas |
| WebGL pesa em mobile/bateria | Só no auth/estado vazio, lazy, baixa resolução, pausa, fallback CSS |
| Animar histórico de mensagens | Animar apenas itens novos; evitar re-render animado |
| Componentes Spell exigirem Next/RSC ou deps extra | Copiar/adaptar código; instalar apenas o necessário |
| Bundle maior | Tree-shake, lazy-load do WebGL e de componentes pesados |
| Telas autenticadas sem credenciais de teste | Criar 2 contas descartáveis + servidor/canal/DM; apagar no fim com instruções |
| TypeScript strict (unused) | Rodar `npm run build` cedo e com frequência |
| Electron/Android | Build de produção; safe areas; testar com `vite preview`; QA dos rasters/strings |
| Migração de `chat-accent` | Mapa explícito antigo→novo e teste com cada preset |

## 12. Verificação

- `npm run build` sem erros.
- `npm run dev` + screenshots em 1440, 834 e 390 px (login, onboarding, shell, chat, DM, voz, perfil, modais) com as 2 contas de teste.
- Checklist manual: login, criar conta/onboarding, criar servidor/canal, enviar mensagem, reação, DM, chamada de voz (UI), perfil, modais, pickers, mobile drawers.
- Testar os 4 presets de cor e a migração de `chat-accent`.
- Rebuild Electron e Android; verificar strings/título/ícones novos.
- Verificação de contraste AA e foco por teclado.
- Emulação de `prefers-reduced-motion`.
- Sem erros de console; sem requests externos no Electron.
- Sanidade de tamanho de bundle.
- Limpeza: apagar as 2 contas de teste, servidor/canal e DM criados (documentar passos).

## 13. Ordem de implementação

1. Tooling (Tailwind, shadcn, alias, fontes, motion).
2. Tokens, tema global, fundo ambiente, frame.
3. Marca (logo, favicon, textos) + auth/onboarding.
4. Rail, sidebar, shell, header.
5. Chat/DM, mensagens, composer, badges.
6. Voice, perfil, modais, pickers, toasts.
7. Polimento de movimento e microinterações.
8. Passagem de acessibilidade e performance.
9. Build, screenshots e verificação final.
