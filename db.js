import Database from 'better-sqlite3';
export const db = new Database('orbit.db');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass TEXT, avatar TEXT, ver INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS otps(email TEXT PRIMARY KEY, hash TEXT, exp INTEGER, tries INTEGER);
CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY, uid INTEGER REFERENCES users, body TEXT, image TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS likes(post TEXT REFERENCES posts, uid INTEGER, PRIMARY KEY(post,uid));
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY, post TEXT REFERENCES posts, uid INTEGER, body TEXT);
CREATE TABLE IF NOT EXISTS follows(a INTEGER, b INTEGER, PRIMARY KEY(a,b));
CREATE TABLE IF NOT EXISTS blocks(a INTEGER, b INTEGER, PRIMARY KEY(a,b));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, a INTEGER, b INTEGER, body TEXT, reply INTEGER, edited INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS nicknames(a INTEGER, b INTEGER, nick TEXT, PRIMARY KEY(a,b));
CREATE TABLE IF NOT EXISTS stories(id INTEGER PRIMARY KEY, uid INTEGER, image TEXT, at INTEGER);
`);
// upgrades an existing orbit.db without losing data
for (const col of ['username TEXT', 'bio TEXT']) try { db.exec('ALTER TABLE users ADD COLUMN ' + col); } catch (e) { if (!/duplicate column/.test(e.message)) throw e; }
db.exec("UPDATE users SET username='user_'||lower(hex(randomblob(4))) WHERE username IS NULL");
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users(username)'); // B-tree index: fast lookup, no duplicates
export const one = (sql, ...p) => db.prepare(sql).get(...p);
export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);
