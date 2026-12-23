export type MissionCategory = 'Product' | 'Development' | 'Marketing' | 'Events';

export interface Mission {
  id: string;
  title: string;
  category: MissionCategory;
  budget: string;
  dueDate: string;
  submissionCount: {
    current: number;
    total: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface Response {
  id: string;
  missionId: string;
  respondentName: string;
  respondentAvatar?: string;
  missionTitle: string;
  timeSinceSubmission: string;
  submittedAt: Date;
}

export interface DashboardStats {
  activeMissions: number;
  totalResponses: number;
  totalRewards: number;
}

export interface Creator {
  id: string;
  name: string;
  username: string;
  avatar?: string;
  walletBalance: number;
}