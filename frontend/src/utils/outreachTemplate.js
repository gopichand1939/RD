/**
 * Generates a polite, industry-aware, full-stack outreach email subject and body
 * highlighting Customer-facing, Admin-facing, ERP/CRM, and Marketing capabilities from India.
 */
export function buildOutreachTemplate(prospect = null) {
  const name = prospect?.business_name || 'Team';
  const industry = prospect?.industry || 'your industry';
  const location = prospect?.locality || prospect?.city || prospect?.country || 'your region';
  const website = prospect?.website_url || 'your website';
  const observation =
    prospect?.verified_observations ||
    'an opportunity to improve online customer conversion, mobile speed, and automated WhatsApp/CRM lead capture';

  const subject = prospect?.business_name
    ? `Software, CRM, ERP & Web Growth Proposal for ${prospect.business_name}`
    : 'End-to-End Web, CRM, ERP & Digital Growth Solutions (from India)';

  const introLine = prospect?.business_name
    ? `Dear ${name} Team,\n\nWarm greetings from India! My name is Gopichand Tummapala, and I am a Software Engineer, AI Architect, and End-to-End Full-Stack AI Developer.\n\nWhile researching leading businesses in ${industry} around ${location}, I reviewed ${website} and noticed ${observation}.`
    : `Dear Team,\n\nWarm greetings from India! My name is Gopichand Tummapala, and I am a Software Engineer, AI Architect, and End-to-End Full-Stack AI Developer.`;

  const body = `${introLine}

I am reaching out politely to share how our team can support ${prospect?.business_name || 'your organization'} with complete, end-to-end software and digital growth solutions—working smoothly alongside your existing setup without disrupting daily operations:

1. Customer-Facing Apps & Web Experience:
   - High-speed websites & conversion landing pages
   - Online booking / ordering, 24/7 automated WhatsApp triage & customer portals

2. Admin-Facing Dashboards & Operations:
   - Unified staff & management dashboards, scheduling, approvals & real-time analytics

3. ERP & CRM Systems:
   - End-to-end CRM lead pipeline, automated reminders, billing/invoicing & inventory/resource tracking

4. Digital Marketing & Web Exposure:
   - Local SEO, Google/Meta conversion tracking & automated customer retention campaigns

Working remotely from India allows us to deliver reliable, enterprise-grade engineering at flexible, cost-effective milestones.

Would your Management or Operations team be open to a brief 15-minute walkthrough or a 2-minute interactive prototype tailored to ${prospect?.business_name || 'your business'} this week? If this is not a priority right now, please feel free to reply "no thanks" and I will respect your time.

Warm regards,
Gopichand Tummapala
Software Engineer | AI Architect & Full-Stack AI Developer (India)
Email: devteamgopi@gmail.com
WhatsApp / Phone: +91 97041 56957`;

  return { subject, body };
}

/**
 * Generates a concise (<700 chars) LinkedIn message that fits LinkedIn's 750-char limit.
 */
export function buildLinkedInTemplate(prospect = null) {
  const name = prospect?.business_name || 'team';
  const industry = prospect?.industry || 'your industry';
  const location = prospect?.locality || prospect?.city || prospect?.country || 'your region';
  const website = prospect?.website_url ? prospect.website_url.replace(/^https?:\/\//, '') : 'your website';

  const msg = `Dear ${name} team,

Warm greetings from India! I'm Gopichand Tummapala, a Software Engineer, AI Architect & Full-Stack AI Developer.

While reviewing ${industry} in ${location}, I checked ${website} and saw an opportunity to boost your online conversions & operations:
1. Customer-facing websites, 24/7 WhatsApp AI booking & portals
2. Admin dashboards, CRM & ERP (scheduling, billing, inventory)
3. Local SEO & ad conversion tracking

Open to a quick 15-min demo or sharing your Manager's email?
Email: devteamgopi@gmail.com | WhatsApp: +91 97041 56957`;

  return msg.length <= 740 ? msg : msg.slice(0, 737) + '...';
}
