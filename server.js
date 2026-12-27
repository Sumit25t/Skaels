import express from 'express';
import helmet from 'helmet';
import cookies from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import sharp from 'sharp';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { one, all, run } from './db.js';
import { auth, requireAuth } from './auth.js';

const env = process.env;
if (!env.JWT_SECRET || env.JWT_SECRET.length < 32 || env.MSG_KEY?.length !== 64) throw new Error('Set strong JWT_SECRET and MSG_KEY');
fs.mkdirSync('uploads', { recursive: true });
const app = express();
app.set('trust proxy', Number(env.TRUST_PROXY || 0));
app.use(helmet({
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  contentSecurityPolicy: { directives: {
    scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client'],
    frameSrc: ['https://accounts.google.com/gsi/'],
    connectSrc: ["'self'", 'https://accounts.google.com/gsi/'],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style', 'https://fonts.googleapis.com'],
  } },
}));
app.use(rateLimit({ windowMs: 15 * 60e3, limit: 6000 })); // per IP flood guard
app.use(express.json({ limit: '20kb' }), cookies());
// CSRF guard: other sites cannot send this custom header
app.use((req, res, next) => req.method === 'GET' || req.get('X-App') === '1' ? next() : res.status(403).json({ error: 'Forbidden' }));
app.use('/api', auth);
app.use(['/api', '/uploads'], requireAuth); // deny by default
const perUser = (windowMs, limit, skip) => rateLimit({ windowMs, limit, skip, keyGenerator: req => 'u' + req.user.id,
  message: { error: 'Slow down and try again shortly' } });
app.use('/api', perUser(15 * 60e3, 2000), perUser(60e3, 40, req => req.method === 'GET'));
app.use('/uploads', express.static('uploads', { index: false }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2e6, files: 1 } });
async function saveImage(file) {
  if (!file) return null;
  const name = crypto.randomUUID() + '.webp';
  await sharp(file.buffer).rotate().resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).webp().toFile('uploads/' + name);
  return '/uploads/' + name;
}
const text = (v, max) => String(v || '').trim().slice(0, max);
const blocked = (a, b) => !!one('SELECT 1 FROM blocks WHERE (a=? AND b=?) OR (a=? AND b=?)', a, b, b, a);
const notBlocked = `uid NOT IN (SELECT b FROM blocks WHERE a=@me UNION SELECT a FROM blocks WHERE b=@me)`;
const visiblePost = req => {
  const p = one('SELECT * FROM posts WHERE id=?', req.params.id);
  return p && !blocked(req.user.id, p.uid) ? p : null;
};

app.get('/api/me', (req, res) => res.json(req.user));
app.post('/api/logout', (req, res) => { run('UPDATE users SET ver=ver+1 WHERE id=?', req.user.id); res.clearCookie('sid').json({ ok: true }); });
app.post('/api/profile', upload.single('image'), async (req, res) => {
  const name = text(req.body.name, 40), username = text(req.body.username, 20).toLowerCase(), bio = text(req.body.bio, 160);
  if (!name || !/^[a-z0-9_.]{3,20}$/.test(username)) return res.status(400).json({ error: 'Name is required. Username: 3-20 of a-z, 0-9, _ or .' });
  if (one('SELECT 1 FROM users WHERE username=? AND id<>?', username, req.user.id)) return res.status(409).json({ error: 'Username already taken' });
  const url = await saveImage(req.file);
  run('UPDATE users SET name=?, username=?, bio=?, avatar=COALESCE(?,avatar) WHERE id=?', name, username, bio, url, req.user.id);
  res.json({ ok: true });
});
app.post('/api/stories', upload.single('image'), async (req, res) => {
  const url = await saveImage(req.file);
  if (!url) return res.status(400).json({ error: 'Choose a photo' });
  run('INSERT INTO stories(uid,image,at) VALUES(?,?,?)', req.user.id, url, Date.now());
  res.json({ ok: true });
});
// ownership is checked inside every query below: uid must be the signed-in user
const done = (res, r) => r.changes ? res.json({ ok: true }) : res.status(404).json({ error: 'Not found' });
app.delete('/api/stories/:id', (req, res) => done(res, run('DELETE FROM stories WHERE id=? AND uid=?', req.params.id, req.user.id)));
app.patch('/api/posts/:id', (req, res) => done(res, run("UPDATE posts SET body=? WHERE id=? AND uid=? AND (?<>'' OR image IS NOT NULL)",
  text(req.body.body, 2000), req.params.id, req.user.id, text(req.body.body, 2000))));
