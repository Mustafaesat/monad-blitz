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

  // Oda adını kontratın beklediği bytes32 roomKey formatına çevirir
  const getRoomKey = (roomId: string) => ethers.id(roomId);

  // Yazma (transaction) işlemleri için ortak kontrat ve signer hazırlayıcı
  const getWriteContract = async () => {
    if (!window.ethereum) {
      alert("Lütfen MetaMask eklentisini kurun!");
      throw new Error("MetaMask yüklü değil");
    }

    const provider = new ethers.BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    const targetAddress = account ?? (await signer.getAddress());

    if (!account) {
      setAccount(targetAddress);
    }

    const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
    return { contract, targetAddress };
  };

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
    try {
      setLoading(true);
      const { contract, targetAddress } = await getWriteContract();

      const tx = await contract.completeSession(minutesFocused);
      await tx.wait();

      await loadStats(targetAddress);
      alert("Tebrikler! Çalışma seansın Monad zincirine kaydedildi.");
    } catch (err) {
      console.error("saveSession hatası:", err);
      alert("İşlem iptal edildi veya bir hata oluştu.");
    } finally {
      setLoading(false);
    }
  };

  // Gerçek MON stake ederek odaya katılma / oda havuzu açma
  const joinRoom = async (
    roomId: string,
    stakeAmountMon: string,
    durationSeconds: number
  ) => {
    try {
      setLoading(true);
      const { contract } = await getWriteContract();

      const roomKey = getRoomKey(roomId);
      const stakeWei = ethers.parseEther(stakeAmountMon);

      const tx = await contract.joinRoom(roomKey, stakeWei, durationSeconds, {
        value: stakeWei,
      });
      await tx.wait();

      alert(`${stakeAmountMon} MON stake ile odaya başarıyla katıldın!`);
      return true;
    } catch (err) {
      console.error("joinRoom hatası:", err);
      alert("Odaya katılırken işlem iptal edildi veya hata oluştu.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  // Her check-in onayında zincire kanıt düşer
  const recordCheckIn = async (roomId: string, epoch: number) => {
    try {
      setLoading(true);
      const { contract } = await getWriteContract();

      const roomKey = getRoomKey(roomId);
      const tx = await contract.recordCheckIn(roomKey, epoch);
      await tx.wait();

      return true;
    } catch (err) {
      console.error("recordCheckIn hatası:", err);
      alert("Check-in kaydedilemedi.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  // Erken çıkış veya check-in kaçırma durumunda stake'i havuzda bırakır
  const forfeitRoom = async (roomId: string) => {
    try {
      setLoading(true);
      const { contract } = await getWriteContract();

      const roomKey = getRoomKey(roomId);
      const tx = await contract.forfeitRoom(roomKey);
      await tx.wait();

      alert("Odadan çıkış kaydedildi. Stake havuzda bırakıldı.");
      return true;
    } catch (err) {
      console.error("forfeitRoom hatası:", err);
      alert("Odadan çıkış işlemi başarısız oldu.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  // Süre bitiminde kalan aktiflerin havuzdaki payını çekmesi
  const claimPayout = async (roomId: string) => {
    try {
      setLoading(true);
      const { contract } = await getWriteContract();

      const roomKey = getRoomKey(roomId);
      const tx = await contract.claimPayout(roomKey);
      await tx.wait();

      alert("Tebrikler! Ödülün cüzdanına gönderildi.");
      return true;
    } catch (err) {
      console.error("claimPayout hatası:", err);
      alert("Ödül çekme işlemi başarısız oldu.");
      return false;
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
    joinRoom,
    recordCheckIn,
    forfeitRoom,
    claimPayout,
  };
}
