import { type Address, decodeAbiParameters, getAddress } from "viem";
import type { UserOperationV07 } from "./types";

const SUPPORTED_ENTRYPOINTS = new Set<Address>([
  "0x0000000071727De22E5E9d8BAf0edAc6f37da032",
  "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789",
]);

const USDT_ADDRESS: Address = "0x2728DD8B45B788e26d12B13Db5A244e5403e7eda";

const ALLOWED_SELECTORS = new Set(["0xa9059cbb", "0x095ea7b3"]);

// LightAccount: execute and executeBatch
const EXECUTE_SELECTOR = "0xb61d27f6";
const EXECUTE_BATCH_SELECTOR = "0x47e1da2a";

//@joel TODO: implement real user check against DB here. For now, we can use a simple whitelist from env for testing.
//   const user = await prisma.user.findUnique({ where: { smartAccountAddress: address } })
//   return user !== null
export async function isRegisteredUser(address: Address): Promise<boolean> {
  // TODO: replace with real DB lookup
  // Temporary: whitelist from env for testing
  const whitelist = process.env.WHITELISTED_ADDRESSES
    ? process.env.WHITELISTED_ADDRESSES.split(",").map((a) =>
        getAddress(a.trim()),
      )
    : [];
  return whitelist.includes(getAddress(address));
}

const rateCounts = new Map<Address, { count: number; resetAt: number }>();
const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60_000;

function isRateLimited(sender: Address): boolean {
  const now = Date.now();
  const entry = rateCounts.get(sender);
  if (!entry || now > entry.resetAt) {
    rateCounts.set(sender, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  if (entry.count >= RATE_LIMIT) return true;
  entry.count++;
  return false;
}

function isAllowedTokenCall(target: string, innerData: string): boolean {
  try {
    if (getAddress(target) !== getAddress(USDT_ADDRESS)) return false;
  } catch {
    return false;
  }
  const innerSelector = innerData.slice(0, 10);
  return ALLOWED_SELECTORS.has(innerSelector);
}

function isValidUsdtCall(callData: string): boolean {
  const selector = callData.slice(0, 10);
  const encoded = `0x${callData.slice(10)}` as `0x${string}`;

  if (selector === EXECUTE_SELECTOR) {
    const [dest, , data] = decodeAbiParameters(
      [{ type: "address" }, { type: "uint256" }, { type: "bytes" }],
      encoded,
    );
    return isAllowedTokenCall(dest, data);
  }

  if (selector === EXECUTE_BATCH_SELECTOR) {
    const [dests, , datas] = decodeAbiParameters(
      [{ type: "address[]" }, { type: "uint256[]" }, { type: "bytes[]" }],
      encoded,
    );
    if (dests.length === 0) return false;
    return dests.every((dest, i) => isAllowedTokenCall(dest, datas[i]));
  }

  return false;
}

export type PolicyResult =
  | { approved: true }
  | { approved: false; reason: string };

export async function verifyPolicy(
  userOp: UserOperationV07,
  entryPoint: Address,
): Promise<PolicyResult> {
  if (!SUPPORTED_ENTRYPOINTS.has(getAddress(entryPoint))) {
    return { approved: false, reason: `Unsupported entrypoint: ${entryPoint}` };
  }

  if (!(await isRegisteredUser(userOp.sender))) {
    return { approved: false, reason: "Sender is not a registered user" };
  }

  if (!isValidUsdtCall(userOp.callData)) {
    return {
      approved: false,
      reason: "Only USDT transfer and approve are sponsored",
    };
  }

  if (isRateLimited(userOp.sender)) {
    return { approved: false, reason: "Rate limit exceeded" };
  }

  return { approved: true };
}
