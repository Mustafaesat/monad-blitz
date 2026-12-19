import { useCallback, useEffect, useRef, useState } from "react";
import { ethers } from "ethers";
import {
  CONTRACT_ADDRESS,
  CONTRACT_ABI,
  STAKE_FOCUS_ADDRESS,
  STAKE_FOCUS_ABI,
} from "./contract";

type MetaMaskProvider = ethers.Eip1193Provider & {
  isMetaMask?: boolean;
  providers?: MetaMaskProvider[];
  on?: (event: string, listener: (value: unknown) => void) => void;
  removeListener?: (event: string, listener: (value: unknown) => void) => void;
};

declare global {
  interface Window {
    ethereum?: MetaMaskProvider;
  }
}

export type MonadStats = {
  minutes: number;
  sessions: number;
  xp: number;
};

type LoadStatus = "idle" | "loading" | "success" | "error";

const MONAD_CHAIN_ID = 10143;
const MONAD_CHAIN_ID_HEX = "0x279f";
const RPC_URLS = [
  "https://testnet-rpc.monad.xyz",
  "https://rpc.ankr.com/monad_testnet",
];
const ZERO_STATS: MonadStats = { minutes: 0, sessions: 0, xp: 0 };
const GET_USER_STATS_SELECTOR = ethers.id("getUserStats(address)").slice(2, 10);

const readProviders = RPC_URLS.map((url) => {
  const request = new ethers.FetchRequest(url);
  request.setThrottleParams({ maxAttempts: 1 });

  return new ethers.JsonRpcProvider(request, MONAD_CHAIN_ID, {
    staticNetwork: true,
    batchMaxCount: 1,
  });
});

const validatedContractProviders = new WeakSet<ethers.JsonRpcProvider>();
const balanceRequests = new Map<string, Promise<string>>();
const statsRequests = new Map<string, Promise<MonadStats>>();
const restoreRequests = new WeakMap<MetaMaskProvider, Promise<string[]>>();

function getMetaMaskProvider() {
  const injectedProvider = window.ethereum;
  if (injectedProvider?.isMetaMask) return injectedProvider;
  return injectedProvider?.providers?.find((provider) => provider.isMetaMask);
}

function getErrorCode(error: unknown): number | string | undefined {
  if (!error || typeof error !== "object") return undefined;

  const candidate = error as {
    code?: number | string;
    error?: unknown;
    info?: { error?: unknown };
  };

  return (
    candidate.code ??
    getErrorCode(candidate.error) ??
    getErrorCode(candidate.info?.error)
  );
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error ?? "");
}

function isRateLimitError(error: unknown) {
  const code = getErrorCode(error);
  const message = getErrorMessage(error).toLowerCase();
  return (
    code === 429 ||
    code === -32005 ||
    message.includes("429") ||
    message.includes("too many requests") ||
    message.includes("rate limit") ||
    message.includes("maximum retry limit")
  );
}

function isContractResponseError(error: unknown) {
  const code = getErrorCode(error);
  return code === "BAD_DATA" || code === "CALL_EXCEPTION";
}

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

async function readWithFallback<T>(
  read: (provider: ethers.JsonRpcProvider) => Promise<T>,
) {
  let lastError: unknown;

  for (const provider of readProviders) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await read(provider);
      } catch (error) {
        lastError = error;

        if (isContractResponseError(error)) throw error;

        if (attempt === 0 && isRateLimitError(error)) {
          await wait(600);
          continue;
        }

        break;
      }
    }
  }

  throw lastError ?? new Error("Monad Testnet RPC bağlantısı kurulamadı.");
}

async function validateContract(provider: ethers.JsonRpcProvider) {
  if (validatedContractProviders.has(provider)) return;

  const chainId = await provider.send("eth_chainId", []);
  if (BigInt(chainId) !== BigInt(MONAD_CHAIN_ID)) {
    throw new Error("RPC, Monad Testnet ağına bağlı değil.");
  }

  const code = await provider.getCode(CONTRACT_ADDRESS);
  if (code === "0x") {
    throw new Error("Monad Testnet üzerinde kontrat bytecode'u bulunamadı.");
  }

  if (!code.toLowerCase().includes(GET_USER_STATS_SELECTOR)) {
    throw new Error("Kontrat bytecode'u getUserStats ABI'siyle uyumlu değil.");
  }

  validatedContractProviders.add(provider);
}

