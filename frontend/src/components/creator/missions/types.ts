export type MissionTabKey = "active" | "drafted" | "completed";

export type MissionTagVariant = "active" | "draft" | "completed";

export interface MissionRowData {
  id: string;
  title: string;
  tagLabel: string;
  tagVariant: MissionTagVariant;
  category: string;
  pool: number;
  perWinner: number;
  responses: number;
  meta: string;
  tab: MissionTabKey;
}
