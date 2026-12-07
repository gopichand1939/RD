import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { ExternalLink, Plus, Trash2, ShoppingBag, Sparkles, LayoutGrid, List, Link2 } from 'lucide-react';

const SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL', 'Free Size'];
const STATUSES = ['Wishlist', 'In Cart', 'Purchased'];

export default function ShoppingPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('tiles'); // 'tiles' | 'list'
  const [sortBy, setSortBy] = useState('order'); // 'order' | 'price_asc' | 'price_desc' | 'platform'
  const [platformFilter, setPlatformFilter] = useState('All');
  const [urlInput, setUrlInput] = useState('');
  const [autoAdd, setAutoAdd] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const rows = await api('/api/shopping');
      setItems(rows);
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function processUrl(rawUrl, forceAutoAdd = autoAdd) {
    const clean = (rawUrl || '').trim();
    const match = clean.match(/https?:\/\/[^\s"'<>]+/i);
    const targetUrl = match ? match[0] : '';
    if (!targetUrl) {
      setMsg({ type: 'err', text: 'Please paste or drop a valid http/https product link.' });
      return;
    }
    setUrlInput(targetUrl);
    setBusy(true);
    setMsg({ type: 'ok', text: `Auto-fetching product details from ${targetUrl}...` });
    try {
      const extracted = await api('/api/shopping/extract', { method: 'POST', body: { url: targetUrl } });
      if (forceAutoAdd) {
        const saved = await api('/api/shopping', {
          method: 'POST',
          body: {
            ...extracted,
            product_name: extracted.product_name || 'New Product (Edit Name)',
          }
        });
        setItems(prev => {
          const exists = prev.some(x => x.id === saved.id);
          return exists ? prev.map(x => x.id === saved.id ? saved : x) : [...prev, saved];
        });
        setUrlInput('');
        setDraft(null);
        setMsg({ type: 'ok', text: `Auto-fetched & added "${saved.product_name}" (${saved.platform}) to your list!` });
      } else {
        setDraft(extracted);
        setMsg({ type: 'ok', text: 'Extracted product details! Review and click Save to List.' });
      }
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  function handlePaste(e) {
    const pasted = e.clipboardData?.getData('text') || '';
    if (/https?:\/\//i.test(pasted)) {
      e.preventDefault();
      processUrl(pasted, autoAdd);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    const dropped =
      e.dataTransfer?.getData('text/uri-list') ||
      e.dataTransfer?.getData('text/plain') ||
      '';
    if (dropped) {
      processUrl(dropped, autoAdd);
    }
  }

  async function handleSaveDraft(e) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true); setMsg(null);
    try {
      await api('/api/shopping', { method: 'POST', body: draft });
      setDraft(null);
      setUrlInput('');
      await load();
      setMsg({ type: 'ok', text: 'Product added to your Shopping List!' });
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally { setBusy(false); }
  }

  async function updateItem(id, patch) {
    try {
      const updated = await api(`/api/shopping/${id}`, { method: 'PATCH', body: patch });
      setItems(prev => prev.map(x => x.id === id ? updated : x));
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    }
  }

  async function removeItem(id) {
    if (!window.confirm('Remove this item from your shopping list?')) return;
    try {
      await api(`/api/shopping/${id}`, { method: 'DELETE' });
      setItems(prev => prev.filter(x => x.id !== id));
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    }
  }

  const platforms = ['All', ...new Set(items.map(i => i.platform).filter(Boolean))];
  const filtered = items
    .filter(i => platformFilter === 'All' || i.platform === platformFilter)
    .sort((a, b) => {
      if (sortBy === 'price_asc') return Number(a.price_inr) - Number(b.price_inr);
      if (sortBy === 'price_desc') return Number(b.price_inr) - Number(a.price_inr);
      if (sortBy === 'platform') return (a.platform || '').localeCompare(b.platform || '');
      return Number(a.sort_order) - Number(b.sort_order) || a.id - b.id;
    });

  const totalCost = filtered.reduce((acc, x) => acc + Number(x.price_inr || 0), 0);
  const purchasedCost = filtered.filter(x => x.status === 'Purchased').reduce((acc, x) => acc + Number(x.price_inr || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Flex KPI Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div className="metric-card" style={{ flex: '1 1 180px' }}>
          <div className="metric-lbl">Total Products</div>
          <div className="metric-val">{filtered.length}</div>
        </div>
        <div className="metric-card" style={{ flex: '1 1 180px' }}>
          <div className="metric-lbl">Total List Cost</div>
          <div className="metric-val" style={{ color: 'var(--accent)' }}>₹{totalCost.toLocaleString('en-IN')}</div>
        </div>
        <div className="metric-card" style={{ flex: '1 1 180px' }}>
          <div className="metric-lbl">Purchased Cost</div>
          <div className="metric-val" style={{ color: 'var(--green)' }}>₹{purchasedCost.toLocaleString('en-IN')}</div>
        </div>
        <div className="metric-card" style={{ flex: '1 1 180px' }}>
          <div className="metric-lbl">Platforms</div>
          <div className="metric-val">{Math.max(0, platforms.length - 1)}</div>
        </div>
      </div>

      {/* Drag & Drop / Instant Paste Product Extractor */}
      <div
        className="card"
        onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        style={{
          border: isDragging ? '2px dashed var(--accent)' : '1px solid var(--border)',
          background: isDragging ? 'rgba(56, 189, 248, 0.08)' : undefined,
          transition: 'all 0.15s ease'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <ShoppingBag size={16} /> Drop or Paste Any Product Link (Auto-Fetch & Auto-Add)
          </strong>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--muted)', cursor: 'pointer' }}>
            <input type="checkbox" checked={autoAdd} onChange={e => setAutoAdd(e.target.checked)} />
            Auto-fetch &amp; add immediately on paste/drop
          </label>
        </div>

        <form
          onSubmit={e => { e.preventDefault(); processUrl(urlInput, autoAdd); }}
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <div style={{ flex: '1 1 300px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Link2 size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <input
              className="input"
              style={{ width: '100%' }}
              placeholder="Drag & drop a link here or paste URL (Flipkart, AJIO, Amazon, Myntra)..."
              value={urlInput}
              onPaste={handlePaste}
              onChange={e => setUrlInput(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" disabled={busy}>
            <Sparkles size={14} /> {busy ? 'Fetching...' : autoAdd ? 'Fetch & Add' : 'Extract Preview'}
          </button>
        </form>

        {msg && <div className={msg.type === 'err' ? 'alert-err' : 'alert-ok'} style={{ marginTop: 10 }}>{msg.text}</div>}

        {draft && (
          <form onSubmit={handleSaveDraft} style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ flex: '2 1 220px' }}>
                <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Product Name</label>
                <input className="input" required value={draft.product_name} onChange={e => setDraft({ ...draft, product_name: e.target.value })} />
              </div>
              <div style={{ flex: '1 1 140px' }}>
                <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Type</label>
                <input className="input" value={draft.product_type} onChange={e => setDraft({ ...draft, product_type: e.target.value })} />
              </div>
              <div style={{ flex: '1 1 120px' }}>
                <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Platform</label>
                <input className="input" value={draft.platform} onChange={e => setDraft({ ...draft, platform: e.target.value })} />
              </div>
              <div style={{ flex: '1 1 110px' }}>
                <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Price (₹)</label>
                <input className="input" type="number" value={draft.price_inr} onChange={e => setDraft({ ...draft, price_inr: e.target.value })} />
              </div>
              <div style={{ flex: '1 1 110px' }}>
                <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Size</label>
                <select value={draft.size} onChange={e => setDraft({ ...draft, size: e.target.value })}>
                  {SIZES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div style={{ flex: '2 1 220px' }}>
                <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Image URL</label>
                <input className="input" value={draft.image_url} onChange={e => setDraft({ ...draft, image_url: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" disabled={busy}><Plus size={14} /> Save to My Shopping List</button>
              <button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button>
            </div>
          </form>
        )}
      </div>

      {/* Flex Controls Bar */}
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Platform:</span>
          {platforms.map(pl => (
            <button key={pl} className={`btn ${platformFilter === pl ? 'btn-primary' : ''}`} onClick={() => setPlatformFilter(pl)}>{pl}</button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select style={{ width: 170 }} value={sortBy} onChange={e => setSortBy(e.target.value)}>
            <option value="order">Sort: Saved Order</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="platform">Sort: Platform</option>
          </select>
          <button className={`btn ${view === 'tiles' ? 'btn-primary' : ''}`} onClick={() => setView('tiles')} title="Tile View"><LayoutGrid size={14} /> Tiles</button>
          <button className={`btn ${view === 'list' ? 'btn-primary' : ''}`} onClick={() => setView('list')} title="Line-by-Line View"><List size={14} /> Line-by-Line</button>
        </div>
      </div>

      {/* Flex Tile View */}
      {!loading && view === 'tiles' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'stretch' }}>
          {filtered.map((item, idx) => (
            <div
              key={item.id}
              className="card"
              style={{
                flex: '1 1 280px',
                maxWidth: '420px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 10
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="badge b-blue">#{idx + 1} • {item.platform}</span>
                  <span className="badge b-purple">{item.product_type}</span>
                </div>
                <div style={{ width: '100%', height: 220, borderRadius: 10, overflow: 'hidden', background: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {item.image_url ? (
                    <img src={item.image_url} alt={item.product_name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  ) : (
                    <span style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>No image</span>
                  )}
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.96rem', lineHeight: 1.35 }}>{item.product_name}</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--green)' }}>
                  ₹{Number(item.price_inr || 0).toLocaleString('en-IN')}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 100px' }}>
                    <label style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>Size</label>
                    <select value={item.size || 'L'} onChange={e => updateItem(item.id, { size: e.target.value })}>
                      {SIZES.map(s => <option key={s}>{s}</option>)}
                    </select>
                  </div>
                  <div style={{ flex: '1 1 110px' }}>
                    <label style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>Status</label>
                    <select value={item.status || 'Wishlist'} onChange={e => updateItem(item.id, { status: e.target.value })}>
                      {STATUSES.map(st => <option key={st}>{st}</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <a href={item.product_url} target="_blank" rel="noreferrer" className="btn btn-primary" style={{ flex: 1, justifyContent: 'center', textDecoration: 'none' }}>
                    View Product <ExternalLink size={13} />
                  </a>
                  <button className="btn btn-danger" onClick={() => removeItem(item.id)} title="Remove"><Trash2 size={14} /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Line-by-Line Table View */}
      {!loading && view === 'list' && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Image</th>
                <th>Product Name</th>
                <th>Type</th>
                <th>Platform</th>
                <th>Price (₹)</th>
                <th>Size</th>
                <th>Status</th>
                <th>Link</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item, idx) => (
                <tr key={item.id}>
                  <td>{idx + 1}</td>
                  <td>
                    {item.image_url ? (
                      <img src={item.image_url} alt={item.product_name} style={{ width: 52, height: 60, objectFit: 'cover', borderRadius: 6 }} />
                    ) : '—'}
                  </td>
                  <td><strong>{item.product_name}</strong></td>
                  <td><span className="badge b-purple">{item.product_type}</span></td>
                  <td><span className="badge b-blue">{item.platform}</span></td>
                  <td style={{ fontWeight: 700, color: 'var(--green)' }}>₹{Number(item.price_inr || 0).toLocaleString('en-IN')}</td>
                  <td>
                    <select style={{ width: 80 }} value={item.size || 'L'} onChange={e => updateItem(item.id, { size: e.target.value })}>
                      {SIZES.map(s => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                  <td>
                    <select style={{ width: 110 }} value={item.status || 'Wishlist'} onChange={e => updateItem(item.id, { status: e.target.value })}>
                      {STATUSES.map(st => <option key={st}>{st}</option>)}
                    </select>
                  </td>
                  <td>
                    <a href={item.product_url} target="_blank" rel="noreferrer" className="btn btn-primary" style={{ textDecoration: 'none', padding: '4px 10px' }}>
                      Open <ExternalLink size={12} />
                    </a>
                  </td>
                  <td><button className="btn btn-danger" onClick={() => removeItem(item.id)}><Trash2 size={13} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
