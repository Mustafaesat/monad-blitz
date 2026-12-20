import React, {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
} from "react";
import "./App.css";
import { useMonadFocus } from "./useMonadFocus";
import { supabase } from "./supabase";

const CATEGORIES = [
  { id: "All", label: "All" },
  { id: "Study", label: "Study" },
  { id: "Coding", label: "Coding" },
  { id: "Fitness", label: "Fitness" },
  { id: "Art", label: "Art" },
  { id: "Music", label: "Music" },
  { id: "Reading", label: "Reading" },
  { id: "Custom Hobby", label: "Custom Hobby" },
];

const MON_TO_USD = 0.04;
const CHECKIN_PROMPT_DURATION_SEC = 120;

type Participant = {
  id: string;
  name: string;
  initials: string;
  streak: number;
  status: "Active" | "Forfeited";
  color: string;
};

type TxItem = {
  id: string;
  type: "reward" | "stake" | "deposit" | "withdraw";
  title: string;
  meta: string;
  amountText: string;
  positive: boolean;
};

type Room = {
  id: number;
  category: string;
  badge: string;
  verificationLabel: string;
  durationText: string;
  hostAddress: string;
  spotsLeft: string | null;
  title: string;
  description: string;
  timeLeft: string;
  secondsLeft: number;
  totalSeconds: number;
  progress: number;
  entryUsd: number;
  entryMon: number;
  poolUsd: number;
  focusersCount: number;
  maxFocusers: number;
  extraUsers: number;
  createdAt: number;
};

