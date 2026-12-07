import React, { useEffect, useState } from 'react';
import { api, API_BASE } from './api';
import ProspectDrawer from './components/ProspectDrawer';
import ShoppingPage from './pages/ShoppingPage';
import { buildOutreachTemplate, buildLinkedInTemplate } from './utils/outreachTemplate';
import {
  LayoutDashboard, Globe2, Flag, Factory, MapPin, Database, Microscope, ShieldCheck,
  Sparkles, Target, Wrench, MonitorPlay, Send, FileText, Kanban, BarChart3, Settings,
  RefreshCw, Plus, Search, Zap, CheckCircle2, AlertCircle, ShoppingBag, Menu, X, ArrowUp, ArrowDown
} from 'lucide-react';

const NAV = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'market-research', label: 'Market Research', icon: Globe2 },
  { id: 'countries', label: 'Country Explorer', icon: Flag },
  { id: 'industries', label: 'Industry Explorer', icon: Factory },
  { id: 'discovery', label: 'Google Maps Discovery', icon: MapPin },
  { id: 'prospects', label: 'Prospects Database', icon: Database },
  { id: 'intelligence', label: 'Business Intelligence', icon: Microscope },
  { id: 'audit', label: 'Website Audit', icon: ShieldCheck },
  { id: 'ai', label: 'AI Analysis', icon: Sparkles },
  { id: 'scoring', label: 'Opportunity Scoring', icon: Target },
  { id: 'solutions', label: 'Solution Builder', icon: Wrench },
  { id: 'demos', label: 'Demonstrations', icon: MonitorPlay },
  { id: 'send-email', label: 'Send Email', icon: Send },
  { id: 'outreach', label: 'Client Outreach', icon: FileText },
  { id: 'proposals', label: 'Proposals', icon: FileText },
  { id: 'pipeline', label: 'Client Pipeline', icon: Kanban },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'shopping', label: 'My Shopping List', icon: ShoppingBag },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const PIPELINE_STAGES = [
  'Discovered', 'Researching', 'Qualified', 'Priority Prospect',
  'Contacted', 'Response Received', 'Meeting Scheduled', 'Demonstration',
  'Proposal Sent', 'Negotiation', 'Won', 'Lost'
];

