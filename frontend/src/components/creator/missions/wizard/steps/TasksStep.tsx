import { ChevronDown, ChevronUp, GripVertical, Plus, Trash2 } from "lucide-react";
import { Checkbox, FieldLabel, SelectField, TextArea, TextInput } from "../fields";
import {
  createTaskBlock,
  createTestPlanStep,
  isTestPlanValid,
  TEST_PLAN_MAX_STEPS,
  type TaskBlock,
  type TaskResponseType,
  type TestPlanData,
  type TestPlanNetwork,
  type TestPlanStep,
} from "../types";

const NETWORK_LABELS: Record<TestPlanNetwork, string> = {
  mainnet: "Mainnet",
  testnet: "Testnet",
  futurenet: "Futurenet",
};

const NETWORK_OPTIONS = Object.values(NETWORK_LABELS);

function labelToNetwork(label: string): TestPlanNetwork {
  const entry = Object.entries(NETWORK_LABELS).find(([, value]) => value === label);
  return (entry?.[0] as TestPlanNetwork) ?? "testnet";
}

function TestPlanEditor({
  testPlan,
  onChange,
}: {
  testPlan: TestPlanData;
  onChange: (testPlan: TestPlanData) => void;
}) {
  const updateStep = (id: string, patch: Partial<TestPlanStep>) => {
    onChange({
      ...testPlan,
      steps: testPlan.steps.map((step) =>
        step.id === id ? { ...step, ...patch } : step,
      ),
    });
  };

  const removeStep = (id: string) => {
    onChange({ ...testPlan, steps: testPlan.steps.filter((step) => step.id !== id) });
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= testPlan.steps.length) return;
    const next = [...testPlan.steps];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    onChange({ ...testPlan, steps: next });
  };

  return (
    <div className="mb-6 flex flex-col gap-4 border border-foreground/30 bg-card/40 p-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Test plan</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Tell hunters exactly what to open and what to do, step by step.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="test-plan-app-url">App URL</FieldLabel>
          <TextInput
            id="test-plan-app-url"
            value={testPlan.appUrl}
            onChange={(appUrl) => onChange({ ...testPlan, appUrl })}
            placeholder="https://app.example.com"
          />
        </div>
        <div>
          <FieldLabel htmlFor="test-plan-network">Network</FieldLabel>
          <SelectField
            id="test-plan-network"
            value={NETWORK_LABELS[testPlan.network]}
            onChange={(label) => onChange({ ...testPlan, network: labelToNetwork(label) })}
            options={NETWORK_OPTIONS}
          />
        </div>
      </div>

      <div>
        <FieldLabel htmlFor="test-plan-contract">Target contract (optional)</FieldLabel>
        <TextInput
          id="test-plan-contract"
          value={testPlan.contractAddress}
          onChange={(contractAddress) => onChange({ ...testPlan, contractAddress })}
          placeholder="C..."
        />
      </div>

      <ol className="flex flex-col gap-3">
        {testPlan.steps.map((step, index) => (
          <li
            key={step.id}
            className="border border-foreground/20 bg-background/60 p-3"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground">
                <GripVertical className="size-4 text-foreground/30" aria-hidden="true" />
                STEP {index + 1}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={`Move step ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => moveStep(index, -1)}
                  className="text-foreground/30 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronUp className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Move step ${index + 1} down`}
                  disabled={index === testPlan.steps.length - 1}
                  onClick={() => moveStep(index, 1)}
                  className="text-foreground/30 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronDown className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove step ${index + 1}`}
                  onClick={() => removeStep(step.id)}
                  className="ml-1 flex size-8 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-red-400"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor={`test-plan-step-action-${step.id}`}>
                  Action
                </FieldLabel>
                <TextInput
                  id={`test-plan-step-action-${step.id}`}
                  value={step.action}
                  onChange={(action) => updateStep(step.id, { action })}
                  placeholder="e.g. Connect Freighter and submit the form"
                />
              </div>
              <div>
                <FieldLabel htmlFor={`test-plan-step-expected-${step.id}`}>
                  Expected result
                </FieldLabel>
                <TextInput
                  id={`test-plan-step-expected-${step.id}`}
                  value={step.expectedResult}
                  onChange={(expectedResult) => updateStep(step.id, { expectedResult })}
                  placeholder="e.g. A success toast appears"
                />
              </div>
            </div>
          </li>
        ))}
      </ol>

      <button
        type="button"
        disabled={testPlan.steps.length >= TEST_PLAN_MAX_STEPS}
        onClick={() => onChange({ ...testPlan, steps: [...testPlan.steps, createTestPlanStep()] })}
        className="flex items-center justify-center gap-1.5 self-start border border-white/15 px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus className="size-4" />
        Add step
      </button>
    </div>
  );
}

