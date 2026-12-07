const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const { pool, checkHealth, createRealtimeClient } = require('./db');

function getMailTransporter() {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Serve interactive demos from workspace /demos
app.use('/demos', express.static(path.join(__dirname, '..', 'demos')));

// Serve built React frontend if present
const clientDist = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
}

// ---------- SSE Realtime (PostgreSQL LISTEN/NOTIFY) ----------
const sseClients = new Set();
let rtClient = null;
let rtStatus = { connected: false, lastError: null };

async function initRealtimeListener() {
  try {
    if (rtClient) {
      await rtClient.end().catch(() => {});
    }
    rtClient = createRealtimeClient();
    if (!rtClient) {
      rtStatus = { connected: false, lastError: 'REALTIME_DATABASE_URL not configured' };
      return;
    }
    rtClient.on('error', (err) => {
      rtStatus = { connected: false, lastError: err.message };
      setTimeout(initRealtimeListener, 5000);
    });
    await rtClient.connect();
    await rtClient.query('LISTEN client_acq_events');
    rtStatus = { connected: true, lastError: null };
    rtClient.on('notification', (msg) => {
      const payload = msg.payload || '{}';
      for (const res of sseClients) {
        res.write(`event: db_change\ndata: ${payload}\n\n`);
      }
    });
  } catch (err) {
    rtStatus = { connected: false, lastError: err.message };
    setTimeout(initRealtimeListener, 5000);
  }
}

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, realtime: rtStatus })}\n\n`);
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

// Helper: log activity
async function logActivity(eventType, entityType, entityId, summary) {
  try {
    await pool.query(
      'INSERT INTO client_acquisition.activity_feed (event_type, entity_type, entity_id, summary) VALUES ($1,$2,$3,$4)',
      [eventType, entityType, entityId, summary]
    );
  } catch (_) {}
}

// ---------- 1. Health & Settings ----------
app.get('/api/health', async (req, res) => {
  const health = await checkHealth();
  res.status(health.ok ? 200 : 503).json({
    ...health,
    realtime: rtStatus,
    integrations: {
      googlePlaces: Boolean(process.env.GOOGLE_PLACES_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      claude: Boolean(process.env.ANTHROPIC_API_KEY),
      smtp: Boolean(process.env.SMTP_USER && process.env.SMTP_PASS),
      smtpUser: process.env.SMTP_USER || null,
    },
  });
});

app.post('/api/settings/test-smtp', async (req, res) => {
  const transporter = getMailTransporter();
  if (!transporter) return res.status(400).json({ ok: false, error: 'SMTP_USER or SMTP_PASS is not configured in app/.env' });
  try {
    await transporter.verify();
    res.json({ ok: true, user: process.env.SMTP_USER });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

app.post('/api/settings/send-test-email', async (req, res) => {
  const transporter = getMailTransporter();
  if (!transporter) return res.status(400).json({ ok: false, error: 'SMTP_USER or SMTP_PASS is not configured in app/.env' });
  const to = (req.body?.to || '').trim();
  if (!to || !to.includes('@')) return res.status(400).json({ ok: false, error: 'Valid recipient email is required.' });
  try {
    const senderName = process.env.SENDER_NAME || 'Gopi | Software Engineer & AI Automation Specialist';
    const info = await transporter.sendMail({
      from: `"${senderName}" <${process.env.SMTP_USER}>`,
      to,
      subject: 'Quick software & patient-flow note (Test Email from Command Centre)',
      text: `Hi Gopi,\n\nThis is a deliverability test sent from your Global Client Acquisition Command Centre (${process.env.SMTP_USER}).\n\nSender Profile:\nGopi — Software Engineer & AI Automation Specialist\ndevteamgopi@gmail.com\n\nBest regards,\nGopi`,
    });
    await logActivity('email_test', 'settings', null, `Sent deliverability test email from ${process.env.SMTP_USER} to ${to}`);
    res.json({ ok: true, to, messageId: info.messageId, response: info.response });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

app.post('/api/settings/keys', async (req, res) => {
  const { googlePlacesApiKey, geminiApiKey, anthropicApiKey } = req.body || {};
  const envPath = path.join(__dirname, '.env');
  let lines = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8').split(/\r?\n/) : [];
  const updateKey = (key, val) => {
    if (typeof val !== 'string' || !val.trim()) return;
    process.env[key] = val.trim();
    const idx = lines.findIndex((l) => l.startsWith(`${key}=`));
    if (idx >= 0) lines[idx] = `${key}=${val.trim()}`;
    else lines.push(`${key}=${val.trim()}`);
  };
  updateKey('GOOGLE_PLACES_API_KEY', googlePlacesApiKey);
  updateKey('GEMINI_API_KEY', geminiApiKey);
  updateKey('ANTHROPIC_API_KEY', anthropicApiKey);
  fs.writeFileSync(envPath, lines.filter((l, i, arr) => l !== '' || i < arr.length - 1).join('\n') + '\n', 'utf8');
  await logActivity('settings', 'config', null, 'Updated integration API key configuration');
  res.json({
    ok: true,
    integrations: {
      googlePlaces: Boolean(process.env.GOOGLE_PLACES_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      claude: Boolean(process.env.ANTHROPIC_API_KEY),
      smtp: Boolean(process.env.SMTP_USER && process.env.SMTP_PASS),
      smtpUser: process.env.SMTP_USER || null,
    },
  });
});

app.post('/api/settings/test-smtp', async (req, res) => {
  const transporter = getMailTransporter();
  if (!transporter) return res.status(400).json({ ok: false, error: 'SMTP_USER or SMTP_PASS is not configured in app/.env' });
  try {
    await transporter.verify();
    res.json({ ok: true, user: process.env.SMTP_USER });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

app.post('/api/settings/send-test-email', async (req, res) => {
  const transporter = getMailTransporter();
  if (!transporter) return res.status(400).json({ ok: false, error: 'SMTP_USER or SMTP_PASS is not configured in app/.env' });
  const to = (req.body?.to || '').trim();
  if (!to || !to.includes('@')) return res.status(400).json({ ok: false, error: 'Valid recipient email is required.' });
  try {
    const senderName = process.env.SENDER_NAME || 'Gopi | Software Engineer & AI Automation Specialist';
    const info = await transporter.sendMail({
      from: `"${senderName}" <${process.env.SMTP_USER}>`,
      to,
      subject: 'Quick software & patient-flow note (Test Email from Command Centre)',
      text: `Hi Gopi,\n\nThis is a deliverability test sent from your Global Client Acquisition Command Centre (${process.env.SMTP_USER}).\n\nSender Profile:\nGopi — Software Engineer & AI Automation Specialist\ndevteamgopi@gmail.com\n\nBest regards,\nGopi`,
    });
    await logActivity('email_test', 'settings', null, `Sent deliverability test email from ${process.env.SMTP_USER} to ${to}`);
    res.json({ ok: true, to, messageId: info.messageId, response: info.response });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

// ---------- 2. Executive Dashboard ----------
app.get('/api/dashboard', async (req, res) => {
  try {
    const metricsQ = await pool.query(`
      SELECT
        COUNT(*)::int AS total_discovered,
        COUNT(*) FILTER (WHERE pipeline_stage <> 'Discovered' OR verified_observations IS NOT NULL AND verified_observations <> '')::int AS businesses_researched,
        COUNT(*) FILTER (WHERE pipeline_stage IN ('Qualified','Priority Prospect','Contacted','Response Received','Meeting Scheduled','Demonstration','Proposal Sent','Negotiation','Won'))::int AS businesses_qualified,
        COUNT(*) FILTER (WHERE priority_classification = 'Priority A')::int AS high_priority_opportunities,
        COUNT(*) FILTER (WHERE opportunity_score = 0 OR verified_observations IS NULL OR verified_observations = '')::int AS requiring_deeper_analysis,
        COUNT(*) FILTER (WHERE pipeline_stage IN ('Contacted','Response Received','Meeting Scheduled','Demonstration','Proposal Sent','Negotiation','Won'))::int AS prospects_contacted,
        COUNT(*) FILTER (WHERE pipeline_stage IN ('Response Received','Meeting Scheduled','Demonstration','Proposal Sent','Negotiation','Won'))::int AS responses_received,
        COUNT(*) FILTER (WHERE pipeline_stage IN ('Meeting Scheduled','Demonstration','Proposal Sent','Negotiation','Won'))::int AS meetings_scheduled,
        COUNT(*) FILTER (WHERE pipeline_stage IN ('Proposal Sent','Negotiation','Won'))::int AS proposals_submitted,
        COUNT(*) FILTER (WHERE pipeline_stage = 'Won')::int AS paying_clients_acquired
      FROM client_acquisition.prospects
    `);
    const solCountQ = await pool.query('SELECT COUNT(*)::int AS solutions_proposed FROM client_acquisition.solutions');
    const stageQ = await pool.query(`
      SELECT pipeline_stage AS stage, COUNT(*)::int AS count
      FROM client_acquisition.prospects
      GROUP BY pipeline_stage
      ORDER BY count DESC
    `);
    const localityQ = await pool.query(`
      SELECT COALESCE(locality, city) AS locality, COUNT(*)::int AS count
      FROM client_acquisition.prospects
      GROUP BY COALESCE(locality, city)
      ORDER BY count DESC
      LIMIT 12
    `);
    const priorityQ = await pool.query(`
      SELECT priority_classification AS priority, COUNT(*)::int AS count
      FROM client_acquisition.prospects
      GROUP BY priority_classification
    `);
    const activityQ = await pool.query(`
      SELECT id, event_type, entity_type, entity_id, summary, created_at
      FROM client_acquisition.activity_feed
      ORDER BY created_at DESC
      LIMIT 15
    `);
    const topOppsQ = await pool.query(`
      SELECT p.id, p.prospect_code, p.business_name, p.country, p.city, p.locality, p.industry,
             p.public_email, p.public_phone, p.website_url, p.opportunity_score, p.priority_classification,
             p.pipeline_stage, p.verified_observations, p.unverified_hypotheses, p.next_action,
             (SELECT s.title FROM client_acquisition.solutions s WHERE s.prospect_id = p.id ORDER BY s.id DESC LIMIT 1) AS proposed_solution
      FROM client_acquisition.prospects p
      WHERE p.opportunity_score >= 65
      ORDER BY p.opportunity_score DESC, p.id ASC
      LIMIT 10
    `);

    res.json({
      metrics: { ...metricsQ.rows[0], ...solCountQ.rows[0], target_clients: 2 },
      byStage: stageQ.rows,
      byLocality: localityQ.rows,
      byPriority: priorityQ.rows,
      activity: activityQ.rows,
      highValueOpportunities: topOppsQ.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 3. Countries & Industries ----------
app.get('/api/countries', async (req, res) => {
  try {
    const q = await pool.query(`
      SELECT c.*,
        (SELECT COUNT(*)::int FROM client_acquisition.prospects p WHERE LOWER(p.country) = LOWER(c.code) OR LOWER(p.country) = LOWER(c.name)) AS prospect_count
      FROM client_acquisition.countries c
      ORDER BY c.total_score DESC
    `);
    res.json(q.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/industries', async (req, res) => {
  try {
    const q = await pool.query(`
      SELECT i.*,
        (SELECT COUNT(*)::int FROM client_acquisition.prospects p WHERE LOWER(p.industry) = LOWER(i.name)) AS prospect_count
      FROM client_acquisition.industries i
      ORDER BY i.total_score DESC
    `);
    res.json(q.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 4. Prospects CRUD + Search/Filter/Pagination ----------
app.get('/api/prospects', async (req, res) => {
  try {
    const {
      search = '',
      country = '',
      city = '',
      industry = '',
      priority = '',
      stage = '',
      sort = 'score_desc',
      page = 1,
      limit = 25,
    } = req.query;

    const where = [];
    const params = [];
    if (search) {
      params.push(`%${search}%`);
      where.push(`(business_name ILIKE $${params.length} OR locality ILIKE $${params.length} OR prospect_code ILIKE $${params.length} OR website_url ILIKE $${params.length})`);
    }
    if (country) { params.push(country); where.push(`country = $${params.length}`); }
    if (city) { params.push(city); where.push(`city = $${params.length}`); }
    if (industry) { params.push(industry); where.push(`industry = $${params.length}`); }
    if (priority) { params.push(priority); where.push(`priority_classification = $${params.length}`); }
    if (stage) { params.push(stage); where.push(`pipeline_stage = $${params.length}`); }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const orderSql =
      sort === 'name_asc' ? 'ORDER BY business_name ASC' :
      sort === 'recent' ? 'ORDER BY updated_at DESC' :
      sort === 'rating_desc' ? 'ORDER BY rating DESC NULLS LAST' :
      'ORDER BY opportunity_score DESC, id ASC';

    const pageNum = Math.max(1, Number(page) || 1);
    const lim = Math.min(200, Math.max(1, Number(limit) || 25));
    const offset = (pageNum - 1) * lim;

    const totalQ = await pool.query(`SELECT COUNT(*)::int AS total FROM client_acquisition.prospects ${whereSql}`, params);
    params.push(lim, offset);
    const rowsQ = await pool.query(
      `SELECT * FROM client_acquisition.prospects ${whereSql} ${orderSql} LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({
      total: totalQ.rows[0].total,
      page: pageNum,
      limit: lim,
      items: rowsQ.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/prospects/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const pQ = await pool.query('SELECT * FROM client_acquisition.prospects WHERE id = $1', [id]);
    if (pQ.rowCount === 0) return res.status(404).json({ error: 'Prospect not found' });

    const [audits, analyses, solutions, outreach, demos] = await Promise.all([
      pool.query('SELECT * FROM client_acquisition.website_audits WHERE prospect_id = $1 ORDER BY audited_at DESC', [id]),
      pool.query('SELECT * FROM client_acquisition.ai_analyses WHERE prospect_id = $1 ORDER BY created_at DESC', [id]),
      pool.query('SELECT * FROM client_acquisition.solutions WHERE prospect_id = $1 ORDER BY updated_at DESC', [id]),
      pool.query('SELECT * FROM client_acquisition.outreach_logs WHERE prospect_id = $1 ORDER BY created_at DESC', [id]),
      pool.query('SELECT * FROM client_acquisition.demonstrations WHERE prospect_id = $1 ORDER BY created_at DESC', [id]),
    ]);

    res.json({
      prospect: pQ.rows[0],
      audits: audits.rows,
      analyses: analyses.rows,
      solutions: solutions.rows,
      outreach: outreach.rows,
      demos: demos.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/prospects', async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.business_name) return res.status(400).json({ error: 'business_name is required' });
    const cntQ = await pool.query('SELECT COUNT(*)::int + 1 AS next_num FROM client_acquisition.prospects');
    const code = b.prospect_code || `MAN-${String(cntQ.rows[0].next_num).padStart(3, '0')}`;
    const q = await pool.query(`
      INSERT INTO client_acquisition.prospects (
        prospect_code, business_name, country, city, locality, industry, business_category,
        google_maps_url, website_url, public_email, public_phone, address, pipeline_stage, notes, source_type
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'manual')
      RETURNING *
    `, [
      code, b.business_name, b.country || 'UAE', b.city || 'Dubai', b.locality || '',
      b.industry || 'Dental Clinics', b.business_category || b.industry || 'Service business',
      b.google_maps_url || '', b.website_url || '', b.public_email || '', b.public_phone || '',
      b.address || '', b.pipeline_stage || 'Discovered', b.notes || ''
    ]);
    await logActivity('prospect', 'prospect', q.rows[0].id, `Added new prospect: ${q.rows[0].business_name}`);
    res.status(201).json(q.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/prospects/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const allowed = [
      'business_name','country','city','locality','industry','business_category',
      'google_maps_url','website_url','linkedin_url','public_email','public_phone','address',
      'rating','review_count','review_themes','digital_presence','digital_services',
      'operational_opportunities','verified_observations','unverified_hypotheses',
      'score_evidence','score_relevance','score_value','score_feasibility',
      'score_accessibility','score_commercial','priority_classification',
      'pipeline_stage','next_action','follow_up_date','last_contact_date','notes'
    ];
    const sets = [];
    const vals = [];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        vals.push(typeof req.body[key] === 'object' && req.body[key] !== null ? JSON.stringify(req.body[key]) : req.body[key]);
        sets.push(`${key} = $${vals.length}`);
      }
    }
    if (!sets.length) return res.status(400).json({ error: 'No updatable fields provided' });

    // Auto-compute priority_classification if any score_ field was updated and priority wasn't explicitly forced
    vals.push(id);
    const upQ = await pool.query(
      `UPDATE client_acquisition.prospects SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${vals.length} RETURNING *`,
      vals
    );
    if (upQ.rowCount === 0) return res.status(404).json({ error: 'Prospect not found' });

    let updated = upQ.rows[0];
    const autoPri =
      updated.opportunity_score >= 80 ? 'Priority A' :
      updated.opportunity_score >= 65 ? 'Priority B' :
      updated.opportunity_score >= 50 ? 'Priority C' :
      updated.opportunity_score > 0 ? 'Low Priority' : 'Unscored';

    if (autoPri !== updated.priority_classification && req.body.priority_classification === undefined) {
      const p2 = await pool.query(
        'UPDATE client_acquisition.prospects SET priority_classification = $1 WHERE id = $2 RETURNING *',
        [autoPri, id]
      );
      updated = p2.rows[0];
    }

    await logActivity('update', 'prospect', id, `Updated ${updated.business_name} (Stage: ${updated.pipeline_stage}, Score: ${updated.opportunity_score})`);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/prospects/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const del = await pool.query('DELETE FROM client_acquisition.prospects WHERE id = $1 RETURNING business_name', [id]);
    if (del.rowCount === 0) return res.status(404).json({ error: 'Prospect not found' });
    await logActivity('delete', 'prospect', id, `Deleted prospect: ${del.rows[0].business_name}`);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 5. Google Places API Discovery ----------
app.post('/api/discovery/google-places', async (req, res) => {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    return res.status(400).json({
      error: 'GOOGLE_PLACES_API_KEY is not configured. Add it in Settings or app/.env to run live Google Places discovery. No fake records were created.',
      missingKey: 'GOOGLE_PLACES_API_KEY',
    });
  }
  const { country = 'UAE', city = 'Dubai', locality = '', industry = 'Restaurants', category = '', targetCount = 20 } = req.body || {};
  const queryText = `${category || industry} in ${locality ? locality + ', ' : ''}${city}, ${country}`;
  try {
    const searchUrl = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(queryText)}&key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(searchUrl);
    const data = await resp.json();
    if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
      return res.status(502).json({ error: `Google Places API error: ${data.status} ${data.error_message || ''}` });
    }
    const places = (data.results || []).slice(0, Math.min(60, Number(targetCount) || 20));
    let inserted = 0;
    let skipped = 0;
    for (const p of places) {
      const dup = await pool.query(
        'SELECT id FROM client_acquisition.prospects WHERE google_place_id = $1 OR (LOWER(business_name) = LOWER($2) AND LOWER(city) = LOWER($3))',
        [p.place_id, p.name, city]
      );
      if (dup.rowCount > 0) { skipped++; continue; }

      // Fetch Place Details for website & phone
      let website = '';
      let phone = '';
      try {
        const detUrl = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(p.place_id)}&fields=website,formatted_phone_number,url&key=${encodeURIComponent(apiKey)}`;
        const dResp = await fetch(detUrl);
        const dJson = await dResp.json();
        website = dJson.result?.website || '';
        phone = dJson.result?.formatted_phone_number || '';
      } catch (_) {}

      const cntQ = await pool.query('SELECT COUNT(*)::int + 1 AS n FROM client_acquisition.prospects');
      const code = `GPL-${String(cntQ.rows[0].n).padStart(3, '0')}`;
      await pool.query(`
        INSERT INTO client_acquisition.prospects (
          prospect_code, business_name, country, city, locality, industry, business_category,
          google_maps_url, google_place_id, website_url, public_phone, address, rating, review_count, source_type
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'google_places_api')
      `, [
        code, p.name, country, city, locality || city, industry, category || industry,
        `https://www.google.com/maps/place/?q=place_id:${p.place_id}`, p.place_id,
        website, phone, p.formatted_address || '', p.rating || null, p.user_ratings_total || null
      ]);
      inserted++;
    }
    await logActivity('discovery', 'prospect', null, `Google Places discovery "${queryText}": ${inserted} added, ${skipped} duplicates skipped`);
    res.json({ ok: true, query: queryText, inserted, skipped, totalReturned: places.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 6. Live Website Audit ----------
app.post('/api/prospects/:id/audit', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const pQ = await pool.query('SELECT * FROM client_acquisition.prospects WHERE id = $1', [id]);
    if (pQ.rowCount === 0) return res.status(404).json({ error: 'Prospect not found' });
    const prospect = pQ.rows[0];
    if (!prospect.website_url) return res.status(400).json({ error: 'Prospect has no website_url to audit' });

    const auditRec = {
      url_tested: prospect.website_url,
      http_status: null,
      final_url: null,
      ssl_valid: prospect.website_url.startsWith('https://'),
      mobile_viewport: false,
      page_title: '',
      emails_found: [],
      has_whatsapp: false,
      booking_tools: [],
      chat_tools: [],
      socials_found: [],
      has_form: false,
      has_book_cta: false,
      error_message: null,
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const resp = await fetch(prospect.website_url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ClientAcqAudit/1.0)' },
      });
      clearTimeout(timer);
      auditRec.http_status = resp.status;
      auditRec.final_url = resp.url;
      auditRec.ssl_valid = resp.url.startsWith('https://');
      const html = await resp.text();
      const low = html.toLowerCase();
      const titleM = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      auditRec.page_title = titleM ? titleM[1].replace(/\s+/g, ' ').trim().slice(0, 140) : '';
      auditRec.mobile_viewport = low.includes('name="viewport"') || low.includes("name='viewport'");
      const rawEmails = html.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
      auditRec.emails_found = [...new Set(rawEmails)].filter(e => !/example\.com|sentry|wixpress|\.png|\.jpg/i.test(e)).slice(0, 5);
      auditRec.has_whatsapp = ['wa.me/', 'api.whatsapp.com', 'whatsapp.com/send'].some(w => low.includes(w));
      auditRec.booking_tools = ['calendly', 'practo', 'okadoc', 'doctify', 'clinicea', 'pappyjoe', 'zoho', 'typeform', 'jotform', 'fresha', 'setmore'].filter(t => low.includes(t));
      auditRec.chat_tools = ['tawk.to', 'intercom', 'tidio', 'zendesk', 'crisp.chat', 'livechat', 'hubspot'].filter(t => low.includes(t));
      auditRec.socials_found = ['instagram.com', 'facebook.com', 'linkedin.com', 'tiktok.com', 'youtube.com'].filter(s => low.includes(s)).map(s => s.replace('.com', ''));
      const liMatch = html.match(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(?:company|in|school|showcase)\/[a-zA-Z0-9._~%-]+/i);
      auditRec.linkedin_url = liMatch ? liMatch[0].replace(/[/"']+$/, '') : '';
      auditRec.has_form = low.includes('<form');
      auditRec.has_book_cta = ['book appointment', 'book now', 'book a consultation', 'schedule'].some(k => low.includes(k));
    } catch (err) {
      auditRec.error_message = err.message;
      auditRec.ssl_valid = false;
    }

    const ins = await pool.query(`
      INSERT INTO client_acquisition.website_audits (
        prospect_id, url_tested, http_status, final_url, ssl_valid, mobile_viewport,
        page_title, emails_found, has_whatsapp, booking_tools, chat_tools, socials_found,
        has_form, has_book_cta, error_message
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10::jsonb,$11::jsonb,$12::jsonb,$13,$14,$15)
      RETURNING *
    `, [
      id, auditRec.url_tested, auditRec.http_status, auditRec.final_url, auditRec.ssl_valid,
      auditRec.mobile_viewport, auditRec.page_title, JSON.stringify(auditRec.emails_found),
      auditRec.has_whatsapp, JSON.stringify(auditRec.booking_tools), JSON.stringify(auditRec.chat_tools),
      JSON.stringify(auditRec.socials_found), auditRec.has_form, auditRec.has_book_cta, auditRec.error_message
    ]);

    const obs = auditRec.error_message
      ? `Live audit error on ${auditRec.url_tested}: ${auditRec.error_message}`
      : `HTTP ${auditRec.http_status} | SSL=${auditRec.ssl_valid} | Mobile=${auditRec.mobile_viewport} | WhatsApp=${auditRec.has_whatsapp} | BookingTools=${auditRec.booking_tools.join(',') || 'none'}`;

    await pool.query(`
      UPDATE client_acquisition.prospects
      SET digital_presence = $1::jsonb,
          digital_services = $2::jsonb,
          verified_observations = $3,
          public_email = CASE WHEN (public_email IS NULL OR public_email = '') AND $4 <> '' THEN $4 ELSE public_email END,
          linkedin_url = CASE WHEN (linkedin_url IS NULL OR linkedin_url = '') AND $6 <> '' THEN $6 ELSE linkedin_url END,
          updated_at = NOW()
      WHERE id = $5
    `, [
      JSON.stringify({ http_status: auditRec.http_status, ssl_valid: auditRec.ssl_valid, mobile_viewport: auditRec.mobile_viewport, error: auditRec.error_message }),
      JSON.stringify({ has_whatsapp: auditRec.has_whatsapp, booking_tools: auditRec.booking_tools, chat_tools: auditRec.chat_tools, has_form: auditRec.has_form, has_book_cta: auditRec.has_book_cta }),
      obs,
      auditRec.emails_found[0] || '',
      id,
      auditRec.linkedin_url || ''
    ]);

    await logActivity('audit', 'website_audit', id, `Audited website for ${prospect.business_name}: ${obs}`);
    res.json(ins.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/prospects/:id/find-linkedin', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const pQ = await pool.query('SELECT id, business_name, city, country, website_url, linkedin_url FROM client_acquisition.prospects WHERE id = $1', [id]);
    if (pQ.rowCount === 0) return res.status(404).json({ error: 'Prospect not found' });
    const p = pQ.rows[0];
    const searchUrl = `https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(`${p.business_name} ${p.city || p.country || ''}`.trim())}`;

    if (p.linkedin_url) {
      return res.json({ ok: true, found: true, linkedin_url: p.linkedin_url, search_url: searchUrl });
    }

    let foundUrl = '';
    if (p.website_url) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        const resp = await fetch(p.website_url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ClientAcqBot/1.0)' }
        });
        clearTimeout(timer);
        const html = await resp.text();
        const m = html.match(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(?:company|in|school|showcase)\/[a-zA-Z0-9._~%-]+/i);
        if (m) foundUrl = m[0].replace(/[/"']+$/, '');
      } catch (_) {}
    }

    if (foundUrl) {
      await pool.query('UPDATE client_acquisition.prospects SET linkedin_url = $1, updated_at = NOW() WHERE id = $2', [foundUrl, id]);
      await logActivity('enrich', 'prospect', id, `Found LinkedIn profile on website: ${foundUrl}`);
    }
    res.json({ ok: true, found: Boolean(foundUrl), linkedin_url: foundUrl || null, search_url: searchUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 7. AI Intelligence Workspace (Gemini & Claude) ----------
app.post('/api/prospects/:id/ai-analyze', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { provider = 'gemini', analysisType = 'full_opportunity_audit' } = req.body || {};
    const pQ = await pool.query('SELECT * FROM client_acquisition.prospects WHERE id = $1', [id]);
    if (pQ.rowCount === 0) return res.status(404).json({ error: 'Prospect not found' });
    const prospect = pQ.rows[0];
    const auditsQ = await pool.query('SELECT * FROM client_acquisition.website_audits WHERE prospect_id = $1 ORDER BY audited_at DESC LIMIT 1', [id]);

    const contextObj = {
      business_name: prospect.business_name,
      location: `${prospect.locality}, ${prospect.city}, ${prospect.country}`,
      industry: prospect.industry,
      website_url: prospect.website_url,
      public_email: prospect.public_email,
      public_phone: prospect.public_phone,
      rating: prospect.rating,
      review_count: prospect.review_count,
      review_themes: prospect.review_themes,
      verified_observations: prospect.verified_observations,
      latest_website_audit: auditsQ.rows[0] || null,
    };

    const prompt = `You are an elite B2B Digital Transformation & AI Automation Consultant.
Analyze ONLY the verified evidence below (do NOT invent unverified facts; clearly separate Verified Observations from Hypotheses Requiring Confirmation).
Task: ${analysisType}
Prospect Context:
${JSON.stringify(contextObj, null, 2)}

Provide concise structured sections:
1. Digital Presence & Missing Services
2. Verified Operational Gaps vs. Hypotheses
3. Recommended Custom Software / Automation Architecture (remote-deliverable without replacing core regulated EMR/ERP)
4. Estimated Complexity & Indicative Pricing
5. Discovery Call Validation Questions`;

    if (provider === 'gemini') {
      const key = process.env.GEMINI_API_KEY;
      if (!key) {
        return res.status(400).json({ error: 'GEMINI_API_KEY is not configured in Settings or app/.env. Cannot run live Gemini analysis.', missingKey: 'GEMINI_API_KEY', preparedPrompt: prompt });
      }
      const geminiModels = ['gemini-3.5-flash-lite', 'gemini-flash-latest'];
      let gJson = null;
      let usedModel = geminiModels[0];
      let gOk = false;
      for (const mName of geminiModels) {
        usedModel = mName;
        const gResp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${mName}:generateContent`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-goog-api-key': key,
          },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        });
        gJson = await gResp.json();
        if (gResp.ok) { gOk = true; break; }
        if (![400, 404, 429, 503].includes(gResp.status)) break;
      }
      if (!gOk) return res.status(502).json({ error: gJson?.error?.message || 'Gemini API error' });
      const text = gJson.candidates?.[0]?.content?.parts?.[0]?.text || 'No output returned.';
      const ins = await pool.query(
        'INSERT INTO client_acquisition.ai_analyses (prospect_id, provider, model_name, analysis_type, prompt_context, output_markdown, is_live_api) VALUES ($1,$2,$3,$4,$5,$6,TRUE) RETURNING *',
        [id, 'Gemini', usedModel, analysisType, JSON.stringify(contextObj), text]
      );
      await logActivity('ai', 'ai_analyses', id, `Generated live Gemini analysis for ${prospect.business_name}`);
      return res.json(ins.rows[0]);
    }

    if (provider === 'claude') {
      const key = process.env.ANTHROPIC_API_KEY;
      if (!key) {
        return res.status(400).json({ error: 'ANTHROPIC_API_KEY is not configured in Settings or app/.env. Cannot run live Claude analysis.', missingKey: 'ANTHROPIC_API_KEY', preparedPrompt: prompt });
      }
      const cResp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-3-5-sonnet-latest',
          max_tokens: 1200,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const cJson = await cResp.json();
      if (!cResp.ok) return res.status(502).json({ error: cJson.error?.message || 'Anthropic API error' });
      const text = cJson.content?.[0]?.text || 'No output returned.';
      const ins = await pool.query(
        'INSERT INTO client_acquisition.ai_analyses (prospect_id, provider, model_name, analysis_type, prompt_context, output_markdown, is_live_api) VALUES ($1,$2,$3,$4,$5,$6,TRUE) RETURNING *',
        [id, 'Claude', 'claude-3-5-sonnet-latest', analysisType, JSON.stringify(contextObj), text]
      );
      await logActivity('ai', 'ai_analyses', id, `Generated live Claude analysis for ${prospect.business_name}`);
      return res.json(ins.rows[0]);
    }

    res.status(400).json({ error: 'Unsupported provider. Use gemini or claude.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 8. Solutions, Demonstrations, Outreach & Proposals ----------
app.get('/api/solutions', async (req, res) => {
  try {
    const q = await pool.query(`
      SELECT s.*, p.business_name, p.prospect_code, p.country, p.city, p.locality, p.opportunity_score
      FROM client_acquisition.solutions s
      JOIN client_acquisition.prospects p ON p.id = s.prospect_id
      ORDER BY p.opportunity_score DESC, s.updated_at DESC
    `);
    res.json(q.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/solutions', async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.prospect_id || !b.title) return res.status(400).json({ error: 'prospect_id and title are required' });
    const q = await pool.query(`
      INSERT INTO client_acquisition.solutions (
        prospect_id, title, identified_opportunity, supporting_evidence, proposed_solution,
        features, implementation_approach, expected_business_value, estimated_complexity,
        indicative_pricing, validation_questions, status
      ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11::jsonb,$12)
      RETURNING *
    `, [
      b.prospect_id, b.title, b.identified_opportunity || '', b.supporting_evidence || '',
      b.proposed_solution || '', JSON.stringify(b.features || []), b.implementation_approach || '',
      b.expected_business_value || '', b.estimated_complexity || 'Medium', b.indicative_pricing || '',
      JSON.stringify(b.validation_questions || []), b.status || 'Proposed'
    ]);
    await logActivity('solution', 'solutions', b.prospect_id, `Created solution proposal: ${b.title}`);
    res.status(201).json(q.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/solutions/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body || {};
    const q = await pool.query(`
      UPDATE client_acquisition.solutions SET
        title = COALESCE($1, title),
        identified_opportunity = COALESCE($2, identified_opportunity),
        supporting_evidence = COALESCE($3, supporting_evidence),
        proposed_solution = COALESCE($4, proposed_solution),
        implementation_approach = COALESCE($5, implementation_approach),
        expected_business_value = COALESCE($6, expected_business_value),
        estimated_complexity = COALESCE($7, estimated_complexity),
        indicative_pricing = COALESCE($8, indicative_pricing),
        status = COALESCE($9, status),
        updated_at = NOW()
      WHERE id = $10 RETURNING *
    `, [
      b.title, b.identified_opportunity, b.supporting_evidence, b.proposed_solution,
      b.implementation_approach, b.expected_business_value, b.estimated_complexity,
      b.indicative_pricing, b.status, id
    ]);
    if (q.rowCount === 0) return res.status(404).json({ error: 'Solution not found' });
    res.json(q.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/demonstrations', async (req, res) => {
  try {
    const q = await pool.query(`
      SELECT d.*, p.business_name, p.prospect_code, p.locality, p.opportunity_score
      FROM client_acquisition.demonstrations d
      LEFT JOIN client_acquisition.prospects p ON p.id = d.prospect_id
      ORDER BY d.id ASC
    `);
    res.json(q.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/outreach', async (req, res) => {
  try {
    const q = await pool.query(`
      SELECT o.*, p.business_name, p.prospect_code, p.public_email, p.public_phone, p.pipeline_stage
      FROM client_acquisition.outreach_logs o
      JOIN client_acquisition.prospects p ON p.id = o.prospect_id
      ORDER BY o.created_at DESC
    `);
    res.json(q.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/outreach', async (req, res) => {
  try {
    const { prospect_id, channel = 'Email', subject = '', message_body } = req.body || {};
    if (!prospect_id || !message_body) return res.status(400).json({ error: 'prospect_id and message_body are required' });
    const q = await pool.query(`
      INSERT INTO client_acquisition.outreach_logs (prospect_id, channel, subject, message_body, approval_status)
      VALUES ($1,$2,$3,$4,'Draft - Needs Approval') RETURNING *
    `, [prospect_id, channel, subject, message_body]);
    await logActivity('outreach', 'outreach_logs', prospect_id, `Created ${channel} outreach draft (requires explicit approval)`);
    res.status(201).json(q.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/outreach/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { approval_status, response_status, response_notes, mark_contacted } = req.body || {};
    const q = await pool.query(`
      UPDATE client_acquisition.outreach_logs SET
        approval_status = COALESCE($1, approval_status),
        response_status = COALESCE($2, response_status),
        response_notes = COALESCE($3, response_notes),
        sent_at = CASE WHEN $4 = TRUE THEN NOW() ELSE sent_at END
      WHERE id = $5 RETURNING *
    `, [approval_status, response_status, response_notes, Boolean(mark_contacted), id]);
    if (q.rowCount === 0) return res.status(404).json({ error: 'Outreach log not found' });

    if (mark_contacted) {
      await pool.query(`
        UPDATE client_acquisition.prospects
        SET last_contact_date = CURRENT_DATE,
            pipeline_stage = CASE WHEN pipeline_stage IN ('Discovered','Researching','Qualified','Priority Prospect') THEN 'Contacted' ELSE pipeline_stage END,
            updated_at = NOW()
        WHERE id = $1
      `, [q.rows[0].prospect_id]);
      await logActivity('outreach', 'prospect', q.rows[0].prospect_id, `Marked outreach #${id} as sent & moved prospect to Contacted`);
    }
    res.json(q.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/outreach/:id/send', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { recipientEmail, explicitApproval } = req.body || {};
    if (!explicitApproval) {
      return res.status(400).json({ error: 'Explicit user approval is required before sending any email.' });
    }
    const transporter = getMailTransporter();
    if (!transporter) {
      return res.status(400).json({ error: 'SMTP_USER / SMTP_PASS not configured in app/.env.' });
    }
    const oQ = await pool.query(`
      SELECT o.*, p.business_name, p.public_email
      FROM client_acquisition.outreach_logs o
      JOIN client_acquisition.prospects p ON p.id = o.prospect_id
      WHERE o.id = $1
    `, [id]);
    if (oQ.rowCount === 0) return res.status(404).json({ error: 'Outreach draft not found' });
    const row = oQ.rows[0];
    const toEmail = (recipientEmail || row.public_email || '').trim();
    if (!toEmail || !toEmail.includes('@')) {
      return res.status(400).json({ error: 'No valid recipient email address found for this prospect. Please enter or enrich their email first.' });
    }

    const senderName = process.env.SENDER_NAME || 'Gopi | Software Engineer & AI Automation Specialist';
    const info = await transporter.sendMail({
      from: `"${senderName}" <${process.env.SMTP_USER}>`,
      to: toEmail,
      subject: row.subject || `Digital & Automation Idea for ${row.business_name}`,
      text: row.message_body,
    });

    const up = await pool.query(`
      UPDATE client_acquisition.outreach_logs
      SET approval_status = 'Approved & Sent',
          sent_at = NOW(),
          response_notes = COALESCE(response_notes, '') || $1
      WHERE id = $2 RETURNING *
    `, [`\nSent via Gmail (${toEmail}) | MessageId: ${info.messageId}`, id]);

    await pool.query(`
      UPDATE client_acquisition.prospects
      SET last_contact_date = CURRENT_DATE,
          pipeline_stage = CASE WHEN pipeline_stage IN ('Discovered','Researching','Qualified','Priority Prospect') THEN 'Contacted' ELSE pipeline_stage END,
          updated_at = NOW()
      WHERE id = $1
    `, [row.prospect_id]);

    await logActivity('email_sent', 'prospect', row.prospect_id, `Sent approved email from ${process.env.SMTP_USER} to ${toEmail} (${row.business_name})`);
    res.json({ ok: true, messageId: info.messageId, to: toEmail, outreach: up.rows[0] });
  } catch (err) {
    res.status(502).json({ error: `SMTP send failed: ${err.message}` });
  }
});

app.post('/api/email/send-manual', async (req, res) => {
  try {
    const { prospect_id, to, subject, body, explicitApproval } = req.body || {};
    if (!explicitApproval) {
      return res.status(400).json({ error: 'Explicit approval is required before sending.' });
    }
    const toEmail = (to || '').trim();
    if (!toEmail || !toEmail.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid recipient email address.' });
    }
    if (!subject || !body) {
      return res.status(400).json({ error: 'Subject and message body are required.' });
    }
    const transporter = getMailTransporter();
    if (!transporter) {
      return res.status(400).json({ error: 'SMTP_USER / SMTP_PASS not configured in app/.env.' });
    }

    const senderName = process.env.SENDER_NAME || 'Gopi | Software Engineer & AI Automation Specialist';
    const info = await transporter.sendMail({
      from: `"${senderName}" <${process.env.SMTP_USER}>`,
      to: toEmail,
      subject,
      text: body,
    });

    if (prospect_id) {
      const pid = Number(prospect_id);
      await pool.query(`
        INSERT INTO client_acquisition.outreach_logs (prospect_id, channel, subject, message_body, approval_status, sent_at, response_notes)
        VALUES ($1, 'Email', $2, $3, 'Approved & Sent', NOW(), $4)
      `, [pid, subject, body, `Sent manually via Gmail (${toEmail}) | MessageId: ${info.messageId}`]);

      await pool.query(`
        UPDATE client_acquisition.prospects
        SET last_contact_date = CURRENT_DATE,
            public_email = CASE WHEN (public_email IS NULL OR public_email = '') THEN $1 ELSE public_email END,
            pipeline_stage = CASE WHEN pipeline_stage IN ('Discovered','Researching','Qualified','Priority Prospect') THEN 'Contacted' ELSE pipeline_stage END,
            updated_at = NOW()
        WHERE id = $2
      `, [toEmail, pid]);
      await logActivity('email_sent', 'prospect', pid, `Sent manual email from ${process.env.SMTP_USER} to ${toEmail}`);
    } else {
      await logActivity('email_sent', 'manual', null, `Sent manual email from ${process.env.SMTP_USER} to ${toEmail}`);
    }

    res.json({ ok: true, to: toEmail, messageId: info.messageId });
  } catch (err) {
    res.status(502).json({ error: `SMTP send failed: ${err.message}` });
  }
});

// ---------- Personal Shopping List ----------
app.get('/api/shopping', async (req, res) => {
  try {
    await pool.query('ALTER TABLE client_acquisition.shopping_items ADD COLUMN IF NOT EXISTS include_in_order BOOLEAN DEFAULT TRUE');
    const q = await pool.query('SELECT * FROM client_acquisition.shopping_items ORDER BY sort_order ASC, id ASC');
    res.json(q.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/shopping/extract', async (req, res) => {
  try {
    const { url, hint } = req.body || {};
    if (!url || !/^https?:\/\//i.test(url)) return res.status(400).json({ error: 'Valid http/https product URL is required' });
    let platform = /flipkart/i.test(url) ? 'Flipkart' : /ajio/i.test(url) ? 'AJIO' : /(amazon|amzn\.in|amzn\.to)/i.test(url) ? 'Amazon' : /myntra/i.test(url) ? 'Myntra' : 'Web';
    let product_name = '', image_url = '', price_inr = 0, product_type = 'Apparel', size = 'L';
    let finalUrl = url;
    const badTitleRe = /access denied|503\s*-?\s*service unavailable|robot check|sorry!\s*something went wrong|^amazon\.in$|online shopping india|wow,\s*looks like all of india/i;
    const badImgRe = /fk-logo|0d59bf36-ce33-4b6e-8dae-a9d3a27c3511|favicon|sprite/i;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const r = await fetch(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-IN,en;q=0.9',
        }
      });
      clearTimeout(timer);
      if (r.url) {
        if (/flipkart/i.test(r.url)) platform = 'Flipkart';
        else if (/ajio/i.test(r.url)) platform = 'AJIO';
        else if (/amazon/i.test(r.url)) platform = 'Amazon';
        else if (/myntra/i.test(r.url)) platform = 'Myntra';
      }
      const html = await r.text();
      const ldMatches = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
      for (const m of ldMatches) {
        try {
          const j = JSON.parse(m.replace(/<script[^>]*>/i, '').replace(/<\/script>/i, ''));
          const obj = Array.isArray(j) ? j.find(x => x['@type'] === 'Product') : (j['@type'] === 'Product' ? j : null);
          if (obj) {
            product_name = obj.name || product_name;
            image_url = (Array.isArray(obj.image) ? obj.image[0] : obj.image) || image_url;
            price_inr = Number(obj.offers?.price || obj.offers?.[0]?.price || 0) || price_inr;
          }
        } catch (_) {}
      }
      finalUrl = r.url || url;
      if (!product_name) {
        const amzTitle = (html.match(/<span[^>]*id=["']productTitle["'][^>]*>([\s\S]*?)<\/span>/i) || [])[1]?.trim();
        const ogT = (html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']*)["']/i) || [])[1];
        const t = amzTitle || ogT || (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.trim() || '';
        if (t && !badTitleRe.test(t)) product_name = t;
      }
      if (product_name) {
        product_name = product_name
          .replace(/&#x27;|&#39;/g, "'")
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/\s*:\s*Amazon\.in:.*$/i, '')
          .trim();
        if (badTitleRe.test(product_name)) product_name = '';
      }
      if (!image_url) {
        image_url =
          (html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']*)["']/i) || [])[1] ||
          (html.match(/data-old-hires=["'](https:[^"']+)["']/i) || [])[1] ||
          (html.match(/"hiRes"\s*:\s*"(https:[^"]+)"/) || [])[1] ||
          (html.match(/"large"\s*:\s*"(https:[^"]+)"/) || [])[1] ||
          (html.match(/id=["']landingImage["'][^>]*src=["'](https:[^"']+)["']/i) || [])[1] ||
          (html.match(/<meta[^>]*name=["']twitter:image["'][^>]*content=["']([^"']*)["']/i) || [])[1] ||
          '';
      }
      if (!price_inr) {
        const payP = html.match(/priceToPay[\s\S]{0,250}?a-price-whole[^>]*>([0-9,]+)/i);
        const amtP = html.match(/"priceAmount"\s*:\s*([0-9]+(?:\.[0-9]{1,2})?)/i);
        const amzP = html.match(/class=["']a-price-whole["'][^>]*>([0-9,]+)/i);
        const pm = payP || amtP || amzP || html.match(/₹\s?([0-9,]+(?:\.[0-9]{1,2})?)/);
        if (pm) price_inr = Number(pm[1].replace(/,/g, '')) || 0;
      }
      if (!product_name || !image_url) {
        try {
          const ml = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(finalUrl)}`);
          const mlJson = await ml.json();
          const d = mlJson?.data || {};
          if (!product_name && d.title && !badTitleRe.test(d.title)) {
            product_name = d.title.replace(/\s*:\s*Amazon\.in:.*$/i, '').trim();
          }
          if (!image_url && d.image?.url && !badImgRe.test(d.image.url)) image_url = d.image.url;
          if (!price_inr && d.description) {
            const pm = d.description.match(/₹\s?([0-9,]+(?:\.[0-9]{1,2})?)/);
            if (pm) price_inr = Number(pm[1].replace(/,/g, '')) || 0;
          }
        } catch (_) {}
      }
      if (badImgRe.test(image_url)) image_url = '';
    } catch (_) {}

    if (!product_name && /(dl\.flipkart\.com|amzn\.in|amzn\.to)/i.test(finalUrl)) {
      try {
        const jRes = await fetch(`https://r.jina.ai/${url}`, { signal: AbortSignal.timeout(8000) });
        const jTxt = await jRes.text();
        const fu = jTxt.match(/Final URL:\s*(https?:\/\/\S+)/i)?.[1];
        if (fu) finalUrl = fu;
      } catch (_) {}
    }

    if (!product_name) {
      const slug = finalUrl.split('/').filter(Boolean).find(s => s.includes('-') && !/^\d+$/.test(s)) || '';
      if (slug) product_name = slug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }
    if (!product_name && hint) {
      const cleanedHint = String(hint)
        .replace(/^\[\d{1,2}\/\d{1,2}[^\]]*\]\s*[^:]+:\s*/g, '')
        .replace(/take a look at this|on flipkart|on amazon|on ajio|on myntra/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanedHint.length > 3) product_name = cleanedHint;
    }
    if (/polo/i.test(product_name)) product_type = 'Polo T-Shirt';
    else if (/t-?shirt|tee\b/i.test(product_name)) product_type = 'T-Shirt';
    else if (/shirt/i.test(product_name)) product_type = 'Shirt';
    else if (/jean|trouser|pant|chino|cargo|jogger/i.test(product_name)) product_type = 'Pants / Bottomwear';
    else if (/shoe|sneaker/i.test(product_name)) product_type = 'Footwear';
    const lowN = product_name.toLowerCase();
    const size_chart =
      lowN.includes('bear house')
        ? { brand: 'The Bear House', unit: 'inches', source: 'thebearhouse.com', sizes: ['S','M','L','XL','XXL','3XL'], rows: [{size:'S',chest:'38.5"',shoulder:'16.0"',length:'27.6"'},{size:'M',chest:'41.0"',shoulder:'16.8"',length:'28.3"'},{size:'L',chest:'43.5"',shoulder:'17.3"',length:'29.1"'},{size:'XL',chest:'45.5"',shoulder:'18.3"',length:'29.9"'},{size:'XXL',chest:'48.0"',shoulder:'19.0"',length:'30.5"'},{size:'3XL',chest:'50.5"',shoulder:'19.8"',length:'30.7"'}] }
        : lowN.includes('snitch')
        ? { brand: 'Snitch', unit: 'inches', source: 'snitch.com', sizes: ['XS','S','M','L','XL','XXL'], rows: [{size:'XS',chest:'36.0"',shoulder:'15.5"',length:'26.0"'},{size:'S',chest:'38.0"',shoulder:'16.0"',length:'27.0"'},{size:'M',chest:'40.0"',shoulder:'16.5"',length:'28.0"'},{size:'L',chest:'42.0"',shoulder:'17.0"',length:'29.0"'},{size:'XL',chest:'44.0"',shoulder:'17.5"',length:'30.0"'},{size:'XXL',chest:'46.0"',shoulder:'18.0"',length:'31.0"'}] }
        : lowN.includes('souled store')
        ? { brand: 'The Souled Store', unit: 'inches', source: 'thesouledstore.com', sizes: ['XS','S','M','L','XL','XXL','3XL'], rows: [{size:'S',chest:'39–42"',shoulder:'17.5–20"',length:'27.0"'},{size:'M',chest:'41–44"',shoulder:'18–20.5"',length:'27.5–28"'},{size:'L',chest:'43–46"',shoulder:'18.5–21"',length:'28–29"'},{size:'XL',chest:'45–48"',shoulder:'19–21.5"',length:'28.5–30"'},{size:'XXL',chest:'47–50"',shoulder:'19.5–22"',length:'29–31"'},{size:'3XL',chest:'49–52"',shoulder:'20–22.5"',length:'29.5–31.5"'}] }
        : { brand: 'Standard Apparel Chart', unit: 'inches', source: 'standard_reference', sizes: ['S','M','L','XL','XXL'], rows: [{size:'S',chest:'38.5"',shoulder:'16.8"',length:'28.5"'},{size:'M',chest:'40.5"',shoulder:'17.5"',length:'29.3"'},{size:'L',chest:'43.0"',shoulder:'18.3"',length:'30.0"'},{size:'XL',chest:'45.0"',shoulder:'19.0"',length:'30.8"'},{size:'XXL',chest:'47.5"',shoulder:'19.8"',length:'31.5"'}] };
    res.json({ ok: true, product_name, product_type, platform, price_inr, size, product_url: url, image_url, available_sizes: size_chart.sizes, size_chart });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/shopping', async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.product_name || !b.product_url) return res.status(400).json({ error: 'product_name and product_url are required' });
    const maxQ = await pool.query('SELECT COALESCE(MAX(sort_order), 0)::int AS mx FROM client_acquisition.shopping_items');
    const nextOrder = b.sort_order ?? (maxQ.rows[0].mx + 1);
    const q = await pool.query(
      `INSERT INTO client_acquisition.shopping_items
        (sort_order, product_name, product_type, platform, price_inr, size, product_url, image_url, status, notes, available_sizes, size_chart)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb)
       ON CONFLICT (product_url) DO UPDATE SET
         product_name=EXCLUDED.product_name, product_type=EXCLUDED.product_type,
         platform=EXCLUDED.platform, price_inr=EXCLUDED.price_inr,
         size=EXCLUDED.size, image_url=EXCLUDED.image_url, status=EXCLUDED.status,
         available_sizes=EXCLUDED.available_sizes, size_chart=EXCLUDED.size_chart
       RETURNING *`,
      [nextOrder, b.product_name, b.product_type || 'Apparel', b.platform || 'Web', Number(b.price_inr || 0), b.size || 'L', b.product_url, b.image_url || '', b.status || 'Wishlist', b.notes || '', JSON.stringify(b.available_sizes || ['S','M','L','XL','XXL']), JSON.stringify(b.size_chart || {})]
    );
    res.status(201).json(q.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/shopping/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body || {};
    const q = await pool.query(
      `UPDATE client_acquisition.shopping_items SET
        product_name = COALESCE($1, product_name),
        product_type = COALESCE($2, product_type),
        platform = COALESCE($3, platform),
        price_inr = COALESCE($4, price_inr),
        size = COALESCE($5, size),
        image_url = COALESCE($6, image_url),
        status = COALESCE($7, status),
        sort_order = COALESCE($8, sort_order),
        include_in_order = COALESCE($9, include_in_order)
       WHERE id = $10 RETURNING *`,
      [b.product_name, b.product_type, b.platform, b.price_inr !== undefined ? Number(b.price_inr) : null, b.size, b.image_url, b.status, b.sort_order, b.include_in_order !== undefined ? Boolean(b.include_in_order) : null, id]
    );
    if (q.rowCount === 0) return res.status(404).json({ error: 'Item not found' });
    res.json(q.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/shopping/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    await pool.query('DELETE FROM client_acquisition.shopping_items WHERE id = $1', [id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fallback for SPA routing in production
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/demos')) return next();
  const indexHtml = path.join(clientDist, 'index.html');
  if (fs.existsSync(indexHtml)) return res.sendFile(indexHtml);
  res.status(200).send('API server running. Start Vite dev server or run npm run build in app/client.');
});

if (require.main === module) {
  initRealtimeListener();
  app.listen(PORT, () => {
    console.log(`Command Centre API listening on http://localhost:${PORT}`);
  });
}

module.exports = { app };