function getInitialSection() {
  try {
    const hash = (window.location.hash || '').replace(/^#\/?/, '').trim();
    if (hash && NAV.some(n => n.id === hash)) return hash;
    const saved = localStorage.getItem('rd_active_section');
    if (saved && NAV.some(n => n.id === saved)) return saved;
  } catch (_) {}
  return 'overview';
}

export default function App() {
  const [section, setSection] = useState(getInitialSection);

  useEffect(() => {
    try {
      localStorage.setItem('rd_active_section', section);
      if (window.location.hash !== `#${section}`) {
        window.history.replaceState(null, '', `#${section}`);
      }
    } catch (_) {}
  }, [section]);

  useEffect(() => {
    const onHash = () => {
      const h = (window.location.hash || '').replace(/^#\/?/, '').trim();
      if (h && NAV.some(n => n.id === h)) {
        setSection(h);
      } else {
        const saved = localStorage.getItem('rd_active_section');
        if (saved && NAV.some(n => n.id === saved)) {
          setSection(saved);
          window.history.replaceState(null, '', `#${saved}`);
        }
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [health, setHealth] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [countries, setCountries] = useState([]);
  const [industries, setIndustries] = useState([]);
  const [prospectsData, setProspectsData] = useState({ total: 0, page: 1, limit: 25, items: [] });
  const [allPipelineItems, setAllPipelineItems] = useState([]);
  const [solutions, setSolutions] = useState([]);
  const [demos, setDemos] = useState([]);
  const [outreach, setOutreach] = useState([]);

  const [filters, setFilters] = useState({ search: '', country: '', industry: '', priority: '', stage: '', sort: 'score_desc', page: 1 });
  const [selectedId, setSelectedId] = useState(null);
  const [sseLive, setSseLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);

  const [newProspect, setNewProspect] = useState({ business_name: '', country: 'UAE', city: 'Dubai', locality: '', industry: 'Dental Clinics', website_url: '', public_phone: '', public_email: '' });
  const [gPlacesForm, setGPlacesForm] = useState({ country: 'UAE', city: 'Dubai', locality: 'Jumeirah', industry: 'Restaurants', targetCount: 20 });
  const [keyForm, setKeyForm] = useState({ googlePlacesApiKey: '', geminiApiKey: '', anthropicApiKey: '' });
  const [testEmailTo, setTestEmailTo] = useState('tummapalagopichand@gmail.com');
  const [manualEmail, setManualEmail] = useState(() => {
    const tpl = buildOutreachTemplate();
    return {
      prospect_id: '',
      to: '',
      subject: tpl.subject,
      body: tpl.body
    };
  });

  async function refreshAll() {
    try {
      const [h, d, c, ind, sol, dm, out] = await Promise.all([
        api('/api/health').catch(e => ({ ok: false, error: e.message })),
        api('/api/dashboard'),
        api('/api/countries'),
        api('/api/industries'),
        api('/api/solutions'),
        api('/api/demonstrations'),
        api('/api/outreach'),
      ]);
      setHealth(h);
      setDashboard(d);
      setCountries(c);
      setIndustries(ind);
      setSolutions(sol);
      setDemos(dm);
      setOutreach(out);
    } catch (e) {
      setBanner({ type: 'err', text: `Database/API error: ${e.message}` });
    }
  }

  async function loadProspects(f = filters) {
    try {
      const qs = new URLSearchParams({ ...f, limit: 25 }).toString();
      const res = await api(`/api/prospects?${qs}`);
      setProspectsData(res);
    } catch (e) {
      setBanner({ type: 'err', text: e.message });
    }
  }

  async function loadPipeline() {
    try {
      const res = await api('/api/prospects?limit=200&sort=score_desc');
      setAllPipelineItems(res.items || []);
    } catch (_) {}
  }

  useEffect(() => {
    refreshAll();
    loadProspects();
    loadPipeline();

    const es = new EventSource(`${API_BASE}/api/events`);
    es.addEventListener('connected', () => setSseLive(true));
    es.addEventListener('db_change', () => {
      refreshAll();
      loadProspects();
      loadPipeline();
    });
    es.onerror = () => setSseLive(false);
    return () => es.close();
  }, []);

  useEffect(() => { loadProspects(filters); }, [filters]);

  function jumpToProspects(patch) {
    setFilters({ search: '', country: '', industry: '', priority: '', stage: '', sort: 'score_desc', page: 1, ...patch });
    setSection('prospects');
  }

  async function handleAddProspect(e) {
    e.preventDefault();
    setBusy(true); setBanner(null);
    try {
      await api('/api/prospects', { method: 'POST', body: newProspect });
      setNewProspect({ business_name: '', country: 'UAE', city: 'Dubai', locality: '', industry: 'Dental Clinics', website_url: '', public_phone: '', public_email: '' });
      setBanner({ type: 'ok', text: 'Prospect added to PostgreSQL.' });
      refreshAll(); loadProspects(); loadPipeline();
    } catch (err) {
      setBanner({ type: 'err', text: err.message });
    } finally { setBusy(false); }
  }

  async function handleGooglePlaces(e) {
    e.preventDefault();
    setBusy(true); setBanner(null);
    try {
      const res = await api('/api/discovery/google-places', { method: 'POST', body: gPlacesForm });
      setBanner({ type: 'ok', text: `Discovered ${res.inserted} new businesses (${res.skipped} duplicates skipped).` });
      refreshAll(); loadProspects(); loadPipeline();
    } catch (err) {
      setBanner({ type: 'err', text: err.message });
    } finally { setBusy(false); }
  }

  async function handleSaveKeys(e) {
    e.preventDefault();
    setBusy(true); setBanner(null);
    try {
      await api('/api/settings/keys', { method: 'POST', body: keyForm });
      setKeyForm({ googlePlacesApiKey: '', geminiApiKey: '', anthropicApiKey: '' });
      setBanner({ type: 'ok', text: 'API keys saved securely to server .env.' });
      refreshAll();
    } catch (err) {
      setBanner({ type: 'err', text: err.message });
    } finally { setBusy(false); }
  }

  const m = dashboard?.metrics || {};
  const wonCount = m.paying_clients_acquired || 0;
  const targetPct = Math.min(100, Math.round((wonCount / 2) * 100));
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const selectSection = (id) => {
    setSection(id);
    setMobileNavOpen(false);
  };

  return (
    <div className="layout">
      {mobileNavOpen && <div className="sidebar-backdrop" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar ${mobileNavOpen ? 'open' : ''}`}>
        <div className="brand" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1>ACQUISITION OS</h1>
            <p>Global B2B Intelligence</p>
          </div>
          <button className="btn mobile-only" style={{ padding: '6px 8px' }} onClick={() => setMobileNavOpen(false)} aria-label="Close menu">
            <X size={16} />
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {NAV.map(item => {
            const Icon = item.icon;
            return (
              <button key={item.id} className={`nav-btn ${section === item.id ? 'active' : ''}`} onClick={() => selectSection(item.id)}>
                <Icon size={15} /> {item.label}
              </button>
            );
          })}
        </div>
        <div className="sidebar-footer mobile-only">
          <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
            Target: <strong style={{ color: 'var(--accent)' }}>{wonCount} / 2 CLIENTS</strong>
          </div>
          <span className={`badge ${health?.ok ? 'b-green' : 'b-red'}`}>
            {health?.ok ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
            PG: {health?.ok ? `${health.database} (${health.latencyMs}ms)` : 'Disconnected'}
          </span>
          <span className={`badge ${sseLive ? 'b-blue' : 'b-amber'}`}>
            <Zap size={12} /> Realtime: {sseLive ? 'Live' : 'Reconnecting'}
          </span>
          <button className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => { refreshAll(); loadProspects(); loadPipeline(); setMobileNavOpen(false); }}>
            <RefreshCw size={14} /> Refresh Data
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <button className="btn mobile-only" style={{ padding: '6px 9px' }} onClick={() => setMobileNavOpen(true)} aria-label="Open menu">
              <Menu size={17} />
            </button>
            <strong style={{ fontSize: '1.02rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {NAV.find(n => n.id === section)?.label}
            </strong>
            <span className="desktop-only" style={{ marginLeft: 6, fontSize: '0.78rem', color: 'var(--muted)' }}>
              Target: <strong style={{ color: 'var(--accent)' }}>{wonCount} / 2 PAYING CLIENTS</strong>
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={`badge desktop-only ${health?.ok ? 'b-green' : 'b-red'}`}>
              {health?.ok ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
              PG: {health?.ok ? `${health.database} (${health.latencyMs}ms)` : 'Disconnected'}
            </span>
            <span className={`badge desktop-only ${sseLive ? 'b-blue' : 'b-amber'}`}>
              <Zap size={12} /> Realtime: {sseLive ? 'Live' : 'Reconnecting'}
            </span>
            <button className="btn btn-primary" style={{ padding: '7px 11px', fontSize: '0.8rem' }} onClick={() => selectSection('shopping')}>
              <ShoppingBag size={14} /> <span className="desktop-only">My Shopping List</span><span className="mobile-only">Shopping</span>
            </button>
            <button className="btn desktop-only" onClick={() => { refreshAll(); loadProspects(); loadPipeline(); }}><RefreshCw size={14} /> Refresh</button>
          </div>
        </header>

        <div className="content">
          {health && !health.ok && (
            <div className="alert-err" style={{ marginBottom: 16 }}>
              <strong>PostgreSQL Connection Error:</strong> {health.error}
            </div>
          )}
          {banner && (
            <div className={banner.type === 'err' ? 'alert-err' : 'alert-ok'} style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between' }}>
              <span>{banner.text}</span>
              <button className="btn" style={{ padding: '2px 8px' }} onClick={() => setBanner(null)}>Dismiss</button>
            </div>
          )}

          {/* 1. OVERVIEW */}
          {section === 'overview' && dashboard && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
                <div style={{ flex: 1, minWidth: 260 }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--accent)', fontWeight: 700 }}>MISSION TARGET: 2 PAYING INTERNATIONAL CLIENTS</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, margin: '4px 0' }}>{wonCount} of 2 Clients Acquired ({targetPct}%)</div>
                  <div className="bar-bg"><div className="bar-fill" style={{ width: `${Math.max(4, targetPct)}%` }} /></div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-primary" onClick={() => setSection('pipeline')}>Open CRM Pipeline</button>
                  <button className="btn" onClick={() => setSection('demos')}>Launch Interactive Demo</button>
                </div>
              </div>

              <div className="grid-4">
                {[
                  ['Total Discovered', m.total_discovered, {}],
                  ['Businesses Researched', m.businesses_researched, {}],
                  ['Qualified Prospects', m.businesses_qualified, { stage: 'Qualified' }],
                  ['Priority A Opportunities', m.high_priority_opportunities, { priority: 'Priority A' }],
                  ['Need Deeper Analysis', m.requiring_deeper_analysis, { priority: 'Unscored' }],
                  ['Solutions Proposed', m.solutions_proposed, null, 'solutions'],
                  ['Prospects Contacted', m.prospects_contacted, { stage: 'Contacted' }],
                  ['Responses Received', m.responses_received, { stage: 'Response Received' }],
                  ['Meetings Scheduled', m.meetings_scheduled, { stage: 'Meeting Scheduled' }],
                  ['Proposals Submitted', m.proposals_submitted, { stage: 'Proposal Sent' }],
                  ['Paying Clients Acquired', m.paying_clients_acquired, { stage: 'Won' }],
                ].map(([lbl, val, fPatch, navTarget]) => (
                  <div key={lbl} className="metric-card" onClick={() => navTarget ? setSection(navTarget) : jumpToProspects(fPatch)}>
                    <div className="metric-lbl">{lbl}</div>
                    <div className="metric-val">{val ?? 0}</div>
                  </div>
                ))}
              </div>

              {/* HIGH-VALUE OPPORTUNITY FINDER */}
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <strong style={{ fontSize: '1.05rem', color: 'var(--accent)' }}>HIGH-VALUE OPPORTUNITY FINDER (Top 10)</strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Verified evidence + accessible contact + feasible remote solution</div>
                  </div>
                  <button className="btn" onClick={() => jumpToProspects({ priority: 'Priority A' })}>View All Priority A</button>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Score</th><th>Business</th><th>Location</th><th>Verified Evidence / Problem</th><th>Proposed Solution</th><th>Next Action</th><th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {(dashboard.highValueOpportunities || []).map(o => (
                        <tr key={o.id}>
                          <td><span className="badge b-green">{o.opportunity_score}</span></td>
                          <td><strong>{o.business_name}</strong><div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{o.public_email || o.public_phone}</div></td>
                          <td>{o.locality}, {o.city}</td>
                          <td style={{ maxWidth: 260 }}>{o.verified_observations}</td>
                          <td style={{ maxWidth: 220 }}>{o.proposed_solution || '—'}</td>
                          <td>{o.next_action}</td>
                          <td><button className="btn btn-primary" onClick={() => setSelectedId(o.id)}>Open Profile</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid-2">
                <div className="card">
                  <strong>Prospects by Locality (Top 12)</strong>
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {(dashboard.byLocality || []).map(l => (
                      <div key={l.locality}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 3 }}>
                          <span>{l.locality}</span><strong>{l.count}</strong>
                        </div>
                        <div className="bar-bg"><div className="bar-fill" style={{ width: `${Math.min(100, l.count * 12)}%` }} /></div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="card">
                  <strong>Live PostgreSQL Activity Feed</strong>
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {(dashboard.activity || []).map(a => (
                      <div key={a.id} style={{ fontSize: '0.82rem', borderBottom: '1px solid var(--border)', paddingBottom: 6 }}>
                        <span className="badge b-blue" style={{ marginRight: 6 }}>{a.event_type}</span>
                        <span>{a.summary}</span>
                        <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: 2 }}>{new Date(a.created_at).toLocaleString()}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. MARKET RESEARCH */}
          {section === 'market-research' && (
            <div className="card">
              <h2>International Market R&D Summary</h2>
              <p style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
                Live comparison of our 5 target countries and 12 industries stored in PostgreSQL. Primary beachhead selected: <strong>Dubai, UAE — Private Dental Clinics</strong> (7–8h IST overlap, high patient LTV, observable front-desk/WhatsApp/booking gaps, and clean remote delivery wedge).
              </p>
              <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                <button className="btn btn-primary" onClick={() => setSection('countries')}>Explore Countries ({countries.length})</button>
                <button className="btn btn-primary" onClick={() => setSection('industries')}>Explore Industries ({industries.length})</button>
              </div>
            </div>
          )}

          {/* 3. COUNTRY EXPLORER */}
          {section === 'countries' && (
            <div className="card" style={{ overflowX: 'auto' }}>
              <h2>Country Opportunity Explorer</h2>
              <table>
                <thead><tr><th>Country</th><th>Score</th><th>IST Overlap</th><th>Outreach Regulation</th><th>Verdict</th><th>Prospects</th></tr></thead>
                <tbody>
                  {countries.map(c => (
                    <tr key={c.id}>
                      <td><strong>{c.name}</strong></td>
                      <td><span className={`badge ${c.total_score >= 80 ? 'b-green' : c.total_score >= 65 ? 'b-amber' : 'b-gray'}`}>{c.total_score}/100</span></td>
                      <td>{c.timezone_overlap_ist}</td>
                      <td>{c.outreach_regulation} ({c.outreach_model})</td>
                      <td>{c.verdict}</td>
                      <td><button className="btn" onClick={() => jumpToProspects({ country: c.code })}>{c.prospect_count} prospects</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 4. INDUSTRY EXPLORER */}
          {section === 'industries' && (
            <div className="card" style={{ overflowX: 'auto' }}>
              <h2>Industry Opportunity Explorer</h2>
              <table>
                <thead><tr><th>Industry</th><th>Score</th><th>Typical Stack</th><th>Missing Services</th><th>Remote Feasibility</th><th>Prospects</th></tr></thead>
                <tbody>
                  {industries.map(i => (
                    <tr key={i.id}>
                      <td><strong>{i.name}</strong></td>
                      <td><span className={`badge ${i.total_score >= 80 ? 'b-green' : i.total_score >= 65 ? 'b-amber' : 'b-gray'}`}>{i.total_score}/100</span></td>
                      <td>{i.typical_stack}</td>
                      <td>{i.missing_services}</td>
                      <td>{i.remote_feasibility}</td>
                      <td><button className="btn" onClick={() => jumpToProspects({ industry: i.name })}>{i.prospect_count} prospects</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 5. GOOGLE MAPS DISCOVERY */}
          {section === 'discovery' && (
            <div className="grid-2">
              <form className="card" onSubmit={handleGooglePlaces}>
                <h2>Google Places API Discovery</h2>
                <p style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
                  Status: {health?.integrations?.googlePlaces ? <span style={{ color: 'var(--green)' }}>GOOGLE_PLACES_API_KEY configured</span> : <span style={{ color: 'var(--amber)' }}>API Key not set — configure in Settings (no fake data will be generated)</span>}
                </p>
                <div className="grid-2" style={{ gap: 10 }}>
                  <input className="input" placeholder="Country" value={gPlacesForm.country} onChange={e => setGPlacesForm({ ...gPlacesForm, country: e.target.value })} />
                  <input className="input" placeholder="City" value={gPlacesForm.city} onChange={e => setGPlacesForm({ ...gPlacesForm, city: e.target.value })} />
                  <input className="input" placeholder="Locality" value={gPlacesForm.locality} onChange={e => setGPlacesForm({ ...gPlacesForm, locality: e.target.value })} />
                  <input className="input" placeholder="Industry / Category" value={gPlacesForm.industry} onChange={e => setGPlacesForm({ ...gPlacesForm, industry: e.target.value })} />
                  <input className="input" type="number" min={1} max={60} value={gPlacesForm.targetCount} onChange={e => setGPlacesForm({ ...gPlacesForm, targetCount: e.target.value })} />
                </div>
                <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={busy}>Run Permitted Google Places Discovery</button>
              </form>

              <form className="card" onSubmit={handleAddProspect}>
                <h2>Add Verified Prospect Manually</h2>
                <div className="grid-2" style={{ gap: 10 }}>
                  <input className="input" required placeholder="Business Name *" value={newProspect.business_name} onChange={e => setNewProspect({ ...newProspect, business_name: e.target.value })} />
                  <input className="input" placeholder="Locality" value={newProspect.locality} onChange={e => setNewProspect({ ...newProspect, locality: e.target.value })} />
                  <input className="input" placeholder="Website URL" value={newProspect.website_url} onChange={e => setNewProspect({ ...newProspect, website_url: e.target.value })} />
                  <input className="input" placeholder="Public Phone" value={newProspect.public_phone} onChange={e => setNewProspect({ ...newProspect, public_phone: e.target.value })} />
                  <input className="input" placeholder="Public Email" value={newProspect.public_email} onChange={e => setNewProspect({ ...newProspect, public_email: e.target.value })} />
                  <input className="input" placeholder="Industry" value={newProspect.industry} onChange={e => setNewProspect({ ...newProspect, industry: e.target.value })} />
                </div>
                <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={busy}><Plus size={14} /> Save to PostgreSQL</button>
              </form>
            </div>
          )}

          {/* 6, 7, 8, 9, 10: PROSPECTS / INTEL / AUDIT / AI / SCORING */}
          {['prospects', 'intelligence', 'audit', 'ai', 'scoring'].includes(section) && (
            <div className="card">
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
                <div style={{ flex: 1, minWidth: 200, position: 'relative' }}>
                  <input className="input" placeholder="Search name, locality, code, website..." value={filters.search} onChange={e => setFilters({ ...filters, search: e.target.value, page: 1 })} />
                </div>
                <select style={{ width: 150 }} value={filters.priority} onChange={e => setFilters({ ...filters, priority: e.target.value, page: 1 })}>
                  <option value="">All Priorities</option>
                  <option>Priority A</option><option>Priority B</option><option>Priority C</option><option>Unscored</option>
                </select>
                <select style={{ width: 170 }} value={filters.stage} onChange={e => setFilters({ ...filters, stage: e.target.value, page: 1 })}>
                  <option value="">All Stages</option>
                  {PIPELINE_STAGES.map(s => <option key={s}>{s}</option>)}
                </select>
                <select style={{ width: 150 }} value={filters.sort} onChange={e => setFilters({ ...filters, sort: e.target.value })}>
                  <option value="score_desc">Highest Score</option>
                  <option value="name_asc">Name A–Z</option>
                  <option value="recent">Recently Updated</option>
                </select>
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginBottom: 8 }}>
                Showing {prospectsData.items.length} of {prospectsData.total} prospects — click any row to open full Intelligence, Live Audit, AI, Score, Solution & CRM drawer.
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table>
                  <thead><tr><th>ID</th><th>Business</th><th>Locality</th><th>Website</th><th>LinkedIn</th><th>Contact</th><th>Score</th><th>Stage</th><th></th></tr></thead>
                  <tbody>
                    {prospectsData.items.map(p => (
                      <tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => setSelectedId(p.id)}>
                        <td>{p.prospect_code}</td>
                        <td><strong>{p.business_name}</strong></td>
                        <td>{p.locality}</td>
                        <td onClick={e => e.stopPropagation()}>{p.website_url ? <a href={p.website_url} target="_blank" rel="noreferrer">{p.website_url.replace(/^https?:\/\//, '')}</a> : '—'}</td>
                        <td onClick={e => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                          {p.linkedin_url
                            ? <a href={p.linkedin_url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', fontWeight: 600 }}>LinkedIn ↗</a>
                            : <a href={`https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(`${p.business_name} ${p.city || ''}`)}`} target="_blank" rel="noreferrer" style={{ color: 'var(--muted)' }}>Find ↗</a>}
                          {' '}
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '2px 6px', fontSize: '0.7rem', marginLeft: 4 }}
                            title="Copy <750-char LinkedIn draft & open LinkedIn"
                            onClick={() => {
                              const dm = buildLinkedInTemplate(p);
                              navigator.clipboard?.writeText(dm).catch(() => {});
                              const u = p.linkedin_url || `https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(`${p.business_name} ${p.city || ''}`)}`;
                              window.open(u, '_blank', 'noopener,noreferrer');
                            }}
                          >
                            DM ↗
                          </button>
                        </td>
                        <td>{p.public_email || p.public_phone || '—'}</td>
                        <td><span className={`badge ${p.opportunity_score >= 80 ? 'b-green' : p.opportunity_score >= 65 ? 'b-amber' : 'b-gray'}`}>{p.opportunity_score} ({p.priority_classification})</span></td>
                        <td><span className="badge b-blue">{p.pipeline_stage}</span></td>
                        <td><button className="btn">Inspect</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12 }}>
                <button className="btn" disabled={filters.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>Previous</button>
                <span style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Page {filters.page} of {Math.max(1, Math.ceil(prospectsData.total / 25))}</span>
                <button className="btn" disabled={filters.page * 25 >= prospectsData.total} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>Next</button>
              </div>
            </div>
          )}

          {/* 11 & 14: SOLUTIONS & PROPOSALS */}
          {['solutions', 'proposals'].includes(section) && (
            <div className="card" style={{ overflowX: 'auto' }}>
              <h2>Custom Solutions & Proposals ({solutions.length})</h2>
              <table>
                <thead><tr><th>Prospect</th><th>Score</th><th>Proposed Solution</th><th>Complexity</th><th>Pricing</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {solutions.map(s => (
                    <tr key={s.id}>
                      <td><strong>{s.business_name}</strong><div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{s.locality}</div></td>
                      <td><span className="badge b-green">{s.opportunity_score}</span></td>
                      <td><strong>{s.title}</strong><div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>{s.expected_business_value}</div></td>
                      <td>{s.estimated_complexity}</td>
                      <td>{s.indicative_pricing}</td>
                      <td><span className="badge b-purple">{s.status}</span></td>
                      <td><button className="btn" onClick={() => setSelectedId(s.prospect_id)}>Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 12: DEMONSTRATIONS */}
          {section === 'demos' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="grid-4">
                {demos.map(d => (
                  <div key={d.id} className="card">
                    <span className="badge b-green">{d.status}</span>
                    <h3 style={{ margin: '8px 0', fontSize: '1rem' }}>{d.title}</h3>
                    <div style={{ fontSize: '0.8rem', color: 'var(--amber)' }}><strong>Before:</strong> {d.before_summary}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--green)', marginTop: 6 }}><strong>After:</strong> {d.after_summary}</div>
                    {d.prospect_id && <button className="btn" style={{ marginTop: 10 }} onClick={() => setSelectedId(d.prospect_id)}>Open Prospect</button>}
                  </div>
                ))}
              </div>
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong>Live Interactive Prototype Showcase</strong>
                  <a href={`${API_BASE}/demos/dental_concierge_demo.html`} target="_blank" rel="noreferrer" className="btn btn-primary">Open Fullscreen</a>
                </div>
                <iframe src={`${API_BASE}/demos/dental_concierge_demo.html`} title="Demo Prototype" style={{ width: '100%', height: 480, border: '1px solid var(--border)', borderRadius: 10 }} />
              </div>
            </div>
          )}

          {/* 13A: DEDICATED MANUAL SEND EMAIL SCREEN */}
          {section === 'send-email' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  <div>
                    <h2 style={{ margin: 0 }}>Manual Email Sender (Gmail SMTP)</h2>
                    <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 4 }}>
                      Sending From: <strong style={{ color: 'var(--accent)' }}>{health?.integrations?.smtpUser || 'devteamgopi@gmail.com'}</strong> ({health?.integrations?.smtp ? 'Connected & Verified' : 'Not Configured'})
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>1. Choose Prospect (optional — auto-fills verified email & observation)</label>
                    <select value={manualEmail.prospect_id} onChange={e => {
                      const pid = e.target.value;
                      const found = allPipelineItems.find(x => String(x.id) === pid);
                      if (found) {
                        const tpl = buildOutreachTemplate(found);
                        setManualEmail({
                          prospect_id: pid,
                          to: found.public_email || '',
                          subject: tpl.subject,
                          body: tpl.body
                        });
                      } else {
                        setManualEmail({ ...manualEmail, prospect_id: '' });
                      }
                    }}>
                      <option value="">-- Select a prospect (or type any email below) --</option>
                      {allPipelineItems.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.business_name} ({p.locality}) — {p.public_email ? p.public_email : 'No email yet'} [Score {p.opportunity_score}]
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid-2" style={{ gap: 10 }}>
                    <div>
                      <label style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>2. Recipient Email *</label>
                      <input className="input" placeholder="e.g. info@klinika.ae" value={manualEmail.to} onChange={e => setManualEmail({ ...manualEmail, to: e.target.value })} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>3. Subject *</label>
                      <input className="input" placeholder="Email subject" value={manualEmail.subject} onChange={e => setManualEmail({ ...manualEmail, subject: e.target.value })} />
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>4. Email Message Body *</label>
                    <textarea rows={10} className="input" value={manualEmail.body} onChange={e => setManualEmail({ ...manualEmail, body: e.target.value })} />
                  </div>

                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className="btn btn-primary" disabled={busy} onClick={async () => {
                      if (!manualEmail.to || !manualEmail.to.includes('@')) {
                        setBanner({ type: 'err', text: 'Please enter a valid recipient email address.' });
                        return;
                      }
                      if (!window.confirm(`Send email from ${health?.integrations?.smtpUser || 'devteamgopi@gmail.com'} to ${manualEmail.to}?`)) return;
                      setBusy(true); setBanner(null);
                      try {
                        const r = await api('/api/email/send-manual', {
                          method: 'POST',
                          body: { ...manualEmail, explicitApproval: true }
                        });
                        setBanner({ type: 'ok', text: `Email sent successfully to ${r.to} (MessageId: ${r.messageId})!` });
                        refreshAll(); loadProspects(); loadPipeline();
                      } catch (err) {
                        setBanner({ type: 'err', text: err.message });
                      } finally { setBusy(false); }
                    }}>
                      <Send size={14} /> {busy ? 'Sending...' : 'Send Email Now via Gmail'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 13: CLIENT OUTREACH */}
          {section === 'outreach' && (
            <div className="card">
              <h2>Client Outreach Queue (Explicit Approval Required)</h2>
              {outreach.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>No outreach drafts created yet. Open any Priority A prospect and use the Outreach & CRM tab to generate a tailored draft.</p>
              ) : (
                <table>
                  <thead><tr><th>Prospect</th><th>Channel</th><th>Subject</th><th>Approval Status</th><th>Response</th><th></th></tr></thead>
                  <tbody>
                    {outreach.map(o => (
                      <tr key={o.id}>
                        <td><strong>{o.business_name}</strong></td>
                        <td>{o.channel}</td>
                        <td>{o.subject}</td>
                        <td><span className={`badge ${o.approval_status === 'Approved & Sent' ? 'b-green' : 'b-amber'}`}>{o.approval_status}</span></td>
                        <td>{o.response_status}</td>
                        <td><button className="btn" onClick={() => setSelectedId(o.prospect_id)}>Open</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 15: CLIENT PIPELINE */}
          {section === 'pipeline' && (
            <div className="kanban">
              {PIPELINE_STAGES.map(stage => {
                const cards = allPipelineItems.filter(p => p.pipeline_stage === stage);
                return (
                  <div key={stage} className="kanban-col">
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 700 }}>
                      <span>{stage}</span>
                      <span className="badge b-gray">{cards.length}</span>
                    </div>
                    {cards.slice(0, 20).map(c => (
                      <div key={c.id} className="kanban-card" onClick={() => setSelectedId(c.id)}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>{c.business_name}</div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--muted)', marginTop: 3 }}>{c.locality} • Score {c.opportunity_score}</div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {/* 18: PERSONAL SHOPPING LIST */}
          {section === 'shopping' && <ShoppingPage />}

          {/* 16: REPORTS */}
          {section === 'reports' && dashboard && (
            <div className="card">
              <h2>Live Acquisition Funnel Report</h2>
              <table>
                <thead><tr><th>Pipeline Stage</th><th>Count</th></tr></thead>
                <tbody>
                  {(dashboard.byStage || []).map(s => (
                    <tr key={s.stage}><td>{s.stage}</td><td><strong>{s.count}</strong></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 17: SETTINGS */}
          {section === 'settings' && (
            <div className="grid-2">
              <div className="card">
                <h2>PostgreSQL & Gmail SMTP Health</h2>
                <pre style={{ fontSize: '0.82rem', color: '#cbd5e1', whiteSpace: 'pre-wrap' }}>{JSON.stringify(health, null, 2)}</pre>
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 12 }}>
                  <strong>Send Deliverability Test Email (from {health?.integrations?.smtpUser || 'devteamgopi@gmail.com'})</strong>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <input className="input" placeholder="Test recipient email" value={testEmailTo} onChange={e => setTestEmailTo(e.target.value)} />
                    <button className="btn btn-primary" disabled={busy} onClick={async () => {
                      setBusy(true); setBanner(null);
                      try {
                        const r = await api('/api/settings/send-test-email', { method: 'POST', body: { to: testEmailTo } });
                        setBanner({ type: 'ok', text: `Test email sent to ${r.to} (MessageId: ${r.messageId}). Check Inbox/Spam.` });
                      } catch (err) {
                        setBanner({ type: 'err', text: err.message });
                      } finally { setBusy(false); }
                    }}>Send Test</button>
                  </div>
                </div>
              </div>
              <form className="card" onSubmit={handleSaveKeys}>
                <h2>API Keys Configuration (Stored Server-Side in .env)</h2>
                <label style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>GOOGLE_PLACES_API_KEY ({health?.integrations?.googlePlaces ? 'Set' : 'Not Set'})</label>
                <input className="input" type="password" placeholder="Enter new Google Places API key" value={keyForm.googlePlacesApiKey} onChange={e => setKeyForm({ ...keyForm, googlePlacesApiKey: e.target.value })} />
                <label style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: 10, display: 'block' }}>GEMINI_API_KEY ({health?.integrations?.gemini ? 'Set' : 'Not Set'})</label>
                <input className="input" type="password" placeholder="Enter new Gemini API key" value={keyForm.geminiApiKey} onChange={e => setKeyForm({ ...keyForm, geminiApiKey: e.target.value })} />
                <label style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: 10, display: 'block' }}>ANTHROPIC_API_KEY ({health?.integrations?.claude ? 'Set' : 'Not Set'})</label>
                <input className="input" type="password" placeholder="Enter new Claude API key" value={keyForm.anthropicApiKey} onChange={e => setKeyForm({ ...keyForm, anthropicApiKey: e.target.value })} />
                <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={busy}>Save API Keys</button>
              </form>
            </div>
          )}
        </div>
      </div>

      {selectedId && (
        <ProspectDrawer
          prospectId={selectedId}
          onClose={() => setSelectedId(null)}
          onUpdated={() => { refreshAll(); loadProspects(); loadPipeline(); }}
          health={health}
        />
      )}

      <div
        style={{
          position: 'fixed',
          right: 14,
          bottom: 18,
          zIndex: 45,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <button
          type="button"
          className="btn"
          aria-label="Scroll to top"
          title="Scroll to top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          style={{
            width: 40,
            height: 40,
            padding: 0,
            justifyContent: 'center',
            borderRadius: '999px',
            background: 'rgba(17, 24, 39, 0.92)',
            borderColor: 'var(--accent)',
            boxShadow: '0 4px 14px rgba(0,0,0,0.45)',
          }}
        >
          <ArrowUp size={17} color="var(--accent)" />
        </button>
        <button
          type="button"
          className="btn"
          aria-label="Scroll to bottom"
          title="Scroll to bottom"
          onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })}
          style={{
            width: 40,
            height: 40,
            padding: 0,
            justifyContent: 'center',
            borderRadius: '999px',
            background: 'rgba(17, 24, 39, 0.92)',
            borderColor: 'var(--accent)',
            boxShadow: '0 4px 14px rgba(0,0,0,0.45)',
          }}
        >
          <ArrowDown size={17} color="var(--accent)" />
        </button>
      </div>
    </div>
  );
}
