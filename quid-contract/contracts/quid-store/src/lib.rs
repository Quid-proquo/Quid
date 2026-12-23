#![no_std]
// `create_mission` takes one argument per mission knob (title, description,
// reward, capacity, asset gate, deadline). The `#[contractimpl]` macro emits the
// matching client and trait methods at the same span, so the allowance has to
// live at crate level to cover them.
#![allow(clippy::too_many_arguments)]
use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractclient, contractevent, contractimpl, contracttype, vec, Address, Env,
    IntoVal, String, Symbol, Vec,
};

mod error;
mod types;

// Extension points. Keep new internal logic in these modules so parallel PRs
// don't all edit lib.rs. Public entrypoints still go in the #[contractimpl]
// block below and call into them.
mod fees;
mod guardian;
mod stream;
mod upgrade;

use error::QuidError;
use soroban_sdk::token;
use types::{
    DataKey, HunterWindowRecord, Mission, MissionStatus, RateLimit, StakeTiers, Submission,
    SubmissionStatus, TestRequirement,
};

/// `attestation_type` written on the reputation record a payout produces.
const PAYOUT_ATTESTATION_TYPE: &str = "quid-payout";

/// Instance storage (the admin, the linked-contract slots, the mission counter)
/// is kept alive for this many ledgers (~60 days at 5s) each time the admin
/// path runs, so an idle deployment cannot lose its admin to archival.
const INSTANCE_TTL_LEDGERS: u32 = 5_184_000;

/// Persistent per-record entries (missions, submissions, stakes) are kept alive
/// for this many ledgers (~60 days) every time they are written.
const RECORD_TTL_LEDGERS: u32 = 5_184_000;

#[contractevent(topics = ["mission", "create"])]
pub struct MissionCreateEvent {
    pub mission_id: u64,
    pub owner: Address,
    pub title: String,
    pub description_cid: String,
    pub reward_token: Address,
    pub reward_amount: i128,
    pub max_participants: u32,
    pub created_at: u64,
}

#[contractevent(topics = ["sub", "new"])]
pub struct SubNewEvent {
    pub mission_id: u64,
    pub hunter: Address,
    pub ipfs_cid: String,
    pub stake_amount: i128,
}

#[contractevent(topics = ["sub", "update"])]
pub struct SubUpdateEvent {
    pub mission_id: u64,
    pub hunter: Address,
    pub ipfs_cid: String,
}

#[contractevent(topics = ["payout", "done"])]
pub struct PayoutDoneEvent {
    pub mission_id: u64,
    pub hunter: Address,
    pub gross_amount: i128,
    pub fee_amount: i128,
    pub net_amount: i128,
}

#[contractevent(topics = ["sub", "reject"])]
pub struct SubmissionRejectedEvent {
    pub mission_id: u64,
    pub hunter: Address,
    pub owner: Address,
    pub stake_refunded: i128,
}

#[contractevent(topics = ["mission", "cancel"])]
pub struct MissionCancelEvent {
    pub mission_id: u64,
    pub owner: Address,
    pub refund_amount: i128,
}

#[contractevent(topics = ["mission", "meta"])]
pub struct MissionMetadataUpdatedEvent {
    pub mission_id: u64,
    pub title: String,
    pub description_cid: String,
    pub owner: Address,
}

#[contracttype]
pub struct Reward {
    pub reward_token: Address,
    pub reward_amount: i128,
}

#[contracttype]
pub struct MinAsset {
    pub min_asset_token: Option<Address>,
    pub min_asset_amount: i128,
}

#[contractevent(topics = ["mission", "pause"])]
pub struct MissionPauseEvent {
    pub mission_id: u64,
    pub owner: Address,
    pub status: Symbol,
}

#[contractevent(topics = ["mission", "status"])]
pub struct MissionStatusChangeEvent {
    pub mission_id: u64,
    pub actor: Address,
    pub previous_status: Symbol,
    pub new_status: Symbol,
}

#[contractevent(topics = ["stake", "slash"])]
pub struct StakeSlashEvent {
    pub mission_id: u64,
    pub owner: Address,
    pub hunter: Address,
    pub token: Address,
    pub amount: i128,
}

#[contractevent(topics = ["stake", "refund"])]
pub struct StakeRefundEvent {
    pub mission_id: u64,
    pub hunter: Address,
    pub amount: i128,
}

#[contractevent(topics = ["mission", "expired"])]
pub struct MissionExpiredEvent {
    pub mission_id: u64,
    pub owner: Address,
    pub refunded: i128,
}

#[contractevent(topics = ["payout", "attested"])]
pub struct PayoutAttestedEvent {
    pub mission_id: u64,
    pub attestation_id: u64,
}

#[contractevent(topics = ["fee", "charged"])]
pub struct FeeChargedEvent {
    pub mission_id: u64,
    pub token: Address,
    pub amount: i128,
}

/// Subset of `quid-fee-collector` this contract calls.
///
/// Declared as a client interface rather than a crate dependency so the store
/// wasm stays free of the collector's code.
#[contractclient(name = "FeeCollectorClient")]
pub trait FeeCollector {
    /// Fee owed on `gross_amount` at the vault's current rate.
    fn compute_fee(env: Env, gross_amount: i128) -> i128;

    /// Fee owed for a specific token, applying tiers/caps when configured.
    fn compute_fee_for(env: Env, token: Address, gross_amount: i128) -> i128;

    /// Pull an exact fee amount from `from` into the vault.
    fn deposit_fee(env: Env, from: Address, token: Address, amount: i128);
}

