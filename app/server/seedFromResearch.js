const fs = require('fs');
const path = require('path');
const { pool } = require('./db');

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

const COUNTRIES = [
  ['UAE', 'United Arab Emirates (Dubai)', '7–8 hours (IST +1.5h)', 'UAE PDPL & TDRA', 'Opt-out for targeted corporate B2B', 24, 22, 20, 22, 'Primary Beachhead', 'Strong D33 & e-invoicing push, WhatsApp-first culture, high acceptance of Indian tech partners.'],
  ['UK', 'United Kingdom', '4–5.5 hours', 'UK PECR & UK GDPR', 'Opt-out for Ltd/LLP corporate subscribers; opt-in for sole traders', 19, 21, 20, 18, 'Secondary Market', 'High cloud baseline, lags in AI/workflow integration due to skill gaps.'],
  ['US', 'United States', '0–3 hours', 'CAN-SPAM Act', 'Opt-out (accurate headers + physical address)', 8, 24, 21, 12, 'Opportunistic', 'Huge SMB tech spend (~60% prioritize tech), but severe competition and SaaS fatigue.'],
  ['AU', 'Australia', '3–4 hours', 'Spam Act 2003 (ACMA)', 'Express or inferred consent (sender burden of proof)', 15, 20, 11, 15, 'Deferred', 'High labor costs drive automation, but higher cold outbound compliance friction.'],
  ['CA', 'Canada', '0–3 hours', 'CASL', 'Strict prior opt-in consent even for B2B', 8, 19, 6, 13, 'Avoid Cold Outbound', 'Penalties up to $10M CAD make cold electronic outreach unattractive.'],
];

const INDUSTRIES = [
  ['dental-clinics', 'Dental Clinics', 'PappyJoe, Remedico, Dentally, static forms, WhatsApp', 'Missed inquiries, high no-shows, multi-visit drop-offs', '24/7 procedure-aware booking, WhatsApp triage, waitlist backfill', 'High (front-office layer)', 'High', 24, 24, 22, 22],
  ['private-medical-clinics', 'Private Medical Clinics', 'WriteUp, Semble, Remedico, PrimaryClinic', 'Phone wait times, manual intake, disjointed comms', 'Digital pre-visit intake, automated confirmations, AI triage', 'High', 'High', 24, 23, 20, 22],
  ['real-estate-agencies', 'Real Estate Agencies', 'HubSpot, kvCORE, property portals, WhatsApp', 'Lead leakage (>5 min response), manual viewing scheduling', 'Instant WhatsApp AI lead qualification & viewing sync', 'Very High', 'High', 23, 20, 24, 21],
  ['boutique-hotels', 'Boutique Hotels', 'Cloudbeds, Mews, OTAs, Toast/SevenRooms', 'PMS vs F&B silos, OTA dependency, manual guest comms', 'Unified direct booking + concierge AI + pre-arrival upsells', 'High', 'Medium-High', 20, 22, 20, 19],
  ['logistics-companies', 'Logistics Companies', 'Fleetio, Routific, spreadsheets, QuickBooks/Xero', 'Dispatch chaos, delayed POD-to-invoice cycle', 'Automated POD-to-invoice & live WhatsApp tracking', 'High', 'Medium-High', 19, 14, 22, 19],
  ['salons-and-spas', 'Salons and Spas', 'Fresha, Zenoti, Phorest, Boulevard', 'No-shows, low rebooking rates, retail stockouts', 'Cycle-based rebooking triggers & SMS waitlist backfill', 'High', 'Low-Medium', 15, 23, 22, 13],
  ['restaurants', 'Restaurants', 'Toast, Square, SevenRooms, Deliveroo/Talabat', '25-35% delivery fees, fragmented reservations & P&L', 'Commission-free direct ordering & unified CRM', 'Medium-High', 'Low-Medium', 13, 24, 19, 12],
  ['educational-institutions', 'Educational Institutions', 'Moodle, Canvas, legacy school ERPs', 'Admissions/fee/academic silos, manual attendance', 'Admissions CRM automation & parent portals', 'Medium', 'Medium', 17, 16, 19, 15],
  ['cafes', 'Cafes', 'Square, Toast, Talabat/Deliveroo', 'Thin margins, manual loyalty/inventory', 'Mobile pre-order & loyalty loops', 'Medium-High', 'Low', 10, 23, 19, 10],
  ['retail-stores', 'Retail Stores', 'Shopify, Square, Lightspeed, Xero', 'Stockouts, disconnected online/offline inventory', 'Omnichannel inventory sync & reorder alerts', 'Medium', 'Low-Medium', 12, 16, 16, 12],
  ['supermarkets', 'Supermarkets', 'LogicERP, NetSuite, SAP B1', 'Perishable shrinkage, checkout queues', 'Supplier portals & demand forecasting', 'Low-Medium', 'Medium-High', 15, 12, 11, 15],
  ['hospitals', 'Hospitals', 'Epic, Cerner, InterSystems', 'Complex multi-dept workflows, strict RFP cycles', 'Specialized integrations (slow procurement)', 'Low', 'High', 22, 14, 8, 18],
];

