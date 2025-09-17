"use client";

import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { RefreshCw, Plus, Minus, Loader2 } from "lucide-react";

import {
  Cedra,
  CedraConfig,
  Network,
  Account,
  Ed25519PrivateKey,
  PrivateKey,
  PrivateKeyVariants,
} from "@cedra-labs/ts-sdk";

export default function CedraCounter() {
  const [network, setNetwork] = useState<"TESTNET" | "MAINNET">("TESTNET");

  // ⚠️ update this to the address where you published the contract
  const [deployer, setDeployer] = useState(
    "0x3567f1eba94384bfab8c4354cdcdeca65b433346eedb07c7436859f73e6faa88"
  );
  const [counterOwner, setCounterOwner] = useState(
    "0x3567f1eba94384bfab8c4354cdcdeca65b433346eedb07c7436859f73e6faa88"
  );

  const [privateKeyHex, setPrivateKeyHex] = useState("");
  const [account, setAccount] = useState<Account | null>(null);
  const [client, setClient] = useState<Cedra | null>(null);

  const [value, setValue] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  const functionIds = useMemo(() => {
    const mod = `${deployer}::simple_counter`;
    return {
      init: `${mod}::initialize`,
      inc: `${mod}::increment`,
      dec: `${mod}::decrement`,
      reset: `${mod}::reset`,
      view: `${mod}::get_value`,
    } as const;
  }, [deployer]);

  // Create base client
  useEffect(() => {
    const cfg = new CedraConfig({
      network: network === "TESTNET" ? Network.TESTNET : Network.MAINNET,
    });
    setClient(new Cedra(cfg));
  }, [network]);

  async function ensureAccount() {
    const pk = privateKeyHex.trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(pk)) {
      throw new Error("Private key must be hex 0x + 64 characters (32 bytes)");
    }

    const fixed = PrivateKey.formatPrivateKey(pk, PrivateKeyVariants.Ed25519);
    const key = new Ed25519PrivateKey(fixed);
    const acc = Account.fromPrivateKey({ privateKey: key });
    setAccount(acc);

    const addrStr = acc.accountAddress.toString();
    setCounterOwner((prev) => prev || addrStr);

    console.log("[ensureAccount] sender =", addrStr);
    return acc;
  }

  async function refreshValue() {
    if (!client) return;
    setLoading(true);
    try {
      const res = await client.view.simple({
        function: functionIds.view,
        functionArguments: [counterOwner],
      });
      const v = Array.isArray(res) ? Number(res[0]) : Number(res);
      setValue(Number.isFinite(v) ? v : 0);
      setMsg("");
    } catch (e: any) {
      setMsg(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  async function runEntry(kind: "init" | "inc" | "dec" | "reset") {
    const acc = await ensureAccount();
    if (!client) {
      setMsg("Client not ready");
      return;
    }

    setLoading(true);
    setMsg("");

    try {
      const fn =
        kind === "init"
          ? functionIds.init
          : kind === "inc"
          ? functionIds.inc
          : kind === "dec"
          ? functionIds.dec
          : functionIds.reset;

      const sender = acc.accountAddress.toString();

      // Always fetch latest sequence number
      const onchainAcc = await client.getAccountInfo({
        accountAddress: sender,
      });
      const seq = Number(onchainAcc.sequence_number);

      // === Build transaction ===
      const transaction = await client.transaction.build.simple({
        sender,
        sequenceNumber: seq,
        data: { function: fn, functionArguments: [] },
      });

      const senderAuthenticator = await client.transaction.sign({
        signer: acc,
        transaction,
      });

      const pendingTransaction = await client.transaction.submit.simple({
        transaction,
        senderAuthenticator,
      });

      await client.waitForTransaction({
        transactionHash: pendingTransaction.hash,
      });

      await refreshValue();
      setMsg(`${kind} OK: ${pendingTransaction.hash}`);
    } catch (e: any) {
      console.error(e);
      setMsg(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (client) refreshValue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, functionIds.view, counterOwner]);

  const busy = loading || !client;

  return (
    <div className="bg-white p-6 rounded-2xl shadow-lg w-[520px] space-y-6 border border-gray-100">
      <div className="flex justify-between items-center">
        <h1 className="text-xl font-bold">Cedra Counter</h1>
        <button
          className="flex items-center text-sm text-gray-600 hover:text-black"
          onClick={refreshValue}
          disabled={busy}
        >
          <RefreshCw className="w-4 h-4 mr-1" /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <div className="space-y-2">
          <label className="text-sm">Network</label>
          <select
            className="border rounded p-2 w-full bg-white"
            value={network}
            onChange={(e) => setNetwork(e.target.value as any)}
          >
            <option value="TESTNET">TESTNET</option>
            <option value="MAINNET">MAINNET</option>
          </select>
        </div>

        <div className="space-y-2">
          <label className="text-sm">Deployer Address</label>
          <input
            className="border rounded p-2 w-full"
            value={deployer}
            onChange={(e) => setDeployer(e.target.value.trim())}
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm">Counter Owner</label>
          <input
            className="border rounded p-2 w-full"
            value={counterOwner}
            onChange={(e) => setCounterOwner(e.target.value.trim())}
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm">Private Key (dev only)</label>
          <input
            type="password"
            className="border rounded p-2 w-full"
            placeholder="0x..."
            value={privateKeyHex}
            onChange={(e) => setPrivateKeyHex(e.target.value.trim())}
          />
        </div>
      </div>

      <motion.div
        className="text-center"
        initial={{ scale: 0.95, opacity: 0.9 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 180, damping: 16 }}
      >
        <div className="text-5xl font-bold">{value === null ? "—" : value}</div>
        <p className="text-gray-500 text-sm">Current counter value</p>
      </motion.div>

      <div className="grid grid-cols-3 gap-3">
        <button
          onClick={() => runEntry("dec")}
          disabled={busy}
          className="bg-red-500 text-white py-2 rounded-2xl disabled:opacity-60 shadow-sm"
        >
          <Minus className="w-4 h-4 inline-block mr-1" />
          Decrement
        </button>
        <button
          onClick={() => runEntry("reset")}
          disabled={busy}
          className="bg-gray-700 text-white py-2 rounded-2xl disabled:opacity-60 shadow-sm"
        >
          Reset
        </button>
        <button
          onClick={() => runEntry("inc")}
          disabled={busy}
          className="bg-green-600 text-white py-2 rounded-2xl disabled:opacity-60 shadow-sm"
        >
          <Plus className="w-4 h-4 inline-block mr-1" />
          Increment
        </button>
      </div>

      <div>
        <button
          onClick={() => runEntry("init")}
          disabled={busy}
          className="border px-4 py-2 rounded-2xl disabled:opacity-60"
        >
          Initialize
        </button>
      </div>

      {loading && (
        <div className="flex items-center text-gray-600 text-sm">
          <Loader2 className="w-4 h-4 animate-spin mr-2" /> Processing...
        </div>
      )}

      {msg && (
        <div className="text-xs bg-gray-50 border border-gray-100 p-2 rounded-md break-words">
          {msg}
        </div>
      )}
    </div>
  );
}
