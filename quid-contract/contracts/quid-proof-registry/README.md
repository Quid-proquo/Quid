# quid-proof-registry

Proof-of-Test registry: verifier attestations, M-of-N thresholds, and hunter-submitted ed25519-signed proofs.

## Storage keys

| Key | Meaning | TTL |
|-----|---------|-----|
| `Verifier(Address)` | Registered verifier flag | extended on write |
| `VerifierKey(Address)` | Ed25519 public key | extended on write |
| `Proof(mission, hunter, tx_hash)` | Proof record | extended on write |
| `Attestations(mission, hunter, tx_hash)` | Verifier addresses | extended on write |
| `Threshold(mission)` | M-of-N threshold (default 1) | extended on write |
| `ValidProof(mission, hunter)` | Validity index for payouts | extended on write |
| `MissionProbe(mission)` | Probe contract configured by the mission owner | extended on write |

Removing a verifier does **not** invalidate past attestations.

## Proof sources and probe claims (SC-017)

Each `ProofRecord` stores a `source`: `Verifier` for direct verifier
attestations, `Signed` for hunter-submitted signed attestations, or `Probe` for
an interaction confirmed by the mission's configured probe.

The admin must configure the store with `set_store` before mission owners can
call `set_mission_probe(caller, mission_id, probe)`. Passing `None` clears the
probe. A hunter then calls `claim_probe_proof(mission_id, hunter, function)`;
the hunter must authorize the call, and the configured probe must return true
from `has_interaction(hunter, function)`. A probe-confirmed record is immediately
valid and does not count toward a verifier threshold. Its `tx_hash` is the
SHA-256 hash of the function's XDR encoding, `data_cid` is empty, and its source
is `Probe`.

The probe address is stored persistently and its TTL is extended when set. The
probe client interface is kept small so the registry does not embed probe code.

## Signed payload (SC-013 / BE-058)

Hunters call `submit_signed_proof` with an ed25519 signature over the XDR encoding of:

```text
SignedPayload {
  contract: Address,   // this registry contract id
  mission_id: u64,
  hunter: Address,
  tx_hash: BytesN<32>,
  data_cid: String,
  expires_at: u64,     // unix seconds; rejected if ledger timestamp >
}
```

Message bytes = `SignedPayload::to_xdr(env)` (Soroban XDR). Backend must sign the same bytes with the registered verifier key.

### Test vector (illustrative)

- `expires_at = 1700000000`
- Verify with `env.crypto().ed25519_verify(pubkey, payload_xdr, signature)`.

## Thresholds (SC-014)

`set_mission_threshold(mission_id, m)` — when store is configured, only the mission owner may set it; otherwise admin. Default threshold is **1**.
