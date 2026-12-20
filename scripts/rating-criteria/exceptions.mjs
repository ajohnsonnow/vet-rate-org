/**
 * Where an entry in disabilityData.json may differ from the text of 38 CFR
 * Part 4. Everything else has to match. Each exception gives its reason.
 */

/** Notes that are true but come from outside 38 CFR Part 4. */
export const EXTRA_NOTES = {
  7005: {
    text: "Ischemic heart disease, including coronary artery disease, is on VA's list of diseases presumed to be caused by herbicide (Agent Orange) exposure in 38 CFR 3.309(e).",
    reason: "Service connection, not a rating rule: 38 CFR 3.309(e).",
  },
  7101: {
    text: "Hypertension is presumed to be caused by herbicide (Agent Orange) exposure under the PACT Act of 2022 (38 U.S.C. 1116).",
    reason:
      "Service connection, not a rating rule: 38 U.S.C. 1116, PL 117-168.",
  },
  7528: {
    text: "Prostate cancer is on VA's list of diseases presumed to be caused by herbicide (Agent Orange) exposure in 38 CFR 3.309(e).",
    reason: "Service connection, not a rating rule: 38 CFR 3.309(e).",
  },
  7903: {
    text: "Hypothyroidism is presumed to be caused by herbicide (Agent Orange) exposure under the National Defense Authorization Act for Fiscal Year 2021 (38 U.S.C. 1116).",
    reason:
      "Service connection, not a rating rule: 38 U.S.C. 1116, PL 116-283.",
  },
  8515: {
    text: "Carpal tunnel syndrome is an entrapment of the median nerve at the wrist and is rated under this code.",
    reason:
      "The schedule lists the median nerve without naming carpal tunnel syndrome.",
  },
};

/**
 * Entries that stand for a run of codes. The schedule has no criteria for the
 * run as a whole, so these carry no percentages and only point to the codes.
 */
export const GROUP_ENTRIES = {
  "5250-5259": "Hip conditions as one search result.",
  "5256-5262": "Knee conditions as one search result.",
  "5270-5276": "Ankle and foot conditions as one search result.",
  "8510-8540": "Peripheral neuropathy as one search result.",
};

const TB = "TB is the common short form of tuberculosis.";
const SINGLE =
  "Says it is one finger, to set it apart from codes 5126 to 5151.";

/**
 * Names that use a word the schedule's title does not, or that could also be
 * read as a neighboring code's title. The entry must carry exactly this name.
 */
