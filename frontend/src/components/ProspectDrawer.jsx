import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { buildOutreachTemplate, buildLinkedInTemplate } from '../utils/outreachTemplate';
import { X, Globe, Sparkles, Sliders, Wrench, Send, Trash2, CheckCircle2, AlertTriangle, ExternalLink } from 'lucide-react';

const STAGES = [
  'Discovered', 'Researching', 'Qualified', 'Priority Prospect',
  'Contacted', 'Response Received', 'Meeting Scheduled', 'Demonstration',
  'Proposal Sent', 'Negotiation', 'Won', 'Lost'
];

export default function ProspectDrawer({ prospectId, onClose, onUpdated, health }) {
  const [tab, setTab] = useState('intel');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const [form, setForm] = useState({});
  const [solForm, setSolForm] = useState({
    title: '', identified_opportunity: '', supporting_evidence: '',
    proposed_solution: '', implementation_approach: '', expected_business_value: '',
    estimated_complexity: 'Medium', indicative_pricing: ''
  });
  const [outreachForm, setOutreachForm] = useState({ channel: 'Email', subject: '', message_body: '' });

  async function load() {
    setLoading(true);
    try {
      const res = await api(`/api/prospects/${prospectId}`);
      setData(res);
      setForm(res.prospect);
      if (res.solutions?.[0]) {
        setSolForm(res.solutions[0]);
      } else {
        setSolForm({
          title: `Custom Front-Office Solution for ${res.prospect.business_name}`,
          identified_opportunity: res.prospect.unverified_hypotheses || '',
          supporting_evidence: res.prospect.verified_observations || '',
          proposed_solution: '',
          implementation_approach: 'Week 1: Audit & Setup | Week 2: Integration | Week 3: Live & Training',
          expected_business_value: 'Faster patient response, fewer missed inquiries, lower front-desk load.',
          estimated_complexity: 'Medium',
          indicative_pricing: '$1,500–$2,400 setup + $200/mo'
        });
      }
      const cleanEmail = (res.prospect.public_email || '').includes('@') ? res.prospect.public_email : '';
      const tpl = buildOutreachTemplate(res.prospect);
      setOutreachForm({
        channel: 'Email',
        recipientEmail: cleanEmail,
        subject: tpl.subject,
        message_body: tpl.body
      });
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { if (prospectId) load(); }, [prospectId]);

  async function saveProspect(patch) {
    setBusy(true); setMsg(null);
    try {
      await api(`/api/prospects/${prospectId}`, { method: 'PATCH', body: patch });
      await load();
      onUpdated();
      setMsg({ type: 'ok', text: 'Saved to PostgreSQL.' });
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally { setBusy(false); }
  }

  async function runAudit() {
    setBusy(true); setMsg(null);
    try {
      await api(`/api/prospects/${prospectId}/audit`, { method: 'POST' });
      await load();
      onUpdated();
      setMsg({ type: 'ok', text: 'Live website audit completed and saved.' });
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally { setBusy(false); }
  }

  async function findLinkedIn() {
    setBusy(true); setMsg(null);
    try {
      const r = await api(`/api/prospects/${prospectId}/find-linkedin`, { method: 'POST' });
      await load();
      onUpdated();
      if (r.found) {
        setMsg({ type: 'ok', text: `LinkedIn found & saved: ${r.linkedin_url}` });
      } else {
        setMsg({ type: 'ok', text: 'No LinkedIn link embedded on homepage — use "Search LinkedIn" to look up and paste the URL.' });
      }
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally { setBusy(false); }
  }

  async function runAi(provider) {
    setBusy(true); setMsg(null);
    try {
      await api(`/api/prospects/${prospectId}/ai-analyze`, { method: 'POST', body: { provider } });
      await load();
      onUpdated();
      setMsg({ type: 'ok', text: `${provider.toUpperCase()} analysis saved.` });
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally { setBusy(false); }
  }

  async function saveSolution() {
    setBusy(true); setMsg(null);
    try {
      if (solForm.id) {
        await api(`/api/solutions/${solForm.id}`, { method: 'PATCH', body: solForm });
      } else {
        await api('/api/solutions', { method: 'POST', body: { ...solForm, prospect_id: prospectId } });
      }
      await load();
      onUpdated();
      setMsg({ type: 'ok', text: 'Solution saved to PostgreSQL.' });
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally { setBusy(false); }
  }

  async function createDraft() {
    setBusy(true); setMsg(null);
    try {
      await api('/api/outreach', { method: 'POST', body: { ...outreachForm, prospect_id: prospectId } });
      await load();
      onUpdated();
      setMsg({ type: 'ok', text: 'Outreach draft saved (requires explicit approval before sending).' });
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally { setBusy(false); }
  }

  async function approveAndSendEmail(outreachId) {
    const to = (outreachForm.recipientEmail || data?.prospect?.public_email || '').trim();
    if (!to || !to.includes('@')) {
      setMsg({ type: 'err', text: 'Please enter a valid recipient email address before sending.' });
      return;
    }
    if (!window.confirm(`Send this email from devteamgopi@gmail.com to ${to}?`)) return;
    setBusy(true); setMsg(null);
    try {
      const res = await api(`/api/outreach/${outreachId}/send`, {
        method: 'POST',
        body: { recipientEmail: to, explicitApproval: true }
      });
      await load();
      onUpdated();
      setMsg({ type: 'ok', text: `Email sent to ${res.to} via Gmail! Stage updated to Contacted.` });
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally { setBusy(false); }
  }

  function openLinkedInWithDraft(customBody) {
    const text = customBody || buildLinkedInTemplate(p);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    const url = p?.linkedin_url || `https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(`${p?.business_name || ''} ${p?.city || p?.country || ''}`.trim())}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setMsg({ type: 'ok', text: `Copied ${text.length}-char LinkedIn draft to clipboard & opened LinkedIn! Just press Ctrl+V in LinkedIn Message.` });
  }

  async function deleteProspect() {
    if (!window.confirm(`Permanently delete ${data?.prospect?.business_name}? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await api(`/api/prospects/${prospectId}`, { method: 'DELETE' });
      onUpdated();
      onClose();
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
      setBusy(false);
    }
  }

  const p = data?.prospect;
  const totalScore =
    Number(form.score_evidence || 0) + Number(form.score_relevance || 0) +
    Number(form.score_value || 0) + Number(form.score_feasibility || 0) +
    Number(form.score_accessibility || 0) + Number(form.score_commercial || 0);

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--accent)', fontWeight: 700 }}>
              {p?.prospect_code} • {p?.locality}, {p?.city}
            </div>
            <h2 style={{ margin: '4px 0', fontSize: '1.2rem' }}>{loading ? 'Loading...' : p?.business_name}</h2>
            {p && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                <span className={`badge ${p.opportunity_score >= 80 ? 'b-green' : p.opportunity_score >= 65 ? 'b-amber' : 'b-gray'}`}>
                  Score: {p.opportunity_score}/100 ({p.priority_classification})
                </span>
                <span className="badge b-blue">{p.pipeline_stage}</span>
                {p.website_url && <a href={p.website_url} target="_blank" rel="noreferrer" className="badge b-purple">Website <ExternalLink size={11} /></a>}
                {p.linkedin_url
                  ? <a href={p.linkedin_url} target="_blank" rel="noreferrer" className="badge b-blue">LinkedIn <ExternalLink size={11} /></a>
                  : <a href={`https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(`${p.business_name} ${p.city || p.country || ''}`)}`} target="_blank" rel="noreferrer" className="badge b-gray">Find LinkedIn <ExternalLink size={11} /></a>}
                <button type="button" className="badge b-green" style={{ border: 'none', cursor: 'pointer' }} onClick={() => openLinkedInWithDraft()}>
                  Copy DM & Open LinkedIn ↗
                </button>
                {p.google_maps_url && <a href={p.google_maps_url} target="_blank" rel="noreferrer" className="badge b-gray">Maps <ExternalLink size={11} /></a>}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-danger" onClick={deleteProspect} title="Delete prospect"><Trash2 size={14} /></button>
            <button className="btn" onClick={onClose}><X size={16} /></button>
          </div>
        </div>

        {msg && <div className={msg.type === 'err' ? 'alert-err' : 'alert-ok'}>{msg.text}</div>}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
          <button className={`btn ${tab === 'intel' ? 'btn-primary' : ''}`} onClick={() => setTab('intel')}><Globe size={14} /> Intel & Audit</button>
          <button className={`btn ${tab === 'score' ? 'btn-primary' : ''}`} onClick={() => setTab('score')}><Sliders size={14} /> Score ({totalScore})</button>
          <button className={`btn ${tab === 'ai' ? 'btn-primary' : ''}`} onClick={() => setTab('ai')}><Sparkles size={14} /> AI Analysis</button>
          <button className={`btn ${tab === 'solution' ? 'btn-primary' : ''}`} onClick={() => setTab('solution')}><Wrench size={14} /> Solution</button>
          <button className={`btn ${tab === 'crm' ? 'btn-primary' : ''}`} onClick={() => setTab('crm')}><Send size={14} /> Outreach & CRM</button>
        </div>

        {!loading && p && tab === 'intel' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong>Contact & Digital Presence</strong>
                <button className="btn btn-primary" disabled={busy} onClick={runAudit}>
                  <Globe size={14} /> {busy ? 'Auditing...' : 'Run Live Website Audit'}
                </button>
              </div>
              <div className="grid-2" style={{ gap: 10 }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Website URL</label>
                  <input className="input" value={form.website_url || ''} onChange={e => setForm({ ...form, website_url: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Public Email</label>
                  <input className="input" value={form.public_email || ''} onChange={e => setForm({ ...form, public_email: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Public Phone</label>
                  <input className="input" value={form.public_phone || ''} onChange={e => setForm({ ...form, public_phone: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Locality</label>
                  <input className="input" value={form.locality || ''} onChange={e => setForm({ ...form, locality: e.target.value })} />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>LinkedIn Profile / Company URL</label>
                  <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                    <input className="input" placeholder="https://www.linkedin.com/company/..." value={form.linkedin_url || ''} onChange={e => setForm({ ...form, linkedin_url: e.target.value })} />
                    <button type="button" className="btn" disabled={busy} onClick={findLinkedIn} style={{ whiteSpace: 'nowrap' }}>
                      {busy ? 'Scanning...' : 'Scan Website'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <strong style={{ color: 'var(--green)' }}><CheckCircle2 size={14} /> Verified Observations (Evidence)</strong>
              <textarea rows={3} className="input" style={{ marginTop: 6 }} value={form.verified_observations || ''} onChange={e => setForm({ ...form, verified_observations: e.target.value })} />
              <div style={{ marginTop: 10 }}>
                <strong style={{ color: 'var(--amber)' }}><AlertTriangle size={14} /> Unverified Hypotheses (Confirm on Call)</strong>
                <textarea rows={2} className="input" style={{ marginTop: 6 }} value={form.unverified_hypotheses || ''} onChange={e => setForm({ ...form, unverified_hypotheses: e.target.value })} />
              </div>
              <div style={{ marginTop: 10 }}>
                <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Customer Review Themes</label>
                <textarea rows={2} className="input" style={{ marginTop: 4 }} value={form.review_themes || ''} onChange={e => setForm({ ...form, review_themes: e.target.value })} />
              </div>
              <button className="btn btn-primary" style={{ marginTop: 10 }} disabled={busy} onClick={() => saveProspect({
                website_url: form.website_url, linkedin_url: form.linkedin_url, public_email: form.public_email, public_phone: form.public_phone,
                locality: form.locality, verified_observations: form.verified_observations,
                unverified_hypotheses: form.unverified_hypotheses, review_themes: form.review_themes
              })}>Save Research Profile</button>
            </div>

            {data.audits?.length > 0 && (
              <div className="card">
                <strong>Latest Live Audit ({new Date(data.audits[0].audited_at).toLocaleString()})</strong>
                <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 6 }}>
                  Status: {data.audits[0].http_status || 'Error'} | SSL: {String(data.audits[0].ssl_valid)} | Mobile: {String(data.audits[0].mobile_viewport)} | WhatsApp: {String(data.audits[0].has_whatsapp)} | Booking Tools: {(data.audits[0].booking_tools || []).join(', ') || 'None'}
                  {data.audits[0].error_message && <div className="alert-err" style={{ marginTop: 6 }}>{data.audits[0].error_message}</div>}
                </div>
              </div>
            )}
          </div>
        )}

        {!loading && p && tab === 'score' && (
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong>Explainable Opportunity Score: {totalScore}/100</strong>
              <span className={`badge ${totalScore >= 80 ? 'b-green' : totalScore >= 65 ? 'b-amber' : 'b-gray'}`}>
                {totalScore >= 80 ? 'Priority A' : totalScore >= 65 ? 'Priority B' : totalScore >= 50 ? 'Priority C' : 'Low Priority'}
              </span>
            </div>
            {[
              ['score_evidence', 'Evidence of Digital Opportunity', 25],
              ['score_relevance', 'Business Relevance of Solution', 20],
              ['score_value', 'Potential Operational Value', 20],
              ['score_feasibility', 'Technical Feasibility (Remote)', 15],
              ['score_accessibility', 'Decision-Maker Accessibility', 10],
              ['score_commercial', 'Commercial Potential', 10],
            ].map(([k, lbl, max]) => (
              <div key={k} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                  <span>{lbl}</span>
                  <strong>{form[k] || 0} / {max}</strong>
                </div>
                <input type="range" min={0} max={max} value={form[k] || 0} onChange={e => setForm({ ...form, [k]: Number(e.target.value) })} style={{ width: '100%' }} />
              </div>
            ))}
            <button className="btn btn-primary" disabled={busy} onClick={() => saveProspect({
              score_evidence: Number(form.score_evidence || 0),
              score_relevance: Number(form.score_relevance || 0),
              score_value: Number(form.score_value || 0),
              score_feasibility: Number(form.score_feasibility || 0),
              score_accessibility: Number(form.score_accessibility || 0),
              score_commercial: Number(form.score_commercial || 0),
            })}>Save Score & Reclassify</button>
          </div>
        )}

        {!loading && p && tab === 'ai' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong>AI Intelligence Workspace</strong>
                  <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                    Gemini: {health?.integrations?.gemini ? 'Configured' : 'Key missing (Settings)'} | Claude: {health?.integrations?.claude ? 'Configured' : 'Key missing (Settings)'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-primary" disabled={busy} onClick={() => runAi('gemini')}>Run Gemini</button>
                  <button className="btn" disabled={busy} onClick={() => runAi('claude')}>Run Claude</button>
                </div>
              </div>
            </div>
            {data.analyses?.length === 0 ? (
              <div className="card" style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>
                No live AI analyses saved yet for this prospect. Configure `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` in Settings and click Run.
              </div>
            ) : (
              <div className="grid-2">
                {data.analyses.map(a => (
                  <div key={a.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span className="badge b-blue">{a.provider} ({a.model_name})</span>
                      <span style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>{new Date(a.created_at).toLocaleString()}</span>
                    </div>
                    <pre style={{ whiteSpace: 'pre-wrap', fontSize: '0.8rem', fontFamily: 'inherit', margin: 0, color: '#cbd5e1' }}>{a.output_markdown}</pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!loading && p && tab === 'solution' && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong>Custom Solution Builder</strong>
            <input className="input" placeholder="Solution Title" value={solForm.title || ''} onChange={e => setSolForm({ ...solForm, title: e.target.value })} />
            <textarea rows={2} className="input" placeholder="Identified Opportunity" value={solForm.identified_opportunity || ''} onChange={e => setSolForm({ ...solForm, identified_opportunity: e.target.value })} />
            <textarea rows={2} className="input" placeholder="Supporting Evidence" value={solForm.supporting_evidence || ''} onChange={e => setSolForm({ ...solForm, supporting_evidence: e.target.value })} />
            <textarea rows={2} className="input" placeholder="Proposed Solution & Features" value={solForm.proposed_solution || ''} onChange={e => setSolForm({ ...solForm, proposed_solution: e.target.value })} />
            <div className="grid-2">
              <input className="input" placeholder="Estimated Complexity" value={solForm.estimated_complexity || ''} onChange={e => setSolForm({ ...solForm, estimated_complexity: e.target.value })} />
              <input className="input" placeholder="Indicative Pricing" value={solForm.indicative_pricing || ''} onChange={e => setSolForm({ ...solForm, indicative_pricing: e.target.value })} />
            </div>
            <button className="btn btn-primary" disabled={busy} onClick={saveSolution}>Save Custom Solution</button>
          </div>
        )}

        {!loading && p && tab === 'crm' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="card">
              <strong>CRM Pipeline Stage & Follow-Up</strong>
              <div className="grid-2" style={{ marginTop: 8 }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Stage</label>
                  <select value={form.pipeline_stage || 'Discovered'} onChange={e => setForm({ ...form, pipeline_stage: e.target.value })}>
                    {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Next Action</label>
                  <input className="input" value={form.next_action || ''} onChange={e => setForm({ ...form, next_action: e.target.value })} />
                </div>
              </div>
              <button className="btn btn-primary" style={{ marginTop: 10 }} disabled={busy} onClick={() => saveProspect({
                pipeline_stage: form.pipeline_stage, next_action: form.next_action, notes: form.notes
              })}>Update CRM Stage</button>
            </div>

            <div className="card">
              <strong>Create Personalized Outreach Draft (Manual Approval Required)</strong>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: 4 }}>
                Sender: <strong>{health?.integrations?.smtpUser || 'devteamgopi@gmail.com'}</strong> ({health?.integrations?.smtp ? 'Gmail SMTP Ready' : 'SMTP Not Configured'})
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr 1fr', gap: 8, marginTop: 8 }}>
                <select value={outreachForm.channel} onChange={e => {
                  const ch = e.target.value;
                  if (ch === 'LinkedIn') {
                    setOutreachForm({ ...outreachForm, channel: ch, message_body: buildLinkedInTemplate(p) });
                  } else if (ch === 'Email') {
                    const tpl = buildOutreachTemplate(p);
                    setOutreachForm({ ...outreachForm, channel: ch, subject: tpl.subject, message_body: tpl.body });
                  } else {
                    setOutreachForm({ ...outreachForm, channel: ch });
                  }
                }}>
                  <option>Email</option>
                  <option>LinkedIn</option>
                  <option>WhatsApp</option>
                </select>
                <input className="input" placeholder="Recipient Email" value={outreachForm.recipientEmail || ''} onChange={e => setOutreachForm({ ...outreachForm, recipientEmail: e.target.value })} />
                <input className="input" placeholder="Subject" value={outreachForm.subject} onChange={e => setOutreachForm({ ...outreachForm, subject: e.target.value })} />
              </div>
              <textarea rows={7} className="input" style={{ marginTop: 8 }} value={outreachForm.message_body} onChange={e => setOutreachForm({ ...outreachForm, message_body: e.target.value })} />
              {msg && <div className={msg.type === 'err' ? 'alert-err' : 'alert-ok'} style={{ marginTop: 8 }}>{msg.text}</div>}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <button className="btn btn-primary" disabled={busy} onClick={createDraft}>Save Outreach Draft</button>
                <button type="button" className="btn" onClick={() => openLinkedInWithDraft(outreachForm.channel === 'LinkedIn' ? outreachForm.message_body : buildLinkedInTemplate(p))}>
                  Copy Draft & Open LinkedIn ↗
                </button>
              </div>
            </div>

            {data.outreach?.map(o => (
              <div key={o.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="badge b-purple">{o.channel} • {o.approval_status}</span>
                  {o.approval_status === 'Draft - Needs Approval' && o.channel === 'Email' && (
                    <button className="btn btn-primary" disabled={busy} onClick={() => approveAndSendEmail(o.id)}>Approve & Send via Gmail</button>
                  )}
                </div>
                <div style={{ fontWeight: 600, marginTop: 6, fontSize: '0.85rem' }}>{o.subject}</div>
                <pre style={{ whiteSpace: 'pre-wrap', fontSize: '0.8rem', fontFamily: 'inherit', color: 'var(--muted)' }}>{o.message_body}</pre>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
