// Fonction Netlify : morceau en cours + émission en cours et suivante
// Appel : /.netlify/functions/encours?channel=32
// Source : le bloc "Conducteur Radio" du site RTBF (un numéro de bloc par radio)

const WIDGETS = { 32: 24516 }; // 32 = Tipik → bloc 24516
const API = 'https://bff-service.rtbf.be/oaos/v1.6/widgets/';

const show = s => s ? {
  title: s.title || '',
  start: s.scheduledAt ? new Date(s.scheduledAt).toISOString() : '',
  end: s.scheduledAt ? new Date(new Date(s.scheduledAt).getTime() + (s.duration || 0) * 1000).toISOString() : '',
  hosts: (s.credits || []).filter(c => c.role?.key === 'ANIMATOR').map(c => c.fullName)
} : null;

export function simplify(json) {
  const c = json.data?.content || {};
  const t = c.live?.track;
  return {
    track: t ? {
      title: t.title || '',
      artist: t.performer || '',
      start: t.dateTime ? new Date(t.dateTime).toISOString() : '',
      durationMs: t.duration || 0, // durée en millisecondes
      cover: t.albumCover?.cover?.m || t.albumCover?.cover?.s || ''
    } : null,
    show: show(c.live?.show),
    next: show(c.next)
  };
}

export default async (req) => {
  const url = new URL(req.url);
  const channel = (url.searchParams.get('channel') || '32').replace(/\D/g, '');
  const widget = WIDGETS[channel];
  const headers = { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' };
  if (!widget) return new Response(JSON.stringify({ error: 'Radio inconnue : ' + channel }), { status: 404, headers });

  try {
    const r = await fetch(API + widget + '?_=' + Date.now(), { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('RTBF a répondu ' + r.status);
    return new Response(JSON.stringify(simplify(await r.json())), {
      headers: { ...headers, 'cache-control': 'public, max-age=20' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err.message || err) }), { status: 502, headers });
  }
};