export const NAMES = {
  5002: {
    name: "Rheumatoid Arthritis (Multi-joint Arthritis)",
    reason: "Rheumatoid arthritis is the best known arthritis of this kind.",
  },
  5003: {
    name: "Degenerative Arthritis (Osteoarthritis)",
    reason: "Osteoarthritis is the everyday name.",
  },
  5152: { name: "Amputation, single finger: Thumb", reason: SINGLE },
  5153: { name: "Amputation, single finger: Index finger", reason: SINGLE },
  5154: { name: "Amputation, single finger: Long finger", reason: SINGLE },
  5155: { name: "Amputation, single finger: Ring finger", reason: SINGLE },
  5156: { name: "Amputation, single finger: Little finger", reason: SINGLE },
  5258: {
    name: "Cartilage, Semilunar, Dislocated (Meniscus Tear)",
    reason: "The semilunar cartilage is the meniscus.",
  },
  5259: {
    name: "Cartilage, Semilunar, Removal of (Meniscectomy)",
    reason: "Meniscectomy is the name of the operation.",
  },
  6017: {
    name: "Conjunctivitis, trachomatous, chronic",
    reason: "Keeps the word chronic, as in the title of 6018.",
  },
  6018: {
    name: "Conjunctivitis, other, chronic",
    reason: "Other means not trachomatous, which is 6017.",
  },
  6032: {
    name: "Eyelids, loss of portion of",
    reason: "The title says partial or complete loss.",
  },
  6062: {
    name: "Blindness, both eyes, only light perception",
    reason: "The title says no more than light perception in both eyes.",
  },
  6510: {
    name: "Sinusitis (Chronic)",
    reason: "Every sinusitis code is chronic; this is the one for all sinuses.",
  },
  6604: {
    name: "Chronic Obstructive Pulmonary Disease (COPD)",
    reason: "COPD is the common short form.",
  },
  6701: { name: "Pulmonary TB, active, far advanced", reason: TB },
  6702: { name: "Pulmonary TB, active, moderately advanced", reason: TB },
  6703: { name: "Pulmonary TB, active, minimal", reason: TB },
  6704: { name: "Pulmonary TB, active, advancement unspecified", reason: TB },
  6721: { name: "Pulmonary TB, inactive, far advanced", reason: TB },
  6722: { name: "Pulmonary TB, inactive, moderately advanced", reason: TB },
  6723: { name: "Pulmonary TB, inactive, minimal", reason: TB },
  6724: { name: "Pulmonary TB, inactive, advancement unspecified", reason: TB },
  6730: { name: "Pulmonary TB, chronic, active", reason: TB },
  6731: { name: "Pulmonary TB, chronic, inactive", reason: TB },
  7010: {
    name: "Supraventricular Tachycardia (Including Atrial Fibrillation)",
    reason: "The note under 7010 names atrial fibrillation as one of these.",
  },
  7206: {
    name: "Gastroesophageal reflux disease (GERD)",
    reason: "GERD is the common short form.",
  },
  7344: {
    name: "Benign neoplasms, digestive",
    reason: "The title leaves out that it is in the digestive section.",
  },
  7626: {
    name: "Breast, Surgery (Mastectomy)",
    reason: "The note under 7626 defines mastectomy as this surgery.",
  },
  7801: {
    name: "Burn scars or other scars, not of the head, face, or neck, with underlying soft tissue damage",
    reason: "Differs from 7802 only in with and without, as the titles do.",
  },
  7802: {
    name: "Burn scars or other scars, not of the head, face, or neck, without underlying soft tissue damage",
    reason: "Differs from 7801 only in with and without, as the titles do.",
  },
  7805: {
    name: "Scars, other",
    reason: "Short for a title that lists the other scar codes.",
  },
  7806: {
    name: "Eczema (Atopic Dermatitis)",
    reason: "Atopic dermatitis is the medical name of eczema.",
  },
  8100: {
    name: "Migraine Headaches",
    reason: "The title is the single word migraine.",
  },
  8515: {
    name: "Median nerve, paralysis of (includes Carpal Tunnel Syndrome)",
    reason: "See the note on carpal tunnel syndrome in EXTRA_NOTES.",
  },
  8520: {
    name: "Sciatic nerve, paralysis of (Sciatica, Radiculopathy)",
    reason: "Names the conditions people search for that affect this nerve.",
  },
  8910: {
    name: "Epilepsy (Major Seizures)",
    reason: "The schedule rates grand mal epilepsy as major seizures.",
  },
  9304: {
    name: "Major or mild neurocognitive disorder due to TBI",
    reason: "TBI is the common short form of traumatic brain injury.",
  },
  9404: {
    name: "Obsessive Compulsive Disorder (OCD)",
    reason: "OCD is the common short form.",
  },
  9411: {
    name: "Post-Traumatic Stress Disorder (PTSD)",
    reason: "The usual spelling and short form.",
  },
  9905: {
    name: "Temporomandibular Joint (TMJ) Disorder",
    reason: "TMJ is the common name; the title's short form is TMD.",
  },
};

/** Codes in the bundled schedule that have no entry of their own. */
export const CODES_WITHOUT_ENTRY = {
  6037: "Pinguecula has never been in the app's list.",
};

const HEADING = "A heading. It states no rule.";
const SMC_FOOTNOTE =
  "Footnote. The codes it marks show the note on special monthly compensation.";
const SMC_GENERAL =
  "Points to special monthly compensation in § 3.350 for any claim of this kind and sets no rating. The codes the schedule marks show a note about it.";
