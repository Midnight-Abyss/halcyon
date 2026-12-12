export type DealPriority = "high" | "medium" | "low";

export interface Deal {
  id: number;
  clientName: string;
  company: string;
  email: string;
  phone: string;
  value: number;
  stage: string;
  priority: DealPriority;
  lastContact: string;
  notes: string;
  avatar: string;
}
