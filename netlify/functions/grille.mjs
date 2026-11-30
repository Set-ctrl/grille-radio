// Fonction Netlify : va chercher la grille RTBF d'une radio pour une journée
// Appel : /.netlify/functions/grille?channel=32&date=2026-11-27
// channel 32 = Tipik. La journée radio va de 05h00 à 04h59 le lendemain (heure de Bruxelles).

const API = 'https://bff-service.rtbf.be/oaos/v1.6/schedulings';

// Décalage de Bruxelles par rapport à l'heure universelle (+1 en hiver, +2 en été)
function brusselsOffsetHours(date) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Brussels', timeZoneName: 'shortOffset' })
    .formatToParts(date).find(p => p.type === 'timeZoneName').value; // "GMT+1"
  return parseInt(name.replace('GMT', '') || '0', 10);
}

function todayBrussels() {
  const now = new Date();
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(now); // 2026-11-27
  const hour = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', hour: '2-digit', hourCycle: 'h23' }).format(now);
  // Avant 5h du matin, on est encore dans la journée radio de la veille
  if (hour < 5) {
    const d = new Date(p + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  return p;
}

export function simplify(json) {
  return (json.data || []).map(e => {
    const start = new Date(e.scheduledAt);
    const end = new Date(start.getTime() + (e.duration || 0) * 1000);
    const prog = e.mediaProgram || {};
    const hosts = (e.credits || []).filter(c => c.role?.key === 'ANIMATOR').map(c => c.fullName);
    return {
      title: prog.name || e.title,
      start: start.toISOString(),
      end: end.toISOString(),
      hosts: hosts.length ? hosts : (prog.animator ? prog.animator.split(',').map(s => s.trim()) : []),
      hook: e.hook || '',
      description: (e.description || '').trim(),
      image: prog.image?.cover?.s || e.image?.illustration?.s || e.channel?.illustration?.s || '',
      link: e.deepLink || '',
      stream: e.channel?.streamUrl?.mp3 || ''
    };
  }).sort((a, b) => a.start.localeCompare(b.start));
}

export default async (req) => {
  const url = new URL(req.url);
  const channel = (url.searchParams.get('channel') || '32').replace(/\D/g, '');
  let date = url.searchParams.get('date') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = todayBrussels();

  const noon = new Date(date + 'T12:00:00Z');
  const off = brusselsOffsetHours(noon);
  const after = new Date(Date.UTC(noon.getUTCFullYear(), noon.getUTCMonth(), noon.getUTCDate(), 5 - off));
  const before = new Date(after.getTime() + 24 * 3600 * 1000 - 1);

  const q = new URLSearchParams({
    scheduledAfter: after.toISOString(),
    scheduledBefore: before.toISOString(),
    channelIds: channel,
    _limit: '500',
    platform: 'WEB'
  });

  try {
    const r = await fetch(API + '?' + q, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('RTBF a répondu ' + r.status);
    const items = simplify(await r.json());
    return new Response(JSON.stringify({ date, channel, items }), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'public, max-age=300',
        'access-control-allow-origin': '*'
      }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err.message || err) }), {
      status: 502,
      headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' }
    });
  }
};