/// Subset of `quid-staking` used by the store. The pool only accepts calls
/// from lockers it has explicitly allow-listed.
#[contractclient(name = "StakingPoolClient")]
pub trait StakingPool {
    fn lock_for_mission(
        env: Env,
        locker: Address,
        mission_id: u64,
        hunter: Address,
        token_address: Address,
        amount: i128,
    );
    fn unlock_for_mission(
        env: Env,
        locker: Address,
        mission_id: u64,
        hunter: Address,
        token_address: Address,
    );
    fn slash_for_mission(
        env: Env,
        locker: Address,
        mission_id: u64,
        hunter: Address,
        token_address: Address,
    );
}

/// Subset of `quid-reputation` the store calls after a successful payout.
///
/// Declared as a client interface, like the fee collector above, so the store
/// wasm does not embed the reputation contract's code. The store is the
/// `issuer` of the attestation it issues on the hunter's behalf.
#[contractclient(name = "ReputationRegistryClient")]
pub trait ReputationRegistry {
    fn issue_attestation(
        env: Env,
        issuer: Address,
        subject: Address,
        attestation_type: String,
        data_cid: String,
    ) -> u64;
}

/// Subset of `quid-moderation-registry` the store reads (#305).
///
/// Declared as a client interface so the store wasm stays free of the
/// registry's code.
#[contractclient(name = "ModerationRegistryClient")]
pub trait ModerationRegistry {
    /// `false` while `address` is banned or muted.
    fn can_submit(env: Env, address: Address) -> bool;
}

/// Subset of `quid-proof-registry` used to gate payouts (SC-012).
#[contractclient(name = "ProofRegistryClient")]
pub trait ProofRegistry {
    fn has_valid_proof(env: Env, mission_id: u64, hunter: Address) -> bool;
}

/// Score read used for stake tiers (SC-022). Missing profile treated as 0 by caller.
#[contractclient(name = "ReputationScoreClient")]
pub trait ReputationScore {
    fn get_score(env: Env, subject: Address) -> u32;
}

#[contract]
pub struct QuidStoreContract;

#[contractimpl]
impl QuidStoreContract {
    /// Create mission
    ///
    /// `expires_at` is an optional unix timestamp. Once the ledger passes it the
    /// mission stops accepting submissions and anyone may call `expire_mission`
    /// to return the unspent escrow to the owner. `None` means "no deadline",
    /// which keeps the pre-expiry behaviour for callers that do not care.
    pub fn create_mission(
        env: Env,
        owner: Address,
        title: String,
        description_cid: String,
        reward: Reward,
        max_participants: u32,
        min_asset: MinAsset,
        expires_at: Option<u64>,
    ) -> Result<u64, QuidError> {
        owner.require_auth();

        Self::validate_mission_params(&title, reward.reward_amount)?;

        let created_at = env.ledger().timestamp();
        Self::validate_expiry(expires_at, created_at)?;

        // Validate optional asset gating
        if min_asset.min_asset_token.is_some() && min_asset.min_asset_amount <= 0 {
            return Err(QuidError::InvalidAmount);
        }

        let total_needed: i128 = reward
            .reward_amount
            .checked_mul(max_participants as i128)
            .ok_or(QuidError::NegativeReward)?;

        // The protocol fee is charged on top of the escrow, so the full reward
        // pool stays available to hunters. Zero when no collector is configured.
        let fee = Self::quote_protocol_fee(&env, &reward.reward_token, total_needed)?;
        let owner_debit = total_needed
            .checked_add(fee)
            .ok_or(QuidError::NegativeReward)?;

        let token_client = token::Client::new(&env, &reward.reward_token);
        token_client.transfer(&owner, env.current_contract_address(), &owner_debit);

        let mission_id = Self::get_next_mission_id(&env);

        // let reward = Reward {
        //     reward_token,
        //     reward_amount
        // }

        let mission = Mission {
            id: mission_id,
            owner: owner.clone(),
            title,
            description_cid,
            reward_token: reward.reward_token,
            reward_amount: reward.reward_amount,
            max_participants,
            participants_count: 0,
            status: MissionStatus::Open,
            created_at,
            min_asset: min_asset.min_asset_token,
            min_asset_amount: min_asset.min_asset_amount,
            expires_at,
        };

        Self::store_mission(&env, &mission);

        // Owner index (SC-009): record this mission under its creator so
        // `list_owner_missions` can paginate without an N-RPC loop.
        let count_key = DataKey::OwnerMissionCount(owner.clone());
        let mut owner_count: u32 = env.storage().persistent().get(&count_key).unwrap_or(0);
        let index = owner_count;
        owner_count = owner_count.saturating_add(1);
        env.storage().persistent().set(&count_key, &owner_count);
        env.storage()
            .persistent()
            .extend_ttl(&count_key, RECORD_TTL_LEDGERS, RECORD_TTL_LEDGERS);
        let at_key = DataKey::OwnerMissionAt(owner.clone(), index);
        env.storage().persistent().set(&at_key, &mission_id);
        env.storage()
            .persistent()
            .extend_ttl(&at_key, RECORD_TTL_LEDGERS, RECORD_TTL_LEDGERS);

        if fee > 0 {
            let collector = Self::get_fee_collector(env.clone())?;
            Self::forward_fee(&env, &collector, &mission.reward_token, fee);

            FeeChargedEvent {
                mission_id,
                token: mission.reward_token.clone(),
                amount: fee,
            }
            .publish(&env);
        }

        MissionCreateEvent {
            mission_id,
            owner,
            title: mission.title,
            description_cid: mission.description_cid,
            reward_token: mission.reward_token,
            reward_amount: mission.reward_amount,
            max_participants: mission.max_participants,
            created_at,
        }
        .publish(&env);

        Ok(mission_id)
    }

    /// Get mission
    pub fn get_mission_owner(env: Env, mission_id: u64) -> Result<Address, QuidError> {
        Ok(Self::get_mission(env, mission_id)?.owner)
    }

