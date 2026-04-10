# 🚀 CastKit

**The developer toolkit for composable Web3 social.**

CastKit is a modular platform that turns social posts into **interactive mini-apps** — enabling actions like tipping, buying, and messaging directly inside a feed.

---

## 🧠 What is CastKit?

CastKit is a **full-stack system + SDK** that allows developers to:

* Embed mini-apps inside posts
* Enable crypto payments (Web3)
* Send private messages
* Add AI-powered recommendations

👉 Think:
**“Stripe + Firebase + shadcn for Web3 social apps”**

---

## 🏗️ Architecture Overview

CastKit is built as a **monorepo with 4 core services**:

```
castkit/
 ├── frontend/   → Next.js app (UI + mini-app rendering)
 ├── backend/    → Express API (mini-app engine)
 ├── ml/         → FastAPI service (recommendation system)
 ├── web3/       → blockchain utilities (payments, wallet logic)
```

---

## 🔁 How It Works

1. User opens the app and scrolls the feed
2. Posts may contain a `miniApp` (e.g. "coffee")
3. Frontend dynamically renders the mini-app
4. User interacts (buy/tip/etc.)
5. Request is sent to backend:

```
POST /api/miniapp/:appId/action
```

6. Backend routes to correct mini-app logic
7. Services (ML / payment / DB) process it
8. Response updates UI instantly

---

## 🧩 Mini-App System

Each mini-app is a **modular unit**:

* Frontend → UI component
* Backend → logic handler

Example:

```
coffee mini-app:
- UI → Buy Coffee button
- Backend → handle "buy" action
```

---

## 🤖 ML Integration

The ML service provides:

* Personalized feed ranking
* Recommended mini-apps
* User behavior insights

Example:

* Users who tip creators → see more creator posts
* Users who buy NFTs → see more NFT apps

---

## 💸 Web3 Integration

Web3 layer handles:

* Wallet-based payments
* Token transactions (USDC, ETH, etc.)
* On-chain interactions

(Currently mocked for hackathon)

---

## 🛠️ Tech Stack

* **Frontend:** Next.js + React + Tailwind
* **Backend:** Node.js + Express
* **ML:** FastAPI + Python
* **Web3:** Ethers.js / Viem
* **Database:** (plug in Supabase / Firebase)

---

## 🚀 Getting Started

### 1. Clone Repo

```
git clone <your-repo>
cd castkit
```

---

### 2. Install Dependencies

```
cd frontend && npm install
cd ../backend && npm install
cd ../web3 && npm install
```

---

### 3. Setup ML

```
cd ml
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

---

### 4. Run Services

Open 3 terminals:

```
npm run dev:frontend
npm run dev:backend
npm run dev:ml
```

---

## 📡 API Design

### Mini-App Execution

```
POST /api/miniapp/:appId/action
```

Example:

```json
{
  "action": "buy",
  "data": {
    "amount": 100
  }
}
```

---

## 🧠 Design Principles

* ✅ Single deployment (no microservice chaos)
* ✅ Modular mini-app system
* ✅ Dynamic loading (no redeploy needed)
* ✅ Scalable architecture
* ✅ Hackathon-friendly

---

## 🏆 Why This Matters

Current Web3 development is fragmented:

* auth
* payments
* messaging
* social

👉 CastKit unifies everything into **one developer toolkit**

---

## 🔮 Future Vision

* Public SDK (`@castkit/react`)
* External mini-app ecosystem
* Plugin marketplace
* Advanced ML recommendations

---

## 👨‍💻 Team Vision

We are building:

> **“The infrastructure layer for Web3 social apps.”**

---

## 📌 One-Line Summary

👉
**CastKit turns social posts into executable mini-apps powered by Web3 and AI.**
