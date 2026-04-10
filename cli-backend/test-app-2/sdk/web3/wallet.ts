import { useState, useCallback } from "react";

/**
 * Web3 Module: Wallet Connection Stub
 * 
 * Instructions for Web3 extension:
 * Replace this implementation with viem/wagmi, ethers.js, or thirdweb.
 * E.g., `export { useAccount as useWallet } from "wagmi";`
 */
export function useWallet() {
  const [address, setAddress] = useState<string | null>(null);

  const connect = useCallback(async () => {
    // Stub implementation. For real usage, prompt user's wallet extension
    if (typeof window !== "undefined" && (window as any).ethereum) {
      try {
        const accounts = await (window as any).ethereum.request({ method: "eth_requestAccounts" });
        setAddress(accounts[0]);
      } catch (e) {
        console.error("User rejected request", e);
      }
    } else {
      // Mock mock address for testing
      setAddress("0xDummyAddressForWeb3Devs");
    }
  }, []);

  return { connect, address };
}