    pub fn get_mission(env: Env, mission_id: u64) -> Result<Mission, QuidError> {
        env.storage()
            .persistent()
            .get(&DataKey::Mission(mission_id))
            .ok_or(QuidError::MissionNotFound)
    }

    /// Get a single hunter submission, including its current review status.
    pub fn get_submission(
        env: Env,
        mission_id: u64,
        hunter: Address,
    ) -> Result<Submission, QuidError> {
        env.storage()
            .persistent()
            .get(&DataKey::Submission(mission_id, hunter))
            .ok_or(QuidError::SubmissionNotFound)
    }

    /// SC-011/SC-012: require a valid proof in `registry` before payout.
    pub fn set_test_requirement(
        env: Env,
        mission_id: u64,
        registry: Address,
    ) -> Result<(), QuidError> {
        let mission = Self::get_mission(env.clone(), mission_id)?;
        mission.owner.require_auth();
        let key = DataKey::MissionTestRequirement(mission_id);
        env.storage()
            .persistent()
            .set(&key, &TestRequirement { registry });
        env.storage()
            .persistent()
            .extend_ttl(&key, 100_000, 500_000);
        Ok(())
    }

    /// SC-022: configure reputation-scaled stake tiers for a mission.
    pub fn set_stake_tiers(env: Env, mission_id: u64, tiers: StakeTiers) -> Result<(), QuidError> {
        let mission = Self::get_mission(env.clone(), mission_id)?;
        mission.owner.require_auth();
        if tiers.thresholds.len() != tiers.bps.len() || tiers.thresholds.is_empty() {
            return Err(QuidError::InvalidStakeTiers);
        }
        for i in 1..tiers.bps.len() {
            if tiers.bps.get(i).unwrap() > tiers.bps.get(i - 1).unwrap() {
                return Err(QuidError::InvalidStakeTiers);
            }
        }
        let key = DataKey::MissionStakeTiers(mission_id);
        env.storage().persistent().set(&key, &tiers);
        env.storage()
            .persistent()
            .extend_ttl(&key, 100_000, 500_000);
        Ok(())
    }

    /// Set or clear (`None`) the protocol-wide submission rate limit (SC-021).
    /// Admin only: `admin` must be the address `initialize` stored and must
    /// authorize the call. Any other address fails with `Unauthorized`.
    pub fn set_rate_limit(
        env: Env,
        admin: Address,
        config: Option<RateLimit>,
    ) -> Result<(), QuidError> {
        if admin != Self::get_admin(env.clone())? {
            return Err(QuidError::Unauthorized);
        }
        Self::require_admin(&env)?;
        let key = DataKey::SubmissionRateLimit;
        if let Some(cfg) = config {
            env.storage().instance().set(&key, &cfg);
        } else {
            env.storage().instance().remove(&key);
        }
        Ok(())
    }

    /// Get current protocol-wide submission rate limit (SC-021).
    pub fn get_rate_limit(env: Env) -> Option<RateLimit> {
        env.storage().instance().get(&DataKey::SubmissionRateLimit)
    }

    /// Check and record hunter submission under the rolling rate limit window (SC-021).
    fn check_and_update_rate_limit(env: &Env, hunter: &Address) -> Result<(), QuidError> {
        let rate_limit: Option<RateLimit> =
            env.storage().instance().get(&DataKey::SubmissionRateLimit);

        let Some(limit) = rate_limit else {
            return Ok(());
        };

        let now = env.ledger().timestamp();
        let key = DataKey::HunterWindow(hunter.clone());
        let current_window: Option<HunterWindowRecord> = env.storage().temporary().get(&key);

        let record = match current_window {
            Some(w) if now < w.window_start.saturating_add(limit.window_secs) => {
                if w.count >= limit.max {
                    return Err(QuidError::RateLimited);
                }
                HunterWindowRecord {
                    window_start: w.window_start,
                    count: w.count.saturating_add(1),
                }
            }
            _ => HunterWindowRecord {
                window_start: now,
                count: 1,
            },
        };

        let ttl_ledgers = ((limit.window_secs / 5) + 1).max(1) as u32;
        env.storage().temporary().set(&key, &record);
        env.storage()
            .temporary()
            .extend_ttl(&key, ttl_ledgers, ttl_ledgers);

        Ok(())
    }

    fn compute_tier_stake(env: &Env, mission_id: u64, hunter: &Address, base: i128) -> i128 {
        let tiers: Option<StakeTiers> = env
            .storage()
            .persistent()
            .get(&DataKey::MissionStakeTiers(mission_id));
        let Some(tiers) = tiers else {
            return base;
        };
        let score = if let Some(rep) = Self::reputation_contract(env) {
            ReputationScoreClient::new(env, &rep).get_score(hunter)
        } else {
            0u32
        };
        let mut chosen_bps = tiers.bps.get(0).unwrap_or(10_000);
        for i in 0..tiers.thresholds.len() {
            let th = tiers.thresholds.get(i).unwrap();
            if score >= th {
                chosen_bps = tiers.bps.get(i).unwrap();
            }
        }
        base.checked_mul(chosen_bps as i128).unwrap_or(base) / 10_000
    }

