use soroban_sdk::{contracttype, Address, BytesN, String};

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ProofSource {
    Verifier,
    Signed,
    Probe,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ProofStatus {
    Pending,
    Valid,
    Challenged,
    Rejected,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProofRecord {
    pub mission_id: u64,
    pub hunter: Address,
    pub tx_hash: BytesN<32>,
    pub data_cid: String,
    pub attestation_count: u32,
    pub valid: bool,
    pub source: ProofSource,
    pub status: ProofStatus,
    /// Ledger timestamp when the proof first became Valid (challenge window start).
    pub validated_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SignedPayload {
    pub contract: Address,
    pub mission_id: u64,
    pub hunter: Address,
    pub tx_hash: BytesN<32>,
    pub data_cid: String,
    pub expires_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Admin,
    Verifier(Address),
    VerifierKey(Address),
    Proof(u64, Address, BytesN<32>),
    Attestations(u64, Address, BytesN<32>),
    Threshold(u64),
    /// True once attestation count meets threshold for (mission, hunter).
    ValidProof(u64, Address),
    /// Probe contract allowed to provide proof for a mission.
    MissionProbe(u64),
    StoreContract,
    /// Challenge window length in seconds for a mission (0 = disabled).
    ChallengeWindow(u64),
    /// Arbiter address allowed to resolve challenges.
    Arbiter,
}

pub const TTL_THRESHOLD: u32 = 100_000;
pub const TTL_EXTEND_TO: u32 = 500_000;
