// Guest demo: everything lives in browser memory. Nothing reaches the server or database.
export const DEMO = { user: 'Ride Safe', pass: 'Use Protection' };
export const isDemo = () => sessionStorage.getItem('demo') === '1';
export const startDemo = () => sessionStorage.setItem('demo', '1');

const svg = s => 'data:image/svg+xml,' + encodeURIComponent(s);
const face = (e, c) => svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="${c}"/><text x="40" y="54" font-size="40" text-anchor="middle">${e}</text></svg>`);
const scene = (a, b, t) => svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="400" fill="url(#g)"/><text x="300" y="220" font-size="56" fill="#fff" text-anchor="middle">${t}</text></svg>`);

const me = { id: 1, name: 'Ride Safe', username: 'ride_safe', bio: 'Demo account. Just looking around!', avatar: face('🏍️', '#10b981') };
const people = [{ id: 2, name: 'Riya Sen', username: 'riya', avatar: face('🌸', '#c2334d'), following: true },
  { id: 3, name: 'Arjun Das', username: 'arjun', avatar: face('🎸', '#1f6fff'), following: false }];
const user = id => [me, ...people].find(u => u.id === id);
let n = 100;
let posts = [
  { id: 'd1', uid: 2, body: 'Sunset from the ghat 🌅 #travel #evening', image: scene('#ff7a59', '#5b2a86', 'Sunset'), likers: [3], comments: [{ id: 1, uid: 3, body: 'Darun!' }] },
  { id: 'd2', uid: 3, body: 'New song tonight 🎶 #music', image: scene('#1f6fff', '#0b0d12', 'Midnight Echoes'), likers: [2], comments: [] },
  { id: 'd3', uid: 1, body: 'Always wear a helmet! #safety', image: null, likers: [2, 3], comments: [{ id: 2, uid: 2, body: 'Ekdom thik 👍' }] }];
let stories = [{ id: 11, uid: 2, image: scene('#c2334d', '#2b1055', 'Good morning') }, { id: 12, uid: 3, image: scene('#0f9b8e', '#0b0d12', 'Studio time') }];
let blocked = [];
let chats = { 2: [{ id: 21, body: 'Hi! Orbit-e welcome 👋', mine: false }, { id: 22, body: 'Thanks! Bhalo lagche', mine: true }], 3: [{ id: 31, body: 'Amar notun gaan shunecho?', mine: false }] };
const who = x => ({ ...x, name: user(x.uid).name, username: user(x.uid).username, avatar: user(x.uid).avatar });
const view = p => ({ ...who(p), likes: p.likers.length, comments: p.comments.map(who) });
const hidden = id => blocked.includes(id);

export async function demoApi(url, body, method) {
  const [path, query] = url.split('?'), [, a, id, b] = path.split('/'), num = Number(id);
  const get = k => body instanceof FormData ? body.get(k) : body?.[k];
  const file = k => get(k)?.size ? URL.createObjectURL(get(k)) : null;
  if (a === 'logout') sessionStorage.removeItem('demo');
  if (a === 'me') return { ...me };
  if (a === 'feed') {
    const list = posts.filter(p => !hidden(p.uid)).map(view);
    return { posts: list, stories: stories.filter(s => !hidden(s.uid)).map(who),
      tags: [...new Set(list.flatMap(p => p.body.match(/#[\p{L}\p{M}\p{N}_]+/gu) || []))] };
  }
  if (a === 'users' && !id) {
    const q = new URLSearchParams(query).get('q')?.toLowerCase() || '';
    return people.filter(u => !hidden(u.id) && (u.name + u.username).toLowerCase().includes(q)).map(u => ({ ...u }));
  }
  if (a === 'blocks') return people.filter(u => hidden(u.id));
  if (a === 'users') {
    const u = user(num);
    if (b === 'follow') u.following = !u.following;
    if (b === 'block') blocked.push(num);
    if (b === 'unblock') blocked = blocked.filter(x => x !== num);
    if (b === 'nickname') u.name = get('nick') || u.name;
  }
  if (a === 'profile') { Object.assign(me, { name: get('name'), username: get('username'), bio: get('bio') || '' }); me.avatar = file('image') || me.avatar; }
  if (a === 'stories' && method === 'POST') stories.unshift({ id: ++n, uid: 1, image: file('image') });
  if (a === 'stories' && method === 'DELETE') stories = stories.filter(s => s.id !== num);
  if (a === 'posts') {
    const p = posts.find(x => x.id === id);
    if (!id) posts.unshift({ id: 'd' + ++n, uid: 1, body: get('body') || '', image: file('image'), likers: [], comments: [] });
    else if (!p) throw new Error('Not found');
    else if (b === 'like') p.likers = p.likers.includes(1) ? p.likers.filter(x => x !== 1) : [...p.likers, 1];
    else if (b === 'likes') return p.likers.map(x => ({ uid: x, ...user(x) }));
    else if (b === 'comments') p.comments.push({ id: ++n, uid: 1, body: get('body') });
    else if (method === 'PATCH') p.body = get('body');
    else if (method === 'DELETE') posts = posts.filter(x => x !== p);
    else return view(p);
  }
  if (a === 'comments') for (const p of posts) {
    const c = p.comments.find(x => x.id === num && x.uid === 1);
    if (c && method === 'PATCH') c.body = get('body');
    if (c && method === 'DELETE') p.comments = p.comments.filter(x => x !== c);
  }
  if (a === 'chat') {
    const list = (chats[num] ||= []);
    if (method === 'GET') return list.map(m => ({ ...m }));
    list.push({ id: ++n, body: get('body'), reply: get('reply'), mine: true });
  }
  if (a === 'messages') for (const k in chats) {
    const m = chats[k].find(x => x.id === num && x.mine);
    if (m && method === 'PATCH') Object.assign(m, { body: get('body'), edited: 1 });
    if (m && method === 'DELETE') chats[k] = chats[k].filter(x => x !== m);
  }
  return { ok: true };
}