    pub fn submit_feedback(
        env: Env,
        mission_id: u64,
        hunter: Address,
        ipfs_cid: String,
        stake_token: Address,
        stake_amount: i128,
    ) -> Result<(), QuidError> {
        hunter.require_auth();

        // Moderation gate (#305): with a registry configured, a banned or
        // muted hunter is rejected before any stake moves or state changes.
        // Stores without a registry keep their existing behaviour.
        if let Some(registry) = Self::moderation_registry(&env) {
            if !ModerationRegistryClient::new(&env, &registry).can_submit(&hunter) {
                return Err(QuidError::HunterBanned);
            }
        }

        let mission = Self::get_mission(env.clone(), mission_id)?;

        if Self::is_expired(&mission, env.ledger().timestamp()) {
            return Err(QuidError::MissionExpired);
        }

        Self::check_and_update_rate_limit(&env, &hunter)?;

        if mission.status != MissionStatus::Open && mission.status != MissionStatus::Started {
            return Err(QuidError::MissionNotOpen);
        }
        if mission.participants_count >= mission.max_participants {
            return Err(QuidError::MissionFull);
        }

        // Check asset gating requirement
        if let Some(asset_address) = &mission.min_asset {
            let asset_client = token::Client::new(&env, asset_address);
            let current_balance = asset_client.balance(&hunter);
            if current_balance < mission.min_asset_amount {
                return Err(QuidError::InsufficientAssetBalance);
            }
        }

        let key = DataKey::Submission(mission_id, hunter.clone());

        if env.storage().persistent().has(&key) {
            return Err(QuidError::AlreadySubmitted);
        }

        if stake_amount <= 0 {
            return Err(QuidError::InvalidAmount);
        }

        let actual_stake = Self::compute_tier_stake(&env, mission_id, &hunter, stake_amount);
        if actual_stake <= 0 {
            return Err(QuidError::InvalidAmount);
        }

        if let Some(pool) = Self::staking_pool(&env) {
            StakingPoolClient::new(&env, &pool).lock_for_mission(
                &env.current_contract_address(),
                &mission_id,
                &hunter,
                &stake_token,
                &actual_stake,
            );
        } else {
            let token_client = token::Client::new(&env, &stake_token);
            token_client.transfer(&hunter, env.current_contract_address(), &actual_stake);
        }

        let stake_key = DataKey::HunterStake(mission_id, hunter.clone());
        env.storage().persistent().set(&stake_key, &actual_stake);
        env.storage()
            .persistent()
            .extend_ttl(&stake_key, RECORD_TTL_LEDGERS, RECORD_TTL_LEDGERS);

        let submission = Submission {
            hunter: hunter.clone(),
            ipfs_cid,
            status: SubmissionStatus::Pending,
            submitted_at: env.ledger().timestamp(),
        };

        env.storage().persistent().set(&key, &submission);
        env.storage()
            .persistent()
            .extend_ttl(&key, RECORD_TTL_LEDGERS, RECORD_TTL_LEDGERS);

        SubNewEvent {
            mission_id,
            hunter,
            ipfs_cid: submission.ipfs_cid,
            stake_amount,
        }
        .publish(&env);

        Ok(())
    }

    /// Update Submission
    pub fn update_submission(
        env: Env,
        mission_id: u64,
        hunter: Address,
        new_ipfs_cid: String,
    ) -> Result<(), QuidError> {
        hunter.require_auth();

        let mission = Self::get_mission(env.clone(), mission_id)?;

        if Self::is_expired(&mission, env.ledger().timestamp()) {
            return Err(QuidError::MissionExpired);
        }

        if mission.status != MissionStatus::Open {
            return Err(QuidError::MissionNotOpen);
        }

        let key = DataKey::Submission(mission_id, hunter.clone());

        if !env.storage().persistent().has(&key) {
            return Err(QuidError::SubmissionNotFound);
        }

        let submission: Submission = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(QuidError::SubmissionNotFound)?;

        if submission.status == SubmissionStatus::Paid {
            return Err(QuidError::AlreadyPaid);
        }
        if submission.status == SubmissionStatus::Rejected {
            return Err(QuidError::AlreadyRejected);
        }

        let updated_submission = Submission {
            hunter: submission.hunter,
            ipfs_cid: new_ipfs_cid,
            status: submission.status,
            submitted_at: submission.submitted_at,
        };

        env.storage().persistent().set(&key, &updated_submission);
        env.storage()
            .persistent()
            .extend_ttl(&key, RECORD_TTL_LEDGERS, RECORD_TTL_LEDGERS);

        SubUpdateEvent {
            mission_id,
            hunter,
            ipfs_cid: updated_submission.ipfs_cid,
        }
        .publish(&env);

        Ok(())
    }

    /// Payout Participant
    pub fn payout_participant(env: Env, mission_id: u64, hunter: Address) -> Result<(), QuidError> {
        let mut mission = Self::get_mission(env.clone(), mission_id)?;
        mission.owner.require_auth();

        if matches!(
            mission.status,
            MissionStatus::Completed | MissionStatus::Cancelled
        ) {
            return Err(QuidError::MissionClosed);
        }

        let key = DataKey::Submission(mission_id, hunter.clone());
        let mut submission: Submission = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(QuidError::SubmissionNotFound)?;

        if submission.status == SubmissionStatus::Paid {
            return Err(QuidError::AlreadyPaid);
        }
        if submission.status != SubmissionStatus::Pending {
            return Err(QuidError::NotPending);
        }

        // SC-012: if a test requirement is set, require a valid proof before payout.
        if let Some(req) = env
            .storage()
            .persistent()
            .get::<DataKey, TestRequirement>(&DataKey::MissionTestRequirement(mission_id))
        {
            let ok =
                ProofRegistryClient::new(&env, &req.registry).has_valid_proof(&mission_id, &hunter);
            if !ok {
                return Err(QuidError::ProofMissing);
            }
        }

        let token_client = token::Client::new(&env, &mission.reward_token);
        token_client.transfer(
            &env.current_contract_address(),
            &hunter,
            &mission.reward_amount,
        );

        let stake_refund = Self::release_stake(
            &env,
            mission_id,
            hunter.clone(),
            mission.reward_token.clone(),
        );

        submission.status = SubmissionStatus::Paid;
        env.storage().persistent().set(&key, &submission);
        env.storage()
            .persistent()
            .extend_ttl(&key, RECORD_TTL_LEDGERS, RECORD_TTL_LEDGERS);

        mission.participants_count += 1;
        if mission.max_participants > 0 && mission.participants_count >= mission.max_participants {
            mission.status = MissionStatus::Completed;
        }

        // Reputation is opt-in: a store with no registry configured pays out
        // exactly as before, so wiring this up is non-breaking.
        Self::attest_payout(&env, mission_id, &hunter, &submission.ipfs_cid)?;
        env.storage()
            .persistent()
            .set(&DataKey::Mission(mission_id), &mission);
        Self::extend_mission_ttl(&env, mission_id);

        PayoutDoneEvent {
            mission_id,
            hunter: hunter.clone(),
            gross_amount: mission.reward_amount,
            fee_amount: 0,
            net_amount: mission.reward_amount,
        }
        .publish(&env);
        if stake_refund > 0 {
            StakeRefundEvent {
                mission_id,
                hunter: hunter.clone(),
                amount: stake_refund,
            }
            .publish(&env);
        }

        Ok(())
    }

