import type { MailingAttachment, MailingBoard, MailingPreview, MailTemplate, MailTemplateInfo, Phase } from "@/types";
import { apiFetch } from "@/lib/api/client";

// The convocation emails to the teams: one per team, sent one team per
// request (the page loops over a day). A test goes to the admin alone.

// At the finale: one email per finalist for both rounds, its own text
// (`phase`, qualifiers by default)
const at = (phase: Phase) => ({ phase });

export function getMailings(centerDayId: string): Promise<MailingBoard> {
  return apiFetch<MailingBoard>("/mailings", { params: { centerDayId } });
}

export function getFinaleMailings(): Promise<MailingBoard> {
  return apiFetch<MailingBoard>("/mailings", { params: at("finale") });
}

export function getMailingPreview(teamId: string, phase: Phase = "qualifs"): Promise<MailingPreview> {
  return apiFetch<MailingPreview>(`/mailings/${teamId}/preview`, { params: at(phase) });
}

// The email with a template not saved yet (the editor's live preview)
export function getDraftPreview(teamId: string, template: MailTemplate, phase: Phase = "qualifs"): Promise<MailingPreview> {
  return apiFetch<MailingPreview>(`/mailings/${teamId}/preview`, { method: "POST", body: { template }, params: at(phase) });
}

// The admin's subject, title and opening
export function getMailTemplate(phase: Phase = "qualifs"): Promise<MailTemplateInfo> {
  return apiFetch<MailTemplateInfo>("/mailings/template", { params: at(phase) });
}

export function saveMailTemplate(template: MailTemplate, phase: Phase = "qualifs"): Promise<MailTemplateInfo> {
  return apiFetch<MailTemplateInfo>("/mailings/template", { method: "PUT", body: template, params: at(phase) });
}

export function resetMailTemplate(phase: Phase = "qualifs"): Promise<MailTemplateInfo> {
  return apiFetch<MailTemplateInfo>("/mailings/template", { method: "DELETE", params: at(phase) });
}

// `to`: a test's address (the admin's own when left out); ignored for a real send
export function sendMailing(teamId: string, test = false, to?: string, phase: Phase = "qualifs"): Promise<{ test: boolean; sentTo: string[]; attachments: MailingAttachment[] }> {
  return apiFetch(`/mailings/${teamId}/send`, { method: "POST", body: { test, ...(test && to ? { to } : {}) }, params: at(phase) });
}
