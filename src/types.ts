import type { Address, Hex } from "viem";

// ERC-4337 v0.7 UserOperation
export type UserOperationV07 = {
  sender: Address;
  nonce: Hex;
  factory: Address | null;
  factoryData: Hex | null;
  callData: Hex;
  callGasLimit: Hex;
  verificationGasLimit: Hex;
  preVerificationGas: Hex;
  maxFeePerGas: Hex;
  maxPriorityFeePerGas: Hex;
  paymaster: Address | null;
  paymasterVerificationGasLimit: Hex | null;
  paymasterPostOpGasLimit: Hex | null;
  paymasterData: Hex | null;
  signature: Hex;
};

// ERC-7677 request
export type SponsorUserOperationRequest = {
  jsonrpc: "2.0";
  id: number;
  method: "pm_sponsorUserOperation";
  params: [UserOperationV07, Address];
};

// ERC-7677 response
export type SponsorUserOperationResponse = {
  paymaster: Address;
  paymasterData: Hex;
  paymasterVerificationGasLimit: Hex;
  paymasterPostOpGasLimit: Hex;
  preVerificationGas: Hex;
  verificationGasLimit: Hex;
  callGasLimit: Hex;
};
