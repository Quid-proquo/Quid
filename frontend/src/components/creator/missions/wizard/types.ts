export type MissionType = "product-testing" | "community-participation";

export interface BasicsData {
  missionType: MissionType;
  title: string;
  description: string;
  completionDuration: string;
  participantLimit: number;
  visibility: "public" | "private";
}

export interface EligibilityData {
  whoCanParticipate: string;
  maxSubmissionsPerParticipant: number;
  eligibleRegions: string;
  previousWinnersCanParticipate: boolean;
  additionalRequirement: string;
}

export type TaskResponseType = "paragraph" | "short-answer" | "upload" | "link";

export interface TaskBlock {
  id: string;
  responseType: TaskResponseType;
  title: string;
  instruction: string;
  required: boolean;
}

export interface RewardsData {
  rewardMethod: string;
  totalRewardBudget: number;
  numberOfWinners: number;
}

export type TestPlanNetwork = "mainnet" | "testnet" | "futurenet";

export interface TestPlanStep {
  id: string;
  action: string;
  expectedResult: string;
}

export interface TestPlanData {
  appUrl: string;
  contractAddress: string;
  network: TestPlanNetwork;
  steps: TestPlanStep[];
}

export interface ScheduleData {
  publishOption: "immediately" | "scheduled";
  startDateTime: string;
  closingDateTime: string;
  timeZone: string;
  winnerAnnouncement: string;
  autoCloseWhenFull: boolean;
}

export type ProofNetwork = "testnet" | "mainnet";

export interface ProofRequirementData {
  required: boolean;
  network: ProofNetwork;
  targetContract: string;
  functions: string[];
  minimumCallCount: number;
}

export interface MissionWizardData {
  basics: BasicsData;
  eligibility: EligibilityData;
  tasks: TaskBlock[];
  testPlan: TestPlanData;
  proof: ProofRequirementData;
  rewards: RewardsData;
  schedule: ScheduleData;
}

export type WizardStepKey =
  | "basics"
  | "eligibility"
  | "tasks"
  | "proof"
  | "rewards"
  | "schedule"
  | "review";

export const WIZARD_STEPS: { key: WizardStepKey; label: string }[] = [
  { key: "basics", label: "Basics" },
  { key: "eligibility", label: "Eligibility" },
  { key: "tasks", label: "Tasks" },
  { key: "proof", label: "Proof-of-Test" },
  { key: "rewards", label: "Rewards" },
  { key: "schedule", label: "Schedule" },
  { key: "review", label: "Review & publish" },
];

export const PLATFORM_FEE_RATE = 0.00375;
export const NETWORK_FEE_ESTIMATE = 0.1;

let taskIdCounter = 0;
export function createTaskBlock(overrides: Partial<TaskBlock> = {}): TaskBlock {
  taskIdCounter += 1;
  return {
    id: `task-${Date.now()}-${taskIdCounter}`,
    responseType: "paragraph",
    title: "",
    instruction: "",
    required: false,
    ...overrides,
  };
}

let testPlanStepIdCounter = 0;
export function createTestPlanStep(
  overrides: Partial<TestPlanStep> = {},
): TestPlanStep {
  testPlanStepIdCounter += 1;
  return {
    id: `test-plan-step-${Date.now()}-${testPlanStepIdCounter}`,
    action: "",
    expectedResult: "",
    ...overrides,
  };
}

export const TEST_PLAN_MAX_STEPS = 30;

export function isTestPlanValid(testPlan: TestPlanData): boolean {
  return (
    testPlan.appUrl.trim().length > 0 &&
    testPlan.steps.length > 0 &&
    testPlan.steps.every((step) => step.action.trim().length > 0)
  );
}

export function createDefaultWizardData(
  network: ProofNetwork = "testnet",
): MissionWizardData {
  const now = new Date();
  const inOneWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  return {
    basics: {
      missionType: "product-testing",
      title: "",
      description: "",
      completionDuration: "10 mins",
      participantLimit: 100,
      visibility: "public",
    },
    eligibility: {
      whoCanParticipate: "Anyone with an eligible account",
      maxSubmissionsPerParticipant: 1,
      eligibleRegions: "All",
      previousWinnersCanParticipate: false,
      additionalRequirement: "",
    },
    tasks: [
      createTaskBlock({ responseType: "paragraph" }),
      createTaskBlock({ responseType: "upload" }),
    ],
    testPlan: {
      appUrl: "",
      contractAddress: "",
      network: "testnet",
      steps: [createTestPlanStep()],
    },
    proof: {
      required: false,
      network,
      targetContract: "",
      functions: [],
      minimumCallCount: 1,
    },
    rewards: {
      rewardMethod: "Selected winners",
      totalRewardBudget: 640,
      numberOfWinners: 64,
    },
    schedule: {
      publishOption: "immediately",
      startDateTime: toDateTimeLocal(now),
      closingDateTime: toDateTimeLocal(inOneWeek),
      timeZone: "UTC",
      winnerAnnouncement: toDateTimeLocal(inOneWeek),
      autoCloseWhenFull: false,
    },
  };
}

export function toDateTimeLocal(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDateTime(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function rewardCalculations(
  rewards: RewardsData,
  availableWalletBalance = 0,
) {
  const platformFee = rewards.totalRewardBudget * PLATFORM_FEE_RATE;
  const networkFee = NETWORK_FEE_ESTIMATE;
  const totalRequired = rewards.totalRewardBudget + platformFee + networkFee;
  const remaining = availableWalletBalance - totalRequired;
  const rewardPerWinner =
    rewards.numberOfWinners > 0
      ? rewards.totalRewardBudget / rewards.numberOfWinners
      : 0;

  return {
    platformFee,
    networkFee,
    totalRequired,
    remaining,
    rewardPerWinner,
  };
}
