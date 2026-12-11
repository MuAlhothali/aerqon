import type { SupportedRuleId } from "./rules";

// Saudi framework references for AERQON rules.
//
// A mapping says that a rule produces technical evidence relevant to a
// control reference. It never says the control is met: every framework
// control also has policy, process and people requirements that no automated
// configuration check observes. AERQON is not a compliance assessment and
// does not certify compliance with any framework listed here.
//
// Sources (official documents, checked 2026-12-11):
// - NCNICC-1:2025 Non-CNI Private Sector Entities Cybersecurity Controls, NCA
// - ECC-2:2024 Essential Cybersecurity Controls, NCA
// - CCC-2:2024 Cloud Cybersecurity Controls, NCA (tenant "T" controls)
// - Personal Data Protection Law, Royal Decree M/19, Article 19
// NCNICC references are subcontrols (for example 2-5-1-5 under main control
// 2-5-1). ECC and CCC references are given at subdomain level unless a
// specific tenant subcontrol was confirmed in the published text.

export const frameworkIds = ["NCNICC-1:2025", "ECC-2:2024", "CCC-2:2024", "PDPL"] as const;
export type FrameworkId = (typeof frameworkIds)[number];

export interface FrameworkDefinition {
  readonly frameworkId: FrameworkId;
  readonly name: string;
  readonly nameAr: string;
  readonly issuer: string;
  readonly appliesTo: string;
  readonly appliesToAr: string;
  // Main controls published in the framework, or null where AERQON does not
  // state a count.
  readonly publishedMainControls: number | null;
}

export interface ControlReference {
  readonly referenceId: string;
  readonly frameworkId: FrameworkId;
  readonly controlId: string;
  readonly level: "SUBCONTROL" | "SUBDOMAIN" | "ARTICLE";
  readonly title: string;
  readonly titleAr: string;
}

const freeze = <T extends object>(value: T): Readonly<T> => Object.freeze(value);

export const frameworkDefinitions: Readonly<Record<FrameworkId, Readonly<FrameworkDefinition>>> = freeze({
  "NCNICC-1:2025": freeze({ frameworkId: "NCNICC-1:2025", name: "Non-CNI Private Sector Entities Cybersecurity Controls", nameAr: "ضوابط الأمن السيبراني لجهات القطاع الخاص من غير البنى التحتية الحساسة",
    issuer: "National Cybersecurity Authority (NCA)", appliesTo: "Private sector entities that are not critical national infrastructure", appliesToAr: "جهات القطاع الخاص غير المصنفة بنى تحتية حساسة", publishedMainControls: 65 }),
  "ECC-2:2024": freeze({ frameworkId: "ECC-2:2024", name: "Essential Cybersecurity Controls", nameAr: "الضوابط الأساسية للأمن السيبراني",
    issuer: "National Cybersecurity Authority (NCA)", appliesTo: "Government entities, CNI operators and entities serving them", appliesToAr: "الجهات الحكومية ومشغلو البنى التحتية الحساسة ومن يخدمهم", publishedMainControls: 108 }),
  "CCC-2:2024": freeze({ frameworkId: "CCC-2:2024", name: "Cloud Cybersecurity Controls (tenant)", nameAr: "ضوابط الأمن السيبراني للحوسبة السحابية (المستأجر)",
    issuer: "National Cybersecurity Authority (NCA)", appliesTo: "Cloud service tenants within the ECC scope", appliesToAr: "مستأجرو الخدمات السحابية ضمن نطاق الضوابط الأساسية", publishedMainControls: null }),
  "PDPL": freeze({ frameworkId: "PDPL", name: "Personal Data Protection Law", nameAr: "نظام حماية البيانات الشخصية",
    issuer: "Saudi Data and AI Authority (SDAIA)", appliesTo: "Any entity processing personal data in the Kingdom", appliesToAr: "كل جهة تعالج بيانات شخصية في المملكة", publishedMainControls: null }),
});

const ref = (frameworkId: FrameworkId, controlId: string, level: ControlReference["level"], title: string, titleAr: string): Readonly<ControlReference> =>
  freeze({ referenceId: frameworkId + " " + controlId, frameworkId, controlId, level, title, titleAr });

