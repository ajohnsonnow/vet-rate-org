/**
 * Evidence advice: what to gather for a rating level. This file holds advice
 * only. The levels a condition has, and the regulation's words for each, come
 * from disabilityData.json when evidenceRequirements.js builds the schema, so
 * a level never appears here that the rating schedule does not have. A level
 * with no advice below gets the plain checklist built there.
 */

export const EVIDENCE_ADVICE = {
  sleep_apnea: {
    name: "Sleep Apnea",
    category: "Respiratory",
    diagnosticCode: "6847",
    ratingCodes: ["6847"],
    tips: [
      "The key difference between 30% and 50% is the CPAP prescription - per 38 CFR § 4.97",
      "Request CPAP compliance reports from your DME supplier",
      "Secondary to PTSD claims require a nexus explaining the connection",
      "Weight gain from PTSD medications can cause/aggravate sleep apnea",
    ],
    tiers: {
      0: [
        {
          id: "diagnosis",
          label: "Sleep Study/Diagnosis",
          type: "required",
          description:
            "Polysomnography (sleep study) documenting sleep apnea diagnosis",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Sleep Study/Diagnosis",
          type: "required",
          description: "Polysomnography documenting diagnosis",
        },
        {
          id: "hypersomnolence",
          label: "Daytime Hypersomnolence Documentation",
          type: "required",
          description:
            "Medical records showing persistent daytime sleepiness affecting daily activities",
        },
        {
          id: "nexus",
          label: "Service Connection/Nexus",
          type: "required",
          description: "Nexus letter or opinion linking to service",
        },
      ],
      50: [
        {
          id: "diagnosis",
          label: "Sleep Study/Diagnosis",
          type: "required",
          description: "Polysomnography documenting diagnosis",
        },
        {
          id: "cpap_prescription",
          label: "CPAP/BiPAP Prescription",
          type: "required",
          description: "Current prescription for breathing assistance device",
        },
        {
          id: "cpap_compliance",
          label: "Device Usage Records",
          type: "recommended",
          description:
            "CPAP compliance data showing regular use (strengthens claim)",
        },
        {
          id: "nexus",
          label: "Service Connection/Nexus",
          type: "required",
          description: "Nexus letter or opinion linking to service",
        },
      ],
    },
  },
  asthma: {
    name: "Asthma (Bronchial)",
    category: "Respiratory",
    diagnosticCode: "6602",
    ratingCodes: ["6602"],
    tips: [
      "PFT results are critical - request copies of all pulmonary function tests",
      "Document all ER visits and hospitalizations for asthma attacks",
      "Keep a log of rescue inhaler use",
      "Exposure to burn pits, dust, or chemicals during service can establish nexus",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Asthma Diagnosis",
          type: "required",
          description: "Documented diagnosis of bronchial asthma",
        },
        {
          id: "pft",
          label: "Pulmonary Function Tests (PFT)",
          type: "required",
          description:
            "PFT showing FEV-1 of 71-80% predicted, or FEV-1/FVC of 71-80%",
        },
        {
          id: "inhaler",
          label: "Inhalational Therapy",
          type: "required",
          description:
            "Documentation of intermittent inhalational or oral bronchodilator therapy",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Asthma Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "pft",
          label: "Pulmonary Function Tests",
          type: "required",
          description:
            "PFT showing FEV-1 of 56-70% predicted, or FEV-1/FVC of 56-70%",
        },
        {
          id: "daily_therapy",
          label: "Daily Therapy Documentation",
          type: "required",
          description:
            "Evidence of daily inhalational or oral bronchodilator therapy",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      60: [
        {
          id: "diagnosis",
          label: "Asthma Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "pft",
          label: "Pulmonary Function Tests",
          type: "required",
          description:
            "PFT showing FEV-1 of 40-55% predicted, or FEV-1/FVC of 40-55%",
        },
        {
          id: "exacerbations",
          label: "Monthly Exacerbation Records",
          type: "required",
          description:
            "Medical records showing at least monthly physician visits for required care of exacerbations",
        },
        {
          id: "steroid_courses",
          label: "Systemic Corticosteroid Courses",
          type: "recommended",
          description:
            "Documentation of three or more courses of systemic corticosteroids per year",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      100: [
        {
          id: "diagnosis",
          label: "Asthma Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "pft_severe",
          label: "Severely Reduced PFT",
          type: "required",
          description:
            "PFT showing FEV-1 less than 40% predicted, or FEV-1/FVC less than 40%",
        },
        {
          id: "weekly_attacks",
          label: "Weekly Attack Documentation",
          type: "required",
          description:
            "Medical records showing more than one attack per week with episodes of respiratory failure",
        },
        {
          id: "daily_steroids",
          label: "Daily High-Dose Steroids",
          type: "required",
          description:
            "Requirement for daily use of systemic high dose corticosteroids or immuno-suppressive medications",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  sinusitis: {
    name: "Sinusitis (Chronic)",
    category: "Respiratory",
    diagnosticCode: "6510-6514",
    ratingCodes: ["6510"],
    tips: [
      "CT scans are more definitive than X-rays for sinusitis documentation",
      "Keep records of all antibiotic prescriptions",
      '"Incapacitating" means requiring bed rest and treatment by a physician',
      "Document all missed work due to sinus issues",
    ],
    tiers: {
      0: [
        {
          id: "diagnosis",
          label: "Sinusitis Diagnosis",
          type: "required",
          description: "X-ray or CT scan showing sinusitis",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      10: [
        {
          id: "diagnosis",
          label: "Sinusitis Diagnosis",
          type: "required",
          description: "CT scan or clinical diagnosis of chronic sinusitis",
        },
        {
          id: "episodes",
          label: "Episode Documentation",
          type: "required",
          description:
            "Medical records showing 1-2 incapacitating episodes per year requiring prolonged antibiotics, OR 3-6 non-incapacitating episodes with headache, pain, and purulent discharge",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Sinusitis Diagnosis",
          type: "required",
          description: "CT scan or clinical diagnosis",
        },
        {
          id: "frequent_episodes",
          label: "Frequent Episode Documentation",
          type: "required",
          description:
            "Medical records showing 3+ incapacitating episodes per year requiring prolonged antibiotics, OR more than 6 non-incapacitating episodes per year",
        },
        {
          id: "antibiotics",
          label: "Antibiotic Treatment Records",
          type: "recommended",
          description: "Prescription records for antibiotic treatments",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      50: [
        {
          id: "diagnosis",
          label: "Sinusitis Diagnosis",
          type: "required",
          description: "CT scan or clinical diagnosis",
        },
        {
          id: "surgery",
          label: "Radical Surgery Documentation",
          type: "required",
          description: "Records of radical surgery with chronic osteomyelitis",
        },
        {
          id: "constant_symptoms",
          label: "Near Constant Symptoms",
          type: "required",
          description:
            "Documentation of near constant sinusitis characterized by headaches, pain and tenderness of affected sinus, and purulent discharge or crusting after repeated surgeries",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  allergic_rhinitis: {
    name: "Allergic/Vasomotor Rhinitis",
    category: "Respiratory",
    diagnosticCode: "6522",
    ratingCodes: ["6522"],
    tips: [
      "Get a current nasal endoscopy to document obstruction percentage",
      "Polyps significantly increase rating - request imaging or endoscopy",
      "Common secondary to Gulf War service or burn pit exposure",
      "Document all allergy medications and their effectiveness",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Rhinitis Diagnosis",
          type: "required",
          description: "Clinical diagnosis of allergic or vasomotor rhinitis",
        },
        {
          id: "obstruction",
          label: "Nasal Obstruction Documentation",
          type: "required",
          description:
            "Examination showing greater than 50% obstruction of nasal passages on both sides, or complete obstruction on one side",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service (dust, allergen exposure, etc.)",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Rhinitis Diagnosis",
          type: "required",
          description: "Clinical diagnosis",
        },
        {
          id: "polyps",
          label: "Nasal Polyps Documentation",
          type: "required",
          description:
            "Medical records or examination findings documenting presence of nasal polyps",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  copd: {
    name: "Chronic Obstructive Pulmonary Disease (COPD)",
    category: "Respiratory",
    diagnosticCode: "6604",
    ratingCodes: ["6604"],
    tips: [
      "Request PFT with DLCO (diffusion capacity) - this often shows worse impairment",
      "Burn pit exposure during deployment can establish service connection under PACT Act",
      "Document smoking history and when it started (during service)",
      "Supplemental oxygen prescription = 100% rating",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "COPD Diagnosis",
          type: "required",
          description: "Documented diagnosis of COPD",
        },
        {
          id: "pft",
          label: "Pulmonary Function Tests",
          type: "required",
          description:
            "PFT showing FEV-1 of 71-80% predicted, or FEV-1/FVC of 71-80%, or DLCO (SB) of 66-80% predicted",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description:
            "Nexus to service (smoking during service, burn pits, environmental exposure)",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "COPD Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "pft",
          label: "Pulmonary Function Tests",
          type: "required",
          description:
            "PFT showing FEV-1 of 56-70%, or FEV-1/FVC of 56-70%, or DLCO (SB) of 56-65% predicted",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      60: [
        {
          id: "diagnosis",
          label: "COPD Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "pft",
          label: "Pulmonary Function Tests",
          type: "required",
          description:
            "PFT showing FEV-1 of 40-55%, or FEV-1/FVC of 40-55%, or DLCO (SB) of 40-55% predicted",
        },
        {
          id: "oxygen_consumption",
          label: "Cardiopulmonary Exercise Test",
          type: "recommended",
          description:
            "Maximum exercise capacity testing showing 15-20 ml/kg/min oxygen consumption",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      100: [
        {
          id: "diagnosis",
          label: "COPD Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "pft_severe",
          label: "Severely Reduced PFT",
          type: "required",
          description:
            "PFT showing FEV-1 less than 40%, or FEV-1/FVC less than 40%, or DLCO (SB) less than 40% predicted",
        },
        {
          id: "oxygen_therapy",
          label: "Supplemental Oxygen Prescription",
          type: "required",
          description:
            "Documentation of requirement for outpatient oxygen therapy",
        },
        {
          id: "cor_pulmonale",
          label: "Cor Pulmonale or Right Heart Failure",
          type: "recommended",
          description:
            "Cardiac evaluation showing cor pulmonale (right heart failure secondary to lung disease)",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  ptsd: {
    name: "PTSD",
    category: "Mental Health",
    diagnosticCode: "9411",
    ratingCodes: ["9411"],
    tips: [
      "Request your complete mental health records from VA",
      "Buddy statements are CRITICAL for documenting behavioral changes",
      "Keep a symptom journal between C&P exams documenting frequency and severity",
      "The GAF score is no longer used - focus on functional impact",
      "All mental health ratings use the SAME criteria under General Rating Formula",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "PTSD Diagnosis",
          type: "required",
          description: "Formal PTSD diagnosis",
        },
        {
          id: "stressor",
          label: "In-Service Stressor",
          type: "required",
          description: "Documented stressor event",
        },
        {
          id: "treatment",
          label: "Treatment Records",
          type: "required",
          description:
            "Evidence of symptoms controlled by continuous medication",
        },
        {
          id: "mild_symptoms",
          label: "Mild Symptoms Documentation",
          type: "required",
          description:
            "Medical notes documenting mild or transient symptoms decreasing work efficiency during stress",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "PTSD Diagnosis",
          type: "required",
          description: "Formal PTSD diagnosis",
        },
        {
          id: "stressor",
          label: "In-Service Stressor",
          type: "required",
          description: "Documented stressor event",
        },
        {
          id: "depression",
          label: "Depressed Mood Documentation",
          type: "required",
          description:
            "Medical notes documenting depressed mood, anxiety, suspiciousness, panic attacks (weekly or less), chronic sleep impairment, or mild memory loss",
        },
        {
          id: "sleep",
          label: "Sleep Impairment",
          type: "recommended",
          description:
            "Documentation of chronic sleep disturbance (nightmares, insomnia)",
        },
        {
          id: "memory",
          label: "Memory Issues",
          type: "recommended",
          description:
            "Evidence of mild memory loss (forgetting names, directions, recent events)",
        },
      ],
      50: [
        {
          id: "diagnosis",
          label: "PTSD Diagnosis",
          type: "required",
          description: "Formal PTSD diagnosis",
        },
        {
          id: "stressor",
          label: "In-Service Stressor",
          type: "required",
          description: "Documented stressor event",
        },
        {
          id: "panic",
          label: "Panic Attacks",
          type: "required",
          description: "Documentation of panic attacks more than once a week",
        },
        {
          id: "relationships",
          label: "Relationship Difficulties",
          type: "required",
          description:
            "Evidence of difficulty in establishing and maintaining effective work and social relationships",
        },
        {
          id: "judgment",
          label: "Impaired Judgment/Thinking",
          type: "required",
          description:
            "Documentation of flattened affect, circumstantial speech, impaired judgment, or disturbances of motivation and mood",
        },
        {
          id: "buddy_statements",
          label: "Buddy/Lay Statements",
          type: "recommended",
          description:
            "Statements from family/friends about behavioral changes observed",
        },
      ],
      70: [
        {
          id: "diagnosis",
          label: "PTSD Diagnosis",
          type: "required",
          description: "Formal PTSD diagnosis",
        },
        {
          id: "stressor",
          label: "In-Service Stressor",
          type: "required",
          description: "Documented stressor event",
        },
        {
          id: "suicidal_ideation",
          label: "Suicidal Ideation",
          type: "required",
          description: "Documented history of suicidal ideation (even passive)",
        },
        {
          id: "obsessional",
          label: "Obsessional Rituals",
          type: "required",
          description:
            "Evidence of obsessional rituals interfering with routine activities",
        },
        {
          id: "continuous_depression",
          label: "Near-Continuous Depression/Panic",
          type: "required",
          description:
            "Documentation of near-continuous panic or depression affecting ability to function",
        },
        {
          id: "speech",
          label: "Speech Impairment",
          type: "recommended",
          description:
            "Evidence of intermittently illogical, obscure, or irrelevant speech",
        },
        {
          id: "spatial",
          label: "Spatial Disorientation",
          type: "recommended",
          description: "Documentation of spatial disorientation",
        },
        {
          id: "impulse_control",
          label: "Impaired Impulse Control",
          type: "recommended",
          description:
            "Evidence of impaired impulse control (unprovoked irritability with periods of violence)",
        },
      ],
      100: [
        {
          id: "diagnosis",
          label: "PTSD Diagnosis",
          type: "required",
          description: "Formal PTSD diagnosis",
        },
        {
          id: "stressor",
          label: "In-Service Stressor",
          type: "required",
          description: "Documented stressor event",
        },
        {
          id: "danger",
          label: "Persistent Danger to Self/Others",
          type: "required",
          description: "Evidence of persistent danger to self or others",
        },
        {
          id: "hallucinations",
          label: "Gross Impairment/Hallucinations",
          type: "required",
          description:
            "Documentation of gross impairment in thought processes, persistent delusions, or hallucinations",
        },
        {
          id: "memory_severe",
          label: "Severe Memory Impairment",
          type: "required",
          description:
            "Evidence of memory loss for names of close relatives, own occupation, or own name",
        },
        {
          id: "adl",
          label: "ADL Impairment",
          type: "required",
          description:
            "Documentation of inability to perform activities of daily living (including maintenance of minimal personal hygiene)",
        },
        {
          id: "disorientation",
          label: "Disorientation to Time/Place",
          type: "required",
          description: "Evidence of disorientation to time or place",
        },
      ],
    },
  },
  depression: {
    name: "Major Depressive Disorder",
    category: "Mental Health",
    diagnosticCode: "9434",
    ratingCodes: ["9434"],
    tips: [
      "Depression uses SAME criteria as PTSD - General Rating Formula for Mental Disorders",
      "Often claimed secondary to chronic pain conditions",
      "Document all medications and their side effects",
      "Hospitalizations or ER visits for mental health crises are powerful evidence",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "MDD Diagnosis",
          type: "required",
          description: "Formal diagnosis",
        },
        {
          id: "mild_symptoms",
          label: "Mild Symptoms",
          type: "required",
          description:
            "Documentation of mild or transient symptoms that decrease work efficiency only during periods of significant stress",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service or secondary condition",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "MDD Diagnosis",
          type: "required",
          description: "Formal diagnosis",
        },
        {
          id: "depression_docs",
          label: "Depressive Symptoms",
          type: "required",
          description:
            "Medical notes documenting depressed mood, anxiety, suspiciousness, chronic sleep impairment",
        },
        {
          id: "memory",
          label: "Mild Memory Loss",
          type: "recommended",
          description: "Evidence of mild memory loss",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      50: [
        {
          id: "diagnosis",
          label: "MDD Diagnosis",
          type: "required",
          description: "Formal diagnosis",
        },
        {
          id: "flattened_affect",
          label: "Flattened Affect",
          type: "required",
          description: "Documentation of flattened affect",
        },
        {
          id: "panic",
          label: "Panic Attacks",
          type: "required",
          description: "Evidence of panic attacks more than once a week",
        },
        {
          id: "relationships",
          label: "Relationship Difficulties",
          type: "required",
          description:
            "Documentation of difficulty maintaining effective relationships",
        },
        {
          id: "judgment",
          label: "Impaired Judgment",
          type: "recommended",
          description: "Evidence of impaired judgment or abstract thinking",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      70: [
        {
          id: "diagnosis",
          label: "MDD Diagnosis",
          type: "required",
          description: "Formal diagnosis",
        },
        {
          id: "suicidal",
          label: "Suicidal Ideation",
          type: "required",
          description: "Documented suicidal ideation",
        },
        {
          id: "continuous_depression",
          label: "Near-Continuous Depression",
          type: "required",
          description:
            "Documentation of near-continuous depression affecting function independently, appropriately, and effectively",
        },
        {
          id: "impulse",
          label: "Impaired Impulse Control",
          type: "required",
          description: "Evidence of impaired impulse control",
        },
        {
          id: "speech",
          label: "Speech Impairment",
          type: "recommended",
          description: "Intermittently illogical or obscure speech",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      100: [
        {
          id: "diagnosis",
          label: "MDD Diagnosis",
          type: "required",
          description: "Formal diagnosis",
        },
        {
          id: "danger",
          label: "Danger to Self/Others",
          type: "required",
          description: "Evidence of persistent danger to self or others",
        },
        {
          id: "memory_severe",
          label: "Severe Memory Loss",
          type: "required",
          description: "Memory loss for names of close relatives or own name",
        },
        {
          id: "adl",
          label: "ADL Impairment",
          type: "required",
          description: "Inability to perform activities of daily living",
        },
        {
          id: "disorientation",
          label: "Disorientation",
          type: "required",
          description: "Disorientation to time or place",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  anxiety: {
    name: "Generalized Anxiety Disorder",
    category: "Mental Health",
    diagnosticCode: "9400",
    ratingCodes: ["9400"],
    tips: [
      "All anxiety disorders rated under same General Rating Formula",
      "Document panic attack frequency, duration, and triggers",
      "Get statements from employer about work performance issues",
      "Commonly secondary to PTSD or chronic pain conditions",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "GAD Diagnosis",
          type: "required",
          description: "Formal diagnosis",
        },
        {
          id: "mild_symptoms",
          label: "Mild Symptoms",
          type: "required",
          description:
            "Documentation of mild symptoms decreasing work efficiency only during significant stress",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "GAD Diagnosis",
          type: "required",
          description: "Formal diagnosis",
        },
        {
          id: "anxiety_docs",
          label: "Anxiety Documentation",
          type: "required",
          description:
            "Medical notes showing anxiety, suspiciousness, or panic attacks weekly or less",
        },
        {
          id: "sleep",
          label: "Chronic Sleep Impairment",
          type: "recommended",
          description: "Evidence of chronic sleep issues from anxiety",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      50: [
        {
          id: "diagnosis",
          label: "GAD Diagnosis",
          type: "required",
          description: "Formal diagnosis",
        },
        {
          id: "panic_weekly",
          label: "Weekly+ Panic Attacks",
          type: "required",
          description: "Documentation of panic attacks more than once a week",
        },
        {
          id: "relationships",
          label: "Relationship Difficulties",
          type: "required",
          description: "Evidence of difficulty maintaining relationships",
        },
        {
          id: "motivation",
          label: "Disturbances of Motivation",
          type: "required",
          description: "Documentation of disturbances of motivation and mood",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      70: [
        {
          id: "diagnosis",
          label: "GAD Diagnosis",
          type: "required",
          description: "Formal diagnosis",
        },
        {
          id: "suicidal",
          label: "Suicidal Ideation",
          type: "required",
          description: "Documented suicidal ideation",
        },
        {
          id: "continuous_panic",
          label: "Near-Continuous Panic",
          type: "required",
          description:
            "Documentation of near-continuous panic affecting function",
        },
        {
          id: "neglect",
          label: "Neglect of Personal Hygiene",
          type: "recommended",
          description: "Evidence of neglect of personal appearance and hygiene",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      100: [
        {
          id: "diagnosis",
          label: "GAD Diagnosis",
          type: "required",
          description: "Formal diagnosis",
        },
        {
          id: "danger",
          label: "Danger to Self/Others",
          type: "required",
          description: "Persistent danger evidence",
        },
        {
          id: "gross_impairment",
          label: "Gross Impairment",
          type: "required",
          description: "Grossly inappropriate behavior",
        },
        {
          id: "disorientation",
          label: "Disorientation",
          type: "required",
          description: "Disorientation to time or place",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  lumbar_strain: {
    name: "Lumbar Strain / Back Condition",
    category: "Musculoskeletal",
    diagnosticCode: "5237",
    ratingCodes: ["5237"],
    tips: [
      "ROM testing on your WORST day - document flare-ups with medical visits",
      "Per Correia, examiner MUST test active, passive, AND weight-bearing ROM",
      "Radiculopathy (nerve pain down legs) is rated SEPARATELY under DC 8520",
      "Combined ROM = forward flexion + extension + left/right lateral flexion + left/right rotation",
      "Muscle spasm causing abnormal gait can warrant 20% even with better ROM",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Back Condition Diagnosis",
          type: "required",
          description:
            "Documented diagnosis of lumbar condition (strain, DDD, etc.)",
        },
        {
          id: "rom",
          label: "Range of Motion Testing",
          type: "required",
          description:
            "ROM testing showing forward flexion 61-85° OR combined ROM 121-235°, OR muscle spasm, guarding, or localized tenderness not resulting in abnormal gait",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service or secondary to another condition",
        },
      ],
      20: [
        {
          id: "diagnosis",
          label: "Back Condition Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "rom",
          label: "Range of Motion Testing",
          type: "required",
          description:
            "ROM showing forward flexion 31-60° OR combined ROM 120° or less, OR muscle spasm/guarding severe enough to result in abnormal gait or spinal contour",
        },
        {
          id: "muscle_spasm",
          label: "Muscle Spasm/Guarding",
          type: "recommended",
          description:
            "Evidence of muscle spasm or guarding severe enough to cause abnormal gait or abnormal spinal contour",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      40: [
        {
          id: "diagnosis",
          label: "Back Condition Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "rom_severe",
          label: "Severely Limited ROM",
          type: "required",
          description: "ROM testing showing forward flexion 30° or less",
        },
        {
          id: "ankylosis_favorable",
          label: "Favorable Ankylosis Assessment",
          type: "recommended",
          description:
            "Assessment for favorable ankylosis of entire thoracolumbar spine",
        },
        {
          id: "flare_documentation",
          label: "Flare-Up Documentation",
          type: "recommended",
          description:
            "Documentation of flare-ups causing additional functional loss",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      50: [
        {
          id: "diagnosis",
          label: "Back Condition Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "ankylosis_unfavorable",
          label: "Unfavorable Ankylosis",
          type: "required",
          description:
            "Medical evidence of unfavorable ankylosis of entire thoracolumbar spine (fixed in flexion or extension)",
        },
        {
          id: "imaging",
          label: "Imaging Studies",
          type: "required",
          description:
            "MRI/X-ray showing structural abnormalities supporting ankylosis",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      100: [
        {
          id: "diagnosis",
          label: "Back Condition Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "ankylosis_entire",
          label: "Entire Spine Ankylosis",
          type: "required",
          description:
            "Medical evidence of unfavorable ankylosis of ENTIRE spine (cervical + thoracolumbar)",
        },
        {
          id: "imaging",
          label: "Comprehensive Imaging",
          type: "required",
          description: "Full spine imaging showing complete fusion/ankylosis",
        },
        {
          id: "functional",
          label: "Functional Impact",
          type: "required",
          description: "Documentation of severe functional limitations",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  cervical_strain: {
    name: "Cervical Strain / Neck Condition",
    category: "Musculoskeletal",
    diagnosticCode: "5237",
    ratingCodes: ["5237"],
    tips: [
      "Cervical conditions often cause upper extremity radiculopathy - rate separately",
      "Document headaches caused by cervical strain",
      "Normal cervical ROM: flexion 45°, extension 45°, lateral 45° each, rotation 80° each",
      "Sleep position difficulties are important functional impact evidence",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Cervical Condition Diagnosis",
          type: "required",
          description: "Documented diagnosis of cervical condition",
        },
        {
          id: "rom",
          label: "Range of Motion Testing",
          type: "required",
          description:
            "ROM showing forward flexion 31-40° OR combined cervical ROM 171-335°, OR muscle spasm/guarding not resulting in abnormal gait",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      20: [
        {
          id: "diagnosis",
          label: "Cervical Condition Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "rom",
          label: "Range of Motion Testing",
          type: "required",
          description:
            "ROM showing forward flexion 16-30° OR combined ROM 170° or less, OR muscle spasm/guarding severe enough to result in abnormal gait or spinal contour",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Cervical Condition Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "rom_severe",
          label: "Severely Limited ROM",
          type: "required",
          description:
            "ROM showing forward flexion 15° or less, OR favorable ankylosis of entire cervical spine",
        },
        {
          id: "imaging",
          label: "Imaging Studies",
          type: "recommended",
          description: "MRI/X-ray showing structural damage",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      40: [
        {
          id: "diagnosis",
          label: "Cervical Condition Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "ankylosis",
          label: "Unfavorable Ankylosis",
          type: "required",
          description:
            "Medical evidence of unfavorable ankylosis of entire cervical spine",
        },
        {
          id: "imaging",
          label: "Imaging Studies",
          type: "required",
          description: "Imaging supporting ankylosis",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  ivds: {
    name: "Intervertebral Disc Syndrome (IVDS)",
    category: "Musculoskeletal",
    diagnosticCode: "5243",
    ratingCodes: ["5243"],
    tips: [
      "IVDS can be rated under ROM formula OR incapacitating episodes formula - VA must use higher",
      '"Incapacitating episode" requires PHYSICIAN-PRESCRIBED bed rest and treatment',
      "Keep detailed records of all episodes requiring bed rest",
      "Radiculopathy from disc disease rated SEPARATELY",
    ],
    tiers: {
      60: [
        {
          id: "diagnosis",
          label: "IVDS Diagnosis",
          type: "required",
          description: "MRI/CT confirming disc disease",
        },
        {
          id: "episodes_severe",
          label: "Severe Incapacitating Episodes",
          type: "required",
          description:
            "Medical records showing at least 6 weeks of physician-prescribed bed rest during past 12 months",
        },
        {
          id: "nerve_studies",
          label: "Nerve Conduction Studies",
          type: "recommended",
          description: "EMG/NCS documenting nerve involvement",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  knee_limitation: {
    name: "Knee Condition (Limitation of Motion)",
    category: "Musculoskeletal",
    diagnosticCode: "5260/5261",
    ratingCodes: ["5260", "5261"],
    tips: [
      "You can get SEPARATE ratings for flexion AND extension limitations",
      "Instability (DC 5257) can be rated IN ADDITION to ROM limitations",
      "Normal knee ROM: 0° extension to 140° flexion",
      "Document flare-ups and additional ROM loss during flares",
      "Bilateral knees are each rated separately with bilateral factor applied",
    ],
    tiers: {
      0: [
        {
          id: "diagnosis",
          label: "Knee Diagnosis",
          type: "required",
          description: "Documented knee condition diagnosis",
        },
        {
          id: "rom",
          label: "Range of Motion Testing",
          type: "required",
          description:
            "ROM testing showing flexion limited to 60° OR extension limited to 5°",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      10: [
        {
          id: "diagnosis",
          label: "Knee Diagnosis",
          type: "required",
          description: "Documented knee condition",
        },
        {
          id: "rom",
          label: "Range of Motion Testing",
          type: "required",
          description:
            "ROM testing showing flexion limited to 45° OR extension limited to 10°",
        },
        {
          id: "pain",
          label: "Painful Motion Documentation",
          type: "recommended",
          description: "Documentation of painful motion",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      20: [
        {
          id: "diagnosis",
          label: "Knee Diagnosis",
          type: "required",
          description: "Documented knee condition",
        },
        {
          id: "rom_moderate",
          label: "Moderate ROM Limitation",
          type: "required",
          description:
            "ROM testing showing flexion limited to 30° OR extension limited to 15°",
        },
        {
          id: "imaging",
          label: "Imaging Studies",
          type: "recommended",
          description: "X-ray or MRI showing structural damage",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Knee Diagnosis",
          type: "required",
          description: "Documented knee condition",
        },
        {
          id: "rom_severe",
          label: "Severe ROM Limitation",
          type: "required",
          description:
            "ROM testing showing flexion limited to 15° OR extension limited to 20°",
        },
        {
          id: "imaging",
          label: "Imaging Studies",
          type: "required",
          description: "X-ray or MRI showing significant damage",
        },
        {
          id: "functional",
          label: "Functional Impact",
          type: "recommended",
          description: "Documentation of impact on walking, stairs, etc.",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      40: [
        {
          id: "diagnosis",
          label: "Knee Diagnosis",
          type: "required",
          description: "Documented knee condition",
        },
        {
          id: "rom_severe",
          label: "Severe Extension Limitation",
          type: "required",
          description: "ROM testing showing extension limited to 30°",
        },
        {
          id: "imaging",
          label: "Imaging Studies",
          type: "required",
          description: "Imaging showing structural cause",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      50: [
        {
          id: "diagnosis",
          label: "Knee Diagnosis",
          type: "required",
          description: "Documented knee condition",
        },
        {
          id: "rom_severe",
          label: "Severe Extension Limitation",
          type: "required",
          description: "ROM testing showing extension limited to 45°",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  knee_instability: {
    name: "Knee Instability/Subluxation",
    category: "Musculoskeletal",
    diagnosticCode: "5257",
    ratingCodes: ["5257"],
    tips: [
      "Instability is rated IN ADDITION to limitation of motion - you can get both",
      "ACL, PCL, MCL, LCL tears all cause instability",
      'Keep a log of all episodes where knee "gave out" or buckled',
      "Knee brace prescription strengthens your claim",
    ],
    tiers: {},
  },
  degenerative_arthritis: {
    name: "Degenerative Arthritis (Osteoarthritis)",
    category: "Musculoskeletal",
    diagnosticCode: "5003",
    ratingCodes: ["5003"],
    tips: [
      "Arthritis is typically rated based on limitation of motion under specific joint DC",
      "If ROM limitation is not compensable, 10% can be assigned with X-ray evidence",
      "Each joint with arthritis can potentially be rated separately",
      "Weight-bearing joint arthritis often progresses - request periodic re-evaluation",
    ],
    tiers: {
      20: [
        {
          id: "diagnosis",
          label: "Arthritis Diagnosis",
          type: "required",
          description: "X-ray confirmed arthritis",
        },
        {
          id: "multiple_joints",
          label: "Multiple Joint Involvement",
          type: "required",
          description:
            "Documentation of arthritis in 2+ major joints or 2+ minor joint groups",
        },
        {
          id: "exacerbations",
          label: "Incapacitating Exacerbations",
          type: "required",
          description: "Evidence of occasional incapacitating exacerbations",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  shoulder_limitation: {
    name: "Shoulder Limitation of Motion",
    category: "Musculoskeletal",
    diagnosticCode: "5201",
    ratingCodes: ["5201"],
    tips: [
      "Major arm = dominant arm (typically right for right-handed person)",
      "Major arm gets higher rating than minor arm at certain levels",
      "Rotator cuff tears are common - get MRI documentation",
      "Document which arm is dominant in your claim",
    ],
    tiers: {
      20: [
        {
          id: "diagnosis",
          label: "Shoulder Diagnosis",
          type: "required",
          description: "Documented shoulder condition",
        },
        {
          id: "rom",
          label: "Range of Motion Testing",
          type: "required",
          description:
            "ROM showing arm can only be raised to shoulder level (90°)",
        },
        {
          id: "dominance",
          label: "Arm Dominance",
          type: "required",
          description: "Documentation of whether major (dominant) or minor arm",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Shoulder Diagnosis",
          type: "required",
          description: "Documented shoulder condition",
        },
        {
          id: "rom",
          label: "Range of Motion Testing",
          type: "required",
          description:
            "ROM showing arm limited to midway between side and shoulder level (approximately 45°)",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      40: [
        {
          id: "diagnosis",
          label: "Shoulder Diagnosis",
          type: "required",
          description: "Documented shoulder condition",
        },
        {
          id: "rom_severe",
          label: "Severe ROM Limitation",
          type: "required",
          description: "ROM showing arm limited to 25° from side",
        },
        {
          id: "imaging",
          label: "Imaging Studies",
          type: "recommended",
          description: "MRI or X-ray showing structural damage",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  ankle_limitation: {
    name: "Ankle Limitation of Motion",
    category: "Musculoskeletal",
    diagnosticCode: "5271",
    ratingCodes: ["5271"],
    tips: [
      "Normal ankle: 20° dorsiflexion, 45° plantar flexion",
      "20% is maximum for limitation of motion alone",
      "Document impact on walking, running, stairs",
    ],
    tiers: {
      20: [
        {
          id: "diagnosis",
          label: "Ankle Diagnosis",
          type: "required",
          description: "Documented ankle condition",
        },
        {
          id: "rom_marked",
          label: "Marked ROM Limitation",
          type: "required",
          description:
            "ROM showing marked limitation (significantly reduced from normal)",
        },
        {
          id: "imaging",
          label: "Imaging Studies",
          type: "recommended",
          description: "X-ray or MRI showing structural cause",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  plantar_fasciitis: {
    name: "Plantar Fasciitis / Foot Injuries",
    category: "Musculoskeletal",
    diagnosticCode: "5276/5284",
    ratingCodes: ["5276", "5284"],
    tips: [
      "Both feet together can be rated or each foot separately depending on DC used",
      "DC 5284 (other foot injuries) may provide better rating than specific DCs",
      "Document all treatments tried: orthotics, injections, physical therapy",
      "Running and prolonged standing during service establishes nexus",
    ],
    tiers: {},
  },
  tinnitus: {
    name: "Tinnitus",
    category: "Auditory",
    diagnosticCode: "6260",
    ratingCodes: ["6260"],
    tips: [
      "10% is the MAXIMUM schedular rating for tinnitus regardless of whether bilateral or unilateral",
      "This is one of the easiest conditions to claim and service-connect",
      "Your DD-214 MOS alone can prove noise exposure (infantry, artillery, aviation, etc.)",
      "Hearing loss can and should be claimed SEPARATELY",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Tinnitus Diagnosis",
          type: "required",
          description:
            "Documented diagnosis of tinnitus (ringing, buzzing, hissing in ears)",
        },
        {
          id: "audiogram",
          label: "Audiological Exam",
          type: "required",
          description:
            "Audiogram or statement from audiologist confirming tinnitus",
        },
        {
          id: "noise_exposure",
          label: "Noise Exposure Evidence",
          type: "required",
          description:
            "Service records showing noise exposure (MOS, combat, flight line, artillery, etc.)",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus linking tinnitus to service noise exposure",
        },
      ],
    },
  },
  hearing_loss: {
    name: "Hearing Loss (Bilateral)",
    category: "Auditory",
    diagnosticCode: "6100",
    ratingCodes: ["6100"],
    tips: [
      "Hearing loss ratings are determined by a mathematical formula using Tables VI/VIa and VII",
      "Both puretone averages AND speech recognition (Maryland CNC) scores are used",
      "Get your worst audiogram results - test when ears are most affected",
      "Exceptional patterns under § 4.86 may allow higher rating",
      "Claim SEPARATELY from tinnitus - you can get both",
    ],
    tiers: {
      0: [
        {
          id: "diagnosis",
          label: "Hearing Loss Diagnosis",
          type: "required",
          description: "Audiogram showing hearing loss",
        },
        {
          id: "audiogram",
          label: "VA Audiogram with Speech Recognition",
          type: "required",
          description:
            "Audiogram with pure tone averages and Maryland CNC speech recognition scores",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to noise exposure in service",
        },
      ],
      10: [
        {
          id: "diagnosis",
          label: "Hearing Loss Diagnosis",
          type: "required",
          description: "Audiogram confirming hearing loss",
        },
        {
          id: "audiogram",
          label: "VA Audiogram",
          type: "required",
          description:
            "Audiogram with PTA and speech recognition scores meeting 10% level per Table VII",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
    formulaLabels: {
      0: "Hearing impairment exists but does not meet compensable level",
      10: "Per Table VI/VIa and Table VII combination",
    },
  },
  menieres: {
    name: "Meniere's Disease",
    category: "Auditory",
    diagnosticCode: "6205",
    ratingCodes: ["6205"],
    tips: [
      "Document EVERY vertigo episode - frequency determines rating",
      "Meniere's can be secondary to acoustic trauma during service",
      "Hearing loss, tinnitus, and vertigo together suggest Meniere's",
      "Keep a symptom diary of vertigo attacks with duration and severity",
    ],
    tiers: {
      30: [
        {
          id: "diagnosis",
          label: "Meniere's Diagnosis",
          type: "required",
          description: "Documented diagnosis of Meniere's disease",
        },
        {
          id: "hearing_loss",
          label: "Hearing Impairment",
          type: "required",
          description: "Audiogram showing hearing loss",
        },
        {
          id: "vertigo",
          label: "Vertigo Documentation",
          type: "required",
          description:
            "Medical records showing vertigo attacks occurring less than once a month",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      60: [
        {
          id: "diagnosis",
          label: "Meniere's Diagnosis",
          type: "required",
          description: "Documented diagnosis of Meniere's disease",
        },
        {
          id: "hearing_loss",
          label: "Hearing Impairment",
          type: "required",
          description: "Documented hearing loss",
        },
        {
          id: "vertigo_monthly",
          label: "Monthly Vertigo Episodes",
          type: "required",
          description:
            "Medical records showing vertigo attacks with cerebellar gait occurring 1-4 times monthly",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      100: [
        {
          id: "diagnosis",
          label: "Meniere's Diagnosis",
          type: "required",
          description: "Documented diagnosis of Meniere's disease",
        },
        {
          id: "hearing_loss",
          label: "Hearing Impairment",
          type: "required",
          description: "Documented hearing loss",
        },
        {
          id: "vertigo_weekly",
          label: "Weekly Vertigo Episodes",
          type: "required",
          description:
            "Medical records showing vertigo attacks occurring more than once weekly with cerebellar gait",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  migraines: {
    name: "Migraine Headaches",
    category: "Neurological",
    diagnosticCode: "8100",
    ratingCodes: ["8100"],
    tips: [
      "Keep a DETAILED headache diary - DATE, TIME, DURATION, SYMPTOMS",
      '"Prostrating" means you must stop what you are doing and lie down - document this',
      "FMLA records and employer statements are GOLD for proving economic impact",
      "Buddy statements from family about your episodes during migraines are valuable",
    ],
    tiers: {
      0: [
        {
          id: "diagnosis",
          label: "Migraine Diagnosis",
          type: "required",
          description: "Documented diagnosis of migraine headaches",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      10: [
        {
          id: "diagnosis",
          label: "Migraine Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "frequency",
          label: "Attack Frequency Documentation",
          type: "required",
          description:
            "Medical records showing prostrating attacks averaging 1 every 2 months",
        },
        {
          id: "prostrating",
          label: "Prostrating Nature",
          type: "required",
          description:
            'Documentation that attacks are "prostrating" (must stop activity and lie down)',
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Migraine Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "frequency_monthly",
          label: "Monthly Attack Documentation",
          type: "required",
          description:
            "Medical records or headache diary showing monthly prostrating attacks",
        },
        {
          id: "headache_log",
          label: "Headache Diary/Log",
          type: "recommended",
          description:
            "Personal headache log documenting frequency, duration, and severity",
        },
        {
          id: "missed_work",
          label: "Work Impact",
          type: "recommended",
          description: "Documentation of missed work or reduced productivity",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      50: [
        {
          id: "diagnosis",
          label: "Migraine Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "frequent_attacks",
          label: "Very Frequent Attacks",
          type: "required",
          description:
            "Documentation of very frequent completely prostrating and prolonged attacks",
        },
        {
          id: "economic_impact",
          label: "Economic Impact Evidence",
          type: "required",
          description:
            "Evidence of severe economic inadaptability (job loss, reduced hours, FMLA records, work restrictions)",
        },
        {
          id: "headache_log",
          label: "Detailed Headache Diary",
          type: "required",
          description: "Comprehensive headache log showing attack patterns",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  tbi: {
    name: "Traumatic Brain Injury (TBI)",
    category: "Neurological",
    diagnosticCode: "8045",
    ratingCodes: ["8045"],
    tips: [
      "TBI residuals are rated on the facets in the regulation table, such as memory and executive functions, judgment, social interaction, orientation and motor activity",
      "Request comprehensive neuropsychological testing",
      "Document ALL TBI residuals: headaches, vision changes, memory, mood changes",
    ],
    tiers: {},
  },
  radiculopathy: {
    name: "Radiculopathy (Sciatic Nerve)",
    category: "Neurological",
    diagnosticCode: "8520",
    ratingCodes: ["8520"],
    tips: [
      "Radiculopathy is rated SEPARATELY from the back/neck condition causing it",
      "Get EMG/nerve conduction studies to document nerve involvement",
      "Each leg can be rated separately if both affected",
      "Upper extremity radiculopathy uses different DCs (8510-8519)",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Radiculopathy Diagnosis",
          type: "required",
          description: "Documented radiculopathy from nerve root compression",
        },
        {
          id: "nerve_exam",
          label: "Neurological Examination",
          type: "required",
          description: "Examination showing mild sensory or motor deficits",
        },
        {
          id: "emg",
          label: "EMG/NCS",
          type: "recommended",
          description: "Nerve conduction studies documenting nerve involvement",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service-connected back/neck condition",
        },
      ],
      20: [
        {
          id: "diagnosis",
          label: "Radiculopathy Diagnosis",
          type: "required",
          description: "Documented radiculopathy",
        },
        {
          id: "nerve_exam",
          label: "Neurological Examination",
          type: "required",
          description: "Examination showing moderate sensory or motor deficits",
        },
        {
          id: "emg",
          label: "EMG/NCS",
          type: "required",
          description: "Nerve conduction studies showing moderate involvement",
        },
        {
          id: "functional",
          label: "Functional Impact",
          type: "recommended",
          description: "Documentation of impact on walking, standing, etc.",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service-connected condition",
        },
      ],
      40: [
        {
          id: "diagnosis",
          label: "Radiculopathy Diagnosis",
          type: "required",
          description: "Documented radiculopathy",
        },
        {
          id: "nerve_exam",
          label: "Neurological Examination",
          type: "required",
          description:
            "Examination showing moderately severe sensory and motor deficits",
        },
        {
          id: "emg",
          label: "EMG/NCS",
          type: "required",
          description:
            "Nerve conduction studies showing significant involvement",
        },
        {
          id: "atrophy",
          label: "Muscle Atrophy",
          type: "recommended",
          description: "Documentation of muscle atrophy",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service-connected condition",
        },
      ],
      60: [
        {
          id: "diagnosis",
          label: "Radiculopathy Diagnosis",
          type: "required",
          description: "Documented radiculopathy",
        },
        {
          id: "severe_exam",
          label: "Severe Neurological Findings",
          type: "required",
          description: "Examination showing severe sensory and motor deficits",
        },
        {
          id: "marked_atrophy",
          label: "Marked Muscular Atrophy",
          type: "required",
          description: "Documentation of marked muscular atrophy",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service-connected condition",
        },
      ],
      80: [
        {
          id: "diagnosis",
          label: "Radiculopathy Diagnosis",
          type: "required",
          description: "Documented complete sciatic nerve paralysis",
        },
        {
          id: "complete_paralysis",
          label: "Complete Paralysis Documentation",
          type: "required",
          description:
            "Examination showing foot dangles and drops, no active movement possible of muscles below knee",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service-connected condition",
        },
      ],
    },
  },
  carpal_tunnel: {
    name: "Carpal Tunnel Syndrome / Median Nerve",
    category: "Neurological",
    diagnosticCode: "8515",
    ratingCodes: ["8515"],
    tips: [
      "Different ratings for dominant (major) vs non-dominant (minor) hand",
      "EMG/NCS is key evidence - request if not done",
      "Bilateral carpal tunnel = separate ratings for each hand",
      "Post-surgical carpal tunnel can still be rated if residuals exist",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Carpal Tunnel Diagnosis",
          type: "required",
          description:
            "Documented carpal tunnel syndrome or median nerve dysfunction",
        },
        {
          id: "nerve_exam",
          label: "Neurological Examination",
          type: "required",
          description: "Positive Tinel and Phalen signs, sensory deficits",
        },
        {
          id: "emg",
          label: "EMG/NCS",
          type: "recommended",
          description:
            "Nerve conduction studies showing median nerve involvement",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service (repetitive motion, trauma)",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Carpal Tunnel Diagnosis",
          type: "required",
          description: "Documented carpal tunnel",
        },
        {
          id: "nerve_exam",
          label: "Neurological Examination",
          type: "required",
          description: "Moderate sensory and motor deficits",
        },
        {
          id: "emg",
          label: "EMG/NCS",
          type: "required",
          description: "Nerve conduction studies showing moderate involvement",
        },
        {
          id: "functional",
          label: "Grip Weakness",
          type: "recommended",
          description: "Documentation of grip weakness and dropping objects",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      50: [
        {
          id: "diagnosis",
          label: "Carpal Tunnel Diagnosis",
          type: "required",
          description: "Documented carpal tunnel",
        },
        {
          id: "severe_findings",
          label: "Severe Neurological Findings",
          type: "required",
          description: "Significant sensory loss and thenar atrophy",
        },
        {
          id: "emg",
          label: "EMG/NCS",
          type: "required",
          description: "Nerve conduction studies showing severe involvement",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      70: [
        {
          id: "diagnosis",
          label: "Median Nerve Paralysis",
          type: "required",
          description: "Complete median nerve paralysis",
        },
        {
          id: "complete_paralysis",
          label: "Complete Paralysis Evidence",
          type: "required",
          description:
            "Hand inclined to ulnar side, index and middle fingers extended, unable to flex, unable to make fist",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  diabetic_neuropathy: {
    name: "Diabetic Peripheral Neuropathy (Sciatic Nerve)",
    category: "Neurological",
    diagnosticCode: "8520",
    ratingCodes: ["8520"],
    tips: [
      "Diabetic neuropathy is rated SECONDARY to diabetes - diabetes must be service-connected first",
      "Each extremity (both legs, both arms if affected) rated separately",
      "EMG/nerve conduction studies provide objective evidence",
      "Document all symptoms: numbness, burning, pain, weakness",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Neuropathy Diagnosis",
          type: "required",
          description: "Documented peripheral neuropathy diagnosis",
        },
        {
          id: "diabetes",
          label: "Diabetes Diagnosis",
          type: "required",
          description: "Service-connected diabetes mellitus",
        },
        {
          id: "nerve_exam",
          label: "Neurological Examination",
          type: "required",
          description:
            "Examination showing mild sensory deficits (numbness, tingling)",
        },
        {
          id: "emg",
          label: "EMG/NCS",
          type: "recommended",
          description: "Nerve conduction studies documenting neuropathy",
        },
      ],
      20: [
        {
          id: "diagnosis",
          label: "Neuropathy Diagnosis",
          type: "required",
          description: "Documented peripheral neuropathy",
        },
        {
          id: "diabetes",
          label: "Diabetes Diagnosis",
          type: "required",
          description: "Service-connected diabetes mellitus",
        },
        {
          id: "moderate_symptoms",
          label: "Moderate Symptoms",
          type: "required",
          description: "Evidence of moderate sensory and motor deficits",
        },
        {
          id: "emg",
          label: "EMG/NCS",
          type: "required",
          description: "Nerve conduction studies showing moderate involvement",
        },
      ],
      40: [
        {
          id: "diagnosis",
          label: "Neuropathy Diagnosis",
          type: "required",
          description: "Documented peripheral neuropathy",
        },
        {
          id: "diabetes",
          label: "Diabetes Diagnosis",
          type: "required",
          description: "Service-connected diabetes mellitus",
        },
        {
          id: "severe_symptoms",
          label: "Moderately Severe Symptoms",
          type: "required",
          description: "Significant sensory and motor impairment",
        },
        {
          id: "atrophy",
          label: "Muscle Atrophy",
          type: "recommended",
          description: "Evidence of muscle atrophy",
        },
      ],
    },
  },
  seizures: {
    name: "Seizure Disorder / Epilepsy (Major Seizures)",
    category: "Neurological",
    diagnosticCode: "8910",
    ratingCodes: ["8910"],
    tips: [
      "Keep a detailed seizure diary with dates, times, types, duration",
      '"Major" seizures involve loss of consciousness; "minor" may be partial/focal',
      "Often secondary to TBI - establish TBI service connection first",
      "Witness statements about seizure episodes are valuable evidence",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Seizure Disorder Diagnosis",
          type: "required",
          description: "Documented diagnosis of epilepsy or seizure disorder",
        },
        {
          id: "eeg",
          label: "EEG",
          type: "recommended",
          description: "EEG showing seizure activity or abnormalities",
        },
        {
          id: "medications",
          label: "Anticonvulsant Medications",
          type: "recommended",
          description: "Prescription records for seizure medications",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service (TBI, injury, illness)",
        },
      ],
      20: [
        {
          id: "diagnosis",
          label: "Seizure Disorder Diagnosis",
          type: "required",
          description: "Documented seizure disorder",
        },
        {
          id: "seizure_log",
          label: "Seizure Frequency Documentation",
          type: "required",
          description:
            "Medical records documenting at least 1 major seizure in last 2 years OR 2+ minor seizures in last 6 months",
        },
        {
          id: "medications",
          label: "Continuous Medication",
          type: "required",
          description: "Evidence of continuous medication requirement",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      40: [
        {
          id: "diagnosis",
          label: "Seizure Disorder Diagnosis",
          type: "required",
          description: "Documented seizure disorder",
        },
        {
          id: "frequent_seizures",
          label: "Frequent Seizure Documentation",
          type: "required",
          description:
            "Medical records showing at least 1 major seizure in last 6 months OR 2+ in last year, OR 5-8 minor seizures weekly",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      60: [
        {
          id: "diagnosis",
          label: "Seizure Disorder Diagnosis",
          type: "required",
          description: "Documented seizure disorder",
        },
        {
          id: "very_frequent",
          label: "Very Frequent Seizures",
          type: "required",
          description:
            "Documentation of at least 1 major seizure in last 4 months, OR 9-10 minor seizures weekly",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      80: [
        {
          id: "diagnosis",
          label: "Seizure Disorder Diagnosis",
          type: "required",
          description: "Documented seizure disorder",
        },
        {
          id: "severe_frequency",
          label: "Severe Seizure Frequency",
          type: "required",
          description:
            "Documentation of at least 1 major seizure in last 3 months, OR more than 10 minor seizures weekly",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      100: [
        {
          id: "diagnosis",
          label: "Seizure Disorder Diagnosis",
          type: "required",
          description: "Documented seizure disorder",
        },
        {
          id: "monthly_major",
          label: "Monthly Major Seizures",
          type: "required",
          description:
            "Documentation averaging at least 1 major seizure per month over last year",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  hypertension: {
    name: "Hypertension",
    category: "Cardiovascular",
    diagnosticCode: "7101",
    ratingCodes: ["7101"],
    tips: [
      "Hypertension must be confirmed by readings taken two or more times on at least 3 different days",
      "Commonly claimed as secondary to PTSD, kidney disease, sleep apnea",
      "Document UNCONTROLLED readings - not readings taken after medication",
      "Presumed for veterans exposed to herbicides (Agent Orange) under the PACT Act",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Hypertension Diagnosis",
          type: "required",
          description: "Documented diagnosis of hypertension",
        },
        {
          id: "bp_readings",
          label: "Blood Pressure Readings",
          type: "required",
          description:
            "Multiple BP readings showing diastolic 100-109 OR systolic 160-199, OR history of diastolic 100+ requiring continuous medication for control",
        },
        {
          id: "medications",
          label: "Medication Records",
          type: "required",
          description:
            "Prescription records showing continuous antihypertensive medication",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description:
            "Nexus to service (started during/within 1 year of service, or secondary to another condition)",
        },
      ],
      20: [
        {
          id: "diagnosis",
          label: "Hypertension Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "bp_readings",
          label: "Blood Pressure Readings",
          type: "required",
          description:
            "Multiple BP readings showing diastolic predominantly 110-119 OR systolic predominantly 200+",
        },
        {
          id: "medications",
          label: "Medication Records",
          type: "recommended",
          description: "Records showing multiple antihypertensive medications",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      40: [
        {
          id: "diagnosis",
          label: "Hypertension Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "bp_readings",
          label: "Blood Pressure Readings",
          type: "required",
          description:
            "Multiple BP readings showing diastolic predominantly 120-129",
        },
        {
          id: "end_organ",
          label: "End Organ Impact",
          type: "recommended",
          description: "Evidence of impact on heart, kidneys, or eyes",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      60: [
        {
          id: "diagnosis",
          label: "Hypertension Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "bp_readings",
          label: "Blood Pressure Readings",
          type: "required",
          description:
            "Multiple BP readings showing diastolic predominantly 130 or more",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  cad: {
    name: "Coronary Artery Disease (CAD)",
    category: "Cardiovascular",
    diagnosticCode: "7005",
    ratingCodes: ["7005"],
    tips: [
      "CAD/Ischemic Heart Disease is PRESUMPTIVE for Vietnam veterans exposed to Agent Orange",
      "Request stress test with METs estimation and echocardiogram with ejection fraction",
      "Stent placement or bypass surgery can establish diagnosis",
      "Heart attack (myocardial infarction) establishes CAD diagnosis",
    ],
    tiers: {},
  },
  gerd: {
    name: "GERD / Hiatal Hernia",
    category: "Digestive",
    diagnosticCode: "7346",
    ratingCodes: ["7346"],
    tips: [
      "GERD is commonly rated as secondary to PTSD medications (NSAIDs, etc.)",
      "Keep a food/symptom diary",
      "Document any esophageal damage from endoscopy (erosions, Barrett's, stricture)",
      "Weight loss must be documented with actual weight records",
    ],
    tiers: {},
  },
  ibs: {
    name: "Irritable Bowel Syndrome (IBS)",
    category: "Digestive",
    diagnosticCode: "7319",
    ratingCodes: ["7319"],
    tips: [
      "IBS is presumptive for Gulf War veterans as a functional GI disorder",
      "Commonly secondary to PTSD or anxiety",
      "Keep a detailed symptom diary",
      "30% is the maximum rating for IBS",
    ],
    tiers: {},
  },
  diabetes: {
    name: "Diabetes Mellitus",
    category: "Endocrine",
    diagnosticCode: "7913",
    ratingCodes: ["7913"],
    tips: [
      "Diabetes Type II is PRESUMPTIVE for Vietnam veterans exposed to Agent Orange",
      "Diabetic complications (neuropathy, retinopathy, nephropathy) are rated SEPARATELY",
      '"Regulation of activities" means doctor-ordered avoidance of strenuous activities - get this in writing',
      "Document ALL hospitalizations for diabetic emergencies",
    ],
    tiers: {
      10: [
        {
          id: "diagnosis",
          label: "Diabetes Diagnosis",
          type: "required",
          description:
            "Documented diagnosis of diabetes mellitus (Type I or II)",
        },
        {
          id: "diet_controlled",
          label: "Diet Control",
          type: "required",
          description:
            "Medical records showing diabetes controlled by diet alone without oral hypoglycemic agent or insulin",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description:
            "Nexus to service (presumptive for Agent Orange exposure)",
        },
      ],
      20: [
        {
          id: "diagnosis",
          label: "Diabetes Diagnosis",
          type: "required",
          description: "Documented diabetes",
        },
        {
          id: "medication",
          label: "Medication Documentation",
          type: "required",
          description:
            "Prescription records showing insulin OR oral hypoglycemic medication",
        },
        {
          id: "diet",
          label: "Restricted Diet",
          type: "required",
          description: "Evidence of required dietary restrictions",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      40: [
        {
          id: "diagnosis",
          label: "Diabetes Diagnosis",
          type: "required",
          description: "Documented diabetes",
        },
        {
          id: "insulin",
          label: "Insulin Requirement",
          type: "required",
          description: "Prescription records showing insulin requirement",
        },
        {
          id: "activity_regulation",
          label: "Activity Regulation",
          type: "required",
          description:
            "Medical documentation showing doctor-prescribed regulation of activities to avoid hypoglycemic episodes",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      60: [
        {
          id: "diagnosis",
          label: "Diabetes Diagnosis",
          type: "required",
          description: "Documented diabetes",
        },
        {
          id: "insulin",
          label: "Insulin Requirement",
          type: "required",
          description: "Insulin prescription",
        },
        {
          id: "hospitalizations",
          label: "Hospitalizations/Visits",
          type: "required",
          description:
            "Records showing 1-2 hospitalizations per year for ketoacidosis/hypoglycemic reactions OR twice monthly diabetic care visits",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      100: [
        {
          id: "diagnosis",
          label: "Diabetes Diagnosis",
          type: "required",
          description: "Documented diabetes",
        },
        {
          id: "multiple_injections",
          label: "Multiple Daily Injections",
          type: "required",
          description: "Documentation of more than one insulin injection daily",
        },
        {
          id: "hospitalizations_severe",
          label: "Frequent Hospitalizations",
          type: "required",
          description:
            "Records showing 3+ hospitalizations per year for ketoacidosis/hypoglycemic reactions OR weekly diabetic care visits",
        },
        {
          id: "weight_loss",
          label: "Progressive Weight/Strength Loss",
          type: "required",
          description:
            "Documented progressive loss of weight and strength attributable to diabetes",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  hypothyroidism: {
    name: "Hypothyroidism",
    category: "Endocrine",
    diagnosticCode: "7903",
    ratingCodes: ["7903"],
    tips: [
      "Get regular thyroid panel labs to document condition",
      "Document ALL symptoms - fatigue, weight changes, cold intolerance, constipation, depression",
      "May be secondary to radiation exposure, certain medications, or autoimmune conditions",
      "Mental symptoms can overlap with depression rating - be strategic",
    ],
    tiers: {},
  },
  eczema: {
    name: "Dermatitis / Eczema",
    category: "Skin",
    diagnosticCode: "7806",
    ratingCodes: ["7806"],
    tips: [
      "PHOTOGRAPH your skin during flare-ups - this is critical evidence",
      '"Systemic therapy" = oral or injected medications (prednisone, methotrexate, biologics)',
      "Topical steroids are NOT systemic therapy",
      '"Exposed areas" = head, face, neck, hands',
      "Schedule C&P exam during a flare-up if possible",
    ],
    tiers: {
      0: [
        {
          id: "diagnosis",
          label: "Dermatitis/Eczema Diagnosis",
          type: "required",
          description: "Documented diagnosis of dermatitis or eczema",
        },
        {
          id: "photos",
          label: "Photographs",
          type: "recommended",
          description: "Photos during flare-ups showing affected areas",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      10: [
        {
          id: "diagnosis",
          label: "Dermatitis/Eczema Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "body_area",
          label: "Affected Area Documentation",
          type: "required",
          description:
            "Examination or photos showing 5-20% of body or exposed areas affected",
        },
        {
          id: "systemic_therapy",
          label: "Systemic Therapy",
          type: "required",
          description:
            "OR documentation of intermittent systemic therapy (corticosteroids, immunosuppressives) for less than 6 weeks/year",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Dermatitis/Eczema Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "body_area",
          label: "Affected Area Documentation",
          type: "required",
          description:
            "Documentation showing 20-40% of body or exposed areas affected",
        },
        {
          id: "systemic_therapy",
          label: "Systemic Therapy 6+ Weeks",
          type: "required",
          description:
            "OR documentation of systemic therapy for 6+ weeks but not constantly",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      60: [
        {
          id: "diagnosis",
          label: "Dermatitis/Eczema Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "body_area_severe",
          label: "Severe Affected Area",
          type: "required",
          description:
            "Documentation showing more than 40% of body or exposed areas affected",
        },
        {
          id: "constant_therapy",
          label: "Constant Systemic Therapy",
          type: "required",
          description:
            "OR documentation of constant/near-constant systemic therapy during past 12 months",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  psoriasis: {
    name: "Psoriasis",
    category: "Skin",
    diagnosticCode: "7816",
    ratingCodes: ["7816"],
    tips: [
      "Same criteria as eczema - body percentage OR systemic therapy determines rating",
      "Biologic medications (Humira, Enbrel) count as systemic therapy",
      "Psoriatic arthritis rated separately under musculoskeletal",
      "Photograph during flare-ups - the condition fluctuates",
    ],
    tiers: {
      0: [
        {
          id: "diagnosis",
          label: "Psoriasis Diagnosis",
          type: "required",
          description: "Documented psoriasis diagnosis",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      10: [
        {
          id: "diagnosis",
          label: "Psoriasis Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "body_area",
          label: "Affected Area",
          type: "required",
          description:
            "Documentation of 5-20% body/exposed area involvement OR intermittent systemic therapy",
        },
        {
          id: "photos",
          label: "Photographs",
          type: "recommended",
          description: "Photos during flare-ups",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      30: [
        {
          id: "diagnosis",
          label: "Psoriasis Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "body_area",
          label: "Affected Area",
          type: "required",
          description:
            "Documentation of 20-40% involvement OR systemic therapy 6+ weeks",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      60: [
        {
          id: "diagnosis",
          label: "Psoriasis Diagnosis",
          type: "required",
          description: "Documented diagnosis",
        },
        {
          id: "severe_involvement",
          label: "Severe Involvement",
          type: "required",
          description:
            "Documentation of >40% body involvement OR constant systemic therapy",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  scars_painful: {
    name: "Scars - Painful/Unstable",
    category: "Skin",
    diagnosticCode: "7804",
    ratingCodes: ["7804"],
    tips: [
      "Each painful/unstable scar counts toward the total",
      "Unstable = frequent loss of covering of skin over scar",
      "Surgical scars from service-connected surgeries are ratable",
      "Can also rate under DC 7801-7805 for size/location if more beneficial",
    ],
    tiers: {
      10: [
        {
          id: "scars",
          label: "Scar Documentation",
          type: "required",
          description:
            "Documentation of 1-2 scars that are unstable (frequent loss of covering over scar) or painful",
        },
        {
          id: "examination",
          label: "Physical Examination",
          type: "required",
          description:
            "Examination documenting pain on palpation or instability",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service (surgical scars, trauma, etc.)",
        },
      ],
      20: [
        {
          id: "scars",
          label: "Multiple Scars",
          type: "required",
          description: "Documentation of 3-4 unstable or painful scars",
        },
        {
          id: "examination",
          label: "Physical Examination",
          type: "required",
          description: "Examination documenting each scar",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
      30: [
        {
          id: "scars",
          label: "Five+ Scars",
          type: "required",
          description: "Documentation of 5+ unstable or painful scars",
        },
        {
          id: "examination",
          label: "Physical Examination",
          type: "required",
          description: "Examination documenting each scar",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  chronic_kidney_disease: {
    name: "Chronic Kidney Disease (CKD)",
    category: "Genitourinary",
    diagnosticCode: "7502",
    ratingCodes: ["7502"],
    tips: [
      "CKD often secondary to service-connected diabetes or hypertension",
      "Get regular labs showing GFR, creatinine, BUN, and urinalysis",
      "Document ALL symptoms: fatigue, edema, nausea, poor appetite",
      "Agent Orange exposure may establish presumptive service connection",
    ],
    tiers: {
      100: [
        {
          id: "diagnosis",
          label: "End-Stage Renal Disease",
          type: "required",
          description: "Documented ESRD/CKD Stage 5",
        },
        {
          id: "dialysis",
          label: "Dialysis or Transplant",
          type: "required",
          description:
            "Documentation of regular dialysis (hemodialysis or peritoneal) OR kidney transplant",
        },
        {
          id: "gfr",
          label: "GFR Less Than 15",
          type: "required",
          description: "Lab work showing GFR less than 15 ml/min/1.73m²",
        },
        {
          id: "nexus",
          label: "Service Connection",
          type: "required",
          description: "Nexus to service",
        },
      ],
    },
  },
  erectile_dysfunction: {
    name: "Erectile Dysfunction",
    category: "Genitourinary",
    diagnosticCode: "7522",
    ratingCodes: ["7522"],
    tips: [
      "Most commonly rated as secondary to diabetes, PTSD, or medications for service-connected conditions",
      "Document all medications tried (Viagra, Cialis, etc.) and their effectiveness",
      "May also claim as secondary to spinal injury or nerve damage",
      "SMC(k) may be available if loss is due to service-connected injury",
    ],
    tiers: {},
  },
  urinary_frequency: {
    name: "Urinary Frequency/Incontinence",
    category: "Genitourinary",
    diagnosticCode: "7542",
    ratingCodes: ["7542"],
    tips: [
      "Keep a voiding diary documenting times and urgency",
      "Document all pads/diapers purchased - receipts help prove constant use",
      "Often secondary to diabetes, prostate conditions, or spinal injuries",
      "UTI history strengthens claim for higher ratings",
    ],
    tiers: {},
  },
  dry_eye: {
    name: "Dry Eye Syndrome",
    category: "Eye",
    diagnosticCode: "6025",
    ratingCodes: ["6025"],
    tips: [
      "Common condition for desert deployment veterans",
      "LASIK surgery during service can cause dry eye",
      "Document ALL eye drops used and frequency",
      "Can be secondary to Sjögren syndrome or medications",
    ],
    tiers: {},
  },
  tmj: {
    name: "Temporomandibular Joint (TMJ) Disorder",
    category: "Dental/Oral",
    diagnosticCode: "9905",
    ratingCodes: ["9905"],
    tips: [
      "Normal interincisal opening is 40-50 mm (measured between front teeth)",
      "Often secondary to PTSD (teeth grinding/bruxism)",
      "Get measured during C&P exam with calipers",
      "Document all treatments tried: night guard, physical therapy, medications",
    ],
    tiers: {},
  },
  endometriosis: {
    name: "Endometriosis",
    category: "Gynecological",
    diagnosticCode: "7629",
    ratingCodes: ["7629"],
    tips: [
      "Diagnosis typically requires laparoscopy",
      "Document all menstrual symptoms, pain patterns, treatments tried",
      "Can cause infertility - document if applicable",
      "May be rated higher if bowel/bladder involvement present",
    ],
    tiers: {},
  },
};
