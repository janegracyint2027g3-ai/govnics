// compliance_platform/knowledge_graph/refine_knowledge_graph_criticality.js
// GOVENICS GRC — Statutory Compliance Criticality Classifier & Knowledge Graph Refiner
// Audits all statutory policies, acts, and provisions across:
// 1. Extremely Critical (Criminal trial, operational stoppage, >₹1 Cr penalty, utility cutoff)
// 2. Critical (5-year Director disqualification, license revocation, freezing bank accounts, 1-3 yr prison)
// 3. Medium Critical (Daily compounding late fees, surcharges, statutory interest, rectification notices)
// 4. Compliance & Informational (Procedural registers, regular filings, notices, voluntary frameworks)
// Injects rich criticality metadata, nodes, and edges into knowledge_graph.json.

import fs from "fs";
import path from "path";

const KG_PATH = path.join(process.cwd(), "compliance_platform", "reports", "knowledge_graph.json");
const REPORT_PATH = path.join(process.cwd(), "compliance_platform", "reports", "criticality_classification_report.json");

// ─── 1. Criticality Definitions & Enforcement Risk Schemas ───────────────────

export const CRITICALITY_TIERS = {
  EXTREMELY_CRITICAL: {
    id: "TIER_EXTREMELY_CRITICAL",
    label: "Extremely Critical",
    type: "Criticality_Tier",
    severityScore: 100,
    colorCode: "#dc2626", // Red-600
    description: "Triggers immediate factory closure, power/water disconnection, non-bailable criminal arrest/imprisonment of Directors/Occupier, or multi-crore statutory penalties (>₹1 Crore up to ₹250 Crores)."
  },
  CRITICAL: {
    id: "TIER_CRITICAL",
    label: "Critical",
    type: "Criticality_Tier",
    severityScore: 75,
    colorCode: "#ea580c", // Orange-600
    description: "Triggers 5-year Director disqualification across all companies, operating license revocation (FSSAI, IEC, SEBI, RERA), freezing of corporate bank accounts, or substantial penalties (₹1L-₹1Cr)."
  },
  MEDIUM_CRITICAL: {
    id: "TIER_MEDIUM_CRITICAL",
    label: "Medium Critical",
    type: "Criticality_Tier",
    severityScore: 50,
    colorCode: "#ca8a04", // Yellow-600
    description: "Incurs daily compounding late fees (e.g. ₹100/day MCA, ₹50/day GST), statutory penal interest (12-18% p.a. or 3x bank rate), fines (₹5,000-₹100,000), or statutory rectification notices."
  },
  COMPLIANCE_INFORMATIONAL: {
    id: "TIER_COMPLIANCE_INFORMATIONAL",
    label: "Compliance & Informational",
    type: "Criticality_Tier",
    severityScore: 25,
    colorCode: "#2563eb", // Blue-600
    description: "Procedural register maintenance, routine return filings, statutory notice board displays, and transparency disclosures with zero criminal liability and zero stoppage risk."
  }
};

export const ENFORCEMENT_RISKS = {
  OPERATIONS_STOPPAGE: {
    id: "RISK_OPERATIONS_STOPPAGE",
    label: "Company Operations Stoppage / Factory Closure",
    type: "Enforcement_Risk",
    description: "Immediate cessation of operations, sealing of industrial plants, blocking of digital apps/APIs, or disconnection of electricity and water utilities under statutory order."
  },
  CRIMINAL_IMPRISONMENT: {
    id: "RISK_CRIMINAL_IMPRISONMENT",
    label: "Criminal Proceedings & Director Imprisonment",
    type: "Enforcement_Risk",
    description: "Prosecution in criminal courts leading to non-bailable arrest warrants and imprisonment of Occupier, Managing Director, or Principal Officers (ranging from 1 year to Life Imprisonment)."
  },
  MASSIVE_FINANCIAL_PENALTY: {
    id: "RISK_MASSIVE_FINANCIAL_PENALTY",
    label: "Astronomical / Heavy Financial Penalties",
    type: "Enforcement_Risk",
    description: "Direct statutory adjudication imposing financial penalties ranging from ₹1 Lakh up to ₹250 Crores, or asset confiscation."
  },
  DIRECTOR_DISQUALIFICATION: {
    id: "RISK_DIRECTOR_DISQUALIFICATION",
    label: "Director Disqualification & Personal Liability",
    type: "Enforcement_Risk",
    description: "Statutory disqualification from holding any corporate directorship for 5 years, personal asset attachment, and DIN deactivation."
  },
  DAILY_COMPOUNDING: {
    id: "RISK_DAILY_COMPOUNDING",
    label: "Daily Compounding Surcharges & Slabs",
    type: "Enforcement_Risk",
    description: "Cumulative non-compliance late fees compounding each day without ceiling until formal defect rectification."
  }
};

// ─── 2. Additional Acts and Authorities Catalog ──────────────────────────────