function fetchBalance(userAddress: string) {
  const address = ethers.getAddress(userAddress);
  const key = address.toLowerCase();
  const existing = balanceRequests.get(key);
  if (existing) return existing;

  const request = readWithFallback((provider) => provider.getBalance(address))
    .then((balance) => Number(ethers.formatEther(balance)).toFixed(4))
    .finally(() => {
      if (balanceRequests.get(key) === request) balanceRequests.delete(key);
    });

  balanceRequests.set(key, request);
  return request;
}

function fetchStats(userAddress: string) {
  const address = ethers.getAddress(userAddress);
  const key = address.toLowerCase();
  const existing = statsRequests.get(key);
  if (existing) return existing;

  const request = readWithFallback(async (provider) => {
    await validateContract(provider);

    const contract = new ethers.Contract(
      CONTRACT_ADDRESS,
      CONTRACT_ABI,
      provider,
    );
    const result = await contract.getUserStats(address);
    const values = [result[0], result[1], result[2]];

    if (values.some((value) => typeof value !== "bigint")) {
      throw new Error("getUserStats beklenen üç uint256 değerini döndürmedi.");
    }

    return {
      minutes: Number(values[0]),
      sessions: Number(values[1]),
      xp: Number(values[2]),
    };
  }).finally(() => {
    if (statsRequests.get(key) === request) statsRequests.delete(key);
  });

  statsRequests.set(key, request);
  return request;
}

async function getAuthorizedAccounts(provider: MetaMaskProvider) {
  const existing = restoreRequests.get(provider);
  if (existing) return existing;

  const request = provider
    .request({ method: "eth_accounts" })
    .then((accounts) =>
      Array.isArray(accounts)
        ? accounts.filter(
            (account): account is string => typeof account === "string",
          )
        : [],
    )
    .finally(() => {
      if (restoreRequests.get(provider) === request) {
        restoreRequests.delete(provider);
      }
    });

  restoreRequests.set(provider, request);
  return request;
}

async function ensureMonadNetwork(provider: MetaMaskProvider) {
  const chainId = await provider.request({ method: "eth_chainId" });
  if (String(chainId).toLowerCase() === MONAD_CHAIN_ID_HEX) return;

  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: MONAD_CHAIN_ID_HEX }],
    });
  } catch (error) {
    if (getErrorCode(error) !== 4902) throw error;

    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: MONAD_CHAIN_ID_HEX,
          chainName: "Monad Testnet",
          nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
          rpcUrls: RPC_URLS,
          blockExplorerUrls: ["https://testnet.monadvision.com"],
        },
      ],
    });

    const addedChainId = await provider.request({ method: "eth_chainId" });
    if (String(addedChainId).toLowerCase() !== MONAD_CHAIN_ID_HEX) {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: MONAD_CHAIN_ID_HEX }],
      });
    }
  }
}

function walletErrorMessage(error: unknown) {
  const code = getErrorCode(error);
  const message = getErrorMessage(error);

  if (code === 4001) return "MetaMask isteği kullanıcı tarafından reddedildi.";
  if (code === -32002) {
    return "MetaMask'ta bekleyen isteği açıp tamamlayın; yeni istek gönderilmedi.";
  }
  if (isRateLimitError(error)) {
    return "MetaMask istek sınırına ulaştı. Kısa süre sonra tekrar deneyin.";
  }
  if (
    message.startsWith("MetaMask") ||
    message.startsWith("Önce") ||
    message.startsWith("Monad")
  ) {
    return message;
  }

  return "MetaMask bağlantısı başarısız oldu.";
}