const references = [
  ref("NCNICC-1:2025", "2-2-1-3", "SUBCONTROL", "Authorization by need-to-know, least privilege and segregation of duties", "منح الصلاحيات وفق الحاجة إلى المعرفة والحد الأدنى من الصلاحيات وفصل المهام"),
  ref("NCNICC-1:2025", "2-5-1-2", "SUBCONTROL", "Network segmentation", "عزل الشبكات وتقسيمها"),
  ref("NCNICC-1:2025", "2-5-1-5", "SUBCONTROL", "Restriction of network ports, protocols and services", "تقييد منافذ الشبكة وبروتوكولاتها وخدماتها"),
  ref("NCNICC-1:2025", "2-8-1-1", "SUBCONTROL", "Encryption of data at rest and in transit", "تشفير البيانات أثناء التخزين والنقل"),
  ref("ECC-2:2024", "2-5", "SUBDOMAIN", "Networks Security Management", "إدارة أمن الشبكات"),
  ref("ECC-2:2024", "2-7", "SUBDOMAIN", "Data and Information Protection", "حماية البيانات والمعلومات"),
  ref("ECC-2:2024", "2-8", "SUBDOMAIN", "Cryptography", "التشفير"),
  ref("CCC-2:2024", "2-4", "SUBDOMAIN", "Networks Security Management", "إدارة أمن الشبكات"),
  ref("CCC-2:2024", "2-6", "SUBDOMAIN", "Data and Information Protection", "حماية البيانات والمعلومات"),
  ref("CCC-2:2024", "2-7-T-1-1", "SUBCONTROL", "Strong encryption per the advanced level of NCS-1:2020", "التشفير القوي وفق المستوى المتقدم من المعايير الوطنية للتشفير"),
  ref("PDPL", "Art. 19", "ARTICLE", "Organizational, administrative and technical measures to protect personal data", "التدابير التنظيمية والإدارية والتقنية لحماية البيانات الشخصية"),
];

export const controlReferences: Readonly<Record<string, Readonly<ControlReference>>> =
  freeze(Object.fromEntries(references.map((item) => [item.referenceId, item])));

export const ruleFrameworkMap: Readonly<Record<SupportedRuleId, readonly string[]>> = freeze({
  "SG-001": freeze(["NCNICC-1:2025 2-5-1-5", "ECC-2:2024 2-5", "CCC-2:2024 2-4"]),
  "SG-002": freeze(["NCNICC-1:2025 2-5-1-5", "ECC-2:2024 2-5", "CCC-2:2024 2-4"]),
  "S3-001": freeze(["NCNICC-1:2025 2-2-1-3", "ECC-2:2024 2-7", "CCC-2:2024 2-6", "PDPL Art. 19"]),
  "S3-002": freeze(["NCNICC-1:2025 2-8-1-1", "ECC-2:2024 2-8", "CCC-2:2024 2-7-T-1-1", "PDPL Art. 19"]),
  "RDS-001": freeze(["NCNICC-1:2025 2-5-1-2", "ECC-2:2024 2-5", "CCC-2:2024 2-4", "PDPL Art. 19"]),
  "RDS-002": freeze(["NCNICC-1:2025 2-8-1-1", "ECC-2:2024 2-8", "CCC-2:2024 2-7-T-1-1", "PDPL Art. 19"]),
});

export const mappingLimitation = "Automated checks see only the technical side of each requirement in the cloud. Policies, procedures and people are outside what they can see, so AERQON does not certify compliance.";
export const mappingLimitationAr = "الفحص الآلي يرى الجانب التقني فقط من كل متطلب في السحابة. السياسات والإجراءات والأشخاص خارج ما يراه، لذلك إيركون لا يمنح شهادة امتثال.";

// Main control of a subcontrol reference: "2-5-1-5" -> "2-5-1".
export function mainControlOf(reference: Readonly<ControlReference>): string | null {
  return reference.level === "SUBCONTROL" && reference.frameworkId !== "CCC-2:2024" ? reference.controlId.split("-").slice(0, 3).join("-") : null;
}

export function referencesForRule(ruleId: string): readonly Readonly<ControlReference>[] {
  if (!Object.hasOwn(ruleFrameworkMap, ruleId)) return [];
  return ruleFrameworkMap[ruleId as SupportedRuleId].map((id) => controlReferences[id]);
}
