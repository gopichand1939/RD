# Deliverable 8: Pricing & Service Delivery Strategy

**Objective:** Structure commercial offers that are easy for a Dubai SME dental clinic to approve quickly, profitable to deliver remotely from India, and aligned with UAE healthcare/privacy boundaries.

---

## 1. Commercial Packaging (Wedge-First Strategy)

| Tier | Package Name | Target Clinic Profile | Scope | Pricing (USD / AED Approx.) | Delivery Timeline |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Tier 1 (Wedge)** | **Quick-Win Trust & Booking Pilot** | Boutique clinics (`DXB-DEN-053`, `058`, `049`) | SSL/domain fix + branded self-service consultation scheduler + WhatsApp automated confirmation & 6-month recall reminders | **\$950 – \$1,500** *(~3,500–5,500 AED)* + \$150/mo support | 1.5–2 weeks |
| **Tier 2 (Core)** | **AI Front-Desk & Waitlist Automation** | Multi-doctor / busy clinics (`DXB-DEN-026`, `036`, `012`, `015`) | WhatsApp Business API + AI procedure/emergency triage + transparent estimate cards + automated cancellation waitlist backfill + coordinator dashboard | **\$1,800 – \$2,800** *(~6,600–10,300 AED)* + \$250/mo support | 2–3 weeks |
| **Tier 3 (Growth)** | **High-Ticket Implant & Multi-Branch Suite** | Cosmetic/implant & multi-branch clinics (`DXB-DEN-019`, `010`, `009`) | Multilingual 24/7 implant/Invisalign pre-qualification + X-ray/photo intake + branch-aware routing + CRM/analytics dashboard | **\$2,800 – \$4,200** *(~10,300–15,400 AED)* + \$300–\$400/mo | 3–4 weeks |

**Payment Terms:** 50% upfront on milestone kickoff, 50% on live UAT sign-off; monthly retainer begins Month 2 (covering hosting, WhatsApp API orchestration, monitoring, and minor flow updates).

---

## 2. Remote Delivery SOP (India → Dubai)
1. **Working-Hour Overlap:** 9:30 AM – 5:30 PM GST (11:00 AM – 7:00 PM IST) provides 7+ hours of live overlap for discovery, UAT, and front-desk training.
2. **Compliance Boundary:** Never store clinical EMR/NABIDH medical charts outside the clinic's existing compliant PMS. Our layer handles **scheduling, inquiry triage, and reminder orchestration** using UAE-hosted cloud infrastructure (Azure UAE North / AWS me-central-1) where required.
3. **Weekly Cadence:** Day 1 Kickoff & PMS/WhatsApp audit → Week 1 Staging Demo → Week 2 Live Pilot → Week 3 Reception Training & KPI Handover.
