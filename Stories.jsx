import { useEffect, useState } from 'react';
import './stories.css';

export default function Stories({ stories, me, blank, add, remove }) {
  const [draft, setDraft] = useState(null); // {file, url} waiting for Share
  const [view, setView] = useState(null);   // {uid, i}

  // one circle per person, oldest story first, mine at the front
  const groups = Object.values([...stories].reverse().reduce((g, s) => ((g[s.uid] ||= []).push(s), g), {}))
    .sort((a, b) => (b[0].uid === me.id) - (a[0].uid === me.id));
  const g = view && groups.findIndex(x => x[0].uid === view.uid);
  const list = view ? groups[g] : null;
  const story = list?.[Math.min(view.i, list.length - 1)];
  const at = list ? list.indexOf(story) : 0;

  const step = d => {
    if (list[at + d]) return setView({ uid: view.uid, i: at + d });
    const next = groups[g + d];
    setView(next ? { uid: next[0].uid, i: d > 0 ? 0 : next.length - 1 } : null);
  };
  useEffect(() => {
    if (!story) return;
    const t = setTimeout(() => step(1), 5000);
    return () => clearTimeout(t);
  }, [story?.id]);

  const choose = e => { const file = e.target.files[0]; e.target.value = ''; if (file) setDraft({ file, url: URL.createObjectURL(file) }); };
  const cancel = () => { URL.revokeObjectURL(draft.url); setDraft(null); };

  return <>
    <div className="stories">
      <label className="add">＋<span>Add story</span><input type="file" accept="image/*" hidden onChange={choose} /></label>
      {groups.map(x => <figure key={x[0].uid} onClick={() => setView({ uid: x[0].uid, i: 0 })}>
        <img src={x[0].avatar || blank} alt="" /><figcaption>{x[0].uid === me.id ? 'Your story' : x[0].name}</figcaption></figure>)}
    </div>

    {draft && <div className="viewer"><div className="frame">
      <img className="full" src={draft.url} alt="Preview" />
      <div className="actions"><button onClick={() => { add(draft.file); cancel(); }}>Share story</button><button onClick={cancel}>Cancel</button></div>
    </div></div>}

    {story && <div className="viewer"><div className="frame">
      <div className="bars">{list.map((s, i) => <i key={s.id} className={i < at ? 'seen' : i === at ? 'now' : ''} />)}</div>
      <header><img src={story.avatar || blank} alt="" /><b>{story.name}</b>
        <button onClick={() => setView(null)} aria-label="Close">✕</button></header>
      <img className="full" src={story.image} alt="" />
      <button className="tap left" onClick={() => step(-1)} aria-label="Previous" />
      <button className="tap right" onClick={() => step(1)} aria-label="Next" />
      {story.uid === me.id && <div className="actions">
        <button onClick={() => { if (confirm('Delete this story?')) { remove(story.id); setView(null); } }}>🗑 Delete</button></div>}
    </div></div>}
  </>;
}