    /// Reject a pending submission and hand the hunter's stake back.
    ///
    /// Owner-only, mirroring `payout_participant`. A rejected submission is
    /// final: it can neither be updated, paid, nor rejected again, and the slot
    /// stays free for another hunter. Rejecting is the polite path — the stake
    /// is returned in full, so use `slash_hunter_stake` for spam.
    pub fn reject_submission(env: Env, mission_id: u64, hunter: Address) -> Result<(), QuidError> {
        let mission = Self::get_mission(env.clone(), mission_id)?;
        mission.owner.require_auth();

        if matches!(
            mission.status,
            MissionStatus::Completed | MissionStatus::Cancelled
        ) {
            return Err(QuidError::MissionClosed);
        }

        let key = DataKey::Submission(mission_id, hunter.clone());
        let mut submission: Submission = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(QuidError::SubmissionNotFound)?;

        if submission.status == SubmissionStatus::Paid {
            return Err(QuidError::AlreadyPaid);
        }
        if submission.status == SubmissionStatus::Rejected {
            return Err(QuidError::AlreadyRejected);
        }
        if submission.status != SubmissionStatus::Pending {
            return Err(QuidError::NotPending);
        }

        let stake_refunded =
            Self::release_stake(&env, mission_id, hunter.clone(), mission.reward_token);

        submission.status = SubmissionStatus::Rejected;
        env.storage().persistent().set(&key, &submission);
        env.storage()
            .persistent()
            .extend_ttl(&key, RECORD_TTL_LEDGERS, RECORD_TTL_LEDGERS);

        if stake_refunded > 0 {
            StakeRefundEvent {
                mission_id,
                hunter: hunter.clone(),
                amount: stake_refunded,
            }
            .publish(&env);
        }
        SubmissionRejectedEvent {
            mission_id,
            hunter,
            owner: mission.owner,
            stake_refunded,
        }
        .publish(&env);

        Ok(())
    }

    pub fn cancel_mission(env: Env, mission_id: u64) -> Result<(), QuidError> {
        let mut mission = Self::get_mission(env.clone(), mission_id)?;
        mission.owner.require_auth();

        if matches!(
            mission.status,
            MissionStatus::Cancelled | MissionStatus::Completed
        ) {
            return Err(QuidError::MissionClosed);
        }

        let remaining_slots = mission
            .max_participants
            .saturating_sub(mission.participants_count);
        let refund_amount: i128 = (remaining_slots as i128)
            .checked_mul(mission.reward_amount)
            .ok_or(QuidError::NegativeReward)?;

        if refund_amount > 0 {
            let token_client = token::Client::new(&env, &mission.reward_token);
            token_client.transfer(
                &env.current_contract_address(),
                &mission.owner,
                &refund_amount,
            );
        }

        mission.status = MissionStatus::Cancelled;
        env.storage()
            .persistent()
            .set(&DataKey::Mission(mission_id), &mission);
        Self::extend_mission_ttl(&env, mission_id);

        MissionCancelEvent {
            mission_id,
            owner: mission.owner,
            refund_amount,
        }
        .publish(&env);

        Ok(())
    }

    /// Edit mission metadata before the first submission arrives.
    pub fn update_mission_metadata(
        env: Env,
        mission_id: u64,
        title: Option<String>,
        description_cid: Option<String>,
    ) -> Result<(), QuidError> {
        let mut mission = Self::get_mission(env.clone(), mission_id)?;
        mission.owner.require_auth();

        if mission.participants_count != 0 {
            return Err(QuidError::InvalidState);
        }

        if let Some(ref t) = title {
            Self::validate_mission_params(t, mission.reward_amount)?;
            mission.title = t.clone();
        }

        if let Some(ref cid) = description_cid {
            mission.description_cid = cid.clone();
        }

        Self::store_mission(&env, &mission);

        MissionMetadataUpdatedEvent {
            mission_id,
            title: mission.title.clone(),
            description_cid: mission.description_cid.clone(),
            owner: mission.owner,
        }
        .publish(&env);

        Ok(())
    }

