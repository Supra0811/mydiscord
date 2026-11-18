import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';

export interface GiphyGif { id: string; title: string; url: string; preview: string; analytics?: { onload?: { url?: string }; onclick?: { url?: string }; onsent?: { url?: string } } }

type GiphyResponse = { data?: Array<{ id: string; title?: string; images?: { original?: { url?: string }; fixed_width_small?: { url?: string } }; analytics?: GiphyGif['analytics'] }>; meta?: { status?: number; msg?: string } };

function registerGiphyAction(url?: string, customerId?: string) {
  if (!url) return;
  const endpoint = new URL(url);
  endpoint.searchParams.set('ts', String(Date.now()));
  if (customerId) endpoint.searchParams.set('customer_id', customerId);
  void fetch(endpoint, { mode: 'no-cors', keepalive: true }).catch(() => undefined);
}

export function GifPicker({ user, onSelect }: { user: User; onSelect: (gif: GiphyGif) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [gifs, setGifs] = useState<GiphyGif[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          setLoading(true);
          setError('');
          const apiKey = import.meta.env.VITE_GIPHY_API_KEY as string | undefined;
          if (!apiKey) throw new Error('Configure VITE_GIPHY_API_KEY para buscar GIFs.');
          const endpoint = new URL(`https://api.giphy.com/v1/gifs/${term.trim() ? 'search' : 'trending'}`);
          endpoint.searchParams.set('api_key', apiKey);
          endpoint.searchParams.set('limit', '24');
          endpoint.searchParams.set('rating', 'g');
          endpoint.searchParams.set('bundle', 'messaging_non_clips');
          if (term.trim()) {
            endpoint.searchParams.set('q', term.trim().slice(0, 50));
            endpoint.searchParams.set('lang', 'pt');
          }
          const response = await fetch(endpoint, { signal: controller.signal });
          const data = await response.json() as GiphyResponse;
          if (!response.ok) throw new Error(data.meta?.msg || 'Não foi possível buscar GIFs no GIPHY.');
          const results = (data.data || []).flatMap(item => {
            const url = item.images?.original?.url;
            const preview = item.images?.fixed_width_small?.url || url;
            return url && preview ? [{ id: item.id, title: item.title || 'GIF', url, preview, analytics: item.analytics }] : [];
          });
          setGifs(results);
        } catch (cause) {
          if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Falha ao buscar GIFs.');
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      })();
    }, term ? 300 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, term, user]);

  const choose = async (gif: GiphyGif) => {
    try { setSending(true); setError(''); await onSelect(gif); registerGiphyAction(gif.analytics?.onsent?.url, user.uid); setOpen(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível enviar o GIF.'); }
    finally { setSending(false); }
  };

  return <div className="gifPicker">
    <button type="button" className="gifButton" aria-label="Buscar GIF" title="GIF" onClick={() => setOpen(value => !value)}>GIF</button>
    {open && <section className="gifPanel" aria-label="Selecionar GIF">
      <input autoFocus value={term} onChange={event => setTerm(event.target.value)} placeholder="Buscar GIFs no GIPHY" aria-label="Buscar GIFs"/>
      {error && <div className="formError">{error}</div>}
      {loading ? <p className="muted">Buscando…</p> : <div className="gifResults">{gifs.map(gif => <button type="button" key={gif.id} disabled={sending} title={gif.title} onClick={() => void choose(gif)}><img src={gif.preview} alt={gif.title} loading="lazy" onLoad={() => registerGiphyAction(gif.analytics?.onload?.url, user.uid)}/></button>)}</div>}
      <small>Powered by GIPHY</small>
    </section>}
  </div>;
}
