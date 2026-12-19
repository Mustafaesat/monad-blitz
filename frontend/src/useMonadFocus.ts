import { useState } from "react";
import { ethers } from "ethers";
import { CONTRACT_ADDRESS, CONTRACT_ABI } from "./contract";

declare global {
  interface Window {
    ethereum?: ethers.Eip1193Provider;
  }
}

export type MonadStats = {
  minutes: number;
  sessions: number;
  xp: number;
};

export function useMonadFocus() {
  const [account, setAccount] = useState<string | null>(null);
  const [stats, setStats] = useState<MonadStats>({
    minutes: 0,
    sessions: 0,
    xp: 0,
  });
  const [loading, setLoading] = useState(false);

  const loadStats = async (userAddress: string) => {
    if (!window.ethereum) return;
    const provider = new ethers.BrowserProvider(window.ethereum);
    const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);

    const data = await contract.getUserStats(userAddress);
    setStats({
      minutes: Number(data.totalMinutes),
      sessions: Number(data.totalSessions),
      xp: Number(data.xp),
    });
  };

  const connectWallet = async () => {
    if (!window.ethereum) {
      alert("Lütfen MetaMask eklentisini kurun!");
      return null;
    }

    const accounts = (await window.ethereum.request({
      method: "eth_requestAccounts",
    })) as string[];

    const selectedAccount = accounts[0] ?? null;
    setAccount(selectedAccount);

    if (selectedAccount) {
      await loadStats(selectedAccount);
    }

    return selectedAccount;
  };

  const saveSession = async (minutesFocused: number) => {
    if (!window.ethereum) {
      alert("Lütfen MetaMask eklentisini kurun!");
      return;
    }

    try {
      setLoading(true);
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const targetAddress = account ?? (await signer.getAddress());

      if (!account) {
        setAccount(targetAddress);
      }

      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.completeSession(minutesFocused);
      await tx.wait();

      await loadStats(targetAddress);
      alert("Tebrikler! Çalışma seansın Monad zincirine kaydedildi.");
    } catch (err) {
      console.error("Hata:", err);
      alert("İşlem iptal edildi veya bir hata oluştu.");
    } finally {
      setLoading(false);
    }
  };

  return {
    account,
    stats,
    loading,
    connectWallet,
    loadStats,
    saveSession,
  };
}