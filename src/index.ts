import Fastify from "fastify"
import type { Address, Hex } from "viem"
import { verifyPolicy } from "./policy"
import { signUserOperation } from "./signer"
import type {
    SponsorUserOperationRequest,
    SponsorUserOperationResponse
} from "./types"

const PAYMASTER_ADDRESS = process.env.PAYMASTER_ADDRESS as Address
const SIGNER_PRIVATE_KEY = process.env.SIGNER_PRIVATE_KEY as Hex
const CHAIN_ID = Number(process.env.CHAIN_ID ?? 4202)
const PORT = Number(process.env.PORT ?? 3001)

const PAYMASTER_VERIFICATION_GAS_LIMIT = "0x20000"
const PAYMASTER_POST_OP_GAS_LIMIT = "0x10000"

if (!PAYMASTER_ADDRESS || !SIGNER_PRIVATE_KEY) {
    console.error("Missing PAYMASTER_ADDRESS or SIGNER_PRIVATE_KEY env vars")
    process.exit(1)
}

const server = Fastify({ logger: true })

server.post("/rpc", async (request, reply) => {
    const body = request.body as SponsorUserOperationRequest

    if (body.method !== "pm_sponsorUserOperation") {
        return reply.code(400).send({
            jsonrpc: "2.0",
            id: body.id,
            error: { code: -32601, message: `Method not supported: ${body.method}` }
        })
    }

    const [userOp, entryPoint] = body.params

    const policy = await verifyPolicy(userOp, entryPoint)
    if (!policy.approved) {
        return reply.code(200).send({
            jsonrpc: "2.0",
            id: body.id,
            error: { code: -32500, message: policy.reason }
        })
    }

    const { paymasterData } = await signUserOperation(
        userOp,
        PAYMASTER_ADDRESS,
        SIGNER_PRIVATE_KEY,
        CHAIN_ID
    )

    const response: SponsorUserOperationResponse = {
        paymaster: PAYMASTER_ADDRESS,
        paymasterData,
        paymasterVerificationGasLimit: PAYMASTER_VERIFICATION_GAS_LIMIT,
        paymasterPostOpGasLimit: PAYMASTER_POST_OP_GAS_LIMIT,
        preVerificationGas: userOp.preVerificationGas,
        verificationGasLimit: userOp.verificationGasLimit,
        callGasLimit: userOp.callGasLimit
    }

    return reply.code(200).send({
        jsonrpc: "2.0",
        id: body.id,
        result: response
    })
})

server.get("/health", async () => ({ status: "ok", chainId: CHAIN_ID }))

server.listen({ port: PORT, host: "0.0.0.0" }, (err) => {
    if (err) {
        server.log.error(err)
        process.exit(1)
    }
    server.log.info(`Paymaster service running on port ${PORT}`)
})
