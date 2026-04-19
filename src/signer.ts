import {
    type Account,
    type Address,
    type Hex,
    concat,
    encodeAbiParameters,
    keccak256,
    pad,
    toHex,
    trim
} from "viem"
import { privateKeyToAccount } from "viem/accounts"
import type { UserOperationV07 } from "./types"

const VALID_UNTIL_OFFSET = 300 // 5 minutes from now
const VALID_AFTER = 0

const PAYMASTER_VERIFICATION_GAS_LIMIT = "0x20000"
const PAYMASTER_POST_OP_GAS_LIMIT = "0x10000"

// combinedByte = (VERIFYING_MODE << 1) | allowAllBundlers
// VERIFYING_MODE = 0, allowAllBundlers = true (bit 0 = 1) → 0x01
const COMBINED_BYTE = "0x01" as Hex

// Mirrors the contract's _getHash exactly:
//
//   bytes32 userOpHash = keccak256(abi.encode(
//     _userOp.getSender(),
//     _userOp.nonce,
//     _userOp.accountGasLimits,
//     _userOp.preVerificationGas,
//     _userOp.gasFees,
//     keccak256(_userOp.initCode),
//     keccak256(_userOp.callData),
//     keccak256(_userOp.paymasterAndData[:PAYMASTER_DATA_OFFSET + paymasterDataLength])
//   ));
//   return keccak256(abi.encode(userOpHash, block.chainid));
//
// paymasterDataLength = MODE_AND_ALLOW_ALL_BUNDLERS_LENGTH(1) + VERIFYING_PAYMASTER_DATA_LENGTH(12) = 13
// so paymasterAndData[:52 + 13] = [:65] = address(20) + verGas(16) + postOpGas(16) + combinedByte(1) + validUntil(6) + validAfter(6)
function getHash(
    userOp: UserOperationV07,
    paymasterAddress: Address,
    validUntil: number,
    validAfter: number,
    chainId: number
): Hex {
    const accountGasLimits = concat([
        pad(trim(userOp.verificationGasLimit), { size: 16 }),
        pad(trim(userOp.callGasLimit), { size: 16 })
    ]) as Hex

    const gasFees = concat([
        pad(trim(userOp.maxPriorityFeePerGas), { size: 16 }),
        pad(trim(userOp.maxFeePerGas), { size: 16 })
    ]) as Hex

    const initCode = concat([
        userOp.factory ?? "0x",
        userOp.factoryData ?? "0x"
    ]) as Hex

    // paymasterAndData[:65] — 52 header + combinedByte(1) + validUntil(6) + validAfter(6)
    const paymasterAndDataNoSig = concat([
        paymasterAddress,
        pad(trim(PAYMASTER_VERIFICATION_GAS_LIMIT as Hex), { size: 16 }),
        pad(trim(PAYMASTER_POST_OP_GAS_LIMIT as Hex), { size: 16 }),
        COMBINED_BYTE,
        pad(toHex(validUntil), { size: 6 }),
        pad(toHex(validAfter), { size: 6 })
    ]) as Hex

    const userOpHash = keccak256(
        encodeAbiParameters(
            [
                { type: "address" }, // _userOp.getSender()
                { type: "uint256" }, // _userOp.nonce
                { type: "bytes32" }, // _userOp.accountGasLimits
                { type: "uint256" }, // _userOp.preVerificationGas
                { type: "bytes32" }, // _userOp.gasFees
                { type: "bytes32" }, // keccak256(_userOp.initCode)
                { type: "bytes32" }, // keccak256(_userOp.callData)
                { type: "bytes32" }  // keccak256(paymasterAndData without sig)
            ],
            [
                userOp.sender,
                BigInt(userOp.nonce),
                accountGasLimits,
                BigInt(userOp.preVerificationGas),
                gasFees,
                keccak256(initCode),
                keccak256(userOp.callData),
                keccak256(paymasterAndDataNoSig)
            ]
        )
    )

    return keccak256(
        encodeAbiParameters(
            [{ type: "bytes32" }, { type: "uint256" }],
            [userOpHash, BigInt(chainId)]
        )
    )
}

export async function signUserOperation(
    userOp: UserOperationV07,
    paymasterAddress: Address,
    signerPrivateKey: Hex,
    chainId: number
): Promise<{ paymasterData: Hex }> {
    const account: Account = privateKeyToAccount(signerPrivateKey)

    const validUntil = Math.floor(Date.now() / 1000) + VALID_UNTIL_OFFSET
    const validAfter = VALID_AFTER

    const hash = getHash(userOp, paymasterAddress, validUntil, validAfter, chainId)

    const signature = await account.signMessage({ message: { raw: hash } })

    const paymasterData = concat([
        COMBINED_BYTE,
        pad(toHex(validUntil), { size: 6 }),
        pad(toHex(validAfter), { size: 6 }),
        signature
    ]) as Hex

    return { paymasterData }
}
