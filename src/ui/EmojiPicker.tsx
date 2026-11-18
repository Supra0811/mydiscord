import { useEffect, useRef, useState } from 'react';
import { Smile, SmilePlus } from 'lucide-react';

const EMOJI_LIST: Array<{ emoji: string; keywords: string }> = [
  { emoji: '😀', keywords: 'sorriso feliz alegre' },
  { emoji: '😂', keywords: 'rir gargalhada lol' },
  { emoji: '🤣', keywords: 'rir muito' },
  { emoji: '😊', keywords: 'corado simpatico' },
  { emoji: '😍', keywords: 'apaixonado coracao olhos' },
  { emoji: '🥰', keywords: 'carinho amor coracoes' },
  { emoji: '😎', keywords: 'oculos fixe estilo' },
  { emoji: '🤔', keywords: 'pensar duvida' },
  { emoji: '😮', keywords: 'surpresa uau' },
  { emoji: '😢', keywords: 'triste chorar lagrima' },
  { emoji: '😭', keywords: 'chorar muito' },
  { emoji: '😡', keywords: 'raiva bravo zangado' },
  { emoji: '🤯', keywords: 'mente explodir chocado' },
  { emoji: '🥳', keywords: 'festa parabens comemorar' },
  { emoji: '😴', keywords: 'sono dormir cansado' },
  { emoji: '🫡', keywords: 'continencia respeito' },
  { emoji: '👍', keywords: 'like joinha sim positivo' },
  { emoji: '👎', keywords: 'dislike nao negativo' },
  { emoji: '👏', keywords: 'palmas parabens' },
  { emoji: '🙌', keywords: 'maos celebrar' },
  { emoji: '🤝', keywords: 'acordo aperto maos' },
  { emoji: '🙏', keywords: 'obrigado por favor' },
  { emoji: '💪', keywords: 'forca treino' },
  { emoji: '👀', keywords: 'olhos ver olhar' },
  { emoji: '❤️', keywords: 'coracao amor vermelho' },
  { emoji: '💜', keywords: 'coracao roxo' },
  { emoji: '🔥', keywords: 'fogo quente top' },
  { emoji: '✨', keywords: 'brilho estrelas' },
  { emoji: '🎉', keywords: 'confete festa' },
  { emoji: '💯', keywords: 'cem perfeito' },
  { emoji: '✅', keywords: 'certo check concluido' },
  { emoji: '❌', keywords: 'errado x cancelar' },
  { emoji: '⚡', keywords: 'raio rapido energia' },
  { emoji: '🎮', keywords: 'jogo gaming comando' },
  { emoji: '🎧', keywords: 'musica fones audio' },
  { emoji: '🚀', keywords: 'foguete lancar' },
];

export function EmojiPicker({
  mode = 'composer',
  onSelect,
}: {
  mode?: 'composer' | 'reaction';
  onSelect: (emoji: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const term = search.trim().toLowerCase();
  const filtered = term
    ? EMOJI_LIST.filter(item => item.keywords.includes(term) || item.emoji === term)
    : EMOJI_LIST;

  return (
    <div className="emojiPicker" ref={containerRef}>
      <button
        type="button"
        className={mode === 'reaction' ? 'msgActionBtn' : undefined}
        title={mode === 'reaction' ? 'Adicionar reação' : 'Emojis'}
        aria-label={mode === 'reaction' ? 'Adicionar reação' : 'Abrir seletor de emojis'}
        onClick={() => setOpen(v => !v)}
      >
        {mode === 'reaction' ? <SmilePlus size={16} /> : <Smile />}
      </button>

      {open && (
        <section
          className={`emojiPanel ${mode === 'reaction' ? 'reactionPanel' : ''}`}
          aria-label="Selecionar emoji"
        >
          <input
            autoFocus
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filtrar emoji…"
            aria-label="Filtrar emoji"
          />
          <div className="emojiGrid">
            {filtered.map(item => (
              <button
                key={item.emoji}
                type="button"
                onClick={() => {
                  onSelect(item.emoji);
                  setOpen(false);
                  setSearch('');
                }}
              >
                {item.emoji}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}