    /// Reclaim the escrow of a mission whose deadline has passed.
    ///
    /// Deliberately permissionless: once the ledger timestamp reaches
    /// `expires_at` the deadline is public state, so requiring the owner's
    /// signature would only give a departed founder a way to keep escrowed
    /// funds locked. Anyone may call it, and it is safe to call twice — the
    /// second attempt hits the closed-mission check.
    pub fn expire_mission(env: Env, mission_id: u64) -> Result<i128, QuidError> {
        let mut mission = Self::get_mission(env.clone(), mission_id)?;

        if matches!(
            mission.status,
            MissionStatus::Cancelled | MissionStatus::Completed
        ) {
            return Err(QuidError::MissionClosed);
        }

        let now = env.ledger().timestamp();
        if !Self::is_expired(&mission, now) {
            return Err(QuidError::MissionNotExpired);
        }

        // Slots already paid out keep their reward; everything still escrowed
        // goes back to the founder.
        let remaining_slots = mission
            .max_participants
            .saturating_sub(mission.participants_count);
        let refund_amount: i128 = (remaining_slots as i128)
            .checked_mul(mission.reward_amount)
            .ok_or(QuidError::NegativeReward)?;

        if refund_amount > 0 {
            let token_client = token::Client::new(&env, &mission.reward_token);
            token_client.transfer(
                &env.current_contract_address(),
                &mission.owner,
                &refund_amount,
            );
        }

        mission.status = MissionStatus::Cancelled;
        env.storage()
            .persistent()
            .set(&DataKey::Mission(mission_id), &mission);
        Self::extend_mission_ttl(&env, mission_id);

        MissionExpiredEvent {
            mission_id,
            owner: mission.owner,
            refunded: refund_amount,
        }
        .publish(&env);

        Ok(refund_amount)
    }

    /// Whether the deadline (if any) has already passed for this mission.
    pub fn is_mission_expired(env: Env, mission_id: u64) -> Result<bool, QuidError> {
        let mission = Self::get_mission(env.clone(), mission_id)?;
        Ok(Self::is_expired(&mission, env.ledger().timestamp()))
    }

    pub fn pause_mission(env: Env, id: u64) -> Result<(), QuidError> {
        let mut mission = Self::get_mission(env.clone(), id)?;
        mission.owner.require_auth();
        mission.status = MissionStatus::Paused;
        env.storage()
            .persistent()
            .set(&DataKey::Mission(id), &mission);
        Self::extend_mission_ttl(&env, id);

        MissionPauseEvent {
            mission_id: id,
            owner: mission.owner,
            status: Self::mission_status_symbol(&env, mission.status),
        }
        .publish(&env);
        Ok(())
    }

    pub fn update_mission_status(
        env: Env,
        mission_id: u64,
        new_status: MissionStatus,
    ) -> Result<(), QuidError> {
        let mut mission = Self::get_mission(env.clone(), mission_id)?;
        mission.owner.require_auth();
        let previous_status = mission.status;
        mission.status = new_status;

        MissionStatusChangeEvent {
            mission_id,
            actor: mission.owner.clone(),

            previous_status: Self::mission_status_symbol(&env, previous_status),
            new_status: Self::mission_status_symbol(&env, new_status),
        }
        .publish(&env);
        env.storage()
            .persistent()
            .set(&DataKey::Mission(mission_id), &mission);
        Self::extend_mission_ttl(&env, mission_id);
        Ok(())
    }

    /// Slash a hunter's stake for spam submissions.
    /// Only the mission owner may invoke this.
    pub fn slash_hunter_stake(
        env: Env,
        mission_id: u64,
        hunter: Address,
        stake_token: Address,
    ) -> Result<(), QuidError> {
        let mission = Self::get_mission(env.clone(), mission_id)?;
        mission.owner.require_auth();
        let amount = Self::slash_stake(&env, mission_id, hunter.clone(), stake_token.clone())?;
        StakeSlashEvent {
            mission_id,
            owner: mission.owner,
            hunter,
            token: stake_token,
            amount,
        }
        .publish(&env);
        Ok(())
    }