export const ADDITIONAL_ACTS = [
  {
    id: "ACT_ACT-IND-COMP-2013",
    label: "The Companies Act, 2013",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2013,
      governingBody: "Ministry of Corporate Affairs (MCA)",
      category: "Corporate & Secretarial Governance"
    }
  },
  {
    id: "ACT_ACT-IND-TAX-1961",
    label: "The Income-tax Act, 1961",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 1961,
      governingBody: "Central Board of Direct Taxes (CBDT)",
      category: "Direct Taxation"
    }
  },
  {
    id: "ACT_ACT-IND-EPF-1952",
    label: "The Employees' Provident Funds and Miscellaneous Provisions Act, 1952",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 1952,
      governingBody: "Employees' Provident Fund Organisation (EPFO)",
      category: "Social Security & Retirement Benefits"
    }
  },
  {
    id: "ACT_ACT-IND-CGST-2017",
    label: "Central Goods and Services Tax (CGST) Act, 2017",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2017,
      governingBody: "Central Board of Indirect Taxes and Customs (CBIC)",
      category: "Indirect Taxation & GST"
    }
  },
  {
    id: "ACT_ACT-IND-PMLA-2002",
    label: "The Prevention of Money Laundering Act, 2002 (PMLA)",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2002,
      governingBody: "Directorate of Enforcement (ED) & FIU-IND",
      category: "Financial Crime & Anti-Money Laundering"
    }
  },
  {
    id: "ACT_ACT-IND-DRUGS-1940",
    label: "The Drugs and Cosmetics Act, 1940 & Revised Schedule M",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 1940,
      governingBody: "Central Drugs Standard Control Organisation (CDSCO)",
      category: "Pharmaceutical & Life Sciences Compliance"
    }
  },
  {
    id: "ACT_ACT-IND-WATER-1974",
    label: "The Water (Prevention and Control of Pollution) Act, 1974",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 1974,
      governingBody: "Central & State Pollution Control Boards (CPCB/SPCB)",
      category: "Water Pollution & Effluent Discharge"
    }
  },
  {
    id: "ACT_ACT-IND-AIR-1981",
    label: "The Air (Prevention and Control of Pollution) Act, 1981",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 1981,
      governingBody: "Central & State Pollution Control Boards (CPCB/SPCB)",
      category: "Air Emissions & Industrial Stack Compliance"
    }
  },
  {
    id: "ACT_ACT-IND-HAZWASTE-2016",
    label: "Hazardous and Other Wastes (Management & Transboundary Movement) Rules, 2016",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2016,
      governingBody: "Ministry of Environment, Forest and Climate Change (MoEFCC)",
      category: "Hazardous Waste Management"
    }
  },
  {
    id: "ACT_ACT-IND-FIRE-SAFETY",
    label: "State Fire Prevention and Life Safety Measures Acts",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "State",
      enactedYear: 2006,
      governingBody: "Directorate of Fire Services & Municipal Authorities",
      category: "Occupational Fire Safety & Facility Licensing"
    }
  },
  {
    id: "ACT_ACT-IND-POSH-2013",
    label: "Sexual Harassment of Women at Workplace (Prevention, Prohibition and Redressal) Act, 2013",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2013,
      governingBody: "Ministry of Women and Child Development",
      category: "Workplace Gender Equality & POSH"
    }
  },
  {
    id: "ACT_ACT-IND-FEMA-1999",
    label: "Foreign Exchange Management Act, 1999 (FEMA)",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 1999,
      governingBody: "Reserve Bank of India (RBI) & Enforcement Directorate",
      category: "Cross-Border Trade & Foreign Exchange"
    }
  },
  {
    id: "ACT_ACT-IND-RERA-2016",
    label: "Real Estate (Regulation and Development) Act, 2016 (RERA)",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2016,
      governingBody: "State Real Estate Regulatory Authorities (RERA)",
      category: "Real Estate & Infrastructure Consumer Protection"
    }
  },
  {
    id: "ACT_ACT-IND-MSMED-2006",
    label: "Micro, Small and Medium Enterprises Development Act, 2006 (MSMED)",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2006,
      governingBody: "Ministry of Micro, Small and Medium Enterprises",
      category: "Supply Chain & MSME Payment Protection"
    }
  },
  {
    id: "ACT_ACT-IND-WAGES-2019",
    label: "The Code on Wages, 2019 / Minimum Wages Act",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2019,
      governingBody: "Ministry of Labour and Employment",
      category: "Wage Floor & Remuneration Standards"
    }
  },
  {
    id: "ACT_ACT-IND-ESIC-1948",
    label: "The Employees' State Insurance Act, 1948 (ESI Act)",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 1948,
      governingBody: "Employees' State Insurance Corporation (ESIC)",
      category: "Employee Medical & Sickness Benefits"
    }
  },
  {
    id: "ACT_ACT-IND-CLINICAL-2010",
    label: "The Clinical Establishments (Registration and Regulation) Act, 2010",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2010,
      governingBody: "National Council for Clinical Establishments",
      category: "Healthcare Infrastructure Standards"
    }
  },
  {
    id: "ACT_ACT-DL-SHOPS-1954",
    label: "The Delhi Shops and Establishments Act, 1954",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "State",
      enactedYear: 1954,
      governingBody: "Labour Department, Government of NCT of Delhi",
      category: "Commercial Establishment Licensing"
    }
  },
  {
    id: "ACT_ACT-IND-SSCODE-2020",
    label: "The Code on Social Security, 2020",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2020,
      governingBody: "Ministry of Labour and Employment",
      category: "Consolidated Social Security & Gratuity"
    }
  },
  {
    id: "ACT_NOTIF-CERT-IN-2022",
    label: "CERT-In Cyber Security Directions 2022 (IT Act Section 70B)",
    type: "Regulatory_Act",
    properties: {
      jurisdiction: "Central",
      enactedYear: 2022,
      governingBody: "Indian Computer Emergency Response Team (CERT-In)",
      category: "Cybersecurity & Incident Reporting"
    }
  }
];

export const ADDITIONAL_AUTHORITIES = [
  {
    id: "AUTH_ministry_of_corporate_affairs_mca",
    label: "Ministry of Corporate Affairs (MCA) & RoC",
    type: "Government_Authority",
    properties: { jurisdiction: "National", tier: "Union Ministry" }
  },
  {
    id: "AUTH_income_tax_department",
    label: "Income Tax Department (CBDT)",
    type: "Government_Authority",
    properties: { jurisdiction: "National", tier: "Direct Tax Authority" }
  },
  {
    id: "AUTH_epfo",
    label: "Employees' Provident Fund Organisation (EPFO)",
    type: "Government_Authority",
    properties: { jurisdiction: "National", tier: "Statutory Social Security Body" }
  },
  {
    id: "AUTH_cbic_dggi",
    label: "Central Board of Indirect Taxes and Customs (CBIC) & DGGI",
    type: "Government_Authority",
    properties: { jurisdiction: "National", tier: "Indirect Tax & Anti-Evasion" }
  },
  {
    id: "AUTH_enforcement_directorate_ed",
    label: "Directorate of Enforcement (ED) & FIU-IND",
    type: "Government_Authority",
    properties: { jurisdiction: "National", tier: "Financial Intelligence & Investigation" }
  },
  {
    id: "AUTH_cdsco",
    label: "Central Drugs Standard Control Organisation (CDSCO)",
    type: "Government_Authority",
    properties: { jurisdiction: "National", tier: "National Regulatory Body for Pharmaceuticals" }
  },
  {
    id: "AUTH_cert_in",
    label: "Indian Computer Emergency Response Team (CERT-In)",
    type: "Government_Authority",
    properties: { jurisdiction: "National", tier: "National Cybersecurity Agency" }
  },
  {
    id: "AUTH_esic",
    label: "Employees' State Insurance Corporation (ESIC)",
    type: "Government_Authority",
    properties: { jurisdiction: "National", tier: "Social Security & Medical Insurance" }
  },
  {
    id: "AUTH_rera",
    label: "Real Estate Regulatory Authority (RERA)",
    type: "Government_Authority",
    properties: { jurisdiction: "State/UT", tier: "Real Estate Supervisory Body" }
  },
  {
    id: "AUTH_fire_services",
    label: "Directorate of Fire and Emergency Services",
    type: "Government_Authority",
    properties: { jurisdiction: "State/Municipal", tier: "Life Safety & Hazard Enforcement" }
  },
  {
    id: "AUTH_delhi_labour_department",
    label: "Labour Department, Government of NCT of Delhi",
    type: "Government_Authority",
    properties: { jurisdiction: "Union Territory", tier: "State Labour Authority" }
  }
];

// ─── 3. Comprehensive Master Provision Catalog with Legal Auditing ─────────────

