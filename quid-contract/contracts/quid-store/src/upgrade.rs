//! Admin-gated WASM upgrade (SC-004).

use soroban_sdk::{BytesN, Env, Symbol};

use crate::error::QuidError;
use crate::types::DataKey;

/// Current contract code version stored under `DataKey::Version`.
pub fn version(env: &Env) -> u32 {
    env.storage()
        .instance()
        .get(&DataKey::Version)
        .unwrap_or(0)
}

/// Swap the contract WASM and bump the version counter.
/// Caller must already have enforced admin auth.
pub fn upgrade_to(env: &Env, new_wasm_hash: BytesN<32>) -> Result<(u32, u32), QuidError> {
    let old = version(env);
    let new_version = old.checked_add(1).ok_or(QuidError::InvalidAmount)?;
    env.deployer()
        .update_current_contract_wasm(new_wasm_hash.clone());
    env.storage()
        .instance()
        .set(&DataKey::Version, &new_version);
    // Instance TTL bump for the version key
    env.storage()
        .instance()
        .extend_ttl(100_000, 500_000);
    Ok((old, new_version))
}

/// Topics for the Upgraded event (published from lib.rs).
pub fn upgraded_topics(env: &Env) -> (Symbol, Symbol) {
    (
        Symbol::new(env, "upgraded"),
        Symbol::new(env, "wasm"),
    )
}