function formatSeconds(total: number) {
  const safe = Math.max(0, total);
  const h = String(Math.floor(safe / 3600)).padStart(2, "0");
  const m = String(Math.floor((safe % 3600) / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function formatCheckinWindow(total: number) {
  const safe = Math.max(0, total);
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function formatShortAddress(addr: string) {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatMon(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(3);
}

function getInitialsFromName(name: string) {
  const clean = name.replace(/[^a-zA-Z0-9_]/g, "").trim();
  if (!clean) return "?";
  const parts = clean.split("_").filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function isValidUsername(name: string) {
  return /^[a-zA-Z0-9_]{3,16}$/.test(name);
}

function getRequiredChecksForDuration(totalSeconds: number) {
  const hours = totalSeconds / 3600;
  if (hours >= 2.5) return 4;
  if (hours >= 1.25) return 3;
  if (hours >= 0.75) return 2;
  return 1;
}

function generateRandomTriggerSeconds(secondsLeft: number, checkCount: number) {
  if (checkCount <= 0 || secondsLeft <= 10) return [];
  const margin = Math.min(180, Math.floor(secondsLeft * 0.08));
  const minVal = Math.max(CHECKIN_PROMPT_DURATION_SEC + 5, margin);
  const maxVal = Math.max(minVal + 5, secondsLeft - margin);

  const triggers: number[] = [];
  const minGap = Math.max(20, Math.floor((maxVal - minVal) / (checkCount * 2)));

  for (let i = 0; i < checkCount; i++) {
    let candidate = 0;
    let attempts = 0;
    do {
      candidate = Math.floor(Math.random() * (maxVal - minVal + 1)) + minVal;
      attempts++;
    } while (
      attempts < 30 &&
      triggers.some((t) => Math.abs(t - candidate) < minGap)
    );
    triggers.push(candidate);
  }

  return triggers.sort((a, b) => b - a);
}

let supabaseSessionRequest: Promise<void> | null = null;

async function ensureSupabaseSession() {
  if (supabaseSessionRequest) return supabaseSessionRequest;

  const request = (async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (data.session) return;

    const { error: signInError } = await supabase.auth.signInAnonymously();
    if (signInError) throw signInError;
  })();

  supabaseSessionRequest = request;
  try {
    await request;
  } finally {
    if (supabaseSessionRequest === request) supabaseSessionRequest = null;
  }
}

export function App() {
  const {
    account,
    stats: chainStats,
    loading: chainLoading,
    connecting: walletConnecting,
    connectWallet,
    saveSession,
    joinRoom,
    hasJoinedRoom,
    forfeitRoom,
    claimPayout,
  } = useMonadFocus();

  const [rooms, setRooms] = useState<Room[]>([]);
  useEffect(() => {
    let cancelled = false;
    let requestId = 0;

    const fetchRooms = async () => {
      const currentRequest = ++requestId;

      const { data, error } = await supabase
        .from("rooms")
        .select("*")
        .order("created_at", { ascending: false });

      if (cancelled || currentRequest !== requestId) return;

      if (error) {
        console.error("Odalar alınamadı:", error);
        return;
      }

      if (data) {
        setRooms((previousRooms) =>
          data.map((room: any): Room => {
            const previous = previousRooms.find((r) => r.id === room.id);
            const secondsLeft = previous?.secondsLeft ?? room.total_seconds;

            return {
              id: room.id,
              title: room.title,
              category: room.category,
              badge: room.badge,
              verificationLabel: room.verification_label,
              durationText: room.duration_text,
              hostAddress: room.host_address,
              description: room.description,
              totalSeconds: room.total_seconds,
              secondsLeft,
              timeLeft: formatSeconds(secondsLeft),
              progress: previous?.progress ?? 0,
              entryMon: Number(room.entry_mon),
              entryUsd: Number(room.entry_usd),
              poolUsd: Number(room.pool_usd),
              focusersCount: room.focusers_count,
              maxFocusers: room.max_focusers,
              spotsLeft: null,
              extraUsers: 0,
              createdAt: new Date(room.created_at).getTime(),
            };
          }),
        );
      }
    };

    void fetchRooms();

    const channel = supabase
      .channel("rooms-live")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rooms",
        },
        () => void fetchRooms(),
      )
      .subscribe((status: string) => {
        if (status === "SUBSCRIBED") {
          void fetchRooms();
        }
      });

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, []);

  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [sortBy, setSortBy] = useState<"ending" | "pool" | "newest">("ending");

  const [balanceMon, setBalanceMon] = useState(0);
  const [transactions, setTransactions] = useState<TxItem[]>([]);
  const [isWalletOpen, setIsWalletOpen] = useState(false);
  const [walletTab, setWalletTab] = useState<"deposit" | "withdraw">("deposit");
  const [walletAmount, setWalletAmount] = useState<number>(100);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Auth & Username states
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authStep, setAuthStep] = useState<"wallet" | "username">("wallet");
  const [demoAddress, setDemoAddress] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [usernameInput, setUsernameInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeRoomId, setActiveRoomId] = useState<number | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const participantChannelRef = useRef<ReturnType<
    typeof supabase.channel
  > | null>(null);
  const [checksDone, setChecksDone] = useState(0);
  const [requiredChecks, setRequiredChecks] = useState(4);
  const [missedChecks, setMissedChecks] = useState(0);
  const [scheduledTriggers, setScheduledTriggers] = useState<number[]>([]);
  const [isCheckinPromptOpen, setIsCheckinPromptOpen] = useState(false);
  const [checkinWindowSec, setCheckinWindowSec] = useState(
    CHECKIN_PROMPT_DURATION_SEC,
  );
  const [userForfeited, setUserForfeited] = useState(false);
  const [rewardClaimed, setRewardClaimed] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [roomName, setRoomName] = useState("");
  const [roomCategory, setRoomCategory] = useState("Coding");
  const [durationMin, setDurationMin] = useState<30 | 60 | 180>(60);
  const [stakeMon, setStakeMon] = useState<number>(10);
  const [verification, setVerification] = useState<"checkin" | "peer">(
    "checkin",
  );

  const activeAddress = account || demoAddress;
  const displayAddress = activeAddress
    ? formatShortAddress(activeAddress)
    : "0x0000...0000";

  // Gerçek toplam ödül havuzu (Supabase odalarının toplamı)
  const totalLivePrizePool = useMemo(
    () => rooms.reduce((sum, r) => sum + (Number(r.poolUsd) || 0), 0),
    [rooms],
  );

  // MetaMask gerçek bakiyesini çekme (rate limit korumalı)
  const fetchWalletBalance = useCallback(async (address?: string, retryCount = 0) => {
    const ethereum = (window as any).ethereum;
    if (!ethereum) return;

    try {
      let targetAddress = address;

      if (!targetAddress) {
        const accounts: string[] = await ethereum.request({
          method: "eth_accounts",
        });
        targetAddress = accounts?.[0];
      }

      if (!targetAddress) return;

      const hexBalance: string = await ethereum.request({
        method: "eth_getBalance",
        params: [targetAddress, "latest"],
      });

      const wei = BigInt(hexBalance);
      const mon = Number(wei) / 1e18;
      setBalanceMon(Number(mon.toFixed(4)));
    } catch (err: any) {
      if (err?.code === -32005 && retryCount < 2) {
        setTimeout(
          () => void fetchWalletBalance(address, retryCount + 1),
          3000,
        );
        return;
      }
      console.error("MetaMask bakiyesi alınamadı:", err);
    }
  }, []);

  useEffect(() => {
    void fetchWalletBalance(account ?? undefined);

    const ethereum = (window as any).ethereum;
    if (!ethereum?.on) return;

    const handleAccountsOrChainChanged = () => {
      void fetchWalletBalance();
    };

    ethereum.on("accountsChanged", handleAccountsOrChainChanged);
    ethereum.on("chainChanged", handleAccountsOrChainChanged);

    return () => {
      ethereum.removeListener?.(
        "accountsChanged",
        handleAccountsOrChainChanged,
      );
      ethereum.removeListener?.("chainChanged", handleAccountsOrChainChanged);
    };
  }, [account, fetchWalletBalance]);

  // Seçili odadaki katılımcıları Supabase Realtime Presence ile canlı tut.
  useEffect(() => {
    const presenceKey = activeAddress?.toLowerCase();
    if (!activeRoomId || !presenceKey) {
      setParticipants([]);
      return;
    }

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const startParticipantsSync = async () => {
      try {
        await ensureSupabaseSession();
      } catch (error) {
        console.error("Katılımcı oturumu açılamadı:", error);
        return;
      }

      if (cancelled) return;
      channel = supabase
        .channel(`room-presence-${activeRoomId}`, {
          config: { presence: { key: presenceKey } },
        })
        .on(
          "presence",
          { event: "sync" },
          () => {
            if (!channel || cancelled) return;

            const presenceState = channel.presenceState();
            const uniqueParticipants = new Map<string, Participant>();

            for (const presences of Object.values(presenceState)) {
              for (const presence of presences as Array<
                Participant & { presence_ref?: string }
              >) {
                if (presence.id) uniqueParticipants.set(presence.id, presence);
              }
            }

            setParticipants([...uniqueParticipants.values()]);
          },
        )
        .subscribe(async (status) => {
          if (status !== "SUBSCRIBED" || !channel || cancelled) return;

          participantChannelRef.current = channel;
          await channel.track({
            id: presenceKey,
            name: username ? `@${username}` : formatShortAddress(presenceKey),
            initials: username ? getInitialsFromName(username) : "YO",
            streak: 1,
            status: "Active",
            color: "#a3e635",
          } satisfies Participant);
        });
    };

    void startParticipantsSync();

    return () => {
      cancelled = true;
      if (participantChannelRef.current === channel) {
        participantChannelRef.current = null;
      }
      if (channel) {
        void channel.untrack();
        void supabase.removeChannel(channel);
      }
    };
  }, [activeRoomId, activeAddress, username]);

  // Sayfa yenilendiğinde kayıtlı takma adı ve demo cüzdanı geri yükle
  useEffect(() => {
    const savedDemo = localStorage.getItem("sf_demo_address");
    const savedAddress = account || savedDemo;
    if (savedDemo && !account) setDemoAddress(savedDemo);

    if (savedAddress) {
      const savedName = localStorage.getItem(
        `sf_username_${savedAddress.toLowerCase()}`,
      );
      if (savedName) setUsername(savedName);
    }
  }, [account]);

  // MetaMask bağlandığında takma adı yoksa otomatik 2. adıma geç
  useEffect(() => {
    if (!isAuthOpen) return;
    if (account && authStep === "wallet") {
      const savedName = localStorage.getItem(
        `sf_username_${account.toLowerCase()}`,
      );
      if (savedName) {
        setUsername(savedName);
      } else {
        setAuthStep("username");
      }
    }
  }, [account, isAuthOpen, authStep]);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? null,
    [rooms, activeRoomId],
  );

  useEffect(() => {
    if (!activeRoomId) return;

    const interval = setInterval(() => {
      setRooms((prev) =>
        prev.map((r) => {
          if (r.id !== activeRoomId) return r;
          const nextSec = Math.max(0, r.secondsLeft - 1);
          const nextProg = Math.min(
            100,
            Math.round(((r.totalSeconds - nextSec) / r.totalSeconds) * 100),
          );

          if (!userForfeited && !isCheckinPromptOpen) {
            const hitTrigger = scheduledTriggers.find((t) => nextSec <= t);
            if (hitTrigger !== undefined) {
              setScheduledTriggers((curr) =>
                curr.filter((t) => t !== hitTrigger),
              );
              setIsCheckinPromptOpen(true);
              setCheckinWindowSec(CHECKIN_PROMPT_DURATION_SEC);
            }
          }

          return {
            ...r,
            secondsLeft: nextSec,
            timeLeft: formatSeconds(nextSec),
            progress: nextProg,
          };
        }),
      );

      if (userForfeited) return;

      if (isCheckinPromptOpen) {
        setCheckinWindowSec((prev) => {
          if (prev > 1) return prev - 1;
          setIsCheckinPromptOpen(false);
          setMissedChecks((m) => {
            const nextMissed = m + 1;
            if (nextMissed >= 2) {
              void handleForfeitLeave();
            }
            return nextMissed;
          });
          return CHECKIN_PROMPT_DURATION_SEC;
        });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [activeRoomId, isCheckinPromptOpen, scheduledTriggers, userForfeited]);

  const scrollToRooms = () => {
    const el = document.getElementById("live-rooms");
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  const openAuthModal = () => {
    setAuthError(null);
    if (activeAddress && !username) {
      setAuthStep("username");
    } else {
      setAuthStep("wallet");
    }
    setIsAuthOpen(true);
  };

  const handleMetaMaskConnect = async () => {
    setAuthError(null);
    try {
      const selectedAccount = await connectWallet();
      if (!selectedAccount) {
        setAuthError("MetaMask kullanılabilir bir hesap döndürmedi.");
        return;
      }

      const savedName = localStorage.getItem(
        `sf_username_${selectedAccount.toLowerCase()}`,
      );
      setUsernameInput(savedName ?? "");
      if (savedName) setUsername(savedName);
      setAuthStep("username");
    } catch (error: any) {
      console.error("MetaMask bağlantı hatası:", error);
      if (error?.code === 4001) {
        setAuthError("MetaMask bağlantı isteği reddedildi.");
      } else if (error?.code === -32002) {
        setAuthError("MetaMask'ta bekleyen bağlantı isteğini tamamlayın.");
      } else {
        setAuthError("MetaMask bağlantısı başarısız oldu.");
      }
    }
  };

  const handleDemoWallet = () => {
    const randomHex = Array.from({ length: 4 }, () =>
      Math.floor(Math.random() * 16).toString(16),
    ).join("");
    const mockAddr = `0x0bb4${randomHex}0000000000000000000000004b88`;
    setDemoAddress(mockAddr);
    localStorage.setItem("sf_demo_address", mockAddr);
    setAuthError(null);
    setAuthStep("username");
  };

  const handleSaveUsername = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = usernameInput.trim();
    if (!isValidUsername(cleaned)) {
      setAuthError("3-16 karakter arası harf, sayı veya alt çizgi kullanın.");
      return;
    }
    if (activeAddress) {
      localStorage.setItem(
        `sf_username_${activeAddress.toLowerCase()}`,
        cleaned,
      );
    }
    setUsername(cleaned);
    setAuthError(null);
    setIsAuthOpen(false);
  };

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rooms.filter((room) => {
      const matchesCat =
        selectedCategory === "All" || room.category === selectedCategory;
      const matchesSearch =
        !q ||
        room.title.toLowerCase().includes(q) ||
        room.category.toLowerCase().includes(q) ||
        room.description.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });

    if (sortBy === "pool")
      return [...list].sort((a, b) => b.poolUsd - a.poolUsd);
    if (sortBy === "newest")
      return [...list].sort((a, b) => b.createdAt - a.createdAt);
    return [...list].sort((a, b) => a.secondsLeft - b.secondsLeft);
  }, [rooms, selectedCategory, search, sortBy]);

  const handleWalletConfirm = () => {
    const amt = Math.max(0, Math.floor(walletAmount));
    if (amt <= 0) return;

    if (walletTab === "deposit") {
      setBalanceMon((prev) => prev + amt);
      setTransactions((prev) => [
        {
          id: `tx-${Date.now()}`,
          type: "deposit",
          title: "Deposit completed",
          meta: `Monad Testnet · ${displayAddress} · just now`,
          amountText: `+${amt} MON`,
          positive: true,
        },
        ...prev.slice(0, 4),
      ]);
    } else {
      if (amt > balanceMon) return;
      setBalanceMon((prev) => prev - amt);
      setTransactions((prev) => [
        {
          id: `tx-${Date.now()}`,
          type: "withdraw",
          title: "Withdrawal sent",
          meta: `Settled to ${displayAddress} · just now`,
          amountText: `-${amt} MON`,
          positive: false,
        },
        ...prev.slice(0, 4),
      ]);
    }
    setIsWalletOpen(false);
  };

  const handleJoinStake = async (room: Room) => {
    if (room.secondsLeft <= 0 || room.focusersCount >= room.maxFocusers) return;

    if (!activeAddress) {
      setAuthError("Önce bir cüzdan bağlamalısın.");
      setAuthStep("wallet");
      setIsAuthOpen(true);
      return;
    }

    if (!account && balanceMon < room.entryMon) {
      alert("Demo bakiyen bu odaya katılmak için yetersiz.");
      return;
    }

    try {
      await ensureSupabaseSession();
    } catch (error) {
      console.error("Katılımcı oturumu açılamadı:", error);
      alert("Katılımcı oturumu açılamadı. Lütfen tekrar deneyin.");
      return;
    }

    const userAddress = activeAddress.toLowerCase();
    const initials = username ? getInitialsFromName(username) : "YO";
    const alreadyStaked = account
      ? await hasJoinedRoom(String(room.id), account)
      : false;
    let stakePlacedNow = false;

    if (!alreadyStaked && account) {
      const stakeConfirmed = await joinRoom(
        String(room.id),
        room.entryMon,
        Math.max(1, room.secondsLeft),
      );
      if (!stakeConfirmed) {
        alert("Stake işlemi onaylanmadığı için odaya katılım tamamlanmadı.");
        return;
      }
      stakePlacedNow = true;
    }

    if (!alreadyStaked) {
      const nextCount = room.focusersCount + 1;
      const nextPoolUsd = room.poolUsd + room.entryUsd;
      const { error: roomUpdateError } = await supabase
        .from("rooms")
        .update({
          focusers_count: nextCount,
          pool_usd: nextPoolUsd,
        })
        .eq("id", room.id);

      if (roomUpdateError) {
        console.error("Oda sayacı güncellenemedi:", roomUpdateError);
      }

      setRooms((currentRooms) =>
        currentRooms.map((currentRoom) =>
          currentRoom.id === room.id
            ? {
                ...currentRoom,
                focusersCount: nextCount,
                poolUsd: nextPoolUsd,
              }
            : currentRoom,
        ),
      );

      setParticipants((currentParticipants) => [
        ...currentParticipants.filter(
          (participant) => participant.id.toLowerCase() !== userAddress,
        ),
        {
          id: userAddress,
          name: username ? `@${username}` : formatShortAddress(activeAddress),
          initials,
          streak: 1,
          status: "Active",
          color: "#a3e635",
        },
      ]);
    }

    if (stakePlacedNow || !account) {
      setBalanceMon((currentBalance) =>
        Math.max(0, currentBalance - room.entryMon),
      );
      if (account) void fetchWalletBalance(account);

      setTransactions((currentTransactions) => [
        {
          id: `tx-${Date.now()}`,
          type: "stake",
          title: "Stake joined",
          meta: `${room.title} · just now`,
          amountText: `-${room.entryMon} MON`,
          positive: false,
        },
        ...currentTransactions.slice(0, 4),
      ]);
    }

    const checksNeeded = getRequiredChecksForDuration(room.totalSeconds);
    const triggers = generateRandomTriggerSeconds(
      room.secondsLeft,
      checksNeeded,
    );

    setChecksDone(0);
    setRequiredChecks(checksNeeded);
    setMissedChecks(0);
    setScheduledTriggers(triggers);
    setIsCheckinPromptOpen(false);
    setCheckinWindowSec(CHECKIN_PROMPT_DURATION_SEC);
    setUserForfeited(false);
    setRewardClaimed(false);
    setActiveRoomId(room.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleForfeitLeave = async () => {
    if (!activeRoom || userForfeited) return;
    if (!activeAddress) return;

    if (account) {
      const forfeitConfirmed = await forfeitRoom(String(activeRoom.id));
      if (!forfeitConfirmed) {
        alert("Erken çıkış işlemi onaylanmadı.");
        return;
      }
    }

    const userAddress = activeAddress.toLowerCase();

    setUserForfeited(true);
    setIsCheckinPromptOpen(false);

    try {
      await ensureSupabaseSession();
    } catch (error) {
      console.error("Katılımcı oturumu açılamadı:", error);
    }

    const { error: roomUpdateError } = await supabase
      .from("rooms")
      .update({ focusers_count: Math.max(0, activeRoom.focusersCount - 1) })
      .eq("id", activeRoom.id);

    if (roomUpdateError) {
      console.error("Forfeit oda sayacına yazılamadı:", roomUpdateError);
    }

    await participantChannelRef.current?.track({
      id: userAddress,
      name: username ? `@${username}` : formatShortAddress(activeAddress),
      initials: username ? getInitialsFromName(username) : "YO",
      streak: 1,
      status: "Forfeited",
      color: "#a3e635",
    } satisfies Participant);

    setParticipants((currentParticipants) =>
      currentParticipants.map((participant) =>
        participant.id.toLowerCase() === userAddress
          ? { ...participant, status: "Forfeited" }
          : participant,
      ),
    );
    setRooms((currentRooms) =>
      currentRooms.map((room) =>
        room.id === activeRoom.id
          ? { ...room, focusersCount: Math.max(0, room.focusersCount - 1) }
          : room,
      ),
    );
    if (account) void fetchWalletBalance(account);
  };

  const handleClaimReward = async () => {
    if (
      !activeRoom ||
      activeRoom.secondsLeft > 0 ||
      userForfeited ||
      rewardClaimed
    ) {
      return;
    }

    const estimatedReward =
      (activeRoom.entryMon * Math.max(1, participants.length)) /
      Math.max(1, activeParticipantsCount);

    if (account) {
      const claimed = await claimPayout(String(activeRoom.id));
      if (!claimed) {
        alert("Ödül alınamadı. Oda süresinin zincirde de bitmiş olduğundan emin olun.");
        return;
      }
      await fetchWalletBalance(account);
    } else if (demoAddress) {
      setBalanceMon((currentBalance) => currentBalance + estimatedReward);
    } else {
      setAuthStep("wallet");
      setIsAuthOpen(true);
      return;
    }

    setRewardClaimed(true);
    setTransactions((currentTransactions) => [
      {
        id: `tx-${Date.now()}`,
        type: "reward",
        title: "Room payout claimed",
        meta: `${activeRoom.title} · just now`,
        amountText: `+${estimatedReward.toFixed(3)} MON`,
        positive: true,
      },
      ...currentTransactions.slice(0, 4),
    ]);
    alert("Oda havuzundaki payın bakiyene eklendi.");
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = roomName.trim() || `${roomCategory} Focus Sprint`;
    const entryUsd = Math.max(1, Math.round(stakeMon * 0.4));
    const totalSec = durationMin * 60;

    const newRoom: Room = {
      id: Date.now(),
      category: roomCategory,
      badge: roomCategory.toUpperCase(),
      verificationLabel:
        verification === "checkin" ? "CHECK-IN" : "PEER VERIFIED",
      durationText:
        durationMin === 30
          ? "30 mins"
          : durationMin === 60
            ? "1 hour"
            : "3 hours",
      hostAddress: username ? `@${username}` : displayAddress,
      spotsLeft: "NEW",
      title,
      description:
        verification === "checkin"
          ? "Random check-in prompts enabled. Miss two intervals and your stake is forfeited."
          : "Peer-verified session. Stay for the full block to split the pool.",
      timeLeft: formatSeconds(totalSec),
      secondsLeft: totalSec,
      totalSeconds: totalSec,
      progress: 5,
      entryUsd,
      entryMon: stakeMon,
      poolUsd: entryUsd,
      focusersCount: 1,
      maxFocusers: 10,
      extraUsers: 0,
      createdAt: Date.now(),
    };

    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();

    if (sessionError) {
      console.error(sessionError);
      alert("Oturum kontrol edilemedi.");
      return;
    }

    if (!sessionData.session) {
      const { error: authError } = await supabase.auth.signInAnonymously();

      if (authError) {
        console.error(authError);
        alert("Oturum açılamadı.");
        return;
      }
    }

    const { data: savedRoom, error } = await supabase
      .from("rooms")
      .insert({
        title: newRoom.title,
        category: newRoom.category,
        badge: newRoom.badge,
        verification_label: newRoom.verificationLabel,
        duration_text: newRoom.durationText,
        host_address: username
          ? `@${username}`
          : account || newRoom.hostAddress,
        description: newRoom.description,
        total_seconds: newRoom.totalSeconds,
        entry_mon: newRoom.entryMon,
        entry_usd: newRoom.entryUsd,
        pool_usd: newRoom.poolUsd,
        focusers_count: 1,
        max_focusers: newRoom.maxFocusers,
      })
      .select()
      .single();

    if (error) {
      console.error("Oda oluşturma hatası:", error);
      alert(error.message);
      return;
    }

    setRooms((prev) => {
      if (prev.some((room) => room.id === savedRoom.id)) {
        return prev;
      }

      return [
        {
          ...newRoom,
          id: savedRoom.id,
          createdAt: new Date(savedRoom.created_at).getTime(),
        },
        ...prev,
      ];
    });
    setBalanceMon((prev) => Math.max(0, prev - stakeMon));
    setRoomName("");
    setSelectedCategory("All");
    setSortBy("newest");
    setIsCreateOpen(false);
    scrollToRooms();
  };

  const handleSaveSessionToChain = async (room: Room) => {
    const minutesFocused = Math.max(1, Math.round(room.totalSeconds / 60));
    await saveSession(minutesFocused);
  };

  const activeParticipantsCount = participants.filter(
    (p) => p.status === "Active",
  ).length;
  const forfeitedParticipantsCount = participants.filter(
    (p) => p.status === "Forfeited",
  ).length;
  const creditsAfterDeposit =
    walletTab === "deposit"
      ? balanceMon + Math.max(0, Number(walletAmount) || 0)
      : Math.max(0, balanceMon - Math.max(0, Number(walletAmount) || 0));

  return (
    <div className="app-container">
      <div className="bg-glow bg-glow-purple" />
      <div className="bg-glow bg-glow-green" />
      <div className="bg-grid" />

      {/* Navbar */}
      <header className="navbar">
        <div
          className="nav-left"
          style={{ cursor: "pointer" }}
          onClick={() => {
            setActiveRoomId(null);
            setIsMobileMenuOpen(false);
          }}
        >
          <div className="logo-box">◈</div>
          <div className="logo-text">
            <span className="brand-name">
              Stake<span className="brand-highlight">Focus</span>
            </span>
            <span className="network-badge">
              MONAD TESTNET
              {account ? ` · ${chainStats.xp} XP · ${chainStats.minutes}m` : ""}
            </span>
          </div>
        </div>

        <div className="search-bar desktop-only">
          <span className="search-icon">🔍</span>
          <input
            type="text"
            placeholder="Search rooms, hobbies or hosts..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (activeRoomId) setActiveRoomId(null);
            }}
          />
          <kbd className="search-shortcut">⌘K</kbd>
        </div>

        <div className="nav-right">
          <div className="balance-pill">
            <span className="wallet-icon">▣</span>
            <div className="balance-info">
              <span className="mon-amount">{formatMon(balanceMon)} MON</span>
              <span className="usd-amount">
                ${(balanceMon * MON_TO_USD).toFixed(2)}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="plus-btn"
            title="Deposit / Withdraw Monad Credits"
            onClick={() => {
              setWalletTab("deposit");
              setIsWalletOpen(true);
            }}
          >
            +
          </button>

          <button
            type="button"
            className="hamburger-btn"
            aria-label="Toggle menu"
            onClick={() => setIsMobileMenuOpen((o) => !o)}
          >
            {isMobileMenuOpen ? "✕" : "☰"}
          </button>

          <button
            className="btn-primary nav-btn desktop-only"
            onClick={() => setIsCreateOpen(true)}
          >
            + Create Room
          </button>
          <button
            type="button"
            className="wallet-address"
            onClick={openAuthModal}
            title={username ? `@${username} · ${displayAddress}` : "Giriş yap"}
          >
            {username ? (
              <>
                <span className="nav-user-avatar">
                  {getInitialsFromName(username)}
                </span>
                <span>@{username}</span>
              </>
            ) : (
              <>
                <span className="nav-shield-icon">⛨</span>
                <span>Giriş yap</span>
              </>
            )}
          </button>
        </div>
      </header>

      {isMobileMenuOpen && (
        <div className="mobile-drawer">
          <div className="drawer-search">
            <span>🔍</span>
            <input
              type="text"
              placeholder="Search rooms or hobbies..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (activeRoomId) setActiveRoomId(null);
              }}
            />
          </div>

          <button
            type="button"
            className="drawer-balance-row"
            onClick={() => {
              setIsMobileMenuOpen(false);
              setWalletTab("deposit");
              setIsWalletOpen(true);
            }}
          >
            <span>▣ Balance</span>
            <span className="drawer-balance-val">
              {formatMon(balanceMon)} MON · $
              {(balanceMon * MON_TO_USD).toFixed(2)} ⊕
            </span>
          </button>

          <button
            type="button"
            className="btn-primary drawer-create-btn"
            onClick={() => {
              setIsMobileMenuOpen(false);
              setIsCreateOpen(true);
            }}
          >
            + Create Room
          </button>

          <button
            type="button"
            className="drawer-wallet-pill"
            onClick={() => {
              setIsMobileMenuOpen(false);
              openAuthModal();
            }}
          >
            {username ? (
              <>
                <span className="status-dot" /> @{username} ({displayAddress})
              </>
            ) : (
              <>⛨ Giriş yap</>
            )}
          </button>
        </div>
      )}

      {activeRoom ? (
        <main className="session-page">
          <div className="session-topbar">
            <button className="back-link" onClick={() => setActiveRoomId(null)}>
              ← Back to lobby
            </button>
            <div className="session-meta-right">
              <div className="host-chip">
                <span>HOST</span>
                <strong>{activeRoom.hostAddress}</strong>
              </div>
              <button
                type="button"
                className="btn-secondary small-btn"
                disabled={chainLoading || userForfeited}
                onClick={() => handleSaveSessionToChain(activeRoom)}
              >
                {chainLoading ? "Saving..." : "⛓ Save to Monad"}
              </button>
              {activeRoom.secondsLeft <= 0 && !userForfeited && (
                <button
                  type="button"
                  className="btn-primary small-btn"
                  disabled={chainLoading || rewardClaimed}
                  onClick={handleClaimReward}
                >
                  {rewardClaimed
                    ? "✓ Reward claimed"
                    : chainLoading
                      ? "Claiming..."
                      : "Claim reward"}
                </button>
              )}
              <button
                className="btn-secondary small-btn"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href);
                  setInviteCopied(true);
                  setTimeout(() => setInviteCopied(false), 1800);
                }}
              >
                {inviteCopied ? "✓ Copied" : "🔗 Invite"}
              </button>
              <button
                type="button"
                className="wallet-address"
                onClick={openAuthModal}
              >
                <span className="status-dot" />
                {username ? `@${username}` : displayAddress}
              </button>
            </div>
          </div>

          <div className="session-badges">
            <span className="room-badge">{activeRoom.badge}</span>
            <span className="session-pill-green">
              ● {activeRoom.focusersCount} FOCUSERS
            </span>
            <span className="room-badge">{activeRoom.verificationLabel}</span>
          </div>

          <h1 className="session-title">{activeRoom.title}</h1>
          <p className="session-subtitle">{activeRoom.description}</p>

          <div className="session-grid">
            <div className="session-left">
              <div className="timer-panel">
                <span className="panel-eyebrow">FOCUS SESSION</span>
                <div className="ring-wrap">
                  <svg viewBox="0 0 260 260" className="timer-ring">
                    <circle
                      cx="130"
                      cy="130"
                      r="112"
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="12"
                    />
                    <circle
                      cx="130"
                      cy="130"
                      r="112"
                      fill="none"
                      stroke="#a3e635"
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 112}
                      strokeDashoffset={
                        2 *
                        Math.PI *
                        112 *
                        (1 - Math.max(0.08, activeRoom.progress / 100))
                      }
                      transform="rotate(-90 130 130)"
                    />
                  </svg>
                  <div className="ring-center">
                    <span className="session-live-tag">● SESSION LIVE</span>
                    <strong className="ring-time">{activeRoom.timeLeft}</strong>
                    <span className="ring-sub">REMAINING</span>
                    <div className="phase-dots">
                      <span className="phase-dot done" />
                      <span className="phase-dot active" />
                      <span className="phase-dot" />
                      <span className="phase-dot" />
                    </div>
                    <span className="phase-label">Phase 2 of 4</span>
                  </div>
                </div>
              </div>

              <div className="session-info-row">
                <div className="info-box">
                  <span>DURATION</span>
                  <strong>{activeRoom.durationText}</strong>
                </div>
                <div className="info-box">
                  <span>VERIFICATION</span>
                  <strong>
                    {checksDone}/{requiredChecks} checks
                  </strong>
                </div>
                <div className="info-box">
                  <span>SEATS LEFT</span>
                  <strong>
                    {Math.max(
                      0,
                      activeRoom.maxFocusers - activeRoom.focusersCount,
                    )}{" "}
                    of {activeRoom.maxFocusers}
                  </strong>
                </div>
              </div>
            </div>

            <div className="session-right">
              <div className="pool-card">
                <div className="pool-top">
                  <div>
                    <span className="pool-eyebrow">LIVE PRIZE POOL</span>
                    <div className="pool-amount">${activeRoom.poolUsd}</div>
                    <span className="pool-sub">
                      Potential reward per winner:{" "}
                      <strong>
                        $
                        {(
                          activeRoom.poolUsd /
                          Math.max(1, activeParticipantsCount)
                        ).toFixed(2)}
                      </strong>
                    </span>
                  </div>
                  <div className="stake-tag">{activeRoom.entryMon} MON</div>
                </div>

                <div className="pool-bar-meta">
                  <span>Winners split</span>
                  <span>
                    {activeParticipantsCount} of {activeRoom.maxFocusers}
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(
                        100,
                        (activeParticipantsCount / activeRoom.maxFocusers) *
                          100,
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="participants-card">
                <div className="participants-head">
                  <div>
                    <h3>Participants</h3>
                    <span>
                      {activeParticipantsCount} active ·{" "}
                      {forfeitedParticipantsCount} forfeited
                    </span>
                  </div>
                  <span className="participants-icon">👥</span>
                </div>

                <div className="participants-list">
                  {participants.length === 0 ? (
                    <div
                      style={{
                        padding: "12px 0",
                        opacity: 0.6,
                        fontSize: "14px",
                      }}
                    >
                      Henüz katılımcı yok.
                    </div>
                  ) : (
                    participants.map((p) => (
                      <div key={p.id} className="participant-row">
                        <div className="participant-left">
                          <span
                            className="p-avatar"
                            style={{ backgroundColor: p.color }}
                          >
                            {p.initials}
                          </span>
                          <div>
                            <strong>{p.name}</strong>
                            <span>{p.streak} day streak</span>
                          </div>
                        </div>
                        <span
                          className={`p-status ${
                            p.status === "Active" ? "active" : "forfeited"
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="pool-footnote">
                  ⓘ Forfeited stakes are redistributed to everyone still active.
                </div>
              </div>

              <div className="forfeit-card">
                <h3>⊗ Forfeit / leave early</h3>
                <p>
                  Leaving before the timer ends forfeits your{" "}
                  {activeRoom.entryMon} MON stake. It is split among everyone
                  who stays.
                </p>
                <button
                  className="forfeit-btn"
                  disabled={userForfeited}
                  onClick={handleForfeitLeave}
                >
                  {userForfeited
                    ? "Stake forfeited & left room"
                    : "Forfeit and leave room"}
                </button>
              </div>
            </div>
          </div>
        </main>
      ) : (
        <>
          <main className="hero">
            <div className="season-badge">
              <span className="status-dot" />
              {rooms.length} LIVE ROOMS
            </div>

            <h1 className="hero-title">
              Stake your focus.
              <br />
              Keep your word.
            </h1>

            <p className="hero-subtitle">
              Join timed focus rooms for study, coding, fitness, music or any
              custom hobby. Put a little MON on the line, prove you showed up,
              and split the prize pool with everyone who stayed in the zone.
            </p>

            <div className="hero-actions">
              <button className="btn-primary hero-btn" onClick={scrollToRooms}>
                <span>▣</span> Browse live rooms
              </button>
              <button
                className="btn-secondary hero-btn"
                onClick={() => setIsCreateOpen(true)}
              >
                + Create custom room
              </button>
            </div>

            <section className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon icon-green">◎</div>
                <div className="stat-content">
                  <span className="stat-value">${totalLivePrizePool}</span>
                  <span className="stat-label">Live prize pools</span>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-icon icon-purple">👥</div>
                <div className="stat-content">
                  <span className="stat-value">
                    {account ? `${chainStats.xp} XP` : "0 XP"}
                  </span>
                  <span className="stat-label">On-chain XP</span>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-icon icon-neutral">◷</div>
                <div className="stat-content">
                  <span className="stat-value">
                    {account ? `${chainStats.minutes}m` : "0m"}
                  </span>
                  <span className="stat-label">On-chain minutes</span>
                </div>
              </div>
            </section>
          </main>

          <section id="live-rooms" className="rooms-section">
            <div className="rooms-topbar">
              <div>
                <h2 className="rooms-heading">Live focus rooms</h2>
                <span className="rooms-count">
                  {filteredRooms.length} rooms open · stakes locked in escrow
                </span>
              </div>
              <div className="rooms-controls">
                <select
                  className="sort-select"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as "ending" | "pool" | "newest")
                  }
                >
                  <option value="ending">Ending soon</option>
                  <option value="pool">Highest pool</option>
                  <option value="newest">Newest</option>
                </select>
                <button
                  className="btn-secondary small-btn"
                  onClick={() => setIsCreateOpen(true)}
                >
                  + New room
                </button>
              </div>
            </div>

            <div className="category-pills">
              {CATEGORIES.map((cat) => {
                const count =
                  cat.id === "All"
                    ? rooms.length
                    : rooms.filter((r) => r.category === cat.id).length;
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    className={`cat-pill ${active ? "active" : ""}`}
                    onClick={() => setSelectedCategory(cat.id)}
                  >
                    <span>{cat.label}</span>
                    <span className="cat-count">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="rooms-grid">
              {filteredRooms.map((room) => (
                <div key={room.id} className="room-card">
                  <div className="room-header">
                    <div className="room-cat-icon">◈</div>
                    <div className="room-badges">
                      <span className="room-badge">{room.badge}</span>
                      {room.spotsLeft && (
                        <span className="room-badge spots">
                          {room.spotsLeft}
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="room-title">{room.title}</h3>
                  <p className="room-desc">{room.description}</p>

                  <div className="timer-box">
                    <div className="timer-top">
                      <div>
                        <span className="timer-label">ENDS IN</span>
                        <div className="timer-value">{room.timeLeft}</div>
                      </div>
                      <span className="live-pill">
                        <span className="status-dot" /> LIVE
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${room.progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="room-metrics">
                    <div>
                      <span className="metric-label">ENTRY</span>
                      <span className="metric-value">${room.entryUsd}</span>
                      <span className="metric-sub">{room.entryMon} MON</span>
                    </div>
                    <div>
                      <span className="metric-label">POOL</span>
                      <span className="metric-value green">
                        ${room.poolUsd}
                      </span>
                      <span className="metric-sub">winners split</span>
                    </div>
                    <div>
                      <span className="metric-label">FOCUSERS</span>
                      <span className="metric-value">
                        {room.focusersCount}/{room.maxFocusers}
                      </span>
                      <span className="metric-sub">active now</span>
                    </div>
                  </div>

                  <div className="room-footer">
                    <div className="avatar-stack">
                      <span className="avatar a1">
                        {room.hostAddress.slice(0, 1).toUpperCase()}
                      </span>
                    </div>
                    <button
                      className="btn-primary join-btn"
                      onClick={() => handleJoinStake(room)}
                      disabled={
                        chainLoading ||
                        room.secondsLeft <= 0 ||
                        room.focusersCount >= room.maxFocusers
                      }
                    >
                      {room.secondsLeft <= 0
                        ? "Ended"
                        : room.focusersCount >= room.maxFocusers
                          ? "Full"
                          : chainLoading
                            ? "Confirming..."
                            : "Join & Stake →"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="how-section">
            <div className="how-header">
              <div>
                <span className="how-eyebrow">HOW IT WORKS</span>
                <h2 className="how-title">
                  Accountability that actually costs something
                </h2>
              </div>
              <p className="how-side-text">
                Traditional focus apps reward you with confetti. StakeFocus
                rewards you with the pooled stakes of everyone who gave up
                early.
              </p>
            </div>

            <div className="how-grid">
              <div className="how-card">
                <span className="how-number">01</span>
                <div className="how-icon">🔒</div>
                <h3>Pick a room, lock a stake</h3>
                <p>
                  Choose a category or invent your own hobby. Your entry stake
                  is escrowed the moment you join, so everyone has skin in the
                  game.
                </p>
              </div>
              <div className="how-card">
                <span className="how-number">02</span>
                <div className="how-icon">📍</div>
                <h3>Show proof of presence</h3>
                <p>
                  Check in when prompted, or get peer-verified by the room. Stay
                  for the full session and your stake stays safe.
                </p>
              </div>
              <div className="how-card">
                <span className="how-number">03</span>
                <div className="how-icon">🏆</div>
                <h3>Split the pool</h3>
                <p>
                  Everyone who finishes splits the stakes of everyone who left.
                  No subscriptions, no streak guilt — just focus.
                </p>
              </div>
            </div>
          </section>

          <section className="cta-section">
            <div className="cta-banner">
              <div>
                <h2>Your hobby deserves a deadline</h2>
                <p>
                  Whether it is guitar practice, a thesis chapter, or 60 pages
                  of a novel — open a room, invite your people, and let the
                  stake keep you honest.
                </p>
              </div>
              <button
                className="btn-lime"
                onClick={() => setIsCreateOpen(true)}
              >
                ⚡ Start a focus room
              </button>
            </div>
          </section>
        </>
      )}

      <footer className="footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <div className="nav-left">
              <div className="logo-box">◈</div>
              <span className="brand-name">
                Stake<span className="brand-highlight">Focus</span>
              </span>
            </div>
            <p>
              Timed focus sessions with real accountability. Stake a little,
              show up, and split the pool with everyone who stays in flow.
            </p>
            <span className="footer-online">
              <span className="status-dot" /> {rooms.length} live rooms open
            </span>
          </div>

          <div className="footer-col">
            <h4>PRODUCT</h4>
            <a href="#live-rooms" onClick={() => setActiveRoomId(null)}>
              Focus rooms
            </a>
            <a href="#live-rooms" onClick={() => setActiveRoomId(null)}>
              Prize pools
            </a>
            <a href="#live-rooms" onClick={() => setActiveRoomId(null)}>
              Verification
            </a>
            <a href="#live-rooms" onClick={() => setActiveRoomId(null)}>
              Leaderboard
            </a>
          </div>

          <div className="footer-col">
            <h4>RESOURCES</h4>
            <a href="#live-rooms" onClick={() => setActiveRoomId(null)}>
              How staking works
            </a>
            <a href="#live-rooms" onClick={() => setActiveRoomId(null)}>
              Focus guide
            </a>
            <a href="#live-rooms" onClick={() => setActiveRoomId(null)}>
              Wallet safety
            </a>
            <a href="#live-rooms" onClick={() => setActiveRoomId(null)}>
              Changelog
            </a>
          </div>

          <div className="footer-col">
            <h4>COMMUNITY</h4>
            <a href="#live-rooms" onClick={() => setActiveRoomId(null)}>
              Discord
            </a>
            <a href="#live-rooms" onClick={() => setActiveRoomId(null)}>
              X / Twitter
            </a>
          </div>
        </div>
      </footer>

      {/* Global Check-in Alert */}
      {isCheckinPromptOpen && !userForfeited && activeRoom && (
        <div className="global-checkin-overlay">
          <div className="global-checkin-card">
            <div className="global-checkin-top">
              <span className="global-checkin-badge">⚑ CHECK-IN REQUIRED</span>
              <span className="global-checkin-timer">
                {formatCheckinWindow(checkinWindowSec)}
              </span>
            </div>

            <h3>Are you still focusing?</h3>
            <p>
              <strong>{activeRoom.title}</strong> odasında varlığını onayla.
              Süre dolmadan onaylamazsan check-in kaçırılmış sayılır (2 kaçırma
              = forfeit).
            </p>

            <div className="global-checkin-meta">
              <span>
                Verified:{" "}
                <strong>
                  {checksDone}/{requiredChecks}
                </strong>
              </span>
              {missedChecks > 0 && (
                <span className="missed-tag">Missed: {missedChecks}/2</span>
              )}
            </div>

            <button
              type="button"
              className="global-checkin-btn"
              onClick={() => {
                setChecksDone((c) => c + 1);
                setIsCheckinPromptOpen(false);
                setCheckinWindowSec(CHECKIN_PROMPT_DURATION_SEC);
              }}
            >
              ✓ I&apos;m still here
            </button>
          </div>
        </div>
      )}

      {/* Wallet Modal */}
      {isWalletOpen && (
        <div className="modal-backdrop" onClick={() => setIsWalletOpen(false)}>
          <div
            className="modal-card wallet-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title-row">
                <div className="modal-icon">▣</div>
                <div>
                  <h2>Wallet &amp; Credits</h2>
                  <p>
                    Top up MON to join focus rooms and keep your streak alive.
                  </p>
                </div>
              </div>
              <button
                className="modal-close"
                onClick={() => setIsWalletOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="wallet-balance-card">
              <div className="wallet-balance-top">
                <span className="field-label">CURRENT BALANCE</span>
                <span className="monad-pill">● MONAD</span>
              </div>
              <div className="wallet-balance-mon">
                {formatMon(balanceMon)} <span>MON</span>
              </div>
              <div className="wallet-balance-usd">
                ≈ ${(balanceMon * MON_TO_USD).toFixed(2)}
              </div>
              <div className="rate-bar">
                <span>Rate</span>
                <strong>1 MON ≈ ${MON_TO_USD.toFixed(2)}</strong>
              </div>
            </div>

            <div className="wallet-tabs">
              <button
                type="button"
                className={`wallet-tab ${walletTab === "deposit" ? "active" : ""}`}
                onClick={() => setWalletTab("deposit")}
              >
                ↓ Deposit credits
              </button>
              <button
                type="button"
                className={`wallet-tab ${walletTab === "withdraw" ? "active" : ""}`}
                onClick={() => setWalletTab("withdraw")}
              >
                ↑ Withdraw
              </button>
            </div>

            <span className="field-label">QUICK AMOUNT</span>
            <div className="quick-amounts">
              {[50, 100, 250, 500].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className={`quick-amt-btn ${walletAmount === amt ? "active" : ""}`}
                  onClick={() => setWalletAmount(amt)}
                >
                  +{amt} MON
                </button>
              ))}
            </div>

            <span className="field-label">CUSTOM AMOUNT</span>
            <div className="custom-amt-wrap">
              <input
                type="number"
                min={1}
                value={walletAmount}
                onChange={(e) =>
                  setWalletAmount(Math.max(0, Number(e.target.value) || 0))
                }
              />
              <span>MON</span>
            </div>
            <p className="wallet-hint">
              You will receive ≈ ${(walletAmount * MON_TO_USD).toFixed(2)} in
              credits · gas sponsored by StakeFocus.
            </p>

            <div className="summary-card">
              <div className="summary-row">
                <span>Amount</span>
                <strong>{walletAmount} MON</strong>
              </div>
              <div className="summary-row">
                <span>Network fee</span>
                <span className="sponsored-text">0 MON · sponsored</span>
              </div>
              <div className="summary-row total">
                <span>Credits after {walletTab}</span>
                <strong>{formatMon(creditsAfterDeposit)} MON</strong>
              </div>
            </div>

            <div className="tx-section">
              <div className="tx-head">
                <span className="field-label">RECENT TRANSACTIONS</span>
                <span>Last 5</span>
              </div>
              <div className="tx-list">
                {transactions.length === 0 ? (
                  <div
                    style={{ padding: "8px 0", opacity: 0.6, fontSize: "13px" }}
                  >
                    Henüz işlem yok.
                  </div>
                ) : (
                  transactions.map((tx) => (
                    <div key={tx.id} className="tx-row">
                      <div className="tx-left">
                        <span className={`tx-icon ${tx.type}`}>
                          {tx.type === "reward"
                            ? "🏆"
                            : tx.type === "deposit"
                              ? "↓"
                              : tx.type === "withdraw"
                                ? "↑"
                                : "🔒"}
                        </span>
                        <div>
                          <strong>{tx.title}</strong>
                          <span>{tx.meta}</span>
                        </div>
                      </div>
                      <strong className={tx.positive ? "tx-pos" : "tx-neg"}>
                        {tx.amountText}
                      </strong>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="escrow-note">
              🛡 Credits are held in a Monad escrow contract and return to your
              wallet after each session.
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary modal-cancel"
                onClick={() => setIsWalletOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary modal-submit"
                disabled={
                  walletAmount <= 0 ||
                  (walletTab === "withdraw" && walletAmount > balanceMon)
                }
                onClick={handleWalletConfirm}
              >
                {walletTab === "deposit"
                  ? "Confirm Deposit"
                  : "Confirm Withdraw"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Room Modal */}
      {isCreateOpen && (
        <div className="modal-backdrop" onClick={() => setIsCreateOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title-row">
                <div className="modal-icon">⊕</div>
                <div>
                  <h2>Create a focus room</h2>
                  <p>
                    Set the rules. Your stake is locked until the session ends.
                  </p>
                </div>
              </div>
              <button
                className="modal-close"
                onClick={() => setIsCreateOpen(false)}
              >
                ✕
              </button>
            </div>

            <form className="modal-form" onSubmit={handleCreateRoom}>
              <label className="field-label">ROOM NAME</label>
              <input
                className="text-input"
                type="text"
                placeholder="e.g. Ship the landing page before midnight"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
              />

              <label className="field-label">CATEGORY / HOBBY</label>
              <div className="modal-cats">
                {CATEGORIES.filter((c) => c.id !== "All").map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`modal-cat-btn ${
                      roomCategory === cat.id ? "active" : ""
                    }`}
                    onClick={() => setRoomCategory(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="two-col">
                <div>
                  <label className="field-label">DURATION</label>
                  <div className="segment-group">
                    {[
                      { min: 30 as const, top: "30m", sub: "Sprint" },
                      { min: 60 as const, top: "1h", sub: "Classic" },
                      { min: 180 as const, top: "3h", sub: "Deep work" },
                    ].map((d) => (
                      <button
                        key={d.min}
                        type="button"
                        className={`segment-btn ${durationMin === d.min ? "active" : ""}`}
                        onClick={() => setDurationMin(d.min)}
                      >
                        <strong>{d.top}</strong>
                        <span>{d.sub}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="field-label">STAKE AMOUNT</label>
                  <div className="stake-row">
                    <div className="stake-presets">
                      {[5, 10, 15, 25].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          className={`stake-preset ${stakeMon === amt ? "active" : ""}`}
                          onClick={() => setStakeMon(amt)}
                        >
                          {amt}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      min={1}
                      className="stake-input"
                      value={stakeMon}
                      onChange={(e) =>
                        setStakeMon(Math.max(1, Number(e.target.value) || 1))
                      }
                    />
                  </div>
                </div>
              </div>

              <label className="field-label">VERIFICATION METHOD</label>
              <div className="verify-grid">
                <button
                  type="button"
                  className={`verify-card ${verification === "checkin" ? "active" : ""}`}
                  onClick={() => setVerification("checkin")}
                >
                  <div className="verify-icon">⌖</div>
                  <div>
                    <strong>Check-in button</strong>
                    <p>
                      Tap proof of presence at each interval. Miss two and your
                      stake is forfeited.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  className={`verify-card ${verification === "peer" ? "active" : ""}`}
                  onClick={() => setVerification("peer")}
                >
                  <div className="verify-icon">◉</div>
                  <div>
                    <strong>Peer verify</strong>
                    <p>
                      Other participants confirm you are still working. Camera
                      optional, trust required.
                    </p>
                  </div>
                </button>
              </div>

              <div className="reward-banner">
                <span>◎ Potential reward per winner</span>
                <strong>
                  ≈ ${(stakeMon * 1.33).toFixed(2)} ·{" "}
                  {Math.round(stakeMon * 1.3)} MON
                </strong>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary modal-cancel"
                  onClick={() => setIsCreateOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary modal-submit">
                  Create &amp; stake {stakeMon} MON
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Auth Modal (2-Step Wallet + Username) */}
      {isAuthOpen && (
        <div className="modal-backdrop" onClick={() => setIsAuthOpen(false)}>
          <div
            className="modal-card auth-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header auth-header">
              <div className="modal-title-row">
                <div className="modal-icon auth-icon">⛨</div>
                <div>
                  <h2>
                    {authStep === "wallet"
                      ? "StakeFocus'a giriş yap"
                      : "Takma adını seç"}
                  </h2>
                  <p>
                    {authStep === "wallet"
                      ? "MetaMask cüzdanını bağla, takma adını seç ve odalara katıl."
                      : "Cüzdanın bağlandı. Odalarda görünecek adını belirle."}
                  </p>
                </div>
              </div>
              <button
                className="modal-close"
                onClick={() => setIsAuthOpen(false)}
              >
                ✕
              </button>
            </div>

            {authStep === "wallet" ? (
              <div className="auth-body">
                <div className="auth-steps">
                  <span className="auth-step-pill active">▣ 1 · CÜZDAN</span>
                  <span className="auth-step-arrow">›</span>
                  <span className="auth-step-pill">2 · TAKMA AD</span>
                </div>

                <div className="auth-info-box">
                  <div className="auth-wallet-icon">▣</div>
                  <div>
                    <strong>MetaMask ile giriş</strong>
                    <p>
                      Cüzdan adresin imzalanmaz, sadece kimlik olarak
                      kullanılır. Parolanı hiçbir zaman paylaşmayacağız.
                    </p>
                  </div>
                </div>

                {authError && <div className="auth-error">{authError}</div>}

                <button
                  type="button"
                  className="btn-primary auth-primary-btn"
                  onClick={handleMetaMaskConnect}
                  disabled={walletConnecting}
                >
                  {walletConnecting
                    ? "MetaMask bekleniyor..."
                    : "⛨ MetaMask ile bağlan"}
                </button>

                <div className="auth-divider">
                  <span>VEYA</span>
                </div>

                <button
                  type="button"
                  className="btn-secondary auth-demo-btn"
                  onClick={handleDemoWallet}
                >
                  △ Demo cüzdanla devam et
                </button>

                <p className="auth-footnote">
                  Giriş yaparak odalarda görünecek takma adını sen seçersin.
                  Oturum bu tarayıcıda saklanır.
                </p>
              </div>
            ) : (
              <form className="auth-body" onSubmit={handleSaveUsername}>
                <div className="auth-wallet-row">
                  <span className="auth-addr-pill">
                    <span className="status-dot" /> {displayAddress}
                  </span>
                  <button
                    type="button"
                    className="auth-change-btn"
                    onClick={() => {
                      setAuthError(null);
                      setAuthStep("wallet");
                    }}
                  >
                    ← Cüzdanı değiştir
                  </button>
                </div>

                <div className="auth-avatar-preview-box">
                  <div className="auth-avatar-circle">
                    {usernameInput.trim()
                      ? getInitialsFromName(usernameInput)
                      : "?"}
                  </div>
                  <span>Avatarın takma adından oluşur</span>
                </div>

                <label className="field-label">TAKMA AD</label>
                <div className="auth-username-wrap">
                  <span className="auth-at">@</span>
                  <input
                    type="text"
                    maxLength={16}
                    placeholder="focus_krali"
                    value={usernameInput}
                    onChange={(e) => {
                      setUsernameInput(e.target.value);
                      setAuthError(null);
                    }}
                  />
                  <span className="auth-char-count">
                    {usernameInput.length}/16
                  </span>
                </div>
                <p className="auth-hint">
                  3-16 karakter · harf, sayı ve alt çizgi kullanabilirsin.
                </p>

                {authError && <div className="auth-error">{authError}</div>}

                <button
                  type="submit"
                  className="btn-primary auth-primary-btn"
                  disabled={!isValidUsername(usernameInput.trim())}
                >
                  ↪ Giriş yap
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
