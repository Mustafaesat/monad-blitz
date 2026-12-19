export const CONTRACT_ADDRESS = "0xba4151d1E89654c6A5272E51EA3AAFf120d1D3f4";

export const CONTRACT_ABI = [
  {
    inputs: [{ internalType: "uint256", name: "_minutes", type: "uint256" }],
    name: "completeSession",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: "address", name: "user", type: "address" },
      { indexed: false, internalType: "uint256", name: "minutesFocused", type: "uint256" },
      { indexed: false, internalType: "uint256", name: "earnedXp", type: "uint256" },
    ],
    name: "SessionCompleted",
    type: "event",
  },
  {
    inputs: [{ internalType: "address", name: "_user", type: "address" }],
    name: "getUserStats",
    outputs: [
      { internalType: "uint256", name: "totalMinutes", type: "uint256" },
      { internalType: "uint256", name: "totalSessions", type: "uint256" },
      { internalType: "uint256", name: "xp", type: "uint256" },
    ],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [{ internalType: "address", name: "", type: "address" }],
    name: "stats",
    outputs: [
      { internalType: "uint256", name: "totalMinutes", type: "uint256" },
      { internalType: "uint256", name: "totalSessions", type: "uint256" },
      { internalType: "uint256", name: "xp", type: "uint256" },
    ],
    stateMutability: "view",
    type: "function",
  },
];