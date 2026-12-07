const { pool } = require('./db');

const MIGRATIONS = [
  {
    id: '001_init_client_acquisition_schema',
    sql: `
      CREATE SCHEMA IF NOT EXISTS client_acquisition;

      CREATE TABLE IF NOT EXISTS client_acquisition.schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS client_acquisition.countries (
        id SERIAL PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        timezone_overlap_ist TEXT,
        outreach_regulation TEXT,
        outreach_model TEXT,
        time_zone_score INT DEFAULT 0,
        budget_score INT DEFAULT 0,
        compliance_score INT DEFAULT 0,
        win_probability_score INT DEFAULT 0,
        total_score INT GENERATED ALWAYS AS (time_zone_score + budget_score + compliance_score + win_probability_score) STORED,
        verdict TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS client_acquisition.industries (
        id SERIAL PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        typical_stack TEXT,
        common_challenges TEXT,
        missing_services TEXT,
        remote_feasibility TEXT,
        budget_potential TEXT,
        ltv_score INT DEFAULT 0,
        auditability_score INT DEFAULT 0,
        feasibility_score INT DEFAULT 0,
        budget_score INT DEFAULT 0,
        total_score INT GENERATED ALWAYS AS (ltv_score + auditability_score + feasibility_score + budget_score) STORED,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS client_acquisition.prospects (
        id SERIAL PRIMARY KEY,
        prospect_code TEXT UNIQUE NOT NULL,
        business_name TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'UAE',
        city TEXT NOT NULL DEFAULT 'Dubai',
        locality TEXT,
        industry TEXT NOT NULL DEFAULT 'Dental Clinics',
        business_category TEXT,
        google_maps_url TEXT,
        google_place_id TEXT,
        website_url TEXT,
        public_email TEXT,
        public_phone TEXT,
        address TEXT,
        social_media JSONB DEFAULT '[]'::jsonb,
        rating NUMERIC(3,2),
        review_count INT,
        review_themes TEXT,
        digital_presence JSONB DEFAULT '{}'::jsonb,
        digital_services JSONB DEFAULT '{}'::jsonb,
        operational_opportunities JSONB DEFAULT '{}'::jsonb,
        verified_observations TEXT,
        unverified_hypotheses TEXT,
        score_evidence INT DEFAULT 0,
        score_relevance INT DEFAULT 0,
        score_value INT DEFAULT 0,
        score_feasibility INT DEFAULT 0,
        score_accessibility INT DEFAULT 0,
        score_commercial INT DEFAULT 0,
        opportunity_score INT GENERATED ALWAYS AS (
          score_evidence + score_relevance + score_value + score_feasibility + score_accessibility + score_commercial
        ) STORED,
        priority_classification TEXT DEFAULT 'Unscored',
        pipeline_stage TEXT NOT NULL DEFAULT 'Discovered',
        next_action TEXT,
        follow_up_date DATE,
        last_contact_date DATE,
        notes TEXT,
        source_type TEXT DEFAULT 'web_directory',
        research_date DATE DEFAULT CURRENT_DATE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_prospects_stage ON client_acquisition.prospects(pipeline_stage);
      CREATE INDEX IF NOT EXISTS idx_prospects_country_city ON client_acquisition.prospects(country, city);
      CREATE INDEX IF NOT EXISTS idx_prospects_industry ON client_acquisition.prospects(industry);

      CREATE TABLE IF NOT EXISTS client_acquisition.website_audits (
        id SERIAL PRIMARY KEY,
        prospect_id INT NOT NULL REFERENCES client_acquisition.prospects(id) ON DELETE CASCADE,
        url_tested TEXT NOT NULL,
        http_status INT,
        final_url TEXT,
        ssl_valid BOOLEAN,
        mobile_viewport BOOLEAN,
        page_title TEXT,
        emails_found JSONB DEFAULT '[]'::jsonb,
        has_whatsapp BOOLEAN DEFAULT FALSE,
        booking_tools JSONB DEFAULT '[]'::jsonb,
        chat_tools JSONB DEFAULT '[]'::jsonb,
        socials_found JSONB DEFAULT '[]'::jsonb,
        has_form BOOLEAN DEFAULT FALSE,
        has_book_cta BOOLEAN DEFAULT FALSE,
        error_message TEXT,
        audited_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS client_acquisition.ai_analyses (
        id SERIAL PRIMARY KEY,
        prospect_id INT NOT NULL REFERENCES client_acquisition.prospects(id) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        model_name TEXT NOT NULL,
        analysis_type TEXT NOT NULL,
        prompt_context TEXT,
        output_markdown TEXT NOT NULL,
        is_live_api BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS client_acquisition.solutions (
        id SERIAL PRIMARY KEY,
        prospect_id INT NOT NULL REFERENCES client_acquisition.prospects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        identified_opportunity TEXT,
        supporting_evidence TEXT,
        proposed_solution TEXT,
        features JSONB DEFAULT '[]'::jsonb,
        implementation_approach TEXT,
        expected_business_value TEXT,
        estimated_complexity TEXT DEFAULT 'Medium',
        indicative_pricing TEXT,
        validation_questions JSONB DEFAULT '[]'::jsonb,
        status TEXT DEFAULT 'Draft',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS client_acquisition.outreach_logs (
        id SERIAL PRIMARY KEY,
        prospect_id INT NOT NULL REFERENCES client_acquisition.prospects(id) ON DELETE CASCADE,
        channel TEXT NOT NULL,
        subject TEXT,
        message_body TEXT NOT NULL,
        approval_status TEXT NOT NULL DEFAULT 'Draft - Needs Approval',
        sent_at TIMESTAMPTZ,
        response_status TEXT DEFAULT 'Pending',
        response_notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS client_acquisition.demonstrations (
        id SERIAL PRIMARY KEY,
        prospect_id INT REFERENCES client_acquisition.prospects(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        before_summary TEXT,
        after_summary TEXT,
        demo_url TEXT,
        status TEXT DEFAULT 'Ready',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS client_acquisition.activity_feed (
        id SERIAL PRIMARY KEY,
        event_type TEXT NOT NULL,
        entity_type TEXT,
        entity_id INT,
        summary TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE OR REPLACE FUNCTION client_acquisition.notify_change()
      RETURNS trigger AS $$
      BEGIN
        PERFORM pg_notify('client_acq_events', json_build_object(
          'table', TG_TABLE_NAME,
          'op', TG_OP,
          'ts', NOW()
        )::text);
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_prospects_notify ON client_acquisition.prospects;
      CREATE TRIGGER trg_prospects_notify
      AFTER INSERT OR UPDATE OR DELETE ON client_acquisition.prospects
      FOR EACH ROW EXECUTE FUNCTION client_acquisition.notify_change();

      DROP TRIGGER IF EXISTS trg_solutions_notify ON client_acquisition.solutions;
      CREATE TRIGGER trg_solutions_notify
      AFTER INSERT OR UPDATE OR DELETE ON client_acquisition.solutions
      FOR EACH ROW EXECUTE FUNCTION client_acquisition.notify_change();

      DROP TRIGGER IF EXISTS trg_outreach_notify ON client_acquisition.outreach_logs;
      CREATE TRIGGER trg_outreach_notify
      AFTER INSERT OR UPDATE OR DELETE ON client_acquisition.outreach_logs
      FOR EACH ROW EXECUTE FUNCTION client_acquisition.notify_change();

      DROP TRIGGER IF EXISTS trg_activity_notify ON client_acquisition.activity_feed;
      CREATE TRIGGER trg_activity_notify
      AFTER INSERT ON client_acquisition.activity_feed
      FOR EACH ROW EXECUTE FUNCTION client_acquisition.notify_change();
    `,
  },
];

async function runMigrations() {
  if (!pool) throw new Error('DATABASE_URL not configured');
  const client = await pool.connect();
  try {
    await client.query('CREATE SCHEMA IF NOT EXISTS client_acquisition');
    await client.query(`
      CREATE TABLE IF NOT EXISTS client_acquisition.schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    for (const m of MIGRATIONS) {
      const exists = await client.query('SELECT 1 FROM client_acquisition.schema_migrations WHERE id = $1', [m.id]);
      if (exists.rowCount === 0) {
        await client.query('BEGIN');
        await client.query(m.sql);
        await client.query('INSERT INTO client_acquisition.schema_migrations (id) VALUES ($1)', [m.id]);
        await client.query('COMMIT');
        console.log('Applied migration:', m.id);
      } else {
        console.log('Already applied:', m.id);
      }
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log('Migrations complete.');
      return pool.end();
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = { runMigrations };
