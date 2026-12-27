import { useEffect, useRef, useState } from "react";
import "./settings.css";

const THEMES = {
  green: ["Emerald Green", "#10b981", "#065f46"],
  gold: ["Solar Gold", "#f59e0b", "#92400e"],
  blue: ["Electric Blue", "#3b82f6", "#1e40af"],
  red: ["Ruby Red", "#f43f5e", "#9f1239"],
};

const REACTS = {
  like: ["Like", "👍"],
  love: ["Love", "♥"],
  star: ["Star", "★"],
};

const AVATARS = {
  star: ["King", "🤴"],
  girl: ["Queen", "👸"],
  space: ["Astronaut", "🧑‍🚀"],
};

const DEFAULTS = {
  theme: "green",
  react: "love",
  avatar: "star",
  depth: 1.1,
};

function saved() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("prefs")) };
  } catch {
    return DEFAULTS;
  }
}

function apply(p) {
  const s = document.documentElement.style;
  const [, main, dark] = THEMES[p.theme] || THEMES.green;

  s.setProperty("--blue", main);
  s.setProperty("--blued", dark);
  s.setProperty("--d", p.depth);
  s.setProperty("--react", `"${(REACTS[p.react] || REACTS.love)[1]}"`);
}

apply(saved());

export default function Settings({ close }) {
  const [p, setP] = useState(saved);
  const [rot, setRot] = useState({ x: 8, y: -22 });
  const [play, setPlay] = useState(true);

  const last = useRef(null);

  useEffect(() => {
    apply(p);
    localStorage.setItem("prefs", JSON.stringify(p));
  }, [p]);

  const down = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = [e.clientX, e.clientY];
    setPlay(false);
  };

  const move = (e) => {
    if (!last.current) return;

    const [x, y] = last.current;

    last.current = [e.clientX, e.clientY];

    setRot((r) => ({
      x: Math.max(-60, Math.min(60, r.x - (e.clientY - y) / 2)),
      y: r.y + (e.clientX - x) / 2,
    }));
  };

  const up = () => {
    last.current = null;
  };

  const pick = (label, key, options) => (
    <label className="setting-field">
      <span>{label}</span>

      <select
        value={p[key]}
        onChange={(e) => setP((prev) => ({ ...prev, [key]: e.target.value }))}
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v[0]}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="overlay">
      <div className="settings">
        <div
          className="stage"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <div className={play ? "sway" : ""}>
            <div
              className="board"
              style={{
                transform: `rotateX(${rot.x}deg) rotateY(${rot.y}deg)`,
                "--depth": `${p.depth * 30}px`,
              }}
            >
              <div className="slab top">
                <i className="pill" />

                <span>
                  <i className="ring" />
                  <i className="ring" />
                  <i className="ring" />
                </span>
              </div>

              <div className="slab who">
                <i className="face">{AVATARS[p.avatar][1]}</i>
                <i className="line" />
                <i className="pill" />
              </div>

              <div className="slab pic">
                <i className="sun" />
                <i className="hill" />
              </div>

              <div className="slab bar">
                <b>💬</b>
                <b className="react" />
                <b>★</b>
              </div>
            </div>
          </div>
        </div>

        <div className="controls">
          <div className="settings-heading">
            <span className="settings-eyebrow">PERSONALIZATION</span>
            <h2>App Settings</h2>
            <p>Customize your experience.</p>
          </div>

          {pick("Profile Avatar", "avatar", AVATARS)}

          {pick("Reaction Button", "react", REACTS)}

          {pick("App Theme", "theme", THEMES)}

          <label className="setting-field depth-control">
            <span>
              Card Depth
              <strong>{p.depth.toFixed(1)}x</strong>
            </span>

            <input
              type="range"
              min="0.5"
              max="1.8"
              step="0.1"
              value={p.depth}
              onChange={(e) =>
                setP((prev) => ({
                  ...prev,
                  depth: Number(e.target.value),
                }))
              }
            />
          </label>

          <div className="settings-actions">
            <button className="settings-play" onClick={() => setPlay(!play)}>
              {play ? "Ⅱ  Pause Animation" : "▶  Play Animation"}
            </button>

            <button className="settings-close" onClick={close}>
              Close Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