const FORMULA_SCOPE =
  "Says which codes use the formula. The parser applies it and the tests check it.";
const UNCLEAR = "Scope not clear from the text, so it is on no entry: ";

const each = (section, reason, texts) =>
  texts.map((text) => ({ section, text, reason }));

/**
 * Text of the schedule that no entry shows. `text` is the start of a sentence,
 * or with `through` the first and last line of a block.
 */
export const NOT_SHOWN = [
  ...each("4.71a", HEADING, [
    "Acute, Subacute, or Chronic Diseases",
    "Prosthetic Implants and Resurfacing",
    "combinations of disabilities",
    "single finger amputations",
    "The Shoulder and Arm",
    "The Elbow and Forearm",
    "Evaluation of Ankylosis or Limitation of Motion of Single or Multiple Digits of the Hand",
    "Multiple Digits:",
    "Ankylosis of Individual Digits",
    "Limitation of Motion of Individual Digits",
    "The Hip and Thigh",
    "The Knee and Leg",
    "Shortening of the Lower Extremity",
    "The Skull",
    "The Coccyx",
  ]),
  ...each("4.71a", SMC_FOOTNOTE, [
    "1 Also entitled to special monthly compensation.",
    "1 Entitled to special monthly compensation.",
    "2 Also entitled to special monthly compensation.",
    "3 Entitled to special monthly compensation.",
    "3 Also entitled to special monthly compensation.",
  ]),
  ...each("4.71a", FORMULA_SCOPE, [
    "Note to DCs 5013 through 5024:",
    "(For diagnostic codes 5235 to 5243 unless 5243 is evaluated",
  ]),
  {
    section: "4.71a",
    text: "Table II - Ratings for Multiple Losses of Extremities",
    through: "Note. - Need for aid attendance or permanently bedridden",
    reason:
      "Levels of special monthly compensation under § 3.350, not percentages for a code.",
  },
  ...each("4.73", HEADING, [
    "The Shoulder Girdle and Arm",
    "The Forearm and Hand",
    "The Foot and Leg",
    "The Pelvic Girdle and Thigh",
    "The Torso and Neck",
    "Miscellaneous",
    "Nondominant",
  ]),
  ...each("4.73", SMC_GENERAL, [
    "When evaluating any claim involving muscle injuries resulting in loss of use",
  ]),
  ...each("4.73", SMC_FOOTNOTE, ["* If bilateral, see § 3.350(a)(3)"]),
  ...each("4.79", HEADING, [
    "Ratings for Impairment of Visual Fields",
    "Ratings for Impairment of Muscle Function",
  ]),
  ...each("4.79", SMC_FOOTNOTE, [
    "1 Review for entitlement to special monthly compensation",
  ]),
  ...each("4.79", "Belongs to 6037, which is in CODES_WITHOUT_ENTRY.", [
    "Evaluate based on disfigurement (diagnostic code 7800).",
  ]),
  ...each("4.87", HEADING, ["Diseases of the Ear"]),
  ...each(
    "4.88b",
    "The bundled text runs two rows of 6350 together. The entry shows both.",
    ["Not to be combined with ratings under DC 7809 Acute"],
  ),
  ...each("4.96", SMC_GENERAL, [
    "When evaluating any claim involving complete organic aphonia",
    "Footnotes in the schedule indicate conditions which potentially",
  ]),
  ...each("4.96", "Gives the codes the rules below it are shown on.", [
    "Special provisions for the application of evaluation criteria",
  ]),
  ...each("4.97", HEADING, [
    "DISEASES OF THE NOSE AND THROAT",
    "DISEASES OF THE TRACHEA AND BRONCHI",
    "DISEASES OF THE LUNGS AND PLEURA - TUBERCULOSIS",
    "NONTUBERCULOUS DISEASES",
  ]),
  ...each("4.97", FORMULA_SCOPE, [
    "General Rating Formula for Sinusitis (DC's 6510 through 6514)",
    "General Rating Formula for Bacterial Infections of the Lung (diagnostic",
    "General Rating Formula for Interstitial Lung Disease (diagnostic",
    "General Rating Formula for Mycotic Lung Disease (diagnostic",
    "General Rating Formula for Restrictive Lung Disease (diagnostic",
  ]),
  ...each("4.97", SMC_FOOTNOTE, [
    "1 Review for entitlement to special monthly compensation",
  ]),
  ...each("4.104", FORMULA_SCOPE, [
    "Diseases of the Heart [Unless otherwise directed, use this",
  ]),
  ...each("4.104", HEADING, ["Diseases of the Arteries and Veins"]),
  ...each("4.115a", "Introduces the section and describes it.", [
    "Diseases of the genitourinary system generally result in disabilities",
    "The following section provides descriptions of various levels",
    "Since the areas of dysfunction described below do not cover",
  ]),
  ...each("4.115b", SMC_GENERAL, [
    "When evaluating any claim involving loss or loss of use of one or more",
    "Footnotes in the schedule indicate conditions which potentially",
  ]),
  ...each("4.115b", SMC_FOOTNOTE, [
    "1 Review for entitlement to special monthly compensation",
  ]),
  ...each(
    "4.116",
    `${UNCLEAR}it is about pregnancy and menopause, which have no code.`,
    [
      "Natural menopause, primary amenorrhea, and pregnancy and childbirth",
      "Chronic residuals of medical or surgical complications of pregnancy may",
    ],
  ),
  ...each("4.116", SMC_GENERAL, [
    "When evaluating any claim involving loss or loss of use of one or more",
    "Footnotes in the schedule indicate conditions which potentially",
  ]),
  ...each("4.116", FORMULA_SCOPE, [
    "General Rating Formula for Disease, Injury, or Adhesions of Female",
  ]),
  ...each("4.116", SMC_FOOTNOTE, [
    "1 Review for entitlement to special monthly compensation",
  ]),
  ...each("4.117", HEADING, [
    "Myeloproliferative Disorders:",
    "(Diagnostic Codes 7704, 7718, 7719)",
  ]),
  ...each("4.118", FORMULA_SCOPE, [
    "General Rating Formula For The Skin For DCs 7806, 7809, 7813-7816",
  ]),
  ...each("4.124a", HEADING, [
    "Organic Diseases of the Central Nervous System",
    "Facets of cognitive impairment and other residuals of TBI",
    "Miscellaneous Diseases",
    "Diseases of the Cranial Nerves",
    "Fifth (trigeminal) cranial nerve",
    "Ninth (glossopharyngeal) cranial nerve",
    "Tenth (pneumogastric, vagus) cranial nerve",
    "Eleventh (spinal accessory, external branch) cranial nerve.",
    "Twelfth (hypoglossal) cranial nerve.",
    "Upper radicular group (fifth and sixth cervicals)",
    "The musculospiral nerve (radial nerve)",
    "The ulnar nerve",
    "External popliteal nerve (common peroneal)",
    "Anterior tibial nerve (deep peroneal)",
    "Internal popliteal nerve (tibial)",
    "Anterior crural nerve (femoral)",
    "The Epilepsies",
  ]),
  ...each(
    "4.124a",
    `${UNCLEAR}it is printed after the last arm nerve and may or may not cover the leg nerves.`,
    ["Combined nerve injuries should be rated by reference to the major"],
  ),
  ...each("4.124a", "Tells VA staff what to read. It sets no rating.", [
    "A thorough study of all material in §§ 4.121 and 4.122",
  ]),
  {
    section: "4.124a",
    text: "Epilepsy and Unemployability:",
    through: "(4) Upon completion of this survey and current examination",
    reason:
      "Tells VA staff how to look into unemployment. It sets no rating for a code.",
  },
  ...each("4.130", "Names the manual VA staff must use. It sets no rating.", [
    "The nomenclature employed in this portion of the rating schedule",
    "Rating agencies must be thoroughly familiar with this manual",
    "The schedule for rating for mental disorders is set forth",
  ]),
];