app.delete('/api/posts/:id', (req, res) => {
  const p = one('SELECT image FROM posts WHERE id=? AND uid=?', req.params.id, req.user.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  run('DELETE FROM likes WHERE post=?', req.params.id);
  run('DELETE FROM comments WHERE post=?', req.params.id);
  run('DELETE FROM posts WHERE id=?', req.params.id);
  if (p.image) fs.rm('.' + p.image, { force: true }, () => {});
  res.json({ ok: true });
});
app.patch('/api/comments/:id', (req, res) => {
  const body = text(req.body.body, 500);
  if (!body) return res.status(400).json({ error: 'Comment is empty' });
  done(res, run('UPDATE comments SET body=? WHERE id=? AND uid=?', body, req.params.id, req.user.id));
});
app.delete('/api/comments/:id', (req, res) => done(res, run('DELETE FROM comments WHERE id=? AND uid=?', req.params.id, req.user.id)));
app.get('/api/posts/:id/likes', (req, res) => {
  if (!visiblePost(req)) return res.sendStatus(404);
  res.json(all(`SELECT u.id uid, u.name, u.username FROM likes l JOIN users u ON u.id=l.uid WHERE l.post=@post AND l.${notBlocked}`,
    { post: req.params.id, me: req.user.id }));
});
app.get('/api/feed', (req, res) => {
  const p = { me: req.user.id };
  const posts = all(`SELECT p.*, u.name, u.username, u.avatar, (SELECT COUNT(*) FROM likes WHERE post=p.id) likes
    FROM posts p JOIN users u ON u.id=p.uid WHERE ${notBlocked} ORDER BY at DESC LIMIT 50`, p);
  const stories = all(`SELECT s.id, s.uid, s.image, u.name, u.avatar FROM stories s JOIN users u ON u.id=s.uid
    WHERE at > ${Date.now() - 864e5} AND ${notBlocked} ORDER BY at DESC`, p);
  const tags = {};
  for (const x of posts) for (const t of x.body.match(/#[\p{L}\p{M}\p{N}_]+/gu) || []) tags[t] = (tags[t] || 0) + 1;
  res.json({ posts, stories, tags: Object.keys(tags).sort((a, b) => tags[b] - tags[a]).slice(0, 8) });
});
app.post('/api/posts', upload.single('image'), async (req, res) => {
  const body = text(req.body.body, 2000), image = await saveImage(req.file);
  if (!body && !image) return res.status(400).json({ error: 'Write something or add a photo' });
  run('INSERT INTO posts VALUES(?,?,?,?,?)', crypto.randomUUID(), req.user.id, body, image, Date.now());
  res.json({ ok: true });
});
app.get('/api/posts/:id', (req, res) => {
  const p = visiblePost(req);
  if (!p) return res.status(404).json({ error: 'Not found' });
  const author = one('SELECT name, username, avatar FROM users WHERE id=?', p.uid);
  const { likes } = one('SELECT COUNT(*) likes FROM likes WHERE post=?', p.id);
  res.json({ ...p, ...author, likes, comments: all(`SELECT c.id, c.uid, c.body, u.name, u.username FROM comments c JOIN users u ON u.id=c.uid
    WHERE c.post=@post AND c.${notBlocked}`, { post: p.id, me: req.user.id }) });
});
app.post('/api/posts/:id/like', (req, res) => {
  if (!visiblePost(req)) return res.sendStatus(404);
  const { changes } = run('DELETE FROM likes WHERE post=? AND uid=?', req.params.id, req.user.id);
  if (!changes) run('INSERT INTO likes VALUES(?,?)', req.params.id, req.user.id);
  res.json({ ok: true });
});
app.post('/api/posts/:id/comments', (req, res) => {
  const body = text(req.body.body, 500);
  if (!body || !visiblePost(req)) return res.status(400).json({ error: 'Cannot comment' });
  run('INSERT INTO comments(post,uid,body) VALUES(?,?,?)', req.params.id, req.user.id, body);
  res.json({ ok: true });
});

app.get('/api/users', (req, res) => res.json(all(`SELECT u.id, COALESCE(n.nick,u.name) name, u.username,
  EXISTS(SELECT 1 FROM follows WHERE a=@me AND b=u.id) following
  FROM users u LEFT JOIN nicknames n ON n.a=@me AND n.b=u.id
  WHERE u.id<>@me AND instr(lower(u.name||' '||u.username), lower(@q))>0 AND u.${notBlocked.replace('uid', 'id')} LIMIT 10`,
  { me: req.user.id, q: text(req.query.q, 40) })));
app.get('/api/blocks', (req, res) => res.json(all('SELECT u.id, u.name FROM blocks b JOIN users u ON u.id=b.b WHERE b.a=?', req.user.id)));
app.post('/api/users/:id/:action', (req, res) => {
  const me = req.user.id, id = Number(req.params.id), { action } = req.params;
  if (id === me || !one('SELECT 1 FROM users WHERE id=?', id)) return res.sendStatus(400);
  if (action === 'follow' && !blocked(me, id)) {
    if (!run('DELETE FROM follows WHERE a=? AND b=?', me, id).changes) run('INSERT INTO follows VALUES(?,?)', me, id);
  } else if (action === 'block') {
    run('INSERT OR IGNORE INTO blocks VALUES(?,?)', me, id);
    run('DELETE FROM follows WHERE (a=? AND b=?) OR (a=? AND b=?)', me, id, id, me);
  } else if (action === 'unblock') run('DELETE FROM blocks WHERE a=? AND b=?', me, id);
  else if (action === 'nickname') run('INSERT OR REPLACE INTO nicknames VALUES(?,?,?)', me, id, text(req.body.nick, 30) || null);
  else return res.sendStatus(400);
  res.json({ ok: true });
});

// messages are AES-256-GCM encrypted in the database
const key = Buffer.from(env.MSG_KEY, 'hex');
const enc = s => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const d = Buffer.concat([c.update(s), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64'); };
const dec = s => { const b = Buffer.from(s, 'base64'), c = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  c.setAuthTag(b.subarray(12, 28)); return c.update(b.subarray(28), undefined, 'utf8') + c.final('utf8'); };
app.get('/api/chat/:id', (req, res) => res.json(all('SELECT * FROM messages WHERE (a=? AND b=?) OR (a=? AND b=?) ORDER BY id',
  req.user.id, req.params.id, req.params.id, req.user.id).map(m => ({ ...m, body: dec(m.body), mine: m.a === req.user.id }))));
app.post('/api/chat/:id', (req, res) => {
  const id = Number(req.params.id), body = text(req.body.body, 2000);
  if (!body || blocked(req.user.id, id) || !one('SELECT 1 FROM users WHERE id=?', id)) return res.status(400).json({ error: 'Cannot send' });
  run('INSERT INTO messages(a,b,body,reply) VALUES(?,?,?,?)', req.user.id, id, enc(body), Number(req.body.reply) || null);
  res.json({ ok: true });
});
// only the sender can edit or unsend
app.patch('/api/messages/:id', (req, res) => {
  const body = text(req.body.body, 2000);
  const m = one('SELECT b FROM messages WHERE id=? AND a=?', req.params.id, req.user.id);
  if (!body || !m || blocked(req.user.id, m.b)) return res.status(400).json({ error: 'Cannot edit' });
  run('UPDATE messages SET body=?, edited=1 WHERE id=?', enc(body), req.params.id);
  res.json({ ok: true });
});
app.delete('/api/messages/:id', (req, res) => { run('DELETE FROM messages WHERE id=? AND a=?', req.params.id, req.user.id); res.json({ ok: true }); });

// admin: right IP AND right account; everyone else sees 404
app.get('/api/admin/stats', (req, res) => {
  if (req.ip.replace('::ffff:', '') !== env.ADMIN_IP || req.user.email !== env.ADMIN_EMAIL) return res.sendStatus(404);
  res.json(one('SELECT (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM posts) posts'));
});

app.use('/api', (req, res) => res.sendStatus(404));
app.use(express.static('../client/dist'));
app.use((req, res) => res.sendStatus(404));
app.use((err, req, res, next) => { console.error(err);
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Photo must be smaller than 2 MB' });
  if (/unsupported image format/i.test(err.message)) return res.status(400).json({ error: 'This file is not a supported image' });
  res.status(err.status || 500).json({ error: 'Something went wrong. Please try again.' }); });
app.listen(4000, () => console.log('http://localhost:4000'));