const RESPONSE_TYPE_LABELS: Record<TaskResponseType, string> = {
  paragraph: "Paragraph",
  "short-answer": "Short answer",
  upload: "Upload",
  link: "Link",
};

const RESPONSE_TYPE_OPTIONS = Object.values(RESPONSE_TYPE_LABELS);

function labelToResponseType(label: string): TaskResponseType {
  const entry = Object.entries(RESPONSE_TYPE_LABELS).find(
    ([, value]) => value === label,
  );
  return (entry?.[0] as TaskResponseType) ?? "paragraph";
}

export default function TasksStep({
  tasks,
  onChange,
  testPlan,
  onTestPlanChange,
}: {
  tasks: TaskBlock[];
  onChange: (tasks: TaskBlock[]) => void;
  testPlan: TestPlanData;
  onTestPlanChange: (testPlan: TestPlanData) => void;
}) {
  const updateTask = (id: string, patch: Partial<TaskBlock>) => {
    onChange(tasks.map((task) => (task.id === id ? { ...task, ...patch } : task)));
  };

  const removeTask = (id: string) => {
    onChange(tasks.filter((task) => task.id !== id));
  };

  const moveTask = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= tasks.length) return;
    const next = [...tasks];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-4">
      <TestPlanEditor testPlan={testPlan} onChange={onTestPlanChange} />

      <p className="text-sm text-muted-foreground">
        Use clear questions and only request evidence that is useful for
        review.
      </p>

      {tasks.map((task, index) => (
        <div
          key={task.id}
          className=" border border-foreground/30 bg-card/60 p-4"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground">
              <GripVertical className="size-4 text-foreground/30" />
              TASK {index + 1}
              <div className="flex flex-col">
                <button
                  type="button"
                  aria-label="Move task up"
                  disabled={index === 0}
                  onClick={() => moveTask(index, -1)}
                  className="text-foreground/30 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronUp className="size-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Move task down"
                  disabled={index === tasks.length - 1}
                  onClick={() => moveTask(index, 1)}
                  className="text-foreground/30 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronDown className="size-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="w-36">
                <SelectField
                  id={`task-type-${task.id}`}
                  value={RESPONSE_TYPE_LABELS[task.responseType]}
                  onChange={(label) =>
                    updateTask(task.id, { responseType: labelToResponseType(label) })
                  }
                  options={RESPONSE_TYPE_OPTIONS}
                />
              </div>
              <button
                type="button"
                aria-label="Remove task"
                onClick={() => removeTask(task.id)}
                className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/5 hover:text-red-400"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          </div>

          <div className="mb-4">
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor={`task-title-${task.id}`}
                className="text-sm font-medium text-foreground"
              >
                Task title
              </label>
              <Checkbox
                checked={task.required}
                onChange={(required) => updateTask(task.id, { required })}
                label="Required task"
              />
            </div>
            <TextInput
              id={`task-title-${task.id}`}
              value={task.title}
              onChange={(title) => updateTask(task.id, { title })}
              placeholder="e.g. Share your feedback"
            />
          </div>

          <div>
            <FieldLabel htmlFor={`task-instruction-${task.id}`}>
              Hunter instructions
            </FieldLabel>
            <TextArea
              id={`task-instruction-${task.id}`}
              value={task.instruction}
              onChange={(instruction) => updateTask(task.id, { instruction })}
              placeholder="Explain exactly what hunters should submit."
            />
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={() => onChange([...tasks, createTaskBlock()])}
        className="flex items-center justify-center gap-1.5 self-start  border border-white/15 px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-white/5"
      >
        <Plus className="size-4" />
        Add task block
      </button>
    </div>
  );
}

export function isTasksStepValid(tasks: TaskBlock[], testPlan: TestPlanData): boolean {
  return (
    tasks.length > 0 &&
    tasks.every((task) => task.title.trim().length > 0) &&
    isTestPlanValid(testPlan)
  );
}
