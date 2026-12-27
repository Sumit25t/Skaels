import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import Settings from "./Settings.jsx";
import "./extra.css";
import Stories from "./Stories.jsx";
import "./layout.css";
import "./theme.css";
import { DEMO, isDemo, startDemo, demoApi } from "./demo.js";
import "./demo.css";

async function api(url, body, method = body ? "POST" : "GET") {
  if (isDemo()) return demoApi(url, body, method);
  const form = body instanceof FormData;
  const r = await fetch("/api" + url, {
    method,
    body: form ? body : body && JSON.stringify(body),
    headers: {
      "X-App": "1",
      ...(body && !form && { "Content-Type": "application/json" }),
    },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Request failed");
  return data;
}

const BLANK =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#b9bfcc"/><circle cx="20" cy="15" r="7" fill="#fff"/><path d="M6 40c2-18 26-18 28 0" fill="#fff"/></svg>',
  );
const Avatar = ({ src }) => <img className="mini" src={src || BLANK} alt="" />;
const formData = (o) => {
  const d = new FormData();
  Object.entries(o).forEach(([k, v]) => v && d.append(k, v));
  return d;
};

function DemoBox({ done, act }) {
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const enter = () => act(async () => {
    if (u.trim() !== DEMO.user || p !== DEMO.pass) throw new Error("Wrong demo username or password");
    startDemo();
    await done();
  });
  return (
    <div className="demo">
      <b>Demo account</b>
      <small>Username: <b>{DEMO.user}</b> · Password: <b>{DEMO.pass}</b></small>
      <input placeholder="Demo username" value={u} onChange={(e) => setU(e.target.value)} />
      <input type="password" placeholder="Demo password" value={p} onChange={(e) => setP(e.target.value)} />
      <button type="button" onClick={enter}>Try demo</button>
    </div>
  );
}

function Login({ done, act }) {
  const [f, set] = useState({
    email: "",
    password: "",
    code: "",
    name: "",
    username: "",
    bio: "",
  });
  const [photo, setPhoto] = useState(null);
  const [mode, setMode] = useState("login");
  const gbtn = useRef();
  const field = (k) => ({
    value: f[k],
    onChange: (e) => set({ ...f, [k]: e.target.value }),
  });
  useEffect(() => {
    const t = setInterval(() => {
      if (!window.google) return;
      clearInterval(t);
      google.accounts.id.initialize({
        client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
        callback: ({ credential }) =>
          act(async () => {
            const r = await api("/auth/google", { credential });
            await done(r.isNew);
          }),
      });
      google.accounts.id.renderButton(gbtn.current, {
        theme: "outline",
        size: "large",
      });
    }, 200);
    return () => clearInterval(t);
  }, []);
  const submit = (e) => {
    e.preventDefault();
    act(async () => {
      if (mode === "login") {
        await api("/auth/login", f);
        return done();
      }
      const u = f.username.toLowerCase();
      if (!/^[a-z0-9_.]{3,20}$/.test(u))
        throw new Error("Username: 3-20 of a-z, 0-9, _ or .");
      const { free } = await api("/auth/username?u=" + u);
      const r = await api("/auth/verify", f);
      if (r.isNew)
        await api(
          "/profile",
          formData({ name: f.name, username: u, bio: f.bio, image: photo }),
        ).catch((x) => alert(x.message));
      else if (!free)
        alert("This account already exists. Your profile was not changed.");
      await done();
    });
  };
  return (
    <form className="card login" onSubmit={submit}>
      <h1>Orbit</h1>
      <input type="email" placeholder="Email" required {...field("email")} />
      {mode === "signup" && (
        <>
          <button
            type="button"
            onClick={() =>
              act(
                () => api("/auth/code", { email: f.email }),
                "Code sent to your email",
              )
            }
          >
            Send code
          </button>
          <input
            placeholder="6-digit code"
            inputMode="numeric"
            required
            {...field("code")}
          />
          <input
            placeholder="Name"
            required
            maxLength={40}
            {...field("name")}
          />
          <input
            placeholder="Username"
            required
            maxLength={20}
            {...field("username")}
          />
          <label>
            Profile photo (optional)
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setPhoto(e.target.files[0])}
            />
          </label>
        </>
      )}
      <input
        type="password"
        placeholder="Password (8+ characters)"
        required
        {...field("password")}
      />
      <button>{mode === "login" ? "Sign in" : "Create account"}</button>
      <button
        type="button"
        className="link"
        onClick={() => setMode(mode === "login" ? "signup" : "login")}
      >
        {mode === "login" ? "New here, or forgot password?" : "Back to sign in"}
      </button>
      <div ref={gbtn} />
      <DemoBox done={done} act={act} />
    </form>
  );
}

