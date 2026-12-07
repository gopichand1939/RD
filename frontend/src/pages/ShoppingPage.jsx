import React, { useEffect, useState } from 'react';
import { api } from '../api';
import {
  ExternalLink, Plus, Trash2, ShoppingBag, Sparkles, LayoutGrid, List,
  Link2, ZoomIn, ZoomOut, Ruler, X, CheckSquare, Square
} from 'lucide-react';

const DEFAULT_SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL', '28', '30', '32', '34', '36', 'Free Size'];
const STATUSES = ['Wishlist', 'In Cart', 'Purchased'];

function extractUrlsFromText(text) {
  const matches = (text || '').match(/https?:\/\/[^\s"'<>]+/gi) || [];
  return [...new Set(matches.map(u => u.replace(/[),.;]+$/, '')))];
}

function shortProductName(name, maxWords = 2) {
  const words = String(name || '').replace(/[|()\-:]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'Item';
  return words.slice(0, maxWords).join(' ');
}

function getCategoryGroup(item) {
  const txt = `${item.product_type || ''} ${item.product_name || ''}`.toLowerCase();
  if (/(pant|trouser|jean|chino|cargo|jogger|bottomwear|short)/i.test(txt)) return 'Pants & Bottomwear';
  if (/(shirt|polo|t-?shirt|tee\b|hoodie|top)/i.test(txt)) return 'Shirts & T-Shirts';
  return 'Other Items';
}

export default function ShoppingPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('tiles');
  const [sortBy, setSortBy] = useState('order');
  const [platformFilter, setPlatformFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [urlInput, setUrlInput] = useState('');
  const [autoAdd, setAutoAdd] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const [zoomItem, setZoomItem] = useState(null);
  const [zoomScale, setZoomScale] = useState(1.6);
  const [chartItem, setChartItem] = useState(null);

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

  async function processUrl(rawText, forceAutoAdd = autoAdd) {
    const urls = extractUrlsFromText(rawText);
    if (!urls.length) {
      setMsg({ type: 'err', text: 'Please paste or drop at least one valid http/https product link.' });
      return;
    }

    if (urls.length > 1) {
      setUrlInput(rawText);
      setBusy(true);
      setDraft(null);
      let addedCount = 0;
      const failed = [];
      for (let i = 0; i < urls.length; i++) {
        const u = urls[i];
        setMsg({ type: 'ok', text: `Bulk extracting ${i + 1}/${urls.length}: ${u}...` });
        try {
          const extracted = await api('/api/shopping/extract', { method: 'POST', body: { url: u } });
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
          addedCount++;
        } catch (err) {
          failed.push(`${u} (${err.message})`);
        }
      }
      setBusy(false);
      if (addedCount > 0) setUrlInput('');
      if (failed.length) {
        setMsg({ type: 'err', text: `Added ${addedCount}/${urls.length} products. Failed: ${failed.join(' | ')}` });
      } else {
        setMsg({ type: 'ok', text: `Bulk extracted & organized ${addedCount}/${urls.length} products into your Buy List!` });
      }
      return;
    }

    const targetUrl = urls[0];
    const hint = (rawText || '').replace(/https?:\/\/\S+/gi, '').trim();
    setUrlInput(targetUrl);
    setBusy(true);
    setMsg({ type: 'ok', text: `Auto-fetching product details & size chart from ${targetUrl}...` });
    try {
      const extracted = await api('/api/shopping/extract', { method: 'POST', body: { url: targetUrl, hint } });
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
        setMsg({ type: 'ok', text: `Auto-fetched & added "${saved.product_name}" (${saved.platform}) to your Buy List!` });
      } else {
        setDraft(extracted);
        setMsg({ type: 'ok', text: 'Extracted product details & size chart! Review and click Save to List.' });
      }
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  function handlePaste(e) {
    const pasted = e.clipboardData?.getData('text') || '';
    const urls = extractUrlsFromText(pasted);
    if (urls.length && autoAdd) {
      e.preventDefault();
      processUrl(pasted, true);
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
    if (!window.confirm('Permanently delete this item from your shopping list?')) return;
    try {
      await api(`/api/shopping/${id}`, { method: 'DELETE' });
      setItems(prev => prev.filter(x => x.id !== id));
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    }
  }

  function openZoom(item) {
    setZoomItem(item);
    setZoomScale(1.6);
    try { window.history.pushState({ modal: 'zoom' }, '', window.location.hash || '#shopping'); } catch (_) {}
  }

  function openChart(item) {
    setChartItem(item);
    try { window.history.pushState({ modal: 'chart' }, '', window.location.hash || '#shopping'); } catch (_) {}
  }

  useEffect(() => {
    const onPop = () => {
      if (zoomItem) { setZoomItem(null); return; }
      if (chartItem) { setChartItem(null); return; }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [zoomItem, chartItem]);

  const platforms = ['All', ...new Set(items.map(i => i.platform).filter(Boolean))];
  const filtered = items
    .filter(i => platformFilter === 'All' || i.platform === platformFilter)
    .filter(i => categoryFilter === 'All' || getCategoryGroup(i) === categoryFilter)
    .sort((a, b) => {
      if (sortBy === 'price_asc') return Number(a.price_inr) - Number(b.price_inr);
      if (sortBy === 'price_desc') return Number(b.price_inr) - Number(a.price_inr);
      if (sortBy === 'platform') return (a.platform || '').localeCompare(b.platform || '');
      return Number(a.sort_order) - Number(b.sort_order) || a.id - b.id;
    });

  const includedItems = filtered.filter(i => i.include_in_order !== false);
  const shirtsGroup = filtered.filter(i => getCategoryGroup(i) === 'Shirts & T-Shirts');
  const pantsGroup = filtered.filter(i => getCategoryGroup(i) === 'Pants & Bottomwear');
  const otherGroup = filtered.filter(i => getCategoryGroup(i) === 'Other Items');

  const shirtsIncluded = shirtsGroup.filter(i => i.include_in_order !== false);
  const pantsIncluded = pantsGroup.filter(i => i.include_in_order !== false);
  const otherIncluded = otherGroup.filter(i => i.include_in_order !== false);

  const shirtsSum = shirtsIncluded.reduce((acc, x) => acc + Number(x.price_inr || 0), 0);
  const pantsSum = pantsIncluded.reduce((acc, x) => acc + Number(x.price_inr || 0), 0);
  const otherSum = otherIncluded.reduce((acc, x) => acc + Number(x.price_inr || 0), 0);
  const orderTotalSum = includedItems.reduce((acc, x) => acc + Number(x.price_inr || 0), 0);

  const groupsToRender = [
    { title: 'Shirts & T-Shirts', list: shirtsGroup, includedCount: shirtsIncluded.length, sum: shirtsSum },
    { title: 'Pants & Bottomwear', list: pantsGroup, includedCount: pantsIncluded.length, sum: pantsSum },
    ...(otherGroup.length ? [{ title: 'Other Items', list: otherGroup, includedCount: otherIncluded.length, sum: otherSum }] : [])
  ].filter(g => categoryFilter === 'All' || g.title === categoryFilter);

  function renderTileCard(item, idx) {
    const sizeOpts = item.available_sizes?.length ? item.available_sizes : DEFAULT_SIZES;
    const isIncluded = item.include_in_order !== false;
    return (
      <div
        key={item.id}
        className="card shopping-card"
        style={{
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 10,
          opacity: isIncluded ? 1 : 0.62,
          border: isIncluded ? '1px solid var(--border)' : '1px dashed var(--amber)'
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="badge b-blue">#{idx + 1} • {item.platform}</span>
            <span className="badge b-purple">{item.product_type}</span>
          </div>

          <div
            className="shopping-card-img"
            onClick={() => item.image_url && openZoom(item)}
            style={{
              position: 'relative',
              width: '100%',
              height: 220,
              borderRadius: 10,
              overflow: 'hidden',
              background: '#0f172a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: item.image_url ? 'zoom-in' : 'default'
            }}
            title="Click to zoom image"
          >
            {item.image_url ? (
              <>
                <img src={item.image_url} alt={item.product_name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                <span
                  className="badge b-gray"
                  style={{ position: 'absolute', bottom: 8, right: 8, background: 'rgba(15,23,42,0.85)', display: 'flex', alignItems: 'center', gap: 4 }}
                >
                  <ZoomIn size={12} /> Zoom
                </span>
              </>
            ) : (
              <span style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>No image</span>
            )}
          </div>

          <div style={{ fontWeight: 700, fontSize: '0.96rem', lineHeight: 1.35 }}>{item.product_name}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: isIncluded ? 'var(--green)' : 'var(--muted)', textDecoration: isIncluded ? 'none' : 'line-through' }}>
              ₹{Number(item.price_inr || 0).toLocaleString('en-IN')}
            </div>
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 10px', fontSize: '0.76rem' }}
              onClick={() => openChart(item)}
            >
              <Ruler size={13} /> Size Chart
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {sizeOpts.map(sz => (
              <button
                key={sz}
                type="button"
                onClick={() => updateItem(item.id, { size: sz })}
                className={`btn ${item.size === sz ? 'btn-primary' : ''}`}
                style={{ padding: '3px 8px', fontSize: '0.72rem', minWidth: 34 }}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            className={`btn ${isIncluded ? 'btn-primary' : ''}`}
            style={{ justifyContent: 'center', fontSize: '0.78rem' }}
            onClick={() => updateItem(item.id, { include_in_order: !isIncluded })}
          >
            {isIncluded ? <CheckSquare size={14} /> : <Square size={14} />}
            {isIncluded ? 'Included in Order Buy List (Click to Exclude)' : 'Excluded from Sum (Click to Include)'}
          </button>

          <div>
            <label style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>Status</label>
            <select value={item.status || 'Wishlist'} onChange={e => updateItem(item.id, { status: e.target.value })}>
              {STATUSES.map(st => <option key={st}>{st}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {(!item.image_url || Number(item.price_inr) === 0) && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const ext = await api('/api/shopping/extract', { method: 'POST', body: { url: item.product_url, hint: item.product_name } });
                    const upd = await api(`/api/shopping/${item.id}`, {
                      method: 'PATCH',
                      body: {
                        product_name: ext.product_name || item.product_name,
                        product_type: ext.product_type || item.product_type,
                        price_inr: ext.price_inr || item.price_inr,
                        image_url: ext.image_url || item.image_url,
                      }
                    });
                    setItems(prev => prev.map(x => x.id === item.id ? upd : x));
                    setMsg({ type: upd.image_url ? 'ok' : 'err', text: upd.image_url ? `Re-fetched "${upd.product_name}"!` : 'Site rate-limited cloud IP; try Re-fetch from local.' });
                  } catch (e) { setMsg({ type: 'err', text: e.message }); }
                  finally { setBusy(false); }
                }}
              >
                Re-fetch
              </button>
            )}
            <a href={item.product_url} target="_blank" rel="noreferrer" className="btn btn-primary" style={{ flex: 1, justifyContent: 'center', textDecoration: 'none' }}>
              View Product <ExternalLink size={13} />
            </a>
            <button className="btn btn-danger" onClick={() => removeItem(item.id)} title="Delete permanently"><Trash2 size={14} /></button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Flex KPI Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div className="metric-card" style={{ flex: '1 1 170px' }}>
          <div className="metric-lbl">Buy List Items</div>
          <div className="metric-val">{includedItems.length} / {filtered.length}</div>
        </div>
        <div className="metric-card" style={{ flex: '1 1 170px' }}>
          <div className="metric-lbl">Shirts &amp; T-Shirts</div>
          <div className="metric-val">{shirtsIncluded.length} <span style={{ fontSize: '0.85rem', color: 'var(--accent)' }}>(₹{shirtsSum.toLocaleString('en-IN')})</span></div>
        </div>
        <div className="metric-card" style={{ flex: '1 1 170px' }}>
          <div className="metric-lbl">Pants &amp; Bottomwear</div>
          <div className="metric-val">{pantsIncluded.length} <span style={{ fontSize: '0.85rem', color: 'var(--accent)' }}>(₹{pantsSum.toLocaleString('en-IN')})</span></div>
        </div>
        <div className="metric-card" style={{ flex: '1 1 170px' }}>
          <div className="metric-lbl">Order Buy List Total</div>
          <div className="metric-val" style={{ color: 'var(--green)' }}>₹{orderTotalSum.toLocaleString('en-IN')}</div>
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
            <ShoppingBag size={16} /> Drop or Paste Single / Bulk Links or WhatsApp Messages
          </strong>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--muted)', cursor: 'pointer' }}>
            <input type="checkbox" checked={autoAdd} onChange={e => setAutoAdd(e.target.checked)} />
            Auto-fetch &amp; add immediately on paste/drop
          </label>
        </div>

        <form
          onSubmit={e => { e.preventDefault(); processUrl(urlInput, autoAdd); }}
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}
        >
          <div style={{ flex: '1 1 300px', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <Link2 size={16} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 10 }} />
            <textarea
              className="input"
              rows={extractUrlsFromText(urlInput).length > 1 ? 4 : 2}
              style={{ width: '100%', resize: 'vertical' }}
              placeholder={"Paste 1 link or bulk WhatsApp messages, e.g.:\n[12/3, 3:01 PM] Cynic: https://amzn.in/d/..."}
              value={urlInput}
              onPaste={handlePaste}
              onChange={e => setUrlInput(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
            {extractUrlsFromText(urlInput).length > 0 && (
              <span className="badge b-blue">{extractUrlsFromText(urlInput).length} link(s) detected</span>
            )}
            <button className="btn btn-primary" disabled={busy}>
              <Sparkles size={14} />{' '}
              {busy
                ? 'Extracting...'
                : extractUrlsFromText(urlInput).length > 1
                  ? `Bulk Extract & Add (${extractUrlsFromText(urlInput).length})`
                  : autoAdd
                    ? 'Fetch & Add'
                    : 'Extract Preview'}
            </button>
          </div>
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
                  {DEFAULT_SIZES.map(s => <option key={s}>{s}</option>)}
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
          <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Category:</span>
          {['All', 'Shirts & T-Shirts', 'Pants & Bottomwear'].map(cat => (
            <button key={cat} className={`btn ${categoryFilter === cat ? 'btn-primary' : ''}`} onClick={() => setCategoryFilter(cat)}>{cat}</button>
          ))}
          <span style={{ fontSize: '0.8rem', color: 'var(--muted)', marginLeft: 8 }}>Platform:</span>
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
          <button className={`btn ${view === 'tiles' ? 'btn-primary' : ''}`} onClick={() => setView('tiles')}><LayoutGrid size={14} /> Tiles</button>
          <button className={`btn ${view === 'list' ? 'btn-primary' : ''}`} onClick={() => setView('list')}><List size={14} /> Line-by-Line</button>
        </div>
      </div>

      {/* Segregated Sections (Shirts & T-Shirts vs Pants & Bottomwear) */}
      {!loading && groupsToRender.map(group => (
        <div key={group.title} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: '6px 4px', borderBottom: '1px solid var(--border)' }}>
            <strong style={{ fontSize: '1.05rem' }}>{group.title}</strong>
            <span style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>
              In Order: <strong style={{ color: 'var(--text)' }}>{group.includedCount}</strong> of {group.list.length} items • Subtotal:{' '}
              <strong style={{ color: 'var(--green)' }}>₹{group.sum.toLocaleString('en-IN')}</strong>
            </span>
          </div>

          {group.list.length === 0 ? (
            <div className="card" style={{ color: 'var(--muted)', fontSize: '0.86rem' }}>
              No items in {group.title} yet — drop or paste a product link above to auto-add here.
            </div>
          ) : view === 'tiles' ? (
            <div className="shopping-grid">
              {group.list.map((item, idx) => renderTileCard(item, idx))}
            </div>
          ) : (
            <div className="card" style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>Buy</th>
                    <th>#</th>
                    <th>Image</th>
                    <th>Product Name</th>
                    <th>Type</th>
                    <th>Platform</th>
                    <th>Price (₹)</th>
                    <th>Size</th>
                    <th>Size Chart</th>
                    <th>Link</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {group.list.map((item, idx) => {
                    const sizeOpts = item.available_sizes?.length ? item.available_sizes : DEFAULT_SIZES;
                    const isIncluded = item.include_in_order !== false;
                    return (
                      <tr key={item.id} style={{ opacity: isIncluded ? 1 : 0.55 }}>
                        <td>
                          <button
                            type="button"
                            className={`btn ${isIncluded ? 'btn-primary' : ''}`}
                            style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                            onClick={() => updateItem(item.id, { include_in_order: !isIncluded })}
                            title={isIncluded ? 'Remove from Order Buy List Sum' : 'Include in Order Buy List Sum'}
                          >
                            {isIncluded ? '✓ In Order' : 'Excluded'}
                          </button>
                        </td>
                        <td>{idx + 1}</td>
                        <td>
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.product_name}
                              onClick={() => openZoom(item)}
                              style={{ width: 52, height: 60, objectFit: 'cover', borderRadius: 6, cursor: 'zoom-in' }}
                            />
                          ) : '—'}
                        </td>
                        <td title={item.product_name} style={{ whiteSpace: 'nowrap' }}><strong>{shortProductName(item.product_name, 2)}</strong></td>
                        <td><span className="badge b-purple">{item.product_type}</span></td>
                        <td><span className="badge b-blue">{item.platform}</span></td>
                        <td style={{ fontWeight: 700, color: isIncluded ? 'var(--green)' : 'var(--muted)', textDecoration: isIncluded ? 'none' : 'line-through' }}>
                          ₹{Number(item.price_inr || 0).toLocaleString('en-IN')}
                        </td>
                        <td>
                          <select style={{ width: 80 }} value={item.size || 'L'} onChange={e => updateItem(item.id, { size: e.target.value })}>
                            {sizeOpts.map(s => <option key={s}>{s}</option>)}
                          </select>
                        </td>
                        <td>
                          <button type="button" className="btn" style={{ padding: '4px 8px', fontSize: '0.75rem' }} onClick={() => openChart(item)}>
                            <Ruler size={12} /> Chart
                          </button>
                        </td>
                        <td>
                          <a href={item.product_url} target="_blank" rel="noreferrer" className="btn btn-primary" style={{ textDecoration: 'none', padding: '4px 10px' }}>
                            Open <ExternalLink size={12} />
                          </a>
                        </td>
                        <td><button className="btn btn-danger" onClick={() => removeItem(item.id)}><Trash2 size={13} /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}

      {/* Bottom Order Buy List & Totals Summary */}
      <div className="card" style={{ border: '1px solid var(--accent)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: '1.08rem', color: 'var(--accent)' }}>Order Buy List Summary (Active Sum)</strong>
            <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
              Shirts &amp; T-Shirts: <strong>{shirtsIncluded.length}</strong> (₹{shirtsSum.toLocaleString('en-IN')}) •{' '}
              Pants &amp; Bottomwear: <strong>{pantsIncluded.length}</strong> (₹{pantsSum.toLocaleString('en-IN')})
              {otherIncluded.length > 0 && ` • Other: ${otherIncluded.length} (₹${otherSum.toLocaleString('en-IN')})`}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>TOTAL ORDER COST ({includedItems.length} ITEMS)</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--green)' }}>₹{orderTotalSum.toLocaleString('en-IN')}</div>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Image</th>
                <th>Product Name</th>
                <th>Size</th>
                <th>Price (₹)</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {includedItems.map((item, idx) => (
                <tr key={item.id}>
                  <td>{idx + 1}</td>
                  <td>
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.product_name}
                        onClick={() => openZoom(item)}
                        style={{ width: 44, height: 50, objectFit: 'cover', borderRadius: 6, cursor: 'zoom-in' }}
                      />
                    ) : '—'}
                  </td>
                  <td title={item.product_name} style={{ whiteSpace: 'nowrap' }}><strong>{shortProductName(item.product_name, 2)}</strong></td>
                  <td><strong>{item.size}</strong></td>
                  <td style={{ fontWeight: 700, color: 'var(--green)' }}>₹{Number(item.price_inr || 0).toLocaleString('en-IN')}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                      onClick={() => updateItem(item.id, { include_in_order: false })}
                    >
                      Remove from Order Sum
                    </button>
                  </td>
                </tr>
              ))}
              {includedItems.length === 0 && (
                <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>No items currently included in the Order Buy List sum.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Image Zoom Modal */}
      {zoomItem && (
        <div
          onClick={() => setZoomItem(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.88)', zIndex: 1000,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 20
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="card"
            style={{ maxWidth: '92vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <strong>{zoomItem.product_name}</strong>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button className="btn" onClick={() => setZoomScale(s => Math.max(1, Number((s - 0.4).toFixed(1))))}><ZoomOut size={14} /></button>
                <span className="badge b-blue">{Math.round(zoomScale * 100)}%</span>
                <button className="btn" onClick={() => setZoomScale(s => Math.min(3.5, Number((s + 0.4).toFixed(1))))}><ZoomIn size={14} /></button>
                <button className="btn" onClick={() => setZoomScale(1)}>Reset</button>
                <button className="btn btn-danger" onClick={() => setZoomItem(null)}><X size={14} /></button>
              </div>
            </div>
            <div style={{ width: '78vw', maxWidth: 820, height: '68vh', overflow: 'auto', background: '#0f172a', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <img
                src={zoomItem.image_url}
                alt={zoomItem.product_name}
                style={{
                  maxHeight: '100%',
                  maxWidth: '100%',
                  transform: `scale(${zoomScale})`,
                  transformOrigin: 'center center',
                  transition: 'transform 0.15s ease'
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Size Chart Modal */}
      {chartItem && (
        <div
          onClick={() => setChartItem(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.8)', zIndex: 1000,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
          }}
        >
          <div onClick={e => e.stopPropagation()} className="card" style={{ width: '100%', maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong><Ruler size={15} /> {chartItem.size_chart?.brand || chartItem.product_name} Size Chart</strong>
                <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                  Selected Size: <strong style={{ color: 'var(--green)' }}>{chartItem.size}</strong> • Unit: {chartItem.size_chart?.unit || 'inches'} • Source: {chartItem.size_chart?.source || 'brand'}
                </div>
              </div>
              <button className="btn" onClick={() => setChartItem(null)}><X size={15} /></button>
            </div>
            <table>
              <thead>
                <tr><th>Size</th><th>Chest</th><th>Shoulder</th><th>Length</th></tr>
              </thead>
              <tbody>
                {(chartItem.size_chart?.rows || []).map(r => (
                  <tr
                    key={r.size}
                    onClick={() => { updateItem(chartItem.id, { size: r.size }); setChartItem({ ...chartItem, size: r.size }); }}
                    style={{
                      cursor: 'pointer',
                      background: chartItem.size === r.size ? 'rgba(34, 197, 94, 0.16)' : undefined,
                      fontWeight: chartItem.size === r.size ? 700 : 400
                    }}
                  >
                    <td>{r.size} {chartItem.size === r.size ? '✓' : ''}</td>
                    <td>{r.chest}</td>
                    <td>{r.shoulder}</td>
                    <td>{r.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
              Tip: Click any row above to select that size for this product.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