    /// One-time setup: record the admin that may configure the linked contracts.
    ///
    /// Call this in the same script that deploys the store, before anything
    /// else. Until it runs there is no admin and every `set_*` entrypoint fails
    /// with `NotInitialized`; whoever calls `initialize` first becomes the admin,
    /// so deploy and initialize back to back and confirm with `get_admin`.
    ///
    /// `admin` must authorize the call, so the slot can only ever be given to an
    /// address whose key the caller controls (never a typo or someone else's
    /// address). A second call fails with `AlreadyInitialized` and leaves the
    /// admin untouched.
    ///
    /// Mission entrypoints do not need an admin and work before this runs.
    pub fn initialize(env: Env, admin: Address) -> Result<(), QuidError> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(QuidError::AlreadyInitialized);
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        Self::bump_instance(&env);
        Ok(())
    }

    /// The configured admin, or `NotInitialized` before `initialize` has run.
    pub fn get_admin(env: Env) -> Result<Address, QuidError> {
        env.storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(QuidError::NotInitialized)
    }

    /// Load the admin and require its authorization. Fails with
    /// `NotInitialized` (before asking for any signature) when no admin exists.
    fn require_admin(env: &Env) -> Result<Address, QuidError> {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(QuidError::NotInitialized)?;
        admin.require_auth();
        Self::bump_instance(env);
        Ok(admin)
    }

    fn bump_instance(env: &Env) {
        env.storage()
            .instance()
            .extend_ttl(INSTANCE_TTL_LEDGERS, INSTANCE_TTL_LEDGERS);
    }

    /// Top a mission record back up after it was rewritten. A `set` on an
    /// existing entry does not touch its TTL, so without this a mission that is
    /// only ever paused, cancelled or paid out could be archived while it is
    /// still live.
    fn extend_mission_ttl(env: &Env, mission_id: u64) {
        env.storage().persistent().extend_ttl(
            &DataKey::Mission(mission_id),
            RECORD_TTL_LEDGERS,
            RECORD_TTL_LEDGERS,
        );
    }

    /// Configure the reusable hunter stake pool. Admin only. The pool must
    /// separately allow-list this store with `set_locker` before pooled
    /// submissions work.
    pub fn set_staking_pool(env: Env, new_pool: Address) -> Result<(), QuidError> {
        Self::require_admin(&env)?;
        env.storage()
            .instance()
            .set(&DataKey::StakingPool, &new_pool);
        Ok(())
    }

    pub fn get_staking_pool(env: Env) -> Result<Address, QuidError> {
        Self::staking_pool(&env).ok_or(QuidError::StakingPoolNotSet)
    }

    pub fn get_mission_count(env: Env) -> u64 {
        env.storage()
            .instance()
            .get(&DataKey::MissionCount)
            .unwrap_or(0)
    }

    /// Paginated read of every mission, oldest first, in pages of at most 25.
    /// `start` is a 0-based offset into the global mission list.
    pub fn list_missions(env: Env, start: u64, limit: u32) -> Vec<Mission> {
        let cap = u64::from(limit.min(25));
        let total = Self::get_mission_count(env.clone());
        let mut result = Vec::new(&env);
        let end = start.saturating_add(cap).min(total);
        let mut offset = start;
        while offset < end {
            let mission_id = offset + 1;
            if let Some(mission) = env
                .storage()
                .persistent()
                .get::<_, Mission>(&DataKey::Mission(mission_id))
            {
                result.push_back(mission);
            }
            offset += 1;
        }
        result
    }

    /// Paginated read of a creator's missions, oldest first, in pages of at most 25.
    /// `start` is a 0-based offset into that creator's owner index.
    pub fn list_owner_missions(env: Env, owner: Address, start: u32, limit: u32) -> Vec<Mission> {
        let cap: u32 = if limit == 0 { 0 } else { limit.min(25) };
        let owner_count: u32 = env
            .storage()
            .persistent()
            .get(&DataKey::OwnerMissionCount(owner.clone()))
            .unwrap_or(0);
        let mut result = Vec::new(&env);
        let mut i = start;
        let end = start.saturating_add(cap).min(owner_count);
        while i < end {
            if let Some(mission_id) = env
                .storage()
                .persistent()
                .get::<_, u64>(&DataKey::OwnerMissionAt(owner.clone(), i))
            {
                if let Some(mission) = env
                    .storage()
                    .persistent()
                    .get::<_, Mission>(&DataKey::Mission(mission_id))
                {
                    result.push_back(mission);
                }
            }
            i = i.saturating_add(1);
        }
        result
    }

    pub fn mission_exists(env: Env, mission_id: u64) -> bool {
        env.storage()
            .persistent()
            .has(&DataKey::Mission(mission_id))
    }

    fn validate_mission_params(_title: &String, reward_amount: i128) -> Result<(), QuidError> {
        if reward_amount <= 0 {
            return Err(QuidError::NegativeReward);
        }
        Ok(())
    }

    /// A deadline in the past would create a mission that can never be
    /// submitted to and is immediately refundable, so reject it at creation.
    fn validate_expiry(expires_at: Option<u64>, now: u64) -> Result<(), QuidError> {
        if let Some(deadline) = expires_at {
            if deadline <= now {
                return Err(QuidError::ExpiryInThePast);
            }
        }
        Ok(())
    }

    /// `expires_at: None` never expires.
    fn is_expired(mission: &Mission, now: u64) -> bool {
        matches!(mission.expires_at, Some(deadline) if now >= deadline)
    }

    fn get_next_mission_id(env: &Env) -> u64 {
        let mut count: u64 = env
            .storage()
            .instance()
            .get(&DataKey::MissionCount)
            .unwrap_or(0);
        count += 1;
        env.storage().instance().set(&DataKey::MissionCount, &count);
        count
    }

    fn store_mission(env: &Env, mission: &Mission) {
        let key = DataKey::Mission(mission.id);
        env.storage().persistent().set(&key, mission);
        env.storage()
            .persistent()
            .extend_ttl(&key, RECORD_TTL_LEDGERS, RECORD_TTL_LEDGERS);
    }

    fn mission_status_symbol(env: &Env, status: MissionStatus) -> Symbol {
        let status = match status {
            MissionStatus::Created => "created",
            MissionStatus::Open => "open",
            MissionStatus::Started => "started",
            MissionStatus::Paused => "paused",
            MissionStatus::Completed => "completed",
            MissionStatus::Cancelled => "cancelled",
        };
        Symbol::new(env, status)
    }

    fn staking_pool(env: &Env) -> Option<Address> {
        env.storage().instance().get(&DataKey::StakingPool)
    }

    /// Point the store at a `quid-moderation-registry` (#305). Admin only.
    pub fn set_moderation_registry(env: Env, new_registry: Address) -> Result<(), QuidError> {
        Self::require_admin(&env)?;
        env.storage()
            .instance()
            .set(&DataKey::ModerationRegistry, &new_registry);
        Ok(())
    }

    pub fn get_moderation_registry(env: Env) -> Result<Address, QuidError> {
        Self::moderation_registry(&env).ok_or(QuidError::ModerationRegistryNotSet)
    }

    fn moderation_registry(env: &Env) -> Option<Address> {
        env.storage().instance().get(&DataKey::ModerationRegistry)
    }

    /// Set the protocol treasury address, the slash destination. Admin only.
    pub fn set_treasury(env: Env, new_treasury: Address) -> Result<(), QuidError> {
        Self::require_admin(&env)?;
        env.storage()
            .instance()
            .set(&DataKey::Treasury, &new_treasury);
        Ok(())
    }

    /// Point the store at a `quid-fee-collector` vault. Admin only.
    pub fn set_fee_collector(env: Env, new_collector: Address) -> Result<(), QuidError> {
        Self::require_admin(&env)?;
        env.storage()
            .instance()
            .set(&DataKey::FeeCollector, &new_collector);
        Ok(())
    }

    /// Get the configured protocol fee vault.
    pub fn get_fee_collector(env: Env) -> Result<Address, QuidError> {
        env.storage()
            .instance()
            .get(&DataKey::FeeCollector)
            .ok_or(QuidError::FeeCollectorNotSet)
    }

    /// Point the store at a `quid-reputation` registry so a settled payout
    /// issues a `quid-payout` attestation for the hunter. Admin only.
    pub fn set_reputation_contract(env: Env, new_reputation: Address) -> Result<(), QuidError> {
        Self::require_admin(&env)?;
        env.storage()
            .instance()
            .set(&DataKey::ReputationContract, &new_reputation);
        Ok(())
    }

    /// Get the configured reputation registry.
    pub fn get_reputation_contract(env: Env) -> Result<Address, QuidError> {
        Self::reputation_contract(&env).ok_or(QuidError::ReputationNotSet)
    }

    fn reputation_contract(env: &Env) -> Option<Address> {
        env.storage().instance().get(&DataKey::ReputationContract)
    }

    /// Issue a payout attestation for `hunter` against `data_cid`.
    ///
    /// No-op when no registry is configured — that is the whole point of the
    /// wiring being opt-in.
    fn attest_payout(
        env: &Env,
        mission_id: u64,
        hunter: &Address,
        data_cid: &String,
    ) -> Result<(), QuidError> {
        let Some(reputation) = Self::reputation_contract(env) else {
            return Ok(());
        };

        let store = env.current_contract_address();
        let attestation_type = String::from_str(env, PAYOUT_ATTESTATION_TYPE);
        let subject = hunter.clone();
        let payload = data_cid.clone();

        // The registry asks the *issuer* (this store) to authorize the call,
        // and a contract's implicit auth only covers its own direct sub-call,
        // so pre-authorize the nested invocation explicitly.
        env.authorize_as_current_contract(vec![
            env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: reputation.clone(),
                    fn_name: Symbol::new(env, "issue_attestation"),
                    args: (
                        store.clone(),
                        subject.clone(),
                        attestation_type.clone(),
                        payload.clone(),
                    )
                        .into_val(env),
                },
                sub_invocations: vec![env],
            }),
        ]);

        let attestation_id = ReputationRegistryClient::new(env, &reputation).issue_attestation(
            &store,
            &subject,
            &attestation_type,
            &payload,
        );

        PayoutAttestedEvent {
            mission_id,
            attestation_id,
        }
        .publish(env);

        Ok(())
    }

    /// Protocol fee owed on `gross_amount`, or zero when no vault is configured.
    ///
    /// Missions created before a collector is set stay fee-free, so wiring the
    /// vault up is a non-breaking change for existing deployments.
    fn quote_protocol_fee(
        env: &Env,
        token: &Address,
        gross_amount: i128,
    ) -> Result<i128, QuidError> {
        let Some(collector) = env
            .storage()
            .instance()
            .get::<_, Address>(&DataKey::FeeCollector)
        else {
            return Ok(0);
        };

        let fee = FeeCollectorClient::new(env, &collector).compute_fee_for(token, &gross_amount);
        if fee < 0 || fee > gross_amount {
            return Err(QuidError::InvalidAmount);
        }

        Ok(fee)
    }

    /// Hand `fee` (already escrowed here) over to the fee vault.
    ///
    /// The vault pulls the tokens itself, which happens one frame below this
    /// call, so the store has to pre-authorize that nested transfer on its own
    /// behalf — a contract's implicit auth only covers its direct sub-call.
    fn forward_fee(env: &Env, collector: &Address, token: &Address, fee: i128) {
        let store = env.current_contract_address();

        env.authorize_as_current_contract(vec![
            env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: token.clone(),
                    fn_name: Symbol::new(env, "transfer"),
                    args: (store.clone(), collector.clone(), fee).into_val(env),
                },
                sub_invocations: vec![env],
            }),
        ]);

        FeeCollectorClient::new(env, collector).deposit_fee(&store, token, &fee);
    }

    /// Get the protocol treasury address.
    pub fn get_treasury(env: Env) -> Result<Address, QuidError> {
        env.storage()
            .instance()
            .get(&DataKey::Treasury)
            .ok_or(QuidError::TreasuryNotSet)
    }

    /// Slash a hunter's stake by sending it to the protocol treasury.
    fn slash_stake(
        env: &Env,
        mission_id: u64,
        hunter: Address,
        stake_token: Address,
    ) -> Result<i128, QuidError> {
        let key = DataKey::HunterStake(mission_id, hunter.clone());

        let amount: i128 = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(QuidError::StakeNotFound)?;

        if let Some(pool) = Self::staking_pool(env) {
            StakingPoolClient::new(env, &pool).slash_for_mission(
                &env.current_contract_address(),
                &mission_id,
                &hunter,
                &stake_token,
            );
            env.storage().persistent().remove(&key);
            return Ok(amount);
        }

        let treasury = Self::get_treasury(env.clone())?;

        token::Client::new(env, &stake_token).transfer(
            &env.current_contract_address(),
            &treasury,
            &amount,
        );

        env.storage().persistent().remove(&key);

        Ok(amount)
    }

    /// Release a stake lock back to the hunter's available pool balance.
    ///
    /// Returns the amount that was unlocked so callers can report it in an
    /// event. Missing or already-released stakes refund zero.
    fn release_stake(env: &Env, mission_id: u64, hunter: Address, stake_token: Address) -> i128 {
        let key = DataKey::HunterStake(mission_id, hunter.clone());

        let Some(amount) = env.storage().persistent().get::<DataKey, i128>(&key) else {
            return 0;
        };

        if let Some(pool) = Self::staking_pool(env) {
            StakingPoolClient::new(env, &pool).unlock_for_mission(
                &env.current_contract_address(),
                &mission_id,
                &hunter,
                &stake_token,
            );
        } else {
            token::Client::new(env, &stake_token).transfer(
                &env.current_contract_address(),
                &hunter,
                &amount,
            );
        }

        env.storage().persistent().remove(&key);
        amount
    }
}
mod test;