export function useMonadFocus() {
  const [account, setAccount] = useState<string | null>(null);
  const [stats, setStats] = useState<MonadStats>(ZERO_STATS);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [realBalance, setRealBalance] = useState<string | null>(null);
  const [balanceStatus, setBalanceStatus] = useState<LoadStatus>("idle");
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(false);

  // Oda adını kontratın beklediği bytes32 roomKey formatına çevirir
  const getRoomKey = (roomId: string) => ethers.id(roomId);

  const accountRef = useRef<string | null>(null);
  const statsRequestId = useRef(0);
  const balanceRequestId = useRef(0);
  const connectRequest = useRef<Promise<string | null> | null>(null);

  const loadStats = useCallback(async (userAddress: string) => {
    const address = ethers.getAddress(userAddress);
    const requestId = ++statsRequestId.current;
    setStatsLoading(true);
    setStatsError(null);

    try {
      const nextStats = await fetchStats(address);
      if (
        statsRequestId.current === requestId &&
        accountRef.current?.toLowerCase() === address.toLowerCase()
      ) {
        setStats(nextStats);
      }
      return nextStats;
    } catch (error) {
      if (
        statsRequestId.current === requestId &&
        accountRef.current?.toLowerCase() === address.toLowerCase()
      ) {
        setStatsError("Zincir istatistikleri alınamadı.");
      }
      throw error;
    } finally {
      if (statsRequestId.current === requestId) setStatsLoading(false);
    }
  }, []);

  const refreshBalance = useCallback(async (userAddress: string) => {
    const address = ethers.getAddress(userAddress);
    const requestId = ++balanceRequestId.current;
    setBalanceStatus("loading");
    setBalanceError(null);

    try {
      const balance = await fetchBalance(address);
      if (
        balanceRequestId.current === requestId &&
        accountRef.current?.toLowerCase() === address.toLowerCase()
      ) {
        setRealBalance(balance);
        setBalanceStatus("success");
      }
      return balance;
    } catch (error) {
      if (
        balanceRequestId.current === requestId &&
        accountRef.current?.toLowerCase() === address.toLowerCase()
      ) {
        setRealBalance(null);
        setBalanceStatus("error");
        setBalanceError("Monad Testnet bakiyesi RPC üzerinden alınamadı.");
      }
      throw error;
    }
  }, []);

  const applyAccount = useCallback(
    (nextAccount: string | null) => {
      let address: string | null = null;
      try {
        address = nextAccount ? ethers.getAddress(nextAccount) : null;
      } catch {
        address = null;
      }

      accountRef.current = address;
      statsRequestId.current += 1;
      balanceRequestId.current += 1;
      setAccount(address);
      setStats(ZERO_STATS);
      setStatsLoading(false);
      setStatsError(null);
      setRealBalance(null);
      setBalanceStatus(address ? "loading" : "idle");
      setBalanceError(null);

      if (!address) return;

      void loadStats(address).catch((error) =>
        console.warn("Monad istatistikleri alınamadı:", error),
      );
      void refreshBalance(address).catch((error) =>
        console.warn("Monad bakiyesi alınamadı:", error),
      );
    },
    [loadStats, refreshBalance],
  );

  useEffect(() => {
    const ethereum = getMetaMaskProvider();
    if (!ethereum) return;

    let cancelled = false;

    void getAuthorizedAccounts(ethereum)
      .then((accounts) => {
        if (!cancelled) applyAccount(accounts[0] ?? null);
      })
      .catch((error) =>
        console.warn("MetaMask hesabı geri yüklenemedi:", error),
      );

    const handleAccountsChanged = (accounts: unknown) => {
      if (connectRequest.current) return;
      const nextAccount =
        Array.isArray(accounts) && typeof accounts[0] === "string"
          ? accounts[0]
          : null;
      applyAccount(nextAccount);
    };

    const handleChainChanged = () => {
      if (!connectRequest.current && accountRef.current) {
        applyAccount(accountRef.current);
      }
    };

    ethereum.on?.("accountsChanged", handleAccountsChanged);
    ethereum.on?.("chainChanged", handleChainChanged);

    return () => {
      cancelled = true;
      ethereum.removeListener?.("accountsChanged", handleAccountsChanged);
      ethereum.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [applyAccount]);

  const connectWallet = useCallback(async () => {
    if (connectRequest.current) return connectRequest.current;

    const ethereum = getMetaMaskProvider();
    if (!ethereum) {
      throw new Error(
        "MetaMask bulunamadı. Lütfen eklentiyi kurup tekrar deneyin.",
      );
    }

    setConnecting(true);
    const pendingRequest = (async () => {
      const accounts = await ethereum.request({
        method: "eth_requestAccounts",
      });
      const selectedAccount =
        Array.isArray(accounts) && typeof accounts[0] === "string"
          ? accounts[0]
          : null;

      if (!selectedAccount) {
        throw new Error("MetaMask kullanılabilir bir hesap döndürmedi.");
      }

      await ensureMonadNetwork(ethereum);
      const address = ethers.getAddress(selectedAccount);
      applyAccount(address);
      return address;
    })();

    connectRequest.current = pendingRequest;

    try {
      return await pendingRequest;
    } catch (error) {
      throw new Error(walletErrorMessage(error));
    } finally {
      if (connectRequest.current === pendingRequest)
        connectRequest.current = null;
      setConnecting(false);
    }
  }, [applyAccount]);

  // Oda işlemlerinde MetaMask hesabını ve Monad Testnet ağını kontrol et.
  const getWriteContract = async () => {
    const ethereum = getMetaMaskProvider();
    if (!ethereum) {
      alert("Lütfen MetaMask eklentisini kurun!");
      throw new Error("MetaMask yüklü değil");
    }

    const expected = accountRef.current ?? (await connectWallet());
    if (!expected) throw new Error("Önce MetaMask cüzdanınızı bağlayın.");
    await ensureMonadNetwork(ethereum);
    const provider = new ethers.BrowserProvider(ethereum);
    const signer = await provider.getSigner();
    const targetAddress = await signer.getAddress();

    if (
      expected.toLowerCase() !== targetAddress.toLowerCase() ||
      accountRef.current?.toLowerCase() !== targetAddress.toLowerCase()
    ) {
      applyAccount(targetAddress);
      throw new Error("MetaMask hesabı değişti. İşlemi tekrar başlatın.");
    }

    const contract = new ethers.Contract(
      STAKE_FOCUS_ADDRESS,
      STAKE_FOCUS_ABI.flat(),
      signer,
    );
    return { contract, targetAddress };
  };

  const saveSession = useCallback(
    async (minutesFocused: number) => {
      const ethereum = getMetaMaskProvider();
      if (!ethereum) {
        alert("Lütfen MetaMask eklentisini kurun!");
        return;
      }

      try {
        setLoading(true);

        if (!accountRef.current) {
          throw new Error("Önce MetaMask cüzdanınızı bağlayın.");
        }

        await ensureMonadNetwork(ethereum);
        const provider = new ethers.BrowserProvider(ethereum);
        const signer = await provider.getSigner();
        const targetAddress = await signer.getAddress();

        if (accountRef.current.toLowerCase() !== targetAddress.toLowerCase()) {
          applyAccount(targetAddress);
          throw new Error("MetaMask hesabı değişti. İşlemi tekrar başlatın.");
        }

        const contract = new ethers.Contract(
          CONTRACT_ADDRESS,
          CONTRACT_ABI,
          signer,
        );
        const transaction = await contract.completeSession(minutesFocused);
        await transaction.wait();

        await Promise.allSettled([
          loadStats(targetAddress),
          refreshBalance(targetAddress),
        ]);

        alert("Tebrikler! Çalışma seansın Monad zincirine kaydedildi.");
      } catch (error) {
        console.error("Monad işlem hatası:", error);
        alert(walletErrorMessage(error));
      } finally {
        setLoading(false);
      }
    },
    [applyAccount, loadStats, refreshBalance],
  );

  // Gerçek MON stake ederek odaya katılma / oda havuzu açma
  const joinRoom = async (
    roomId: string,
    stakeAmountMon: string,
    durationSeconds: number,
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
    statsLoading,
    statsError,
    realBalance,
    balanceStatus,
    balanceError,
    connecting,
    loading,
    connectWallet,
    loadStats,
    refreshBalance,
    saveSession,
    joinRoom,
    recordCheckIn,
    forfeitRoom,
    claimPayout,
  };
}