const SCORE_BREAKDOWN = {
  'DXB-DEN-026': [24, 19, 19, 14, 7, 9, 'Priority A', 'Priority Prospect', 'SSL/Web Trust Fix + AI WhatsApp Triage & Billing-Clarity Concierge', 'Medium', '$1,200–$1,800 setup + $250/mo'],
  'DXB-DEN-019': [21, 18, 18, 14, 9, 10, 'Priority A', 'Priority Prospect', '24/7 Multilingual Implant/Invisalign Pre-Qualification & Booking Portal', 'Medium', '$2,200–$3,200 setup + $300/mo'],
  'DXB-DEN-036': [22, 18, 17, 14, 9, 8, 'Priority A', 'Priority Prospect', 'Smart Emergency/Routine Triage + Automated Waitlist Backfill', 'Medium', '$1,800–$2,600 setup + $250/mo'],
  'DXB-DEN-009': [22, 17, 17, 14, 7, 9, 'Priority A', 'Priority Prospect', 'Domain/Directory Consolidation + Multi-Branch Slot & Estimate Engine', 'Low-Medium', '$1,500–$2,400 fixed'],
  'DXB-DEN-012': [20, 17, 17, 14, 9, 8, 'Priority A', 'Priority Prospect', 'Unified WhatsApp + Web AI Chat & Branch-Aware Booking', 'Medium', '$1,600–$2,400 setup + $200/mo'],
  'DXB-DEN-049': [19, 17, 16, 14, 9, 9, 'Priority A', 'Priority Prospect', 'Orthodontic Recall Automation + WhatsApp Consultation Scheduler', 'Low-Medium', '$1,400–$2,000 setup + $180/mo'],
  'DXB-DEN-015': [18, 17, 17, 14, 9, 9, 'Priority A', 'Priority Prospect', 'Automated Evening Waitlist Backfill + Self-Service Rescheduling', 'Low-Medium', '$1,500–$2,200 setup + $200/mo'],
  'DXB-DEN-010': [18, 17, 16, 14, 9, 9, 'Priority A', 'Priority Prospect', 'Social-to-WhatsApp Implant Funnel + Coordinator Handoff Dashboard', 'Medium', '$2,000–$2,800 setup + $250/mo'],
  'DXB-DEN-033': [17, 17, 16, 14, 9, 8, 'Priority A', 'Priority Prospect', 'End-to-End Digital Patient Journey (Booking + Mobile Intake + Recall)', 'Medium', '$1,600–$2,400 setup + $200/mo'],
  'DXB-DEN-053': [17, 17, 16, 14, 9, 7, 'Priority A', 'Priority Prospect', 'Boutique Clinic Automation Pack (Domain Email + Hygiene Recall + Booking)', 'Low', '$950–$1,500 fixed + $150/mo'],
  'DXB-DEN-013': [16, 16, 16, 14, 7, 9, 'Priority B', 'Qualified', 'Doctor-Aware Calendar Sync & WhatsApp Reminders', 'Low-Medium', '$1,400–$2,000'],
  'DXB-DEN-025': [16, 15, 15, 14, 9, 8, 'Priority B', 'Qualified', 'WhatsApp + Web Self-Service Booking Layer', 'Low-Medium', '$1,200–$1,800'],
  'DXB-DEN-011': [17, 16, 14, 14, 6, 7, 'Priority B', 'Qualified', 'Modern WhatsApp + Online Booking Refresh', 'Low-Medium', '$1,200–$1,800'],
  'DXB-DEN-058': [16, 15, 14, 14, 7, 7, 'Priority B', 'Qualified', 'WhatsApp Concierge + Simple Slot Scheduler', 'Low', '$950–$1,400'],
  'DXB-DEN-024': [16, 15, 14, 14, 6, 7, 'Priority B', 'Qualified', 'WhatsApp Triage + Peak-Hour Callback Queue', 'Low-Medium', '$1,200–$1,800'],
  'DXB-DEN-052': [16, 15, 14, 14, 5, 7, 'Priority B', 'Qualified', 'Conversion-Ready Booking & WhatsApp Integration', 'Low-Medium', '$1,200–$1,800'],
  'DXB-DEN-055': [14, 14, 13, 14, 6, 7, 'Priority B', 'Qualified', 'Hygiene Recall & Online Booking Add-On', 'Low', '$950–$1,400'],
  'DXB-DEN-018': [14, 14, 13, 14, 6, 7, 'Priority B', 'Qualified', 'Direct Web Booking & Patient Follow-Up Automation', 'Low', '$950–$1,400'],
  'DXB-DEN-048': [11, 13, 13, 14, 9, 8, 'Priority B', 'Qualified', 'AI WhatsApp FAQ & Recall Automation', 'Low', '$950–$1,400'],
  'DXB-DEN-020': [12, 12, 12, 12, 4, 8, 'Priority C', 'Researching', 'Enterprise chain — low priority', 'High', 'N/A'],
};

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const c of COUNTRIES) {
      await client.query(`
        INSERT INTO client_acquisition.countries
          (code, name, timezone_overlap_ist, outreach_regulation, outreach_model, time_zone_score, budget_score, compliance_score, win_probability_score, verdict, notes)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (code) DO NOTHING
      `, c);
    }

    for (const ind of INDUSTRIES) {
      await client.query(`
        INSERT INTO client_acquisition.industries
          (slug, name, typical_stack, common_challenges, missing_services, remote_feasibility, budget_potential, ltv_score, auditability_score, feasibility_score, budget_score)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (slug) DO NOTHING
      `, ind);
    }

    const csvPath = path.join(__dirname, '..', '..', 'data', 'master_prospects.csv');
    const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).filter(Boolean);
    const headers = parseCsvLine(lines[0]);

    const pidMap = {};
    for (let i = 1; i < lines.length; i++) {
      const vals = parseCsvLine(lines[i]);
      const r = {};
      headers.forEach((h, idx) => { r[h] = vals[idx] || ''; });

      const code = r.Prospect_ID;
      const sb = SCORE_BREAKDOWN[code];
      const stage = sb ? sb[7] : 'Discovered';
      const pri = sb ? sb[6] : (r.Priority_Classification || 'Unscored');
      const [s1, s2, s3, s4, s5, s6] = sb ? sb.slice(0, 6) : [0, 0, 0, 0, 0, 0];

      const socials = r.Social_Media && !r.Social_Media.includes('Pending') && !r.Social_Media.includes('None') && !r.Social_Media.includes('Not reachable')
        ? r.Social_Media.split(',').map(s => s.trim()).filter(Boolean)
        : [];

      const res = await client.query(`
        INSERT INTO client_acquisition.prospects (
          prospect_code, business_name, country, city, locality, industry, business_category,
          google_maps_url, website_url, public_email, public_phone, social_media,
          review_themes, verified_observations, unverified_hypotheses,
          score_evidence, score_relevance, score_value, score_feasibility, score_accessibility, score_commercial,
          priority_classification, pipeline_stage, next_action, notes, source_type
        ) VALUES (
          $1,$2,$3,$4,$5,'Dental Clinics',$6,
          $7,$8,$9,$10,$11::jsonb,
          $12,$13,$14,
          $15,$16,$17,$18,$19,$20,
          $21,$22,$23,$24,'phase2_3_research'
        )
        ON CONFLICT (prospect_code) DO UPDATE SET
          website_url = EXCLUDED.website_url,
          public_email = EXCLUDED.public_email,
          public_phone = EXCLUDED.public_phone
        RETURNING id
      `, [
        code, r.Business_Name, r.Country || 'UAE', r.City || 'Dubai', r.Locality, r.Business_Category || 'Dental clinic',
        r.Google_Maps_URL, r.Website_URL,
        r.Public_Email === 'Pending Phase 3 Audit' ? '' : r.Public_Email,
        r.Public_Phone,
        JSON.stringify(socials),
        r.Review_Themes,
        r.Supporting_Evidence || r.Website_Functionality,
        r.Observed_Opportunity && !r.Observed_Opportunity.includes('Pending') ? `Hypothesis requiring discovery confirmation: ${r.Observed_Opportunity}` : '',
        s1, s2, s3, s4, s5, s6,
        pri, stage, r.Next_Action, r.Customer_Experience_Notes
      ]);
      pidMap[code] = res.rows[0].id;

      if (sb && pri === 'Priority A') {
        const existingSol = await client.query('SELECT 1 FROM client_acquisition.solutions WHERE prospect_id = $1', [res.rows[0].id]);
        if (existingSol.rowCount === 0) {
          await client.query(`
            INSERT INTO client_acquisition.solutions (
              prospect_id, title, identified_opportunity, supporting_evidence, proposed_solution,
              features, implementation_approach, expected_business_value, estimated_complexity,
              indicative_pricing, validation_questions, status
            ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11::jsonb,'Proposed')
          `, [
            res.rows[0].id,
            sb[8],
            r.Observed_Opportunity,
            r.Supporting_Evidence,
            sb[8],
            JSON.stringify(['WhatsApp Business API Triage', 'Procedure-Aware Slot Booking', 'Automated 24h/2h Reminders', 'Waitlist Cancellation Backfill']),
            'Week 1: Audit & API setup | Week 2: Integration & staging | Week 3: Staff training & live launch',
            'Faster response time (<30s), reduced front-desk manual calls, fewer missed/cancelled slots.',
            sb[9],
            sb[10],
            JSON.stringify(['Which PMS/EMR is currently used?', 'Average weekly no-show/cancellation rate?', 'Who manages WhatsApp inquiries after hours?'])
          ]);
        }
      }
    }

    const demoData = [
      ['DXB-DEN-026', 'Klinika Dental — Zero-Friction Trust & WhatsApp Triage', 'SSL hostname mismatch on www.klinika.ae + delayed WhatsApp replies in reviews', 'Fixed SSL + AI WhatsApp triage with transparent fee ranges & 7-day follow-up', '/demos/dental_concierge_demo.html'],
      ['DXB-DEN-019', 'Versailles Dental — 24/7 Implant & Invisalign Concierge', 'No WhatsApp, no live chat, no self-service booking on homepage', 'Multilingual EN/FR/AR pre-qualification & instant DHCC specialist slot booking', '/demos/dental_concierge_demo.html'],
      ['DXB-DEN-036', 'Munich Dental — Emergency Triage & Waitlist Backfill', 'No homepage form or Book CTA; high-pressure reception & emergency coordination', 'Routine vs emergency triage + 1-click WhatsApp cancellation backfill', '/demos/dental_concierge_demo.html'],
    ];
    for (const [pcode, title, beforeS, afterS, url] of demoData) {
      const pid = pidMap[pcode];
      if (pid) {
        const ex = await client.query('SELECT 1 FROM client_acquisition.demonstrations WHERE title = $1', [title]);
        if (ex.rowCount === 0) {
          await client.query(`
            INSERT INTO client_acquisition.demonstrations (prospect_id, title, before_summary, after_summary, demo_url, status)
            VALUES ($1,$2,$3,$4,$5,'Ready')
          `, [pid, title, beforeS, afterS, url]);
        }
      }
    }

    const actEx = await client.query('SELECT COUNT(*)::int AS cnt FROM client_acquisition.activity_feed');
    if (actEx.rows[0].cnt === 0) {
      await client.query(`
        INSERT INTO client_acquisition.activity_feed (event_type, entity_type, summary) VALUES
        ('system', 'migration', 'Initialized isolated client_acquisition schema in PostgreSQL TestDB'),
        ('discovery', 'prospect', 'Imported 100 verified Dubai dental clinics from Phase 2 research'),
        ('audit', 'website_audit', 'Completed live HTTP/SSL/booking audit on 20 shortlisted clinics'),
        ('scoring', 'prospect', 'Scored 20 clinics: 10 Priority A (80-92), 9 Priority B, 1 Priority C')
      `);
    }

    await client.query('COMMIT');
    console.log('Seeded countries, industries, 100 prospects, 10 Priority A solutions, and 3 demos.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Seed error:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
