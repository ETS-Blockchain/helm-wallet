//! Differential fixture helper linked to the pinned `helm-core` commit.
//!
//! Reads explicit outpoints, outputs, and secrets as JSON from stdin and emits
//! the core-derived sighash, signed transaction JSON, signatures, public keys,
//! and transaction hash. It is intentionally policy-free so tests can compare
//! arbitrary plans that the wallet and CLI would otherwise select differently.

use std::error::Error;
use std::io::Read;

use helm_core::{Input, Output, OutputId, Transaction, keypair, sighash};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
struct FixtureRequest {
    outpoints: Vec<OutpointSpec>,
    outputs: Vec<OutputSpec>,
    secrets: Vec<String>,
}

#[derive(Deserialize)]
struct OutpointSpec {
    tx_hash: String,
    index: u8,
}

#[derive(Deserialize)]
struct OutputSpec {
    version: u8,
    amount: u64,
    data: String,
    commitment: String,
}

#[derive(Serialize)]
struct FixtureResponse {
    sighash: String,
    hash: String,
    signatures: Vec<String>,
    public_keys: Vec<String>,
    transaction: serde_json::Value,
    usize_bytes: usize,
}

fn decode_hash(value: &str, label: &str) -> Result<[u8; 32], Box<dyn Error>> {
    const_hex::decode_to_array(value)
        .map_err(|error| format!("{label} must be 32 bytes of hexadecimal: {error}").into())
}

fn decode_secret(value: &str) -> Result<[u8; 32], Box<dyn Error>> {
    const_hex::decode_to_array(value)
        .map_err(|error| format!("secret key must be 32 bytes of hexadecimal: {error}").into())
}

fn execute(request: FixtureRequest) -> Result<FixtureResponse, Box<dyn Error>> {
    if request.secrets.is_empty() {
        return Err("at least one secret key is required".into());
    }

    let secrets = request
        .secrets
        .iter()
        .map(|secret| decode_secret(secret))
        .collect::<Result<Vec<_>, _>>()?;

    let outpoints = request
        .outpoints
        .iter()
        .map(|outpoint| {
            Ok(OutputId::new(
                decode_hash(&outpoint.tx_hash, "outpoint tx hash")?,
                outpoint.index,
            ))
        })
        .collect::<Result<Vec<_>, Box<dyn Error>>>()?;

    let mut outputs = Vec::with_capacity(request.outputs.len());
    for output in &request.outputs {
        if output.version != 1 {
            return Err(format!("unsupported output version {}", output.version).into());
        }
        let data = decode_hash(&output.data, "output data")?;
        let commitment = decode_hash(&output.commitment, "output commitment")?;
        outputs.push(Output::to_address(output.amount, &commitment, &data));
    }

    let digest = sighash(outpoints.iter(), outputs.iter());
    let mut inputs = Vec::with_capacity(outpoints.len());
    for (index, outpoint) in outpoints.iter().enumerate() {
        let secret = if secrets.len() == 1 {
            &secrets[0]
        } else {
            secrets
                .get(index)
                .ok_or_else(|| format!("missing secret for input {index}"))?
        };
        let signing_key = keypair(secret);
        let input = Input::builder()
            .with_output_id(*outpoint)
            .sign(signing_key.as_bytes(), digest)
            .build()
            .ok_or("failed to build signed input")?;
        inputs.push(input);
    }

    let transaction = Transaction::new(inputs, outputs);
    let hash = transaction.hash();
    let transaction_json = serde_json::to_value(&transaction)?;
    let signed_inputs = transaction_json
        .get("inputs")
        .and_then(|value| value.as_array())
        .ok_or("transaction inputs were not serialized as an array")?;

    let mut signatures = Vec::with_capacity(signed_inputs.len());
    let mut public_keys = Vec::with_capacity(signed_inputs.len());
    for input in signed_inputs {
        signatures.push(
            input
                .get("signature")
                .and_then(|value| value.as_str())
                .ok_or("input signature was not serialized as hexadecimal")?
                .to_string(),
        );
        public_keys.push(
            input
                .get("public_key")
                .and_then(|value| value.as_str())
                .ok_or("input public key was not serialized as hexadecimal")?
                .to_string(),
        );
    }

    Ok(FixtureResponse {
        sighash: const_hex::encode(digest),
        hash: const_hex::encode(hash),
        signatures,
        public_keys,
        transaction: transaction_json,
        usize_bytes: std::mem::size_of::<usize>(),
    })
}

fn main() {
    if let Err(error) = run() {
        eprintln!("helm fixture: {error}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), Box<dyn Error>> {
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input)?;
    let request: FixtureRequest = serde_json::from_str(&input)?;
    let response = execute(request)?;
    println!("{}", serde_json::to_string(&response)?);
    Ok(())
}
