import { useRef, useState } from "react";
import { ethers } from "ethers";
import {
  CONTRACT_ADDRESS,
  CONTRACT_ABI,
  STAKE_FOCUS_ADDRESS,
  STAKE_FOCUS_ABI,
} from "./contract";

const MONAD_CHAIN_ID_HEX = "0x279f";
const MONAD_RPC_URL = "https://testnet-rpc.monad.xyz";
const stakeReadProvider = new ethers.JsonRpcProvider(
  MONAD_RPC_URL,
  10143,
  { staticNetwork: true },
);

async function ensureMonadNetwork(ethereum: ethers.Eip1193Provider) {
  const chainId = await ethereum.request({ method: "eth_chainId" });
  if (String(chainId).toLowerCase() === MONAD_CHAIN_ID_HEX) return;

  try {
    await ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: MONAD_CHAIN_ID_HEX }],
    });
  } catch (error: any) {
    if (error?.code !== 4902) throw error;

    await ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: MONAD_CHAIN_ID_HEX,
          chainName: "Monad Testnet",
          nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
          rpcUrls: [MONAD_RPC_URL],
          blockExplorerUrls: ["https://testnet.monadvision.com"],
        },
      ],
    });
  }
}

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
  const [connecting, setConnecting] = useState(false);
  const connectRequest = useRef<Promise<string | null> | null>(null);
  const stakeActionPending = useRef(false);

  const loadStats = async (userAddress: string) => {
    if (!window.ethereum) return;
    const provider = new ethers.BrowserProvider(window.ethereum);
    const contract = new ethers.Contract(
      CONTRACT_ADDRESS,
      CONTRACT_ABI,
      provider,
    );

    const data = await contract.getUserStats(userAddress);
    setStats({
      minutes: Number(data.totalMinutes),
      sessions: Number(data.totalSessions),
      xp: Number(data.xp),
    });
  };

  const connectWallet = async () => {
    if (connectRequest.current) return connectRequest.current;

    const ethereum = window.ethereum;
    if (!ethereum) {
      alert("Lütfen MetaMask eklentisini kurun!");
      return null;
    }

    setConnecting(true);
    const request = (async () => {
      const accounts = (await ethereum.request({
        method: "eth_requestAccounts",
      })) as string[];

      const selectedAccount = accounts[0] ?? null;
      setAccount(selectedAccount);

      if (selectedAccount) {
        void loadStats(selectedAccount).catch((error) =>
          console.warn("Monad istatistikleri alınamadı:", error),
        );
      }

      return selectedAccount;
    })();

    connectRequest.current = request;

    try {
      return await request;
    } finally {
      if (connectRequest.current === request) connectRequest.current = null;
      setConnecting(false);
    }
  };

  const getStakeContract = async () => {
    const ethereum = window.ethereum;
    if (!ethereum) throw new Error("MetaMask bulunamadı.");

    const expectedAccount = account ?? (await connectWallet());
    if (!expectedAccount) throw new Error("Önce MetaMask cüzdanınızı bağlayın.");

    await ensureMonadNetwork(ethereum);
    const provider = new ethers.BrowserProvider(ethereum);
    const signer = await provider.getSigner();
    const signerAddress = await signer.getAddress();

    if (signerAddress.toLowerCase() !== expectedAccount.toLowerCase()) {
      setAccount(signerAddress);
      throw new Error("MetaMask hesabı değişti. İşlemi tekrar başlatın.");
    }

    return new ethers.Contract(
      STAKE_FOCUS_ADDRESS,
      STAKE_FOCUS_ABI.flat(),
      signer,
    );
  };

  const joinRoom = async (
    roomId: string,
    stakeAmountMon: number,
    durationSeconds: number,
  ) => {
    if (stakeActionPending.current) return false;
    stakeActionPending.current = true;
    try {
      setLoading(true);
      const contract = await getStakeContract();
      const roomKey = ethers.id(roomId);
      const stakeWei = ethers.parseEther(String(stakeAmountMon));
      const transaction = await contract.joinRoom(
        roomKey,
        stakeWei,
        durationSeconds,
        { value: stakeWei },
      );
      await transaction.wait();
      return true;
    } catch (error) {
      console.error("Odaya stake ile katılım başarısız:", error);
      return false;
    } finally {
      stakeActionPending.current = false;
      setLoading(false);
    }
  };

  const hasJoinedRoom = async (roomId: string, userAddress: string) => {
    try {
      const contract = new ethers.Contract(
        STAKE_FOCUS_ADDRESS,
        STAKE_FOCUS_ABI.flat(),
        stakeReadProvider,
      );
      return Boolean(
        await contract.joined(ethers.id(roomId), ethers.getAddress(userAddress)),
      );
    } catch (error) {
      console.error("Zincir katılım durumu okunamadı:", error);
      return false;
    }
  };

  const forfeitRoom = async (roomId: string) => {
    if (stakeActionPending.current) return false;
    stakeActionPending.current = true;
    try {
      setLoading(true);
      const contract = await getStakeContract();
      const transaction = await contract.forfeitRoom(ethers.id(roomId));
      await transaction.wait();
      return true;
    } catch (error) {
      console.error("Odadan erken çıkış kaydedilemedi:", error);
      return false;
    } finally {
      stakeActionPending.current = false;
      setLoading(false);
    }
  };

  const claimPayout = async (roomId: string) => {
    if (stakeActionPending.current) return false;
    stakeActionPending.current = true;
    try {
      setLoading(true);
      const contract = await getStakeContract();
      const transaction = await contract.claimPayout(ethers.id(roomId));
      await transaction.wait();
      return true;
    } catch (error) {
      console.error("Oda ödülü alınamadı:", error);
      return false;
    } finally {
      stakeActionPending.current = false;
      setLoading(false);
    }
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

      const contract = new ethers.Contract(
        CONTRACT_ADDRESS,
        CONTRACT_ABI,
        signer,
      );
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
    connecting,
    connectWallet,
    loadStats,
    saveSession,
    joinRoom,
    hasJoinedRoom,
    forfeitRoom,
    claimPayout,
  };
}