export const CLASSIFIED_PROVISIONS_DATABASE = [
  // ═════════════════════════════════════════════════════════════════════════════
  // ── 1. EXTREMELY CRITICAL ──
  // (Factory closure, power/water cutoff, non-bailable arrest, penalties >₹1 Cr)
  // ═════════════════════════════════════════════════════════════════════════════
  {
    id: "SEC_ACT-IND-LABOUR-1948_Section_7A",
    actId: "ACT_ACT-IND-LABOUR-1948",
    section: "Section 7A",
    title: "General duties of the occupier (Health, Safety & Welfare)",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Fine up to ₹2 Lakhs under Section 92; repeat contravention up to ₹3 Lakhs + ₹1,000/day continuing default.",
    criminalProceedings: "Mandatory prosecution of Occupier & Factory Manager; imprisonment for a term up to 2 years (up to 3 years for repeat offences).",
    operationsStoppageRisk: "Immediate stop-work orders under Section 40; prohibition of operating hazardous processes; revocation of factory license.",
    directorLiability: "Occupier (deemed Director under Sec 2(n)) is personally named as criminal accused in Magistrate court.",
    governingAuthority: "AUTH_ministry_of_labour_and_employment",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-LABOUR-1948_Section_21",
    actId: "ACT_ACT-IND-LABOUR-1948",
    section: "Section 21",
    title: "Fencing of dangerous machinery & transmission machinery",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Fine up to ₹2 Lakhs; mandatory minimum ₹25,000 fine in case of fatal or serious bodily injury.",
    criminalProceedings: "Rigorous prosecution under Section 92; imprisonment up to 2 years.",
    operationsStoppageRisk: "Factory Inspector issues immediate order under Section 40(1) prohibiting use of dangerous transmission machinery or whole plant until safety guards certified.",
    directorLiability: "Designated Director / Occupier bears strict criminal vicarious liability.",
    governingAuthority: "AUTH_ministry_of_labour_and_employment",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT"]
  },
  {
    id: "SEC_ACT-IND-ENV-1986_Section_7",
    actId: "ACT_ACT-IND-ENV-1986",
    section: "Section 7",
    title: "Prohibition of emissions/pollutants in excess of CPCB standards",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Fine up to ₹1 Lakh under Sec 15 + ₹5,000/day; National Green Tribunal (NGT) environmental damage compensation running into Crores.",
    criminalProceedings: "Cognizable non-bailable prosecution; imprisonment up to 5 years (up to 7 years if default exceeds 1 year).",
    operationsStoppageRisk: "Immediate Section 5 closure order: Sealing of factory gates, total shutdown of manufacturing plant, and disconnection of electricity and industrial water supply.",
    directorLiability: "Company Directors, Partners, and Unit In-charge deemed criminally guilty under Section 16.",
    governingAuthority: "AUTH_ministry_of_environment_forest_and_climate_change_cpcb",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-WATER-1974_Section_33A",
    actId: "ACT_ACT-IND-WATER-1974",
    section: "Section 33A",
    title: "Pollution Board closure orders and utility cutoff directions",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "CPCB Environmental Damage Compensation (EDC) computed on daily formula running into ₹50 Lakhs to ₹5 Crores.",
    criminalProceedings: "Imprisonment for not less than 18 months, extendable to 6 years with fine under Section 41.",
    operationsStoppageRisk: "Direct statutory order to close, prohibit or regulate any industry, and direct electricity board/water board to immediately cut off supply.",
    directorLiability: "Managing Director and Factory In-Charge personally prosecuted under Section 47.",
    governingAuthority: "AUTH_ministry_of_environment_forest_and_climate_change_cpcb",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT"]
  },
  {
    id: "SEC_ACT-IND-AIR-1981_Section_31A",
    actId: "ACT_ACT-IND-AIR-1981",
    section: "Section 31A & Section 21",
    title: "Air pollution closure orders and industrial emission prohibitions",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Compounding environmental damages levied by NGT; fine up to ₹10,000 + ₹5,000 per day under Section 37.",
    criminalProceedings: "Imprisonment for not less than 1 year and 6 months, extendable to 6 years with fine under Section 37; up to 7 years for repeat default.",
    operationsStoppageRisk: "Immediate closure, prohibition or regulation of any industrial operation; immediate cutoff of industrial electricity grid and water supply.",
    directorLiability: "Managing Director, Factory In-Charge, and Environmental Head held vicariously guilty under Section 40.",
    governingAuthority: "AUTH_ministry_of_environment_forest_and_climate_change_cpcb",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT"]
  },
  {
    id: "SEC_ACT-IND-HAZWASTE-2016_Rule_4",
    actId: "ACT_ACT-IND-HAZWASTE-2016",
    section: "Rule 4 & Rule 20",
    title: "Safe handling, barcoded manifests & containment of hazardous wastes",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Environmental compensation running into ₹1 Crore+ determined by CPCB formula; remediation costs charged as arrears of land revenue.",
    criminalProceedings: "Prosecution under Section 15 Environment Protection Act 1986; imprisonment up to 5 years (extendable to 7 years).",
    operationsStoppageRisk: "Immediate revocation of authorization; physical sealing of hazardous waste storage yard; order to cease plant operations.",
    directorLiability: "Occupier and Unit Head personally prosecuted for illegal dumping or unauthorized transfer.",
    governingAuthority: "AUTH_ministry_of_environment_forest_and_climate_change_cpcb",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-DPDP-2023_Section_8",
    actId: "ACT_ACT-IND-DPDP-2023",
    section: "Section 8(6)",
    title: "Reasonable security safeguards & personal data breach intimation",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Statutory adjudication penalty up to ₹250 Crores for failure to take reasonable security safeguards; penalty up to ₹200 Crores for failure to report breach.",
    criminalProceedings: "Civil adjudication under DPDP Act; CERT-In prosecution under Section 70B(7) IT Act (1 year imprisonment for failure to report cybersecurity incident within 6 hours).",
    operationsStoppageRisk: "Data Protection Board of India (DPBI) and Central Government can order total blocking of online service or mobile application under Section 37.",
    directorLiability: "CISO, General Counsel, and Board of Directors personal oversight failure liabilities.",
    governingAuthority: "AUTH_ministry_of_electronics_and_information_technology_meity",
    enforcementRisks: ["MASSIVE_FINANCIAL_PENALTY", "OPERATIONS_STOPPAGE"]
  },
  {
    id: "SEC_NOTIF-CERT-IN-2022_Section_70B",
    actId: "ACT_NOTIF-CERT-IN-2022",
    section: "Directions under Sec 70B(7)",
    title: "Mandatory 6-Hour Cyber Incident Reporting & 180-Day Log Retention",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Fine up to ₹1 Lakh per default plus civil damages for IT security failure under Section 43A running into Crores.",
    criminalProceedings: "Criminal complaint under Section 70B(7) IT Act; imprisonment for a term up to 1 year or fine up to ₹1 Lakh or both for non-compliance with CERT-In directions.",
    operationsStoppageRisk: "DoT/CERT-In directive to ISPs for IP/Domain blacklisting and suspension of enterprise gateway peering.",
    directorLiability: "CISO, Head of Infrastructure, and Managing Director named in criminal prosecution.",
    governingAuthority: "AUTH_cert_in",
    enforcementRisks: ["CRIMINAL_IMPRISONMENT", "OPERATIONS_STOPPAGE"]
  },
  {
    id: "SEC_REG-FSSAI-LIC-2022_Regulation_2.1",
    actId: "ACT_REG-FSSAI-LIC-2022",
    section: "Regulation 2.1 & Section 63",
    title: "Mandatory food business licensing & manufacturing thresholds",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Fine up to ₹5 Lakhs for operating without valid license under Section 63; fine up to ₹10 Lakhs for substandard/unsafe food under Section 59.",
    criminalProceedings: "Imprisonment up to 6 months for unlicensed operations; imprisonment for 7 years to Life Imprisonment in case of adulteration causing grievous hurt or death.",
    operationsStoppageRisk: "Immediate seizure of food stocks, sealing of food processing unit, and immediate revocation of FSSAI License.",
    directorLiability: "Nominated Director / Food Safety Officer criminally liable under Section 66.",
    governingAuthority: "AUTH_food_safety_and_standards_authority_of_india_fssai",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-DRUGS-1940_Section_27",
    actId: "ACT_ACT-IND-DRUGS-1940",
    section: "Section 27 & Revised Schedule M",
    title: "Manufacturing of adulterated/spurious drugs & GMP compliance",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Fine not less than ₹10 Lakhs or 3 times the value of drugs confiscated, whichever is greater, under Section 27(a).",
    criminalProceedings: "Cognizable, non-bailable prosecution; rigorous imprisonment for not less than 10 years extendable to Life Imprisonment under Section 27.",
    operationsStoppageRisk: "Immediate Stop-Production order issued by CDSCO/State Licensing Authority; cancellation of manufacturing license; national product recall.",
    directorLiability: "Manufacturing Chemist, Quality Assurance Head, and Managing Director strictly prosecuted under Section 34.",
    governingAuthority: "AUTH_cdsco",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-CGST-2017_Section_132",
    actId: "ACT_ACT-IND-CGST-2017",
    section: "Section 132 & Rule 21A",
    title: "Fraudulent Input Tax Credit (ITC), Fake Invoicing & GSTIN Cancellation",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Penalty equal to 100% of tax evaded or fraudulent ITC availed under Section 122; 18% statutory interest per annum under Section 50.",
    criminalProceedings: "Cognizable and non-bailable arrest under Section 132(1)(i) where tax evasion/bogus ITC exceeds ₹500 Lakhs (₹5 Crores); rigorous imprisonment up to 5 years with fine.",
    operationsStoppageRisk: "Immediate suspension of GSTIN under Rule 21A without prior notice; automatic blocking of E-Way Bill portal generation under Rule 138E, completely halting all interstate logistics.",
    directorLiability: "Managing Director, CFO, and Authorized Tax Signatories personally arrested by DGGI.",
    governingAuthority: "AUTH_cbic_dggi",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-PMLA-2002_Section_3",
    actId: "ACT_ACT-IND-PMLA-2002",
    section: "Section 3 & Section 4",
    title: "Offence of Money-Laundering, Provisional Attachment & Confiscation",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Unlimited statutory monetary fine; mandatory confiscation of all proceeds of crime and attached corporate properties under Section 8.",
    criminalProceedings: "Non-bailable, cognizable prosecution by Enforcement Directorate; rigorous imprisonment for not less than 3 years extendable to 7 years (up to 10 years under scheduled offences).",
    operationsStoppageRisk: "Provisional attachment under Section 5; total freezing of corporate bank accounts, demat accounts, and physical seizure of business premises by ED.",
    directorLiability: "Directors, Promoters, and Key Management Personnel personally charged under Section 70; reverse burden of proof on accused under Section 24.",
    governingAuthority: "AUTH_enforcement_directorate_ed",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY", "DIRECTOR_DISQUALIFICATION"]
  },
  {
    id: "SEC_ACT-IND-COMP-2013_Section_447",
    actId: "ACT_ACT-IND-COMP-2013",
    section: "Section 447 & Section 448",
    title: "Punishment for Corporate Fraud & Wilful Misrepresentation",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Fine not less than the amount involved in the fraud, but extendable up to 3 times the fraud amount.",
    criminalProceedings: "Non-bailable, cognizable prosecution investigated by Serious Fraud Investigation Office (SFIO); imprisonment for not less than 6 months extendable to 10 years (minimum 3 years if public interest affected).",
    operationsStoppageRisk: "Appointment of government administrator under Section 241/242; freezing of corporate assets by National Company Law Tribunal (NCLT).",
    directorLiability: "Lifetime or multi-year disqualification from holding directorships; personal asset disgorgement under Section 212.",
    governingAuthority: "AUTH_ministry_of_corporate_affairs_mca",
    enforcementRisks: ["CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY", "DIRECTOR_DISQUALIFICATION"]
  },
  {
    id: "SEC_NOTIF-DGFT-FTP-2023_Paragraph_10.05",
    actId: "ACT_NOTIF-DGFT-FTP-2023",
    section: "Paragraph 10.05",
    title: "SCOMET Dual-Use Export Licensing & Authorizations",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Penalty up to 5 times the value of export goods or services under FTDR Act Sec 11; multi-crore asset forfeiture under WMD Act.",
    criminalProceedings: "Prosecution under Weapons of Mass Destruction (WMD) Act 2005 Section 14: Rigorous imprisonment from 5 years up to Life Imprisonment.",
    operationsStoppageRisk: "Cancellation of Importer-Exporter Code (IEC), total freezing of customs clearance, and global trade embargo/blacklisting.",
    directorLiability: "Managing Director, Export Manager, and Signatory personal criminal liability.",
    governingAuthority: "AUTH_directorate_general_of_foreign_trade_dgft",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-FIRE-SAFETY_Section_6",
    actId: "ACT_ACT-IND-FIRE-SAFETY",
    section: "Section 6 & Section 8",
    title: "Mandatory Fire Safety Certificate (Fire NOC) & Emergency Preparedness",
    criticalityTier: "EXTREMELY_CRITICAL",
    financialPenalties: "Penalty up to ₹50,000 plus ₹3,000 per day for continuing non-compliance; property tax attachment.",
    criminalProceedings: "Cognizable prosecution under municipal fire acts and Section 304A IPC (culpable homicide by negligence); imprisonment up to 3 years.",
    operationsStoppageRisk: "Chief Fire Officer issues immediate sealing notice; cancellation of Occupancy Certificate; evacuation and closure of building/factory premises.",
    directorLiability: "Building Occupier, Facility Director, and Managing Director held strictly liable for casualties.",
    governingAuthority: "AUTH_fire_services",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT"]
  },

  // ═════════════════════════════════════════════════════════════════════════════
  // ── 2. CRITICAL ──
  // (5-Yr Director Disqualification, license revocation, bank account freeze)
  // ═════════════════════════════════════════════════════════════════════════════
  {
    id: "SEC_ACT-IND-COMP-2013_Section_137_AOC4",
    actId: "ACT_ACT-IND-COMP-2013",
    section: "Section 137 & Section 164(2)",
    title: "Filing of Financial Statements (AOC-4) and Annual Return (MGT-7)",
    criticalityTier: "CRITICAL",
    financialPenalties: "Company fine up to ₹2 Lakhs; officer in default fine up to ₹50,000; late fee slab of ₹100 per day of delay per form without ceiling.",
    criminalProceedings: "Prosecution under Section 448 for misstatement / willful evasion; summons from Special Court.",
    operationsStoppageRisk: "Strike-off of company name from Register of Companies under Section 248; freezing of corporate bank accounts.",
    directorLiability: "Disqualification of Directors for 5 continuous years under Section 164(2)(a); debarment from board memberships across all Indian companies.",
    governingAuthority: "AUTH_ministry_of_corporate_affairs_mca",
    enforcementRisks: ["DIRECTOR_DISQUALIFICATION", "DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_ACT-IND-TAX-1961_Section_276B",
    actId: "ACT_ACT-IND-TAX-1961",
    section: "Section 276B & Section 201(1A)",
    title: "TDS Deduction and Government Deposit Compliance",
    criticalityTier: "CRITICAL",
    financialPenalties: "1.5% interest per month of delay under Sec 201(1A); 100% penalty equal to tax unpaid under Sec 221; late filing fee ₹200/day.",
    criminalProceedings: "Mandatory rigorous imprisonment for not less than 3 months, extendable to 7 years with fine under Section 276B for failure to deposit deducted TDS.",
    operationsStoppageRisk: "Income Tax recovery notice under Section 226; attachment of company bank accounts and customer receivables by Tax Recovery Officer (TRO).",
    directorLiability: "Managing Director and Principal Officer personally prosecuted in Special Economic Offences Court.",
    governingAuthority: "AUTH_income_tax_department",
    enforcementRisks: ["CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-EPF-1952_Section_14",
    actId: "ACT_ACT-IND-EPF-1952",
    section: "Section 14 & Section 14B",
    title: "Employees' Provident Fund remittance and wage deductions",
    criticalityTier: "CRITICAL",
    financialPenalties: "Damages under Section 14B up to 25% of arrears + penal interest at 12% p.a. under Section 7Q.",
    criminalProceedings: "Non-deposit of employee share deducted from wages constitutes Criminal Breach of Trust under IPC Sec 406/409 (imprisonment up to 3 years); Sec 14 prosecution.",
    operationsStoppageRisk: "EPFO Recovery Officer attaches company bank accounts; issuance of civil prison detention warrants against directors.",
    directorLiability: "All Directors prosecuted as statutory employers under Section 14A.",
    governingAuthority: "AUTH_epfo",
    enforcementRisks: ["CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-ESIC-1948_Section_85",
    actId: "ACT_ACT-IND-ESIC-1948",
    section: "Section 85 & Section 85A",
    title: "Employees' State Insurance contribution remittance and wage recovery",
    criticalityTier: "CRITICAL",
    financialPenalties: "Interest at 12% p.a. under Section 39(5)(a); statutory damages under Section 85B up to 25% of total contribution arrears.",
    criminalProceedings: "Mandatory rigorous imprisonment for not less than 1 year up to 3 years and fine of ₹10,000 under Section 85(i) for failure to pay employee contribution deducted from wages.",
    operationsStoppageRisk: "ESIC Authorized Recovery Officer issues Form 56 attaching corporate bank accounts and seizing factory machinery.",
    directorLiability: "Directors and designated Principal Officers prosecuted as statutory employers under Section 86.",
    governingAuthority: "AUTH_esic",
    enforcementRisks: ["CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-DPDP-2023_Section_6",
    actId: "ACT_ACT-IND-DPDP-2023",
    section: "Section 6",
    title: "Consent architecture and itemized privacy notices",
    criticalityTier: "CRITICAL",
    financialPenalties: "Adjudication by Data Protection Board imposing penalties up to ₹50 Crores for non-compliant consent mechanisms.",
    criminalProceedings: "Civil adjudication under DPDP Act; enforceable as civil court decree.",
    operationsStoppageRisk: "DPBI can direct Data Fiduciary to suspend or cease processing specific personal data categories.",
    directorLiability: "Data Protection Officer (DPO) and Senior Leadership accountability.",
    governingAuthority: "AUTH_ministry_of_electronics_and_information_technology_meity",
    enforcementRisks: ["MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_REG-SEBI-LODR-BRSR-2023_Regulation_34(2)(f)",
    actId: "ACT_REG-SEBI-LODR-BRSR-2023",
    section: "Regulation 34(2)(f)",
    title: "Annual Report BRSR Core Disclosures & ESG Assurance",
    criticalityTier: "CRITICAL",
    financialPenalties: "SEBI Section 15A penalty up to ₹1 Lakh per day of failure up to a maximum of ₹1 Crore.",
    criminalProceedings: "Section 24 SEBI Act prosecution for repeated willful deception.",
    operationsStoppageRisk: "Freezing of promoter shareholding; suspension of securities trading on Stock Exchanges (BSE/NSE).",
    directorLiability: "Managing Director and CFO regulatory reprimand and fine.",
    governingAuthority: "AUTH_securities_and_exchange_board_of_india_sebi",
    enforcementRisks: ["MASSIVE_FINANCIAL_PENALTY", "DIRECTOR_DISQUALIFICATION"]
  },
  {
    id: "SEC_DIR-RBI-CYBER-2023_Chapter_III",
    actId: "ACT_DIR-RBI-CYBER-2023",
    section: "Chapter III",
    title: "IT Risk, Cyber Security Architecture & Incident Reporting",
    criticalityTier: "CRITICAL",
    financialPenalties: "Monetary penalty under Banking Regulation Act ranging from ₹50 Lakhs to ₹5 Crores for major IT resilience breakdowns.",
    criminalProceedings: "Regulatory inquiry; removal of key management personnel under Section 36AA Banking Regulation Act.",
    operationsStoppageRisk: "RBI regulatory embargo on onboarding new digital banking customers or issuing new credit cards.",
    directorLiability: "Board IT Strategy Committee and CISO direct regulatory accountability.",
    governingAuthority: "AUTH_reserve_bank_of_india_rbi",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-FEMA-1999_Section_13",
    actId: "ACT_ACT-IND-FEMA-1999",
    section: "Section 13 & Regulation 9",
    title: "Export Realization Monitoring (EDPMS) & Authorized Dealer Compliance",
    criticalityTier: "CRITICAL",
    financialPenalties: "Penalty up to 3 times the sum involved in contravention; or up to ₹2 Lakhs where unquantifiable, plus ₹5,000 per day continuing penalty.",
    criminalProceedings: "Civil arrest and detention in prison under Section 14 for non-payment of penalty within 90 days of adjudication order.",
    operationsStoppageRisk: "Caution-listing of exporter on RBI EDPMS system, preventing commercial banks from handling export bills; freezing of AD bank foreign exchange accounts.",
    directorLiability: "Managing Director, CFO, and Partners personally liable under Section 42.",
    governingAuthority: "AUTH_enforcement_directorate_ed",
    enforcementRisks: ["MASSIVE_FINANCIAL_PENALTY", "OPERATIONS_STOPPAGE"]
  },
  {
    id: "SEC_ACT-IND-POSH-2013_Section_26",
    actId: "ACT_ACT-IND-POSH-2013",
    section: "Section 4 & Section 26",
    title: "Mandatory Internal Complaints Committee (ICC) & Annual POSH Reporting",
    criticalityTier: "CRITICAL",
    financialPenalties: "Fine of ₹50,000 for non-constitution of ICC; double penalty and enhanced punishment for subsequent convictions.",
    criminalProceedings: "Prosecution before Metropolitan Magistrate upon failure to rectify following statutory notice.",
    operationsStoppageRisk: "Cancellation of business license, revocation of Shops and Establishments registration, or withdrawal of government operating permissions under Section 26(2).",
    directorLiability: "Board of Directors and Employer personally liable for statutory default.",
    governingAuthority: "AUTH_ministry_of_labour_and_employment",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "DIRECTOR_DISQUALIFICATION"]
  },
  {
    id: "SEC_ACT-IND-RERA-2016_Section_59",
    actId: "ACT_ACT-IND-RERA-2016",
    section: "Section 4(2)(l)(D) & Section 59",
    title: "70% Project Escrow Compliance & Mandatory Project Registration",
    criticalityTier: "CRITICAL",
    financialPenalties: "Penalty up to 10% of estimated cost of the real estate project under Section 59(1); up to 5% for false disclosures under Section 60.",
    criminalProceedings: "Imprisonment for a term up to 3 years or fine up to 10% of estimated project cost or both under Section 59(2) for operating without RERA registration.",
    operationsStoppageRisk: "Immediate revocation of project registration under Section 7; freezing of 70% statutory escrow bank account; total ban on marketing, selling, or booking units.",
    directorLiability: "Promoters, Managing Director, and Designated Partners personal criminal liability.",
    governingAuthority: "AUTH_rera",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "CRIMINAL_IMPRISONMENT", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-CLINICAL-2010_Section_41",
    actId: "ACT_ACT-IND-CLINICAL-2010",
    section: "Section 11 & Section 41",
    title: "Clinical Establishment Registration & Minimum Infrastructure Standards",
    criticalityTier: "CRITICAL",
    financialPenalties: "Fine up to ₹50,000 for first offence, ₹2 Lakhs for second, and up to ₹5 Lakhs for subsequent contraventions under Section 41.",
    criminalProceedings: "Criminal complaint for operating unregistered clinical facility or employing non-registered medical practitioners.",
    operationsStoppageRisk: "Immediate sealing of hospital/clinic premises; cancellation of operating license; impounding of clinical and diagnostic machinery.",
    directorLiability: "Medical Superintendent, Managing Trustee, and Hospital Directors personally liable.",
    governingAuthority: "AUTH_clinical_establishments_council",
    enforcementRisks: ["OPERATIONS_STOPPAGE", "MASSIVE_FINANCIAL_PENALTY"]
  },
  {
    id: "SEC_ACT-IND-ENV-1986_Section_9",
    actId: "ACT_ACT-IND-ENV-1986",
    section: "Section 9",
    title: "Furnishing emergency information regarding accident or emissions",
    criticalityTier: "CRITICAL",
    financialPenalties: "Remediation cost recoverable as arrears of land revenue; fine up to ₹1 Lakh.",
    criminalProceedings: "Prosecution under Section 15 for failure to report; imprisonment up to 5 years.",
    operationsStoppageRisk: "SPCB inspection summons and emergency remediation orders.",
    directorLiability: "Occupier and Unit In-charge.",
    governingAuthority: "AUTH_ministry_of_environment_forest_and_climate_change_cpcb",
    enforcementRisks: ["CRIMINAL_IMPRISONMENT"]
  },

  // ═════════════════════════════════════════════════════════════════════════════
  // ── 3. MEDIUM CRITICAL ──
  // (Daily compounding late fees, 12-18% interest, rectification notices)
  // ═════════════════════════════════════════════════════════════════════════════
  {
    id: "SEC_REG-IND-MCA-CSR-2021_Rule_4",
    actId: "ACT_REG-IND-MCA-CSR-2021",
    section: "Rule 4 & Section 135(7)",
    title: "CSR Implementation, Unspent CSR Escrow & Form CSR-1 Registration",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Section 135(7): Penalty up to twice the unspent amount or ₹1 Crore (whichever is less); officer in default fine up to ₹2 Lakhs.",
    criminalProceedings: "Decriminalized to civil monetary penalty under Companies Amendment Act 2020.",
    operationsStoppageRisk: "No physical stoppage, but triggers MCA scrutiny notice and loss of good standing status.",
    directorLiability: "CSR Committee members and CFO penalty.",
    governingAuthority: "AUTH_ministry_of_corporate_affairs_mca",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_REG-IND-MCA-CSR-2021_Rule_8",
    actId: "ACT_REG-IND-MCA-CSR-2021",
    section: "Rule 8",
    title: "CSR Reporting and Board Report Annexure Disclosures",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Penalties for defective Board's Report under Section 134(8): Company fine ₹3 Lakhs, every officer fine ₹50,000.",
    criminalProceedings: "Civil adjudication by ROC Adjudicating Officer.",
    operationsStoppageRisk: "None.",
    directorLiability: "Board of Directors signing the annual report.",
    governingAuthority: "AUTH_ministry_of_corporate_affairs_mca",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_ACT-IND-COMP-2013_Section_173",
    actId: "ACT_ACT-IND-COMP-2013",
    section: "Section 173 & Section 118",
    title: "Board Meetings, 120-Day Maximum Interval & Minutes Maintenance",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Penalty of ₹25,000 on every officer of the company who is in default under Section 173(4); company fine ₹25,000 for minutes default.",
    criminalProceedings: "Civil adjudication by ROC Adjudicating Officer.",
    operationsStoppageRisk: "Invalidation of Board resolutions passed without valid notice or quorum; shareholder injunction.",
    directorLiability: "Company Secretary and Directors participating in default.",
    governingAuthority: "AUTH_ministry_of_corporate_affairs_mca",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_ACT-IND-MSMED-2006_Section_15",
    actId: "ACT_ACT-IND-MSMED-2006",
    section: "Section 15 & Section 16",
    title: "45-Day MSME Payment Timeline & Form MSME-1 Bi-Annual Return",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Mandatory compound interest with monthly rests at 3 times the Bank Rate notified by RBI; Section 405 Companies Act fine ₹20,000 + ₹1,000/day for failure to file MSME-1.",
    criminalProceedings: "Decriminalized civil adjudication by Registrar of Companies.",
    operationsStoppageRisk: "MSME Facilitation Council (MSEFC) award enforceable as civil court decree against corporate bank accounts.",
    directorLiability: "Officer in default fine up to ₹3 Lakhs under Companies Act Section 405.",
    governingAuthority: "AUTH_ministry_of_corporate_affairs_mca",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_ACT-IND-WAGES-2019_Section_54",
    actId: "ACT_ACT-IND-WAGES-2019",
    section: "Section 6 & Section 54",
    title: "Statutory Minimum Wage Payment & Timely Wage Disbursement",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Fine up to ₹50,000 under Section 54(1); repeat offence within 5 years attracts fine up to ₹1 Lakh.",
    criminalProceedings: "Imprisonment for a term up to 3 months for repeat conviction under Section 54(2).",
    operationsStoppageRisk: "Recovery citation issued by Labour Commissioner to District Collector as arrears of land revenue.",
    directorLiability: "Occupier, HR Head, and Payroll Manager named in complaint.",
    governingAuthority: "AUTH_ministry_of_labour_and_employment",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_ACT-IND-SSCODE-2020_Section_53",
    actId: "ACT_ACT-IND-SSCODE-2020",
    section: "Section 53 & Section 133",
    title: "Pro-Rata Gratuity for Fixed-Term Employees & Payment Within 30 Days",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Compound interest at 10% p.a. for delayed disbursement; fine up to ₹20,000 under Section 133.",
    criminalProceedings: "Prosecution before Magistrate for wilful default; imprisonment up to 1 year.",
    operationsStoppageRisk: "Controlling Authority issues certificate for recovery as arrears of land revenue.",
    directorLiability: "Employer and Unit HR Head accountability.",
    governingAuthority: "AUTH_ministry_of_labour_and_employment",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_ACT-IND-CGST-2017_Section_9_3",
    actId: "ACT_ACT-IND-CGST-2017",
    section: "Section 9(3)",
    title: "Reverse Charge Mechanism (RCM) Mandatory Cash Ledger Payment",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Interest at 18% p.a. under Section 50; Section 73 demand plus penalty up to 10% of tax or ₹10,000.",
    criminalProceedings: "None if tax and interest discharged upon discovery.",
    operationsStoppageRisk: "None unless tax demand exceeds statutory threshold.",
    directorLiability: "CFO and Finance Manager reconciliation accountability.",
    governingAuthority: "AUTH_cbic_dggi",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_ACT-MH-SHOPS-2017_Section_6",
    actId: "ACT_ACT-MH-SHOPS-2017",
    section: "Section 6",
    title: "Intimation of commencement of business (Form F)",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Section 29: Fine up to ₹1 Lakh; continuing contravention daily fine up to ₹1,000/day.",
    criminalProceedings: "Prosecution before Judicial Magistrate First Class in case of uncompounded default.",
    operationsStoppageRisk: "Notice to suspend commercial operations if establishment fails to register after inspection notice.",
    directorLiability: "Employer / Managing Director financial liability.",
    governingAuthority: "AUTH_government_of_maharashtra_labour_department",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_ACT-MH-SHOPS-2017_Section_13",
    actId: "ACT_ACT-MH-SHOPS-2017",
    section: "Section 13",
    title: "Working hours, spread-over, and mandatory overtime wages",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Double normal wages payable for overtime; Section 29 penalty up to ₹1 Lakh.",
    criminalProceedings: "Compounded fine by Labour Officer; repeat default referred to Magistrate.",
    operationsStoppageRisk: "None.",
    directorLiability: "Unit HR & Payroll Manager accountability.",
    governingAuthority: "AUTH_government_of_maharashtra_labour_department",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_ACT-IND-LABOUR-1948_Section_40B",
    actId: "ACT_ACT-IND-LABOUR-1948",
    section: "Section 40-B & MH Rule 68",
    title: "Mandatory Appointment of Certified Safety Officers (Threshold ≥500/1,000)",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Fine up to ₹2 Lakhs under Section 92; recurring daily penalty for failure to rectify within 30 days.",
    criminalProceedings: "Complaint before Chief Judicial Magistrate by State Factory Inspector.",
    operationsStoppageRisk: "Inspector issues improvement notice requiring compliance within 30 days prior to work stoppage.",
    directorLiability: "Occupier and Factory Manager administrative liability.",
    governingAuthority: "AUTH_ministry_of_labour_and_employment",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_DIR-RBI-CYBER-2023_Chapter_V",
    actId: "ACT_DIR-RBI-CYBER-2023",
    section: "Chapter V",
    title: "Third-Party Technology Vendor Risk and Due Diligence",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Regulatory supervisory reprimand and directive to terminate non-compliant vendor contracts.",
    criminalProceedings: "None.",
    operationsStoppageRisk: "Mandatory termination of outsourced technology service provider.",
    directorLiability: "Chief Information Officer / Head of Procurement.",
    governingAuthority: "AUTH_reserve_bank_of_india_rbi",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },
  {
    id: "SEC_REG-FSSAI-LIC-2022_Regulation_2.2",
    actId: "ACT_REG-FSSAI-LIC-2022",
    section: "Regulation 2.2",
    title: "Food Recall Management and Traceability Records",
    criticalityTier: "MEDIUM_CRITICAL",
    financialPenalties: "Failure to maintain records fine up to ₹2 Lakhs under Section 58 FSSAI Act.",
    criminalProceedings: "None if recall voluntarily executed within statutory timeframe.",
    operationsStoppageRisk: "Recall notice for affected batch.",
    directorLiability: "Quality Assurance Lead.",
    governingAuthority: "AUTH_food_safety_and_standards_authority_of_india_fssai",
    enforcementRisks: ["DAILY_COMPOUNDING"]
  },

  // ═════════════════════════════════════════════════════════════════════════════
  // ── 4. COMPLIANCE & INFORMATIONAL ──
  // (Procedural registers, regular filings, notices, voluntary frameworks)
  // ═════════════════════════════════════════════════════════════════════════════
  {
    id: "SEC_ACT-IND-LABOUR-1948_Section_11",
    actId: "ACT_ACT-IND-LABOUR-1948",
    section: "Section 11",
    title: "Cleanliness and industrial waste disposal registers",
    criticalityTier: "COMPLIANCE_INFORMATIONAL",
    financialPenalties: "Inspector observation notice; fine up to ₹10,000 upon failure to rectify within 30 days.",
    criminalProceedings: "None (procedural compoundable improvement notice).",
    operationsStoppageRisk: "None.",
    directorLiability: "Factory Manager procedural maintenance.",
    governingAuthority: "AUTH_ministry_of_labour_and_employment",
    enforcementRisks: []
  },
  {
    id: "SEC_ACT-IND-COMP-2013_Section_88",
    actId: "ACT_ACT-IND-COMP-2013",
    section: "Section 88 & Secretarial Standards",
    title: "Maintenance of Statutory Registers (Members MGT-1, Debentures MGT-2)",
    criticalityTier: "COMPLIANCE_INFORMATIONAL",
    financialPenalties: "Company fine ₹3 Lakhs; officer fine ₹50,000 + ₹1,000/day under Section 88(5).",
    criminalProceedings: "Compoundable civil penalty by ROC Adjudicating Officer.",
    operationsStoppageRisk: "None.",
    directorLiability: "Company Secretary / Compliance Officer.",
    governingAuthority: "AUTH_ministry_of_corporate_affairs_mca",
    enforcementRisks: []
  },
  {
    id: "SEC_REG-SEBI-LODR-BRSR-2023_Circular_Clause_3",
    actId: "ACT_REG-SEBI-LODR-BRSR-2023",
    section: "Circular Clause 3",
    title: "Value Chain Supplier ESG Assessment Framework",
    criticalityTier: "COMPLIANCE_INFORMATIONAL",
    financialPenalties: "Disclosure observations by Stock Exchange compliance desk.",
    criminalProceedings: "None.",
    operationsStoppageRisk: "None.",
    directorLiability: "ESG Committee oversight.",
    governingAuthority: "AUTH_securities_and_exchange_board_of_india_sebi",
    enforcementRisks: []
  },
  {
    id: "SEC_NOTIF-DGFT-FTP-2023_Paragraph_10.06",
    actId: "ACT_NOTIF-DGFT-FTP-2023",
    section: "Paragraph 10.06",
    title: "Internal Compliance Programme (ICP) for Exporters",
    criticalityTier: "COMPLIANCE_INFORMATIONAL",
    financialPenalties: "Procedural requirement to qualify for bulk export licensing (GAEC).",
    criminalProceedings: "None.",
    operationsStoppageRisk: "None.",
    directorLiability: "Export Compliance Lead.",
    governingAuthority: "AUTH_directorate_general_of_foreign_trade_dgft",
    enforcementRisks: []
  },
  {
    id: "SEC_ACT-DL-SHOPS-1954_Section_15",
    actId: "ACT_ACT-DL-SHOPS-1954",
    section: "Section 15",
    title: "Mandatory Registration of Commercial Establishment in Delhi",
    criticalityTier: "COMPLIANCE_INFORMATIONAL",
    financialPenalties: "Fine up to ₹5,000 per default; continuing default ₹500 per day.",
    criminalProceedings: "None for timely rectified procedural filing.",
    operationsStoppageRisk: "None.",
    directorLiability: "Employer / Business Owner procedural registration.",
    governingAuthority: "AUTH_delhi_labour_department",
    enforcementRisks: []
  }
];

// ─── 4. Knowledge Graph Enrichment Engine ────────────────────────────────────

export function refineKnowledgeGraph() {
  console.log("[KG-Refiner] Loading knowledge graph from:", KG_PATH);
  if (!fs.existsSync(KG_PATH)) {
    throw new Error(`Knowledge graph file not found at: ${KG_PATH}`);
  }

  const kg = JSON.parse(fs.readFileSync(KG_PATH, "utf8"));
  console.log(`[KG-Refiner] Initial state: ${kg.nodes.length} nodes, ${kg.edges.length} edges.`);

  const nodeMap = new Map();
  for (const n of kg.nodes) {
    nodeMap.set(n.id, n);
  }

  // 1. Add Criticality Tier Nodes (4 nodes)
  for (const tier of Object.values(CRITICALITY_TIERS)) {
    if (!nodeMap.has(tier.id)) {
      const tierNode = {
        id: tier.id,
        label: tier.label,
        type: tier.type,
        properties: {
          severityScore: tier.severityScore,
          colorCode: tier.colorCode,
          description: tier.description
        }
      };
      nodeMap.set(tier.id, tierNode);
      console.log(`[KG-Refiner] + Added Criticality Tier Node: ${tier.label}`);
    }
  }

  // 2. Add Enforcement Risk Nodes (5 nodes)
  for (const risk of Object.values(ENFORCEMENT_RISKS)) {
    if (!nodeMap.has(risk.id)) {
      const riskNode = {
        id: risk.id,
        label: risk.label,
        type: risk.type,
        properties: {
          description: risk.description
        }
      };
      nodeMap.set(risk.id, riskNode);
      console.log(`[KG-Refiner] + Added Enforcement Risk Node: ${risk.label}`);
    }
  }

  // 3. Add Additional Regulatory Acts
  for (const act of ADDITIONAL_ACTS) {
    if (!nodeMap.has(act.id)) {
      nodeMap.set(act.id, act);
      console.log(`[KG-Refiner] + Added Regulatory Act Node: ${act.label}`);
    }
  }

  // 4. Add Additional Government Authorities
  for (const auth of ADDITIONAL_AUTHORITIES) {
    if (!nodeMap.has(auth.id)) {
      nodeMap.set(auth.id, auth);
      console.log(`[KG-Refiner] + Added Government Authority Node: ${auth.label}`);
    }
  }

  // 5. Enrich Provision nodes with criticality facets and build relationships
  const newEdges = [];
  const edgeSet = new Set(kg.edges.map(e => `${e.source}->${e.relation || e.type}->${e.target}`));

  const classificationSummary = {
    ExtremelyCritical: 0,
    Critical: 0,
    MediumCritical: 0,
    ComplianceInformational: 0
  };

  for (const prov of CLASSIFIED_PROVISIONS_DATABASE) {
    const tierConfig = CRITICALITY_TIERS[prov.criticalityTier];
    if (prov.criticalityTier === "EXTREMELY_CRITICAL") classificationSummary.ExtremelyCritical++;
    else if (prov.criticalityTier === "CRITICAL") classificationSummary.Critical++;
    else if (prov.criticalityTier === "MEDIUM_CRITICAL") classificationSummary.MediumCritical++;
    else classificationSummary.ComplianceInformational++;

    // Provision Node
    let node = nodeMap.get(prov.id);
    if (!node) {
      node = {
        id: prov.id,
        label: `${prov.section}: ${prov.title}`,
        type: "Section_Provision",
        properties: {}
      };
      nodeMap.set(prov.id, node);
      console.log(`[KG-Refiner] + Created new Section Node: ${node.label}`);
    }

    // Enrich properties
    node.properties = {
      ...node.properties,
      sectionNumber: prov.section,
      criticalityTier: tierConfig.label,
      severityScore: tierConfig.severityScore,
      financialPenalties: prov.financialPenalties,
      criminalProceedings: prov.criminalProceedings,
      operationsStoppageRisk: prov.operationsStoppageRisk,
      directorLiability: prov.directorLiability
    };

    // Edge: Provision -> Criticality Tier
    const tierEdgeKey = `${node.id}->HAS_CRITICALITY_TIER->${tierConfig.id}`;
    if (!edgeSet.has(tierEdgeKey)) {
      newEdges.push({
        source: node.id,
        target: tierConfig.id,
        relation: "HAS_CRITICALITY_TIER",
        properties: { severityScore: tierConfig.severityScore }
      });
      edgeSet.add(tierEdgeKey);
    }

    // Edges: Provision -> Enforcement Risks
    for (const riskKey of prov.enforcementRisks || []) {
      const riskNode = ENFORCEMENT_RISKS[riskKey];
      if (riskNode) {
        const riskEdgeKey = `${node.id}->TRIGGERS_LEGAL_CONSEQUENCE->${riskNode.id}`;
        if (!edgeSet.has(riskEdgeKey)) {
          newEdges.push({
            source: node.id,
            target: riskNode.id,
            relation: "TRIGGERS_LEGAL_CONSEQUENCE",
            properties: { impactType: riskNode.label }
          });
          edgeSet.add(riskEdgeKey);
        }
      }
    }

    // Connect to Act if present
    if (prov.actId && nodeMap.has(prov.actId)) {
      const actEdgeKey = `${prov.actId}->CONTAINS_SECTION->${node.id}`;
      if (!edgeSet.has(actEdgeKey)) {
        newEdges.push({
          source: prov.actId,
          target: node.id,
          relation: "CONTAINS_SECTION"
        });
        edgeSet.add(actEdgeKey);
      }
    }

    // Connect to Governing Authority if present
    if (prov.governingAuthority && nodeMap.has(prov.governingAuthority)) {
      const authEdgeKey = `${prov.governingAuthority}->ENFORCES_PROVISION->${node.id}`;
      if (!edgeSet.has(authEdgeKey)) {
        newEdges.push({
          source: prov.governingAuthority,
          target: node.id,
          relation: "ENFORCES_PROVISION"
        });
        edgeSet.add(authEdgeKey);
      }
    }
  }

  // 6. Update Knowledge Graph object
  const allNodes = Array.from(nodeMap.values());
  const allEdges = [...kg.edges, ...newEdges];

  const updatedKg = {
    version: "3.5.0-criticality-exhaustive",
    generated_at: new Date().toISOString(),
    nodes_count: allNodes.length,
    edges_count: allEdges.length,
    classification_breakdown: classificationSummary,
    nodes: allNodes,
    edges: allEdges
  };

  // Write updated Knowledge Graph
  fs.writeFileSync(KG_PATH, JSON.stringify(updatedKg, null, 2), "utf8");
  console.log(`[KG-Refiner] ✅ Refined Knowledge Graph saved to ${KG_PATH}`);
  console.log(`[KG-Refiner] Total Nodes: ${allNodes.length} (was ${kg.nodes.length}), Total Edges: ${allEdges.length} (was ${kg.edges.length})`);

  // Write Classification Report
  const report = {
    timestamp: new Date().toISOString(),
    version: "3.5.0-criticality-exhaustive",
    summary: classificationSummary,
    totalProvisionsAudited: CLASSIFIED_PROVISIONS_DATABASE.length,
    provisions: CLASSIFIED_PROVISIONS_DATABASE.map(p => ({
      section: p.section,
      title: p.title,
      tier: CRITICALITY_TIERS[p.criticalityTier].label,
      financialPenalties: p.financialPenalties,
      criminalProceedings: p.criminalProceedings,
      operationsStoppageRisk: p.operationsStoppageRisk,
      directorLiability: p.directorLiability,
      enforcementRisks: (p.enforcementRisks || []).map(r => ENFORCEMENT_RISKS[r]?.label || r)
    }))
  };

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), "utf8");
  console.log(`[KG-Refiner] ✅ Classification report written to ${REPORT_PATH}`);

  return { updatedKg, report };
}

// Execute if run directly
refineKnowledgeGraph();
