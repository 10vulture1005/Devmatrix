/**
 * Web3 Module: Transaction Builder Stub
 * 
 * Instructions to extend:
 * Developers can implement helpers to serialize and submit tx payloads 
 * using EIP-1193 providers or viem clients.
 */

export async function sendTransaction(address: string, to: string, value: string, data = "0x") {
  if (typeof window !== "undefined" && (window as any).ethereum) {
    return (window as any).ethereum.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: address,
          to,
          value,
          data,
        },
      ],
    });
  }
  throw new Error("No web3 provider found to execute transaction");
}
