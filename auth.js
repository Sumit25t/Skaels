import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { OAuth2Client } from 'google-auth-library';
import { one, run } from './db.js';

const env = process.env;
const google = new OAuth2Client(env.GOOGLE_CLIENT_ID);
const mail = nodemailer.createTransport({ service: 'gmail', auth: { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD } });
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const DUMMY = bcrypt.hashSync('dummy', 12);
const cleanEmail = e => String(e || '').trim().toLowerCase();

const newName = () => 'user_' + crypto.randomBytes(4).toString('hex');
function signIn(res, user, isNew = false) {
  const token = jwt.sign({ id: user.id, ver: user.ver }, env.JWT_SECRET, { expiresIn: '30d' });
  res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production', maxAge: 30 * 864e5 });
  res.json({ ok: true, isNew });
}
export function requireAuth(req, res, next) {
  try {
    const t = jwt.verify(req.cookies.sid, env.JWT_SECRET, { algorithms: ['HS256'] });
    req.user = one('SELECT id,email,name,username,bio,avatar,ver FROM users WHERE id=?', t.id);
    if (req.user?.ver === t.ver) return next();
  } catch {}
  res.status(401).json({ error: 'Please sign in' });
}

export const auth = Router();
auth.use('/auth', rateLimit({ windowMs: 15 * 60e3, limit: 100 })); // shared Wi-Fi friendly
const perEmail = (limit, withIp) => rateLimit({ windowMs: 60 * 60e3, limit,
  keyGenerator: req => cleanEmail(req.body?.email) + (withIp ? ipKeyGenerator(req.ip) : ''),
  message: { error: 'Too many attempts. Try again later.' } });

auth.get('/auth/username', (req, res) => res.json({ free: !one('SELECT 1 FROM users WHERE username=?', String(req.query.u || '').toLowerCase()) }));
auth.post('/auth/code', perEmail(5), async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email' });
  const code = String(crypto.randomInt(100000, 1000000));
  if (one('SELECT 1 FROM otps WHERE email=? AND exp>?', email, Date.now() + 4 * 60e3)) return res.status(429).json({ error: 'Wait one minute before asking for a new code' });
  run('INSERT OR REPLACE INTO otps VALUES(?,?,?,0)', email, sha(code), Date.now() + 5 * 60e3);
  await mail.sendMail({ from: `Orbit <${env.GMAIL_USER}>`, to: email, subject: 'Your Orbit verification code',
    html: `<div style="font-family:Georgia,serif;max-width:420px;margin:auto;padding:32px;border:2px solid #b8893b;border-radius:14px;text-align:center">
    <h2 style="color:#17233f">Orbit</h2><p>Your verification code</p>
    <p style="font-size:36px;letter-spacing:10px;font-weight:bold;color:#17233f">${code}</p>
    <p style="color:#666">Valid for 5 minutes. Do not share it with anyone.</p></div>` });
  res.json({ ok: true });
});

// signup and "forgot password" both use this
auth.post('/auth/verify', perEmail(15), async (req, res) => {
  const email = cleanEmail(req.body.email), { code, password } = req.body;
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) return res.status(400).json({ error: 'Password must be 8 to 72 characters' });
  const o = one('SELECT * FROM otps WHERE email=?', email);
  run('UPDATE otps SET tries=tries+1 WHERE email=?', email);
  if (!o || o.exp < Date.now() || o.tries >= 5 || o.hash !== sha(String(code))) return res.status(400).json({ error: 'Wrong or expired code' });
  run('DELETE FROM otps WHERE email=?', email);
  const isNew = !one('SELECT 1 FROM users WHERE email=?', email);
  const hash = await bcrypt.hash(password, 12);
  // existing account: only the password changes, profile stays untouched
  run('INSERT INTO users(email,name,username,pass) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET pass=excluded.pass, ver=ver+1',
    email, email.split('@')[0], newName(), hash);
  signIn(res, one('SELECT * FROM users WHERE email=?', email), isNew);
});

auth.post('/auth/login', perEmail(10, true), async (req, res) => {
  const u = one('SELECT * FROM users WHERE email=?', cleanEmail(req.body.email));
  const ok = await bcrypt.compare(String(req.body.password || ''), u?.pass || DUMMY);
  if (!u?.pass || !ok) return res.status(401).json({ error: 'Wrong email or password' });
  signIn(res, u);
});

auth.post('/auth/google', async (req, res) => {
  const p = (await google.verifyIdToken({ idToken: req.body.credential, audience: env.GOOGLE_CLIENT_ID })).getPayload();
  if (!p.email_verified) return res.status(401).json({ error: 'Google email not verified' });
  const email = cleanEmail(p.email);
  const isNew = !one('SELECT 1 FROM users WHERE email=?', email);
  if (isNew) run('INSERT INTO users(email,name,username) VALUES(?,?,?)', email, p.name || email.split('@')[0], newName());
  signIn(res, one('SELECT * FROM users WHERE email=?', email), isNew);
});
