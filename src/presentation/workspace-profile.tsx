"use client";
import { createContext, useContext } from "react";
import type { Language } from "./i18n";

// Display identity of a synthetic workspace. Figures always come from the
// projection; a profile only names the workspace and its review trigger.
export interface WorkspaceProfile {
  id: string; initial: string; rulePack: string;
  name: readonly [string, string]; kind: readonly [string, string];
  review: readonly [string, string]; scope: readonly [string, string];
}

export const northstarProfile: WorkspaceProfile = Object.freeze<WorkspaceProfile>({
  id: "northstar", initial: "N", rulePack: "aerqon-core-1.4",
  name: ["Northstar SaaS", "Northstar SaaS"], kind: ["Synthetic workspace", "بيئة تجريبية"],
  review: ["Enterprise customer security review", "مراجعة أمنية لعميل مؤسسي"],
  scope: ["EC2 security groups, S3 buckets and RDS instances. Six versioned configuration controls.", "مجموعات أمان EC2 وحاويات S3 ومثيلات RDS. ست قواعد لإعدادات الأمان بإصدارات محددة."],
});

export const meridianProfile: WorkspaceProfile = Object.freeze<WorkspaceProfile>({
  id: "meridian", initial: "M", rulePack: "aerqon-core-1.5",
  name: ["Meridian Platform", "منصة ميريديان"], kind: ["Synthetic AWS deployment", "نشر AWS اصطناعي"],
  review: ["Pre-launch platform security review", "مراجعة أمنية قبل إطلاق المنصة"],
  scope: ["Synthetic AWS model of a three-tier web stack (Next.js, NestJS, PostgreSQL, S3). Seven versioned configuration controls.", "نموذج AWS اصطناعي لمكونات منصة ميريديان (Next.js وNestJS وPostgreSQL وS3). سبع قواعد لإعدادات الأمان بإصدارات محددة."],
});

const ProfileContext = createContext<WorkspaceProfile>(northstarProfile);
export const WorkspaceProfileProvider = ProfileContext.Provider;
export function useWorkspaceProfile() { return useContext(ProfileContext); }
export const pick = (pair: readonly [string, string], language: Language) => pair[language === "ar" ? 1 : 0];
