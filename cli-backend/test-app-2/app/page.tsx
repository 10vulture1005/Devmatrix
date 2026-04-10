"use client";

import React from "react";
import { useMiniApp } from "@/sdk/hooks/useMiniApp";
import { useAuth } from "@/sdk/hooks/useAuth";
import { useWallet } from "@/sdk/web3/wallet";

export default function Page() {
  const { runAction, context } = useMiniApp();
  const { user, login } = useAuth();
  const { connect, address } = useWallet();

  const handleBuyCoffee = async () => {
    try {
      if (!user) {
        alert("Please login first!");
        return;
      }
      await runAction("buy", { item: "coffee", amount: 1 });
      alert("Coffee request sent to backend!");
    } catch (e: any) {
      alert("Error: " + e.message);
    }
  };

  return (
    <main style={{ padding: "2rem", maxWidth: "600px", margin: "auto" }}>
      <h1>☕ Welcome to {context.appId}</h1>
      <p>This mini-app is connected to your web3 backend.</p>

      <div style={{ marginBottom: "2rem", padding: "1rem", border: "1px solid #ccc", borderRadius: "8px" }}>
        <h3>Authentication</h3>
        {user ? (
          <p>Logged in as: {user.id}</p>
        ) : (
          <button onClick={() => login("dummy-token")} style={{ padding: "0.5rem 1rem", cursor: "pointer" }}>Login</button>
        )}
      </div>

      <div style={{ marginBottom: "2rem", padding: "1rem", border: "1px solid #ccc", borderRadius: "8px" }}>
        <h3>Web3 Extension</h3>
        {address ? (
          <p>Connected Wallet: {address}</p>
        ) : (
          <button onClick={connect} style={{ padding: "0.5rem 1rem", cursor: "pointer" }}>Connect Wallet</button>
        )}
      </div>

      <div style={{ padding: "1rem", border: "1px solid #ccc", borderRadius: "8px", background: "#f9f9f9" }}>
        <h3>App Actions</h3>
        <button 
          onClick={handleBuyCoffee}
          style={{ padding: "0.8rem 1.5rem", background: "#0070f3", color: "white", border: "none", borderRadius: "4px", cursor: "pointer", fontSize: "16px" }}
        >
          Buy Coffee
        </button>
      </div>
    </main>
  );
}