function Profile({ me, act, saved, close }) {
  const [f, set] = useState({
    name: me.name,
    username: me.username,
    bio: me.bio || "",
  });
  const [image, setImage] = useState(null);
  const field = (k) => ({
    value: f[k],
    onChange: (e) => set({ ...f, [k]: e.target.value }),
  });
  const save = (e) => {
    e.preventDefault();
    act(async () => {
      await api("/profile", formData({ ...f, image }));
      await saved();
      close();
    }, "Profile saved");
  };
  return (
    <div className="modal">
      <form className="card" onSubmit={save}>
        <h3>Edit profile</h3>
        <Avatar src={me.avatar} />
        <label>
          Photo
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setImage(e.target.files[0])}
          />
        </label>
        <label>
          Name
          <input required maxLength={40} {...field("name")} />
        </label>
        <label>
          Username
          <input required maxLength={20} {...field("username")} />
        </label>
        <label>
          Bio
          <textarea maxLength={160} {...field("bio")} />
        </label>
        <div className="row">
          <button>Save</button>
          <button type="button" onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

// text with Edit and Delete, shown only to its owner (the server checks again)
function Owned({ url, body, mine, act, after }) {
  const [draft, setDraft] = useState(null);
  if (draft !== null)
    return (
      <div className="row">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button
          onClick={() =>
            act(async () => {
              await api(url, { body: draft }, "PATCH");
              setDraft(null);
              await after();
            })
          }
        >
          Save
        </button>
        <button className="link" onClick={() => setDraft(null)}>
          Cancel
        </button>
      </div>
    );
  return (
    <div>
      <p>{body}</p>
      {mine && (
        <>
          <button className="link" onClick={() => setDraft(body)}>
            Edit
          </button>
          <button
            className="link"
            onClick={() =>
              confirm("Delete this?") &&
              act(async () => {
                await api(url, null, "DELETE");
                await after(true);
              })
            }
          >
            Delete
          </button>
        </>
      )}
    </div>
  );
}

function Post({ p, me, act, reload }) {
  const [open, setOpen] = useState(null);
  const [likers, setLikers] = useState(null);
  const load = async () => setOpen(await api("/posts/" + p.id));
  const comment = (e) => {
    e.preventDefault();
    const el = e.target;
    act(async () => {
      await api(`/posts/${p.id}/comments`, { body: el.c.value });
      el.reset();
      await load();
    });
  };
  return (
    <article className="card">
      <div className="row">
        <Avatar src={p.avatar} />
        <b>{p.name}</b>
        <small>@{p.username}</small>
      </div>
      <Owned
        url={"/posts/" + p.id}
        body={p.body}
        mine={p.uid === me.id}
        act={act}
        after={async (gone) => {
          if (gone) location.hash = "";
          await reload();
        }}
      />
      {p.image && <img src={p.image} alt="" loading="lazy" />}
      <div className="row">
        <button
          onClick={() =>
            act(async () => {
              await api(`/posts/${p.id}/like`, {});
              setLikers(null);
              await reload();
            })
          }
        >
          <span className="react" />
          {p.likes}
        </button>
        <button
          className="link"
          onClick={() =>
            act(async () =>
              setLikers(likers ? null : await api(`/posts/${p.id}/likes`)),
            )
          }
        >
          Who liked
        </button>
        <button onClick={() => (open ? setOpen(null) : act(load))}>
          Comment
        </button>
        <button
          onClick={() =>
            act(
              () =>
                navigator.clipboard.writeText(`${location.origin}/#${p.id}`),
              "Link copied",
            )
          }
        >
          Share
        </button>
      </div>
      {likers && (
        <small>
          {likers.length
            ? likers.map((u) => "@" + u.username).join(", ")
            : "No likes yet"}
        </small>
      )}
      {open && (
        <>
          {open.comments.map((c) => (
            <div key={c.id}>
              <b>@{c.username}</b>
              <Owned
                url={"/comments/" + c.id}
                body={c.body}
                mine={c.uid === me.id}
                act={act}
                after={load}
              />
            </div>
          ))}
          <form className="row" onSubmit={comment}>
            <input name="c" placeholder="Write a comment" required />
            <button>Send</button>
          </form>
        </>
      )}
    </article>
  );
}

function Chat({ user, act, close }) {
  const [list, setList] = useState([]);
  const [text, setText] = useState("");
  const [target, setTarget] = useState(null); // {id, type: 'reply' | 'edit'}
  const load = async () => setList(await api("/chat/" + user.id));
  useEffect(() => {
    act(load);
    const t = setInterval(
      () => document.hidden || load().catch(() => {}),
      4000,
    );
    return () => clearInterval(t);
  }, [user.id]);
  const send = (e) => {
    e.preventDefault();
    act(async () => {
      if (target?.type === "edit")
        await api("/messages/" + target.id, { body: text }, "PATCH");
      else await api("/chat/" + user.id, { body: text, reply: target?.id });
      setText("");
      setTarget(null);
      await load();
    });
  };
  return (
    <div className="card chat">
      <div className="row">
        <b>{user.name}</b>
        <button onClick={close}>Close</button>
      </div>
      <div className="msgs">
        {list.map((m) => (
          <div key={m.id} className={m.mine ? "mine" : ""}>
            {m.reply && (
              <small>
                ↪{" "}
                {list.find((x) => x.id === m.reply)?.body || "Message removed"}
              </small>
            )}
            <p>
              {m.body}
              {m.edited ? <small> (edited)</small> : null}
            </p>
            <button
              className="link"
              onClick={() => setTarget({ id: m.id, type: "reply" })}
            >
              Reply
            </button>
            {m.mine && (
              <>
                <button
                  className="link"
                  onClick={() => {
                    setTarget({ id: m.id, type: "edit" });
                    setText(m.body);
                  }}
                >
                  Edit
                </button>
                <button
                  className="link"
                  onClick={() =>
                    act(async () => {
                      await api("/messages/" + m.id, null, "DELETE");
                      await load();
                    })
                  }
                >
                  Unsend
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      {target && (
        <small>
          {target.type === "edit" ? "Editing" : "Replying"}{" "}
          <button
            className="link"
            onClick={() => {
              setTarget(null);
              setText("");
            }}
          >
            Cancel
          </button>
        </small>
      )}
      <form className="row" onSubmit={send}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message"
          required
        />
        <button>Send</button>
      </form>
    </div>
  );
}

const THEMES = ["system", "light", "dark"];
function App() {
  const [me, setMe] = useState(undefined);
  const [feed, setFeed] = useState({ posts: [], stories: [], tags: [] });
  const [users, setUsers] = useState([]);
  const [q, setQ] = useState("");
  const [chat, setChat] = useState(null);
  const [toast, setToast] = useState("");
  const [settings, setSettings] = useState(false);
  const [theme, setTheme] = useState(localStorage.getItem("theme") || "system");
  const act = async (fn, ok) => {
    try {
      await fn();
      if (ok) setToast(ok);
    } catch (e) {
      setToast(e.message);
    }
  };
  const reload = async () => {
    setFeed(await api("/feed"));
    setUsers(await api("/users?q=" + encodeURIComponent(q)));
    setBlockedList(await api("/blocks"));
    if (location.hash)
      setLinked(
        await api("/posts/" + location.hash.slice(1)).catch(() => null),
      );
  };
  const [hash, setHash] = useState(location.hash.slice(1));
  const [linked, setLinked] = useState(null);
  const [tag, setTag] = useState("");
  const [blockedList, setBlockedList] = useState([]);
  useEffect(() => {
    const h = () => setHash(location.hash.slice(1));
    addEventListener("hashchange", h);
    return () => removeEventListener("hashchange", h);
  }, []);
  useEffect(() => {
    setLinked(null);
    if (me && hash) act(async () => setLinked(await api("/posts/" + hash)));
  }, [me, hash]);
  const [editing, setEditing] = useState(false);
  const enter = async (isNew) => {
    setMe(await api("/me"));
    if (isNew) setEditing(true);
  };
  const nextTheme = () => setTheme((t) => THEMES[(THEMES.indexOf(t) + 1) % 3]);

  useEffect(() => {
    enter().catch(() => setMe(null));
  }, []);
  useEffect(() => {
    if (me) act(reload);
  }, [me, q]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const keys = (e) => {
      if (e.target.matches("input,textarea") || e.ctrlKey || e.metaKey) return;
      const id = { n: "compose", "/": "search" }[e.key];
      if (id) {
        e.preventDefault();
        document.getElementById(id)?.focus();
      }
      if (e.key === "d") nextTheme();
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, []);

  const publish = (e) => {
    e.preventDefault();
    const el = e.target;
    act(async () => {
      await api("/posts", new FormData(el));
      el.reset();
      await reload();
    }, "Posted");
  };
  const addStory = (image) =>
    act(async () => {
      await api("/stories", formData({ image }));
      await reload();
    }, "Story added");
  const removeStory = (id) =>
    act(async () => {
      await api("/stories/" + id, null, "DELETE");
      await reload();
    }, "Story deleted");
  const userAct = (u, a, body = {}) =>
    act(async () => {
      await api(`/users/${u.id}/${a}`, body);
      await reload();
    });
  const posts = hash
    ? linked
      ? [linked]
      : []
    : feed.posts.filter(
        (p) => !tag || p.body.match(/#[\p{L}\p{M}\p{N}_]+/gu)?.includes(tag),
      );

  return (
    <>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {settings && <Settings close={() => setSettings(false)} />}
      {me && editing && (
        <Profile
          me={me}
          act={act}
          saved={async () => {
            await enter();
            await reload();
          }}
          close={() => setEditing(false)}
        />
      )}
      {me === undefined ? null : !me ? (
        <Login done={enter} act={act} />
      ) : (
        <main>
          <aside className="card">
            <h1>Orbit</h1>
            <div className="me">
              <Avatar src={me.avatar} />
              <div>
                <b>{me.name}</b>
                <small>@{me.username}</small>
              </div>
              <button
                aria-label="Edit profile"
                title="Edit profile"
                onClick={() => setEditing(true)}
              >
                ✏️
              </button>
            </div>
            {me.bio && <small>{me.bio}</small>}
            <button
              onClick={() => {
                location.hash = "";
                setTag("");
                act(reload);
              }}
            >
              Home
            </button>
            <button onClick={nextTheme}>Theme: {theme}</button>
            <button onClick={() => setSettings(true)}>⚙ Settings</button>
            <button
              onClick={() =>
                act(async () => {
                  await api("/logout", {});
                  setMe(null);
                })
              }
            >
              Sign out
            </button>
            <small>Keys: N post, / search, D theme</small>
          </aside>
          <section>
            <Stories
              stories={feed.stories}
              me={me}
              blank={BLANK}
              add={addStory}
              remove={removeStory}
            />
            <form className="card" onSubmit={publish}>
              <textarea
                id="compose"
                name="body"
                placeholder="Write a caption… #tags"
              />
              <input type="file" name="image" accept="image/*" />
              <button>Publish</button>
            </form>
            {posts.length ? (
              posts.map((p) => (
                <Post key={p.id} p={p} me={me} act={act} reload={reload} />
              ))
            ) : (
              <p>No posts yet. Write the first one.</p>
            )}
          </section>
          <aside className="card">
            <input
              id="search"
              placeholder="Search people"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <h3>Trending</h3>
            {feed.tags.map((t) => (
              <button
                key={t}
                className="link"
                onClick={() => {
                  location.hash = "";
                  setTag(t);
                }}
              >
                {t}
              </button>
            ))}
            <h3>People</h3>
            {users.map((u) => (
              <div key={u.id}>
                <b>{u.name}</b> <small>@{u.username}</small>
                <div className="row">
                  <button onClick={() => userAct(u, "follow")}>
                    {u.following ? "Unfollow" : "Follow"}
                  </button>
                  <button onClick={() => setChat(u)}>Chat</button>
                  <button
                    onClick={() => {
                      const nick = prompt("Nickname");
                      if (nick !== null) userAct(u, "nickname", { nick });
                    }}
                  >
                    Nickname
                  </button>
                  <button
                    onClick={() =>
                      confirm("Block this person?") && userAct(u, "block")
                    }
                  >
                    Block
                  </button>
                </div>
              </div>
            ))}
            {blockedList.length > 0 && <h3>Blocked</h3>}
            {blockedList.map((u) => (
              <div key={u.id} className="row">
                <b>{u.name}</b>
                <button onClick={() => userAct(u, "unblock")}>Unblock</button>
              </div>
            ))}
          </aside>
          {chat && <Chat user={chat} act={act} close={() => setChat(null)} />}
        </main>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
