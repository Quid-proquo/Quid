"use client";

import { useRef, useState } from "react";
import { Check, LoaderCircle, RotateCw, ShieldAlert } from "lucide-react";
import { FORM_INPUT_CLASSES, SelectField } from "../fields";
import {
  getMissionNetwork,
  inspectContractFunctions,
  isContractStrKey,
} from "@/lib/soroban/contract-inspect";
import type { ProofNetwork, ProofRequirementData } from "../types";

type InspectionStatus = "idle" | "loading" | "loaded" | "error";

export default function ProofStep({
  data,
  registryConfigured,
  onChange,
}: {
  data: ProofRequirementData;
  registryConfigured: boolean;
  onChange: (patch: Partial<ProofRequirementData>) => void;
}) {
  const [availableFunctions, setAvailableFunctions] = useState<string[]>([]);
  const [status, setStatus] = useState<InspectionStatus>("idle");
  const [inspectionError, setInspectionError] = useState("");
  const requestId = useRef(0);
  const missionNetwork = getMissionNetwork();
  const contractId = data.targetContract.trim();
  const contractIdIsValid = isContractStrKey(contractId);
  const networkMatches = data.network === missionNetwork;

  async function inspectContract() {
    const activeRequest = ++requestId.current;
    setInspectionError("");
    setAvailableFunctions([]);

    if (!contractIdIsValid) {
      setStatus("error");
      setInspectionError("Enter a valid Soroban contract ID (C-strkey).");
      return;
    }
    if (!networkMatches) {
      setStatus("error");
      setInspectionError(`Choose ${missionNetwork} to match this mission.`);
      return;
    }

    setStatus("loading");
    try {
      const functions = await inspectContractFunctions(
        contractId,
        data.network,
      );
      if (activeRequest !== requestId.current) return;
      setAvailableFunctions(functions);
      setStatus("loaded");
      onChange({
        functions: data.functions.filter((name) => functions.includes(name)),
      });
    } catch (error) {
      if (activeRequest !== requestId.current) return;
      setStatus("error");
      setInspectionError(
        error instanceof Error
          ? error.message
          : "Could not read this contract's functions from Soroban RPC.",
      );
    }
  }

  function updateContractId(value: string) {
    requestId.current += 1;
    setAvailableFunctions([]);
    setInspectionError("");
    setStatus("idle");
    onChange({ targetContract: value, functions: [] });
  }

  function toggleFunction(name: string, checked: boolean) {
    const selected = new Set(data.functions);
    if (checked) selected.add(name);
    else selected.delete(name);
    onChange({ functions: [...selected] });
  }

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Proof-of-Test</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Require hunters to call selected functions on your dApp contract
          before a mission can be paid.
        </p>
      </div>

      <label className="flex cursor-pointer items-start gap-3 border border-foreground/30 bg-card/60 p-4">
        <input
          type="checkbox"
          checked={data.required}
          onChange={(event) => onChange({ required: event.target.checked })}
          className="mt-1 size-4 accent-brutal-violet"
        />
        <span>
          <span className="block text-sm font-semibold text-foreground">
            Require Proof-of-Test
          </span>
          <span className="mt-1 block text-sm text-muted-foreground">
            {data.required
              ? "Hunters must meet the on-chain interaction requirement."
              : "This mission will be labeled Unverified and can continue without an on-chain proof."}
          </span>
        </span>
      </label>

      {!data.required ? (
        <div className="flex items-start gap-3 border border-amber-400/40 bg-amber-400/5 p-4 text-sm">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />
          <p className="text-amber-100">
            Unverified mission. The proof requirement will be skipped when this
            mission is published.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-5 border border-foreground/30 bg-card/60 p-4 sm:p-5">
          {!registryConfigured ? (
            <p
              className="border border-brutal-pink/40 bg-brutal-pink/5 p-3 text-sm text-brutal-pink"
              role="alert"
            >
              Proof-of-Test is unavailable until a proof registry contract is
              configured for this deployment.
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField
              id="proof-network"
              label="Mission network"
              value={data.network}
              onChange={(network) => {
                const nextNetwork = network as ProofNetwork;
                requestId.current += 1;
                setAvailableFunctions([]);
                setStatus("idle");
                setInspectionError("");
                onChange({ network: nextNetwork, functions: [] });
              }}
              options={[
                { value: "testnet", label: "Testnet" },
                { value: "mainnet", label: "Mainnet" },
              ]}
              error={
                networkMatches
                  ? null
                  : `Choose ${missionNetwork} to match this mission.`
              }
            />
            <div>
              <label
                htmlFor="proof-minimum-calls"
                className="mb-2 block text-sm font-medium text-foreground"
              >
                Minimum calls
              </label>
              <input
                id="proof-minimum-calls"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={data.minimumCallCount}
                onChange={(event) =>
                  onChange({ minimumCallCount: Number(event.target.value) })
                }
                aria-invalid={
                  !Number.isSafeInteger(data.minimumCallCount) ||
                  data.minimumCallCount < 1
                }
                className={FORM_INPUT_CLASSES}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Required matching calls per hunter.
              </p>
              {!Number.isSafeInteger(data.minimumCallCount) ||
              data.minimumCallCount < 1 ? (
                <p className="mt-1 text-xs text-brutal-pink" role="alert">
                  Enter a positive whole number of calls.
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <label
              htmlFor="proof-contract-id"
              className="mb-2 block text-sm font-medium text-foreground"
            >
              Target contract ID
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="proof-contract-id"
                value={data.targetContract}
                onChange={(event) => updateContractId(event.target.value)}
                onBlur={() => {
                  if (contractId) void inspectContract();
                }}
                placeholder="C…"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={Boolean(contractId && !contractIdIsValid)}
                aria-describedby="proof-contract-hint"
                className={`${FORM_INPUT_CLASSES} min-w-0 flex-1 font-mono`}
              />
              <button
                type="button"
                onClick={() => void inspectContract()}
                disabled={status === "loading" || !contractId}
                className="inline-flex min-h-11 items-center justify-center gap-2 border border-foreground/30 px-4 text-sm font-medium text-foreground transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {status === "loading" ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : status === "loaded" ? (
                  <RotateCw className="size-4" />
                ) : null}
                {status === "loading"
                  ? "Loading functions…"
                  : status === "loaded"
                    ? "Refresh functions"
                    : "Load functions"}
              </button>
            </div>
            <p
              id="proof-contract-hint"
              className="mt-1 text-xs text-muted-foreground"
            >
              Contract functions load from Soroban RPC when you leave this
              field.
            </p>
            {contractId && !contractIdIsValid ? (
              <p className="mt-1 text-xs text-brutal-pink" role="alert">
                Enter a valid Soroban contract ID (C-strkey).
              </p>
            ) : null}
          </div>

          <div aria-live="polite" className="min-h-12">
            {status === "loading" ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                Reading contract functions from {data.network} RPC…
              </div>
            ) : null}
            {status === "error" && inspectionError ? (
              <p className="text-sm text-brutal-pink" role="alert">
                {inspectionError}
              </p>
            ) : null}
            {status === "loaded" && availableFunctions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No callable functions were found in this contract.
              </p>
            ) : null}
            {status === "loaded" && availableFunctions.length > 0 ? (
              <fieldset>
                <legend className="mb-2 text-sm font-medium text-foreground">
                  Functions hunters must call
                </legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {availableFunctions.map((name) => (
                    <label
                      key={name}
                      className="flex min-h-11 cursor-pointer items-center gap-3 border border-foreground/15 px-3 py-2 text-sm text-foreground hover:bg-white/5"
                    >
                      <input
                        type="checkbox"
                        checked={data.functions.includes(name)}
                        onChange={(event) =>
                          toggleFunction(name, event.target.checked)
                        }
                        className="size-4 accent-brutal-violet"
                      />
                      <code className="break-all">{name}</code>
                      {data.functions.includes(name) ? (
                        <Check className="ml-auto size-4 shrink-0 text-emerald-300" />
                      ) : null}
                    </label>
                  ))}
                </div>
                {data.functions.length === 0 ? (
                  <p className="mt-2 text-xs text-brutal-pink" role="alert">
                    Select at least one function.
                  </p>
                ) : null}
              </fieldset>
            ) : null}
            {status === "idle" ? (
              <p className="text-sm text-muted-foreground">
                Enter a valid contract ID to load its callable functions.
              </p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

export function isProofStepValid(
  data: ProofRequirementData,
  registryConfigured: boolean,
): boolean {
  if (!data.required) return true;
  return (
    registryConfigured &&
    data.network === getMissionNetwork() &&
    isContractStrKey(data.targetContract) &&
    data.functions.length > 0 &&
    Number.isSafeInteger(data.minimumCallCount) &&
    data.minimumCallCount > 0
  );
}
